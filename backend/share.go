package main

import (
	"crypto/hmac"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"html/template"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"gorm.io/gorm/clause"
)

// Only publish an immutable snapshot of game stats and the referral code.
// No account names, Telegram IDs, run IDs or coordinates belong in a card.
type scoreCard struct {
	Mode      string  `json:"m"`
	Character string  `json:"c,omitempty"`
	Referral  string  `json:"r"`
	MM        int64   `json:"d"`
	Score     int64   `json:"s"`
	Peppers   int64   `json:"p"`
	Rank      int     `json:"n,omitempty"`
	Top       []int64 `json:"t,omitempty"`
}

// The URL carries only a compact base-36 Snowflake. One immutable snapshot
// can be shared repeatedly without creating another row or leaking its payload.
type SharedCard struct {
	ID       int64  `gorm:"primaryKey;autoIncrement:false"`
	Snapshot string `gorm:"uniqueIndex;size:512;not null"`
}

type cardClock struct {
	last   atomic.Int64
	worker int64
}

var shareClock = cardClock{worker: int64(binary.BigEndian.Uint16(randomBytes(2)) & 1023)}

func (g *cardClock) next(now time.Time) int64 {
	// 41 bits of milliseconds since 2025, 10 worker bits and 12 sequence bits.
	const epoch = 1735689600000
	for {
		last := g.last.Load()
		stamp := max((now.UnixMilli()-epoch)<<12, last+1)
		if g.last.CompareAndSwap(last, stamp) {
			return (stamp>>12)<<22 | g.worker<<12 | stamp&4095
		}
	}
}

func (s *service) saveCard(card scoreCard) (string, error) {
	raw, err := json.Marshal(card)
	if err != nil {
		return "", err
	}
	for i := 0; i < 4; i++ {
		row := SharedCard{ID: shareClock.next(time.Now()), Snapshot: string(raw)}
		insert := s.db.Clauses(clause.OnConflict{DoNothing: true}).Create(&row)
		if insert.Error != nil {
			return "", insert.Error
		}
		if insert.RowsAffected > 0 {
			return strconv.FormatInt(row.ID, 36), nil
		}
		// Concurrent duplicate or ID collision after another process starts.
		var existing SharedCard
		lookup := s.db.Select("id").Where("snapshot = ?", row.Snapshot).Limit(1).Find(&existing)
		if lookup.Error != nil {
			return "", lookup.Error
		}
		if lookup.RowsAffected > 0 {
			return strconv.FormatInt(existing.ID, 36), nil
		}
	}
	return "", fmt.Errorf("unable to allocate scorecard ID")
}

func (s *service) shortCard(code string) (scoreCard, bool) {
	var row SharedCard
	var card scoreCard
	id, err := strconv.ParseInt(code, 36, 64)
	if err != nil || id <= 0 || strconv.FormatInt(id, 36) != code {
		return card, false
	}
	if s.db.First(&row, id).Error != nil {
		return card, false
	}
	if json.Unmarshal([]byte(row.Snapshot), &card) != nil {
		return card, false
	}
	return card, true
}

func (s *service) signCard(card scoreCard) string {
	raw, _ := json.Marshal(card)
	body := base64.RawURLEncoding.EncodeToString(raw)
	return body + "." + base64.RawURLEncoding.EncodeToString(mac([]byte(s.botToken), "scorecard-v1/"+body))
}

