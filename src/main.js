// Planet Bomb: a bomb game on a hex sphere. The camera follows you from behind and above; the arrows walk along the
// grid's lines, Space drops a bomb. The rules in game.js; here the drawing, the camera and the keys.
import * as THREE from 'three';
import { CURSES, FLAME, FUSE, ITEMS, POWER_SECONDS, NORTH, RISE, ROUND, SEATS, SINK, TRAVEL, ZERO, makeGame, seatsOf } from './game.js';
import { button, pad, stick, tabs } from './ui.js';
import { setSounds, sound } from './sound.js';
import { NICKNAME, ROOM, join, mine, newRoom, order, room, rooms, send, show } from './online.js';

const VERSION = '0.1.385';   // (the only source: set by tools/ship.sh at each commit, never by hand)
const R = 100;                       // the globe's radius
export const query = new URLSearchParams(location.search);   // (the link as opened: newGame rewrites it; debug.js reads it)
let F = 2 * Math.max(2, Math.round((Number(query.get('f')) || 12) / 2));   // the icosahedron's faces cut into F × F (even: the pillars need it)
// a planet of f's people, solo: you in the first seat, bots in the others
const peopleOf = (f) => SEATS.slice(0, seatsOf(f)).map((p, i) => (i ? { ...p, bot: true } : { name: 'You', color: p.color, bot: false }));
// the items' bubbles: the bonuses bright, the curses dark red
const CURSED = 0.5;   // (a curse's bubble's opacity, more than a bonus's)
const ITEM_COLOR = { bomb: 0x6a5cff, fire: 0xff7a2a, speed: 0x2ad4e8, climb: 0x5cc95a, punch: 0xff6b6b, shield: 0x7ab8ff, slow: 0x6a2238 };

// ── renderer, scene, camera, light ───────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 1);   // (its far end set each frame)
scene.add(camera);
// the day side: the globe's half toward ZERO (the sun over it, at noon), lit warm from there, bluish from the other side (the night side); the sky
// over you day or night as you stand (night, below)
const sky = new THREE.HemisphereLight(0xfff4e8, 0x6a7fa8, 1.6);
sky.position.copy(ZERO);
scene.add(sky);
const sun = new THREE.DirectionalLight(0xffffff, 1.8);   // over the camera's shoulder: the side seen is always lit
sun.position.set(-0.5, 1, 0.6);
camera.add(sun);

