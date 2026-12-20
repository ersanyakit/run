package main

import (
	"encoding/json"
	"slices"
	"testing"
	"time"
)

func TestNearbyRunners(t *testing.T) {
	var presence runPresence
	now := time.Now()
	running := runState{SpeedMM: runSpeed(0, 0)}
	near := runPose{Lng: 29, Lat: 41}
	next := runPose{Lng: 29.0001, Lat: 41, Air: .5}
	far := runPose{Lng: 29.1, Lat: 41}

	presence.register(1, "first", now)
	presence.register(2, "second", now)
	presence.register(3, "far", now)
	presence.nearby(1, "first", &near, running, now)
	presence.nearby(3, "far", &far, running, now)
	others := presence.nearby(2, "second", &next, running, now)
	if len(others) != 1 || others[0].ID != "1" || !others[0].Running {
		t.Fatalf("second runner should see only the first nearby runner, got %#v", others)
	}
	others = presence.nearby(1, "first", &near, running, now)
	if len(others) != 1 || others[0].ID != "2" || others[0].Air != .5 {
		t.Fatalf("first runner should see the second runner's jump, got %#v", others)
	}
	presence.nearby(2, "second", &next, runState{Closed: true}, now)
	others = presence.nearby(1, "first", &near, running, now)
	if len(others) != 0 {
		t.Fatalf("finished runs should be removed from the map, got %#v", others)
	}
	presence.nearby(2, "second", &next, running, now)
	others = presence.nearby(1, "first", &near, running, now.Add(presenceTTL+time.Second))
	if len(others) != 0 {
		t.Fatalf("stale runs should be removed from the map, got %#v", others)
	}
}

func TestOnline(t *testing.T) {
	var online onlinePlayers
	var state struct{ Count int }
	emit := func(data []byte) {
		if err := json.Unmarshal(data, &state); err != nil {
			t.Fatal(err)
		}
	}
	online.change("a", onlineSocket{player: 1, emit: emit})
	online.change("b", onlineSocket{player: 1, emit: emit})
	if state.Count != 1 || !slices.Equal(online.ids(), []int64{1}) {
		t.Fatal("duplicate sessions")
	}
	online.change("c", onlineSocket{player: 2, emit: emit})
	online.change("a", onlineSocket{})
	if ids := online.ids(); state.Count != 2 || len(ids) != 2 || !slices.Contains(ids, 1) || !slices.Contains(ids, 2) {
		t.Fatal("first device disconnected")
	}
	online.change("b", onlineSocket{})
	if state.Count != 1 || !slices.Equal(online.ids(), []int64{2}) {
		t.Fatal("last device disconnected")
	}
}
