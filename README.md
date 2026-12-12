# Planet Bomb

A bomb game on a hex sphere: walk the planet's hex lanes, drop bombs, blow up the wooden crates and the other players;
the last one standing wins. Blasts run along the grid's straight lines; brick pillars stop them. Green pipes take you
to their twin, across the planet.

**Play:** https://vincentbounce.github.io/Planet-Bomb/

- Arrows, WASD or a click: walk · Space or a right click: bomb · Wheel or - =: zoom · a drag off the planet: turn, a
  double click off it: back · R: new game
- Items: 💣 one more bomb, 🔥 a longer blast, 🐇 faster, 🥊 push bombs, 🐌 slower; for 12 s: 🪜 climb crates,
  🛡️ blasts harmless
- The planet is a bomb too: its fuse burns down for 3 minutes, then its cells blow off into space, at random
  ring after ring from the fuse's pillar
- Sizes Tiny to Huge (4 to 16 players); the link (`?f=…&seed=…`) gives a board back
- Solo against bots, or Online: a room per link (`?room=…`), Watch or Play, its host setting the size and starting new
  games; Rooms lists the rooms with people in them
- The Planet Bomb button (its version): the keys, the rules, the credits, the music

Run it locally: `python3 tools/serve.py` then http://localhost:8360. Built with [three.js](https://threejs.org/) (MIT);
the rooms run on Cloudflare Workers (`server/`); every model and sound is made by code.
