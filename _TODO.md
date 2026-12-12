# Planet Bomb — to do

## Edge cases (checked 2026-12-12, lunch; the scripts in `_To delete/edge.js`, `edge2.js`)

Checked, fine:
- **Watch, a bot followed into a pipe**: through 8 warps the camera stayed on it (0.0° off), no error.
- **Spawns**: never on a wall (lake, pillar, crate) nor a pipe: 15 games, every size, 3 seeds.
- **A new game during the planet's end**: no error, nothing left over.
- **A pushed bomb sliding into a pipe**: through it, out of its way out.
- **Every size, the whole end**: no error; 60 fps playing; Huge 54 fps as it blows off.
- **🪜 ending up on a crate** (by the rules: up on a crate, a walker steps on to the crates beside or down): never stuck.
- **Online, playing through pipes** (a room of its own, 2 warps by clicks): no put back, no drop, no error.
- **🛡️ ending inside a blast**: gone at once if the flame is still there (the rule as it is).

Fixed (v0.1.345):
- **A click's way over a hole**: it walked into a cell blown off; now never over one.
- **Bots and holes**: cells blowing within a second are danger to them (their mean life in the end, Medium: 14 → 21 s).
- **Mid-warp, its way out blown off**: it died coming up; now up out of the pipe left nearest it.

Open, to decide:
- **2+ gone the same frame** (the same cell blown, or the last two in one blast): no "Draw"; playing: "Boom: you
  are out"; watching: "Nobody wins". A "Draw" banner?
- **The keys walk into a hole** (death): wanted, or a hole as a wall to the keys too?
- **Online, a pipe taken just as its twin blows**: the page ahead of the room may pick another way out (a put
  back); not tested.

## Later

- **Real shadows**: today no light casts one (the sky's `HemisphereLight` never does; the `DirectionalLight` hangs on
  the camera's shoulder, so its shadows would fall behind things, turning with the view; the fuse's `PointLight` none);
  the only shadows are dark discs under walkers, bombs, items and pipes (`shadow()`). Real ones: a true light from `SUN`
  casting them (`renderer.shadowMap`, the columns, crates and walkers casting and receiving), long toward dusk. About
  10 lines, with a cost in drawing and tuning: one shadow map over the whole planet.
