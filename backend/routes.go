package main

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"gorm.io/gorm"
)

type publicPlayer struct {
	BestScore int64  `json:"bestScore"`
	ID        string `json:"id"`
	Name      string `json:"name"`
	Photo     string `json:"photo"`
	BestMM    int64  `json:"bestMM"`
	TotalMM   int64  `json:"totalMM"`
	Earned    int64  `json:"earned"`
}

func playerView(p Player) publicPlayer {
	return publicPlayer{BestScore: p.BestScore, ID: fmt.Sprint(p.ID), Name: p.Name, Photo: p.Photo, BestMM: p.BestMM, TotalMM: p.TotalMM, Earned: p.Earned}
}
func publicError(err error) string {
	for _, known := range []error{errAuth, errPacket, errBalance, errRun, errInput, errDuel} {
		if errors.Is(err, known) {
			return known.Error()
		}
	}
	return "Something went wrong. Please try again."
}
func tokenFrom(c fiber.Ctx) string { return strings.TrimPrefix(c.Get("Authorization"), "Bearer ") }
func fail(c fiber.Ctx, status int, err error) error {
	return c.Status(status).JSON(fiber.Map{"error": publicError(err)})
}
func (s *service) link(code string) string {
	if s.appName != "" {
		return "https://t.me/" + s.botName + "/" + s.appName + "?startapp=" + code
	}
	return "https://t.me/" + s.botName + "?start=" + code
}
func validCharacter(value string) bool {
	switch value {
	case "sumo", "sheikh", "athlete", "bald", "mei", "blonde", "noor", "mali", "max":
		return true
	}
	return false
}
func (s *service) routes(app *fiber.App) {
	s.sockets(app)
	app.Post("/telegram/webhook", s.webhook)
	api := app.Group("/api", func(c fiber.Ctx) error {
		c.Set("Cache-Control", "no-store")
		c.Set("X-Content-Type-Options", "nosniff")
		return c.Next()
	})
	api.Get("/health", func(c fiber.Ctx) error { return c.JSON(fiber.Map{"ok": true}) })
	api.Post("/telegram/login", limiter.New(limiter.Config{Max: 45, Expiration: time.Minute}), func(c fiber.Ctx) error {
		var input struct {
			InitData string `json:"initData"`
			Invite   string `json:"invite"`
		}
		if c.Bind().Body(&input) != nil {
			return fail(c, 400, errInput)
		}
		token, id, notice, err := s.login(input.InitData, tokenFrom(c), input.Invite)
		if err != nil {
			if errors.Is(err, errAuth) {
				return fail(c, 401, err)
			}
			return fail(c, 503, err)
		}
		result, err := s.profile(id)
		if err != nil {
			return fail(c, 503, err)
		}
		result["token"], result["notice"] = token, notice
		return c.JSON(result)
	})
	s.publicCards(api)
	s.duelPreviews(app)
	s.cardHandlers(app, true, []string{"/s/:code"}, s.shortCard, func(code string) string { return s.origin + "/s/" + code })
	member := api.Group("", func(c fiber.Ctx) error {
		session, err := s.authenticate(tokenFrom(c))
		if err != nil {
			if errors.Is(err, errAuth) {
				return fail(c, 401, err)
			}
			return fail(c, 503, err)
		}
		c.Locals("player", session.PlayerID)
		return c.Next()
	})
	s.duelRoutes(member)
	member.Post("/character", func(c fiber.Ctx) error {
		var input struct {
			Character string `json:"character"`
		}
		if c.Bind().Body(&input) != nil || !validCharacter(input.Character) {
			return fail(c, 400, errInput)
		}
		if err := s.db.Model(&Player{}).Where("id = ?", c.Locals("player").(int64)).Update("character", input.Character).Error; err != nil {
			return fail(c, 503, err)
		}
		return c.JSON(input)
	})
	member.Get("/me", func(c fiber.Ctx) error {
		result, err := s.profile(c.Locals("player").(int64))
		if err != nil {
			return fail(c, 503, err)
		}
		return c.JSON(result)
	})
	member.Get("/online", func(c fiber.Ctx) error {
		type onlinePlayer struct {
			Name  string `json:"name"`
			Photo string `json:"photo"`
			Self  bool   `json:"self"`
		}
		players := []onlinePlayer{}
		ids := s.online.ids()
		if len(ids) > 0 {
			err := s.db.Model(&Player{}).Select("name, photo, id = ? AS self", c.Locals("player").(int64)).
				Where("id IN ?", ids).Order("self DESC, name ASC, id ASC").Scan(&players).Error
			if err != nil {
				return fail(c, 503, err)
			}
		}
		return c.JSON(fiber.Map{"players": players})
	})
	member.Post("/cards", limiter.New(limiter.Config{Max: 30, Expiration: time.Minute, KeyGenerator: func(c fiber.Ctx) string { return fmt.Sprint(c.Locals("player")) }}), s.createCard)
	member.Post("/cards/boost", limiter.New(limiter.Config{Max: 12, Expiration: time.Minute, KeyGenerator: func(c fiber.Ctx) string { return fmt.Sprint(c.Locals("player")) }}), s.shareBoost)
	member.Get("/leaderboard", func(c fiber.Ctx) error {
		rows, err := s.rankings(c.Query("by") == "score")
		if err != nil {
			return fail(c, 503, err)
		}
		list := make([]publicPlayer, 0, len(rows))
		for _, p := range rows {
			list = append(list, playerView(p))
		}
		return c.JSON(fiber.Map{"players": list})
	})
	member.Get("/referrals", func(c fiber.Ctx) error {
		id := c.Locals("player").(int64)
		offset, err := strconv.Atoi(c.Query("offset", "0"))
		if err != nil || offset < 0 {
			return fail(c, 400, errInput)
		}
		people, err := s.referrals(id, offset)
		if err != nil {
			return fail(c, 503, err)
		}
		return c.JSON(fiber.Map{"players": people})
	})
	member.Post("/pepper-invites", func(c fiber.Ctx) error {
		if !s.packets {
			return c.SendStatus(404)
		}
		var input struct {
			Variety string `json:"variety"`
		}
		if c.Bind().Body(&input) != nil || !permittedVariety(input.Variety) {
			return fail(c, 400, errInput)
		}
		id := c.Locals("player").(int64)
		p := Packet{Code: randomID(12), OwnerID: id, Variety: input.Variety, Remaining: 1, ExpiresAt: time.Now().UTC().Add(24 * time.Hour)}
		err := s.db.Transaction(func(tx *gorm.DB) error {
			update := tx.Model(&Holding{}).Where("player_id = ? AND variety = ? AND count >= ?", id, input.Variety, 1).Update("count", gorm.Expr("count - 1"))
			if update.Error != nil {
				return update.Error
			}
			if update.RowsAffected != 1 {
				return errBalance
			}
			return tx.Create(&p).Error
		})
		if errors.Is(err, errBalance) {
			return fail(c, 409, err)
		}
		if err != nil {
			return fail(c, 503, err)
		}
		return c.Status(201).JSON(fiber.Map{"link": s.link("p_" + p.Code), "expiresAt": p.ExpiresAt})
	})
}
func (s *service) profile(id int64) (fiber.Map, error) {
	var p Player
	if err := s.db.First(&p, id).Error; err != nil {
		return nil, err
	}
	var rows []Holding
	if err := s.db.Where("player_id = ?", id).Find(&rows).Error; err != nil {
		return nil, err
	}
	inventory := make(map[string]int64, len(rows))
	for _, h := range rows {
		inventory[h.Variety] = h.Count
	}
	var referrals int64
	if err := s.db.Model(&Player{}).Where("referrer_id = ?", id).Count(&referrals).Error; err != nil {
		return nil, err
	}
	people, err := s.referrals(id, 0)
	if err != nil {
		return nil, err
	}
	if p.Checkpoint != nil && p.RunID != "" {
		var current Run
		if err := s.db.Select("id", "mm", "reverse", "closed_at", "duel_code", "course_key").First(&current, "id = ? AND player_id = ?", p.RunID, id).Error; err == nil && current.ClosedAt == nil && current.DuelCode == "" && current.openStreets() {
			p.Checkpoint.ID = current.ID
			p.Checkpoint.MM = current.MM
			p.Checkpoint.Reverse = current.Reverse
		}
	}
	p.Daily.advance(time.Now(), 0, 0)
	return fiber.Map{"daily": p.Daily, "character": p.Character, "stats": playerXP(p, time.Now()), "checkpoint": p.Checkpoint, "player": playerView(p), "peppers": inventory, "referrals": referrals, "referredPlayers": people, "referralLink": s.link("r_" + p.InviteCode),
		"flags": fiber.Map{"runner": true, "pepperPackets": s.packets, "farming": false, "construction": false, "wallet": false}}, nil
}

func (s *service) referrals(id int64, offset int) ([]publicPlayer, error) {
	var referred []Player
	if err := s.db.Where("referrer_id = ?", id).Order("created_at DESC, id DESC").Offset(offset).Limit(50).Find(&referred).Error; err != nil {
		return nil, err
	}
	people := make([]publicPlayer, 0, len(referred))
	for _, p := range referred {
		people = append(people, playerView(p))
	}
	return people, nil
}

func (s *service) rankings(byScore bool) ([]Player, error) {
	var rows []Player
	query := s.db.Select("id, name, photo, best_score, total_mm, best_mm, earned").Where("total_mm > 0")
	if byScore {
		query = query.Where("best_score > 0").Order("best_score DESC")
	}
	err := query.Order("total_mm DESC, id ASC").Limit(50).Find(&rows).Error
	return rows, err
}
