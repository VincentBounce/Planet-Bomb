// Planet Bomb: a bomb game on a hex sphere. The camera follows you from behind and above; the arrows walk along the
// grid's lines, Space drops a bomb. The rules in game.js; here the drawing, the camera and the keys.
import * as THREE from 'three';
import { FLAME, FUSE, makeGame } from './game.js';
import { tangentFrame } from './hexsphere.js';
import { button, tabs } from './ui.js';

const R = 100;                       // the globe's radius
const query = new URLSearchParams(location.search);
let F = 2 * Math.max(2, Math.round((Number(query.get('f')) || 8) / 2));   // the icosahedron's faces cut into F × F (even: the pillars need it)
const PEOPLE = [
  { name: 'You', color: 0xff6f91, bot: false },
  { name: 'Blue', color: 0x4fb3ff, bot: true },
  { name: 'Green', color: 0x7ccf6a, bot: true },
  { name: 'Yellow', color: 0xffc94a, bot: true },
];
const ITEM_COLOR = { bomb: 0x6a5cff, fire: 0xff7a2a, speed: 0x2ad4e8 };

// ── renderer, scene, camera, light ───────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 1, R * 10);
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xfff4e8, 0x6a7fa8, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);   // over the camera's shoulder: the side seen is always lit
sun.position.set(-0.5, 1, 0.6);
camera.add(sun);

// ── shapes ───────────────────────────────────────────────────
// a cell's prism from radius r0 to r1, its rim shrunk toward its center (1: the cell's own), pushed into out (bag());
// its texture's coordinates: the top's laid flat round its center, each side's from its edge (u) and its height (v)
const bag = () => ({ pos: [], col: [], uv: [] });
function prism(out, cell, r0, r1, color, shrink = 1) {
  const k = cell.center, rim = cell.corners.map((v) => k.clone().lerp(v, shrink).normalize());
  const top = new THREE.Color(color), side = top.clone().multiplyScalar(0.72);
  const { east, north } = tangentFrame(k), far = 2 * rim[0].distanceTo(k);
  const flat = (v) => [0.5 + v.clone().sub(k).dot(east) / far, 0.5 + v.clone().sub(k).dot(north) / far];
  const put = (v, r, c, uv) => { out.pos.push(v.x * r, v.y * r, v.z * r); out.col.push(c.r, c.g, c.b); out.uv.push(...uv); };
  rim.forEach((v, i) => {
    const w = rim[(i + 1) % rim.length];
    put(k, r1, top, [0.5, 0.5]); put(v, r1, top, flat(v)); put(w, r1, top, flat(w));
    put(v, r1, side, [0, 1]); put(v, r0, side, [0, 0]); put(w, r1, side, [1, 1]);
    put(w, r1, side, [1, 1]); put(v, r0, side, [0, 0]); put(w, r0, side, [1, 0]);
  });
}
function meshOf(out, material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}
// a pixel-art texture (COMPOUND's look): n × n pixels, px(x, y) each one's colour; shown sharp, never smoothed
function pixels(n, px) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = px(x, y); g.fillRect(x, y, 1, 1); }
  const t = new THREE.CanvasTexture(c);
  Object.assign(t, { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, generateMipmaps: false });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// a pixel's noise in [0, 1), the same each time (k: another draw)