// ── shapes ───────────────────────────────────────────────────
// a cell's prism from radius r0 to r1, closed at both ends, its rim shrunk toward its center (1: the cell's own), pushed into out (bag());
// its texture's coordinates: each side's from its edge (u) and its height (v); the top's at the sides' scale (an edge
// across, the height up), laid along one of its edges drawn by its id (walls and crates not all turned alike)
const bag = () => ({ pos: [], col: [], uv: [], ids: [] });   // (ids: each vertex's cell: meshOf's home, doom, axis)
function prism(out, cell, r0, r1, color, shrink = 1) {
  const k = cell.center, rim = cell.corners.map((v) => k.clone().lerp(v, shrink).normalize());
  const top = new THREE.Color(color), side = top.clone().multiplyScalar(0.72);
  const j = (cell.id * 7) % rim.length, along = rim[(j + 1) % rim.length].clone().sub(rim[j]), edge = along.length();
  along.addScaledVector(k, -along.dot(k)).normalize();
  const across = k.clone().cross(along), up = r1 / (r1 - r0);
  const flat = (v) => [v.clone().sub(k).dot(along) / edge, v.clone().sub(k).dot(across) * up];
  const put = (v, r, c, uv) => { out.pos.push(v.x * r, v.y * r, v.z * r); out.col.push(c.r, c.g, c.b); out.uv.push(...uv); out.ids.push(cell.id); };
  rim.forEach((v, i) => {
    const w = rim[(i + 1) % rim.length];
    put(k, r1, top, [0, 0]); put(v, r1, top, flat(v)); put(w, r1, top, flat(w));
    put(v, r1, side, [0, 1]); put(v, r0, side, [0, 0]); put(w, r1, side, [1, 1]);
    put(w, r1, side, [1, 1]); put(v, r0, side, [0, 0]); put(w, r0, side, [1, 0]);
    put(k, r0, top, [0, 0]); put(w, r0, top, flat(w)); put(v, r0, top, flat(v));   // (its bottom, as its top: seen as the planet blows off)
  });
}
// a band on a cell's top at radius r, following its edges: from `from` to `to` of the way out from its center (1: its
// rim), pushed into out (bag(); no texture)
function band(out, cell, r, from, to, color) {
  const k = cell.center, c = new THREE.Color(color), at = (v, f) => k.clone().lerp(v, f).normalize().multiplyScalar(r);
  const put = (v) => { out.pos.push(v.x, v.y, v.z); out.col.push(c.r, c.g, c.b); out.uv.push(0, 0); out.ids.push(cell.id); };
  cell.corners.forEach((v, i) => {
    const w = cell.corners[(i + 1) % cell.corners.length];
    const [ai, ao, bo, bi] = [at(v, to), at(v, from), at(w, from), at(w, to)];
    [ai, ao, bo, ai, bo, bi].forEach(put);
  });
}
// a wall's or a crate's top marked round its edges: a dark line at the rim, a lighter frame inside it
// (laid on the top itself, drawn over it by CAP's depth offset; the dark line folded down the sides by drop, over the
// sides' texture's last rows, which showed as a light line at the edge)
const BELT = 0.8;   // a top's belt's inner edge, from its middle to its corners (the marks' rims, a bomb's reach inside it)
function rimmed(out, cell, r, drop, line, inside) {
  band(out, cell, r, 1, 0.94, line);
  band(out, cell, r, 0.94, BELT, inside);
  const c = new THREE.Color(line), put = (v, h) => { out.pos.push(...v.clone().multiplyScalar(h).toArray()); out.col.push(c.r, c.g, c.b); out.uv.push(0, 0); out.ids.push(cell.id); };
  cell.corners.forEach((v, i) => {
    const w = cell.corners[(i + 1) % cell.corners.length];
    put(v, r); put(v, r - drop); put(w, r); put(w, r); put(v, r - drop); put(w, r - drop);
  });
}
// a mesh of a bag; each vertex with its cell's middle (home), doom and axis, and away (a crate blown: 1), for the
// board's materials (blowable)
function meshOf(out, material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  g.setAttribute('home', new THREE.Float32BufferAttribute(out.ids.flatMap((c) => game.cells[c].center.toArray()), 3));
  g.setAttribute('doom', new THREE.Float32BufferAttribute(out.ids.map((c) => game.doom[c]), 1));
  g.setAttribute('axis', new THREE.Float32BufferAttribute(out.ids.flatMap((c) => axes[c].toArray()), 3));
  g.setAttribute('away', new THREE.Float32BufferAttribute(new Float32Array(out.ids.length), 1));
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}
// the board's materials, its cells carried off by the GPU at their doom, the board's time BLOWN: each turned round its
// ground's middle (home × R) about its axis SPIN radians a second, shot out along home FLIGHT steps a second² (FLOWN: in
// world units); a crate blown (away), shrunk to nothing; the same in JS: carry
const SPIN = 3, FLIGHT = 30, BLOWN = { value: 0 }, FLOWN = { value: 0 };
let axes;   // (each cell's axis, from its id: drawBoard)
function blowable(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { blown: BLOWN, flown: FLOWN });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 home, axis; attribute float doom, away; uniform float blown, flown;`).replace('#include <begin_vertex>', `#include <begin_vertex>
      float u = doom > 0.0 ? max(0.0, blown - doom) : 0.0, a = ${SPIN.toFixed(1)} * u;
      vec3 c = home * ${R.toFixed(1)}, v = transformed - c;
      transformed = away > 0.5 ? vec3(0.0) : c + v * cos(a) + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - cos(a)) + home * flown * u * u;`);
  };
  return material;
}
// a texture drawn on a canvas: draw(ctx, size)
function drawn(draw, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;   // (a top wider than an edge: repeated)
  return t;
}
// grey bricks: 4 rows of 2, every other row shifted by half a brick, in a darker mortar
const BRICKS = drawn((g, n) => {
  g.fillStyle = '#5d6272'; g.fillRect(0, 0, n, n);
  const h = n / 4, w = n / 2, gap = n / 64;
  for (let r = 0; r < 4; r++) {
    for (let b = -1; b < 2; b++) {
      g.fillStyle = ['#a9b4cc', '#9da8c0', '#b3bdd3', '#a3adc5'][(r * 3 + b + 4) % 4];
      g.fillRect(b * w + (r % 2) * (w / 2) + gap, r * h + gap, w - 2 * gap, h - 2 * gap);
    }
  }
});
// wood: 4 planks laid along, their grain
const WOOD = drawn((g, n) => {
  const p = n / 4;
  for (let i = 0; i < 4; i++) {
    g.fillStyle = ['#d49a5a', '#c98d4f', '#d9a265', '#c48a4c'][i]; g.fillRect(0, i * p, n, p);
    g.strokeStyle = '#a8703a'; g.lineWidth = 1.5;
    for (let l = 0; l < 3; l++) {
      g.beginPath();
      for (let x = 0; x <= n; x += 8) g.lineTo(x, i * p + p * (0.25 + l * 0.25) + Math.sin(x / 23 + i * 2 + l) * 3);
      g.stroke();
    }
    g.fillStyle = '#7d4f25'; g.fillRect(0, i * p, n, 3);
  }
});
const textured = (map) => new THREE.MeshStandardMaterial({ map, vertexColors: true, flatShading: true, roughness: 0.9 });
const BRICK = blowable(textured(BRICKS)), CRATE = blowable(textured(WOOD));
const SOLID = blowable(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 }));
const CAP = blowable(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));   // (a top's rim: drawn over the top it lies on)
const mat = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...more });
const ball = (r, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), material);
  m.position.set(x, y, z);
  return m;
};
const SHADOW = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
const shadow = (r) => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), SHADOW);
  m.rotation.x = -Math.PI / 2; m.position.y = 0.15;
  return m;
};
// a buddy, round and cute, facing +z: a body of its color, two eyes, cheeks, a sprout, on two legs (each from its hip,
// a foot at its end, swung as it walks: userData.legs)
const LEG = 0.3;   // a leg's length, in steps
const BUDDY = 1.3;   // a buddy's size, as drawn below at 1: 0.85 step wide, 1.28 high (sprout's tip)
function buddy(color, s) {
  const g = new THREE.Group(), top = new THREE.Group(), body = ball(s * 0.34, mat(color), 0, s * 0.38, 0);
  body.scale.set(1, 0.92, 1);
  const ink = mat(0x1d1b2e, { roughness: 0.2 }), white = mat(0xffffff), dark = mat(new THREE.Color(color).multiplyScalar(0.7));
  const legs = [-1, 1].map((x) => {
    top.add(ball(s * 0.06, ink, x * s * 0.11, s * 0.44, s * 0.29), ball(s * 0.022, white, x * s * 0.1 + s * 0.02, s * 0.47, s * 0.34));
    top.add(ball(s * 0.05, mat(0xff9fb5), x * s * 0.2, s * 0.35, s * 0.26));   // (a cheek)
    const hip = new THREE.Group(), leg = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.055, s * 0.05, s * LEG), dark);
    const foot = ball(s * 0.09, dark, 0, -s * LEG, s * 0.04);
    foot.scale.set(1, 0.6, 1.4);
    leg.position.y = -s * LEG / 2;
    hip.add(leg, foot);
    hip.position.set(x * s * 0.15, s * LEG + s * 0.03, 0);
    g.add(hip);
    return hip;
  });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.015, s * 0.015, s * 0.14), mat(0x3f8a3a));
  stem.position.y = s * 0.74;
  const leaf = ball(s * 0.06, mat(0x6cc04a), s * 0.04, s * 0.8, 0);
  leaf.scale.set(1.4, 0.5, 0.8);
  top.add(body, stem, leaf);
  top.scale.setScalar(1.25);
  top.position.y = s * (LEG - 0.02);
  g.add(top, shadow(s * 0.4));
  g.userData.legs = legs;
  // (its materials, its own: see-through when you walk by it)
  g.userData.solid = [];
  g.traverse((m) => { if (m.isMesh && !m.material.transparent && !g.userData.solid.includes(m.material)) { m.material = m.material.clone(); g.userData.solid.push(m.material); } });   // (its shadow, see-through already, left as it is)

  return g;
}
// a pipe, on a pentagon: a green tube, its wider rim, its dark mouth at PIPE_TOP steps high (a buddy stands on it)
const MOUTH = 0.37;   // a pipe's inside's radius, in steps
const SLIM = (2 * MOUTH) / (0.85 * BUDDY);   // (a buddy squeezed through it: as wide as its inside)
const SLIM_BOMB = MOUTH / 0.6;   // (a bomb's: its radius BALL, below)
// (PILLAR_TOP: a pillar's top, in steps, 4 rows of bricks; CRATE_TOP: a crate's, 3 of them: no sliver of a row above it; STEP_UP_SPAN: a
// step up or down, from −STEP_UP_SPAN to STEP_UP_SPAN of a step's way, −1 its cell's middle, 1 the next's: STEP_UP_SPAN steps long)
const PIPE_TOP = 0.65, PILLAR_TOP = 0.85, CRATE_TOP = PILLAR_TOP * 0.75, STEP_UP_SPAN = 0.2;
// a cell's top, in steps over the ground: a pipe's mouth, a pillar's, a crate's, the lake's water, else the ground
const topOf = (c) => (game.cells[c].pent ? PIPE_TOP : { pillar: PILLAR_TOP, crate: CRATE_TOP, lake: -LAKE_DIP }[game.wall[c]] ?? 0);
const PIPE_LIP_GREEN = 0x4ccf62;   // (a pipe's rim's green)
function pipeMesh(s) {
  const g = new THREE.Group(), green = mat(0x34b04a, { roughness: 0.35 }), tube = (r, h, y, m) => {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28), m);
    t.position.y = y;
    return t;
  };
  const lip = tube(s * 0.47, s * 0.18, s * 0.56, mat(PIPE_LIP_GREEN, { roughness: 0.35 }));
  g.add(tube(s * 0.38, s * 0.5, s * 0.25, green), lip);
  g.userData.lip = lip;   // (its rim: white or red when hovered)
  g.add(tube(s * MOUTH, s * 0.02, s * PIPE_TOP, new THREE.MeshBasicMaterial({ color: 0x0d2a12 })), shadow(s * 0.5));
  return g;
}
const BALL = 0.6;   // a bomb's radius, in steps (an item's bubble as big)
// a bomb: the bomb token's drawing grown to BALL, standing on the ground, a spark burning on its fuse: a white-hot
// core, an orange glow, sparks shooting out (redrawn as it burns: burn)
const FUSE_BITS = 12;   // (the fuse's tube in so many pieces: it shortens by them)
function bombMesh(s) {
  const g = new THREE.Group(), body = TOKEN.bomb((s * BALL) / 0.15), { spark, rays } = sparkOf(s);
  body.position.y = s * (BALL + 0.03);
  // (its ball, collar and fuse see-through when needed: see-through while someone stands on its cell)
  const solid = [...new Set(body.children.map((m) => m.material))];
  for (const m of solid) m.transparent = true;
  body.add(spark);
  g.add(body, shadow(s * (BALL - 0.02)));
  g.userData = { ...body.userData, spark, rays, solid, bits: FUSE_BITS };
  return g;
}
// a fuse's spark, of a bomb's size at s: a white-hot core, an orange glow, rays shot out (burn); its glow a flat picture
// facing the camera, drawn its radius toward it (burn): never cutting through what the spark lies on (a bomb's ball)
function sparkOf(s) {
  const spark = new THREE.Group(), glowing = disc(0xff9a2a, BLOB, THREE.AdditiveBlending);
  glowing.scale.setScalar(s * 0.7);
  const rays = Array.from({ length: 7 }, () => {
    const ray = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.008, s * 0.012, s * 0.25).translate(0, s * 0.125, 0), new THREE.MeshBasicMaterial({ color: 0xffe27a }));
    spark.add(ray);
    return ray;
  });
  spark.add(ball(s * 0.06, new THREE.MeshBasicMaterial({ color: 0xfffbe0 })), glowing);
  spark.userData.glowing = glowing;
  return { spark, rays };
}
// the planet's own fuse, a bomb's as the planet is one: rooted on the pillar at midnight (the one nearest −ZERO), a rope
// rising from it square to the ground, then bent, a crook (a cubic Bézier: its last two points turned round its top by
// half its lean, then all of it, its tip pointing that way) swaying from the north (the way to NORTH) to the south and
// back (sway), its spark burning down it the round's time long (ROUND), a light round it lighting the night
function planetFuse() {
  const root = game.cells[game.root].center;
  const side = NORTH.clone().addScaledVector(root, -NORTH.dot(root)).normalize(), at = (h, k) => root.clone().multiplyScalar(R + s * h).addScaledVector(side, s * k);
  const bendOf = (lean) => {   // (up 5 steps, then 3 more turned half its lean, then 3 turned all of it: in steps)
    const [h, k] = [PILLAR_TOP + 5 + 3 * Math.cos(lean / 2), 3 * Math.sin(lean / 2)];
    return new THREE.CubicBezierCurve3(at(PILLAR_TOP, 0), at(PILLAR_TOP + 5, 0), at(h, k), at(h + 3 * Math.cos(lean), k + 3 * Math.sin(lean)));
  };
  const fuse = new THREE.Mesh(undefined, ROPE), { spark, rays } = sparkOf(s * 3);
  const g = new THREE.Group().add(fuse, spark);
  g.userData = { bendOf, fuse, spark, rays, bits: 360 };
  sway(g, 0);
  return g;
}
// the planet's fuse bent to its lean at time t, as in the wind: gusts (two waves added, 3 and 7.3 s, never in step),
// blowing it the same way again and again, the wind turning slowly from the north to the south and back (37 s), up to
// 180° (its tip down)
function sway(m, t) {
  const d = m.userData;
  const wave = (period) => Math.sin((2 * Math.PI * t) / period);
  const gust = ((1 + 0.6 * wave(3) + 0.4 * wave(7.3)) / 2) ** 2;   // (0 to 1: lulls and gusts)
  d.bend = d.bendOf(Math.PI * wave(37) * gust);
  d.fuse.geometry.dispose();
  d.fuse.geometry = fuseOf(d.bend, d.bits, s * 0.15);
}
// a fuse's rope along its curve, in so many pieces (it burns down by them), its thickness r: twisted, its stripes
// slanting round it (ROPE), a turn every 6 of its radii (its length along u, its way round along v)
const fuseOf = (bend, bits, r) => {
  const g = new THREE.TubeGeometry(bend, bits, r, 8), uv = g.attributes.uv, turns = bend.getLength() / (r * 6);
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * turns);
  return g;
};
// a rope's twist: light and dark stripes slanting at 45°, a stripe of each a turn (a helix once wrapped round a tube)
const ROPE = mat(0xffffff, { map: drawn((g, n) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % n < n / 2 ? '#c9a46a' : '#6b4a2a'; g.fillRect(i, j, 1, 1); } }, 16) });
// a bomb's fuse burnt down to its share left (1 dropped, 0 blowing): its pieces left drawn, the spark gliding down it
// (just at that share, over the last piece's end), sputtering, its rays shot out anew each frame
function burn(m, left) {
  const { bend, fuse, spark, rays, bits: all } = m.userData, bits = Math.max(1, Math.ceil(all * left));
  fuse.geometry.setDrawRange(0, bits * 8 * 6);   // (a piece: its 8 sides, 2 triangles each)
  spark.position.copy(bend.getPointAt(Math.max(left, 1 / all)));   // (by its length, as the tube is cut)
  const { glowing } = spark.userData;
  glowing.position.copy(spark.worldToLocal(camera.position.clone())).setLength(glowing.scale.x / 2);
  sputter(spark, rays);
}
// a spark sputtering: its size a little more or less, its rays shot out anew (each frame)
function sputter(spark, rays) {
  spark.scale.setScalar(0.7 + Math.random() * 0.6);
  for (const ray of rays) { ray.quaternion.random(); ray.scale.y = 0.3 + Math.random(); }
}
// a teardrop, round below and pointed above, its middle at its round part's centre
function teardrop(r, material) {
  const profile = [];
  for (let k = 0; k <= 16; k++) {
    const y = -1 + (2.6 * k) / 16;   // (-1 to 1.6: a half ball, then a point)
    profile.push(new THREE.Vector2(y < 0 ? Math.sqrt(1 - y * y) : (1 - y / 1.6) ** 1.4, y).multiplyScalar(r));
  }
  return new THREE.Mesh(new THREE.LatheGeometry(profile, 24), material);
}
const glow = (color, more) => mat(color, { emissive: color, emissiveIntensity: 0.5, roughness: 0.4, ...more });
// a flame: tall, three tongues leaning out round it (a flame from above too)
const FLAME_BODY = new THREE.Color(0xff7a1c), FLAME_TONGUE = new THREE.Color(0xff4a1c);
function flame(s) {
  const g = new THREE.Group(), red = glow(FLAME_TONGUE), body = teardrop(s * 0.12, glow(FLAME_BODY.clone()));
  body.position.y = -s * 0.08;
  body.scale.y = 1.4;
  g.add(body);
  for (let k = 0; k < 3; k++) {
    const tongue = teardrop(s * 0.06, red), turn = new THREE.Group();
    tongue.position.set(0, -s * 0.06, s * 0.1);
    tongue.rotation.x = 0.6;
    turn.rotation.y = (k * 2 * Math.PI) / 3;
    g.add(turn.add(tongue));
  }
  g.userData.body = body.material;   // (its colours, body and tongues, a bonus flame's to twinkle)
  g.userData.tongue = red;
  g.scale.set(1.2, 1, 1.2);   // (a fifth wider than its parts: filling its bubble)
  return g;
}
// a horizontal rod from a to b (x, y, z in steps), its radius r
function rod(s, a, b, r, material) {
  const from = new THREE.Vector3(...a).multiplyScalar(s), to = new THREE.Vector3(...b).multiplyScalar(s);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(s * r, s * r, from.distanceTo(to), 10), material);
  m.position.copy(from).lerp(to, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  return m;
}
// each item's token, about a third of a step high, its middle at 0, as the HUD shows it: a little bomb 💣 (one more),
// a flame 🔥 (a longer blast), a rabbit 🐇 (faster), a ladder 🪜 (crates climbed), a glove 🥊 (bombs pushed), a shield 🛡️
// (blasts harmless); the curse: a snail 🐌 (slower)
const TOKEN = {
  // (a dark ball 0.15 high round its middle, a short collar on its top, the fuse out of it, bending over to the side;
  // userData: the fuse's curve and its mesh, a bomb's to burn down)
  bomb(s) {
    const g = new THREE.Group(), dark = mat(0x262338, { roughness: 0.25, metalness: 0.2 }), collar = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.055, s * 0.055, s * 0.05, 16), dark);
    collar.position.y = s * 0.16;
    const bend = new THREE.QuadraticBezierCurve3(...[[0, 0.18, 0], [0, 0.27, 0], [-0.09, 0.28, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z).multiplyScalar(s)));
    const fuse = new THREE.Mesh(fuseOf(bend, FUSE_BITS, s * 0.018), ROPE);
    g.add(ball(s * 0.15, dark), collar, fuse);
    g.userData = { bend, fuse };
    return g;
  },
  fire: flame,
  // (a white rabbit sitting, facing +x: a round body, a head, two long ears pink inside, black eyes, a pink nose, a
  // fluffy tail)
  speed(s) {
    const g = new THREE.Group(), fur = mat(0xf7f4ef, { roughness: 0.9 }), pink = mat(0xff9fb5), ink = mat(0x1d1b2e, { roughness: 0.2 });
    const body = ball(s * 0.12, fur, -s * 0.03, -s * 0.08, 0), head = ball(s * 0.085, fur, s * 0.08, s * 0.03, 0);
    body.scale.set(1.15, 0.95, 0.95);
    g.add(body, head, ball(s * 0.045, fur, -s * 0.15, -s * 0.06, 0), ball(s * 0.015, pink, s * 0.165, s * 0.025, 0));
    for (const z of [-1, 1]) {
      const ear = ball(s * 0.035, fur, s * 0.06, s * 0.16, z * s * 0.035), inner = ball(s * 0.022, pink, s * 0.07, s * 0.16, z * s * 0.035);
      ear.scale.set(0.9, 3, 0.6); inner.scale.set(0.6, 2.6, 0.5);
      ear.rotation.z = inner.rotation.z = -0.25;
      g.add(ear, inner, ball(s * 0.016, ink, s * 0.14, s * 0.05, z * s * 0.045));
    }
    return g;
  },
  // (a red fist, its thumb, a white cuff)
  punch(s) {
    const g = new THREE.Group(), red = mat(0xe8322e, { roughness: 0.35 }), fist = ball(s * 0.14, red, s * 0.03, 0, 0), thumb = ball(s * 0.06, red, s * 0.02, -s * 0.02, s * 0.12);
    fist.scale.set(1.15, 0.95, 1);
    thumb.scale.set(1.6, 0.8, 0.8);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.09, s * 0.1, s * 0.1, 20), mat(0xffffff));
    cuff.rotation.z = Math.PI / 2;
    cuff.position.x = -s * 0.15;
    return g.add(fist, thumb, cuff);
  },
  // (a heater shield: flat on top, curved down to a point, silver, a blue face on each side, a little thick)
  shield(s) {
    s *= 1.1;   // (filling its bubble)
    const outline = (k) => {
      const sh = new THREE.Shape(), w = 0.14 * k, top = 0.15 * k, tip = -0.19 * k;
      sh.moveTo(-w * s, top * s);
      sh.lineTo(w * s, top * s);
      sh.quadraticCurveTo(w * s, tip * 0.3 * s, 0, tip * s);
      sh.quadraticCurveTo(-w * s, tip * 0.3 * s, -w * s, top * s);
      return sh;
    };
    const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(outline(1), { depth: s * 0.04, bevelSize: s * 0.012, bevelThickness: s * 0.012, bevelSegments: 2 }), mat(0xd7dde8, { roughness: 0.25, metalness: 0.6 }));
    const face = new THREE.Mesh(new THREE.ExtrudeGeometry(outline(0.75), { depth: s * 0.02, bevelEnabled: false }), mat(0x2f6fe0, { roughness: 0.35 })), back = face.clone();
    rim.position.z = -s * 0.02;
    face.position.z = s * 0.03;
    back.position.z = -s * 0.05;   // (as far behind)
    return new THREE.Group().add(rim, face, back).rotateY(Math.PI / 2);   // (its face to +x, as the others face)
  },
  // (two wooden rails, four rungs)
  climb(s) {
    s *= 1.6;   // (filling its bubble)
    const g = new THREE.Group(), wood = mat(0xd9a265, { roughness: 0.8 });
    for (const x of [-0.08, 0.08]) g.add(rod(s, [x, -0.2, 0], [x, 0.2, 0], 0.02, wood));
    for (const y of [-0.13, -0.045, 0.045, 0.13]) g.add(rod(s, [-0.08, y, 0], [0.08, y, 0], 0.015, wood));
    return g;
  },
  // (a grey-green body, a round shell its spiral raised on its side, two eye stalks)
  slow(s) {
    const g = new THREE.Group(), skin = mat(0x9fb08a), shell = ball(s * 0.12, mat(0xc98a4e), -s * 0.02, s * 0.03, 0), foot = ball(s * 0.07, skin, s * 0.02, -s * 0.09, 0);
    foot.scale.set(2.2, 0.55, 1);
    const spiral = new THREE.Mesh(new THREE.TorusGeometry(s * 0.065, s * 0.018, 8, 24), mat(0x8a5a2b));
    spiral.position.set(-s * 0.02, s * 0.03, s * 0.11);
    g.add(foot, shell, spiral);
    for (const z of [-0.03, 0.03]) g.add(rod(s, [0.14, -0.05, z], [0.18, 0.08, z * 1.6], 0.01, skin), ball(s * 0.022, mat(0x1d1b2e), s * 0.18, s * 0.09, s * z * 1.6));
    return g;
  },
};
// an item: its token in a bubble of its colour as big as a bomb (userData.gem: the two, floating and turning)
function itemMesh(kind, s) {
  const gem = new THREE.Group(), g = new THREE.Group();
  const token = TOKEN[kind]((s * BALL) / 0.3);   // (the tokens drawn for a bubble of 0.3 step)
  if (['climb', 'bomb', 'punch'].includes(kind)) token.rotation.z = 0.25;   // (leaning a little: turning, it sways)
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(s * BALL, 32, 20), mat(ITEM_COLOR[kind], { emissive: ITEM_COLOR[kind], emissiveIntensity: 0.3, roughness: 0.1, transparent: true, opacity: CURSES.includes(kind) ? CURSED : 0.35, depthWrite: false }));
  gem.add(bubble, token);
  g.add(gem, shadow(s * (BALL - 0.02)));
  g.userData = { gem, token, bubble, kind };
  return g;
}

// an object at a point of the unit sphere, standing on it (its y the sphere's normal), facing face (its z)
const basis = new THREE.Matrix4();
function stand(obj, p, face, lift = 0) {
  const n = p.clone().normalize(), z = face.clone().addScaledVector(n, -face.dot(n)).normalize(), x = n.clone().cross(z);
  obj.quaternion.setFromRotationMatrix(basis.makeBasis(x, n, z));
  obj.position.copy(n).multiplyScalar(R + lift);
}

// a walker or a bomb through a pipe (warp { from, t }, cell: the far pipe's), slim: its width squeezed to the pipe's
// inside: where it stands, how high above the ground, how tall and wide, seen or not: down the pipe squeezed, hidden
// across, springing out of the other as wide again once half out
function piped(warp, cell, slim) {
  const w = warp.t, { cells } = game;
  if (w < SINK) {
    const k = w / SINK;
    return { at: cells[warp.from].center, lift: s * PIPE_TOP - k * k * s * 1.4, tall: 1, wide: 1 + (slim - 1) * THREE.MathUtils.smoothstep(k, 0, 0.4), seen: true };
  }
  const k = Math.max(0, (w - SINK - TRAVEL) / RISE), back = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;   // (an ease out, past its end and back)
  return { at: cells[cell].center, lift: -s * 0.8 + (s * PIPE_TOP + s * 0.8) * back, tall: 1 + 0.3 * Math.sin(k * Math.PI), wide: slim + (1 - slim) * THREE.MathUtils.smoothstep(k, 0.5, 1), seen: w > SINK + TRAVEL };
}

// ── blasts: fire and smoke particles running along the lines, wood chips, a flash, a shake ──
const BLAST_FRONT = 0.035;   // a blast's front: seconds per cell, from the bomb out
// a soft blob's opacity (GLSL), r from its middle (0) to its rim (1): full at its middle, 85 % halfway, clear at its rim:
// each particle's shape, a spark's glow's
const BLOB = 'max(0.0, r < 0.5 ? 1.0 - 0.3 * r : 1.7 * (1.0 - r))';
// a disc of colour facing the camera, its opacity by falloff (GLSL: r from its middle, 0, to its rim, 1), worked out by
// the GPU at each pixel: no picture (a browser's gradient dithered on an iPad, spotted once stretched; blurred near);
// its size its scale, as a sprite's
function disc(color, falloff, blending = THREE.NormalBlending) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color).convertLinearToSRGB() } }, transparent: true, depthWrite: false, blending,
    vertexShader: `varying vec2 at;
      void main() { at = position.xy * 2.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 color; varying vec2 at;
      void main() { float r = length(at); gl_FragColor = vec4(color, ${falloff}); }`,   // (its colour given as seen on screen: no conversion)
  }));
  m.frustumCulled = false;
  return m;
}
// a pool of particles drawn as points, laid over what is behind, worked out by the GPU: each written once as it is born
// (where, how fast, when, how long, how big from and to) in a ring of PARTICLES; then, at any time, where it is (its
// speed slowed by e^(−3t): it has gone (1 − e^(−3t)) / 3 of it), how big and its colour (tint, GLSL: f, its age over its
// life, to [r, g, b, a]); one not born yet or burnt out, not drawn
const PARTICLES = 1 << 15;
function pool(order, tint) {
  const geo = new THREE.BufferGeometry();
  for (const [name, n] of [['position', 3], ['v', 3], ['time', 2], ['size', 2]]) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(PARTICLES * n), n));
  const material = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 1 }, now: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 v; attribute vec2 time, size; uniform float scale, now; varying float f;
      void main() {
        float t = now - time.x;
        f = t / time.y;
        vec4 mv = modelViewMatrix * vec4(position + v * (1.0 - exp(-3.0 * t)) / 3.0, 1.0);
        gl_PointSize = mix(size.x, size.y, f) * scale / -mv.z;
        gl_Position = t < 0.0 || t >= time.y ? vec4(0.0, 0.0, -2.0, 1.0) : projectionMatrix * mv; }`,   // (unborn or burnt out: out of sight)
    fragmentShader: `varying float f;
      void main() { vec4 tint = ${tint}; float r = length(gl_PointCoord * 2.0 - 1.0); gl_FragColor = vec4(tint.rgb, tint.a * ${BLOB}); }`,   // (tints given as seen on screen: no conversion)
  });
  const points = new THREE.Points(geo, material), at = geo.attributes;
  points.frustumCulled = false; points.renderOrder = order;
  scene.add(points);
  let now = 0, next = 0, from = 0, to = 0;   // (the pool's clock; the next place in the ring; the places written since the last frame)
  // a particle born in wait s: where, how fast, how long, how big from and to
  function add(p, v, life, [a, b], wait = 0) {
    at.position.setXYZ(next, p.x, p.y, p.z); at.v.setXYZ(next, v.x, v.y, v.z); at.time.setXY(next, now + wait, life); at.size.setXY(next, a, b);
    from = Math.min(from, next); to = Math.max(to, next + 1);
    next = (next + 1) % PARTICLES;
  }
  // the clock on; the places written sent to the GPU
  function update(dt) {
    material.uniforms.now.value = now += dt;
    if (from >= to) return;
    for (const a of Object.values(at)) { a.clearUpdateRanges(); a.addUpdateRange(from * a.itemSize, (to - from) * a.itemSize); a.needsUpdate = true; }
    [from, to] = [PARTICLES, 0];
  }
  // none left (another board): each burnt out
  function clear() {
    at.time.array.fill(0);
    [from, to] = [0, PARTICLES];
  }
  return { material, add, update, clear };
}
// fire: white-hot, then orange, then red, fading; lemon (the planet's heart's jets): white-hot, then lemon yellow as the
// hot inside, then light orange, fading; smoke: grey, thin; ash: dark, thick
const fire = pool(3, `vec4(f < 0.3 ? mix(vec3(1.0, 0.85, 0.3), vec3(1.0, 0.38, 0.05), f / 0.3) : mix(vec3(1.0, 0.38, 0.05), vec3(0.8, 0.08, 0.02), (f - 0.3) / 0.7), pow(1.0 - f, 1.2))`);
const lemon = pool(3, `vec4(f < 0.3 ? mix(vec3(1.0, 1.0, 0.85), vec3(1.0, 0.95, 0.25), f / 0.3) : mix(vec3(1.0, 0.95, 0.25), vec3(1.0, 0.6, 0.1), (f - 0.3) / 0.7), pow(1.0 - f, 1.2))`);
const smoke = pool(2, 'vec4(0.62, 0.6, 0.64, 0.22 * min(1.0, f * 4.0) * (1.0 - f))'), ash = pool(2, 'vec4(0.2, 0.18, 0.18, 0.7 * min(1.0, f * 6.0) * (1.0 - f))');
const pools = [fire, lemon, smoke, ash];
const jitter = (k) => new THREE.Vector3().randomDirection().multiplyScalar(k);
// a fire particle (into flames, a pool) at u along a line's points in space (0 its start, i its i-th point: a bomb's on
// the ground, the planet's heart's through it), flying out along it and up; now and then, as it burns out, a puff of
// smoke where it is, rising
function spark(pts, u, big = 1, flames = fire) {
  const i = Math.min(Math.floor(u), pts.length - 2), at = pts[i].clone().lerp(pts[i + 1], u - i), out = pts[i + 1].clone().sub(pts[i]).normalize();
  const p = at.clone().add(jitter(s * 0.15)), v = out.multiplyScalar(s * 1.2).addScaledVector(at.normalize(), s * 0.8).add(jitter(s * 0.5)), life = 0.3 + Math.random() * 0.25;
  flames.add(p, v, life, [s * big, s * 1.7 * big]);
  if (Math.random() > 0.12) return;
  const end = p.addScaledVector(v, (1 - Math.exp(-3 * life)) / 3);
  smoke.add(end, end.clone().normalize().multiplyScalar(s * 1.4).add(jitter(s * 0.3)), 0.8 + Math.random() * 0.6, [s * 0.8, s * 1.9], life);
}
// a walker gone at q: a puff of dark smoke swelling out of it, a few sparks up
const CHARRED = new THREE.Color(0x1d1714);
function puff(q) {
  for (let k = 0; k < 24; k++) ash.add(q.clone().add(jitter(s * 0.25)), q.clone().normalize().multiplyScalar(s * 0.8).add(jitter(s * 1.6)), 0.7 + Math.random() * 0.6, [s * 0.7, s * 2]);
  for (let k = 0; k < 10; k++) spark([q, q.clone().multiplyScalar(1.1)], Math.random(), 0.6);
}
// a blast's emitter: each line's points (its bomb, its cells, half a cell past the last), how far its fire has run
const emitters = new Map();
function emit({ lines, reach, flames }, age, dt) {   // (age: since the blast began; flames: its pool, fire by default)
  const front = age / BLAST_FRONT;
  if (age < dt * 1.5) for (let k = 0; k < 14; k++) spark(lines[0], Math.random() * 0.3, 1.3, flames);   // (the bomb's own burst)
  lines.forEach((pts, i) => {
    const end = Math.min(front, pts.length - 1), lit = reach[i];
    for (let k = Math.ceil((end - lit) * 16); k > 0; k--) spark(pts, lit + Math.random() * (end - lit), 1, flames);   // (the front, dense)
    if (age < FLAME * 0.7) for (let k = Math.floor(end * dt * 60 + Math.random()); k > 0; k--) spark(pts, Math.random() * end, 1, flames);   // (kept burning)
    reach[i] = end;
  });
}
// a blast's scorch: on each of its cells, flat on the ground, dark scratches broken at random, laid the way the blast
// went through it (its bomb's cell: three ways crossed, a star); fading
const SCORCH = 8;   // its seconds
const SCRATCHES = drawn((g, n) => {
  g.strokeStyle = 'rgba(40, 26, 14, 0.8)';
  g.lineCap = 'round';
  for (let k = 0; k < 16; k++) {
    const y = n * (0.5 + 0.4 * (Math.random() + Math.random() - 1));   // (more near the middle)
    g.lineWidth = 2 + Math.random() * 5;
    for (let x = Math.random() * 40; x < n; x += 20 + Math.random() * 60) {
      const run = 10 + Math.random() * 50;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + run, y + (Math.random() - 0.5) * 4); g.stroke();
      x += run;
    }
  }
});
const SCORCHED = new THREE.MeshBasicMaterial({ map: SCRATCHES, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
const scorches = [];
function scorch(b) {
  const { cells } = game, pos = [], uv = [];
  // (a cell's top, as the ground's, its texture a step across, along the way)
  const lay = (cell, way) => {
    const k = cell.center, along = way.clone().addScaledVector(k, -way.dot(k)).normalize(), across = k.clone().cross(along), shift = Math.random();
    const put = (v) => { pos.push(...v.clone().multiplyScalar(R).toArray()); const d = v.clone().sub(k).multiplyScalar(R / s); uv.push(d.dot(along) + shift, d.dot(across) + 0.5); };
    cell.corners.forEach((v, i) => [k, v, cell.corners[(i + 1) % cell.corners.length]].forEach(put));
  };
  const home = cells[b.cell];
  [0, 1, 2].forEach((i) => lay(home, cells[home.nb[i]].center.clone().sub(home.center)));
  for (const line of b.lines) line.forEach((id, i) => lay(cells[id], cells[id].center.clone().sub(cells[i ? line[i - 1] : b.cell].center)));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(geo, SCORCHED.clone());
  world.add(m);
  scorches.push({ m, age: 0, cells: [b.cell, ...b.lines.flat()] });
}
function fade(dt) {
  for (const c of [...scorches]) {
    if ((c.age += dt / SCORCH) >= 1 || c.cells.some(gone)) { world.remove(c.m); scorches.splice(scorches.indexOf(c), 1); continue; }   // (or a cell of its blown off)
    c.m.material.opacity = 1 - c.age;
  }
}
// how near a cell is to you: 1 where you stand, 0 from far steps away and beyond
function nearness(cell, far) {
  return Math.max(0, 1 - (R * cell.center.angleTo(buddies[seen].g.position)) / (s * far));
}
// a blast begins: its lines' points, its scorch, a flash on its cell, the camera shaken the more the nearer you are
function boom(b) {
  const { cells } = game, c = cells[b.cell];
  // (a line's fire from the bomb to its last cell's middle, wherever it stopped, its sparks flying on to its edge; a
  // line stopped at once by a pillar: none; its fire a little over the ground)
  const lines = b.lines.filter((line) => line.length).map((line) => [b.cell, ...line].map((id) => cells[id].center.clone().multiplyScalar(R + s * 0.35)));
  emitters.set(b, { lines, reach: lines.map(() => 0) });
  scorch(b);
  flash.position.copy(c.center).multiplyScalar(R + s);
  flash.distance = s * 5;
  flash.intensity = 4;
  view.shake = Math.min(1, view.shake + nearness(c, 7));
  sound.boom(nearness(c, 14));
}
const flash = new THREE.PointLight(0xffb060, 0, 1, 0);   // (no fall with distance: a soft edge at its distance)
scene.add(flash);
// a crate blown: its planks, a piece of four side by side off each side at a height drawn, blown straight up, spinning,
// falling back, fading out as it falls (its size kept)
const PLANK = new THREE.MeshStandardMaterial({ map: WOOD, roughness: 0.9, transparent: true }), GRAVITY = 28;   // (steps per s²)
const chips = [];
function splinter(cell) {
  cell.corners.forEach((v, i) => {
    const w = cell.corners[(i + 1) % cell.corners.length], side = v.clone().add(w).normalize(), m = new THREE.Group();
    const look = PLANK.clone(), up = 8 + Math.random() * 3;
    for (const x of [-1.5, -0.5, 0.5, 1.5]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(s * 0.12, s * 0.05, s * 0.5), look);
      plank.position.x = x * s * 0.13;
      m.add(plank);
    }
    stand(m, side, w.clone().sub(v), s * (0.1 + Math.random() * 0.45));
    world.add(m);
    const out = side.clone().sub(cell.center).normalize();
    // (top: its seconds to rise, as many to fall back)
    chips.push({ m, look, v: out.multiplyScalar(s * (0.3 + Math.random() * 0.4)).addScaledVector(cell.center, s * up), spin: jitter(10), age: 0, top: up / GRAVITY });
  });
}
function fall(dt) {
  for (const c of [...chips]) {
    if ((c.age += dt) > 2 * c.top) { world.remove(c.m); chips.splice(chips.indexOf(c), 1); continue; }
    c.look.opacity = Math.min(1, 2 - c.age / c.top);   // (1 rising, down to 0 falling)
    c.v.addScaledVector(c.m.position.clone().normalize(), -s * GRAVITY * dt);
    c.m.position.addScaledVector(c.v, dt);
    c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
  }
}

// a power wearing off (climb, shield; its seconds left): 1 as it starts, e times more every 4.8 s, e^2.5 as it ends (the
// shield's sweep and the ladder's blinking that fast)
const wearing = (left) => Math.exp(2.5 * (1 - (left ?? 0) / POWER_SECONDS));
// a player's buddy drawn, facing a neighbour of its cell
export function addBuddy(p) {
  const { cells } = game, g = buddy(p.color, s * BUDDY), nb = cells[cells[p.cell].nb[0]].center;
  // (shielded: a bluish bubble round it, as an item's; a lune of light, a slice of the sphere
  // between two meridians, sweeping round it)
  const aura = new THREE.Mesh(new THREE.SphereGeometry(s * BUDDY * 0.62, 32, 20), mat(ITEM_COLOR.shield, { emissive: ITEM_COLOR.shield, emissiveIntensity: 0.3, roughness: 0.1, transparent: true, opacity: 0.3, depthWrite: false }));
  aura.userData.lune = new THREE.Mesh(new THREE.SphereGeometry(s * BUDDY * 0.63, 12, 20, 0, 0.7), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  aura.add(aura.userData.lune);
  world.add(g, aura);   // (beside it, not on it: turned as the camera, its sweep its own as the walker turns)
  // (climbing crates: the ladder's token held before it, as big as in its bubble, its foot on the ground, leaning ahead as
  // steep as a step up, CRATE_TOP high over STEP_UP_SPAN, its rails grazing its body)
  const k = (s * BALL) / 0.3, ladder = new THREE.Group().add(TOKEN.climb(k));
  ladder.children[0].position.y = k * 0.2;   // (its foot on the ground)
  ladder.position.z = s * 0.34;
  ladder.rotation.x = Math.atan2(STEP_UP_SPAN, CRATE_TOP);
  ladder.userData.wood = Object.assign(ladder.children[0].children[0].material, { transparent: true });   // (its rails' and rungs' one wood: fading)
  g.add(ladder);
  buddies.push({ g, aura, ladder, face: nb.clone().sub(cells[p.cell].center), gone: 0, stride: 0 });
}
// one of each item laid round you, on the free cells nearest (&items, debug.js)
export function layItems() {
  const { cells, wall } = game, mine = cells[game.players[seat].cell];
  const near = cells.filter((c) => !wall[c.id] && !c.pent && c !== mine).sort((a, b) => b.center.dot(mine.center) - a.center.dot(mine.center));
  ITEMS.forEach((kind, i) => { game.item[near[i].id] = kind; });
}

// ── a game ───────────────────────────────────────────────────
export let game;   // (debug.js reads it)
let showcase = query.has('items');   // (&items: one of each item round you, the link's game only)
export let seat = 0;   // (yours among the players: online, the room's seat you took; debug.js reads it)
let seen = 0;   // the walker the camera follows, heard round: yours, or another, its name clicked in the HUD (follow)
export let view;      // (the camera's way, the cell clicked: debug.js's autoplay clicks)
export let s, buddies;   // (a step's length, the walkers drawn: debug.js's marks)
export let wick;   // (the planet's fuse)
let world, crates, crateMeshes, items, bombs, pipes, lake, doomed, launched;   // (crates: each crate's vertices in crateMeshes, its
// sides' and its top's; doomed: the cells in the order they blow off, launched of them)
export let fireLight;   // (the planet's fire's light, the fuse's then its heart's: debug.js's light switch)
// a game from its seed; online, the room's people and its walls and items as they are (a game going on)
export function newGame(seed, people = peopleOf(F), board) {   // (debug.js: a board bared)
  history.replaceState(null, '', ROOM ? `?room=${ROOM}&f=${F}${room.watching ? '&watch' : ''}` : `?f=${F}&seed=${seed}${showcase ? '&items' : ''}`);
  game = makeGame(F, seed, people);
  if (board) { Object.assign(game.wall, board.wall); Object.assign(game.item, board.item); }
  drawBoard();
  seen = seat;
  home = true;   // (the view back on you, as a double click off the planet)
}
// the globe's lands, each: its ground (shade: how its cells' lightness varies), its walls' sides (a tint over their
// bricks), their caps' rim and frame, its crates' sides, snow on the walls' and crates' tops (top) or none
const BIOMES = {
  grass: { ground: 0x8fd16a, shade: 1, wall: 0xffffff, rim: 0x4b505e, frame: 0xc9d0de, crate: 0xffffff },
  snow: { ground: 0xeef4ff, shade: -1 / 3, wall: 0xb4ccff, rim: 0x4b505e, frame: 0xc9d0de, crate: 0xb4ccff, top: 0xeef4ff },   // (frosted sides)
  sand: { ground: 0xe8c98a, shade: 1 / 2, wall: 0xf2d39a, rim: 0x6b5532, frame: 0xe2cc98, crate: 0xffffff },   // (sandstone)
  lake: { ground: 0x3f9fe0, shade: 1 / 2 },   // (game.js's lake: its water LAKE_DIP under the ground)
};
const LAKE_DIP = 0.2;   // the lake's water under the ground, in steps
// a cell's land: game.js's lake, else by its latitude from NORTH (square to ZERO: each pole half in the day, half in
// the night): snow round the poles, sand round the equator, grass between; each edge put off a little cell by cell,
// not a circle
function biome(c) {
  const lat = Math.abs(c.center.dot(NORTH)), off = 0.04 * ((c.id * 7919) % 5);
  return BIOMES[game.wall[c.id] === 'lake' ? 'lake' : lat > 0.78 + off ? 'snow' : lat < 0.1 + off / 2 ? 'sand' : 'grass'];
}
// a cell's column: its ground (the lake's into water), and its pillar and cap if it has one, laid into the bags given
function column(c, ground, pillars, caps, water = ground) {
  const land = biome(c);
  prism(game.wall[c.id] === 'lake' ? water : ground, c, R - s, R - (game.wall[c.id] === 'lake' ? s * LAKE_DIP : 0), new THREE.Color(land.ground).offsetHSL(0, 0, 0.03 * ((c.id * 7919) % 5) * land.shade));
  if (game.wall[c.id] !== 'pillar') return;
  prism(pillars, c, R, R + s * PILLAR_TOP, land.wall);
  rimmed(caps, c, R + s * PILLAR_TOP, s * 0.04, land.rim, land.frame);   // (a stone cap)
  if (land.top) band(caps, c, R + s * PILLAR_TOP, BELT, 0, land.top);
}
// the lake's ripples: each of its triangles lighter or darker as a wave rolls over it along NORTH, its crests two steps
// apart, one every 2 s (its colours from its own, each frame)
function ripple(time) {
  const color = lake.geometry.attributes.color, at = lake.geometry.attributes.position.array, base = lake.userData.base;
  for (let i = 0; i < at.length; i += 9) {   // (a triangle: its 3 corners' x, y, z)
    const along = [0, 1, 2].reduce((sum, k) => sum + NORTH.x * at[i + k * 3] + NORTH.y * at[i + k * 3 + 1] + NORTH.z * at[i + k * 3 + 2], 0) / 3;
    const shade = 1 + 0.08 * Math.sin((along * Math.PI) / s - time * Math.PI);
    for (let j = i; j < i + 9; j++) color.array[j] = base[j] * shade;
  }
  color.needsUpdate = true;
}
// the planet's core's radius; its corona's rim, in core radii: full against the core, fading out along an S to its rim
const CORE_RADIUS = R * 0.3, CORONA_RIM = 5 / 3;
const LEMON = 0xfff240, BLAZE = 0xff5a00;   // (the heart's lemon, as its jets'; its light's on the inside, the crust lit bright orange)
// the planet blowing off, its fuse burnt out (game.js's doom): each cell at its doom shot out into space, faster and
// faster, tumbling, with what stands on it (the board's own by the GPU, blowable; a pipe, an item: carry); the planet's
// fuse gone, its heart lit, seen as it opens (heart: drawn with the board, its core, its corona, its light off till
// then); a blast under each cell as it goes (shoot)
function blow(dt) {
  BLOWN.value = game.time;
  const burning = game.time < ROUND;
  wick.visible = burning;
  // (the planet's fire's light: the fuse's spark's, its glow on the ground under it, from up to 8 steps above it; then
  // its heart's, on the inside: one light, never another added nor taken away, which would make every material anew)
  fireLight.position.copy(burning ? wick.userData.spark.position : new THREE.Vector3());
  Object.assign(fireLight, burning ? { intensity: 6, distance: s * 16 } : { intensity: 8, distance: R * 3 });
  fireLight.color.set(burning ? 0xffa040 : BLAZE);
  for (; launched < doomed.length && gone(doomed[launched]); launched++) {   // (as it goes, a blast under it from the core out, past it)
    const home = game.cells[doomed[launched]].center;
    shots.push({ age: 0, lines: [Array.from({ length: 10 }, (_, k) => home.clone().multiplyScalar(CORE_RADIUS + (R - CORE_RADIUS + s * 4) * (k / 9)))], reach: [0], flames: lemon });
  }
  shoot(dt);
  for (const [c, m] of [...pipes, ...items]) if (gone(c)) carry(m, c);
  for (const m of marks) if (m.userData.cells.some(gone)) mark(m, m.userData.cells, ...m.userData.band);   // (a mark: off the cells gone)
}
// the planet's heart, drawn with the board, inside it: an orange core at its middle, unlit, cell by cell a little
// lighter or darker as the ground; a corona round it, orange over the hot inside, from the core (1) to its rim,
// 1 − smoothstep; the planet's fire's light (blow); each pipe's tube on down to the middle, meeting its twin's there, on
// the far side
function drawHeart() {
  const core = bag();
  for (const c of game.cells) prism(core, c, 0, CORE_RADIUS, new THREE.Color(LEMON).offsetHSL(0, 0, -0.03 * ((c.id * 7919) % 5)));
  const corona = disc(LEMON, `1.0 - smoothstep(1.0, ${CORONA_RIM}, r * ${CORONA_RIM})`);   // (r * CORONA_RIM: in core radii)
  corona.scale.setScalar(2 * CORONA_RIM * CORE_RADIUS);
  fireLight = new THREE.PointLight(0xffa040, 6, s * 16, 0);
  world.add(meshOf(core, new THREE.MeshBasicMaterial({ vertexColors: true })), corona, fireLight);
  for (const m of pipes.values()) m.add(new THREE.Mesh(new THREE.CylinderGeometry(s * 0.38, s * 0.38, R, 28), m.children[0].material).translateY(-R / 2));
}
// an object standing on cell c carried off with it past its doom, as blowable carries the board: turned round the cell's
// ground's middle about its axis, shot out (from where it stood, kept the first time)
function carry(m, c) {
  const u = game.time - game.doom[c], home = game.cells[c].center, middle = home.clone().multiplyScalar(R);
  const turn = new THREE.Quaternion().setFromAxisAngle(axes[c], SPIN * u);
  m.userData.stood ??= { at: m.position.clone(), facing: m.quaternion.clone() };
  m.position.copy(m.userData.stood.at).sub(middle).applyQuaternion(turn).add(middle).addScaledVector(home, flight(c));
  m.quaternion.copy(turn).multiply(m.userData.stood.facing);
}
// the planet's heart's blasts, one under each cell as it goes (blow): each a bomb's line of fire, cut in 9, its front
// there in 9 of a blast's front's steps, as it is long
const shots = [];
function shoot(dt) {
  for (const b of [...shots]) {
    if ((b.age += dt) < FLAME) emit(b, b.age, dt);
    else shots.splice(shots.indexOf(b), 1);
  }
}
// a cell blown off (past its doom): gone for everything drawn on it, the mouse, the marks, the scorches, the bombs, the items
const gone = (c) => game.time >= game.doom[c];
// how far a cell is shot out at the time, past its doom (0, then on and on faster: as blowable shoots it)
const flight = (c) => FLOWN.value * Math.max(0, game.time - game.doom[c]) ** 2;
// the board drawn as the game has it: its ground, walls, pipes, crates, its walkers at their places (debug.js: again,
// once emptied)
export function drawBoard() {
  if (world) scene.remove(world);
  const { cells, wall } = game;
  s = R * cells[0].center.distanceTo(cells[cells[0].nb[0]].center);   // a step, center to center
  FLOWN.value = s * FLIGHT;
  axes = cells.map(({ id }) => new THREE.Vector3(Math.sin(id + 1), Math.sin(2.7 * (id + 1)), Math.sin(5.3 * (id + 1))).normalize());   // (drawn by its id)
  world = new THREE.Group();
  scene.add(world);
  const ground = bag(), pillars = bag(), caps = bag(), water = bag();
  for (const c of cells) column(c, ground, pillars, caps, water);
  lake = meshOf(water, SOLID);
  lake.userData.base = Float32Array.from(water.col);   // (its own colours, rippled each frame)
  world.add(meshOf(ground, SOLID), lake, meshOf(pillars, BRICK), meshOf(caps, CAP));
  pipes = new Map();
  for (const c of cells) if (c.pent) { const m = pipeMesh(s); world.add(m); stand(m, c.center, c.corners[0]); pipes.set(c.id, m); }
  // (the crates in one mesh for their sides, one for their tops, each crate's vertices known (crates): a crate blown,
  // shrunk to nothing there)
  const sides = bag(), tops = bag();
  crates = new Map();
  for (const c of cells) {
    if (wall[c.id] !== 'crate') continue;
    const land = biome(c), from = [sides.ids.length, tops.ids.length];
    prism(sides, c, R, R + s * CRATE_TOP, land.crate);
    rimmed(tops, c, R + s * CRATE_TOP, s * 0.04, 0x5a3a1c, 0x8a5a2b);   // (a crate's darker rim)
    if (land.top) band(tops, c, R + s * CRATE_TOP, BELT, 0, land.top);
    crates.set(c.id, [[from[0], sides.ids.length], [from[1], tops.ids.length]]);
  }
  crateMeshes = [meshOf(sides, CRATE), meshOf(tops, CAP)];
  world.add(...crateMeshes);
  drawHeart();
  doomed = [...cells.keys()].sort((a, b) => game.doom[a] - game.doom[b]);
  launched = 0;
  world.add((wick = planetFuse()));
  items = new Map(); bombs = new Map(); emitters.clear(); shots.length = 0; chips.length = scorches.length = 0;
  for (const p of pools) p.clear();
  buddies = [];
  game.players.forEach(addBuddy);
  // the camera's forward, a tangent at your place: along one of your cell's lines, to its free cell most to the north
  const mine = cells[game.players[seat].cell], to = mine.nb.filter((n) => !wall[n]).reduce((a, b) => (cells[b].center.dot(NORTH) > cells[a].center.dot(NORTH) ? b : a));
  view = { fwd: cells[to].center.clone().sub(mine.center).normalize(), zoom: view?.zoom ?? 1, shake: 0, goal: -1 };   // (the zoom kept)
  buddies[seat].face.copy(view.fwd).negate();   // (yours facing you, its back to the north)
  marks.clear();   // (another board, its own pipes and bombs: the marks found anew)
  for (const m of [hover, ...aheads]) mark(m, []);
  // (?items: one of each item laid round you on the free cells nearest, to look at them)
  if (showcase) layItems();
  showcase = false;   // (the link's first game only: a new game is a plain one)
  banner.hidden = true;
}

// ── the keys: the arrows walk the line they point to on screen ──
const KEYS = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
const held = new Set();
addEventListener('keydown', (e) => {
  if (KEYS[e.code]) { held.add(e.code); mark(hover, []); back(); }   // (the keys: the mouse's mark away, back as it moves)
  else if (e.code === 'Space') { game.dropBomb(game.players[seat]); back(); }
  else if (e.code === 'KeyR') another();
  else if (e.code === 'Minus' || e.code === 'Equal') zoomBy(e.code === 'Minus' ? 0.25 : -0.25);
  else return;
  e.preventDefault();
});
addEventListener('keyup', (e) => held.delete(e.code));
// the mouse: a click on a cell, you walk there by the shortest way (if there is one; a key takes over); a right click
// drops a bomb
const pointer = new THREE.Raycaster(), hit = new THREE.Vector3();
// the cell under the pointer, -1 off the planet, known by construction (no triangle tried: 18 ms on an iPad): the ray
// met with the sphere of each height a top stands at, the highest first, the cell nearest that point if its top is
// there; none so: the ground's (a wall's side pointed at: the cell past it); a cell blown off: none
const TOPS = [PILLAR_TOP, PIPE_TOP, CRATE_TOP, 0, -LAKE_DIP];
function under(e) {
  pointer.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
  const { origin, direction } = pointer.ray, along = origin.dot(direction);
  let ground = -1;
  for (const h of TOPS) {
    const r = R + s * h, d = along * along - origin.lengthSq() + r * r;   // (the ray meets the sphere of radius r where d ≥ 0)
    if (d < 0) continue;
    hit.copy(origin).addScaledVector(direction, -along - Math.sqrt(d)).normalize();
    const c = game.cells.reduce((a, b) => (b.center.dot(hit) > a.center.dot(hit) ? b : a)).id;
    if (topOf(c) === h) return gone(c) ? -1 : c;
    if (h === 0) ground = c;
  }
  return ground >= 0 && !gone(ground) ? ground : -1;
}
// watching a room's game (no seat of yours: a walker followed); you play: not watching, alive
const watching = () => ROOM && mine < 0, playing = () => !watching() && game.players[seat].alive;
// a cell you can walk to (its hover rim white, a click on it taken; red: out of reach; not playing: none, a drag
// anywhere turning the planet)
const reachable = (c) => playing() && game.wayTo(game.players[seat], c) >= 0;
// the cell hovered: a glowing rim round its top, white if you can get there, red if not (found again when the mouse
// moves to another cell)
// (laid on the top, over its rim, as wide; drawn over it by a deeper depth offset than CAP's: raised, it slid off the edge)
// (a pipe: its own rim turned white or red)
const hover = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
hover.renderOrder = -1;   // (before the see-through things over it: the bubbles show on top)
scene.add(hover);
const lipOf = (c) => pipes.get(c)?.userData.lip.material.color;
// cells marked by mesh (the mouse's, the cells ahead's, a bomb's reach), in its colour and opacity: on each top (a
// pillar's, a crate's, the ground) a band from from to to of the way from its middle to its corners (a rim round it by
// default, inside the belt filled: 0), or, a pipe, its own lip in that colour (lips(), each frame); [] none
const marks = new Set();
function mark(mesh, list, from = 1, to = BELT) {
  const { cells } = game, out = bag();
  marks.add(mesh);
  mesh.userData.cells = list = list.filter((c) => !gone(c));
  mesh.userData.band = [from, to];
  for (const c of list) if (!cells[c].pent) band(out, cells[c], R + s * topOf(c), from, to, 0xffffff);
  mesh.geometry.dispose();
  mesh.geometry = meshOf(out, mesh.material).geometry;
  mesh.visible = out.pos.length > 0;
}
// the pipes' lips as the marks have them: green, mixed into the colour of each mark on it as it is seen through (its
// opacity now: a bomb's reach beating), the latest over the others
function lips() {
  for (const c of pipes.keys()) lipOf(c).set(PIPE_LIP_GREEN);
  for (const m of marks) for (const c of m.userData.cells) if (pipes.has(c)) lipOf(c).lerp(m.material.color, m.material.opacity);
}
export let looked = 0;   // (the last cell looked for under the pointer: its ms; debug.js's)
renderer.domElement.addEventListener('pointermove', (e) => {
  const t0 = performance.now(), c = playing() && !dragged && down.size < 2 ? under(e) : -1;   // (not playing, the planet dragged or pinched: no cell hovered, none looked for)
  looked = performance.now() - t0;
  if (c === (hover.userData.cells[0] ?? -1)) return;
  if (c >= 0) hover.material.color.set(reachable(c) ? 0xffffff : 0xff3b3b);
  renderer.domElement.classList.toggle('walk', c >= 0 && reachable(c));   // (the cursor: a finger to walk there, else the hand)
  mark(hover, c >= 0 ? [c] : []);
});
renderer.domElement.addEventListener('pointerleave', () => mark(hover, []));
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
// the view turned by hand, a drag off the planet or from a cell out of reach (its rim red), as a trackball: right, round the screen's up; down, round its right
// (turn: round the planet's middle, over the camera that follows you); back to none as you walk by the keys, or once as
// you click a cell or double click off the planet (with the zoom): a drag then yours again, even on your way
const turn = new THREE.Quaternion(), eye = new THREE.Vector3();   // (eye: the camera following you, before the turn)
let dragged = null, home = false;
// the pointers down on the planet (the mouse's, each finger), where each is: one, a press: on a cell you can walk to,
// the walk chosen as it is let go, where it is then (a finger slid there, its rim white, then lifted); else a drag
// turning the planet; two, a pinch zooming, by how much nearer or farther they are; a press joined by another finger,
// neither a walk nor a drag any more till all are lifted (a pinch's finger on a cell: no walk, the view not locked)
const down = new Map();
let walking = false, pinch = 0;
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button === 2) { game.dropBomb(game.players[seat]); return back(); }
  if (e.button) return;
  down.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
  renderer.domElement.setPointerCapture(e.pointerId);
  const c = down.size === 1 ? under(e) : -1;
  walking = c >= 0 && reachable(c);
  dragged = down.size === 1 && !walking ? { x: e.clientX, y: e.clientY } : null;
  renderer.domElement.classList.toggle('dragging', !!dragged);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!down.has(e.pointerId)) return;
  down.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
  if (down.size === 2) {
    const [a, b] = [...down.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (pinch) zoomBy(Math.log(pinch / d));
    pinch = d;
  } else if (dragged) {
    const by = (x, y, z, a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z).applyQuaternion(camera.quaternion), a);
    turn.premultiply(by(0, 1, 0, -(e.clientX - dragged.x) * 0.008).multiply(by(1, 0, 0, -(e.clientY - dragged.y) * 0.008)));
    dragged = { x: e.clientX, y: e.clientY };
    home = false;
  }
});
// (a pointer lifted: the last one, a press's walk, if it was one; cancelled by the browser: no walk)
const lift = (e, walk) => {
  if (!down.delete(e.pointerId)) return;
  pinch = 0;
  if (down.size) return;
  const c = walk && walking ? under(e) : -1;
  walking = false;
  dragged = null;
  renderer.domElement.classList.remove('dragging');
  if (c >= 0 && reachable(c)) { view.goal = c; home = true; back(); }   // (the view back on you, till a drag; a cell out of reach: nothing)
};
renderer.domElement.addEventListener('pointerup', (e) => lift(e, true));
renderer.domElement.addEventListener('pointercancel', (e) => lift(e, false));
renderer.domElement.addEventListener('dblclick', (e) => { if (under(e) < 0 || !playing()) { view.zoom = 1; home = true; back(); } });   // (off the planet, or anywhere not playing: the zoom and the view back as they start, on you if you play)
addEventListener('blur', () => held.clear());
// the zoom by a step k (out: more than 0), ×4 in to ×0.3 out: the wheel, the keys - and =
const zoomBy = (k) => { view.zoom = THREE.MathUtils.clamp(view.zoom * Math.exp(k), 0.25, 1 / 0.3); };
addEventListener('wheel', (e) => zoomBy(e.deltaY * 0.001), { passive: true });
// the touch pad: the stick walking as the arrow keys, a round bomb button; shown on a touch screen (debug.js: anyway)
const touch = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'touch' }));
let thumb = [0, 0];
stick(touch, (way) => { thumb = way; if (way[0] || way[1]) { mark(hover, []); back(); } });
pad(touch, '', 'Drop a bomb', () => { game.dropBomb(game.players[seat]); back(); });   // (its ring a bomb's ball, its neck drawn on it: index.html)
export const showTouch = (on) => { touch.hidden = !on; };
showTouch(matchMedia('(pointer: coarse)').matches);

