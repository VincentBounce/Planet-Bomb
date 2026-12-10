# Planet Bomb

A bomb game on a hex sphere (three.js from its CDN, ES modules, no build): `index.html`, `src/main.js` (drawing, camera,
keys), `src/game.js` (the rules), `src/hexsphere.js` (the sphere, from Tiny Earth's Hex world), `src/sound.js` (sounds
made by code), `src/ui.js` (the components: tab group, button). Published on GitHub Pages at each push to main
(`.github/workflows/pages.yml`): https://vincentbounce.github.io/Planet-Bomb/

## Links
`?f=` the size (the icosahedron's faces cut into f × f, even: Tiny 4 … Huge 16, as many players; Large 12 by default), `?seed=` the
board (crates and items), `&items`: one of each item laid straight ahead of you, to look at them. A case shown to the
user comes with its link: http://localhost:8360/?f=8&seed=7

## Online
No link (no `?room`, `?seed` nor `?solo`): the busiest room watched (else `main`), solo when the server is out of
reach; `?solo`: solo. `?room=<name>` (`&watch`: watching; Watch | Play): a room's game, its host (its first page) setting
its size for the next round and starting new games; run by Cloudflare (`server/worker.js`, a Durable Object per room, the same `src/game.js`)
at https://planet-bomb.tessera-server.workers.dev (Tessera's account); the page (`src/online.js`) draws the others 60 ms
behind (states blended) and plays you ahead: each frame a numbered command (`game.js`'s `command`), walked at once,
walked again by the room in order, the page replaying over each state what the room has not walked yet (the pros' way:
no put back at 400 ms). A room per deployment (`room@deployment id`); a lobby (Durable Object) lists the rooms with
people (`GET /rooms`, the Rooms menu); a dropped page comes back by itself. `tools/ship.sh` deploys the server when
`server/`, `game.js` or `hexsphere.js` changed: reload the pages after.

## Debug
`src/debug.js`, never published (Pages and bundles leave it out): its frame right of the keys': Items (one of each,
and a dummy), Empty | Walls only | Walls + Pipes | Half crates (solo), You | AI (your seat played by the bots' mind;
`&autoplay`), and online the ping, put backs and drops, Copy. `&lag=200`: a far player's way, simulated. A far player
for real: `Planet Bomb resources/_AI player in Brave[↵ demo].command` (Brave through NordVPN).

## Local server
`tools/serve.py` on port 8360 (no cache: a reload gets every module as it is), run by the macOS agent
`~/Library/LaunchAgents/com.planetbomb.server-8360.plist` (up with the Mac, back by itself, in the menu bar's server
list); down: `launchctl kickstart -k gui/$(id -u)/com.planetbomb.server-8360`. The `.claude/launch.json` entry
`planet-bomb` only opens the browser pane on it. The pixel-art branch `v2-pixel` runs from its worktree
`.claude/worktrees/v2` on 8362.

## Versions
- `const VERSION = '0.1.N'` (src/main.js, its top) is the only source, shown at the page's bottom right; every commit's
  message ends with it, `(v0.1.N)`, and it is tagged `v0.1.N`.
- Every commit ships by `tools/ship.sh "subject" "body"` (its changes staged first, `git add`): it commits, rebases on
  origin/main, sets VERSION to main's + 1, pushes and tags. Never edit VERSION by hand. `STEP=1 tools/ship.sh …`: a step
  the user names (0.1 → 0.2).
- The line balance is written with the version it brings: « Solde v0.1.N : main.js 595 +3 » (`python3 tools/lines.py`).

## Bundles
Made by the user with two scripts in `Planet Bomb resources` beside the repo (double-click), each running
`tools/bundle.py` once: `_Make Planet Bomb HTML5 compressed.command` and `_Make Planet Bomb HTML5 plain💚git or
current[↵].command` (`--plain`; a number typed: that version's tag).
- `Planet Bomb v<version> compressed.html`: the modules in one (their imports between them gone, in the order they
  need each other), minified by esbuild, gzipped (base64), run from a Blob as the page opens; the page's comments gone,
  its style minified. three.js stays on its CDN (the import map).
- `Planet Bomb v<version> plain.html`: the same modules in one, as they are, comments and all.

Keep `tools/bundle.py` working for those scripts: its arguments, its output names and folder. After changing it: grep
the compressed file for `//`, `/*` and `<!--` (outside URLs and the base64), open both from the local server (a copy in
`_To delete`), no console error.

Never delete the bundles in `Planet Bomb resources`: the user keeps them to compare versions.