const grain = (x, y, k = 0) => {
  const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
};
// a colour lit or darkened by f (1: itself), as CSS
const tone = (color, f) => new THREE.Color(color).multiplyScalar(f).getStyle();
// grey bricks: rows of 4 pixels, every other one shifted by half a brick, each brick's top row lit, in a dark mortar
const BRICKS = pixels(16, (x, y) => {
  const row = y >> 2, sx = x + (row % 2) * 4;
  if (y % 4 === 3 || sx % 8 === 7) return '#4b505e';
  return tone(0x9aa5bd, 1 + (y % 4 === 0 ? 0.12 : 0) + ((row * 3 + (sx >> 3)) % 3) * 0.04 + grain(x, y) * 0.08);
});
// a wooden crate: a dark frame, three planks, their grain
const WOOD = pixels(16, (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return '#6b4320';
  if (y % 5 === 0) return '#8a5a2b';
  return tone(0xc88a4e, 1 + ((y / 5) | 0) * 0.04 + Math.floor(grain(x >> 1, y, 2) * 3) * 0.05 - (grain(x, y, 3) > 0.85 ? 0.15 : 0));
});
// grass: light and dark blades
const GRASS = pixels(16, (x, y) => tone(0x8fd16a, 0.92 + Math.floor(grain(x, y, 4) * 3) * 0.06 - (grain(x, y, 5) > 0.9 ? 0.12 : 0)));
const textured = (map) => new THREE.MeshStandardMaterial({ map, vertexColors: true, flatShading: true, roughness: 0.9 });
const BRICK = textured(BRICKS), CRATE = textured(WOOD), TURF = textured(GRASS);
const mat = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...more });
const box = (w, h, d, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y + h / 2, z);
  return m;
};
const SHADOW = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
const shadow = (r) => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), SHADOW);
  m.rotation.x = -Math.PI / 2; m.position.y = 0.15;
  return m;
};
// a buddy, a block of its colour facing +z: its face in pixels (two eyes lit at their top, cheeks, a mouth), two feet,
// a sprout
function buddy(color, s) {
  const skin = (face) => new THREE.MeshStandardMaterial({ roughness: 0.8, map: pixels(16, (x, y) => {
    const eye = (x >> 1 === 2 || x >> 1 === 5) && y >= 5 && y <= 8;
    if (face && eye) return (x === 5 || x === 11) && y === 5 ? '#ffffff' : '#1d1b2e';
    if (face && y === 10 && [2, 3, 12, 13].includes(x)) return '#ff8fab';
    if (face && y === 11 && (x === 7 || x === 8)) return tone(color, 0.5);
    return tone(color, (y < 2 ? 1.12 : y > 13 ? 0.85 : 1) + grain(x, y, 6) * 0.06);
  }) });
  const side = skin(false), body = box(s * 0.6, s * 0.56, s * 0.56, [side, side, side, side, skin(true), side], 0, s * 0.1);
  const g = new THREE.Group(), foot = mat(new THREE.Color(color).multiplyScalar(0.65));
  for (const x of [-1, 1]) g.add(box(s * 0.18, s * 0.1, s * 0.26, foot, x * s * 0.15, 0, s * 0.03));
  g.add(body, box(s * 0.05, s * 0.14, s * 0.05, mat(0x3f8a3a), 0, s * 0.66), box(s * 0.18, s * 0.05, s * 0.09, mat(0x6cc04a), s * 0.07, s * 0.78));
  g.add(shadow(s * 0.36));
  return g;
}
// a bomb: a faceted ball, dark with lit pixels, its fuse and its spark
const BOMB = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.4, map: pixels(16, (x, y) => tone(0x2a2740, 1 + (grain(x, y, 7) > 0.8 ? 0.6 : 0))) });
function bombMesh(s) {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.IcosahedronGeometry(s * 0.27, 1), BOMB);
  body.position.y = s * 0.3;
  const spark = box(s * 0.1, s * 0.1, s * 0.1, new THREE.MeshBasicMaterial({ color: 0xffd23a }), 0, s * 0.63);
  g.add(body, box(s * 0.06, s * 0.1, s * 0.06, mat(0xb08a5a), 0, s * 0.54), spark, shadow(s * 0.26));
  g.userData.spark = spark;
  return g;
}
function itemMesh(kind, s) {
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(s * 0.2), mat(ITEM_COLOR[kind], { emissive: ITEM_COLOR[kind], emissiveIntensity: 0.35, flatShading: true }));
  const g = new THREE.Group();
  g.add(gem, shadow(s * 0.16));
  g.userData.gem = gem;
  return g;
}

// an object at a point of the unit sphere, standing on it (its y the sphere's normal), facing face (its z)
const basis = new THREE.Matrix4();
function stand(obj, p, face, lift = 0) {
  const n = p.clone().normalize(), z = face.clone().addScaledVector(n, -face.dot(n)).normalize(), x = n.clone().cross(z);
  obj.quaternion.setFromRotationMatrix(basis.makeBasis(x, n, z));
  obj.position.copy(n).multiplyScalar(R + lift);
}