// the camera's way ahead as it will be with you on cell: carried there along the sphere from where you are (from, by
// default your walker as drawn), as the camera carries it as you go (the walk's and the cells ahead's alike)
function fwdAt(cell, from = buddies[seat].g.position.clone().normalize(), fwd = view.fwd) {
  return fwd.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(from, game.cells[cell].center));
}
// the keys' way on screen (x, y: −1, 0 or 1 each, the arrows held), on the ground at cell, the camera's way ahead fwd
function wayOn(cell, x, y, fwd) {
  const here = game.cells[cell].center, right = fwd.clone().cross(here).normalize(), way = fwd.clone().multiplyScalar(y).addScaledVector(right, x);
  return way.addScaledVector(here, -way.dot(here)).normalize();
}
// how far the way out of cell through its edge k leads the keys' way x, y (its cosine): the way square to the edge,
// through its middle, into the neighbour (the corners turn round the cell anticlockwise seen from outside,
// hexsphere.js: the way out on the edge's right)
function alongEdge(cell, k, x, y, fwd) {
  const c = game.cells[cell], a = c.corners[k], b = c.corners[(k + 1) % c.corners.length];
  return b.clone().sub(a).cross(c.center).normalize().dot(wayOn(cell, x, y, fwd));
}
// the cell the keys x, y take p to next: standing, its step from its cell; on the way, the cell it heads to while they
// stay the same as when it was chosen (view.step: the camera turning as you go not choosing again, else back and forth
// between two cells about as near), else chosen again from the cell it stands on (game.at), a turn if not the same;
// −1 none (the walk's, and the cells shown ahead of you)
function aimOf(p, x, y) {
  if (p.to < 0) return stepFrom(p, p.cell, x, y);
  return view.step === `${x},${y}` ? p.to : stepFrom(p, game.at(p), x, y);
}
// p's step from cell with the keys x, y, the camera's way ahead there fwd: the free neighbour whose way in (alongEdge)
// makes the least angle with theirs, within about 45°, else 63° (a wall ahead slid round), a pipe as any cell; −1 none
// (the walk's, and the cells ahead)
function stepFrom(p, cell, x, y, fwd = fwdAt(cell)) {
  const { cells } = game, at = { ...p, cell };
  let best = -1, off = Infinity;
  for (const least of [0.7, 0.45]) {
    for (const [k, n] of cells[cell].nb.entries()) {
      const along = alongEdge(cell, k, x, y, fwd);
      if (along > least && game.canStep(at, n) && -along < off) { best = n; off = -along; }
    }
    if (best >= 0) return best;
  }
  return -1;
}
// the arrows held, their way on screen: x, y, each −1, 0 or 1
function arrows() {
  let [x, y] = thumb;   // (the touch pad's stick, as the keys)
  for (const k of held) { x += KEYS[k][0]; y += KEYS[k][1]; }
  return [x, y];
}
// you: the arrows held give a way on screen, aimOf the cell they take you to: on a cell, a step through the edge whose
// way out lies nearest theirs (stepFrom), a wall ahead slid round; on the way, on, or turned straight to another cell
// from where you are; no key, stopped where you are
function think(p) {
  const [x, y] = arrows();
  if (x || y) view.goal = -1;
  // (a cell clicked: on along the shortest way, step by step, till there or no way left)
  if (view.goal >= 0) {
    // (on the way: turned to the next cell of the way from the cell it stands on, if not the one it heads to; that cell
    // itself when it is there, back to its middle; past the middle of a step into a pipe, from where it leaves it, its
    // way out: no turn from there, on into it)
    if (p.to >= 0) {
      const here = game.at(p), next = game.wayTo({ ...p, cell: here === p.to ? game.landing(here) : here }, view.goal);
      if (next >= 0 && next !== p.to) game.move(p, next);
      p.go = next >= 0 ? 1 : 0;
      return;
    }
    // (there: on it, or out of its way out when it is a pipe)
    const next = game.wayTo(p, view.goal);
    if (next < 0 || next === p.cell || game.exit(view.goal) === p.cell) { view.goal = -1; return; }
    view.step = null;   // (a step the mouse started: chosen again once by the keys)
    game.move(p, next);
    p.go = 1;
    return;
  }
  // (no key: stopped where it is; the keys' cell: on to it, turned to it on the way if it is another)
  const next = x || y ? aimOf(p, x, y) : -1;
  if (x || y) view.step = `${x},${y}`;
  if (next >= 0 && next !== p.to) game.move(p, next);
  p.go = next >= 0 ? 1 : 0;
}

