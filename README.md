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
- The Planet Bomb button (its version): the keys, the rules, the credits, the sound effects and the music on or off

## Game specs

### Rules

- **Steps**: a walker goes cell to cell, 0.2 s a step at speed 1 (🐇 +, 🐌 −); never onto a wall, a bomb or the lake.
  Up on a pipe or a crate, it steps on to the crates beside it as long as it stays up; 🪜 climbs them from the ground.
- **A click** on a cell in reach (chosen as the press is let go: a finger slid to a cell, then lifted) walks there by
  the shortest way, **through the pipes** when they make it shorter;
  a pipe clicked: walked into, you come out of its way out.
- **Following**: a name alive clicked in the list of players: the camera glides over to that walker (playing, watching
  or out); you play again (a key, a click, a bomb, a double click): back on you.
- **Bombs**: one at a time (💣 one more each), blowing 2.4 s after being dropped; the blast burns 0.4 s along the 6
  straight lines, 1 cell (🔥 one more each); a pillar stops a line before it, a crate, a bomb, the lake or a pipe on it.
  A bomb in a blast blows a moment later (a chain). 🥊: walking into a bomb pushes it, sliding till something stops it.
- **Crates**: on 60 % of the free cells, 30 % of them hiding an item; a crate blown burns, still a wall, till its blast
  is out, then leaves its item.
- **Pipes**: the 12 pentagons, in twins across the planet; a walker or a bomb on one goes through at once and comes out
  of its twin (neither moving nor burnt on the way); its twin blown off (before or on the way), out of the pipe left
  nearest to it; none left, no way through. The click's and the bots' ways know it: a step into a pipe leaves you out of its way out.
- **Death**: in a blast (🛡️: harmless for 12 s) or on a cell as it blows off; the last one standing wins; the last
  ones gone together: a draw. A cell blown off is a hole, a wall to every step (keys, click, bots) and to bombs sliding.
- **The planet's end**: its fuse burns 3 minutes; then the fuse's own cell blows off first, the others after it at
  times drawn at random, 0.1 s a cell on the whole (Tiny 16 s … Huge 256 s), from the fuse's pillar out: of the cells
  left, those of its nearest ring the likeliest, the next ring's less, the third's seldom (6, 3, 1). Each cell goes
  with a blast from the planet's core out, and the bombs on it.
- **Bots**: out of a blast's way first; then a bomb when it hits a crate or a foe and a way out stays; else toward an
  item, a crate or a foe; through the pipes as their ways go; a cell blowing off within a second is a danger to them.

### On screen

- **Danger**: the cells a bomb's blast will reach, their inner hexagons red, beating, faint when dropped, strong as it
  nears its end; a cell several bombs reach marked once, by the one reaching it first (the oldest); none while a bomb
  slides or goes through a pipe.
- **A touch screen** (an iPad): a see-through stick bottom left walks as the arrow keys (8 ways), a round 💣 button
  bottom right drops a bomb, a pinch zooms, a tap on a cell walks there.
- **The mouse**: a cell hovered, its rim white if you can walk there (the cursor a finger), red if not (a hand: a drag
  turns the planet); playing only.
- **The camera**: behind and above the walker followed, the north ahead at the start; a drag turns the planet (left
  as it is till a double click off it, a name, or you play again); the wheel or - = zoom (×0.3 to ×4).
- **A blast's fire**: from the bomb to the middle of each line's last cell, its sparks flying on to its edge; a
  line stopped at once by a pillar: none; a scorch left on its cells for 8 s.
- **Sounds**: a blast, a crate cracking, a bomb dropped or going through a pipe heard up to 14 steps from the walker
  followed, louder the nearer; a fuse's crackle up to 10; a death, an item picked up, your own warp always full.
- **The lake**: its water under the grass, ripples rolling over its facets along the north.
- **The planet's end**: each cell shot out into space, tumbling, faster and faster, with a blast under it from the
  core out; inside, the planet lit bright orange by its core, a lemon ball of hexagons, a lemon corona round it (full against
  it, fading out along an S, clear at 1.67 core radii); the pipes' tubes on down to it, meeting their twins'.

Run it locally: `python3 tools/serve.py` then http://localhost:8360. Built with [three.js](https://threejs.org/) (MIT);
the rooms run on Cloudflare Workers (`server/`); every model and sound is made by code.
