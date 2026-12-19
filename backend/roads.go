package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/paulmach/orb"
	"github.com/paulmach/orb/encoding/mvt"
	"github.com/paulmach/orb/maptile"
)

const roadZoom = 14

type roadEdge struct{ a, b orb.Point }
type roadCache struct {
	mu        sync.Mutex
	template  string
	refreshed time.Time
	tiles     map[maptile.Tile][]roadEdge
}

var mapRoads roadCache
var roadClient = &http.Client{Timeout: 4500 * time.Millisecond}

type location struct {
	Lat       float64 `json:"lat"`
	Lng       float64 `json:"lng"`
	Accuracy  float64 `json:"accuracy"`
	Timestamp int64   `json:"timestamp"`
}

func (fix *location) valid(now time.Time) bool {
	return fix != nil && math.Abs(fix.Lat) < 85 && math.Abs(fix.Lng) <= 180 &&
		fix.Accuracy > 0 && fix.Accuracy <= 32 && fix.Timestamp >= now.Add(-18*time.Second).UnixMilli() &&
		fix.Timestamp <= now.Add(4*time.Second).UnixMilli()
}
func (fix location) point() orb.Point { return orb.Point{fix.Lng, fix.Lat} }
func delta(a, b orb.Point) (float64, float64) {
	return (b[0] - a[0]) * 111195 * math.Cos(a[1]*math.Pi/180), (b[1] - a[1]) * 111195
}
func metres(a, b orb.Point) float64  { x, y := delta(a, b); return math.Hypot(x, y) }
func bearing(a, b orb.Point) float64 { x, y := delta(a, b); return math.Atan2(x, y) * 180 / math.Pi }
func interpolate(a, b orb.Point, t float64) orb.Point {
	return orb.Point{a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t}
}
func project(p orb.Point, e roadEdge) (orb.Point, float64) {
	x, y := delta(e.a, e.b)
	u, v := delta(e.a, p)
	if x*x+y*y == 0 {
		return e.a, metres(p, e.a)
	}
	t := max(0, min(1, (x*u+y*v)/(x*x+y*y)))
	q := interpolate(e.a, e.b, t)
	return q, metres(p, q)
}
func nearRoad(p orb.Point, edges []roadEdge, limit float64) (orb.Point, bool) {
	var best orb.Point
	found := false
	for _, edge := range edges {
		q, d := project(p, edge)
		if d <= limit {
			best, limit, found = q, d, true
		}
	}
	return best, found
}
func readMapResource(link string, limit int64) ([]byte, error) {
	resp, err := roadClient.Get(link)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("road tile service returned %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if int64(len(body)) > limit {
		return nil, errors.New("road tile exceeds size limit")
	}
	return body, err
}
func (c *roadCache) get(p orb.Point) ([]roadEdge, error) {
	tile := maptile.At(p, roadZoom)
	c.mu.Lock()
	if c.refreshed.IsZero() || time.Since(c.refreshed) > time.Hour {
		c.mu.Unlock()
		payload, err := readMapResource("https://tiles.openfreemap.org/planet", 128*1024)
		if err != nil {
			return nil, err
		}
		var meta struct {
			Tiles   []string
			MaxZoom int `json:"maxzoom"`
		}
		if json.Unmarshal(payload, &meta) != nil || len(meta.Tiles) == 0 || meta.MaxZoom < int(roadZoom) ||
			!strings.HasPrefix(meta.Tiles[0], "https://tiles.openfreemap.org/planet/") {
			return nil, errors.New("map metadata unavailable")
		}
		c.mu.Lock()
		if meta.Tiles[0] != c.template {
			c.tiles = make(map[maptile.Tile][]roadEdge)
		}
		c.template, c.refreshed = meta.Tiles[0], time.Now()
	}
	cached, ok := c.tiles[tile]
	template := c.template
	c.mu.Unlock()
	if ok {
		return cached, nil
	}
	link := strings.NewReplacer("{z}", strconv.Itoa(int(tile.Z)), "{x}", strconv.Itoa(int(tile.X)), "{y}", strconv.Itoa(int(tile.Y))).Replace(template)
	content, err := readMapResource(link, 4*1024*1024)
	if err != nil {
		return nil, err
	}
	layers, err := mvt.Unmarshal(content)
	if err != nil {
		layers, err = mvt.UnmarshalGzipped(content)
	}
	if err != nil {
		return nil, err
	}
	edges := []roadEdge{}
	for _, layer := range layers {
		if layer.Name != "transportation" {
			continue
		}
		layer.ProjectToWGS84(tile)
		accept := func(line orb.LineString) {
			for i := 1; i < len(line); i++ {
				if line[i-1] != line[i] {
					edges = append(edges, roadEdge{line[i-1], line[i]})
				}
			}
		}
		for _, feature := range layer.Features {
			switch feature.Properties["class"] {
			case "minor", "tertiary", "secondary", "primary", "service", "track", "path", "pedestrian":
			default:
				continue
			}
			props := feature.Properties
			if props["brunnel"] == "tunnel" || props["access"] == "no" || props["access"] == "private" || props["foot"] == "no" {
				continue
			}
			switch line := feature.Geometry.(type) {
			case orb.LineString:
				accept(line)
			case orb.MultiLineString:
				for _, part := range line {
					accept(part)
				}
			}
		}
	}
	c.mu.Lock()
	if template == c.template {
		if len(c.tiles) >= 96 {
			for key := range c.tiles {
				delete(c.tiles, key)
				break
			}
		}
		c.tiles[tile] = edges
	}
	c.mu.Unlock()
	return edges, nil
}
func lanePosition(p orb.Point, heading float64, lane int) orb.Point {
	offset := float64(lane-1) * 1.15
	angle := heading * math.Pi / 180
	return orb.Point{p[0] + math.Cos(angle)*offset/(111195*math.Cos(p[1]*math.Pi/180)), p[1] - math.Sin(angle)*offset/111195}
}
func coordinateKey(p orb.Point) string { return fmt.Sprintf("%.6f,%.6f", p[0], p[1]) }
func roadsideDrops(p orb.Point, edges []roadEdge, seed []byte) []drop {
	var candidates []drop
	seen := map[int64]bool{}
	for _, edge := range edges {
		_, rangeTo := project(p, edge)
		if rangeTo > 70 {
			continue
		}
		a, b := edge.a, edge.b
		ak, bk := coordinateKey(a), coordinateKey(b)
		if bk < ak {
			a, b, ak, bk = b, a, bk, ak
		}
		length := metres(a, b)
		if length < 5 {
			continue
		}
		slots := max(1, int(length/16))
		for i := 0; i < slots; i++ {
			data := mac(seed, ak+"/"+bk+"/"+strconv.Itoa(i))
			t := (float64(i) + .26 + .48*float64(data[0])/255) / float64(slots)
			q := lanePosition(interpolate(a, b, t), bearing(a, b), int(data[8]%3))
			if metres(p, q) > 70 {
				continue
			}
			// Restricted to exact integers JavaScript can safely round-trip.
			number := int64(0)
			for _, octet := range data[2:8] {
				number = (number << 8) | int64(octet)
			}
			if seen[number] {
				continue
			}
			seen[number] = true
			candidates = append(candidates, drop{Number: number, Lat: q[1], Lng: q[0], Variety: varieties[int(data[1])%len(varieties)]})
		}
	}
	sort.Slice(candidates, func(i, j int) bool { return metres(p, candidates[i].point()) < metres(p, candidates[j].point()) })
	if len(candidates) > 32 {
		candidates = candidates[:32]
	}
	return candidates
}
