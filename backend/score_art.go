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
	"strconv"
	"sync"

	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/gobolditalic"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
	"golang.org/x/image/vector"
)

var scoreFont, scoreFontError = opentype.Parse(gobolditalic.TTF)

func scoreInk(hex int) *image.Uniform {
	return image.NewUniform(color.RGBA{uint8(hex >> 16), uint8(hex >> 8), uint8(hex), 255})
}

//go:embed cardart/*.jpg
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

var backgrounds = [...]func() (image.Image, error){
	loadArt("dinosaur"), loadArt("wolf"), loadArt("bear"), loadArt("lion"),
}

func cardStyle(c scoreCard) ([32]byte, int) {
	// A stable personal crest, with a different scene for each score category.
	seed := sha256.Sum256([]byte("ChiliRun art/" + c.Referral))
	offset := 0
	switch c.Mode {
	case "cover":
		return seed, 0
	case "total":
		offset = 1
	case "score":
		offset = 2
	}
	return seed, (int(seed[0]) + offset) % len(backgrounds)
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
	seed, scene := cardStyle(c)
	background, err := backgrounds[scene]()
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
		label, value, second, other := "RUN SCORE", fmt.Sprint(c.Score), "DISTANCE", cardDistance(c.MM)
		if c.Mode == "total" {
			label, value, second, other = "TOTAL DISTANCE", cardDistance(c.MM), "BEST SCORE", fmt.Sprint(c.Score)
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
		write(306, 449, 49, 131, cream, strconv.FormatInt(c.Peppers, 10))
		rule(482)
		if len(c.Top) == 0 {
			write(55, 556, 46, 392, cream, "Can you beat me?")
		} else {
			for i, v := range c.Top {
				x := 57 + 130*i
				txt := cardDistance(v)
				if c.Mode == "score" {
					txt = fmt.Sprintf("%d pts", v)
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
	var buf bytes.Buffer
	if compact {
		err = jpeg.Encode(&buf, im, &jpeg.Options{Quality: 88})
		return buf.Bytes(), err
	}
	encoder := png.Encoder{CompressionLevel: png.BestSpeed}
	err = encoder.Encode(&buf, im)
	return buf.Bytes(), err
}
