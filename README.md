# HABAFARM RUN

Telegram Mini App for a runner set on real-world streets. Players can collect in-game peppers, compare their longest run and share pepper packets.

## Local development

1. Create a PostgreSQL database and copy the settings from [backend/.env.example](backend/.env.example) into the backend process environment. Configure a bot token and username.
2. From `backend`, run `go run .`. The Go service listens on `127.0.0.1:8080` by default and applies its schema with GORM.
3. From the project root, run `yarn install` and `yarn dev`. Vite proxies `/api` and `/socket.io`. Set `PUBLIC_ORIGIN` to the exact frontend origin.
4. To test a real Telegram session, open the Mini App through the bot on its configured HTTPS domain.

## Production

Build the web client with `yarn build`. Build the server from `backend` with `go build -o chilirun .`. Set `STATIC_DIR` to the web build directory and use a reverse proxy with HTTPS and WebSocket upgrades. Keep bot tokens and database credentials in the server environment. Do not add them to Git.

Set the bot webhook to `/telegram/webhook` using the configured `TELEGRAM_WEBHOOK_SECRET`. The bot’s private `/start` reply opens the Mini App with an inline button. An optional `TELEGRAM_APP_SHORT_NAME` switches invitations to direct Mini App links after the app is configured in BotFather.

## Game rules

- On Start run, the app asks for an approximate starting location and creates a route along mapped roads there. If location is unavailable, the player can start in Kadıköy. Once the route loads, the avatar runs in-game and the app stops requesting device location.
- The server verifies Telegram login and drives in-game distance and speed over Fiber Socket.IO. Each collected pepper increases running speed up to the speed cap. New peppers appear along the chosen street, including after a U-turn. Jumping attracts nearby peppers across all three lanes. Leaderboards count in-game distance.
- Tap a street or point the joystick toward an exit. A short flick queues a turn for 3.2 seconds. Hold for successive turns. Green chevrons along the road edge show the selected route. Pull it down to turn back, or tap the center to jump. Swipes, lane steering by phone tilt, and the A/D, W/Space, and S keys also work. Nearby players appear on the map during runs. Pepper balances are maintained per variety. Every account receives 10 of each pepper once.
- A Pepper Invite sends one pepper chosen from the sender’s collection. The first eligible recipient can claim it. Packages expire after 24 hours and unused peppers return to the sender. The first verified registration through a referral credits the inviter 100 randomly selected peppers. The invite screen lists referred players.
- The default build enables the Telegram runner. `VITE_ENABLE_LEGACY_FARM=true` selects the legacy farm build and its wallet and construction screens. Pepper invitations can be disabled with `FEATURE_PEPPER_PACKETS=false` on the backend and `VITE_ENABLE_PEPPER_INVITES=false` for the frontend.

Launch media and the English social draft are in [docs/launch](docs/launch).

Production app: [run.kewlswap.com](https://run.kewlswap.com)
