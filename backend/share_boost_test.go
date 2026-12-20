package main

import (
	"testing"
	"time"
)

func TestPostBonus(t *testing.T) {
	r := Run{ID: "a", CourseKey: "streets:runner"}
	for i, want := range []int64{2, 3, 4, 4, 4} {
		km := int64(i)
		r.MM = km * kilometreMM
		a := r.shareOffer(km)
		if a == nil || a.Multiplier != want || r.shareOffer(km+1) != nil {
			t.Fatal(km)
		}
		r.SharedKM = km + 1
		r.ShareUntilMM = r.MM + kilometreMM
		if r.shareOffer(km) != nil {
			t.Fatal("duplicate")
		}
		d := drop{At: r.ShareUntilMM}
		r.Combo = 0
		if !r.award(&d, time.Now()) || d.Points != 10*want {
			t.Fatal(d)
		}
		d.At++
		if !r.award(&d, time.Now()) || d.Points != 10 {
			t.Fatal(d)
		}
	}
	r.DuelCode = "duel"
	r.MM += kilometreMM
	d := drop{At: r.MM}
	if r.shareOffer(r.MM/kilometreMM) != nil || !r.award(&d, time.Now()) || d.Points != 10 {
		t.Fatal("duel boost")
	}
}
