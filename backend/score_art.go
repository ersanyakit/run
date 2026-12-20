package main

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"image/png"
	"math"
	"sync"

	imagedraw "golang.org/x/image/draw"
	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gobolditalic"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
	"golang.org/x/image/vector"
	"golang.org/x/image/webp"
)

var scoreFont, scoreFontError = opentype.Parse(gobolditalic.TTF)

func scoreInk(hex int) *image.Uniform {
	return image.NewUniform(color.RGBA{uint8(hex >> 16), uint8(hex >> 8), uint8(hex), 255})
}

//go:embed cardart/jungle-trail.jpg cardart/dinosaur.jpg cardart/runners/*.webp
var jungleArt embed.FS

// Read-only bases are shared. Cards with the same signed URL stay identical.
func loadArt(name string) func() (image.Image, error) {
	return sync.OnceValues(func() (image.Image, error) {
		data, err := jungleArt.ReadFile("cardart/" + name + ".jpg")
		if err != nil {
			return nil, err
		}
		return jpeg.Decode(bytes.NewReader(data))
	})
}

var coverArt = loadArt("dinosaur")
var trailArt = loadArt("jungle-trail")

var cardRunnerNames = map[string]string{
	"sumo": "Ersan", "sheikh": "Baran", "athlete": "Pele", "bald": "Alex",
	"mei": "Siyi", "blonde": "Stan", "noor": "Pakize", "mali": "Beboshi Nakamato", "max": "Max",
}

func cardStyle(c scoreCard) [32]byte {
	return sha256.Sum256([]byte("ChiliRun art/" + c.Referral + "/" + c.Mode))
}

func drawCardRunner(im *image.RGBA, character string, endY int) error {
	data, err := jungleArt.ReadFile("cardart/runners/" + character + ".webp")
	if err != nil {
		return err
	}
	runner, err := webp.Decode(bytes.NewReader(data))
	if err != nil {
		return err
	}
	const centerX, height = 826, 410
	width := runner.Bounds().Dx() * height / runner.Bounds().Dy()
	// Feathered contact shadow anchors the running pose to the trail.
	shadow := image.NewRGBA(image.Rect(0, 0, width+40, 38))
	for y := 0; y < shadow.Bounds().Dy(); y++ {
		for x := 0; x < shadow.Bounds().Dx(); x++ {
			dx := 2*float64(x)/float64(shadow.Bounds().Dx()) - 1
			dy := 2*float64(y)/float64(shadow.Bounds().Dy()) - 1
			alpha := max(0, 1-dx*dx-dy*dy)
			shadow.SetRGBA(x, y, color.RGBA{A: uint8(116 * alpha * alpha)})
		}
	}
	draw.Draw(im, shadow.Bounds().Add(image.Pt(centerX-width/2-20, endY-17)), shadow, image.Point{}, draw.Over)
	rect := image.Rect(centerX-width/2, endY-height, centerX-width/2+width, endY)
	imagedraw.CatmullRom.Scale(im, rect, runner, runner.Bounds(), draw.Over, nil)
	return nil
}

// A symmetrical tropical rosette. Each pair of leaves gets its own angle,
// length and fill, all derived from the public referral without printing it.
func drawCrest(im *image.RGBA, seed [32]byte, accent, highlight int) {
	const size = 90
	const center = 45
	rect := image.Rect(375, 33, 375+size, 33+size)
	r := vector.NewRasterizer(size, size)
	for row := 0; row < 2; row++ {
		for i := 0; i < 6; i++ {
			b := seed[4+row*6+i]
			angle := (float64(i)+.5)*math.Pi/6 + (float64(b%13)-6)*.014
			radius := float64(33 + int(b>>4)*2/3 - row*14)
			ink := accent
			if b&1 == 1 {
				ink = highlight
			}
			for _, side := range []float64{-1, 1} {
				coord := func(x, y float64) (float32, float32) {
					return float32(center + side*(math.Sin(angle)*x+math.Cos(angle)*y)), float32(center + math.Cos(angle)*x - math.Sin(angle)*y)
				}
				r.Reset(size, size)
				r.MoveTo(coord(radius*.28, 0))
				x, y := coord(radius*.64, radius*.24)
				u, v := coord(radius, 0)
				r.QuadTo(x, y, u, v)
				x, y = coord(radius*.71, -radius*.15)
				u, v = coord(radius*.28, 0)
				r.QuadTo(x, y, u, v)
				r.ClosePath()
				r.Draw(im, rect, scoreInk(ink), image.Point{})
			}
		}
	}
}

var gameCover = sync.OnceValues(func() ([]byte, error) {
	return drawScoreCard(scoreCard{Mode: "cover"})
})

// The same 1200 x 630 artwork backs the social preview and the downloadable PNG.
func drawScoreCard(c scoreCard) ([]byte, error) {
	return encodeCard(c, false)
}