// ── blasts: fireballs, smoke, a flash, a shake ───────────────
const BALL = new THREE.IcosahedronGeometry(1, 1), PUFF = new THREE.DodecahedronGeometry(1, 0);
const HOT = new THREE.Color(0xfff3b0), WARM = new THREE.Color(0xff8a1c), COLD = new THREE.Color(0xb8321c);
const SMOKE = 1.3;   // a puff's seconds
// fire and smoke in pixels: their colour given by the material (the fire's cooling), the pixels its lights and darks
const FLAMES = pixels(16, (x, y) => tone(0xffffff, 0.55 + Math.floor(grain(x, y, 8) * 4) * 0.15));
const SMOKES = pixels(16, (x, y) => tone(0x8d8894, 0.85 + Math.floor(grain(x, y, 9) * 3) * 0.1));
const flash = new THREE.PointLight(0xffb060, 0, 1, 0);   // (no fall with distance: a soft edge at its distance)
scene.add(flash);
// a blast's cell: three faceted balls of fire round its middle
function fireball() {
  const g = new THREE.Group();
  const fire = new THREE.MeshStandardMaterial({ color: HOT, emissive: HOT, emissiveIntensity: 0.6, map: FLAMES, emissiveMap: FLAMES, flatShading: true, transparent: true });
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(BALL, fire);
    b.position.set((Math.random() - 0.5) * s * 0.35, s * (0.3 + Math.random() * 0.25), (Math.random() - 0.5) * s * 0.35);
    b.scale.setScalar(s * (0.26 + Math.random() * 0.14));
    b.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    g.add(b);
  }
  g.userData.fire = fire;
  return g;
}
// a fireball at its age (0 lit, 1 out): it swells at once, then shrinks slowly, cooling from white to orange to red, and fades
function burn(g, age, t) {
  const size = age < 0.15 ? age / 0.15 : 1 - (0.45 * (age - 0.15)) / 0.85;
  g.scale.setScalar(Math.max(0.01, size * (1 + 0.06 * Math.sin(t * 30 + g.id))));
  const fire = g.userData.fire;
  if (age < 0.4) fire.color.copy(HOT).lerp(WARM, age / 0.4);
  else fire.color.copy(WARM).lerp(COLD, (age - 0.4) / 0.6);
  fire.emissive.copy(fire.color);
  fire.opacity = age > 0.7 ? (1 - age) / 0.3 : 1;
}
// a puff of smoke rising from a blast's cell, growing and fading
const smokes = [];
function puff(cell) {
  const m = new THREE.Mesh(PUFF, new THREE.MeshStandardMaterial({ map: SMOKES, flatShading: true, transparent: true, depthWrite: false }));
  m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
  world.add(m);
  smokes.push({ m, cell, age: 0 });
}
function rise(dt) {
  for (const p of [...smokes]) {
    if ((p.age += dt / SMOKE) >= 1) { world.remove(p.m); smokes.splice(smokes.indexOf(p), 1); continue; }
    p.m.position.copy(p.cell.center).multiplyScalar(R + s * (0.6 + 1.8 * p.age));
    p.m.scale.setScalar(s * (0.18 + 0.32 * p.age));
    p.m.material.opacity = 0.65 * (1 - p.age);
  }
}
// a bomb blown: a flash on its cell, and the camera shaken the more the nearer you are
function boom(cell) {
  flash.position.copy(cell.center).multiplyScalar(R + s);
  flash.distance = s * 5;
  flash.intensity = 4;
  const me = buddies[0].g.position.clone().normalize();
  view.shake = Math.min(1, view.shake + Math.max(0, 1 - (R * cell.center.angleTo(me)) / (s * 7)));
}

