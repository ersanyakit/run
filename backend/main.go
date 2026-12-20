package main

import (
	"context"
	"log"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/static"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

type service struct {
	online                                            onlinePlayers
	db                                                *gorm.DB
	botToken, botName, appName, origin, webhookSecret string
	packets                                           bool
	presence                                          runPresence
}

func main() {
	dsn, token := os.Getenv("DATABASE_URL"), os.Getenv("TELEGRAM_BOT_TOKEN")
	origin, err := url.Parse(os.Getenv("PUBLIC_ORIGIN"))
	if err != nil || origin.Host == "" || (origin.Scheme != "https" && !(origin.Scheme == "http" && (origin.Hostname() == "localhost" || origin.Hostname() == "127.0.0.1"))) {
		log.Fatal("PUBLIC_ORIGIN must be an HTTPS origin or a loopback development origin")
	}
	if origin.Path != "" || origin.RawQuery != "" || origin.Fragment != "" || origin.User != nil || dsn == "" || token == "" {
		log.Fatal("Configure PUBLIC_ORIGIN, DATABASE_URL and TELEGRAM_BOT_TOKEN")
	}
	name, appName := os.Getenv("TELEGRAM_BOT_USERNAME"), os.Getenv("TELEGRAM_APP_SHORT_NAME")
	if !telegramName.MatchString(name) || (appName != "" && !telegramName.MatchString(appName)) {
		log.Fatal("Configure TELEGRAM_BOT_USERNAME and optionally TELEGRAM_APP_SHORT_NAME without @")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent), TranslateError: true})
	if err != nil {
		log.Fatal("PostgreSQL connection failed")
	}
	pool, err := db.DB()
	if err != nil {
		log.Fatal("PostgreSQL pool initialization failed")
	}
	defer pool.Close()
	pool.SetMaxOpenConns(16)
	pool.SetMaxIdleConns(8)
	pool.SetConnMaxLifetime(time.Hour)
	if err := db.AutoMigrate(&SharedCard{}, &Player{}, &Session{}, &Holding{}, &Duel{}, &Run{}, &RunDrop{}, &Packet{}, &PacketClaim{}, &WelcomeGrant{}, &ReferralGrant{}); err != nil {
		log.Fatalf("PostgreSQL migration failed: %v", err)
	}
	if err := welcome(db, 0); err != nil {
		log.Fatal("Welcome inventory migration failed")
	}
	if err := backfillReferrals(db); err != nil {
		log.Fatal("Referral rewards migration failed")
	}
	s := &service{db: db, botToken: token, botName: name, appName: appName, webhookSecret: os.Getenv("TELEGRAM_WEBHOOK_SECRET"), origin: origin.String(), packets: os.Getenv("FEATURE_PEPPER_PACKETS") != "false"}
	app := fiber.New(fiber.Config{BodyLimit: 24 * 1024, ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second})
	s.routes(app)
	if dir := os.Getenv("STATIC_DIR"); dir != "" {
		entry := func(c fiber.Ctx) error {
			c.Set("Cache-Control", "no-store")
			return c.SendFile(filepath.Join(dir, "index.html"))
		}
		app.Get("/", entry)
		app.Get("/index.html", entry)
		app.Use(static.New(dir))
	}
	addr := os.Getenv("LISTEN_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	go s.maintenance(ctx)
	go func() {
		<-ctx.Done()
		shutdown, stop := context.WithTimeout(context.Background(), 5*time.Second)
		defer stop()
		_ = app.ShutdownWithContext(shutdown)
	}()
	log.Printf("ChiliRun listening on %s", strings.TrimSpace(addr))
	if err := app.Listen(addr); err != nil {
		log.Fatal(err)
	}
}