func (s *service) readCard(code string) (scoreCard, bool) {
	var card scoreCard
	body, signature, ok := strings.Cut(code, ".")
	if !ok || len(code) > 512 {
		return card, false
	}
	sig, err := base64.RawURLEncoding.DecodeString(signature)
	if err != nil || !hmac.Equal(sig, mac([]byte(s.botToken), "scorecard-v1/"+body)) {
		return card, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(body)
	if err != nil || json.Unmarshal(raw, &card) != nil {
		return card, false
	}
	return card, true
}

func (s *service) createCard(c fiber.Ctx) error {
	var input struct {
		Mode string `json:"mode"`
	}
	if c.Bind().Body(&input) != nil || (input.Mode != "run" && input.Mode != "total" && input.Mode != "score") {
		return fail(c, 400, errInput)
	}
	var p Player
	if err := s.db.First(&p, c.Locals("player").(int64)).Error; err != nil {
		return fail(c, 503, err)
	}
	var boost *postBoost
	card := scoreCard{Mode: input.Mode, Referral: p.InviteCode, MM: p.TotalMM, Score: p.BestScore, Peppers: p.Earned}
	if input.Mode == "run" {
		var r Run
		if p.RunID == "" || s.db.Where("id = ? AND player_id = ?", p.RunID, p.ID).First(&r).Error != nil || !r.openStreets() {
			return fail(c, 400, errRun)
		}
		if validCharacter(r.Character) {
			card.Character = r.Character
		}
		boost = r.shareOffer(r.MM / kilometreMM)
		card.MM, card.Score, card.Peppers = r.MM, r.MM/1000+r.Points, r.Pickups
	} else {
		if validCharacter(p.Character) {
			card.Character = p.Character
		}
		rows, err := s.rankings(input.Mode == "score")
		if err != nil {
			return fail(c, 503, err)
		}
		for i, row := range rows {
			if row.ID == p.ID {
				card.Rank = i + 1
			}
			if i >= 3 {
				continue
			}
			value := row.TotalMM
			if input.Mode == "score" {
				value = row.BestScore
			}
			card.Top = append(card.Top, value)
		}
	}
	code, err := s.saveCard(card)
	if err != nil {
		return fail(c, 503, err)
	}
	url := s.origin + "/s/" + code
	return c.JSON(fiber.Map{"url": url, "image": url + "/i.jpg", "text": card.caption(), "boost": boost})
}

func cardDistance(mm int64) string {
	m := mm / 1000
	if m < 1000 {
		return fmt.Sprintf("%d m", m)
	}
	return strconv.FormatFloat(float64(m)/1000, 'f', -1, 64) + " km"
}

func cardNumber(value int64) string {
	digits := strconv.FormatInt(value, 10)
	start := 0
	if value < 0 {
		start = 1
	}
	for i := len(digits) - 3; i > start; i -= 3 {
		digits = digits[:i] + "," + digits[i:]
	}
	return digits
}

func (card scoreCard) caption() string {
	points := cardNumber(card.Score) + " pts"
	distance := cardDistance(card.MM)
	switch card.Mode {
	case "score":
		return "🌶️ My ChiliRun best is " + points + ". Can you top it?"
	case "total":
		return "🏁 I've logged " + distance + " in ChiliRun. Race me on Telegram!"
	}
	peppers := " peppers"
	if card.Peppers == 1 {
		peppers = " pepper"
	}
	if name := cardRunnerNames[card.Character]; name != "" {
		return fmt.Sprintf("🌶️ %s and I ran %s in ChiliRun! %s · %s%s. Beat our run?", name, distance, points, cardNumber(card.Peppers), peppers)
	}
	return fmt.Sprintf("🌶️ My ChiliRun dash: %s · %s · %s%s. Beat my run?", distance, points, cardNumber(card.Peppers), peppers)
}

type previewPage struct {
	Caption, Description, URL, Image, Link, MIME string
	Height                                       int
	Duel                                         bool
}

var cardPage = template.Must(template.New("score").Parse(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{.Caption}}</title>
<link rel="canonical" href="{{.URL}}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@kewlswap">
<meta name="twitter:title" content="{{.Caption}}">
<meta name="twitter:description" content="{{.Description}}">
<meta name="twitter:image" content="{{.Image}}">
<meta name="twitter:image:alt" content="{{.Caption}}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ChiliRun">
<meta property="og:url" content="{{.URL}}">
<meta property="og:title" content="{{.Caption}}">
<meta property="og:description" content="{{.Description}}">
<meta property="og:image" content="{{.Image}}">
<meta property="og:image:secure_url" content="{{.Image}}">
<meta property="og:image:type" content="{{.MIME}}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="{{.Height}}">
<meta property="og:image:alt" content="{{.Caption}}">
<meta name="robots" content="noindex,follow,max-image-preview:large">
<meta name="referrer" content="no-referrer">
<style>
body{margin:0;min-height:100dvh;background:#04231d;color:#fff0db;font:600 18px system-ui;display:grid;place-items:center}
main{width:min(92vw,760px);text-align:center}img{width:100%;border-radius:20px}
a{display:inline-block;text-decoration:none;background:#e0ff4a;color:#06241a;padding:15px 26px;border-radius:14px}
</style></head><body><main><img src="{{.Image}}" alt="{{.Caption}}"><p>{{.Caption}}</p>
<a href="{{.Link}}">{{if .Duel}}Join duel on Telegram{{else}}Play ChiliRun on Telegram{{end}}</a></main>
{{if .Duel}}<script>location.replace(document.querySelector('main a').href)</script>{{end}}</body></html>`))

// Give new shares a fresh cache key without changing any signed snapshots.
func (s *service) cardURL(code string) string {
	return s.origin + "/api/cards/v3/" + strings.Replace(code, ".", "/", 1)
}

func (s *service) publicCards(api fiber.Router) {
	api.Get("/cards/amazon/cover.png", func(c fiber.Ctx) error {
		data, err := gameCover()
		if err != nil {
			return fiber.ErrInternalServerError
		}
		c.Set("Cache-Control", "public, max-age=86400, immutable")
		c.Type("png")
		return c.Send(data)
	})
	s.cardHandlers(api, false, []string{"/cards/v3/:code/:signature", "/cards/v2/:code/:signature", "/cards/:code"}, s.readCard, s.cardURL)
}

func (s *service) cardHandlers(router fiber.Router, compact bool, paths []string, read func(string) (scoreCard, bool), canonical func(string) string) {
	codeFor := func(c fiber.Ctx) string {
		if signature := c.Params("signature"); signature != "" {
			return c.Params("code") + "." + signature
		}
		return c.Params("code")
	}
	limit := limiter.New(limiter.Config{Max: 120, Expiration: time.Minute})
	image := func(c fiber.Ctx) error {
		card, ok := read(codeFor(c))
		if !ok {
			return fiber.ErrNotFound
		}
		jpg := strings.HasSuffix(c.Path(), "/i.jpg")
		data, err := encodeCard(card, jpg)
		if err != nil {
			return fiber.ErrInternalServerError
		}
		c.Set("Cache-Control", "public, max-age=86400, immutable")
		if jpg {
			c.Type("jpg")
		} else {
			c.Type("png")
		}
		return c.Send(data)
	}
	page := func(c fiber.Ctx) error {
		code := codeFor(c)
		card, ok := read(code)
		if !ok {
			return fiber.ErrNotFound
		}
		url := canonical(code)
		suffix, mime := "/score.png", "image/png"
		if compact {
			suffix, mime = "/i.jpg", "image/jpeg"
		}
		c.Set("Cache-Control", "public, max-age=3600")
		c.Type("html", "utf-8")
		return cardPage.Execute(c.Response().BodyWriter(), previewPage{
			Caption: card.caption(), URL: url, Image: url + suffix, Link: s.link("r_" + card.Referral), MIME: mime, Height: 630,
			Description: "Run real streets, collect peppers and challenge friends on Telegram.",
		})
	}
	for _, path := range paths {
		if compact {
			router.Get(path+"/i.jpg", limit, image)
		}
		router.Get(path+"/score.png", limit, image)
		router.Get(path, page)
	}
}
