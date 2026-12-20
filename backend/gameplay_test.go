package main

import (
	"testing"
	"time"
)

func TestReachableRoad(t *testing.T) {
	for seed := 0; seed < 100; seed++ {
		r := Run{Seed: []byte{byte(seed)}}
		var last int64
		for n := int64(0); n < 100; n++ {
			s := generateSection(r.Seed, n)
			if s != generateSection(r.Seed, n) {
				t.Fatal("not repeatable")
			}
			count := 0
			for _, gate := range s.gates {
				if gate.At == 0 {
					continue
				}
				count++
				if gate.At-last < 24000 {
					t.Fatal("no recovery window", last, gate)
				}
				last = gate.At
				contact := time.Unix(123, 0)
				r.JumpedAt, r.SlidAt = time.Time{}, time.Time{}
				switch gate.Kind {
				case "dodge":
					if gate.Mask == 7 || gate.Mask == 0 {
						t.Fatal(gate)
					}
					for lane := 0; lane < 3; lane++ {
						if gate.Mask&(1<<lane) == 0 {
							r.Lane = lane
							break
						}
					}
				case "jump":
					r.JumpedAt = contact.Add(-340 * time.Millisecond)
				case "slide":
					r.SlidAt = contact.Add(-300 * time.Millisecond)
				default:
					t.Fatal(gate)
				}
				if !r.avoid(gate, contact) {
					t.Fatal("unreachable gate", gate)
				}
			}
			if n < 3 && count != 1 || n >= 3 && n < 7 && count != 2 || n >= 7 && count != 3 {
				t.Fatal(count, n)
			}
			for i, d := range s.drops {
				if d.At == 0 {
					continue
				}
				if d.Lane < 0 || d.Lane > 2 || !permittedVariety(d.Variety) || d.Number != roadIDs+18*n+int64(i) {
					t.Fatal(d)
				}
				if gate := s.gates[i/6]; gate.Kind == "dodge" && gate.Mask&(1<<d.Lane) != 0 {
					t.Fatal("reward on blocked lane", gate, d)
				}
			}
		}
	}
}

func TestSweepAndRecovery(t *testing.T) {
	now := time.Unix(100, 0)
	for _, tc := range []struct {
		mm               int64
		jump, slide, hit bool
	}{
		{40000, true, false, false}, {40000, false, true, true}, {112000, true, false, true}, {112000, false, true, false},
	} {
		r := Run{Seed: []byte("test"), MM: tc.mm + 500, Lane: 1}
		if tc.jump {
			r.JumpedAt = now.Add(-300 * time.Millisecond)
		}
		if tc.slide {
			r.SlidAt = now.Add(-300 * time.Millisecond)
		}
		claims := r.playRoad(tick{Lane: 1}, tc.mm-7000, 15000, now.Add(-500*time.Millisecond), now)
		if (r.Hits == 1) != tc.hit {
			t.Fatal(tc, r.Hits)
		}
		if tc.hit && (r.Combo != 0 || r.roadSpeed(now) >= r.roadSpeed(now.Add(2*time.Second))) {
			t.Fatal("missing penalty")
		}
		if tc.mm == 40000 && len(claims) != 2 {
			t.Fatal("missed pickups", claims)
		}
	}
}

func TestActionsExclusive(t *testing.T) {
	r := Run{Seed: []byte{2}}
	now := time.Now()
	r.playRoad(tick{Jump: true, Slide: true}, 0, 9200, now, now)
	r.playRoad(tick{Slide: true}, 0, 9200, now, now.Add(100*time.Millisecond))
	if !r.SlidAt.IsZero() || r.JumpedAt != now {
		t.Fatal("overlapping actions")
	}
	r.playRoad(tick{Slide: true}, 0, 9200, now, now.Add(jumpDuration))
	if r.SlidAt.IsZero() {
		t.Fatal("unable to slide after jump")
	}
}

func TestScoring(t *testing.T) {
	var r Run
	at := time.Now()
	for i := 1; i <= 6; i++ {
		d := drop{}
		r.award(&d, at)
		if i <= 5 && d.Points != 10 || i == 6 && d.Points != 20 {
			t.Fatal(d)
		}
	}
	if r.award(&drop{Lane: 2}, at) || r.Combo != 0 {
		t.Fatal("missed pepper retained combo")
	}
	r.award(&drop{Kind: "magnet"}, at)
	r.award(&drop{Kind: "double"}, at)
	d := drop{Kind: "gold", Lane: 2}
	if !r.award(&d, at.Add(time.Second)) || d.Points != 200 {
		t.Fatal(d)
	}
	if r.award(&d, at.Add(powerDuration)) {
		t.Fatal("magnet did not expire")
	}
	d.Lane = 0
	r.award(&d, at.Add(powerDuration))
	if d.Points != 100 {
		t.Fatal(d)
	}
	var daily DailyProgress
	if daily.advance(at, 1000000, 30) != 750 || daily.advance(at, 1000000, 30) != 0 || daily.advance(at.Add(24*time.Hour), 0, 30) != 250 {
		t.Fatal(daily)
	}
}

