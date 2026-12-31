# 67 Jaungada ballīte

A game show for 4–8 players: four qualification games (Pointless, Minēšanas spēle, Saranžē!, Noslēpumainā bilde) and the final, Pārliecības spēle. All screens and questions are in Latvian.

Three kinds of screen:

| Screen | Device | Address |
|---|---|---|
| TV | The computer, shown to everyone | `http://localhost:4173/` |
| Host | Your phone, with a PIN | `http://<computer IP>:4173/#/host` |
| Player | Each player's phone | `http://<computer IP>:4173/#/play` |

## Running a game night

Needs Node.js 22.18 or newer.

```powershell
npm.cmd install
npm.cmd start        # type-checks, builds and starts the server
```

1. The terminal prints the addresses, the host PIN and a QR code. Scan it with **your** phone to open the host panel. Do this before the terminal is visible on the TV.
2. On the computer open `http://localhost:4173/`, move it to the TV, and click it (or press F) for fullscreen and sound.
3. Add the players on your phone.
4. Players join the same Wi-Fi, scan the QR code on the TV and pick their name.
5. Press **Sākt šovu**.

If Windows Firewall asks, allow Node.js on private networks. `npm.cmd run serve` restarts without rebuilding. Use `$env:PORT=5000` for another port.

The show runs on the computer; in the default local mode no internet is needed during the game. Keep the computer and your phone from sleeping.

## Running a practice game

```powershell
npm.cmd run start:practice
```

Open the TV at `http://localhost:4174/` and the host panel at `http://localhost:4174/#/host`. For phones on the same Wi-Fi, use the QR code or addresses printed by the server, just like in the full game.

The practice pack has one question per game, including the final, using unused selections P1, M3, S7, B2 and F3. The final question allows a wager of up to the full balance. Practice saves and imports go in `data-practice/`, separate from the live game's `data/`. Run `npm.cmd start` for the live game.

