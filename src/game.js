// The rules: a hex sphere's cells, their walls (pillars that stand, crates that burn, a lake), the bombs and their blasts along
// the grid's straight lines, the players and the bots. Nothing drawn here: main.js draws what this keeps.
import * as THREE from 'three';
import { hexSphere } from './hexsphere.js';

// the Earth's frame, every place on it built from it: ZERO, under the sun at noon, the first player starting near it;
// NORTH, ahead of it, the snowy pole's way; EAST, on its right
export const ZERO = new THREE.Vector3(0, 1, 0), NORTH = new THREE.Vector3(0, 0, 1), EAST = NORTH.clone().cross(ZERO);

export const FUSE = 2.4;      // a bomb's seconds before it blows
export const FLAME = 0.4;     // a blast's seconds, deadly all along
export const SINK = 0.3, TRAVEL = 0.8, RISE = 0.3;   // a warp through a pipe: down into it, across, up out of the other
const STEP = 0.2;             // a step's seconds at speed 1
const CRATES = 0.6;           // the share of free cells under a crate
const LOOT = 0.3;             // the share of crates hiding an item
// the items: bonuses (one more bomb, a longer blast, faster, bombs pushed; for a while, crates climbed, blasts harmless)
// and curses (slower: a step of speed less)
export const CURSES = ['slow'];
export const ITEMS = ['bomb', 'fire', 'speed', 'climb', 'punch', 'shield', ...CURSES];
// the odds of a crate's item, out of 13: one more bomb and a longer blast 8 in 13 between them, faster, bombs pushed,
// crates climbed, blasts harmless and slower 1 in 13 each
const ODDS = { bomb: 4, fire: 4, speed: 1, punch: 1, climb: 1, shield: 1, slow: 1 };
export const ROUND = 180, BLOW_PER_CELL = 0.1;   // the planet's fuse's seconds, then its cells' blown off, one after another: BLOW_PER_CELL s a cell
export const POWER_SECONDS = 12;             // a power's seconds (climb, shield)
const SLIDE = 0.08;           // a pushed bomb's seconds a cell
const CHAIN = 0.1;            // a bomb's seconds once a blast reaches it
// the seats: their colours, a bot's name from its colour (main.js's people and the server's, both from here)
export const SEATS = [
  { name: 'PinkBot', color: 0xff6f91 }, { name: 'BlueBot', color: 0x4fb3ff }, { name: 'GreenBot', color: 0x7ccf6a }, { name: 'YellowBot', color: 0xffc94a },
  { name: 'PurpleBot', color: 0xa07cff }, { name: 'OrangeBot', color: 0xff9a3c }, { name: 'CyanBot', color: 0x3fd9d0 }, { name: 'RedBot', color: 0xe8443a },
  { name: 'LimeBot', color: 0xb8e04a }, { name: 'TealBot', color: 0x2a9d8f }, { name: 'BrownBot', color: 0xa0703c }, { name: 'OliveBot', color: 0x8a8f2a },
  { name: 'MagentaBot', color: 0xe05ad8 }, { name: 'NavyBot', color: 0x3554c8 }, { name: 'GoldBot', color: 0xd8b440 }, { name: 'GreyBot', color: 0x8a8f9c },
];
// a planet of f's seats: f of them (Tiny 4 … Huge 16), 16 at most
export const seatsOf = (f) => Math.min(SEATS.length, f);
const GOLDEN = Math.PI * (3 - Math.sqrt(5));   // (the spawns' spiral: a turn's golden share each)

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

