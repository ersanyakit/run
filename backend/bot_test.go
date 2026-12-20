package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
)

type telegramStub func(*http.Request) (*http.Response, error)

func (f telegramStub) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func mockTelegram(t *testing.T, reply func(string) (int, string)) {
	old := botHTTP
	t.Cleanup(func() { botHTTP = old })
	botHTTP = &http.Client{Transport: telegramStub(func(req *http.Request) (*http.Response, error) {
		if req.URL.Host != "api.telegram.org" || !strings.HasSuffix(req.URL.Path, "/sendMessage") {
			return nil, io.ErrUnexpectedEOF
		}
		body, _ := io.ReadAll(req.Body)
		status, msg := reply(string(body))
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(msg))}, nil
	})}
}

func TestPrivateStartWebhook(t *testing.T) {
	s := service{botName: "chilirun_bot", origin: "https://run.kewlswap.com", webhookSecret: "test-secret"}
	var sent string
	mockTelegram(t, func(body string) (int, string) { sent = body; return 200, `{"ok":true}` })
	app := fiber.New()
	app.Post("/telegram/webhook", s.webhook)
	for _, tt := range []struct {
		command, chat, secret string
		status                int
		target                string
	}{
		{"/start", "private", "test-secret", 200, "/"},
		{"/start run", "private", "test-secret", 200, "/"},
		{"/start@ChiliRun_Bot d_1234567890abcdef", "private", "test-secret", 200, "/?invite=d_1234567890abcdef"},
		{"スタート", "private", "test-secret", 200, "/"},
		{"/play", "private", "test-secret", 200, "/"},
		{"/start@other", "private", "test-secret", 200, ""},
		{"hello", "private", "test-secret", 200, ""},
		{"/start", "group", "test-secret", 200, ""},
		{"/start", "private", "invalid", 403, ""},
	} {
		sent = ""
		body := `{"update_id":1,"message":{"from":{"language_code":"ja"},"chat":{"id":5600000001,"type":"` + tt.chat + `"},"text":"` + tt.command + `"}}`
		req := httptest.NewRequest("POST", "/telegram/webhook", strings.NewReader(body))
		req.Header.Set("X-Telegram-Bot-Api-Secret-Token", tt.secret)
		req.Header.Set("Content-Type", "application/json")
		res, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		data := []byte(sent)
		res.Body.Close()
		if res.StatusCode != tt.status {
			t.Fatalf("%s status %d", tt.command, res.StatusCode)
		}
		if tt.target == "" {
			if sent != "" {
				t.Fatal("unexpected reply")
			}
			continue
		}
		var reply struct {
			ChatID int64 `json:"chat_id"`
			Markup struct {
				Keys [][]struct {
					Text string
					App  struct{ URL string } `json:"web_app"`
				} `json:"inline_keyboard"`
			} `json:"reply_markup"`
		}
		if json.Unmarshal(data, &reply) != nil || reply.ChatID != 5600000001 || len(reply.Markup.Keys) != 1 || len(reply.Markup.Keys[0]) != 1 {
			t.Fatalf("missing reply for %q", tt.command)
		}
		button := reply.Markup.Keys[0][0]
		if button.Text != "ゲームを開始" || button.App.URL != s.origin+tt.target {
			t.Errorf("%s: wrong button %+v", tt.command, button)
		}
	}
}

func TestStartDeliveryErrors(t *testing.T) {
	for _, tt := range []struct {
		name     string
		status   int
		body     string
		expected int
		tries    int
	}{
		{"rate limit", 429, `{"ok":false,"error_code":429}`, 503, 1},
		{"telegram unavailable", 502, "bad gateway", 503, 1},
		{"blocked", 403, `{"ok":false,"error_code":403}`, 200, 1},
		{"invalid success", 200, `{"ok":false}`, 503, 1},
		{"unsupported button", 400, `{"ok":false,"error_code":400}`, 200, 2},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var requests []string
			mockTelegram(t, func(body string) (int, string) {
				requests = append(requests, body)
				if len(requests) > 1 {
					return 200, `{"ok":true}`
				}
				return tt.status, tt.body
			})
			s := service{botName: "chilirun_bot", webhookSecret: "secret", origin: "https://run.kewlswap.com"}
			app := fiber.New()
			app.Post("/", s.webhook)
			req := httptest.NewRequest("POST", "/", strings.NewReader(`{"message":{"text":"/start r_1234567890abcdef","chat":{"type":"private","id":1}}}`))
			req.Header.Set("X-Telegram-Bot-Api-Secret-Token", "secret")
			res, err := app.Test(req)
			if err != nil {
				t.Fatal(err)
			}
			defer res.Body.Close()
			if res.StatusCode != tt.expected || len(requests) != tt.tries {
				t.Fatalf("status %d attempts %d", res.StatusCode, len(requests))
			}
			if tt.tries == 2 && (!strings.Contains(requests[1], "?startapp=r_1234567890abcdef") || strings.Contains(requests[1], "reply_markup")) {
				t.Fatal("invalid fallback link")
			}
		})
	}
}
