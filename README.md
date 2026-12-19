# HABAFARM RUN

Telegram Mini App for a real-world GPS pepper runner. Players can collect in-game peppers, compare their longest run and share pepper packets.

## Local development

1. Create a PostgreSQL database and copy the settings from [backend/.env.example](backend/.env.example) into the backend process environment. Configure a bot token and username.
2. From `backend`, run `go run .`. The Go service listens on `127.0.0.1:8080` by default and applies its schema with GORM.
3. From the project root, run `yarn install` and `yarn dev`. Vite proxies `/api` and `/socket.io`. Set `PUBLIC_ORIGIN` to the exact frontend origin.
4. To test a real Telegram session, open the Mini App through the bot on its configured HTTPS domain.

## Production

Build the web client with `yarn build`. Build the server from `backend` with `go build -o chilirun .`. Set `STATIC_DIR` to the web build directory and use a reverse proxy with HTTPS and WebSocket upgrades. Keep bot tokens and database credentials in the server environment. Do not add them to Git.

Set the bot webhook to `/telegram/webhook` using the configured `TELEGRAM_WEBHOOK_SECRET`. The bot’s private `/start` reply opens the Mini App with an inline button. An optional `TELEGRAM_APP_SHORT_NAME` switches invitations to direct Mini App links after the app is configured in BotFather.

## Game rules

- The server verifies signed Telegram login data and issues a session. The frontend sends lane changes and pickup claims through Fiber Socket.IO. The server checks recent, accurate GPS samples against mapped roads and rejects position jumps. Distance is awarded for accepted GPS movement. Lane controls affect the 3D character and pepper reach. GPS and sensor accuracy depend on the device. Server-issued peppers are retired after passage during that run.
- Start run opens an unranked map run immediately. GPS run records validated physical distance and credits the pepper bag. The leaderboard ranks each player by their longest GPS run. Pepper balances are maintained per variety. Every account receives 10 of each pepper once.
- A Pepper Invite sends one pepper chosen from the sender’s collection. The first eligible recipient can claim it. Packages expire after 24 hours and unused peppers return to the sender. The first verified registration through a referral credits the inviter 100 randomly selected peppers. The invite screen lists referred players.
- The default build enables the Telegram runner. `VITE_ENABLE_LEGACY_FARM=true` selects the legacy farm build and its wallet and construction screens. Pepper invitations can be disabled with `FEATURE_PEPPER_PACKETS=false` on the backend and `VITE_ENABLE_PEPPER_INVITES=false` for the frontend.

Launch media and the English social draft are in [docs/launch](docs/launch).

Production app: [run.kewlswap.com](https://run.kewlswap.com)
