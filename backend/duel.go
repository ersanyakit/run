package main

import (
	"crypto/rand"
	"errors"
	"math/big"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const duelDistance int64 = 400000

var errDuel = errors.New("This duel is full, expired or no longer available.")

type experience struct {
	Collected int64 `json:"collected"`
	Days      int64 `json:"days"`
	XP        int64 `json:"xp"`
}

func playerXP(p Player, now time.Time) experience {
	days := max(0, int64(now.Sub(p.CreatedAt)/(24*time.Hour)))
	return experience{Collected: p.Earned, Days: days, XP: p.Earned + days*10}
}
func newSeat(p Player) DuelSeat {
	return DuelSeat{PlayerID: p.ID, Name: p.Name, Stats: playerXP(p, time.Now())}
}

type DuelSeat struct {
	Stats    experience `gorm:"embedded;embeddedPrefix:stats_"`
	PlayerID int64      `gorm:"index"`
	Name     string
	RunID    string
	Seen     time.Time
	MM       int64
}
type Duel struct {
	CreatedAt time.Time
	Reward    int64
	Variety   string
	Paid      bool
	Code      string `gorm:"primaryKey;size:16"`
	Seed      []byte
	Host      DuelSeat  `gorm:"embedded;embeddedPrefix:host_"`
	Guest     DuelSeat  `gorm:"embedded;embeddedPrefix:guest_"`
	ExpiresAt time.Time `gorm:"index"`
	Start     time.Time
	Track     string
	Winner    int64
	Cancelled bool
	InviteeID *int64 `gorm:"index"`
}

type duelState struct {
	Stats       experience `json:"stats"`
	Paid        bool       `json:"paid"`
	Opponent    string     `json:"opponent"`
	MM          int64      `json:"mm"`
	Phase       string     `json:"phase"`
	RemainingMS int64      `json:"remainingMS"`
	Result      string     `json:"result,omitempty"`
	Boost       bool       `json:"boost"`
}

func (d *Duel) seats(id int64) (*DuelSeat, *DuelSeat) {
	if id == d.Host.PlayerID {
		return &d.Host, &d.Guest
	}
	if id != 0 && id == d.Guest.PlayerID {
		return &d.Guest, &d.Host
	}
	return nil, nil
}

func lockDuel(tx *gorm.DB, code string) (*Duel, error) {
	var d Duel
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&d, "code = ?", code).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, errDuel
	}
	return &d, err
}

func (d *Duel) availableTo(id int64) bool {
	return d.InviteeID == nil || id == d.Host.PlayerID || id == *d.InviteeID || id == d.Guest.PlayerID
}

func (s *service) duelRoutes(member fiber.Router) {
	s.duelChallengeRoutes(member)
	view := func(d *Duel) fiber.Map {
		return fiber.Map{"hostStats": d.Host.Stats, "guestStats": d.Guest.Stats, "reward": d.Reward, "variety": d.Variety, "track": d.Track, "code": d.Code, "link": s.duelURL(d.Code), "host": d.Host.Name, "guest": d.Guest.Name, "joined": d.Guest.PlayerID != 0, "targeted": d.InviteeID != nil}
	}
	member.Post("/duels", limiter.New(limiter.Config{Max: 30, Expiration: time.Minute}), func(c fiber.Ctx) error {
		var input struct {
			Track  string `json:"track"`
			Reward int64  `json:"reward"`
		}
		if c.Bind().Body(&input) != nil || !validTrack(input.Track) || !validReward(input.Reward) {
			return fail(c, 400, errInput)
		}
		var d Duel
		err := s.db.Transaction(func(tx *gorm.DB) error {
			p, err := lockPlayer(tx, c.Locals("player").(int64))
			if err != nil {
				return err
			}
			var previous []string
			if err := tx.Model(&Duel{}).Where("host_player_id = ?", p.ID).Order("created_at desc").Limit(1).Pluck("variety", &previous).Error; err != nil {
				return err
			}
			pool := make([]string, 0, len(varieties))
			for _, kind := range varieties {
				if len(previous) == 0 || kind != previous[0] {
					pool = append(pool, kind)
				}
			}
			index, err := rand.Int(rand.Reader, big.NewInt(int64(len(pool))))
			if err != nil {
				return err
			}
			d = Duel{Track: input.Track, Reward: input.Reward, Variety: pool[index.Int64()], Code: randomID(12), Seed: randomBytes(32), Host: newSeat(p), ExpiresAt: time.Now().UTC().Add(24 * time.Hour)}
			return tx.Create(&d).Error
		})
		if err != nil {
			return fail(c, 503, err)
		}
		return c.Status(201).JSON(view(&d))
	})
	member.Get("/duels/:code", func(c fiber.Ctx) error {
		var d Duel
		if err := s.db.First(&d, "code = ?", c.Params("code")).Error; err != nil {
			return fail(c, 404, errDuel)
		}
		me, _ := d.seats(c.Locals("player").(int64))
		if !d.availableTo(c.Locals("player").(int64)) || (me == nil && d.Guest.PlayerID != 0) || d.Cancelled || d.Winner != 0 || !time.Now().Before(d.ExpiresAt) {
			return fail(c, 409, errDuel)
		}
		result := view(&d)
		result["member"] = me != nil
		return c.JSON(result)
	})
	member.Post("/duels/:code/:action", func(c fiber.Ctx) error {
		id := c.Locals("player").(int64)
		var d *Duel
		err := s.db.Transaction(func(tx *gorm.DB) error {
			var err error
			d, err = lockDuel(tx, c.Params("code"))
			if err != nil {
				return err
			}
			now := time.Now().UTC()
			me, _ := d.seats(id)
			if d.Cancelled || d.Winner != 0 || !now.Before(d.ExpiresAt) {
				return errDuel
			}
			switch c.Params("action") {
			case "join":
				if me != nil {
					return nil
				}
				if !d.availableTo(id) || d.Guest.PlayerID != 0 {
					return errDuel
				}
				var p Player
				if err := tx.First(&p, id).Error; err != nil {
					return err
				}
				d.Guest = newSeat(p)
				d.ExpiresAt = now.Add(24 * time.Hour)
			case "leave":
				if me == nil {
					return errDuel
				}
				d.leave(id, now)
			default:
				return errInput
			}
			return tx.Save(d).Error
		})
		if err != nil {
			return fail(c, 409, err)
		}
		return c.JSON(view(d))
	})
}