// f even; people: [{ name, color, bot }], spawned spread on the sphere (spawns)
export function makeGame(f, seed, people) {
  const cells = hexSphere(f), rand = rng(seed), N = cells.length;
  // the pillars: the cells whose weights are all even, the hex grid's twin of the square grid's (even, even) pillars; one
  // cell in four; two lines in three through a free cell run on, the third meets pillars. The 12 pentagons (all even
  // too) are pipes instead: a walker stepping in comes out of the opposite one, on the planet's far side
  const wall = cells.map((c) => (!c.pent && c.weights.every(([, w]) => w % 2 === 0) ? 'pillar' : null));
  // a lake on the equator, a quarter turn east of ZERO: the cells within 0.14 to 0.3 of a radian of it (a share of the
  // sphere: a cell or two on a tiny planet, some forty on a huge one), its shore put off cell by cell as the poles'
  // edge; walked round, never into (a wall, its own: a blast stops on its shore)
  for (const { id, center: c, pent } of cells) if (!pent && Math.acos(Math.min(1, c.dot(EAST))) < 0.3 - 0.04 * ((id * 7919) % 5)) wall[id] = 'lake';
  const pipes = cells.filter((c) => c.pent), twin = new Map(pipes.map((a) => [a.id, pipes.find((b) => b.center.dot(a.center) < -0.99).id]));
  const item = new Array(N).fill(null), hidden = new Array(N).fill(null);   // an item on a cell, under a crate
  const bombs = [], flames = new Map();   // flames: cell → seconds left
  const blasts = [];                      // the blasts burning: { id, cell, lines, t } (t: seconds left), to be drawn
  let made = 0;                           // (the bombs dropped: each its id, its blast's too, the same on a server and its pages)

  // the item at u in [0, 12): ODDS laid end to end
  const drawn = (u) => Object.keys(ODDS).find((it) => (u -= ODDS[it]) < 0);
  // the cells within r steps of s, pillars apart
  function within(s, r) {
    const seen = new Set([s]);
    for (let ring = [s], k = 0; k < r; k++) {
      ring = ring.flatMap((c) => cells[c].nb).filter((c) => !wall[c] && !seen.has(c));
      ring.forEach((c) => seen.add(c));
    }
    return seen;
  }
  // the spawns: as many points spread evenly on the sphere as people (a Fibonacci spiral's round ZERO, half a step in
  // from its ends: the first person's near ZERO), each the free cell nearest
  const spawns = people.map((_, i) => {
    const h = 1 - (2 * i + 1) / people.length, r = Math.sqrt(1 - h * h);
    const at = ZERO.clone().multiplyScalar(h).addScaledVector(NORTH, Math.cos(i * GOLDEN) * r).addScaledVector(EAST, Math.sin(i * GOLDEN) * r);
    return cells.filter((c) => !wall[c.id] && !c.pent).reduce((a, b) => (b.center.dot(at) > a.center.dot(at) ? b : a)).id;
  });
  const room = new Set(spawns.flatMap((s) => [...within(s, 2)]));
  for (const c of cells) {
    if (wall[c.id] || c.pent || room.has(c.id) || rand() >= CRATES) continue;
    wall[c.id] = 'crate';
    if (rand() < LOOT) hidden[c.id] = drawn(rand() * 12);
  }

  // the planet's end: its fuse (main.js draws it) rooted on the pillar at midnight (the one nearest −ZERO), burnt out at ROUND; then each cell blown off into space at its doom, one after another from that pillar out to the
  // far side, BLOW_PER_CELL s a cell on the whole: a walker on a cell blown, gone (the last one gone wins)
  const root = cells.filter((c) => wall[c.id] === 'pillar').reduce((a, b) => (b.center.dot(ZERO) < a.center.dot(ZERO) ? b : a));
  // (one after another at random from that pillar's rings out (ring: steps from it): of the cells left, the first ring's
  // most likely, the second's less, the third's seldom (6, 3, 1), the rings sliding out as the first one empties)
  const ring = Array(N).fill(-1), left = [root.id], doom = [];
  ring[root.id] = 0;
  for (const c of left) for (const n of cells[c].nb) if (ring[n] < 0) { ring[n] = ring[c] + 1; left.push(n); }
  // (the fuse's own cell first, as the fuse burns out; then the others, each at a time drawn at random over BLOW_PER_CELL s a cell)
  doom[left.shift()] = ROUND;
  for (const when of left.map(() => ROUND + rand() * BLOW_PER_CELL * N).sort((a, b) => a - b)) {
    const first = Math.min(...left.map((c) => ring[c])), weight = (c) => [6, 3, 1][ring[c] - first] ?? 0;
    let draw = rand() * left.reduce((sum, c) => sum + weight(c), 0);
    doom[left.splice(left.findIndex((c) => (draw -= weight(c)) < 0), 1)[0]] = when;
  }

  // (a person may start with more: { bombs: 2 })
  const players = people.map((p, id) => ({ bombs: 1, fire: 1, speed: 1, ...p, id, cell: spawns[id], to: -1, t: 0, alive: true, wait: 0 }));
  // a walker's place on the sphere: on its step, t of the way from where it began (from: a point, a step turned on the
  // way, see turn; else its cell's middle) to the middle of the cell it heads to
  const startOf = (p) => (p.from ? cells[p.cell].center.clone().set(...p.from) : cells[p.cell].center);
  const spot = (p) => (p.to < 0 ? cells[p.cell].center.clone() : startOf(p).clone().lerp(cells[p.to].center, p.t).normalize());
  // the cell a player stands on: of its step's two, the one whose middle is nearer (a straight step: the one it leaves,
  // past the middle the one it enters)
  function at(p) {
    if (p.to < 0) return p.cell;
    const s = spot(p);
    return s.dot(cells[p.to].center) >= s.dot(cells[p.cell].center) ? p.to : p.cell;
  }
  const bombAt = (c) => bombs.find((b) => b.cell === c);
  // a cell blown off, or blowing off within soon s: a hole, a wall to every step and every bomb sliding
  const gone = (c, soon = 0) => g.time + soon >= doom[c];
  const canEnter = (c) => !wall[c] && !bombAt(c) && !gone(c);
  // (up on a pipe or a crate, a walker steps on to the crates beside it, as long as it stays up; down, back to the ground)
  const high = (c) => cells[c].pent || wall[c] === 'crate';
  // (pushed from the cell by, a bomb on b slides to the cell after it on the line, if free of walls, bombs and walkers)
  const slideTo = (by, b) => {
    const c = ahead(by, b);
    return c >= 0 && canEnter(c) && !players.some((q) => q.alive && at(q) === c) ? c : -1;
  };
  // a cell p may stand on, coming from the cell from: free, or a crate from up high or climbing (climb: crates from the
  // ground too); the one rule of the steps, the click's ways and the bots' alike
  const canWalk = (p, c, from = p.cell) => canEnter(c) || (!gone(c) && (high(from) || p.climb > 0) && wall[c] === 'crate');
  // a step to c: walked, or (punch, for good) a bomb on c pushed on, if it can slide, the walker staying
  const canStep = (p, c) => canWalk(p, c) || (p.punch && !gone(c) && bombAt(c) && !bombAt(c).slide && slideTo(p.cell, c) >= 0);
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
      if (wall[b] || bombAt(b)) break;   // (a crate, or one burning)
    }
    return line;
  });
  const blastOf = (s, fire) => [s, ...linesOf(s, fire).flat()];
  function explode(bomb) {
    bombs.splice(bombs.indexOf(bomb), 1);
    const lines = linesOf(bomb.cell, bomb.fire);
    blasts.push({ id: bomb.id, cell: bomb.cell, lines, t: FLAME });
    for (const c of [bomb.cell, ...lines.flat()]) {
      flames.set(c, FLAME);
      const other = bombAt(c);
      if (other) other.t = Math.min(other.t, CHAIN);   // (a chain: blown a moment later)
      // (a crate blown burns, still a wall, till its flame is out: none walks into a blast through it)
      if (wall[c] === 'crate') wall[c] = 'burning';
      else if (!wall[c]) item[c] = null;
    }
  }

  // a step to c; a bomb on c pushed instead (it slides away: the walker stays); on the way, turned (turn)
  function move(p, c) {
    if (p.alive && p.to >= 0) return turn(p, c);
    if (!p.alive || !cells[p.cell].nb.includes(c) || !canStep(p, c)) return;
    const b = bombAt(c);
    if (b) b.slide = { by: p.cell, to: slideTo(p.cell, c), u: 0 };
    else { p.to = c; p.t = 0; }
  }
  // on the way, a new step from where p is, straight to c's middle, its cell the one p stands on (at): c one of its
  // neighbours, free (no bomb pushed on the way), or that cell itself, back to its middle (its step from the other)
  function turn(p, c) {
    const here = at(p), other = here === p.cell ? p.to : p.cell;
    if (c !== here && (!cells[here].nb.includes(c) || !canStep({ ...p, cell: here }, c) || bombAt(c))) return;
    p.from = spot(p).toArray();
    [p.cell, p.to] = c === here ? [other, here] : [here, c];
    p.t = 0;
  }
  function dropBomb(p) {
    const c = at(p);
    if (!p.alive || wall[c] || bombAt(c) || bombs.filter((b) => b.owner === p.id).length >= p.bombs) return;   // (none on a crate)
    bombs.push({ id: made++, cell: c, t: FUSE, fire: p.fire, owner: p.id });
    piped(bombs.at(-1));
  }
  // (a bomb on a pipe, dropped or pushed in: through it at once, its fuse burning on, out of the other; warp: its way,
  // for main.js to draw, as a walker's)
  function piped(b) {
    const out = exit(b.cell);
    if (out >= 0) { b.warp = { from: b.cell, t: 0 }; b.cell = out; b.slide = null; }
  }
  // a pipe's way out: its twin, or, that one blown off, the pipe left nearest to it, the same on a page and its room;
  // -1 none (not a pipe, or none left)
  function exit(c) {
    if (!twin.has(c)) return -1;
    const t = cells[twin.get(c)], left = pipes.filter((p) => p.id !== c && !gone(p.id));
    if (!gone(t.id)) return t.id;
    return left.length ? left.reduce((a, b) => (b.center.dot(t.center) > a.center.dot(t.center) ? b : a)).id : -1;
  }
  // (the item on the cell it stands on: past a step's middle, the one it enters)
  function pickUp(p) {
    const c = at(p), it = item[c];
    if (!it) return;
    item[c] = null;
    p.picked = it;   // (main.js reads it: a sound)
    if (it === 'bomb') p.bombs++;
    else if (it === 'fire') p.fire++;
    else if (it === 'speed') p.speed = Math.min(p.speed + 0.25, 2);
    else if (it === 'slow') p.speed = Math.max(p.speed - 0.25, 0.5);   // (a step of speed, both ways: 0.5 to 2)
    else if (it === 'punch') p.punch = true;
    else if (it === 'climb' || it === 'shield') p[it] = POWER_SECONDS;   // (its seconds left)
  }

  // the bots ──────────────────────────────────────────────────
  // the cells a blast will reach (the bombs', a bomb not yet dropped's), burning now, or blowing off within a second
  function danger(extra) {
    const d = new Set(flames.keys());
    for (const b of extra ? [...bombs, extra] : bombs) for (const c of blastOf(b.cell, b.fire)) d.add(c);
    for (const c of cells) if (gone(c.id, 1)) d.add(c.id);
    return d;
  }
  // where a step into c leaves you: out of its way out when it is a pipe, else on it
  const landing = (c) => (exit(c) >= 0 ? exit(c) : c);
  // the first step on the shortest way from s to a cell goal() accepts, where it leaves you (landing), each step one ok()
  // lets in (ok(from, to): a pipe and on to its way out), depth steps at most: s itself when it is one, -1 when none is
  // in reach
  function firstStep(s, goal, ok, depth = 99) {
    if (goal(s)) return s;
    const from = new Map([[s, -1]]), into = new Map();   // (into: the cell stepped into to stand on one)
    for (let ring = [s], k = 0; k < depth && ring.length; k++) {
      const next = [];
      for (const a of ring) {
        for (const n of cells[a].nb) {
          const b = landing(n);
          if (from.has(b) || !ok(a, n) || (b !== n && !ok(n, b))) continue;
          from.set(b, a); into.set(b, n);
          if (goal(b)) {
            let c = b;
            while (from.get(c) !== s) c = from.get(c);
            return into.get(c);
          }
          next.push(b);
        }
      }
      ring = next;
    }
    return -1;
  }
  // a bot, when it stands still (through the pipes as its ways go): out of a blast's way first, then a bomb if it hits a crate or a foe and a way out stays
  // open, else toward an item, a crate or a foe, never into a blast's way; act: how it steps and drops (debug.js's AI:
  // as your keys would)
  function botThink(p, dt, act = { move, dropBomb }) {
    if ((p.wait -= dt) > 0) return;
    p.wait = 0.05 + rand() * 0.15;
    const here = p.cell, D = danger(), free = (from, c) => canWalk(p, c, from) && !flames.has(c);
    const go = (c) => c >= 0 && c !== here && act.move(p, c);
    if (D.has(here)) return go(firstStep(here, (c) => !D.has(c), free));
    const foes = players.filter((q) => q.alive && q !== p).map(at);
    if (bombs.filter((b) => b.owner === p.id).length < p.bombs) {
      const hit = blastOf(here, p.fire);
      if (cells[here].nb.some((n) => wall[n] === 'crate') || foes.some((c) => hit.includes(c))) {
        const D2 = danger({ cell: here, fire: p.fire });
        if (firstStep(here, (c) => !D2.has(c), free, 6) >= 0) return act.dropBomb(p);
      }
    }
    const goal = (c) => c !== here && (item[c] || cells[c].nb.some((n) => wall[n] === 'crate' || foes.includes(n)));
    const s = firstStep(here, goal, (from, c) => free(from, c) && !D.has(c));
    if (s >= 0 && rand() < 0.9) return go(s);
    const safe = cells[here].nb.filter((c) => free(here, c) && free(c, landing(c)) && !D.has(c) && !D.has(landing(c)));
    if (safe.length) go(safe[Math.floor(rand() * safe.length)]);
  }

  // think(p, dt): a human's, called each update (bots: botThink, while they stand still); none online, on the server: a
  // person walks by its commands (command, below), not by the update
  function update(dt, think) {
    g.time += dt;
    for (const b of bombs) {
      b.t -= dt;
      // (sliding: cell to cell along its line, till the next is not free)
      if (b.slide && (b.slide.u += dt / SLIDE) >= 1) {
        const by = b.cell;
        b.cell = b.slide.to;
        const to = slideTo(by, b.cell);
        b.slide = to >= 0 ? { by, to, u: b.slide.u - 1 } : null;
        piped(b);
      }
      if (b.warp && (b.warp.t += dt) >= SINK + TRAVEL + RISE) b.warp = null;
    }
    for (const b of [...bombs]) if (gone(b.cell)) bombs.splice(bombs.indexOf(b), 1);   // (its cell blown off: gone with it, never blowing)
    for (let b; (b = bombs.find((x) => x.t <= 0)); ) explode(b);
    for (const [c, t] of flames) {
      if (t > dt) { flames.set(c, t - dt); continue; }
      flames.delete(c);
      if (wall[c] === 'burning') { wall[c] = null; item[c] = hidden[c]; }   // (burnt out: free, its item shown)
    }
    for (const b of [...blasts]) if ((b.t -= dt) <= 0) blasts.splice(blasts.indexOf(b), 1);
    for (const p of players) {
      const driven = !p.bot && !think;
      if (!p.alive || (driven ? p.warp : warping(p, dt))) continue;
      for (const power of ['climb', 'shield']) if (p[power] > 0) p[power] = Math.max(0, p[power] - dt);
      if (!p.bot && !driven) think(p, dt);
      if (!driven) step(p, dt);
      pickUp(p);
      if ((flames.has(at(p)) && !(p.shield > 0)) || gone(at(p))) { p.alive = false; continue; }   // (shielded: blasts harmless)
      if (p.bot && p.to < 0 && !p.idle) botThink(p, dt);   // (idle: a dummy, standing still)
    }
  }

  // (warping: neither moving nor burnt, already on the far pipe for the rules; main.js draws the way)
  function warping(p, dt) {
    if (!p.warp) return false;
    // (its way out blown off as it travels: up out of the pipe left nearest it now, if any)
    if ((p.warp.t += dt) >= SINK + TRAVEL && gone(p.cell) && exit(p.warp.from) >= 0) p.cell = exit(p.warp.from);
    if (p.warp.t < SINK + TRAVEL + RISE) return true;
    p.warp = null;
    return false;
  }
  // a step goes on (go 1) or stops (0): a human's as its keys say, a bot's always on (another way: a turn, never back);
  // a step's whole way as long as a step from middle to middle, a turned one's as long as it is (t of it), at its speed;
  // at its end, into a pipe from the cell by: a warp
  function step(p, dt) {
    if (p.to < 0) return;
    const pace = p.speed, to = cells[p.to].center;
    const long = startOf(p).distanceTo(to) / cells[p.cell].center.distanceTo(to);
    if ((p.t += ((p.bot ? 1 : Math.max(0, p.go)) * dt * pace) / (STEP * long)) < 1) return;
    const by = p.cell;
    p.cell = p.to; p.to = -1; p.t = 0; p.from = null;
    const out = exit(p.cell);
    if (out >= 0) { p.warp = { from: p.cell, by, t: 0 }; p.cell = out; }
  }

  // a person's frame online, k: { dt, move (a cell, −1 none), go }: on the server as its page sent it, in its order; by
  // its page at once, and again over the server's place till the server has it (the same steps on both)
  function command(p, k) {
    if (!p.alive || warping(p, k.dt)) return;
    if (k.move >= 0) move(p, k.move);
    p.go = k.go;
    step(p, k.dt);
  }

  // the first step of p's shortest way to the cell goal, through the cells it may step on (a pipe: out of its way out):
  // itself there, -1 when there is none
  const wayTo = (p, goal) => firstStep(p.cell, (c) => c === goal || c === exit(goal), (from, c) => canWalk(p, c, from));

  // a walker added on the cell c, after the game's start (debug.js's dummy)
  function addPlayer(p, c) {
    players.push({ bombs: 1, fire: 1, speed: 1, ...p, id: players.length, cell: c, to: -1, t: 0, alive: true, wait: 0 });
    return players.at(-1);
  }

  const g = { time: 0, root: root.id, doom, cells, wall, item, bombs, flames, blasts, players, at, spot, startOf, ahead, blastOf, canStep, move, dropBomb, wayTo, addPlayer, command, botThink, update, twin, exit, landing };   // (time: the round's, s; twin: debug.js's pipes taken away; exit: main.js's clicked pipe reached; landing: its way replanned on a step)
  return g;
}
