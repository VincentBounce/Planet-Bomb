// The rules: a hex sphere's cells, their walls (pillars that stand, crates that burn), the bombs and their blasts along
// the grid's straight lines, the players and the bots. Nothing drawn here: main.js draws what this keeps.
import { hexSphere } from './hexsphere.js';

export const FUSE = 2.4;      // a bomb's seconds before it blows
export const FLAME = 0.6;     // a blast's seconds, deadly all along
const STEP = 0.2;             // a step's seconds at speed 1
const BODY = 0.3;             // a walker's radius, in steps (center to center); a wall's: half a step, round (walkers slide round its corners)
const CRATES = 0.6;           // the share of free cells under a crate
const LOOT = 0.3;             // the share of crates hiding an item
export const ITEMS = ['bomb', 'fire', 'speed'];
const TETRA = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];   // the spawns: a tetrahedron's corners, far apart

// a seeded random in [0, 1) (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// f even; people: [{ name, color, bot }], the first four spawned at the tetrahedron's corners
export function makeGame(f, seed, people) {
  const cells = hexSphere(f), rand = rng(seed), N = cells.length;
  // the pillars: the cells whose weights are all even, the hex grid's twin of the square grid's (even, even) pillars; one
  // cell in four, the 12 pentagons among them; two lines in three through a free cell run on, the third meets pillars
  const wall = cells.map((c) => (c.weights.every(([, w]) => w % 2 === 0) ? 'pillar' : null));
  const item = new Array(N).fill(null), hidden = new Array(N).fill(null);   // an item on a cell, under a crate
  const bombs = [], flames = new Map();   // flames: cell → seconds left
  const blasts = [];                      // the blasts burning: { cell, lines, t } (t: seconds left), to be drawn

  // the cells within r steps of s, pillars apart
  function within(s, r) {
    const seen = new Set([s]);
    for (let ring = [s], k = 0; k < r; k++) {
      ring = ring.flatMap((c) => cells[c].nb).filter((c) => !wall[c] && !seen.has(c));
      ring.forEach((c) => seen.add(c));
    }
    return seen;
  }
  const spawns = TETRA.map(([x, y, z]) => cells.filter((c) => !wall[c.id])
    .reduce((a, b) => (b.center.x * x + b.center.y * y + b.center.z * z > a.center.x * x + a.center.y * y + a.center.z * z ? b : a)).id);
  const room = new Set(spawns.flatMap((s) => [...within(s, 2)]));
  for (const c of cells) {
    if (wall[c.id] || room.has(c.id) || rand() >= CRATES) continue;
    wall[c.id] = 'crate';
    if (rand() < LOOT) hidden[c.id] = ITEMS[Math.floor(rand() * ITEMS.length)];
  }

  // (a person may start with more: { bombs: 2 })
  // (a human walks freely: its point pos, on the unit sphere; the bomb cells it stands in, that it may leave)
  const players = people.map((p, id) => ({ bombs: 1, fire: 2, speed: 1, ...p, id, cell: spawns[id], to: -1, t: 0, alive: true, wait: 0,
    ...(p.bot ? {} : { pos: cells[spawns[id]].center.clone(), inside: new Set() }) }));
  const step = cells[0].center.angleTo(cells[cells[0].nb[0]].center);   // a step's angle
  // the cell a player stands on: the one it leaves, past the step's middle the one it enters
  const at = (p) => (p.to >= 0 && p.t >= 0.5 ? p.to : p.cell);
  const bombAt = (c) => bombs.find((b) => b.cell === c);
  const canEnter = (c) => !wall[c] && !bombAt(c);
  // the cell after b on the straight line from a: through the edge facing the one a came in by (a pentagon: none)
  function ahead(a, b) {
    const c = cells[b];
    return c.pent ? -1 : c.nb[(c.nb.indexOf(a) + 3) % 6];
  }
  // a blast's 6 lines from s, fire cells each at most: a pillar stops a line before it, a crate or a bomb on it
  const linesOf = (s, fire) => cells[s].nb.map((first) => {
    const line = [];
    for (let a = s, b = first; line.length < fire && b >= 0 && wall[b] !== 'pillar'; [a, b] = [b, ahead(a, b)]) {
      line.push(b);
      if (wall[b] === 'crate' || bombAt(b)) break;
    }
    return line;
  });
  const blastOf = (s, fire) => [s, ...linesOf(s, fire).flat()];
  function explode(bomb) {
    bombs.splice(bombs.indexOf(bomb), 1);
    const lines = linesOf(bomb.cell, bomb.fire);
    blasts.push({ cell: bomb.cell, lines, t: FLAME });
    for (const c of [bomb.cell, ...lines.flat()]) {
      flames.set(c, FLAME);
      const other = bombAt(c);
      if (other) other.t = 0;   // (blown in the same update: a chain)
      if (wall[c] === 'crate') { wall[c] = null; item[c] = hidden[c]; } else item[c] = null;
    }
  }

  function move(p, c) {
    if (p.alive && p.to < 0 && cells[p.cell].nb.includes(c) && canEnter(c)) { p.to = c; p.t = 0; }
  }
  function dropBomb(p) {
    const c = at(p);
    if (!p.alive || bombAt(c) || bombs.filter((b) => b.owner === p.id).length >= p.bombs) return;
    bombs.push({ cell: c, t: FUSE, fire: p.fire, owner: p.id });
    p.inside?.add(c);
  }
  // a human's walk for dt along way (a tangent at its point, length 1 at most), pushed out of the walls round it (a
  // bomb it stands in apart, until it is out); its cell: the one whose middle is nearest, found from the last one
  function walk(p, way, dt) {
    p.pos.addScaledVector(way, (step * p.speed * dt) / STEP).normalize();
    const reach = (0.5 + BODY) * step;
    for (let k = 0; k < 3; k++) {
      for (const c of [p.cell, ...cells[p.cell].nb]) {
        const o = cells[c].center, d = p.pos.angleTo(o);
        if (p.inside.has(c)) { if (d >= reach) p.inside.delete(c); continue; }
        if (canEnter(c) || d >= reach) continue;
        const out = p.pos.clone().addScaledVector(o, -p.pos.dot(o)).normalize();   // (away from its middle, along the sphere)
        p.pos.copy(o).multiplyScalar(Math.cos(reach)).addScaledVector(out, Math.sin(reach));
      }
    }
    for (let n; (n = cells[p.cell].nb.find((c) => cells[c].center.dot(p.pos) > cells[p.cell].center.dot(p.pos))) !== undefined; ) { p.cell = n; pickUp(p); }
  }
  function pickUp(p) {
    const it = item[p.cell];
    if (!it) return;
    item[p.cell] = null;
    if (it === 'bomb') p.bombs++;
    else if (it === 'fire') p.fire++;
    else p.speed = Math.min(p.speed + 0.25, 2);
  }

  // the bots ──────────────────────────────────────────────────
  // the cells a blast will reach (the bombs', a bomb not yet dropped's) or burning now
  function danger(extra) {
    const d = new Set(flames.keys());
    for (const b of extra ? [...bombs, extra] : bombs) for (const c of blastOf(b.cell, b.fire)) d.add(c);
    return d;
  }
  // the first step on the shortest way from s to a cell goal() accepts, through cells ok() lets in, depth steps at most:
  // s itself when it is one, -1 when none is in reach
  function firstStep(s, goal, ok, depth = 99) {
    if (goal(s)) return s;
    const from = new Map([[s, -1]]);
    for (let ring = [s], k = 0; k < depth && ring.length; k++) {
      const next = [];
      for (const a of ring) {
        for (const b of cells[a].nb) {
          if (from.has(b) || !ok(b)) continue;
          from.set(b, a);
          if (goal(b)) {
            let c = b;
            while (from.get(c) !== s) c = from.get(c);
            return c;
          }
          next.push(b);
        }
      }
      ring = next;
    }
    return -1;
  }
  // a bot, when it stands still: out of a blast's way first, then a bomb if it hits a crate or a foe and a way out stays
  // open, else toward an item, a crate or a foe, never into a blast's way
  function botThink(p, dt) {
    if ((p.wait -= dt) > 0) return;
    p.wait = 0.05 + rand() * 0.15;
    const here = p.cell, D = danger(), free = (c) => canEnter(c) && !flames.has(c);
    const go = (c) => c >= 0 && c !== here && move(p, c);
    if (D.has(here)) return go(firstStep(here, (c) => !D.has(c), free));
    const foes = players.filter((q) => q.alive && q !== p).map(at);
    if (bombs.filter((b) => b.owner === p.id).length < p.bombs) {
      const hit = blastOf(here, p.fire);
      if (cells[here].nb.some((n) => wall[n] === 'crate') || foes.some((c) => hit.includes(c))) {
        const D2 = danger({ cell: here, fire: p.fire });
        if (firstStep(here, (c) => !D2.has(c), free, 6) >= 0) return dropBomb(p);
      }
    }
    const goal = (c) => c !== here && (item[c] || cells[c].nb.some((n) => wall[n] === 'crate' || foes.includes(n)));
    const s = firstStep(here, goal, (c) => free(c) && !D.has(c));
    if (s >= 0 && rand() < 0.9) return go(s);
    const safe = cells[here].nb.filter((c) => free(c) && !D.has(c));
    if (safe.length) go(safe[Math.floor(rand() * safe.length)]);
  }

  // think(p, dt): a human's, called each update (bots: botThink, while they stand still)
  function update(dt, think) {
    for (const b of bombs) b.t -= dt;
    for (let b; (b = bombs.find((x) => x.t <= 0)); ) explode(b);
    for (const [c, t] of flames) t > dt ? flames.set(c, t - dt) : flames.delete(c);
    for (const b of [...blasts]) if ((b.t -= dt) <= 0) blasts.splice(blasts.indexOf(b), 1);
    for (const p of players) {
      if (!p.alive) continue;
      if (p.to >= 0 && (p.t += (dt * p.speed) / STEP) >= 1) { p.cell = p.to; p.to = -1; p.t = 0; pickUp(p); }
      if (flames.has(at(p))) { p.alive = false; continue; }
      if (!p.bot) think(p, dt);
      else if (p.to < 0) botThink(p, dt);
    }
  }

  return { cells, wall, item, bombs, flames, blasts, players, at, dropBomb, walk, update };
}