func validReward(n int64) bool { return n >= 1000 && n <= 5000 && n%1000 == 0 }

// The duel is already locked. Record payment in the same transaction as the
// winning tick and inventory update. Leaving early cannot generate a prize.
func (d *Duel) commitTick(tx *gorm.DB, state *duelState, r Run) error {
	if !d.Paid && d.Winner == r.PlayerID && r.MM >= duelDistance {
		if err := addHolding(tx, d.Winner, d.Variety, d.Reward); err != nil {
			return err
		}
		d.Paid = true
	}
	state.Paid = d.Paid
	return tx.Save(d).Error
}

func validTrack(track string) bool {
	_, ok := bridgeNames[track]
	return ok
}

func (d *Duel) leave(id int64, now time.Time) {
	if d.Winner != 0 || d.Cancelled {
		return
	}
	_, peer := d.seats(id)
	if d.Start.IsZero() || now.Before(d.Start) {
		d.Cancelled = true
	} else {
		d.Winner = peer.PlayerID
	}
}

// Both maps must be loaded and ticking before the shared countdown can begin.
// The room row lock serializes starts, score updates and forfeits.
func (d *Duel) update(r *Run, now time.Time, finish bool) *duelState {
	me, peer := d.seats(r.PlayerID)
	me.Seen = now
	me.MM = r.MM
	if finish {
		d.leave(r.PlayerID, now)
	}
	if d.Start.IsZero() && !d.Cancelled && peer.RunID != "" && now.Sub(peer.Seen) < presenceTTL {
		d.Start = now.Add(3 * time.Second)
	}
	if d.Winner == 0 && !d.Cancelled {
		d.ExpiresAt = now.Add(24 * time.Hour)
		if me.MM >= duelDistance {
			d.Winner = me.PlayerID
		}
	}
	result := &duelState{Stats: peer.Stats, Paid: d.Paid, Opponent: peer.Name, MM: peer.MM, Boost: now.Before(r.BoostUntil)}
	switch {
	case d.Cancelled || d.Winner != 0:
		result.Phase = "done"
		switch {
		case d.Cancelled:
			result.Result = "cancelled"
		case d.Winner == r.PlayerID:
			result.Result = "won"
		default:
			result.Result = "lost"
		}
		if r.ClosedAt == nil {
			r.ClosedAt = &now
		}
	case d.Start.IsZero():
		result.Phase = "waiting"
	case now.Before(d.Start):
		result.Phase = "countdown"
		result.RemainingMS = d.Start.Sub(now).Milliseconds()
	default:
		result.Phase = "racing"
	}
	return result
}

func (s *runState) setDuel(info *duelState) {
	s.Duel = info
	if info != nil && info.Phase != "racing" {
		s.SpeedMM = 0
	}
}
