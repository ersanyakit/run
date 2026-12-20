package main

import (
	"bytes"
	"crypto/hmac"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"
)

var botHTTP = &http.Client{Timeout: 5 * time.Second}

// The bot replies only to a private chat that explicitly starts it.
func (s *service) webhook(c fiber.Ctx) error {
	secret := s.webhookSecret
	if secret == "" || !hmac.Equal([]byte(secret), []byte(c.Get("X-Telegram-Bot-Api-Secret-Token"))) {
		return fiber.ErrForbidden
	}
	var update struct {
		Message *struct {
			Chat struct {
				ID   int64
				Type string
			}
			Text string
		}
	}
	if c.Bind().Body(&update) != nil || update.Message == nil || update.Message.Chat.Type != "private" {
		return c.SendStatus(200)
	}
	command := strings.Fields(update.Message.Text)
	if len(command) == 0 || (command[0] != "/start" && command[0] != "/start@"+s.botName) {
		return c.SendStatus(200)
	}
	target := s.origin + "/"
	if len(command) == 2 && validStart(command[1]) {
		target += "?" + url.Values{"invite": {command[1]}}.Encode()
	}
	payload := fiber.Map{
		"chat_id": update.Message.Chat.ID,
		"text":    "ChiliRun · Run the streets, collect peppers and challenge your friends!",
		"reply_markup": fiber.Map{"inline_keyboard": [][]fiber.Map{{
			{"text": "Open ChiliRun", "web_app": fiber.Map{"url": target}},
		}}},
	}
	if err := s.sendBotMessage(payload); err != nil {
		return fiber.ErrBadGateway
	}
	return c.SendStatus(200)
}

func (s *service) sendBotMessage(payload fiber.Map) error {
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	resp, err := botHTTP.Post("https://api.telegram.org/bot"+s.botToken+"/sendMessage", "application/json", bytes.NewReader(data))
	if err != nil {
		return fiber.ErrBadGateway
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("Telegram response %d", resp.StatusCode)
	}
	return nil
}

func validStart(raw string) bool {
	return (strings.HasPrefix(raw, "d_") || strings.HasPrefix(raw, "r_") || strings.HasPrefix(raw, "p_")) && inviteCode.MatchString(raw[2:])
}