func TestExtendedRun(t *testing.T) {
	r := Run{Seed: []byte("hour"), Lane: 1}
	now := time.Unix(0, 0)
	var previous int64
	for i := 0; i < 30000; i++ {
		speed, from := r.roadSpeed(now), r.MM
		r.MM += speed * 120 / 1000
		end := now.Add(120 * time.Millisecond)
		for _, d := range r.playRoad(tick{Lane: 1}, from, speed, now, end) {
			if d.Number <= previous {
				t.Fatal("duplicate drop")
			}
			previous = d.Number
		}
		now = end
	}
	if r.MM < 35000000 || r.Hits == 0 || r.Points == 0 || r.roadSpeed(now) > 15500 {
		t.Fatal(r)
	}
}

func TestLateHurdleAcrossTicks(t *testing.T) {
	at := time.Unix(500, 0)
	for _, late := range []time.Duration{99 * time.Millisecond, 101 * time.Millisecond} {
		r := Run{Seed: []byte("late"), MM: 40000, Lane: 1}
		r.playRoad(tick{Lane: 1}, 39000, 10000, at.Add(-100*time.Millisecond), at)
		if r.PendingHurdle.IsZero() || r.Hits != 0 {
			t.Fatal("no grace window")
		}
		r.MM += 1000
		r.playRoad(tick{Lane: 1, Jump: true}, 40000, 10000, at, at.Add(late))
		if !r.PendingHurdle.IsZero() || (r.Hits == 0) != (late <= inputGrace) {
			t.Fatal(late, r.Hits)
		}
	}
}

func TestPursuitAndEscape(t *testing.T) {
	for _, previous := range hunters {
		seen := make(map[string]bool)
		for n := 0; n < 256; n++ {
			picked := nextHunter(previous, byte(n))
			seen[picked] = true
			if picked == previous {
				t.Fatal("repeated hunter", previous)
			}
		}
		if len(seen) != len(hunters)-1 {
			t.Fatal("missing hunters", previous, seen)
		}
	}
	now := time.Unix(900, 0)
	r := Run{MM: 40000, Seed: []byte{2}}
	r.stumble(now)
	r.MM += 72000
	state := runState{}
	r.describeRoad(&state, now.Add(time.Minute))
	if state.ChaseMM != 28000 || state.Hunter != "lion" || r.Caught {
		t.Fatal(state)
	}
	r.stumble(now.Add(time.Minute))
	r.describeRoad(&state, now.Add(time.Minute))
	if state.CaughtMS != 1100 || state.ChaseMM != 0 || r.ClosedAt != nil || r.roadSpeed(now.Add(time.Minute)) >= 3000 {
		t.Fatal(state)
	}
	r.describeRoad(&state, now.Add(62*time.Second))
	if state.CaughtMS != 0 || r.roadSpeed(now.Add(62*time.Second)) < 8900 {
		t.Fatal("did not recover")
	}
	r.stumble(now.Add(70 * time.Second))
	r.MM += chaseWindowMM
	r.stumble(now.Add(80 * time.Second))
	if r.Caught {
		t.Fatal("failed to outrun predator")
	}
	duel := Run{DuelCode: "bridge", Seed: []byte{2}}
	duel.stumble(now)
	duel.stumble(now.Add(time.Second))
	state = runState{}
	duel.describeRoad(&state, now.Add(time.Second))
	if state.Hunter != "" || state.ChaseMM != 0 || state.CaughtMS != 0 {
		t.Fatal("chase in duel")
	}
}

func TestJumpInterruptsSkid(t *testing.T) {
	now := time.Unix(1000, 0)
	r := Run{Lane: 1, Seed: []byte("skid"), RoadProgress: RoadProgress{SlidAt: now.Add(-220 * time.Millisecond)}, MM: 112500}
	r.playRoad(tick{Lane: 1, Jump: true}, 111500, 10000, now.Add(-100*time.Millisecond), now)
	if r.Hits != 0 || !r.SlidAt.IsZero() || r.JumpedAt != now {
		t.Fatal("slide contact or jump lost", r)
	}
	if r.avoid(obstacle{Kind: "slide", Mask: 7}, now) {
		t.Fatal("airborne runner retained slide hitbox")
	}
}
