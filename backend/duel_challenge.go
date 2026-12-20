package main

import (
	"errors"
	"fmt"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type duelChallenge struct {
	Code  string `json:"code"`
	Host  string `json:"host"`
	Track string `json:"track"`
}

func (d Duel) challenge() duelChallenge {
	return duelChallenge{Code: d.Code, Host: d.Host.Name, Track: d.Track}
}

func (s *service) pendingChallenge(id int64) (duelChallenge, bool) {
	var d Duel
	err := s.db.Where("invitee_id = ? AND guest_player_id = 0 AND cancelled = false AND winner = 0 AND expires_at > ?", id, time.Now()).
		Order("created_at DESC").Take(&d).Error
	return d.challenge(), err == nil
}

func (s *service) duelChallengeRoutes(member fiber.Router) {
	key := func(c fiber.Ctx) string { return fmt.Sprint(c.Locals("player")) }
	member.Get("/duels/opponents", limiter.New(limiter.Config{Max: 60, Expiration: time.Minute, KeyGenerator: key}), func(c fiber.Ctx) error {
		query := strings.TrimSpace(c.Query("q"))
		if utf8.RuneCountInString(query) > 80 {
			return fail(c, 400, errInput)
		}
		id := c.Locals("player").(int64)
		online := s.online.ids()
		db := s.db.Model(&Player{}).Select("id", "name", "photo").Where("id <> ?", id)
		if query != "" {
			db = db.Where("strpos(lower(name), lower(?)) > 0", query)
		}
		var rows []Player
		if len(online) > 0 {
			db = db.Order(clause.OrderBy{Expression: clause.Expr{SQL: "(id IN ?) DESC, name ASC, id ASC", Vars: []any{online}}})
		} else {
			db = db.Order("name ASC, id ASC")
		}
		if err := db.Limit(24).Find(&rows).Error; err != nil {
			return fail(c, 503, err)
		}
		players := make([]fiber.Map, 0, len(rows))
		for _, p := range rows {
			players = append(players, fiber.Map{"id": strconv.FormatInt(p.ID, 10), "name": p.Name, "photo": p.Photo, "online": slices.Contains(online, p.ID)})
		}
		return c.JSON(fiber.Map{"players": players})
	})
	member.Post("/duels/:code/challenge", limiter.New(limiter.Config{Max: 5, Expiration: time.Minute, KeyGenerator: key}), s.sendDuelChallenge)
}

var errChallengeSent = errors.New("A challenger has already been invited to this room.")

func (s *service) sendDuelChallenge(c fiber.Ctx) error {
	var input struct {
		Opponent string `json:"opponent"`
	}
	if c.Bind().Body(&input) != nil {
		return fail(c, 400, errInput)
	}
	host := c.Locals("player").(int64)
	id, err := strconv.ParseInt(input.Opponent, 10, 64)
	if err != nil || id <= 0 || id == host {
		return fail(c, 400, errInput)
	}
	var room *Duel
	err = s.db.Transaction(func(tx *gorm.DB) error {
		var err error
		room, err = lockDuel(tx, c.Params("code"))
		if err != nil {
			return err
		}
		if room.Host.PlayerID != host || room.Guest.PlayerID != 0 || room.Cancelled || room.Winner != 0 || !time.Now().Before(room.ExpiresAt) {
			return errDuel
		}
		if room.InviteeID != nil {
			return errChallengeSent
		}
		var recipient Player
		if err = tx.Select("id").Take(&recipient, id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errInput
			}
			return err
		}
		room.InviteeID = &id
		return tx.Model(room).Update("invitee_id", id).Error
	})
	if err != nil {
		switch {
		case errors.Is(err, errInput):
			return fail(c, 400, err)
		case errors.Is(err, errDuel), errors.Is(err, errChallengeSent):
			return fail(c, 409, err)
		default:
			return fail(c, 503, err)
		}
	}
	s.online.challenge(id, room.challenge())
	target := s.origin + "/?" + url.Values{"invite": {"d_" + room.Code}}.Encode()
	delivered := s.botToken != "" && s.sendBotMessage(fiber.Map{
		"chat_id": id,
		"text":    fmt.Sprintf("%s challenged you to a ChiliRun duel on %s! Join the battle now!", room.Host.Name, bridgeNames[room.Track]),
		"reply_markup": fiber.Map{"inline_keyboard": [][]fiber.Map{{
			{"text": "Join the battle", "web_app": fiber.Map{"url": target}},
		}}},
	}) == nil
	return c.JSON(fiber.Map{"telegram": delivered})
}
