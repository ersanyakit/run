package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/contrib/v3/socketio"
	"github.com/gofiber/contrib/v3/websocket"
	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const gapMM int64 = 12000
const maxCourseMM int64 = 1500000
const dropsPerLeg = maxCourseMM/gapMM + 1
const turnDuration = 420 * time.Millisecond

func runSpeed(mm, peppers int64) int64 { return min(15500, 9200+min(1800, mm/140)+peppers*300) }

const jumpGrace = 180 * time.Millisecond
const magnetMM int64 = 3500
const streetLimitMM int64 = 1 << 52

var errRun = errors.New("This run is no longer active on this device.")
var errInput = errors.New("Invalid run update.")

type drop struct {
	Kind    string `json:"kind,omitempty"`
	Points  int64  `json:"points,omitempty"`
	Lift    int    `json:"lift,omitempty"`
	Number  int64  `json:"number"`
	At      int64  `json:"at"`
	Lane    int    `json:"lane"`
	Variety string `json:"variety"`
	High    bool   `json:"high"`
}
type runState struct {
	SharedKM        int64         `json:"sharedKM,omitempty"`
	ShareUntilMM    int64         `json:"shareUntilMM,omitempty"`
	Hunter          string        `json:"hunter,omitempty"`
	ChaseMM         int64         `json:"chaseMM,omitempty"`
	CaughtMS        int64         `json:"caughtMS,omitempty"`
	Score           int64         `json:"score"`
	Hits            int           `json:"hits"`
	Combo           int           `json:"combo"`
	Radius          int           `json:"radius"`
	SlideDuration   int64         `json:"slideDuration"`
	SlideMS         int64         `json:"slideMS"`
	StumbleMS       int64         `json:"stumbleMS"`
	MagnetMS        int64         `json:"magnetMS"`
	DoubleMS        int64         `json:"doubleMS"`
	Daily           DailyProgress `json:"daily"`
	DailyBonus      int64         `json:"dailyBonus,omitempty"`
	Obstacles       []obstacle    `json:"obstacles,omitempty"`
	Duel            *duelState    `json:"duel,omitempty"`
	Character       string        `json:"character"`
	room            string
	ID              string         `json:"id"`
	Sequence        int64          `json:"sequence"`
	MM              int64          `json:"mm"`
	Lane            int            `json:"lane"`
	Drops           []drop         `json:"drops"`
	Eligible        []int64        `json:"eligible"`
	Claimed         []drop         `json:"claimed"`
	Collected       int64          `json:"collected"`
	LimitMM         int64          `json:"limitMM"`
	RouteMM         int64          `json:"routeMM"`
	Reverse         bool           `json:"reverse"`
	SpeedMM         int64          `json:"speedMM"`
	JumpRemainingMS int64          `json:"jumpRemainingMS"`
	Closed          bool           `json:"closed"`
	Nearby          []nearbyRunner `json:"nearby,omitempty"`
}
type tick struct {
	Slide       bool        `json:"slide"`
	Checkpoint  *checkpoint `json:"checkpoint"`
	ID          string      `json:"id"`
	Sequence    int64       `json:"sequence"`
	Lane        int         `json:"lane"`
	Claim       []int64     `json:"claim"`
	Finish      bool        `json:"finish"`
	Jump        bool        `json:"jump"`
	AutoCollect bool        `json:"autoCollect"`
	Turn        bool        `json:"turn"`
	Pose        *runPose    `json:"pose"`
}

func inReach(d drop, lane int, crossed, jumpedAt time.Time, speed int64, jumpingNow bool, now time.Time) bool {
	// A jump anywhere in the approach window can pull peppers across lanes.
	approach := time.Duration(magnetMM * int64(time.Second) / speed)
	airborne := !crossed.Before(jumpedAt) && crossed.Sub(jumpedAt) <= jumpDuration+approach
	if airborne || (jumpingNow && now.Sub(crossed) <= jumpGrace) {
		return true
	}
	return !d.High && abs(d.Lane-lane) <= 1
}

// On an open street network the distance counter always advances. Reverse
// changes the player's heading, never the order or identity of future drops.
func (r Run) openStreets() bool { return strings.HasPrefix(r.CourseKey, "streets:") }

func dropAt(run Run, n int64) drop {
	data := mac(run.Seed, strconv.FormatInt(n, 10))
	slot := n % dropsPerLeg
	if run.openStreets() {
		slot = n
	}
	return drop{Number: n, At: slot*gapMM + 2000 + int64(binary.BigEndian.Uint16(data[2:4])%4500),
		Lane: int(data[0] % 3), Variety: varieties[(int(run.Seed[0])+int(n))%len(varieties)], High: slot%4 == 3}
}
func countCollected(tx *gorm.DB, runID string) (int64, error) {
	var count int64
	err := tx.Model(&RunDrop{}).Where("run_id = ? AND claimed = true", runID).Count(&count).Error
	return count, err
}