// ── a game ───────────────────────────────────────────────────
let game, world, s, crates, items, bombs, flames, buddies, view;
function newGame(seed) {
  history.replaceState(null, '', `?f=${F}&seed=${seed}`);
  if (world) scene.remove(world);
  game = makeGame(F, seed, PEOPLE);
  const { cells, wall } = game;
  s = R * cells[0].center.distanceTo(cells[cells[0].nb[0]].center);   // a step, center to center
  world = new THREE.Group();
  scene.add(world);
  const ground = bag(), pillars = bag();
  for (const c of cells) {
    const tint = 0.03 * ((c.id * 7919) % 5);
    prism(ground, c, R - s, R, new THREE.Color().setScalar(1 - tint));
    if (wall[c.id] === 'pillar') prism(pillars, c, R, R + s * 0.85, c.pent ? 0xe0c4ff : 0xffffff, 0.9);
  }
  world.add(meshOf(ground, TURF), meshOf(pillars, BRICK));
  crates = new Map();
  for (const c of cells) {
    if (wall[c.id] !== 'crate') continue;
    const out = bag();
    prism(out, c, R, R + s * 0.62, 0xffffff, 0.82);
    crates.set(c.id, meshOf(out, CRATE));
    world.add(crates.get(c.id));
  }
  items = new Map(); bombs = new Map(); flames = new Map(); smokes.length = 0;
  buddies = game.players.map((p) => {
    const g = buddy(p.color, s), nb = cells[cells[p.cell].nb[0]].center;
    world.add(g);
    return { g, face: nb.clone().sub(cells[p.cell].center), gone: 0 };
  });
  // the camera's forward, a tangent at your place: along one of your cell's lines, to a free cell
  const mine = cells[game.players[0].cell], to = mine.nb.find((n) => !wall[n]);
  view = { fwd: cells[to].center.clone().sub(mine.center).normalize(), line: null, zoom: 1, shake: 0 };
  banner.hidden = true;
}

