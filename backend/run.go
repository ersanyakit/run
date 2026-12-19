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
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const gapMM int64 = 12000
const speedMM int64 = 8000
const runLifetime = 30 * time.Minute

var errRun = errors.New("Koşu kapandı. Yeni bir koşu başlat.")
var errInput = errors.New("Koşu girdisi geçersiz")

type drop struct {
	Number  int64  `json:"number"`
	At      int64  `json:"at"`
	Lane    int    `json:"lane"`
	Variety string `json:"variety"`
}
type runState struct {
	ID        string  `json:"id"`
	Sequence  int64   `json:"sequence"`
	MM        int64   `json:"mm"`
	Lane      int     `json:"lane"`
	Drops     []drop  `json:"drops"`
	Eligible  []int64 `json:"eligible"`
	Claimed   []drop  `json:"claimed"`
	Collected int64   `json:"collected"`
	Closed    bool    `json:"closed"`
}
type tick struct {
	ID       string  `json:"id"`
	Sequence int64   `json:"sequence"`
	Lane     int     `json:"lane"`
	Claim    []int64 `json:"claim"`
	Finish   bool    `json:"finish"`
}

func dropAt(run Run, n int64) drop {
	data := mac(run.Seed, strconv.FormatInt(n, 10))
	return drop{Number: n, At: n*gapMM + 2000 + int64(binary.BigEndian.Uint16(data[2:4])%4500),
		Lane: int(data[0] % 3), Variety: varieties[int(data[1])%len(varieties)]}
}
func snapshot(tx *gorm.DB, r Run, claimed []drop) (runState, error) {
	result := runState{ID: r.ID, Sequence: r.Sequence, MM: r.MM, Lane: r.Lane, Closed: r.ClosedAt != nil,
		Drops: []drop{}, Eligible: []int64{}, Claimed: claimed}
	if result.Claimed == nil {
		result.Claimed = []drop{}
	}
	for n := r.MM / gapMM; n < r.MM/gapMM+9; n++ {
		d := dropAt(r, n)
		if d.At > r.MM {
			result.Drops = append(result.Drops, d)
		}
	}
	q := tx.Model(&RunDrop{}).Where("run_id = ?", r.ID)
	if err := q.Where("claimed = false").Order("number").Limit(16).Pluck("number", &result.Eligible).Error; err != nil {
		return result, err
	}
	err := tx.Model(&RunDrop{}).Where("run_id = ? AND claimed = true", r.ID).Count(&result.Collected).Error
	return result, err
}
func (s *service) startRun(id int64, socketID string) (runState, error) {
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
		if r.ID != "" && r.ClosedAt == nil && now.Sub(r.LastTick) <= 35*time.Second && now.Sub(r.StartedAt) < runLifetime {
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
			r = Run{ID: randomID(18), PlayerID: id, Seed: randomBytes(32), Lane: 1, LastTick: now, StartedAt: now, SocketID: socketID}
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
		if r.SocketID != socketID {
			return errRun
		}
		if input.Sequence <= r.Sequence {
			state, err = snapshot(tx, r, nil)
			return err
		}
		if r.ClosedAt != nil || now.Sub(r.LastTick) > 35*time.Second || now.Sub(r.StartedAt) > runLifetime {
			return errRun
		}
		elapsed := now.Sub(r.LastTick)
		if elapsed < 60*time.Millisecond && !input.Finish {
			state, err = snapshot(tx, r, nil)
			return err
		}
		oldMM := r.MM
		if !input.Finish {
			r.MM += max(0, min(elapsed.Milliseconds(), 750)) * speedMM / 1000
		}
		startLane := r.Lane
		if abs(r.Lane-input.Lane) == 1 && now.Sub(r.LaneChangedAt) >= 140*time.Millisecond {
			r.Lane = input.Lane
			r.LaneChangedAt = now
		}
		for n := oldMM / gapMM; n <= r.MM/gapMM; n++ {
			d := dropAt(r, n)
			if oldMM < d.At && d.At <= r.MM && d.Lane == startLane {
				if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&RunDrop{RunID: r.ID, Number: n}).Error; err != nil {
					return err
				}
			}
		}
		claimed := []drop{}
		for _, n := range input.Claim {
			update := tx.Model(&RunDrop{}).Where("run_id = ? AND number = ? AND claimed = false", r.ID, n).Update("claimed", true)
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
func abs(i int) int {
	if i < 0 {
		return -i
	}
	return i
}

func (s *service) sockets(app *fiber.App) {
	socketio.On("run.start", func(event *socketio.EventPayload) {
		session, ok := event.Kws.GetAttribute("session").(Session)
		if !ok || !session.ExpiresAt.After(time.Now()) {
			socketReply(event, nil, errAuth)
			return
		}
		state, err := s.startRun(session.PlayerID, event.SocketUUID)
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
	app.Get("/socket.io/", func(c fiber.Ctx) error {
		if c.Get("Origin") != s.origin {
			return fiber.ErrForbidden
		}
		return c.Next()
	}, socketio.New(func(socket *socketio.Websocket) {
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
	}, websocket.Config{Origins: []string{s.origin}, HandshakeTimeout: 5 * time.Second}))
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