func encodeCard(c scoreCard, compact bool) ([]byte, error) {
	if scoreFontError != nil {
		return nil, scoreFontError
	}
	seed := cardStyle(c)
	load := trailArt
	if c.Mode == "cover" {
		load = coverArt
	}
	background, err := load()
	if err != nil {
		return nil, err
	}
	im := image.NewRGBA(background.Bounds())
	draw.Draw(im, im.Bounds(), background, image.Point{}, draw.Src)
	const cream = 0xfff9de
	lime, mint := 0xe0ff4a, 0x82f6ce
	if c.Mode != "cover" {
		accents := [...]int{0xe0ff4a, 0xffce55, 0xff957b, 0x77f6ff, 0xffb3da, 0x9bff8d, 0xffe498, 0xd0baff}
		lime = accents[int(seed[1])%len(accents)]
		mint = 0x80e7c0 + int(seed[2]%64)<<16 + int(seed[3]%24)<<8 + int(seed[4]%63)
		drawCrest(im, seed, lime, mint)
		if cardRunnerNames[c.Character] != "" {
			if err := drawCardRunner(im, c.Character, 536); err != nil {
				return nil, err
			}
		}
	}
	rule := func(y int) {
		draw.Draw(im, image.Rect(58, y, 493, y+2), image.NewUniform(color.NRGBA{R: 134, G: 246, B: 211, A: 90}), image.Point{}, draw.Over)
	}
	// Reproduce the game's own chili mark with scalable curves.
	logo := func(x, y, size int, pepper, stem int) {
		r := vector.NewRasterizer(size, size)
		f := func(n int) float32 { return float32(n*size) / 512 }
		point := func(a, b int) { r.MoveTo(f(a), f(b)) }
		line := func(a, b int) { r.LineTo(f(a), f(b)) }
		curve := func(a, b, c, d int) { r.QuadTo(f(a), f(b), f(c), f(d)) }
		paint := func(ink int) {
			r.ClosePath()
			r.Draw(im, image.Rect(x, y, x+size, y+size), scoreInk(ink), image.Point{})
		}
		point(356, 120)
		curve(366, 70, 425, 42)
		curve(452, 36, 459, 61)
		curve(461, 78, 441, 85)
		curve(403, 98, 390, 131)
		curve(411, 141, 425, 164)
		curve(398, 156, 373, 171)
		curve(348, 146, 316, 147)
		curve(333, 128, 356, 120)
		paint(stem)
		r.Reset(size, size)
		point(274, 188)
		curve(310, 146, 369, 193)
		curve(433, 162, 455, 217)
		r.CubeTo(f(486), f(340), f(282), f(484), f(54), f(426))
		curve(32, 415, 56, 406)
		r.CubeTo(f(203), f(375), f(212), f(270), f(274), f(188))
		r.ClosePath()
		point(99, 196)
		line(228, 196)
		line(207, 228)
		line(77, 228)
		r.ClosePath()
		point(63, 263)
		line(181, 263)
		line(158, 295)
		line(41, 295)
		r.ClosePath()
		point(94, 330)
		line(129, 330)
		line(97, 362)
		line(72, 362)
		paint(pepper)
	}
	write := func(x, y, size, width, ink int, txt string) {
		for {
			face, err := opentype.NewFace(scoreFont, &opentype.FaceOptions{Size: float64(size), DPI: 72})
			if err != nil {
				return
			}
			d := font.Drawer{Dst: im, Src: scoreInk(ink), Face: face, Dot: fixed.P(x, y)}
			if d.MeasureString(txt).Ceil() <= width || size <= 16 {
				d.DrawString(txt)
				face.Close()
				return
			}
			face.Close()
			size = size * 9 / 10
		}
	}
	logo(46, 34, 84, 0xff483b, lime)
	write(132, 96, 56, 350, cream, "ChiliRun")
	if c.Mode == "cover" {
		write(52, 254, 105, 475, cream, "RUN THE")
		write(48, 361, 108, 499, lime, "JUNGLE")
		write(59, 437, 32, 470, mint, "Collect peppers. Escape the chase.")
		rule(490)
		write(57, 563, 36, 450, cream, "Play on Telegram")
	} else {
		label, value, second, other := "RUN SCORE", cardNumber(c.Score), "DISTANCE", cardDistance(c.MM)
		if c.Mode == "total" {
			label, value, second, other = "TOTAL DISTANCE", cardDistance(c.MM), "BEST SCORE", cardNumber(c.Score)
		}
		if c.Mode == "score" {
			label = "BEST SCORE"
			second = "TOTAL DISTANCE"
		}
		if c.Rank > 0 {
			label += fmt.Sprintf("    /    #%d", c.Rank)
		}
		write(60, 177, 30, 464, mint, label)
		write(47, 311, 152, 416, lime, value)
		rule(347)
		write(59, 392, 23, 218, mint, second)
		write(55, 449, 49, 221, cream, other)
		write(309, 392, 23, 180, mint, "PEPPERS")
		write(306, 449, 49, 131, cream, cardNumber(c.Peppers))
		rule(482)
		if len(c.Top) == 0 {
			write(55, 545, 43, 423, cream, "Beat my run")
			write(58, 583, 23, 423, mint, "PLAY ON TELEGRAM")
		} else {
			for i, v := range c.Top {
				x := 57 + 130*i
				txt := cardDistance(v)
				if c.Mode == "score" {
					txt = cardNumber(v) + " pts"
				}
				ink := cream
				if c.Rank == i+1 {
					ink = lime
				}
				write(x, 526, 23, 130, mint, fmt.Sprintf("#%d", i+1))
				write(x, 566, 29, 121, ink, txt)
			}
		}
	}
	if name := cardRunnerNames[c.Character]; name != "" {
		draw.Draw(im, image.Rect(712, 553, 940, 606), image.NewUniform(color.NRGBA{R: 4, G: 22, B: 21, A: 220}), image.Point{}, draw.Over)
		draw.Draw(im, image.Rect(712, 553, 940, 555), scoreInk(lime), image.Point{}, draw.Over)
		write(729, 591, 28, 192, cream, name)
	}
	var buf bytes.Buffer
	if compact {
		err = jpeg.Encode(&buf, im, &jpeg.Options{Quality: 88})
		return buf.Bytes(), err
	}
	encoder := png.Encoder{CompressionLevel: png.BestSpeed}
	err = encoder.Encode(&buf, im)
	return buf.Bytes(), err
}
