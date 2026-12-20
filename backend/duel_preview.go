package main

import (
	"embed"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"gorm.io/gorm"
)

// JPEG versions of the in-game bridge illustrations, readable without JS,
// a player session or access to the private duel API.
//
//go:embed cardart/bridges/*.jpg
var bridgeArt embed.FS

var bridgeNames = map[string]string{
	"osmangazi": "Osmangazi Köprüsü", "galata": "Galata Köprüsü",
	"temmuz": "15 Temmuz Şehitler Köprüsü", "bogazici": "Boğaziçi Köprüsü",
}

func (s *service) duelURL(code string) string { return s.origin + "/s/d/" + code }

func (s *service) duelPreview(d Duel) previewPage {
	words := strings.Split(d.Variety, "-")
	for i, word := range words {
		if len(word) > 0 {
			words[i] = strings.ToUpper(word[:1]) + word[1:]
		}
	}
	return previewPage{
		Caption:     bridgeNames[d.Track] + " · ChiliRun",
		Description: fmt.Sprintf("Race 400 m for %d,000 %s Pepper!", d.Reward/1000, strings.Join(words, " ")),
		URL:         s.duelURL(d.Code), Image: s.origin + "/s/bridges/" + d.Track + ".jpg",
		Link: s.link("d_" + d.Code), MIME: "image/jpeg", Height: 800, Duel: true,
	}
}

func (s *service) duelPreviews(app fiber.Router) {
	app.Get("/s/bridges/:track.jpg", func(c fiber.Ctx) error {
		track := c.Params("track")
		if !validTrack(track) {
			return fiber.ErrNotFound
		}
		data, err := bridgeArt.ReadFile("cardart/bridges/" + track + ".jpg")
		if err != nil {
			return fiber.ErrNotFound
		}
		c.Set("Cache-Control", "public, max-age=86400")
		c.Type("jpg")
		return c.Send(data)
	})
	app.Get("/s/d/:code", limiter.New(limiter.Config{Max: 120, Expiration: time.Minute}), func(c fiber.Ctx) error {
		code := c.Params("code")
		if !inviteCode.MatchString(code) {
			return fiber.ErrNotFound
		}
		// Never join a room or expose its players on a preview fetch.
		var d Duel
		err := s.db.Select("code", "track", "reward", "variety").Where("code = ? AND cancelled = false AND winner = 0 AND expires_at > ?", code, time.Now()).First(&d).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return fiber.ErrNotFound
		}
		if err != nil {
			return fiber.ErrServiceUnavailable
		}
		c.Set("Cache-Control", "no-store")
		c.Type("html", "utf-8")
		return cardPage.Execute(c.Response().BodyWriter(), s.duelPreview(d))
	})
}
