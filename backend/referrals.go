package main

import (
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type ReferralGrant struct {
	ReferredID int64 `gorm:"primaryKey;autoIncrement:false"`
	InviterID  int64 `gorm:"index;not null"`
	Amount     int   `gorm:"not null"`
	CreatedAt  time.Time
}

const referralReward = 100

func rewardReferral(tx *gorm.DB, referred, inviter int64) error {
	if referred == inviter || inviter <= 0 {
		return nil
	}
	offer := ReferralGrant{ReferredID: referred, InviterID: inviter, Amount: referralReward}
	grant := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&offer)
	if grant.Error != nil || grant.RowsAffected == 0 {
		return grant.Error
	}
	counts := make([]int64, len(varieties))
	for given := 0; given < referralReward; {
		for _, value := range randomBytes(referralReward - given) {
			// Reject the remainder of the byte range to give all varieties equal probability.
			if int(value) >= 256-256%len(varieties) {
				continue
			}
			counts[int(value)%len(varieties)]++
			given++
		}
	}
	for i, count := range counts {
		if count == 0 {
			continue
		}
		if err := addHolding(tx, inviter, varieties[i], count); err != nil {
			return err
		}
	}
	return nil
}
func backfillReferrals(db *gorm.DB) error {
	for {
		var people []Player
		if err := db.Where("referrer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM referral_grants WHERE referred_id = players.id)").Order("id").Limit(200).Find(&people).Error; err != nil {
			return err
		}
		if len(people) == 0 {
			return nil
		}
		for _, p := range people {
			if p.ReferrerID == nil || *p.ReferrerID <= 0 || *p.ReferrerID == p.ID {
				if err := db.Model(&p).Update("referrer_id", nil).Error; err != nil {
					return err
				}
				continue
			}
			if err := db.Transaction(func(tx *gorm.DB) error { return rewardReferral(tx, p.ID, *p.ReferrerID) }); err != nil {
				return err
			}
		}
	}
}
