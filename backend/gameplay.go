package main

import (
	"strconv"
	"time"

	"gorm.io/gorm"
)

// The simulation only sees longitudinal millimetres and three lanes. Map
// coordinates are never used to decide an impact, a pickup or a prize.
const (
	sectionMM       int64 = 72000
	roadIDs         int64 = 1 << 48 // disjoint from previously issued single-drop IDs
	laneWidthMM           = 900
	pickupRadiusMM        = 1050
	powerDuration         = 8 * time.Second
	stumbleDuration       = 1100 * time.Millisecond
)

const chaseWindowMM = 100000

var hunters = [...]string{"wolf", "bear", "lion", "dinosaur", "reaper", "dragon", "snake"}

func nextHunter(previous string, roll byte) string {
	for i, name := range hunters {
		if name == previous {
			return hunters[(i+1+int(roll)%(len(hunters)-1))%len(hunters)]
		}
	}
	return hunters[int(roll)%len(hunters)]
}

type RoadProgress struct {
	SharedKM      int64
	ShareUntilMM  int64
	Hunter        string `gorm:"size:12"`
	ChaseUntilMM  int64
	Caught        bool
	PendingHurdle time.Time
	Pickups       int64
	Points        int64
	Combo         int
	Hits          int
	SlidAt        time.Time
	HitAt         time.Time
	MagnetUntil   time.Time
	DoubleUntil   time.Time
}

type DailyProgress struct {
	Day      string `json:"day"`
	Distance int64  `json:"mm"`
	Peppers  int64  `json:"peppers"`
}

func (p *DailyProgress) advance(now time.Time, mm, peppers int64) int64 {
	day := now.UTC().Format(time.DateOnly)
	if day != p.Day {
		*p = DailyProgress{Day: day}
	}
	var bonus int64
	if p.Peppers < 30 && p.Peppers+peppers >= 30 {
		bonus += 250
	}
	if p.Distance < 1000000 && p.Distance+mm >= 1000000 {
		bonus += 500
	}
	p.Distance += mm
	p.Peppers += peppers
	return bonus
}

type obstacle struct {
	At   int64  `json:"at"`
	Kind string `json:"kind"` // jump, slide or dodge
	Mask int    `json:"mask"` // one bit per blocked lane
}

type roadSection struct {
	drops [18]drop
	gates [3]obstacle
}

// Every challenge owns a separate 24 m interval (>=1.54 s even at the
// 15.5 m/s cap). A row either asks for a single action or leaves a lane open.
// Seed + section number gives identical challenges to both duel players.
func generateSection(seed []byte, index int64) roadSection {
	var section roadSection
	data := mac(seed, "road/"+strconv.FormatInt(index, 10))
	base := index * sectionMM
	for row := 0; row < 3; row++ {
		if row == 0 && index < 7 || row == 2 && index < 3 {
			continue
		}
		choice := int(data[row] % 3)
		if index < 3 {
			choice = int(index)
		}
		gate := obstacle{At: base + int64(row)*24000 + 16000, Mask: 7}
		switch choice {
		case 0:
			gate.Kind = "jump"
		case 1:
			gate.Kind = "slide"
		case 2:
			gate.Kind = "dodge"
			lane := int(data[3+row] % 3)
			gate.Mask = 1 << lane
			if index >= 5 {
				gate.Mask = 7 ^ gate.Mask
			}
		}
		section.gates[row] = gate
	}
	// A single lead-in, a continuous 5–10 pepper trail and a second
	// reward path. The jump arch peaks over the hurdle.
	length := 5 + int(data[6]%6)
	lane := int(data[7] % 3)
	if index == 0 {
		lane = 1
	}
	for i := 0; i < 18; i++ {
		if i == 1 || i > length+1 && i < 13 && section.gates[i/6].Kind != "jump" {
			continue
		}
		row := i / 6
		gate := section.gates[row]
		if i%6 == 0 && i > 0 {
			target := int(data[8+row] % 3)
			if index >= 3 || i == 12 {
				lane += max(-1, min(1, target-lane))
			}
		}
		if gate.Kind == "dodge" && gate.Mask&(1<<lane) != 0 {
			if gate.Mask&2 == 0 {
				lane = 1
			} else if gate.Mask&1 == 0 {
				lane = 0
			} else {
				lane = 2
			}
		}
		d := drop{Number: roadIDs + index*18 + int64(i), At: base + int64(i)*4000 + 2000, Lane: lane,
			Variety: varieties[(int(data[11])+i)%len(varieties)], Kind: "regular"}
		switch {
		case i == 5 && index%4 == 0:
			d.Kind = "magnet"
		case i == 5 && index%4 == 2:
			d.Kind = "double"
		case i == 15 && index%3 == 1:
			d.Kind = "gold"
		case i == 13 && data[12]%2 == 0:
			d.Kind = "rare"
		case i == length+1:
			d.Kind = "bonus"
		}
		if gate.Kind == "jump" {
			switch i % 6 {
			case 2, 5:
				d.Lift = 42
			case 3, 4:
				d.Lift = 106
				d.High = true
			}
		}
		section.drops[i] = d
	}
	return section
}

