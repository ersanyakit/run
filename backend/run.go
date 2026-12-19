package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"strconv"
	"time"

	"github.com/gofiber/contrib/v3/socketio"
	"github.com/gofiber/contrib/v3/websocket"
	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const gapMM int64 = 12000
const turnDuration = 420 * time.Millisecond

func runSpeed(mm int64) int64 { return min(12500, 6400+mm/140) }

const jumpDuration = 720 * time.Millisecond
const runLifetime = 30 * time.Minute

var errRun = errors.New("This run ended. Start a new run.")
var errInput = errors.New("Invalid run update.")

type drop struct {
	Number  int64  `json:"number"`
	At      int64  `json:"at"`
	Lane    int    `json:"lane"`
	Variety string `json:"variety"`
	High    bool   `json:"high"`
}
type runState struct {
	ID              string  `json:"id"`
	Sequence        int64   `json:"sequence"`
	MM              int64   `json:"mm"`
	Lane            int     `json:"lane"`
	Drops           []drop  `json:"drops"`
	Eligible        []int64 `json:"eligible"`
	Claimed         []drop  `json:"claimed"`
	Collected       int64   `json:"collected"`
	LimitMM         int64   `json:"limitMM"`
	RouteMM         int64   `json:"routeMM"`
	Reverse         bool    `json:"reverse"`
	SpeedMM         int64   `json:"speedMM"`
	JumpRemainingMS int64   `json:"jumpRemainingMS"`
	Closed          bool    `json:"closed"`
}
type tick struct {
	ID       string  `json:"id"`
	Sequence int64   `json:"sequence"`
	Lane     int     `json:"lane"`
	Claim    []int64 `json:"claim"`
	Finish   bool    `json:"finish"`
	Jump     bool    `json:"jump"`
	Turn     bool    `json:"turn"`
}