// another game: online, the room's (its host's: for everyone in it)
const another = () => (ROOM ? room.host && send({ new: 1 }) : newGame(Math.floor(Math.random() * 1e6)));

// online: a game from the room (its server runs it), drawn a moment behind; yours ahead: each frame your step asked and
// how it goes, and a bomb asked, a command (online.js's order), walked here at once and by the server as it comes
let aim = { move: -1, bomb: false };
function roomGame(m) {
  F = m.f;
  seat = Math.max(0, m.seat);   // (watching: the first seat followed, then the next alive)
  const first = hud.hidden;
  newGame(m.seed, m.people, m);
  m.players.forEach((q, i) => Object.assign(game.players[i], q));
  hud.hidden = false;
  if (first) eye.copy(game.cells[game.players[seat].cell].center.clone().multiplyScalar(R * 3));   // (from above your seat, not swept round from another)
  game.move = (p, c) => { aim.move = c; };
  game.dropBomb = () => { aim.bomb = true; };
}
function play(dt) {
  show(game);
  const p = game.players[seat];
  if (watching() && !game.players[seen].alive) follow(Math.max(0, game.players.findIndex((q) => q.alive)));   // (watching: the next alive followed)
  if (watching() || !p.alive) return;
  if (!p.warp) think(p);
  const k = { dt, move: aim.move, go: p.go ?? 0, bomb: aim.bomb };
  aim = { move: -1, bomb: false };
  if (k.move >= 0 || k.bomb || p.to >= 0 || p.warp) order(game, p, k);   // (standing still, nothing asked: nothing sent)
}