func roadWindow(r *Run, from, to int64, visitDrop func(drop), visitGate func(obstacle)) {
	for index := from / sectionMM; index <= to/sectionMM; index++ {
		section := generateSection(r.Seed, index)
		for row, gate := range section.gates {
			for i := row * 6; i < row*6+6; i++ {
				if i%6 == 4 && gate.At > from && gate.At <= to {
					visitGate(gate)
				}
				d := section.drops[i]
				if d.At > from && d.At <= to {
					visitDrop(d)
				}
			}
		}
	}
}

func remaining(until, now time.Time) int64 { return max(0, until.Sub(now).Milliseconds()) }

// Older Mini App tabs still render the previous set of hunter sprites.
func (s runState) forFireClient(supported bool) runState {
	if !supported && (s.Hunter == "dragon" || s.Hunter == "snake") {
		s.Hunter = "dinosaur"
	}
	return s
}

func (r *Run) describeRoad(state *runState, now time.Time) {
	state.Score = r.MM/1000 + r.Points
	state.Combo = r.Combo
	state.Hits = r.Hits
	if r.DuelCode == "" {
		state.SharedKM, state.ShareUntilMM = r.SharedKM, r.ShareUntilMM
		state.Hunter = r.Hunter
		if state.Hunter == "" && len(r.Seed) > 0 {
			state.Hunter = nextHunter("", r.Seed[0])
		}
		state.ChaseMM = max(0, r.ChaseUntilMM-r.MM)
		if r.Caught {
			state.CaughtMS = remaining(r.HitAt.Add(stumbleDuration), now)
		}
	}
	state.SlideMS = remaining(r.SlidAt.Add(slideDuration), now)
	state.MagnetMS = remaining(r.MagnetUntil, now)
	state.DoubleMS = remaining(r.DoubleUntil, now)
	state.StumbleMS = remaining(r.HitAt.Add(stumbleDuration), now)
	state.Radius = pickupRadiusMM
	state.SlideDuration = slideDuration.Milliseconds()
	roadWindow(r, r.MM, min(r.MM+60000, r.LimitMM), func(d drop) { state.Drops = append(state.Drops, d) }, func(g obstacle) { state.Obstacles = append(state.Obstacles, g) })
}

func (r *Run) roadSpeed(now time.Time) int64 {
	speed := min(int64(15500), 8900+min(4900, r.MM/175)+min(1700, r.Pickups*34))
	if r.DuelCode != "" {
		speed = min(13500, speed)
		if now.Before(r.BoostUntil) {
			speed += 2000
		}
	}
	if left := remaining(r.HitAt.Add(stumbleDuration), now); left > 0 {
		if r.Caught {
			speed -= speed * left / 1300
		} else {
			speed -= speed * left / 2200
		}
	}
	return speed
}

func activeAt(start, at time.Time, duration time.Duration) bool {
	age := at.Sub(start)
	return age >= -inputGrace && age < duration-45*time.Millisecond
}

func (r *Run) avoid(g obstacle, at time.Time) bool {
	if g.Mask&(1<<r.Lane) == 0 {
		return true
	}
	switch g.Kind {
	case "jump":
		return activeAt(r.JumpedAt, at, jumpDuration)
	case "slide":
		return (r.JumpedAt.Before(r.SlidAt) || at.Before(r.JumpedAt)) && activeAt(r.SlidAt, at, slideDuration)
	}
	return false
}