// ── the keys: the arrows walk the line they point to on screen ──
const KEYS = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
const held = new Set();
addEventListener('keydown', (e) => {
  if (KEYS[e.code]) held.add(e.code);
  else if (e.code === 'Space') game.dropBomb(game.players[0]);
  else if (e.code === 'KeyR') newGame(Math.floor(Math.random() * 1e6));
  else return;
  e.preventDefault();
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
addEventListener('wheel', (e) => { view.zoom = THREE.MathUtils.clamp(view.zoom * Math.exp(e.deltaY * 0.001), 0.5, 3); }, { passive: true });

// you, standing still: the keys held give a way on screen; you keep to the great circle it starts while they stay the
// same, each step to the neighbour nearest that circle among those ahead (within 45°), so that a way between two lines
// zigzags along them
function think(p) {
  let x = 0, y = 0;
  for (const k of held) { x += KEYS[k][0]; y += KEYS[k][1]; }
  if (!x && !y) { view.line = null; return; }
  const { cells } = game, here = cells[p.cell].center, right = view.fwd.clone().cross(here).normalize();
  const way = view.fwd.clone().multiplyScalar(y).addScaledVector(right, x).normalize();
  if (view.line?.key !== `${x},${y}`) view.line = { key: `${x},${y}`, axis: here.clone().cross(way).normalize() };
  let best = -1, off = Infinity;
  for (const n of cells[p.cell].nb) {
    const c = cells[n].center, along = c.clone().sub(here).normalize().dot(way), o = Math.abs(c.dot(view.line.axis)) - along * 1e-3;
    if (along > 0.7 && game.canEnter(n) && o < off) { best = n; off = o; }
  }
  if (best >= 0) game.move(p, best);
}

// ── the HUD ──────────────────────────────────────────────────
const hud = document.getElementById('hud'), banner = document.getElementById('banner');
// the sphere's size: its faces cut into f × f, 10 f² + 2 cells
const SIZES = [['Tiny', 4], ['Small', 6], ['Medium', 8], ['Large', 12], ['Huge', 18]];
tabs(document.getElementById('bar'), SIZES.map(([label, f]) => ({ value: String(f), label, title: `${10 * f * f + 2} cells` })), String(F),
  (v) => { F = Number(v); newGame(Math.floor(Math.random() * 1e6)); });
button(document.getElementById('bar'), 'New game', 'Another board, from another seed (R)', () => newGame(Math.floor(Math.random() * 1e6)));
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
let hudText = '';
function showHud() {
  const text = game.players.map((p) => `<div class="row${p.alive ? '' : ' out'}"><i style="background:${hex(p.color)}"></i>${p.name}`
    + `<span>💣${p.bombs} 🔥${p.fire} ⚡${p.speed}</span></div>`).join('');
  if (text !== hudText) hud.innerHTML = hudText = text;
  const alive = game.players.filter((p) => p.alive);
  if (banner.hidden && (!game.players[0].alive || alive.length <= 1)) {
    banner.textContent = game.players[0].alive ? 'You win!' : alive.length === 1 ? `${alive[0].name} wins` : 'Boom: you are out';
    banner.hidden = false;
  }
}

// ── each frame: the game, then what it keeps drawn ───────────
const pos = new THREE.Vector3(), clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime, { cells, wall } = game;
  game.update(dt, think);
  for (const [id, m] of crates) if (wall[id] !== 'crate') { world.remove(m); crates.delete(id); }
  // items, bombs, flames: added and removed as the game's own change
  game.item.forEach((kind, c) => {
    if (kind && !items.has(c)) { items.set(c, itemMesh(kind, s)); world.add(items.get(c)); stand(items.get(c), cells[c].center, cells[cells[c].nb[0]].center); }
  });
  for (const [c, m] of items) {
    if (!game.item[c]) { world.remove(m); items.delete(c); continue; }
    m.userData.gem.position.y = s * (0.38 + 0.06 * Math.sin(t * 3 + c));
    m.userData.gem.rotation.y = t * 1.6;
  }
  for (const b of game.bombs) {
    if (!bombs.has(b)) { bombs.set(b, bombMesh(s)); world.add(bombs.get(b)); stand(bombs.get(b), cells[b.cell].center, cells[cells[b.cell].nb[0]].center); }
  }
  for (const [b, m] of bombs) {
    if (!game.bombs.includes(b)) { world.remove(m); bombs.delete(b); boom(cells[b.cell]); continue; }
    const beat = 1 + 0.08 * Math.sin(t * (6 + (FUSE - b.t) * 8));
    m.scale.setScalar(beat);
    m.userData.spark.scale.setScalar(0.7 + Math.random() * 0.6);
  }
  for (const [c, left] of game.flames) {
    if (!flames.has(c)) {
      flames.set(c, fireball());
      world.add(flames.get(c));
      stand(flames.get(c), cells[c].center, cells[c].corners[0]);
      puff(cells[c]);
    }
    burn(flames.get(c), 1 - left / FLAME, t);
  }
  rise(dt);
  FLAMES.offset.set(0, -t * 1.5);   // (the fire's pixels running up)
  flash.intensity *= Math.exp(-dt * 7);
  for (const [c, m] of flames) if (!game.flames.has(c)) { world.remove(m); flames.delete(c); }
  // the buddies: between the cells of their step, facing their way; one blown spins and shrinks away
  game.players.forEach((p, i) => {
    const b = buddies[i];
    if (p.to >= 0) b.face.copy(cells[p.to].center).sub(cells[p.cell].center);
    pos.copy(cells[p.cell].center);
    if (p.to >= 0) pos.lerp(cells[p.to].center, p.t);
    const hop = p.to >= 0 ? Math.abs(Math.sin(p.t * Math.PI)) * s * 0.12 : 0;
    stand(b.g, pos, b.face, hop);
    if (!p.alive) {
      b.gone = Math.min(1, b.gone + dt * 1.5);
      b.g.scale.setScalar(Math.max(0.001, 1 - b.gone));
      b.g.rotateY(b.gone * 12);
    }
  });
  // the camera: behind and above you, its forward carried along the sphere (kept a tangent where you stand)
  const me = buddies[0].g.position.clone().normalize();
  view.fwd.addScaledVector(me, -view.fwd.dot(me)).normalize();
  const goal = me.clone().multiplyScalar(R + s * 6.5 * view.zoom).addScaledVector(view.fwd, -s * 4.5 * view.zoom);
  camera.position.lerp(goal, 1 - Math.exp(-dt * 8));
  camera.up.copy(me);
  const shake = new THREE.Vector3().randomDirection().multiplyScalar(s * 0.35 * view.shake);
  view.shake *= Math.exp(-dt * 7);
  camera.lookAt(me.clone().multiplyScalar(R).addScaledVector(view.fwd, s * 1.2).add(shake));
  showHud();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

function layout() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', layout);
layout();
newGame(Number(query.get('seed')) || Math.floor(Math.random() * 1e6));
camera.position.copy(buddies[0].g.position.clone().normalize().multiplyScalar(R * 3));
frame();