func (r Run) speed(collected int64, now time.Time) int64 {
	if r.openStreets() {
		return r.roadSpeed(now)
	}
	return runSpeed(r.MM, collected)
}

func snapshot(tx *gorm.DB, r Run, now time.Time, collected int64, claimed []drop) (runState, error) {
	result := runState{Character: r.Character, room: r.DuelCode, ID: r.ID, Sequence: r.Sequence, MM: r.MM, Lane: r.Lane, LimitMM: r.LimitMM, RouteMM: r.RouteMM, Reverse: r.Reverse, Collected: collected, SpeedMM: r.speed(collected, now), JumpRemainingMS: max(0, r.JumpedAt.Add(jumpDuration).Sub(now).Milliseconds()), Closed: r.ClosedAt != nil,
		Drops: []drop{}, Eligible: []int64{}, Claimed: claimed}
	if result.Claimed == nil {
		result.Claimed = []drop{}
	}
	if result.Closed || now.Sub(r.TurnedAt) < turnDuration {
		result.SpeedMM = 0
	}
	if r.openStreets() {
		r.describeRoad(&result, now)
		return result, nil
	}
	backwards := r.Reverse
	base := r.PepperLeg * dropsPerLeg
	low, high := base+max(0, r.RouteMM-96000)/gapMM, base+min(r.LimitMM, r.RouteMM+96000)/gapMM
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
		if retired[n] || d.At > r.LimitMM || (!backwards && d.At <= r.RouteMM) || (backwards && d.At >= r.RouteMM) {
			continue
		}
		result.Drops = append(result.Drops, d)
	}
	q := tx.Model(&RunDrop{}).Where("run_id = ?", r.ID)
	if err := q.Where("claimed = false AND eligible = true").Order("number").Limit(16).Pluck("number", &result.Eligible).Error; err != nil {
		return result, err
	}
	return result, nil
}
func snapshotSince(tx *gorm.DB, r Run, now time.Time, sequence int64) (runState, error) {
	collected, err := countCollected(tx, r.ID)
	if r.openStreets() && err == nil {
		var claims []RunDrop
		if sequence < r.Sequence {
			if err := tx.Where("run_id = ? AND claimed AND claimed_sequence > ?", r.ID, sequence).Order("claimed_sequence, number").Find(&claims).Error; err != nil {
				return runState{}, err
			}
		}
		drops := make([]drop, 0, len(claims))
		for _, row := range claims {
			if row.Number < roadIDs {
				drops = append(drops, dropAt(r, row.Number))
				continue
			}
			slot := row.Number - roadIDs
			d := generateSection(r.Seed, slot/18).drops[slot%18]
			d.Points = row.Points
			drops = append(drops, d)
		}
		return snapshot(tx, r, now, collected, drops)
	}
	if err != nil {
		return runState{}, err
	}
	var numbers []int64
	if sequence < r.Sequence {
		if err := tx.Model(&RunDrop{}).Where("run_id = ? AND claimed = true AND claimed_sequence > ?", r.ID, sequence).
			Order("claimed_sequence, number").Pluck("number", &numbers).Error; err != nil {
			return runState{}, err
		}
	}
	claimed := make([]drop, 0, len(numbers))
	for _, n := range numbers {
		claimed = append(claimed, dropAt(r, n))
	}
	return snapshot(tx, r, now, collected, claimed)
}

