package main

import (
	"bytes"
	"crypto/hmac"
	"encoding/json"
	"io"
	"log"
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
		log.Print("bot: webhook rejected (invalid secret)")
		return fiber.ErrForbidden
	}
	var update struct {
		Message *struct {
			From struct {
				Language string `json:"language_code"`
			} `json:"from"`
			Chat struct {
				ID   int64
				Type string
			}
			Text string
		}
	}
	if err := json.Unmarshal(c.Body(), &update); err != nil {
		log.Print("bot: webhook rejected (invalid JSON)")
		return fiber.ErrBadRequest
	}
	if update.Message == nil || update.Message.Chat.Type != "private" || update.Message.Chat.ID <= 0 {
		return c.SendStatus(200)
	}
	command := strings.Fields(update.Message.Text)
	if len(command) == 0 {
		return c.SendStatus(200)
	}
	name, bot, mentioned := strings.Cut(strings.ToLower(command[0]), "@")
	if mentioned && !strings.EqualFold(bot, s.botName) {
		return c.SendStatus(200)
	}
	switch name {
	case "/start", "/play", "start", "スタート", "開始", "ゲーム開始", "プレイ", "／start":
	default:
		return c.SendStatus(200)
	}
	target := s.origin + "/"
	if len(command) == 2 && validStart(command[1]) {
		target += "?" + url.Values{"invite": {command[1]}}.Encode()
	}
	text, button := "ChiliRun · Run the streets, collect peppers and challenge your friends!", "Open ChiliRun"
	if strings.HasPrefix(update.Message.From.Language, "ja") || name == "スタート" || name == "開始" || name == "ゲーム開始" || name == "プレイ" {
		text, button = "下のボタンをタップして、ChiliRunを始めよう！", "ゲームを開始"
	}
	// A webhook method response gives no result from Telegram. Send explicitly
	// so the service can distinguish an accepted message from a rejected one.
	payload := fiber.Map{
		"chat_id": update.Message.Chat.ID, "text": text,
		"reply_markup": fiber.Map{"inline_keyboard": [][]fiber.Map{{
			{"text": button, "web_app": fiber.Map{"url": target}},
		}}},
	}
	err := s.sendBotMessage(payload)
	if err == nil {
		log.Print("bot: start accepted")
		return c.SendStatus(200)
	}
	log.Printf("bot: start failed status=%d code=%d", err.status, err.code)
	if err.code == 400 && s.botName == "chilirun_bot" {
		// Some clients cannot use a web_app keyboard. Keep the original invite
		// in a plain link to the main Mini App.
		param := "run"
		if len(command) == 2 && validStart(command[1]) {
			param = command[1]
		}
		delete(payload, "reply_markup")
		payload["text"] = button + "\nhttps://t.me/" + s.botName + "?startapp=" + url.QueryEscape(param)
		err = s.sendBotMessage(payload)
		if err == nil {
			log.Print("bot: start link accepted")
			return c.SendStatus(200)
		}
		log.Printf("bot: start link failed status=%d code=%d", err.status, err.code)
	}
	// Don't retry blocked users or a chat that no longer exists.
	if err.code == 403 || err.code == 400 {
		return c.SendStatus(200)
	}
	// A transient network or API failure must not acknowledge the update.
	return fiber.ErrServiceUnavailable
}

// Never log request URLs, message bodies or chat identifiers.
type botFailure struct{ status, code int }

func (s *service) sendBotMessage(payload fiber.Map) *botFailure {
	data, err := json.Marshal(payload)
	if err != nil {
		return &botFailure{}
	}
	resp, err := botHTTP.Post("https://api.telegram.org/bot"+s.botToken+"/sendMessage", "application/json", bytes.NewReader(data))
	if err != nil {
		return &botFailure{}
	}
	defer resp.Body.Close()
	var reply struct {
		OK   bool `json:"ok"`
		Code int  `json:"error_code"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&reply); err != nil || resp.StatusCode != 200 || !reply.OK {
		return &botFailure{status: resp.StatusCode, code: reply.Code}
	}
	return nil
}

func validStart(raw string) bool {
	return (strings.HasPrefix(raw, "d_") || strings.HasPrefix(raw, "r_") || strings.HasPrefix(raw, "p_")) && inviteCode.MatchString(raw[2:])
}
