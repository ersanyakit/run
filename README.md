# HABAFARM RUN

Telegram Mini App for a three-lane pepper runner. Players can collect in-game peppers, compare their longest run and share pepper packets.

## Local development

1. Create a PostgreSQL database and copy the settings from [backend/.env.example](backend/.env.example) into the backend process environment. Configure a bot token and username.
2. From `backend`, run `go run .`. The Go service listens on `127.0.0.1:8080` by default and applies its schema with GORM.
3. From the project root, run `yarn install` and `yarn dev`. Vite proxies `/api` and `/socket.io`. Set `PUBLIC_ORIGIN` to the exact frontend origin.
4. To test a real Telegram session, open the Mini App through the bot on its configured HTTPS domain.

## Production

Build the web client with `yarn build`. Build the server from `backend` with `go build -o chilirun .`. Set `STATIC_DIR` to the web build directory and use a reverse proxy with HTTPS and WebSocket upgrades. Keep bot tokens and database credentials in the server environment. Do not add them to Git.

Set the bot webhook to `/telegram/webhook` using the configured `TELEGRAM_WEBHOOK_SECRET`. The bot’s private `/start` reply opens the Mini App with an inline button. An optional `TELEGRAM_APP_SHORT_NAME` switches invitations to direct Mini App links after the app is configured in BotFather.

## Game rules

- The server verifies signed Telegram login data and issues a session. The frontend sends lane changes and pickup claims through Fiber Socket.IO. Server time drives progress, and server-issued peppers can be counted only once per run. This verifies in-game actions against server state. It does not measure physical running.
- The leaderboard ranks each player by their longest run. Pepper balances are maintained per variety.
- A Biber Daveti reserves 1 to 20 peppers from the sender. Each recipient can claim one pepper from the package. Packages expire after 24 hours and unused peppers return to the sender. Referrals apply to the first verified registration.
- The default build enables the Telegram runner. `VITE_ENABLE_LEGACY_FARM=true` selects the legacy farm build and its wallet and construction screens. Pepper invitations can be disabled with `FEATURE_PEPPER_PACKETS=false` on the backend and `VITE_ENABLE_PEPPER_INVITES=false` for the frontend.

Production app: [run.kewlswap.com](https://run.kewlswap.com)
