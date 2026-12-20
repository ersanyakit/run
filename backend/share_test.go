package main

import (
	"bytes"
	"crypto/sha256"
	"image/jpeg"
	"image/png"
	"io"
	"net/http/httptest"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
)

func TestScoreCardLinks(t *testing.T) {
	s := service{botToken: "test", botName: "test_bot", origin: "https://example.test"}
	app := fiber.New()
	s.publicCards(app.Group("/api"))
	for _, mode := range []string{"run", "total", "score"} {
		card := scoreCard{Mode: mode, Referral: "invitation", MM: 1204500, Score: 4250, Peppers: 74}
		if mode != "run" {
			card.Top, card.Rank = []int64{1204500, 998000, 230000}, 1
		}
		code := s.signCard(card)
		got, ok := s.readCard(code)
		if !ok || !reflect.DeepEqual(card, got) {
			t.Fatal("card values changed")
		}
		legacy := "/api/cards/" + code
		url := strings.TrimPrefix(s.cardURL(code), s.origin)
		read := func(path string, status int) []byte {
			t.Helper()
			res, err := app.Test(httptest.NewRequest("GET", path, nil))
			if err != nil {
				t.Fatal(err)
			}
			defer res.Body.Close()
			if res.StatusCode != status {
				t.Fatalf("%s status %d", mode, res.StatusCode)
			}
			data, err := io.ReadAll(res.Body)
			if err != nil {
				t.Fatal(err)
			}
			return data
		}
		page := string(read(url, 200))
		if string(read(strings.Replace(url, "/v3/", "/v2/", 1), 200)) != page || string(read(legacy, 200)) != page || !bytes.Equal(read(legacy+"/score.png", 200), read(url+"/score.png", 200)) {
			t.Fatal("old share no longer matches score snapshot")
		}
		for _, path := range []string{url, url + "/score.png"} {
			req := httptest.NewRequest("HEAD", path, nil)
			req.Header.Set("User-Agent", "Twitterbot/1.0")
			res, err := app.Test(req)
			if err != nil {
				t.Fatal(err)
			}
			res.Body.Close()
			if res.StatusCode != 200 || !strings.Contains(res.Header.Get("Cache-Control"), "public") {
				t.Fatal("preview unavailable")
			}
		}
		for _, want := range []string{"summary_large_image", `name="twitter:description"`, `property="og:url" content="` + s.origin + url + `"`, `name="twitter:image" content="` + s.origin + url + `/score.png"`, `property="og:image" content="` + s.origin + url + `/score.png"`, "https://t.me/test_bot?start=r_invitation"} {
			if !strings.Contains(page, want) {
				t.Fatal("missing card metadata", want)
			}
		}
		meta, err := png.DecodeConfig(bytes.NewReader(read(url+"/score.png", 200)))
		if err != nil || meta.Width != 1200 || meta.Height != 630 {
			t.Fatal("invalid card image", err)
		}
		read(url+"wrong", 404)
	}
}

func TestPublicDistance(t *testing.T) {
	p := playerView(Player{TotalMM: 1082999, BestMM: 400000})
	if p.TotalMM != 1082999 || p.BestMM != 400000 || cardDistance(p.TotalMM) != "1.082 km" || cardDistance(999999) != "999 m" {
		t.Fatal("total distance was confused with personal best or lost precision")
	}
}

func TestCardArtworkByPlayer(t *testing.T) {
	card := scoreCard{Mode: "run", Referral: "runner-a", Score: 4250, MM: 1204500, Peppers: 74}
	a, err := drawScoreCard(card)
	if err != nil || len(a) > 5*1024*1024 {
		t.Fatal("invalid card", err)
	}
	b, err := drawScoreCard(card)
	if err != nil || !bytes.Equal(a, b) {
		t.Fatal("same shared link must return the same image")
	}
	runStyle := cardStyle(card)
	for _, mode := range []string{"total", "score"} {
		card.Mode = mode
		if cardStyle(card) == runStyle {
			t.Fatal("missing score category variation")
		}
	}
	card.Mode = "run"
	for _, ref := range []string{"runner-b", "runner-c", "runner-d", "runner-e", "runner-f"} {
		card.Referral = ref
		b, err = drawScoreCard(card)
		if err != nil || bytes.Equal(a, b) {
			t.Fatal("identical art for different players", err)
		}
	}
	cover, err := gameCover()
	if err != nil || len(cover) > 5*1024*1024 {
		t.Fatal(err)
	}
}

