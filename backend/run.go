package main

import (
	"encoding/json"
	"errors"
	"math"
	"time"

	"github.com/gofiber/contrib/v3/socketio"
	"github.com/gofiber/contrib/v3/websocket"
	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"github.com/paulmach/orb"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const runLifetime = 30 * time.Minute

var errRun = errors.New("This run ended. Start a new run.")
var errInput = errors.New("Invalid run update.")

type drop struct {
	Number  int64   `json:"number"`
	Lat     float64 `json:"lat"`
	Lng     float64 `json:"lng"`
	Variety string  `json:"variety"`
}

func (d drop) point() orb.Point { return orb.Point{d.Lng, d.Lat} }

type runState struct {
	ID        string    `json:"id"`
	Sequence  int64     `json:"sequence"`
	MM        int64     `json:"mm"`
	Lane      int       `json:"lane"`
	Position  *location `json:"position"`
	Heading   float64   `json:"heading"`
	Speed     float64   `json:"speed"`
	GPSStatus string    `json:"gpsStatus,omitempty"`
	Drops     []drop    `json:"drops,omitempty"`
	Eligible  []int64   `json:"eligible"`
	Claimed   []drop    `json:"claimed"`
	Collected int64     `json:"collected"`
	Closed    bool      `json:"closed"`
}
type tick struct {
	ID       string    `json:"id"`
	Sequence int64     `json:"sequence"`
	Lane     int       `json:"lane"`
	Fix      *location `json:"fix"`
	Claim    []int64   `json:"claim"`
	Finish   bool      `json:"finish"`
}

func snapshot(tx *gorm.DB, r Run, claimed []drop, drops []drop, status string) (runState, error) {
	result := runState{ID: r.ID, Sequence: r.Sequence, MM: r.MM, Lane: r.Lane, Closed: r.ClosedAt != nil,
		Heading: r.Heading, Speed: r.Speed, GPSStatus: status, Eligible: []int64{}, Claimed: claimed, Drops: drops}
	if r.FixAt != 0 {
		result.Position = &location{Lat: r.Latitude, Lng: r.Longitude, Timestamp: r.FixAt}
	}
	if result.Claimed == nil {
		result.Claimed = []drop{}
	}
	if err := tx.Model(&RunDrop{}).Where("run_id = ? AND claimed = false AND eligible = true", r.ID).Order("number").Limit(16).Pluck("number", &result.Eligible).Error; err != nil {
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
		if r.ID != "" && r.GPS && r.ClosedAt == nil && now.Sub(r.LastTick) <= 90*time.Second && now.Sub(r.StartedAt) < runLifetime {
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
			r = Run{ID: randomID(18), PlayerID: id, Seed: randomBytes(32), Lane: 1, LastTick: now, StartedAt: now, SocketID: socketID, GPS: true}
			if err := tx.Create(&r).Error; err != nil {
				return err
			}
			if err := tx.Model(&player).Update("run_id", r.ID).Error; err != nil {
				return err
			}
		}
		state, err = snapshot(tx, r, nil, nil, "")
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
	var edges []roadEdge
	status := ""
	valid := input.Fix.valid(now)
	var point orb.Point
	if input.Fix != nil && !input.Finish {
		if valid {
			var lookupErr error
			edges, lookupErr = mapRoads.get(input.Fix.point())
			if lookupErr != nil {
				status = "Road map unavailable. Retrying…"
				valid = false
			} else {
				point, valid = nearRoad(input.Fix.point(), edges, min(13, max(6, input.Fix.Accuracy)))
				if !valid {
					status = "Move closer to a mapped road."
				}
			}
		} else {
			status = "Waiting for a more accurate GPS fix…"
		}
	}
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
		if r.SocketID != socketID || !r.GPS {
			return errRun
		}
		if input.Sequence <= r.Sequence {
			state, err = snapshot(tx, r, nil, nil, status)
			return err
		}
		if r.ClosedAt != nil || now.Sub(r.LastTick) > 90*time.Second || now.Sub(r.StartedAt) > runLifetime {
			return errRun
		}
		if now.Sub(r.LastTick) < 60*time.Millisecond && !input.Finish {
			state, err = snapshot(tx, r, nil, nil, status)
			return err
		}
		oldMM := r.MM
		oldLane := r.Lane
		if input.Lane != r.Lane && int(math.Abs(float64(r.Lane-input.Lane))) == 1 && now.Sub(r.LaneChangedAt) >= 140*time.Millisecond {
			r.Lane = input.Lane
			r.LaneChangedAt = now
		}
		var drops []drop
		if input.Fix != nil && !input.Finish {
			if valid && input.Fix.Timestamp > r.FixAt {
				from := orb.Point{r.Longitude, r.Latitude}
				elapsed := float64(input.Fix.Timestamp-r.FixAt) / 1000
				distance := metres(from, point)
				serverElapsed := now.Sub(r.LastGPSAt).Seconds()
				if r.FixAt == 0 || elapsed > 18 || serverElapsed > 20 {
					r.FixAt, r.LastGPSAt, r.Latitude, r.Longitude = input.Fix.Timestamp, now, point[1], point[0]
					r.Speed = 0
				} else if elapsed >= .45 && distance >= max(2.2, min(6, input.Fix.Accuracy*.50)) {
					_, middleOnRoad := nearRoad(interpolate(from, point, .5), edges, 6)
					if distance > min(elapsed, serverElapsed+.65)*10+3 || !middleOnRoad {
						status = "GPS jump ignored. Keep to the road."
						r.Speed = 0
					} else {
						r.MM += int64(math.Round(distance * 1000))
						r.Speed = min(10, distance/elapsed)
						r.Heading = bearing(from, point)
						r.FixAt, r.LastGPSAt, r.Latitude, r.Longitude = input.Fix.Timestamp, now, point[1], point[0]
						for _, d := range roadsideDrops(from, edges, r.Seed) {
							if _, gap := project(d.point(), roadEdge{from, point}); gap > 2.6 {
								continue
							}
							// Only count a pepper when the fix actually passes its position.
							x, y := delta(from, point)
							u, v := delta(from, d.point())
							along := (x*u + y*v) / (x*x + y*y)
							if along < 0 || along > 1 {
								continue
							}
							_, laneGap := project(d.point(), roadEdge{lanePosition(from, r.Heading, oldLane), lanePosition(point, r.Heading, oldLane)})
							reached := RunDrop{RunID: r.ID, Number: d.Number, Variety: d.Variety, Latitude: d.Lat, Longitude: d.Lng, Eligible: laneGap <= 1.4}
							if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&reached).Error; err != nil {
								return err
							}
						}
					}
				} else if elapsed >= 2 {
					r.Speed = 0
				}
			}
			if valid && r.FixAt != 0 {
				drops = roadsideDrops(orb.Point{r.Longitude, r.Latitude}, edges, r.Seed)
				var reached []int64
				if err := tx.Model(&RunDrop{}).Where("run_id = ?", r.ID).Pluck("number", &reached).Error; err != nil {
					return err
				}
				seen := make(map[int64]bool, len(reached))
				for _, n := range reached {
					seen[n] = true
				}
				remaining := make([]drop, 0, len(drops))
				for _, d := range drops {
					if !seen[d.Number] {
						remaining = append(remaining, d)
					}
				}
				drops = remaining
			}
		}
		if now.UnixMilli()-r.FixAt > 3500 {
			r.Speed = 0
		}
		claimed := []drop{}
		for _, n := range input.Claim {
			var visited RunDrop
			err := tx.First(&visited, "run_id = ? AND number = ? AND claimed = false AND eligible = true", r.ID, n).Error
			if errors.Is(err, gorm.ErrRecordNotFound) {
				continue
			}
			if err != nil {
				return err
			}
			if !permittedVariety(visited.Variety) {
				continue
			}
			if err := tx.Model(&visited).Update("claimed", true).Error; err != nil {
				return err
			}
			if err := addHolding(tx, id, visited.Variety, 1); err != nil {
				return err
			}
			claimed = append(claimed, drop{Number: n, Lat: visited.Latitude, Lng: visited.Longitude, Variety: visited.Variety})
		}
		r.Sequence, r.LastTick = input.Sequence, now
		if input.Finish {
			r.ClosedAt = &now
		}
		if err := tx.Save(&r).Error; err != nil {
			return err
		}
		if err := tx.Model(&player).Updates(map[string]any{
			"earned": gorm.Expr("earned + ?", len(claimed)), "gps_best_mm": max(player.GPSBestMM, r.MM),
			"gps_total_mm": gorm.Expr("gps_total_mm + ?", r.MM-oldMM),
		}).Error; err != nil {
			return err
		}
		state, err = snapshot(tx, r, claimed, drops, status)
		return err
	})
	return state, err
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
