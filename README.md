# HABAFARM RUN

Telegram Mini App for a runner set on real-world streets. Players can collect in-game peppers, compare their cumulative distance and share pepper packets.

## Play locally without Telegram

Install project dependencies with `yarn install`. With Go and the PostgreSQL tools `initdb` and `pg_ctl` on your path, run `yarn local` from the repository root. Open [Ada](http://127.0.0.1:3001/?player=1) or [Bora](http://127.0.0.1:3001/?player=2). Choose **Duel a friend**, select a bridge and prize, then **Create room**. In this mode **Invite on Telegram** opens the other account in a new browser window. Click **Join duel** and keep both windows visible. Ctrl+C stops the preview.

This command runs Vite and the real Go server on loopback with an isolated PostgreSQL cluster in `/tmp/codex/chilirun-local`. The preview signs two test identities with a random local key. It uses no production tokens or data. The test accounts last until the temporary cluster is removed.

## Local development with Telegram

1. Create a PostgreSQL database and copy the settings from [backend/.env.example](backend/.env.example) into the backend process environment. Configure a bot token and username.
2. From `backend`, run `go run .`. The Go service listens on `127.0.0.1:8080` by default and applies its schema with GORM.
3. From the project root, run `yarn install` and `yarn dev`. Vite proxies `/api` and `/socket.io`. Set `PUBLIC_ORIGIN` to the exact frontend origin.
4. To test a real Telegram session, open the Mini App through the bot on its configured HTTPS domain.

## Production

Build the web client with `yarn build`. Build the server from `backend` with `go build -o chilirun .`. Set `STATIC_DIR` to the web build directory and use a reverse proxy with HTTPS and WebSocket upgrades. Keep bot tokens and database credentials in the server environment. Do not add them to Git.

Set the bot webhook to `/telegram/webhook` using the configured `TELEGRAM_WEBHOOK_SECRET`. The bot’s private `/start` reply opens the Mini App with an inline button. An optional `TELEGRAM_APP_SHORT_NAME` switches invitations to direct Mini App links after the app is configured in BotFather.

## Movement tuning

Both the client and Go server read [motion.json](backend/motion.json) at build time. A lane change takes about 155 ms. Jump and slide last 720 and 660 ms, respectively. The final 120 ms of recovery accepts the next action. A hurdle has 100 ms of late jump tolerance across network updates. The map projection follows the avatar without changing street geometry. Rebuild both processes after timing changes.

## Game rules

- The player profile saves the selected runner and the last solo road position and heading. Continue run resumes an unfinished run without adding offline distance. The online count includes unique authenticated accounts with a connected game socket. Tap the count to see the live list of names and profile photos.
- A private duel takes two runners along the same 400 m bridge course. The two Bosphorus cards face opposite directions. Match a ground pepper’s lane or jump for a high pepper to gain speed. A three-second countdown begins after both maps are ready. Duels leave solo coordinates intact.
- The host chooses a prize of 1,000 to 5,000 peppers in steps of 1,000. The server draws one variety, excluding the host’s previous room variety. The first runner to complete 400 m receives the prize. There is no entry fee or prize for an abandoned race.
- XP equals peppers collected during runs plus 10 per complete day since the first verified ChiliRun login. Telegram does not provide the original account creation date in Mini App user data.

- On Start run, the app asks for an approximate starting location and creates a route along mapped roads there. If location is unavailable, the player can start in Kadıköy. Once the route loads, the avatar runs in-game and the app stops requesting device location.
- The server verifies Telegram login and drives in-game distance and speed over Fiber Socket.IO. Each collected pepper increases running speed up to the speed cap. New peppers appear along the chosen street, including after a U-turn. Peppers in the current or adjacent lane fly to the runner. A jump or an eight-second magnet reaches every lane. If map tiles fail, a perspective track keeps the same gameplay running. A connection to the game server is still required.
- On solo streets, a wolf, bear, lion, dinosaur or grim reaper follows the runner through the tropical forest. The first collision brings it closer for 100 metres. A second collision within that distance triggers a brief catch and stronger slowdown, then the run continues. Resuming keeps the same animal. Bridge duels keep their original rules.
- Score one point per metre, 30 for clearing a barrier, and 10 per ordinary pepper. Bonus, rare and golden peppers give 25, 50 and 100 points. A jump adds 20 for high peppers. Every five consecutive pickups raises the multiplier for the next pickup, up to 5×. A 2× pepper doubles pickup points for eight seconds. A miss or collision breaks the streak. Collisions slow the runner for 1.1 seconds.
- Daily goals reset at midnight UTC. Collect 30 peppers for 250 points and run 1 km for 500 points. Rankings sort by lifetime distance across solo runs and duels, or by best score. The home screen keeps the single-run distance record.
- Tap a street or point the joystick toward an exit. A short flick queues a turn for 3.2 seconds. Hold for successive turns. Green chevrons along the road edge show the selected route. Tap the center to jump. Pull down on the joystick to turn back in solo mode or slide in a duel. Swipe up to jump, down to slide and sideways to steer. Tilt controls also steer. On a keyboard use A/D to steer, W/Space to jump, S to slide and U to turn back. Nearby players appear on the map during runs. Pepper balances are maintained per variety. Every account receives 10 of each pepper once.
- Share on X opens a preview during a run, after a duel or from Rankings. The server signs a snapshot of the stats and the player's referral code. The public card page links to the bot and exposes a 1200 × 630 PNG. A stable personal crest and palette distinguish players. Four jungle scenes rotate by player and card category. Each draft includes @kewlswap and three randomly selected community accounts. Rankings cards show up to three anonymous results. The X draft contains the link. Share image attaches the PNG on supported phones. Save PNG also works for manual uploads.
- A Pepper Invite sends one pepper chosen from the sender’s collection. The first eligible recipient can claim it. Packages expire after 24 hours and unused peppers return to the sender. The first verified registration through a referral credits the inviter 100 randomly selected peppers. The invite screen lists referred players.
- The default build enables the Telegram runner. `VITE_ENABLE_LEGACY_FARM=true` selects the legacy farm build and its wallet and construction screens. Pepper invitations can be disabled with `FEATURE_PEPPER_PACKETS=false` on the backend and `VITE_ENABLE_PEPPER_INVITES=false` for the frontend.

Launch media and the English social draft are in [docs/launch](docs/launch).

Production app: [run.kewlswap.com](https://run.kewlswap.com)