// the cells ahead of you while you hold arrows, where they would take you: a rim round each, as the mouse's, fading
// the farther (AHEAD: their opacities, the next first)
const AHEAD = [0.6, 0.35, 0.15];
export const aheads = AHEAD.map((opacity) => scene.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))).children.at(-1));
function showAhead() {
  const [x, y] = arrows(), p = game.players[seat], { cells } = game, way = [];
  if ((x || y) && playing() && !p.warp && view.goal < 0) {
    // (from the cell the keys take you to next; the camera's way ahead carried along from cell to cell, as on each)
    let c = aimOf(p, x, y), fwd = c >= 0 && fwdAt(c);
    while (c >= 0 && way.length < AHEAD.length) {
      way.push(c);
      if (cells[c].pent) break;   // (a pipe: the last)
      const next = stepFrom(p, c, x, y, fwd);
      if (next >= 0) fwd = fwdAt(next, cells[c].center, fwd);
      c = next;
    }
  }
  aheads.forEach((m, i) => way[i] !== m.userData.cells[0] && mark(m, i < way.length ? [way[i]] : []));
}

// ── the HUD ──────────────────────────────────────────────────
const hud = document.getElementById('hud'), banner = document.getElementById('banner'), zoomText = document.getElementById('zoom');
// the sphere's size: its faces cut into f × f, 10 f² + 2 cells
const SIZES = [['Tiny', 4], ['Small', 6], ['Medium', 8], ['Large', 12], ['Huge', 16]];
// (online, its host's: the room's size for its next round)
const sizes = tabs(document.getElementById('bar'), SIZES.map(([label, f]) => ({ value: String(f), label, title: `${10 * f * f + 2} cells` })), String(F),
  (v) => { if (ROOM) send({ size: Number(v) }); else { F = Number(v); another(); } });
