package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var varieties = []string{"kapia", "long-green", "charleston", "bell", "paste", "hot", "sweet", "jalapeno", "habanero", "chili", "hungarian", "purple"}

type Player struct {
	ID         int64  `gorm:"primaryKey;autoIncrement:false"`
	Name       string `gorm:"size:160"`
	Photo      string `gorm:"size:2048"`
	InviteCode string `gorm:"size:32;uniqueIndex;not null"`
	ReferrerID *int64 `gorm:"index"`
	RunID      string `gorm:"size:32"`
	BestMM     int64  `gorm:"index"`
	TotalMM    int64
	Earned     int64 `gorm:"index"`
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
	ID            string `gorm:"size:32;primaryKey"`
	PlayerID      int64  `gorm:"index;not null"`
	Seed          []byte `gorm:"not null"`
	Sequence      int64
	SocketID      string `gorm:"size:64"`
	LaneChangedAt time.Time
	MM            int64
	Lane          int
	LastTick      time.Time
	StartedAt     time.Time
	ClosedAt      *time.Time
}
type RunDrop struct {
	RunID   string `gorm:"primaryKey;size:32"`
	Number  int64  `gorm:"primaryKey;autoIncrement:false"`
	Claimed bool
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