func (r *Run) award(d *drop, at time.Time) bool {
	airborne := activeAt(r.JumpedAt, at, jumpDuration)
	if abs(d.Lane-r.Lane)*laneWidthMM > pickupRadiusMM && !airborne && !at.Before(r.MagnetUntil) {
		r.Combo = 0
		return false
	}
	r.Pickups++
	r.Combo++
	factor := int64(1 + min(4, (r.Combo-1)/5))
	if at.Before(r.DoubleUntil) {
		factor *= 2
	}
	if r.DuelCode == "" && r.SharedKM > 0 && d.At <= r.ShareUntilMM {
		factor *= shareFactor(r.SharedKM - 1)
	}
	value := int64(10)
	switch d.Kind {
	case "gold":
		value = 100
	case "rare":
		value = 50
	case "bonus":
		value = 25
	case "magnet":
		r.MagnetUntil = at.Add(powerDuration)
	case "double":
		r.DoubleUntil = at.Add(powerDuration)
	}
	if d.High && airborne {
		value += 20
	}
	d.Points = value * factor
	r.Points += d.Points
	if r.DuelCode != "" && ((!d.High && r.Lane == d.Lane) || d.High && airborne) {
		r.BoostUntil = at.Add(800 * time.Millisecond)
	}
	return true
}

// Sweep the entire travelled interval, including multiple contacts on a
// delayed update. The caller holds the player's row lock and commits once.
func (r *Run) playRoad(input tick, from, speed int64, start, now time.Time) []drop {
	if !input.Finish {
		if abs(input.Lane-r.Lane) == 1 && now.Sub(r.LaneChangedAt) >= laneDuration*3/4 {
			r.Lane = input.Lane
			r.LaneChangedAt = now
		}
		if now.Sub(r.JumpedAt) >= jumpDuration {
			if input.Jump {
				r.JumpedAt = now
			} else if input.Slide && now.Sub(r.SlidAt) >= slideDuration {
				r.SlidAt = now
			}
		}
	}
	// Streets have no ledges. A missed hurdle stays recoverable for the
	// same grace window across socket ticks, before the next pepper.
	if at := r.PendingHurdle; !at.IsZero() {
		if r.JumpedAt.After(at) && r.JumpedAt.Sub(at) <= inputGrace {
			r.Points += 30
			r.PendingHurdle = time.Time{}
		} else if now.Sub(at) >= inputGrace || input.Finish {
			r.stumble(at)
			r.PendingHurdle = time.Time{}
		}
	}
	crossed := func(at int64) time.Time { return start.Add(time.Duration((at - from) * int64(time.Second) / speed)) }
	claimed := make([]drop, 0, 3)
	roadWindow(r, from, r.MM, func(d drop) {
		if r.award(&d, crossed(d.At)) {
			claimed = append(claimed, d)
		}
	}, func(g obstacle) {
		at := crossed(g.At)
		if r.avoid(g, at) {
			r.Points += 30
			return
		}
		if g.Kind == "jump" && now.Sub(at) < inputGrace && !activeAt(r.SlidAt, at, slideDuration) {
			r.PendingHurdle = at
		} else {
			r.stumble(at)
		}
	})
	// Keep the previous skid for contacts crossed before this takeoff, but
	// never send simultaneous jump and slide hitboxes to the WebView.
	if r.JumpedAt.After(r.SlidAt) {
		r.SlidAt = time.Time{}
	}
	return claimed
}

func (r *Run) stumble(at time.Time) {
	// Pursuit is measured in travelled metres, so reconnecting cannot skip it.
	if r.DuelCode == "" {
		r.Caught = r.ChaseUntilMM > r.MM
		if r.Caught {
			r.ChaseUntilMM = 0
		} else {
			r.ChaseUntilMM = r.MM + chaseWindowMM
		}
	}
	r.Hits++
	r.HitAt = at
	r.Combo = 0
	r.BoostUntil = time.Time{}
}

func creditRoad(tx *gorm.DB, r *Run, items []drop, sequence int64) error {
	for _, d := range items {
		row := RunDrop{RunID: r.ID, Number: d.Number, Eligible: true, Claimed: true, ClaimedSequence: sequence, Variety: d.Variety, Points: d.Points}
		if err := tx.Create(&row).Error; err != nil {
			return err
		}
		if err := addHolding(tx, r.PlayerID, d.Variety, 1); err != nil {
			return err
		}
	}
	return nil
}