const fresh = button(document.getElementById('bar'), 'New game', 'Another board, from another seed (R)', () => another());
// solo or online: a room others join by its link (yours: its host), the seats nobody took played by bots
tabs(document.getElementById('bar'), [{ value: 'solo', label: 'Solo', title: 'You and the bots' }, { value: 'online', label: 'Online', title: `A room of your own, its host: others join it by its link. You: ${NICKNAME}` }],
  ROOM ? 'online' : 'solo', (v) => { location.search = v === 'online' ? `?room=${newRoom()}&f=${F}` : `?solo&f=${F}`; });
// online: watching the room's game (a seat's walker followed) or playing in it (a bot's seat taken)
const watchPlay = ROOM && tabs(document.getElementById('bar'), [{ value: 'watch', label: 'Watch', title: 'The game followed, a walker after another' }, { value: 'play', label: 'Play', title: 'A seat of a bot taken' }],
  room.watching ? 'watch' : 'play', (v) => send({ [v]: 1 }));
// (online: what the host alone sets, greyed for the others; the tabs on the room's size, the next round's if set)
let hosting = null;
function hostOnly() {
  if (!ROOM) return;
  watchPlay.set(room.watching ? 'watch' : 'play');
  sizes.set(String(room.size ?? F));
  if (hosting === room.host) return;
  hosting = room.host;
  sizes.grey(hosting ? null : 'The room’s size: its host’s to set');
  fresh.disabled = !hosting;
  fresh.title = hosting ? 'Another board for the room, now (R)' : 'A new game: the room’s host’s to start';
}
// the rooms: a list of those with people in them, by the server (refreshed while shown), one click to join one; Rooms
// again or Close: the list away
const roomList = Object.assign(document.createElement('div'), { className: 'panel', hidden: true });
document.getElementById('panels').prepend(roomList);
const sizeOf = (f) => SIZES.find(([, n]) => n === f)?.[0] ?? `f ${f}`;
async function listRooms() {
  const list = await rooms().catch(() => null);
  if (roomList.hidden) return;
  roomList.replaceChildren(Object.assign(document.createElement('div'), { textContent: list ? (list.length ? 'Rooms with people in them' : 'No room with people in it') : 'The server is out of reach' }));
  for (const { room, f, people } of list ?? []) {
    const join = button(roomList, `${room} · ${sizeOf(f)} · ${people.join(', ')}`, room === ROOM ? 'The room you are in' : 'Join it', () => { location.search = `?room=${room}&f=${f}`; });
    join.style.cssText = 'display:block;margin-top:6px';
    join.disabled = room === ROOM;
  }
  button(roomList, 'Close', 'The list away', () => { roomList.hidden = true; }).style.marginTop = '6px';
}
button(document.getElementById('bar'), 'Rooms', 'The rooms with people in them: one click to join one', () => {
  roomList.hidden = !roomList.hidden;
  listRooms();
});
setInterval(() => roomList.hidden || listRooms(), 2000);
// Planet Bomb (its version): how it plays and the credits (index.html's #info), it again or Close: away; beside Close,
// the sounds: none, the effects, the effects and the music
export const info = document.getElementById('info'), foot = info.appendChild(Object.assign(document.createElement('div'), { style: 'display:flex;gap:8px;margin-top:8px' }));
button(foot, 'Close', 'Info away', () => { info.hidden = true; });
tabs(foot, [{ value: 'none', label: '🔇', title: 'No sound' }, { value: 'effects', label: '💥', title: 'The sound effects' }, { value: 'all', label: '💥🎵', title: 'The sound effects and the music' }], 'effects', setSounds);
button(document.getElementById('bar'), `Planet Bomb v${VERSION}`, 'How it plays, the credits', () => { info.hidden = !info.hidden; });
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
let hudText = '';
// a walker followed, the camera gliding over to it (glide): another, its name clicked; yours as you play again (back)
function follow(i) {
  view.glide = { from: view.anchor.clone(), t: 0 };   // (from where the camera stood)
  seen = i;
  home = true;
}
const back = () => { if (playing() && seen !== seat) follow(seat); };
hud.addEventListener('click', (e) => { const i = e.target.closest('.follow')?.dataset.i; if (i) follow(Number(i)); });
function showHud() {
  // (a row a player, a column each: its colour, its name, its lasting gains, the rabbits as levels, 1 at the start;
  // a name alive clicked, another's than the one followed: that walker followed)
  const text = game.players.map((p, i) => `<div class="row${p.alive ? '' : ' out'}"><i style="background:${hex(p.color)}"></i><b${p.alive && i !== seen ? ` class="follow" data-i="${i}" title="Follow it"` : ''}>${p.name}</b>`
    + `<span>💣${p.bombs}</span><span>🔥${p.fire}</span><span>🐇${Math.round((p.speed - 1) * 4) + 1}</span><span class="${p.punch ? '' : 'none'}">🥊</span></div>`).join('');
  if (text !== hudText) hud.innerHTML = hudText = text;
  const zoom = `Zoom ×${(1 / view.zoom).toFixed(1)}`;   // (closer: more)
  if (zoomText.textContent !== zoom) zoomText.textContent = zoom;
  hostOnly();
  // (the end told: yours, or, watching, the round's; the last ones gone together: a draw; alone: no winner)
  const alive = game.players.filter((p) => p.alive), over = alive.length <= 1 && game.players.length > 1;
  if (banner.hidden && (watching() ? over : !game.players[seat].alive || over)) {
    banner.textContent = !watching() && game.players[seat].alive ? 'You win!' : alive.length === 1 ? `${alive[0].name} wins` : over ? 'Draw' : 'Boom: you are out';
    banner.hidden = false;
  }
}