The practice picture is bundled locally: [Rubik's cube](https://commons.wikimedia.org/wiki/File:Rubik%27s_cube.svg) by Booyabazooka, licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The game shows cropped versions during play.

## Players on other networks

```powershell
npm.cmd run start:online    # or: npm.cmd run serve -- --online
```

This opens a free [Cloudflare quick tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) (no account). The terminal and the TV then show a public `https://….trycloudflare.com` address that works over mobile data; the TV screen itself stays on `localhost`. The first run downloads Cloudflare's `cloudflared` into `tools/` and checks its hash.

- The address changes on every start, so phones scan again after a restart and pick their name again.
- The computer needs a stable internet connection, and Cloudflare gives no uptime guarantee. If it fails, restart with `npm.cmd start` and use local Wi-Fi.
- Anyone who has the address can open the player page, so only share it with your guests. Stop the server after the party.

A hotspot also works for local mode, but the Windows mobile hotspot usually accepts only 8 devices (check the count in its settings), one short for 8 players plus your phone. A Wi-Fi router is the better local option.

## Hosting

The large button at the bottom of your phone always does the next step:

*intro → start timer → close answers → reveal answer → results and points → next question*

- **Spēle** tab: the question, the answer (only for you) and everyone's answers. Tap ✎ to type or correct an answer. For Saranžē!, type five item letters in order, for example `CABDE`.
- **Punkti** tab: standings, manual corrections and undo.
- **Jautājumi** tab: every question with its answer, accepted alternatives, source, the full Top 100 lists and all picture stages.
- **Iestatījumi** tab: sound, timers, game order, players, restart or skip a game, question packs.

**⏹ Beigt** at the top of the panel stops the show at any point: the TV returns to the lobby, the players stay and all points are cleared.

Spelling variants, missing diacritics and listed aliases are accepted automatically. Near misses and ambiguous names appear as suggestions for you to confirm, and you can override any judgement. A locked answer can be changed only after **Atbloķēt**.

The host panel also works in a browser on the computer (`/#/host`, no PIN) with keyboard shortcuts: Space next step, P pause, +/− time, L leaderboard, U undo, R restart question, S skip, M mute.

Progress, the PIN and phone sign-ins are saved in `data/`. After a restart everything continues where it was. Delete `data/` while the server is stopped to start completely fresh.

## Playing from the website

The game is also published with GitHub Pages at <https://ultrapuika.github.io/games/>, with nothing to install.

1. Open the address on the computer connected to the TV and click it for fullscreen and sound. This tab runs the game, so keep it open.
2. Press **🔑 Vadītāja saite** and scan the QR code with **your** phone before your guests see the screen. Close it if it has not closed by itself.
3. Add the players on your phone.
4. Players scan the QR code on the TV (`…/#/play?room=…`) and pick their name.

Phones talk to the TV tab through a free public MQTT relay ([HiveMQ](https://www.hivemq.com/), with [EMQX](https://www.emqx.com/) as a slower fallback), so players can be on any network, including mobile data; every device needs internet. Messages are encrypted between each phone and the TV. The relays offer no uptime guarantee; keep the local server (above) as the fallback. The game is saved in that browser's storage.

The website publishes the question pack with all answers, so this suits friends who will not go looking. `npm.cmd run build:pages` builds it into `dist-pages/`, `npm.cmd run preview:pages` serves it, and every push to `main` deploys it.

## Scoring

| Game | Points |
|---|---|
| Pointless (12) | The answer's place in the Top 100; outside it, 0 |
| Minēšanas spēle (12) | 100 within ±0.2% of the answer, one point less for each further 0.2%, 0 beyond 20% off. Year questions (unit `gads`): exact is 100, about 4 points less per year, 0 beyond 25 years. No question needs calculating. "mljrd." questions also accept the full number |
| Saranžē! (12) | Seven items, rank the top five: 20 for an exact place, 10 for one place off |
| Noslēpumainā bilde (12) | One guess per player at each of the five stages; the first right one scores 100, 80, 60, 40 or 20. Only you move to the next stage or close the question |
| Pārliecības spēle (20) | Misconception questions. Optional secret bet; the limit rises from 20% of the balance to 100% on the last question (20, 20, 25, 25, 30, 30, 35, 40, 40, 45, 50, 50, 55, 60, 65, 70, 75, 80, 90, 100%). With 1–4 points a player may still bet 1 |

The qualification maximum is therefore 1200 per game, 4800 in total.

Default timers are 60 seconds, 90 for Saranžē!; change them in the Iestatījumi tab. A question closes early once everyone has answered (except pictures). When time runs out, a phone sends whatever was typed (not for pictures, whose timer closes nothing). A bet that never reached the server is not counted.

With this many questions the evening takes longer than an hour: plan about 12–14 minutes per qualification game and about 25 for the final. Use **skip** in the Iestatījumi tab if time runs short. Pointless turn mode is much slower; keep everyone answering at once.

## Question packs

The included pack is [content/pack.json](content/pack.json), with pictures in [content/media](content/media). Before the show starts you can export it, import another, or restore the included one. Imports are validated.

A live pack needs exactly 12 Pointless (100 entries each), 12 estimation (each with a `tolerance`: the error that still earns 100), 12 ranking (7 items), 12 picture (5 crops each) and 20 final questions (difficulty 1 ×6, 2 ×8, 3 ×6, in that order). A practice pack needs one question of each type, with a difficulty-1 final question. A picture `image` may be a `/media/…` file, an `http(s)` URL or a `data:image/…` URL. Each crop is `{x, y, zoom}`: the centre (0–1) and magnification.

`npm.cmd run content` rebuilds the pack from the published sources (needs internet; takes several minutes, much longer the first time because of IMDb's large files). Rankings are parsed from the source data; hand-written facts live in [scripts/questions.ts](scripts/questions.ts) and are checked against their source pages. Downloads are cached in `scripts/.cache`; delete it to fetch current data, which may change rankings and values. Existing pictures are not downloaded again; delete a file in `content/media` if you change which photo it uses.

Data: PMLP (data.gov.lv), the Central Statistical Bureau (data.stat.gov.lv), World Bank, IMDb datasets (personal, non-commercial use), Forbes, Semrush, FIFA, The Numbers, CompaniesMarketCap, Box Office Mojo, *Take-Two*, American Kennel Club, skoda.lv, Wikipedia, Wikidata and AnAge. The website ranking includes a few adult sites, as published. Photo authors and licences are stored with each picture and shown at the reveal.

## Code layout

| Folder | Contents |
|---|---|
| `src/domain` | Pure rules: scoring, matching, show state machine, history, pack validation |
| `src/game` | The show around those rules: views, sign-ins and requests |
| `src/shared` | `protocol.ts` (what each screen receives) and `publicState.ts`, the only path from private to public data |
| `src/host`, `src/tv`, `src/player` | The three screens |
| `server` | Serves `src/game` on your computer and saves it to disk |
| `src/web` | The website version: the TV tab runs `src/game` and phones connect to it |

The TV and players receive only what `publicState.ts` copies field by field. Picture questions send only the current crop. Host requests need the PIN (five wrong tries lock that device for a minute). Tunnel traffic arrives on a separate loopback port that is never trusted as this PC, and internet PIN guesses are also capped in total. Local mode is plain HTTP on your Wi-Fi, so use a network you trust.

## Tests

```powershell
npm.cmd test
```

They cover each scoring formula, wager limits, locking, undo and re-scoring, turn and reveal flow, leak checks on TV and phone data, PIN and player sign-in, crop-only picture access, restart recovery, and validation of the included pack.