func dropAt(run Run, n int64) drop {
	data := mac(run.Seed, strconv.FormatInt(n, 10))
	return drop{Number: n, At: n*gapMM + 2000 + int64(binary.BigEndian.Uint16(data[2:4])%4500),
		Lane: int(data[0] % 3), Variety: varieties[(int(run.Seed[0])+int(n))%len(varieties)], High: n%4 == 3}
}
func snapshot(tx *gorm.DB, r Run, claimed []drop) (runState, error) {
	result := runState{ID: r.ID, Sequence: r.Sequence, MM: r.MM, Lane: r.Lane, LimitMM: r.LimitMM, RouteMM: r.RouteMM, Reverse: r.Reverse, SpeedMM: runSpeed(r.MM), JumpRemainingMS: max(0, time.Until(r.JumpedAt.Add(jumpDuration)).Milliseconds()), Closed: r.ClosedAt != nil,
		Drops: []drop{}, Eligible: []int64{}, Claimed: claimed}
	if result.Claimed == nil {
		result.Claimed = []drop{}
	}
	if time.Since(r.TurnedAt) < turnDuration {
		result.SpeedMM = 0
	}
	low, high := max(0, r.RouteMM-96000)/gapMM, min(r.LimitMM, r.RouteMM+96000)/gapMM
	var passed []int64
	if err := tx.Model(&RunDrop{}).Where("run_id = ? AND number BETWEEN ? AND ?", r.ID, low, high).Pluck("number", &passed).Error; err != nil {
		return result, err
	}
	retired := make(map[int64]bool, len(passed))
	for _, n := range passed {
		retired[n] = true
	}
	for n := low; n <= high; n++ {
		d := dropAt(r, n)
		if retired[n] || d.At > r.LimitMM || (!r.Reverse && d.At <= r.RouteMM) || (r.Reverse && d.At >= r.RouteMM) {
			continue
		}
		result.Drops = append(result.Drops, d)
	}
	q := tx.Model(&RunDrop{}).Where("run_id = ?", r.ID)
	if err := q.Where("claimed = false AND eligible = true").Order("number").Limit(16).Pluck("number", &result.Eligible).Error; err != nil {
		return result, err
	}
	err := tx.Model(&RunDrop{}).Where("run_id = ? AND claimed = true", r.ID).Count(&result.Collected).Error
	return result, err
}
func (s *service) startRun(id int64, socketID string, course string, limit int64) (runState, error) {
	var state runState
	now := time.Now().UTC()
	err := s.db.Transaction(func(tx *gorm.DB) error {
		player, err := lockPlayer(tx, id)
		if err != nil {
			return err
		}
		var r Run
		if player.RunID != "" {
			err = tx.First(&r, "id = ? AND player_id = ?", player.RunID, id).Error
			if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
		}
		if r.ID != "" && !r.GPS && r.CourseKey == course && r.LimitMM == limit && r.ClosedAt == nil && now.Sub(r.LastTick) <= 90*time.Second && now.Sub(r.StartedAt) < runLifetime {
			// Resume at the same checkpoint. Time spent disconnected earns no distance.
			r.LastTick = now
			r.SocketID = socketID
			if err := tx.Save(&r).Error; err != nil {
				return err
			}
		} else {
			if r.ID != "" && r.ClosedAt == nil {
				if err := tx.Model(&r).Update("closed_at", now).Error; err != nil {
					return err
				}
			}
			r = Run{ID: randomID(18), PlayerID: id, Seed: randomBytes(32), Lane: 1, LastTick: now, StartedAt: now, SocketID: socketID, CourseKey: course, LimitMM: limit}
			if err := tx.Create(&r).Error; err != nil {
				return err
			}
			if err := tx.Model(&player).Update("run_id", r.ID).Error; err != nil {
				return err
			}
		}
		state, err = snapshot(tx, r, nil)
		return err
	})
	return state, err
}
func (s *service) tickRun(id int64, socketID string, input tick) (runState, error) {
	var state runState
	if len(input.ID) != 24 || input.Sequence < 1 || input.Lane < 0 || input.Lane > 2 || len(input.Claim) > 16 {
		return state, errInput
	}
	now := time.Now().UTC()
	err := s.db.Transaction(func(tx *gorm.DB) error {
		player, err := lockPlayer(tx, id)
		if err != nil {
			return err
		}
		if player.RunID != input.ID {
			return errRun
		}
		var r Run
		if err := tx.First(&r, "id = ? AND player_id = ?", input.ID, id).Error; err != nil {
			return err
		}
		if r.SocketID != socketID || r.GPS || r.LimitMM == 0 {
			return errRun
		}
		if input.Sequence <= r.Sequence {
			state, err = snapshot(tx, r, nil)
			return err
		}
		if r.ClosedAt != nil || now.Sub(r.LastTick) > 90*time.Second || now.Sub(r.StartedAt) > runLifetime {
			return errRun
		}
		elapsed := now.Sub(r.LastTick)
		if elapsed < 60*time.Millisecond && !input.Finish {
			state, err = snapshot(tx, r, nil)
			return err
		}
		oldMM, from := r.MM, r.RouteMM
		speed := runSpeed(r.MM)
		if !input.Finish && now.Sub(r.TurnedAt) >= turnDuration {
			step := max(0, min(elapsed.Milliseconds(), 750)) * speed / 1000
			if r.Reverse {
				r.RouteMM = max(0, from-step)
			} else {
				r.RouteMM = min(r.LimitMM, from+step)
			}
			r.MM += abs64(r.RouteMM - from)
		}
		lane := r.Lane
		if r.Reverse {
			lane = 2 - lane
		}
		low, high := min(from, r.RouteMM), max(from, r.RouteMM)
		for n := low / gapMM; n <= high/gapMM; n++ {
			d := dropAt(r, n)
			if d.At <= low || d.At > high {
				continue
			}
			crossed := now.Add(-time.Duration(abs64(r.RouteMM-d.At) * int64(time.Second) / speed))
			highEnough := !d.High || (!crossed.Before(r.JumpedAt.Add(75*time.Millisecond)) && !crossed.After(r.JumpedAt.Add(640*time.Millisecond)))
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&RunDrop{RunID: r.ID, Number: n, Eligible: lane == d.Lane && highEnough}).Error; err != nil {
				return err
			}
		}
		endpoint := from != r.RouteMM && (r.Reverse && r.RouteMM == 0 || !r.Reverse && r.RouteMM == r.LimitMM)
		if endpoint || (input.Turn && now.Sub(r.TurnedAt) >= turnDuration && (r.RouteMM > 0 && r.RouteMM < r.LimitMM)) {
			r.Reverse = !r.Reverse
			r.Lane = 2 - r.Lane
			r.TurnedAt = now
		} else if abs(r.Lane-input.Lane) == 1 && now.Sub(r.LaneChangedAt) >= 120*time.Millisecond {
			r.Lane = input.Lane
			r.LaneChangedAt = now
		}
		claimed := []drop{}
		for _, n := range input.Claim {
			update := tx.Model(&RunDrop{}).Where("run_id = ? AND number = ? AND claimed = false AND eligible = true", r.ID, n).Update("claimed", true)
			if update.Error != nil {
				return update.Error
			}
			if update.RowsAffected == 0 {
				continue
			}
			d := dropAt(r, n)
			if err := addHolding(tx, id, d.Variety, 1); err != nil {
				return err
			}
			claimed = append(claimed, d)
		}
		if input.Jump && now.Sub(r.JumpedAt) >= jumpDuration {
			r.JumpedAt = now
		}
		r.Sequence, r.LastTick = input.Sequence, now
		if input.Finish {
			r.ClosedAt = &now
		}
		if err := tx.Save(&r).Error; err != nil {
			return err
		}
		if err := tx.Model(&player).Updates(map[string]any{
			"earned": gorm.Expr("earned + ?", len(claimed)), "best_mm": max(player.BestMM, r.MM),
			"total_mm": gorm.Expr("total_mm + ?", r.MM-oldMM),
		}).Error; err != nil {
			return err
		}
		state, err = snapshot(tx, r, claimed)
		return err
	})
	return state, err
}
func abs64(i int64) int64 {
	if i < 0 {
		return -i
	}
	return i
}
func abs(i int) int {
	if i < 0 {
		return -i
	}
	return i
}