// the sky as the camera sees it (over: its way up from the planet's middle, over you or where a turned view looks): its
// colours (its gradient's middle, halfway, edge) by the sun's height there, h, from −1 at midnight to 1 at noon, each
// between the two of SKY round it, mixed in proportion: the night, the blue hour, dusk, the golden hour, the day; the
// stars and the camera's light as dark as it
const SKY = [
  [-0.45, 0x2c3a78, 0x151c45, 0x070a1d],
  [-0.15, 0x5a6fa8, 0x355c7d, 0x1e2a5a],
  [0, 0xffb38a, 0xf06c8a, 0x6c5b7b],
  [0.15, 0xffd9a0, 0xffb08a, 0xc89cff],
  [0.45, 0xfff3d6, 0xffd1e0, 0xb9b2ff],
];
const mixed = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
let skyCss = '';   // (set again only as it changes)
const stars = new THREE.Points(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 1050 }, () => new THREE.Vector3().randomDirection().multiplyScalar(R * 4))),   // (round the camera, at the far end of its view: at the sky's infinity)
  new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false }));
scene.add(stars);
function night(over) {
  stars.position.copy(camera.position);
  const h = THREE.MathUtils.clamp(over.dot(ZERO), SKY[0][0], SKY.at(-1)[0]), i = Math.max(1, SKY.findIndex(([at]) => at >= h));
  const [a, b] = [SKY[i - 1], SKY[i]], k = (h - a[0]) / (b[0] - a[0]);
  mixed.forEach((c, j) => c.set(a[j + 1]).lerp(new THREE.Color(b[j + 1]), k));
  const css = `radial-gradient(circle at 50% 30%, #${mixed[0].getHexString()} 0%, #${mixed[1].getHexString()} 45%, #${mixed[2].getHexString()} 100%)`;
  if (css !== skyCss) document.documentElement.style.background = skyCss = css;
  stars.material.opacity = THREE.MathUtils.smoothstep(-h, 0, 0.3);
  sun.intensity = 1.8 * (1 - 0.65 * THREE.MathUtils.smoothstep(-h, -0.15, 0.3));   // (the night darker: the camera's light down to 35%)
}

// the camera at cam, ahead the way fwd: toward the planet's middle, the side ahead square to it, and the angle from the
// first to the ray grazing the planet ahead, its pillars' tops (its top edge on screen); with a look, the angle from
// that ray down to it
function edge(cam, fwd, look) {
  const toward = cam.clone().negate().normalize(), side = fwd.clone().addScaledVector(toward, -fwd.dot(toward)).normalize();
  const grazing = Math.asin(Math.min(1, (R + s * PILLAR_TOP) / cam.length()));
  return look ? grazing - Math.atan2(look.dot(side), look.dot(toward)) : { toward, side, grazing };
}

