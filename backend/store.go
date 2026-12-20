package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var varieties = []string{"kapia", "long-green", "charleston", "bell", "paste", "hot", "sweet", "jalapeno", "habanero", "chili", "hungarian", "purple"}

type Player struct {
	Daily      DailyProgress `gorm:"embedded;embeddedPrefix:daily_"`
	BestScore  int64         `gorm:"index;default:0"`
	Character  string        `gorm:"size:12"`
	Checkpoint *checkpoint   `gorm:"serializer:json;type:jsonb"`
	ID         int64         `gorm:"primaryKey;autoIncrement:false"`
	Name       string        `gorm:"size:160"`
	Photo      string        `gorm:"size:2048"`
	InviteCode string        `gorm:"size:32;uniqueIndex;not null"`
	ReferrerID *int64        `gorm:"index"`
	RunID      string        `gorm:"size:32"`
	BestMM     int64         `gorm:"index"`
	TotalMM    int64         `gorm:"index"`
	Earned     int64         `gorm:"index"`
	GPSBestMM  int64         `gorm:"index"`
	GPSTotalMM int64
	CreatedAt  time.Time
}
type Session struct {
	TokenHash string    `gorm:"size:64;primaryKey"`
	InitHash  string    `gorm:"size:64;uniqueIndex;not null"`
	PlayerID  int64     `gorm:"index;not null"`
	ExpiresAt time.Time `gorm:"index"`
}
type Holding struct {
	PlayerID int64  `gorm:"primaryKey;autoIncrement:false"`
	Variety  string `gorm:"primaryKey;size:24"`
	Count    int64  `gorm:"not null;check:count >= 0"`
}
type Run struct {
	RoadProgress  `gorm:"embedded"`
	DuelCode      string `gorm:"size:16"`
	Character     string `gorm:"size:12"`
	BoostUntil    time.Time
	ID            string `gorm:"size:32;primaryKey"`
	PlayerID      int64  `gorm:"index;not null"`
	Seed          []byte `gorm:"not null"`
	Sequence      int64
	SocketID      string `gorm:"size:64"`
	ClientKey     string `gorm:"size:64"`
	LaneChangedAt time.Time
	MM            int64
	Lane          int
	LastTick      time.Time
	StartedAt     time.Time
	GPS           bool
	CourseKey     string `gorm:"size:48"`
	LimitMM       int64
	JumpedAt      time.Time
	RouteMM       int64
	Reverse       bool
	PepperLeg     int64
	TurnedAt      time.Time
	FixAt         int64
	LastGPSAt     time.Time
	Latitude      float64
	Longitude     float64
	Heading       float64
	Speed         float64
	ClosedAt      *time.Time
}
type RunDrop struct {
	Points          int64
	RunID           string `gorm:"primaryKey;size:32"`
	Number          int64  `gorm:"primaryKey;autoIncrement:false"`
	Variety         string `gorm:"size:24"`
	Latitude        float64
	Longitude       float64
	Eligible        bool
	Claimed         bool
	ClaimedSequence int64
	CrossedAt       time.Time
}
type Packet struct {
	Code      string `gorm:"size:32;primaryKey"`
	OwnerID   int64  `gorm:"index;not null"`
	Variety   string `gorm:"size:24;not null"`
	Remaining int64  `gorm:"not null;check:remaining >= 0"`
	CreatedAt time.Time
	ExpiresAt time.Time `gorm:"index"`
}
type PacketClaim struct {
	Code      string `gorm:"primaryKey;size:32"`
	PlayerID  int64  `gorm:"primaryKey;autoIncrement:false"`
	CreatedAt time.Time
}

type WelcomeGrant struct {
	PlayerID  int64 `gorm:"primaryKey;autoIncrement:false"`
	CreatedAt time.Time
}

// The grant marker and all twelve inventory credits commit in one PostgreSQL statement.
func welcome(tx *gorm.DB, playerID int64) error {
	return tx.Exec(`WITH new_grants AS (
   INSERT INTO welcome_grants (player_id,created_at)
   SELECT id, CURRENT_TIMESTAMP FROM players WHERE (? = 0 OR id = ?)
   ON CONFLICT (player_id) DO NOTHING RETURNING player_id
 )
 INSERT INTO holdings (player_id,variety,count)
 SELECT player_id, variety, 10 FROM new_grants CROSS JOIN unnest(string_to_array(?, ',')) AS variety
 ON CONFLICT (player_id,variety) DO UPDATE SET count = holdings.count + EXCLUDED.count`,
		playerID, playerID, strings.Join(varieties, ",")).Error
}
func randomBytes(size int) []byte {
	value := make([]byte, size)
	if _, err := rand.Read(value); err != nil {
		panic(err)
	}
	return value
}
func randomID(size int) string { return base64.RawURLEncoding.EncodeToString(randomBytes(size)) }
func addHolding(tx *gorm.DB, id int64, variety string, amount int64) error {
	holding := Holding{PlayerID: id, Variety: variety, Count: amount}
	return tx.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "player_id"}, {Name: "variety"}},
		DoUpdates: clause.Assignments(map[string]any{"count": gorm.Expr("holdings.count + EXCLUDED.count")}),
	}).Create(&holding).Error
}
func permittedVariety(name string) bool {
	for _, variety := range varieties {
		if name == variety {
			return true
		}
	}
	return false
}
func lockPlayer(tx *gorm.DB, id int64) (Player, error) {
	var p Player
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&p, id).Error
	return p, err
}
func (s *service) maintenance(ctx context.Context) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			now := time.Now().UTC()
			_ = s.db.Where("expires_at < ?", now.Add(-24*time.Hour)).Delete(&Session{}).Error
			_ = s.db.Where("expires_at < ?", now.Add(-time.Hour)).Delete(&Duel{}).Error
			var packets []Packet
			if s.db.Where("expires_at <= ? AND remaining > 0", now).Limit(100).Find(&packets).Error != nil {
				continue
			}
			for _, candidate := range packets {
				_ = s.db.Transaction(func(tx *gorm.DB) error {
					var packet Packet
					err := tx.Clauses(clause.Locking{Strength: "UPDATE", Options: "SKIP LOCKED"}).First(&packet, "code = ?", candidate.Code).Error
					if errors.Is(err, gorm.ErrRecordNotFound) {
						return nil
					}
					if err != nil || packet.Remaining == 0 {
						return err
					}
					if err := addHolding(tx, packet.OwnerID, packet.Variety, packet.Remaining); err != nil {
						return err
					}
					return tx.Model(&packet).Update("remaining", 0).Error
				})
			}
		}
	}
}
