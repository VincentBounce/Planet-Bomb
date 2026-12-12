# Planet Bomb — to do

## Edge cases (to check at the next break)

Asked:
- **Watch, a bot followed into a pipe**: the camera follows it through and takes it again as it comes out?
- **2+ walkers on the same cell as it blows off** (the same frame): a draw shown, or a winner picked?

Thought of:
- **The last two gone in the same blast** (or the same frame): a draw?
- **A walker or a bomb mid-warp when its way out blows off**: it lands on a cell gone (dead, the bomb gone), or is it
  sent on to the next pipe left? Today the exit is chosen as it goes in.
- **Online, a pipe taken just as its twin blows**: the page plays you ahead of the room (its time later): it may pick
  another way out than the room → a put back?
- **A click's goal blown off before you get there**: the walk stops, the goal cleared?
- **A bot's way through a pipe whose way out blows on the way**: walks into death?
- **A pushed bomb sliding into a pipe**: through, and out of the right way out?
- **🪜 ending while up on a crate**: stuck up there, or able to step down only?
- **🛡️ ending inside a blast**: dead at once?
- **New game during a warp, a glide or the planet's end**: nothing left over (warp, corona, core, jets, particles)?
- **Watch, every walker gone**: the camera stays, no error?
- **Watch, the followed one gone**: on to the next alive (glide)?
- **Tiny, everything blown in 16 s**: the end shown before the last cell goes?
- **Spawns**: never on the lake, a pipe or a crate (all sizes)?

## Later

- **Real shadows**: today no light casts one (the sky's `HemisphereLight` never does; the `DirectionalLight` hangs on
  the camera's shoulder, so its shadows would fall behind things, turning with the view; the fuse's `PointLight` none);
  the only shadows are dark discs under walkers, bombs, items and pipes (`shadow()`). Real ones: a true light from `SUN`
  casting them (`renderer.shadowMap`, the columns, crates and walkers casting and receiving), long toward dusk. About
  10 lines, with a cost in drawing and tuning: one shadow map over the whole planet.
