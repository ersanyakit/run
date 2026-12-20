package main

import (
	_ "embed"
	"encoding/json"
	"time"
)

// Shared with the WebView controller. The server owns contact and input timing.
//
//go:embed motion.json
var movementJSON []byte

var (
	jumpDuration, slideDuration, inputGrace, laneDuration time.Duration
)

func init() {
	var m struct{ LaneMS, JumpMS, SlideMS, CoyoteMS int }
	if err := json.Unmarshal(movementJSON, &m); err != nil {
		panic(err)
	}
	if m.LaneMS <= 0 || m.JumpMS <= 0 || m.SlideMS <= 0 || m.CoyoteMS < 0 {
		panic("invalid movement timing")
	}
	laneDuration = time.Duration(m.LaneMS) * time.Millisecond
	jumpDuration = time.Duration(m.JumpMS) * time.Millisecond
	slideDuration = time.Duration(m.SlideMS) * time.Millisecond
	inputGrace = time.Duration(m.CoyoteMS) * time.Millisecond
}