func (s *service) sockets(app *fiber.App) {
	socketio.EnablePolling = true
	socketio.PollingMaxBufferSize = 8 * 1024
	socketio.PollQueueMaxFrames = 96
	socketio.MaxPollWait = 8 * time.Second
	socketio.On("run.start", func(event *socketio.EventPayload) {
		session, ok := event.Kws.GetAttribute("session").(Session)
		if !ok || !session.ExpiresAt.After(time.Now()) {
			socketReply(event, nil, errAuth)
			return
		}
		var start struct {
			Course  string `json:"course"`
			LimitMM int64  `json:"limitMM"`
		}
		if len(event.Data) > 512 || json.Unmarshal(event.Data, &start) != nil || len(start.Course) < 1 || len(start.Course) > 48 || start.LimitMM < 18000 || start.LimitMM > 1500000 {
			socketReply(event, nil, errInput)
			return
		}
		state, err := s.startRun(session.PlayerID, event.SocketUUID, start.Course, start.LimitMM)
		socketReply(event, state, err)
	})
	socketio.On("run.tick", func(event *socketio.EventPayload) {
		session, ok := event.Kws.GetAttribute("session").(Session)
		if !ok || !session.ExpiresAt.After(time.Now()) {
			socketReply(event, nil, errAuth)
			return
		}
		var input tick
		if len(event.Data) > 4096 || json.Unmarshal(event.Data, &input) != nil {
			socketReply(event, nil, errInput)
			return
		}
		state, err := s.tickRun(session.PlayerID, event.SocketUUID, input)
		socketReply(event, state, err)
	})
	guard := func(c fiber.Ctx) error {
		origin := c.Get("Origin")
		if origin != s.origin {
			// Same-origin browser polling GETs can be sent without an Origin header.
			if origin != "" || c.Query("transport") != "polling" || c.Method() != fiber.MethodGet ||
				c.Get("Sec-Fetch-Site") == "cross-site" {
				return fiber.ErrForbidden
			}
		}
		return c.Next()
	}
	openLimit := limiter.New(limiter.Config{
		Max: 300, Expiration: time.Minute,
		Next: func(c fiber.Ctx) bool { return c.Query("sid") != "" },
	})
	handler := socketio.New(func(socket *socketio.Websocket) {
		var auth struct {
			Token string `json:"token"`
		}
		if json.Unmarshal(socket.HandshakeAuth(), &auth) != nil {
			socket.Close()
			return
		}
		session, err := s.authenticate(auth.Token)
		if err != nil {
			socket.Close()
			return
		}
		socket.SetAttribute("session", session)
		socket.EmitArgs("runner.ready")
	}, websocket.Config{Origins: []string{s.origin}, HandshakeTimeout: 5 * time.Second})
	app.Get("/socket.io/", guard, openLimit, handler)
	app.Post("/socket.io/", guard, openLimit, handler)
}
func socketReply(event *socketio.EventPayload, state any, err error) {
	response := struct {
		State any    `json:"state,omitempty"`
		Error string `json:"error,omitempty"`
	}{State: state}
	if err != nil {
		response.State = nil
		response.Error = publicError(err)
	}
	data, _ := json.Marshal(response)
	_ = event.Ack(data)
}
