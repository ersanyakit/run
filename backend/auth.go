package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var (
	telegramName = regexp.MustCompile(`^[A-Za-z0-9_]{3,32}$`)
	inviteCode   = regexp.MustCompile(`^[A-Za-z0-9_-]{16}$`)
	errAuth      = errors.New("Unable to verify your Telegram session.")
	errPacket    = errors.New("This Pepper Invite is empty, expired, or already claimed.")
	errBalance   = errors.New("You do not have enough peppers for this invite.")
)

type telegramUser struct {
	ID    int64  `json:"id"`
	First string `json:"first_name"`
	Last  string `json:"last_name"`
	Photo string `json:"photo_url"`
}

// Match the database character limit without rejecting a verified session
// because the display name contains multi-byte characters.
func (user telegramUser) displayName() string {
	name := strings.TrimSpace(strings.ReplaceAll(user.First+" "+user.Last, "\x00", ""))
	if name == "" {
		return "Runner"
	}
	chars := []rune(name)
	if len(chars) > 160 {
		return strings.TrimSpace(string(chars[:160]))
	}
	return name
}

func mac(key []byte, text string) []byte {
	h := hmac.New(sha256.New, key)
	h.Write([]byte(text))
	return h.Sum(nil)
}
func digest(raw string) string { sum := sha256.Sum256([]byte(raw)); return hex.EncodeToString(sum[:]) }

func telegramLogin(raw, botToken string, now time.Time) (telegramUser, string, string, error) {
	var user telegramUser
	if len(raw) > 16*1024 || botToken == "" {
		return user, "", "", errAuth
	}
	args, err := url.ParseQuery(raw)
	if err != nil {
		return user, "", "", errAuth
	}
	provided, err := hex.DecodeString(args.Get("hash"))
	if err != nil || len(provided) != sha256.Size {
		return user, "", "", errAuth
	}
	parts := make([]string, 0, len(args))
	for key, list := range args {
		if len(list) != 1 || strings.ContainsAny(key, "\r\n=") || strings.ContainsAny(list[0], "\r\n") {
			return user, "", "", errAuth
		}
		if key != "hash" {
			parts = append(parts, key+"="+list[0])
		}
	}
	sort.Strings(parts)
	expected := mac(mac([]byte("WebAppData"), botToken), strings.Join(parts, "\n"))
	if !hmac.Equal(provided, expected) {
		return user, "", "", errAuth
	}
	timestamp, err := strconv.ParseInt(args.Get("auth_date"), 10, 64)
	if err != nil || timestamp < now.Add(-10*time.Minute).Unix() || timestamp > now.Add(30*time.Second).Unix() {
		return user, "", "", errAuth
	}
	if json.Unmarshal([]byte(args.Get("user")), &user) != nil || user.ID <= 0 {
		return user, "", "", errAuth
	}
	image, err := url.Parse(user.Photo)
	if err != nil || image.Scheme != "https" || image.User != nil || image.Host == "" || len(user.Photo) > 2048 {
		user.Photo = ""
	}
	return user, args.Get("start_param"), hex.EncodeToString(provided), nil
}

func (s *service) authenticate(token string) (Session, error) {
	var session Session
	if len(token) != 43 {
		return session, errAuth
	}
	err := s.db.First(&session, "token_hash = ? AND expires_at > ?", digest(token), time.Now().UTC()).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return session, errAuth
	}
	if err == nil && time.Until(session.ExpiresAt) < time.Hour {
		err = s.extendSession(&session)
	}
	return session, err
}

func (s *service) extendSession(session *Session) error {
	now := time.Now().UTC()
	next := now.Add(12 * time.Hour)
	result := s.db.Model(&Session{}).Where("token_hash = ? AND expires_at > ?", session.TokenHash, now).Update("expires_at", next)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 {
		return errAuth
	}
	session.ExpiresAt = next
	return nil
}
func (s *service) login(raw, previousToken, invite string) (string, int64, string, error) {
	now := time.Now().UTC()
	user, start, initHash, err := telegramLogin(raw, s.botToken, now)
	if err != nil {
		return "", 0, "", err
	}
	if start == "" && validStart(invite) {
		start = invite
	}
	token := randomID(32)
	notice := ""
	err = s.db.Transaction(func(tx *gorm.DB) error {
		profile := Player{ID: user.ID, Name: user.displayName(), Photo: user.Photo, InviteCode: randomID(12)}
		insert := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "id"}}, DoNothing: true}).Create(&profile)
		if insert.Error != nil {
			return insert.Error
		}
		first := insert.RowsAffected == 1
		if first {
			if err := welcome(tx, user.ID); err != nil {
				return err
			}
			notice = "Welcome! You received 10 of every pepper."
		}
		if err := tx.Model(&Player{}).Where("id = ?", user.ID).Updates(map[string]any{"name": profile.Name, "photo": profile.Photo}).Error; err != nil {
			return err
		}
		var used Session
		err := tx.First(&used, "init_hash = ?", initHash).Error
		if err == nil {
			if used.TokenHash != digest(previousToken) || !used.ExpiresAt.After(now) {
				return errAuth
			}
			token = previousToken
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if err := tx.Create(&Session{TokenHash: digest(token), InitHash: initHash, PlayerID: user.ID, ExpiresAt: now.Add(12 * time.Hour)}).Error; err != nil {
			return err
		}
		code := strings.TrimPrefix(strings.TrimPrefix(start, "r_"), "p_")
		if !inviteCode.MatchString(code) {
			return nil
		}
		var sender int64
		if strings.HasPrefix(start, "p_") && s.packets {
			owner, claimErr := claimPacket(tx, code, user.ID, now)
			if claimErr == nil {
				sender = owner
				notice = "You claimed a pepper from the invite."
			} else if errors.Is(claimErr, errPacket) {
				notice = errPacket.Error()
			} else {
				return claimErr
			}
		} else if strings.HasPrefix(start, "r_") && first {
			var ref Player
			lookup := tx.First(&ref, "invite_code = ?", code).Error
			if lookup == nil {
				sender = ref.ID
			} else if !errors.Is(lookup, gorm.ErrRecordNotFound) {
				return lookup
			}
		}
		if first && sender != 0 && sender != user.ID {
			if err := tx.Model(&Player{}).Where("id = ?", user.ID).Update("referrer_id", sender).Error; err != nil {
				return err
			}
			return rewardReferral(tx, user.ID, sender)
		}
		return nil
	})
	if errors.Is(err, gorm.ErrDuplicatedKey) {
		err = errAuth
	}
	if err != nil {
		return "", 0, "", err
	}
	return token, user.ID, notice, nil
}
func claimPacket(tx *gorm.DB, code string, recipient int64, now time.Time) (int64, error) {
	var packet Packet
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&packet, "code = ?", code).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return 0, errPacket
	}
	if err != nil {
		return 0, err
	}
	if packet.OwnerID == recipient || packet.Remaining < 1 || !packet.ExpiresAt.After(now) {
		return 0, errPacket
	}
	insert := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&PacketClaim{Code: code, PlayerID: recipient})
	if insert.Error != nil {
		return 0, insert.Error
	}
	if insert.RowsAffected == 0 {
		return 0, errPacket
	}
	if err := tx.Model(&packet).Update("remaining", packet.Remaining-1).Error; err != nil {
		return 0, err
	}
	return packet.OwnerID, addHolding(tx, recipient, packet.Variety, 1)
}
