package main

import (
	"math"
	"testing"
	"time"

	"github.com/paulmach/orb"
)

func TestRoadPepperPositionsAndLaneOffsets(t *testing.T) {
	a, b := orb.Point{29.03, 40.99}, orb.Point{29.031, 40.99}
	edges := []roadEdge{{a, b}}
	seed := []byte("gps-road-test")
	drops := roadsideDrops(a, edges, seed)
	if len(drops) < 3 {
		t.Fatal("expected roadside peppers")
	}
	reversed := roadsideDrops(a, []roadEdge{{b, a}}, seed)
	for i, drop := range drops {
		if reversed[i] != drop {
			t.Fatal("the same road changed rewards")
		}
		if !permittedVariety(drop.Variety) {
			t.Fatal("invalid pepper variety")
		}
		if _, gap := project(drop.point(), edges[0]); gap > 1.16 {
			t.Fatalf("drop is off the road: %.2f m", gap)
		}
	}
	east := lanePosition(a, 0, 2)
	if east[0] <= a[0] || math.Abs(metres(a, east)-1.15) > .01 {
		t.Fatal("invalid right-lane offset")
	}
}

func TestGPSFixRejectsStaleAndInaccurateSamples(t *testing.T) {
	now := time.Now()
	fix := location{Lat: 40.99, Lng: 29.03, Accuracy: 5, Timestamp: now.UnixMilli()}
	if !fix.valid(now) {
		t.Fatal("valid fix rejected")
	}
	fix.Accuracy = 75
	if fix.valid(now) {
		t.Fatal("inaccurate fix accepted")
	}
	fix.Accuracy = 5
	fix.Timestamp = now.Add(-time.Minute).UnixMilli()
	if fix.valid(now) {
		t.Fatal("stale fix accepted")
	}
}