// ── each frame: the game, then what it keeps drawn ───────────
const pos = new THREE.Vector3(), clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime, { cells, wall } = game;
  if (ROOM) play(dt);
  else game.update(dt, think);
  showAhead();
  for (const [id, parts] of crates) {   // (a crate blown: its vertices shrunk to nothing, its planks flying)
    if (wall[id] === 'crate') continue;
    parts.forEach(([from, to], k) => { const away = crateMeshes[k].geometry.attributes.away; away.array.fill(1, from, to); away.addUpdateRange(from, to - from); away.needsUpdate = true; });
    crates.delete(id); splinter(cells[id]); sound.crack(nearness(cells[id], 14));
  }
  // items, bombs: added and removed as the game's own change
  game.item.forEach((kind, c) => {
    if (kind && !items.has(c)) { items.set(c, itemMesh(kind, s)); world.add(items.get(c)); stand(items.get(c), cells[c].center, cells[cells[c].nb[0]].center); }
  });
  for (const [c, m] of items) {
    if (!game.item[c]) { m.removeFromParent(); items.delete(c); continue; }   // (from the world, or its cell's column)
    m.userData.gem.position.y = s * (BALL + 0.15 + 0.08 * Math.sin(t * 3 + c));
    m.userData.gem.rotation.y = t * 1.6;
    // (a bonus flame twinkling: its body to its tongues' orange and back, its tongues the other way)
    if (game.item[c] === 'fire') {
      const { body, tongue } = m.userData.token.userData, k = 0.5 + 0.5 * Math.sin(t * 6 + c);
      body.color.lerpColors(FLAME_BODY, FLAME_TONGUE, k);
      tongue.color.lerpColors(FLAME_BODY, FLAME_TONGUE, 1 - k);   // (the tongues the other way)
      body.emissive.copy(body.color);
      tongue.emissive.copy(tongue.color);
    }
  }
  for (const b of game.bombs) {
    if (bombs.has(b)) continue;
    bombs.set(b, bombMesh(s)); world.add(bombs.get(b)); stand(bombs.get(b), cells[b.cell].center, cells[cells[b.cell].nb[0]].center);
    sound.drop(nearness(cells[b.cell], 14));
  }
  const height = (c) => s * topOf(c);   // (a pipe's mouth, a crate's top: stood on)
  // (each cell in danger marked by the bomb whose blast reaches it first, the oldest: never by a later one over it;
  // none while a bomb slides or goes through a pipe)
  const reachOf = new Map(), claimed = new Set();
  for (const b of [...game.bombs].sort((a, c) => a.t - c.t)) {
    const reach = b.slide || b.warp ? [] : game.blastOf(b.cell, b.fire).filter((c) => !claimed.has(c));
    for (const c of reach) claimed.add(c);
    reachOf.set(b, reach);
  }
  for (const [b, m] of bombs) {
    if (!game.bombs.includes(b)) { world.remove(m, m.userData.danger); marks.delete(m.userData.danger); bombs.delete(b); continue; }
    // (pushed: sliding; through a pipe: as a walker; else on its cell, up on a pipe's mouth)
    const way = b.warp && piped(b.warp, b.cell, SLIM_BOMB), face = cells[cells[b.cell].nb[0]].center;
    if (b.warp && !m.userData.warping) sound.warp(nearness(cells[b.warp.from], 14), SINK + TRAVEL);
    m.userData.warping = !!b.warp;
    if (b.slide) stand(m, cells[b.cell].center.clone().lerp(cells[b.slide.to].center, b.slide.u).normalize(), cells[b.slide.to].center);
    else stand(m, way?.at ?? cells[b.cell].center, face, way?.lift ?? height(b.cell));
    m.visible = way?.seen ?? true;
    // (its beat: faint and slow when dropped, strong and fast as it nears its end; its phase carried on, never jumping)
    const due = 1 - b.t / FUSE, beat = 1 + (0.02 + 0.12 * due * due) * Math.sin((m.userData.phase = (m.userData.phase ?? 0) + dt * 2 * Math.PI * (2 + 14 * due * due)));
    m.scale.set(beat * (way?.wide ?? 1), beat * (way?.tall ?? 1), beat * (way?.wide ?? 1));
    if ((m.userData.tick = (m.userData.tick ?? 0) - dt) <= 0) { m.userData.tick = 0.05 + (0.25 * b.t) / FUSE; sound.fuse(nearness(cells[b.cell], 10)); }   // (its fuse crackling faster)
    burn(m, b.t / FUSE);
    // (the cells its blast will reach first, as the rules have them now: their inner hexagons red, beating half as fast as
    // it, faint when dropped, strong as it nears its end)
    const reach = reachOf.get(b), key = reach.join();
    if (m.userData.reach !== key) {
      m.userData.reach = key;
      m.userData.danger ??= world.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))).children.at(-1);
      mark(m.userData.danger, reach, BELT, 0);
    }
    m.userData.danger.material.opacity = (0.25 + 0.65 * due) * (0.7 + 0.3 * Math.sin(m.userData.phase / 2));   // (a beat in two of the bomb's: calmer)
    const under = game.players.some((p) => p.alive && (p.cell === b.cell || p.to === b.cell));   // (someone's step touching it, able to come back on it: seen through it)
    for (const mat of m.userData.solid) mat.opacity = under ? 0.4 : 1;
  }
  // the blasts: their fire runs out along their lines, burns, smokes
  for (const b of game.blasts) { if (!emitters.has(b)) boom(b); emit(emitters.get(b), FLAME - b.t, dt); }
  for (const b of emitters.keys()) if (!game.blasts.includes(b)) emitters.delete(b);
  for (const p of pools) p.update(dt);
  fall(dt);
  fade(dt);
  flash.intensity *= Math.exp(-dt * 7);
  ripple(game.time);
  // the buddies: between the cells of their step, facing it, up on a pipe's mouth where there is one; through a pipe,
  // squeezed sinking into it, hidden across, stretched springing out of the other; one blown spins and shrinks away
  game.players.forEach((p, i) => {
    const b = buddies[i], w = p.warp?.t;
    if (p.warp && !b.warping) sound.warp(i ? nearness(cells[p.cell], 14) : 1, SINK + TRAVEL);
    // (across: turned as the planet turns under the camera, half round the axis square to its way in: out of the far
    // pipe facing on the way it went in)
    if (p.warp && w >= SINK && b.warping !== 'across') {
      const from = cells[p.warp.from].center;
      b.face.applyAxisAngle(from.clone().cross(from.clone().sub(cells[p.warp.by].center)).normalize(), Math.PI);
    }
    b.warping = p.warp ? (w >= SINK ? 'across' : 'down') : null;
    // (its sweep: a turn about every 1.3 s at first, faster and faster, e times faster every 4.8 s, as the shield wears off)
    b.aura.userData.lune.rotation.y += dt * 5 * wearing(p.shield);
    let lift = height(p.cell), tall = 1, wide = 1, seen = true;
    if (p.warp) {
      const way = piped(p.warp, p.cell, SLIM);
      pos.copy(way.at);
      ({ lift, tall, wide, seen } = way);
    } else {
      // (on its step, facing it; up or down at the cells' edge, steep: s, −1 on its cell's middle, 1 on the next's)
      pos.copy(game.spot(p));
      if (p.to >= 0) {
        const from = cells[p.cell].center, to = cells[p.to].center, s = (pos.dot(to) - pos.dot(from)) / (1 - from.dot(to));
        b.face.copy(to).sub(game.startOf(p));
        lift += (height(p.to) - lift) * THREE.MathUtils.smoothstep(s, -STEP_UP_SPAN, STEP_UP_SPAN);
      }
    }
    lift += flight(game.at(p));   // (its cell blown off: shot out with it)
    stand(b.g, pos, b.face, lift);
    b.g.scale.set(wide, tall, wide);
    b.g.visible = seen;
    stand(b.aura, pos, view.fwd, lift + s * BUDDY * 0.55 * tall);   // (round its middle, squeezed with it)
    b.aura.scale.set(wide, tall, wide);
    b.aura.visible = seen && p.shield > 0;
    b.ladder.visible = p.climb > 0;
    // (its wood blinking, fading out and back, as fast as the shield's sweep turns: slowly at first, faster and faster)
    b.blink = (b.blink ?? 0) + dt * 5 * wearing(p.climb);
    b.ladder.userData.wood.opacity = 0.6 + 0.4 * Math.cos(b.blink);
    // (legs swung while it steps, at rest standing straight)
    b.stride = p.to >= 0 && (p.bot || p.go) ? b.stride + dt * 14 * p.speed : 0;
    b.g.userData.legs.forEach((hip, k) => { hip.rotation.x = 0.6 * Math.sin(b.stride + k * Math.PI); });
    // (dead: burnt black, a stiff hop, then gone in a puff of smoke and a few sparks, 0.4 s in)
    if (!p.alive && !flight(game.at(p))) {
      if (!b.gone) sound.die();
      const was = b.gone;
      b.gone = Math.min(1, b.gone + dt * 2.5);
      for (const m of b.g.userData.solid) m.color.lerp(CHARRED, Math.min(1, dt * 12));
      b.g.translateY(s * 0.4 * Math.sin(Math.PI * b.gone));
      if (was < 1 && b.gone === 1) puff(b.g.position.clone().addScaledVector(b.g.position.clone().normalize(), s * BUDDY * 0.6));
      b.g.visible &&= b.gone < 1;
    }
  });
  // (another walker near you: seen through, the nearer the more; see-through only while fading, its program then made
  // again: an opaque one keeps its alpha at 1)
  buddies.forEach((b, i) => {
    if (i === seen) return;
    const close = Math.max(0, 1 - b.g.position.distanceTo(buddies[seen].g.position) / (s * 0.9));
    for (const m of b.g.userData.solid) {
      m.opacity = 1 - 0.6 * Math.min(1, close * 1.6);
      // (fading, pushed back a little in depth: where its body and yours meet, yours drawn in front, not in stripes)
      if (m.transparent !== m.opacity < 1) Object.assign(m, { transparent: m.opacity < 1, polygonOffset: m.opacity < 1, polygonOffsetFactor: 8, polygonOffsetUnits: 4000, needsUpdate: true });
    }
  });
  // the camera: behind and above you, its forward carried along the sphere (kept a tangent where you stand); while you
  // warp across, the planet turned half round under it, about the axis square to your way in (from the cell you came by
  // to the pipe), the camera's forward turned with it; higher midway
  const you = game.players[seen], across = you.warp && you.warp.t >= SINK ? Math.min(1, (you.warp.t - SINK) / TRAVEL) : -1;
  if (you.warp && !view.warp) {
    const from = cells[you.warp.from].center.clone(), way = from.clone().sub(cells[you.warp.by].center);
    view.warp = { from, axis: from.clone().cross(way).normalize(), fwd: view.fwd.clone() };
  }
  if (!you.warp) view.warp = null;
  // (another followed or watching, the view turned by hand: left where it was, the walker no longer followed till a
  // double click or a name)
  if (!((watching() || seen !== seat) && !home && view.anchor)) view.anchor = buddies[seen].g.position.clone().normalize();
  let me = view.anchor.clone();
  // (gliding to a walker followed: over the sphere from where the camera was, 0.8 s, easing in and out)
  if (view.glide) {
    const g = view.glide, k = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (g.t += dt / 0.8)));
    me = g.from.clone().applyQuaternion(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(g.from, me), k));
    if (g.t >= 1) view.glide = null;
  }
  if (across >= 0) {
    const a = Math.PI * (0.5 - 0.5 * Math.cos(Math.PI * across)), { from, axis, fwd } = view.warp;
    me = from.clone().applyAxisAngle(axis, a);
    view.fwd.copy(fwd).applyAxisAngle(axis, a);
  }
  view.fwd.addScaledVector(me, -view.fwd.dot(me)).normalize();
  const up = across >= 0 ? s * 12 * Math.sin(Math.PI * across) : 0;
  const goal = me.clone().multiplyScalar(R + s * 13 * view.zoom + up).addScaledVector(view.fwd, -s * 9 * view.zoom);
  if (across >= 0) eye.copy(goal);   // (on its arc: no lag, which would cut through the planet)
  else eye.lerp(goal, 1 - Math.exp(-dt * 8));
  camera.position.copy(eye);
  camera.up.copy(me);
  const shake = new THREE.Vector3().randomDirection().multiplyScalar(s * 0.35 * view.shake);
  view.shake *= Math.exp(-dt * 7);
  // (its tilt: the planet's top edge kept on screen where it stands at ×1, whatever the zoom: the look, the ray grazing
  // the planet ahead turned down by the angle it is turned at ×1, up 13 steps, back 9, looking 1.2 ahead)
  const one = new THREE.Vector3(0, R + s * 13, -s * 9), down = edge(one, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, R, s * 1.2).sub(one));
  const { toward, side, grazing } = edge(eye, view.fwd), a = grazing - down;
  camera.lookAt(toward.multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)).multiplyScalar(R).add(eye).add(shake));
  // (the hand's turn over it, going back to none as you walk by the keys, or after a cell clicked or a double click off
  // the planet till a drag; out: none, the view yours)
  if ((playing() && held.size) || home) turn.slerp(new THREE.Quaternion(), 1 - Math.exp(-dt * 5));
  camera.position.applyQuaternion(turn);
  camera.quaternion.premultiply(turn);
  night(camera.position.clone().normalize());
  sway(wick, clock.elapsedTime);
  burn(wick, Math.max(0, 1 - game.time / ROUND));
  blow(dt);
  const you0 = game.players[seat];   // (an item you picked up: a sound, sour for a curse)
  if (you0.picked) { sound[CURSES.includes(you0.picked) ? 'curse' : 'pickup'](); you0.picked = null; }
  showHud();
  lips();
  // (the view's far end past the planet's far side and the stars round the camera, however far it is: a tiny planet's
  // steps are long, the camera zoomed out far away)
  camera.far = camera.position.length() + R * 5;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

function layout() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  // (a particle's size in pixels: its size over its distance, times this)
  for (const p of pools) p.material.uniforms.scale.value = (innerHeight * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  camera.updateProjectionMatrix();
}
addEventListener('resize', layout);
layout();
newGame(Number(query.get('seed')) || Math.floor(Math.random() * 1e6));
eye.copy(buddies[seat].g.position.clone().normalize().multiplyScalar(R * 3));
// (online: this first game unseen, the room's own drawn once it comes, you in your seat)
if (ROOM) {
  world.visible = false;
  hud.hidden = true;
  join(F, () => game, roomGame, () => { banner.textContent = 'Out of the room’s reach: coming back…'; banner.hidden = false; });   // (back: newGame hides it)
}
// (come with no room nor board, ?solo or ?seed: the busiest room watched, its people's then its watchers'; none: the
// public one, main; the server out of reach: solo, here)
else if (!query.has('solo') && !query.has('seed')) {
  banner.textContent = 'Looking for a game…';
  banner.hidden = false;
  Promise.race([rooms(), new Promise((_, no) => setTimeout(no, 3000))])
    .then((list) => {
      const best = list.sort((a, b) => b.people.length - a.people.length || (b.watching ?? 0) - (a.watching ?? 0))[0];
      location.replace(`?room=${best?.room ?? 'main'}&f=${best?.f ?? F}&watch`);
    })
    .catch(() => { banner.textContent = 'Offline: playing solo'; setTimeout(() => { banner.hidden = true; }, 3000); });
}
frame();
