package main

import (
	"encoding/hex"
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestTelegramDisplayNames(t *testing.T) {
	now := time.Unix(1800000000, 0)
	for _, tc := range []struct{ raw, want string }{
		{`{"id":42}`, "Runner"},
		{`{"id":42,"first_name":"  ","last_name":""}`, "Runner"},
		{`{"id":42,"first_name":"さくら"}`, "さくら"},
		{`{"id":42,"first_name":"` + strings.Repeat("あ", 54) + `"}`, strings.Repeat("あ", 54)},
		{`{"id":42,"first_name":"` + strings.Repeat("🌶", 159) + `","last_name":"雪"}`, strings.Repeat("🌶", 159)},
	} {
		v := url.Values{"auth_date": {"1800000000"}, "user": {tc.raw}}
		v.Set("hash", hex.EncodeToString(mac(mac([]byte("WebAppData"), "test"), "auth_date=1800000000\nuser="+tc.raw)))
		u, _, _, err := telegramLogin(v.Encode(), "test", now)
		if err != nil || u.displayName() != tc.want {
			t.Fatalf("unexpected display name %q: %v", u.displayName(), err)
		}
		if _, _, _, err := telegramLogin(v.Encode(), "different", now); err == nil {
			t.Fatal("invalid signature accepted")
		}
	}
}