func (s *service) startRun(id int64, socketID string, course string, limit int64, clientKey string, runID string, sequence int64, room, character string, resume bool) (runState, error) {
	var state runState
	if strings.HasPrefix(course, "streets:") {
		limit = streetLimitMM
	}
	if character == "" {
		character = "sumo"
	}
	if !validCharacter(character) {
		return state, errInput
	}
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
		now := time.Now().UTC()
		var d *Duel
		var seat *DuelSeat
		if room != "" {
			d, err = lockDuel(tx, room)
			if err != nil {
				return err
			}
			seat, _ = d.seats(id)
			if seat == nil || d.Guest.PlayerID == 0 || course != "streets:"+d.Track || (seat.RunID != "" && seat.RunID != r.ID) || (seat.RunID == "" && (d.Cancelled || d.Winner != 0 || !now.Before(d.ExpiresAt))) {
				return errDuel
			}
			limit = duelDistance
		}
		matches := r.ID != "" && !r.GPS && r.DuelCode == room && (r.CourseKey == course && r.ClientKey == clientKey || seat != nil && seat.RunID == r.ID || resume && room == "" && runID == r.ID && r.openStreets())
		if runID != "" && (!matches || r.ID != runID) {
			return errRun
		}
		if matches && r.ClosedAt != nil && clientKey != "" {
			state, err = snapshotSince(tx, r, now, sequence)
			if d != nil {
				state.setDuel(d.update(&r, now, false))
			}
			return err
		}
		if matches && r.ClosedAt == nil {
			// Paused time never earns distance, regardless of how long the app was closed.
			if r.openStreets() && r.Pickups == 0 {
				r.Pickups, err = countCollected(tx, r.ID)
				if err != nil {
					return err
				}
			}
			if r.Hunter == "" && d == nil && len(r.Seed) > 0 {
				r.Hunter = nextHunter("", r.Seed[0])
			}
			r.LastTick = now
			r.LimitMM = limit
			r.SocketID = socketID
			r.CourseKey = course
			r.ClientKey = clientKey
			r.Character = character
			if err := tx.Save(&r).Error; err != nil {
				return err
			}
		} else {
			if r.ID != "" && r.ClosedAt == nil {
				if err := tx.Model(&r).Update("closed_at", now).Error; err != nil {
					return err
				}
			}
			previousHunter := r.Hunter
			r = Run{ID: randomID(18), PlayerID: id, Seed: randomBytes(32), Lane: 1, LastTick: now, StartedAt: now, SocketID: socketID, CourseKey: course, LimitMM: limit, ClientKey: clientKey}
			r.Character = character
			r.Hunter = previousHunter
			if d == nil {
				r.Hunter = nextHunter(previousHunter, r.Seed[0])
			}
			if d != nil {
				r.DuelCode = room
				r.Seed = d.Seed
				seat.RunID = r.ID
			}
			if err := tx.Create(&r).Error; err != nil {
				return err
			}
			if err := tx.Model(&player).Update("run_id", r.ID).Error; err != nil {
				return err
			}
		}
		var duel *duelState
		if d != nil {
			duel = d.update(&r, now, false)
			if err := tx.Save(d).Error; err != nil {
				return err
			}
			if r.ClosedAt != nil {
				if err := tx.Save(&r).Error; err != nil {
					return err
				}
			}
		}
		if clientKey == "" || resume {
			sequence = r.Sequence
		}
		state, err = snapshotSince(tx, r, now, sequence)
		state.setDuel(duel)
		state.Daily = player.Daily
		return err
	})
	return state, err
}
func (s *service) tickRun(id int64, socketID string, input tick) (runState, error) {
	var state runState
	if len(input.ID) != 24 || input.Sequence < 1 || input.Lane < 0 || input.Lane > 2 || len(input.Claim) > 16 {
		return state, errInput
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
		if r.SocketID != socketID || r.GPS || r.LimitMM == 0 {
			return errRun
		}
		now := time.Now().UTC()
		var d *Duel
		if r.DuelCode != "" {
			d, err = lockDuel(tx, r.DuelCode)
			if err != nil {
				return err
			}
			me, _ := d.seats(id)
			if me == nil || me.RunID != r.ID {
				return errDuel
			}
			input.Turn = false
			input.AutoCollect = true
		}
		if input.Sequence <= r.Sequence {
			state, err = snapshotSince(tx, r, now, input.Sequence-1)
			if d != nil {
				state.setDuel(d.update(&r, now, false))
			}
			return err
		}
		if r.ClosedAt != nil {
			return errRun
		}
		collected := r.Pickups
		if !r.openStreets() {
			collected, err = countCollected(tx, r.ID)
			if err != nil {
				return err
			}
		}
		elapsed := now.Sub(r.LastTick)
		if elapsed < 60*time.Millisecond && !input.Finish {
			state, err = snapshot(tx, r, now, collected, nil)
			state.Daily = player.Daily
			if d != nil {
				state.setDuel(d.update(&r, now, false))
			}
			return err
		}
		oldMM, from := r.MM, r.RouteMM
		backwards := r.Reverse && !r.openStreets()
		speed := r.speed(collected, r.LastTick)
		motionStart := now.Add(-750 * time.Millisecond)
		if r.LastTick.After(motionStart) {
			motionStart = r.LastTick
		}
		if resumeAt := r.TurnedAt.Add(turnDuration); resumeAt.After(motionStart) {
			motionStart = resumeAt
		}
		if d != nil {
			if d.Start.IsZero() || now.Before(d.Start) || d.Cancelled || d.Winner != 0 {
				motionStart = now
				input.Lane = r.Lane
				input.Jump, input.Slide = false, false
			} else if motionStart.Before(d.Start) {
				motionStart = d.Start
			}
		}
		if !input.Finish && now.After(motionStart) {
			step := now.Sub(motionStart).Milliseconds() * speed / 1000
			if backwards {
				r.RouteMM = max(0, from-step)
			} else {
				r.RouteMM = min(r.LimitMM, from+step)
			}
			r.MM += abs64(r.RouteMM - from)
		}
		var claimed []drop
		var bonus int64
		if r.openStreets() {
			claimed = r.playRoad(input, from, speed, motionStart, now)
			if err := creditRoad(tx, &r, claimed, input.Sequence); err != nil {
				return err
			}
			bonus = player.Daily.advance(now, r.MM-oldMM, int64(len(claimed)))
			r.Points += bonus
			if input.Turn && now.Sub(r.TurnedAt) >= turnDuration && r.RouteMM > 0 && !input.Finish {
				r.Reverse = !r.Reverse
				r.Lane = 2 - r.Lane
				r.TurnedAt = now
			}
		} else {
			claimed, err = legacyContacts(tx, &r, id, input, from, speed, motionStart, now, backwards)
			if err != nil {
				return err
			}
		}
		r.Sequence, r.LastTick = input.Sequence, now
		var duel *duelState
		if d != nil {
			duel = d.update(&r, now, input.Finish)
			if err := d.commitTick(tx, duel, r); err != nil {
				return err
			}
		} else if input.Finish {
			r.ClosedAt = &now
		}
		if err := tx.Save(&r).Error; err != nil {
			return err
		}
		updates := map[string]any{
			"earned": gorm.Expr("earned + ?", len(claimed)), "best_mm": max(player.BestMM, r.MM),
			"total_mm": gorm.Expr("total_mm + ?", r.MM-oldMM),
		}
		if r.openStreets() {
			updates["best_score"] = max(player.BestScore, r.MM/1000+r.Points)
			updates["daily_day"] = player.Daily.Day
			updates["daily_distance"] = player.Daily.Distance
			updates["daily_peppers"] = player.Daily.Peppers
		}
		if d == nil && r.openStreets() && input.Checkpoint.valid() {
			data, err := json.Marshal(checkpoint{Lng: input.Checkpoint.Lng, Lat: input.Checkpoint.Lat, Heading: input.Checkpoint.Heading})
			if err != nil {
				return err
			}
			updates["checkpoint"] = string(data)
		}
		if err := tx.Model(&player).Updates(updates).Error; err != nil {
			return err
		}
		state, err = snapshot(tx, r, now, collected+int64(len(claimed)), claimed)
		state.setDuel(duel)
		state.Daily = player.Daily
		state.DailyBonus = bonus
		return err
	})
	return state, err
}
func legacyContacts(tx *gorm.DB, r *Run, id int64, input tick, from, speed int64, motionStart, now time.Time, backwards bool) ([]drop, error) {
	lane := r.Lane
	if backwards {
		lane = 2 - lane
	}
	low, high := min(from, r.RouteMM), max(from, r.RouteMM)
	jumpingNow := input.Jump && now.Sub(r.JumpedAt) >= jumpDuration && !input.Finish
	if jumpingNow {
		// A jump may arrive one network update after the visible contact.
		var late []int64
		if err := tx.Model(&RunDrop{}).Where("run_id = ? AND eligible = false AND crossed_at >= ?", r.ID, now.Add(-jumpGrace)).
			Pluck("number", &late).Error; err != nil {
			return nil, err
		}
		if len(late) > 0 {
			if err := tx.Model(&RunDrop{}).Where("run_id = ? AND number IN ?", r.ID, late).Update("eligible", true).Error; err != nil {
				return nil, err
			}
			if input.AutoCollect {
				input.Claim = append(input.Claim, late...)
			}
		}
	}
	for n := low / gapMM; n <= high/gapMM; n++ {
		d := dropAt(*r, r.PepperLeg*dropsPerLeg+n)
		if (!backwards && (d.At <= from || d.At > r.RouteMM)) ||
			(backwards && (d.At >= from || d.At < r.RouteMM)) {
			continue
		}
		crossed := motionStart.Add(time.Duration(abs64(from-d.At) * int64(time.Second) / speed))
		eligible := inReach(d, lane, crossed, r.JumpedAt, speed, jumpingNow, now)
		record := RunDrop{RunID: r.ID, Number: d.Number, Eligible: eligible, CrossedAt: crossed}
		insert := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&record)
		if insert.Error != nil {
			return nil, insert.Error
		}
		if eligible && input.AutoCollect && insert.RowsAffected > 0 {
			input.Claim = append(input.Claim, d.Number)
		}
	}
	endpoint := from != r.RouteMM && (r.Reverse && r.RouteMM == 0 || !r.Reverse && r.RouteMM == r.LimitMM)
	// Only the opposite endpoint begins a new leg. Manual U-turns keep the same drops.
	if endpoint && r.Reverse == (r.PepperLeg%2 == 1) {
		r.PepperLeg++
	}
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
		update := tx.Model(&RunDrop{}).Where("run_id = ? AND number = ? AND claimed = false AND eligible = true", r.ID, n).
			Updates(map[string]any{"claimed": true, "claimed_sequence": input.Sequence})
		if update.Error != nil {
			return nil, update.Error
		}
		if update.RowsAffected == 0 {
			continue
		}
		d := dropAt(*r, n)
		if err := addHolding(tx, id, d.Variety, 1); err != nil {
			return nil, err
		}
		claimed = append(claimed, d)
	}
	if jumpingNow {
		r.JumpedAt = now
	}
	return claimed, nil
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
	sessionFor := func(event *socketio.EventPayload) (Session, bool) {
		session, ok := event.Kws.GetAttribute("session").(Session)
		if !ok || !session.ExpiresAt.After(time.Now()) {
			return Session{}, false
		}
		if time.Until(session.ExpiresAt) < time.Hour {
			if s.extendSession(&session) != nil {
				return Session{}, false
			}
			event.Kws.SetAttribute("session", session)
		}
		return session, true
	}
	socketio.On("run.start", func(event *socketio.EventPayload) {
		session, ok := sessionFor(event)
		if !ok {
			socketReply(event, nil, errAuth)
			return
		}
		var start struct {
			Room      string `json:"room"`
			Character string `json:"character"`
			Resume    bool   `json:"resume"`
			Course    string `json:"course"`
			LimitMM   int64  `json:"limitMM"`
			ClientKey string `json:"clientKey"`
			ID        string `json:"id"`
			Sequence  int64  `json:"sequence"`
		}
		if len(event.Data) > 512 || json.Unmarshal(event.Data, &start) != nil || len(start.Course) < 1 || len(start.Course) > 48 || start.LimitMM < 18000 || start.LimitMM > maxCourseMM || len(start.ClientKey) > 64 || len(start.ID) > 24 || start.Sequence < 0 {
			socketReply(event, nil, errInput)
			return
		}
		state, err := s.startRun(session.PlayerID, event.SocketUUID, start.Course, start.LimitMM, start.ClientKey, start.ID, start.Sequence, start.Room, start.Character, start.Resume)
		if err == nil && !state.Closed {
			s.presence.register(session.PlayerID, event.SocketUUID, time.Now())
		}
		socketReply(event, state.forFireClient(event.Kws.GetAttribute("fireHunters") == true), err)
	})
	socketio.On("run.tick", func(event *socketio.EventPayload) {
		session, ok := sessionFor(event)
		if !ok {
			socketReply(event, nil, errAuth)
			return
		}
		var input tick
		if len(event.Data) > 4096 || json.Unmarshal(event.Data, &input) != nil {
			socketReply(event, nil, errInput)
			return
		}
		state, err := s.tickRun(session.PlayerID, event.SocketUUID, input)
		if err == nil {
			state.Nearby = s.presence.nearby(session.PlayerID, event.SocketUUID, input.Pose, state, time.Now())
		}
		socketReply(event, state.forFireClient(event.Kws.GetAttribute("fireHunters") == true), err)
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
	socketio.On(socketio.EventDisconnect, func(event *socketio.EventPayload) {
		s.online.change(event.SocketUUID, onlineSocket{})
	})
	handler := socketio.New(func(socket *socketio.Websocket) {
		var auth struct {
			Token       string `json:"token"`
			FireHunters bool   `json:"fireHunters"`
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
		socket.SetAttribute("fireHunters", auth.FireHunters)
		socket.EmitArgs("runner.ready")
		key := socket.GetUUID()
		sendChallenge := func(invitation duelChallenge) {
			body, _ := json.Marshal(invitation)
			socket.EmitArgs("duel.challenge", body)
		}
		s.online.change(key, onlineSocket{
			player:    session.PlayerID,
			emit:      func(data []byte) { socket.EmitArgs("players.online", data) },
			challenge: sendChallenge,
		})
		if invitation, ok := s.pendingChallenge(session.PlayerID); ok {
			sendChallenge(invitation)
		}
		if !socket.IsAlive() {
			s.online.change(key, onlineSocket{})
		}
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
