package main

import (
	"testing"
	"time"
)

func TestDuelRules(t *testing.T) {
	for _, n := range []int64{-1000, 0, 1, 999, 1000, 2000, 2100, 3000, 4000, 5000, 6000} {
		want := n == 1000 || n == 2000 || n == 3000 || n == 4000 || n == 5000
		if validReward(n) != want {
			t.Fatal(n)
		}
	}
	if validTrack("other") || !validTrack("galata") || !validStart("d_"+randomID(12)) {
		t.Fatal("invalid room routing")
	}
	now := time.Now()
	stats := playerXP(Player{CreatedAt: now.Add(-53 * time.Hour), Earned: 31}, now)
	if stats.Days != 2 || stats.XP != 51 {
		t.Fatal(stats)
	}
}

func TestDuelLifecycle(t *testing.T) {
	now := time.Now()
	d := Duel{Host: DuelSeat{PlayerID: 1, RunID: "a"}, Guest: DuelSeat{PlayerID: 2, RunID: "b"}}
	a, b := Run{PlayerID: 1}, Run{PlayerID: 2}
	if state := d.update(&a, now, false); state.Phase != "waiting" {
		t.Fatal(state)
	}
	if state := d.update(&b, now, false); state.Phase != "countdown" || state.RemainingMS != 3000 {
		t.Fatal(state)
	}
	if state := d.update(&a, now.Add(3*time.Second), false); state.Phase != "racing" {
		t.Fatal(state)
	}
	a.MM = duelDistance
	if state := d.update(&a, now.Add(44*time.Second), false); state.Result != "won" || a.ClosedAt == nil {
		t.Fatal(state)
	}
	if state := d.update(&b, now.Add(45*time.Second), false); state.Result != "lost" || state.MM != duelDistance || b.ClosedAt == nil {
		t.Fatal(state)
	}
	if state := d.update(&a, now.Add(time.Hour), true); state.Result != "won" {
		t.Fatal("result changed after retry")
	}
}

func TestDuelCancellation(t *testing.T) {
	d := Duel{Host: DuelSeat{PlayerID: 1}, Guest: DuelSeat{PlayerID: 2}}
	d.leave(1, time.Now())
	if d.Winner != 0 || !d.Cancelled || d.Paid {
		t.Fatal("cancelled duel must not award a prize")
	}
}