func TestScoreCardRunner(t *testing.T) {
	card := scoreCard{Mode: "run", Referral: "runner", MM: 713000, Score: 10268, Peppers: 77}
	seen := make(map[[32]byte]string)
	for _, character := range []string{"", "sumo", "sheikh", "athlete", "bald", "mei", "blonde", "noor", "mali", "max"} {
		card.Character = character
		jpg, err := encodeCard(card, true)
		if err != nil {
			t.Fatal(character, err)
		}
		hash := sha256.Sum256(jpg)
		if previous, ok := seen[hash]; ok {
			t.Fatalf("%s and %s produced the same card", previous, character)
		}
		seen[hash] = character
		if character != "" && !strings.Contains(card.caption(), cardRunnerNames[character]+" and I ran 713 m") {
			t.Fatal("missing runner from caption", character)
		}
	}
	if !strings.Contains(card.caption(), "10,268 pts · 77 peppers") {
		t.Fatal("missing score or peppers in caption")
	}
}

func TestSnowflakeLinks(t *testing.T) {
	var clock cardClock
	now := time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC)
	prev := int64(0)
	for i := 0; i < 8200; i++ {
		id := clock.next(now.Add(-time.Duration(i) * time.Millisecond))
		if id <= prev || len(strconv.FormatInt(id, 36)) > 13 {
			t.Fatal("non-monotone or oversized key")
		}
		prev = id
	}
}

func TestShortPreview(t *testing.T) {
	s := service{origin: "https://example.test", botName: "test_bot"}
	app := fiber.New()
	const code = "1z8hgcrb2i9s"
	s.cardHandlers(app, true, []string{"/s/:code"}, func(key string) (scoreCard, bool) {
		return scoreCard{Mode: "run", Score: 11562, MM: 3565000, Referral: "test"}, key == code
	}, func(key string) string { return s.origin + "/s/" + key })
	for _, suffix := range []string{"", "/i.jpg", "/score.png"} {
		res, err := app.Test(httptest.NewRequest("GET", "/s/"+code+suffix, nil))
		if err != nil || res.StatusCode != 200 {
			t.Fatal(suffix, err)
		}
		b, err := io.ReadAll(res.Body)
		res.Body.Close()
		if err != nil {
			t.Fatal(err)
		}
		switch suffix {
		case "":
			for _, value := range []string{`property="og:image" content="https://example.test/s/` + code + `/i.jpg"`, `name="twitter:image" content="https://example.test/s/` + code + `/i.jpg"`, `property="og:image:type" content="image/jpeg"`} {
				if !strings.Contains(string(b), value) {
					t.Fatal(value)
				}
			}
		case "/i.jpg":
			cfg, err := jpeg.DecodeConfig(bytes.NewReader(b))
			if err != nil || cfg.Width != 1200 || cfg.Height != 630 || len(b) > 500000 || res.Header.Get("Content-Type") != "image/jpeg" {
				t.Fatal("invalid JPEG", err)
			}
		case "/score.png":
			if _, err := png.DecodeConfig(bytes.NewReader(b)); err != nil {
				t.Fatal(err)
			}
		}
	}
}

func TestDuelPreview(t *testing.T) {
	s := service{botName: "run_bot", appName: "race", origin: "https://example.test"}
	app := fiber.New()
	s.duelPreviews(app)
	for track, name := range bridgeNames {
		d := Duel{Code: "ABCD1234abcd5678", Variety: "long-green", Track: track, Reward: 2000, Host: DuelSeat{Name: "hidden-player"}}
		card := s.duelPreview(d)
		var page bytes.Buffer
		if err := cardPage.Execute(&page, card); err != nil {
			t.Fatal(err)
		}
		for _, want := range []string{name, "2,000 Long Green Pepper", "https://example.test/s/d/" + d.Code, "https://t.me/run_bot/race?startapp=d_" + d.Code,
			`property="og:image" content="` + card.Image + `"`, `name="twitter:image" content="` + card.Image + `"`} {
			if !strings.Contains(page.String(), want) {
				t.Fatal("missing preview data", want)
			}
		}
		if strings.Contains(page.String(), d.Host.Name) {
			t.Fatal("leaked host name")
		}
		for _, method := range []string{"GET", "HEAD"} {
			req := httptest.NewRequest(method, card.Image, nil)
			req.Header.Set("User-Agent", "TelegramBot (like TwitterBot)")
			res, err := app.Test(req)
			if err != nil {
				t.Fatal(err)
			}
			if res.StatusCode != 200 || res.Header.Get("Content-Type") != "image/jpeg" {
				t.Fatal(track, method, res.Status)
			}
			if method == "GET" {
				img, err := jpeg.DecodeConfig(res.Body)
				if err != nil || img.Width != 1200 || img.Height != card.Height {
					t.Fatal(track, err, img)
				}
			}
			res.Body.Close()
		}
	}
}
