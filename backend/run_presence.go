package main

import (
	"cmp"
	"encoding/json"
	"math"
	"slices"
	"strconv"
	"sync"
	"time"
)

const nearbyRunners = 12
const presenceTTL = 2500 * time.Millisecond

type runPose struct {
	Slide   float64 `json:"slide,omitempty"`
	Lng     float64 `json:"lng"`
	Lat     float64 `json:"lat"`
	Heading float64 `json:"heading"`
	Air     float64 `json:"air"`
}

type checkpoint struct {
	ID      string  `json:"id,omitempty"`
	MM      int64   `json:"mm,omitempty"`
	Reverse bool    `json:"reverse,omitempty"`
	Lng     float64 `json:"lng"`
	Lat     float64 `json:"lat"`
	Heading float64 `json:"heading"`
}

func (p *checkpoint) valid() bool {
	return p != nil && math.Abs(p.Lat) <= 85 && math.Abs(p.Lng) <= 180 && math.Abs(p.Heading) <= math.Pi
}

type nearbyRunner struct {
	Character string `json:"character"`
	room      string
	runPose
	ID      string `json:"id"`
	Running bool   `json:"running"`
}

type runnerPresence struct {
	nearbyRunner
	socket string
	at     time.Time
}

type runPresence struct {
	mu      sync.Mutex
	players map[int64]runnerPresence
}

func (p *runPresence) register(player int64, socket string, now time.Time) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.expire(now)
	if p.players == nil {
		p.players = make(map[int64]runnerPresence)
	}
	p.players[player] = runnerPresence{socket: socket, at: now}
}

// Presence only publishes the map position used to draw a runner. Scoring and
// pickup eligibility continue to be computed from the authoritative run.
func (p *runPresence) nearby(player int64, socket string, pose *runPose, state runState, now time.Time) []nearbyRunner {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.expire(now)
	current, exists := p.players[player]
	if exists && current.socket != socket {
		return nil
	}
	if state.Closed {
		delete(p.players, player)
		return nil
	}
	if pose == nil || math.Abs(pose.Lat) > 85 || math.Abs(pose.Lng) > 180 ||
		math.Abs(pose.Heading) > math.Pi || pose.Air < 0 || pose.Air > 1 || pose.Slide < 0 || pose.Slide > 1 {
		return nil
	}
	if p.players == nil {
		p.players = make(map[int64]runnerPresence)
	}
	current = runnerPresence{
		nearbyRunner: nearbyRunner{
			runPose: *pose, Character: state.Character, room: state.room,
			ID:      strconv.FormatInt(player, 10),
			Running: state.SpeedMM > 0,
		},
		socket: socket,
		at:     now,
	}
	p.players[player] = current

	type candidate struct {
		peer nearbyRunner
		gap  float64
	}
	var matches []candidate
	lngScale := math.Cos(pose.Lat * math.Pi / 180)
	for other, otherPose := range p.players {
		if other == player || otherPose.ID == "" || otherPose.room != state.room {
			continue
		}
		east := math.Remainder(otherPose.Lng-pose.Lng, 360) * lngScale
		north := otherPose.Lat - pose.Lat
		gap := east*east + north*north
		if gap <= .0013*.0013 {
			matches = append(matches, candidate{otherPose.nearbyRunner, gap})
		}
	}
	slices.SortFunc(matches, func(a, b candidate) int {
		return cmp.Compare(a.gap, b.gap)
	})
	result := make([]nearbyRunner, 0, min(nearbyRunners, len(matches)))
	for _, item := range matches[:cap(result)] {
		result = append(result, item.peer)
	}
	return result
}

func (p *runPresence) expire(now time.Time) {
	for id, peer := range p.players {
		if now.Sub(peer.at) > presenceTTL {
			delete(p.players, id)
		}
	}
}

// Count authenticated accounts once even if multiple devices are connected.
type onlinePlayers struct {
	mu       sync.Mutex
	sockets  map[string]onlineSocket
	revision int64
}
type onlineSocket struct {
	player    int64
	emit      func([]byte)
	challenge func(duelChallenge)
}

func (p *onlinePlayers) change(key string, client onlineSocket) {
	p.mu.Lock()
	if p.sockets == nil {
		p.sockets = make(map[string]onlineSocket)
	}
	if client.player != 0 {
		p.sockets[key] = client
	} else {
		if _, ok := p.sockets[key]; !ok {
			p.mu.Unlock()
			return
		}
		delete(p.sockets, key)
	}
	ids := make(map[int64]bool)
	listeners := make([]onlineSocket, 0, len(p.sockets))
	for _, conn := range p.sockets {
		ids[conn.player] = true
		listeners = append(listeners, conn)
	}
	p.revision++
	body, _ := json.Marshal(struct {
		Count    int   `json:"count"`
		Revision int64 `json:"revision"`
	}{len(ids), p.revision})
	p.mu.Unlock()
	// Never hold the registry lock during a socket write or disconnect.
	for _, conn := range listeners {
		conn.emit(body)
	}
}

// Take a consistent snapshot under the same lock as the socket counter.
// Profile lookups happen after the lock is released.
func (p *onlinePlayers) ids() []int64 {
	p.mu.Lock()
	defer p.mu.Unlock()
	seen := make(map[int64]bool, len(p.sockets))
	ids := make([]int64, 0, len(p.sockets))
	for _, client := range p.sockets {
		if !seen[client.player] {
			seen[client.player] = true
			ids = append(ids, client.player)
		}
	}
	return ids
}

// Notify only the invited account, across all its connected devices.
func (p *onlinePlayers) challenge(player int64, invitation duelChallenge) {
	p.mu.Lock()
	recipients := make([]func(duelChallenge), 0, 1)
	for _, conn := range p.sockets {
		if conn.player == player && conn.challenge != nil {
			recipients = append(recipients, conn.challenge)
		}
	}
	p.mu.Unlock()
	for _, send := range recipients {
		send(invitation)
	}
}
