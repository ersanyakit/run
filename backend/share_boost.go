package main

import (
	"github.com/gofiber/fiber/v3"
	"gorm.io/gorm"
)

const kilometreMM = 1_000_000

type postBoost struct {
	KM         int64 `json:"km"`
	Multiplier int64 `json:"multiplier"`
}

func shareFactor(km int64) int64 { return min(4, km+2) }

func (r *Run) shareOffer(km int64) *postBoost {
	// The share sheet can stay open while the runner crosses a kilometre.
	current := r.MM / kilometreMM
	if r.ClosedAt != nil || !r.openStreets() || r.DuelCode != "" || km < r.SharedKM || km > current || km < current-1 {
		return nil
	}
	return &postBoost{km, shareFactor(km)}
}

// Sharing is a game action. No X account or post URL is collected.
func (s *service) shareBoost(c fiber.Ctx) error {
	var input struct {
		RunID string `json:"runID"`
		KM    int64  `json:"km"`
	}
	if c.Bind().Body(&input) != nil || input.RunID == "" {
		return fail(c, 400, errInput)
	}
	id := c.Locals("player").(int64)
	var offer *postBoost
	err := s.db.Transaction(func(tx *gorm.DB) error {
		player, err := lockPlayer(tx, id)
		if err != nil {
			return err
		}
		if player.RunID != input.RunID {
			return errRun
		}
		var live Run
		if err := tx.First(&live, "id = ? AND player_id = ?", input.RunID, id).Error; err != nil {
			return err
		}
		offer = live.shareOffer(input.KM)
		if offer == nil {
			// Retrying after a backgrounded WebView lost the response must not extend the reward.
			if input.KM >= 0 && live.SharedKM == input.KM+1 && live.DuelCode == "" && live.ClosedAt == nil {
				offer = &postBoost{input.KM, shareFactor(input.KM)}
				return nil
			}
			return errRun
		}
		live.SharedKM = input.KM + 1
		live.ShareUntilMM = live.MM + kilometreMM
		return tx.Save(&live).Error
	})
	if err != nil {
		return fail(c, 409, err)
	}
	return c.JSON(offer)
}
