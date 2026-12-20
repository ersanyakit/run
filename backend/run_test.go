package main

import (
	"testing"
	"time"
)

func TestJumpAndMagnet(t *testing.T) {
	cross := time.Unix(2000, 0)
	high := drop{Lane: 2, High: true}
	for _, tc := range []struct {
		age  time.Duration
		late bool
		want bool
	}{
		{400 * time.Millisecond, false, true},
		{jumpDuration + 300*time.Millisecond, false, true},
		{jumpDuration + 400*time.Millisecond, false, false},
		{179 * time.Millisecond, true, true},
		{181 * time.Millisecond, true, false},
	} {
		jumped, now := cross.Add(-tc.age), cross
		if tc.late {
			jumped = time.Time{}
			now = cross.Add(tc.age)
		}
		if inReach(high, 0, cross, jumped, 10000, tc.late, now) != tc.want {
			t.Errorf("jump %+v", tc)
		}
	}
	for lane := 0; lane <= 2; lane++ {
		if inReach(drop{Lane: 2}, lane, cross, time.Time{}, 10000, false, cross) != (lane > 0) {
			t.Errorf("ground lane %d", lane)
		}
	}
}

func TestStreetDropsContinueAfterTurns(t *testing.T) {
	r := Run{CourseKey: "streets:test", Seed: make([]byte, 32), Reverse: true}
	for _, n := range []int64{0, 1, dropsPerLeg, 2*dropsPerLeg + 3, 2200} {
		d := dropAt(r, n)
		if d.At/gapMM != n || d.High != (n%4 == 3) {
			t.Fatal(d)
		}
	}
	if runSpeed(0, 1) <= runSpeed(0, 0) || runSpeed(100000, 100) > 15500 {
		t.Fatal("speed progression")
	}
}
