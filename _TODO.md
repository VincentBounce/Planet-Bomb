# Planet Bomb — to do

## Later

- **Real shadows**: today no light casts one (the sky's `HemisphereLight` never does; the `DirectionalLight` hangs on
  the camera's shoulder, so its shadows would fall behind things, turning with the view; the fuse's `PointLight` none);
  the only shadows are dark discs under walkers, bombs, items and pipes (`shadow()`). Real ones: a true light from `SUN`
  casting them (`renderer.shadowMap`, the columns, crates and walkers casting and receiving), long toward dusk. About
  10 lines, with a cost in drawing and tuning: one shadow map over the whole planet.
