// The developer's tools, never published (pages.yml and tools/bundle.py leave this file out), in a frame of their own
// under the bar, hidden till G or its Debug button in the info (Close: away): Stop | Rec, a recording of your moves, and Copy, to paste it; Items, one of each item round you and a dummy, a buddy standing still, on the free cell nearest
// you; Empty, Walls only, Walls + Pipes, a board bared (solo); You or AI, your seat played by you or by this page (a test player); Pad auto | Pad on, the touch pad shown anyway; the frames a second and the hover's ms; online, the way to the room and back, the
// put backs, Copy.
import * as THREE from 'three';
import { addBuddy, aheads, buddies, drawBoard, fireLight, foot, game, info, layItems, looked, newGame, query, s, seat, showTouch, view } from './main.js';
import { ROUND } from './game.js';
import { ROOM, net, send, timing } from './online.js';
import { button, tabs } from './ui.js';

// its frame, under the bar: its buttons, then online its lines
const frame = Object.assign(document.createElement('div'), { className: 'panel' });
const row = Object.assign(frame.appendChild(document.createElement('div')), { style: 'display:flex;flex-direction:column;align-items:flex-start;gap:6px' });   // (a control a line)
document.getElementById('panels').appendChild(frame);
// (hidden at first, shown and hidden again by G)
frame.hidden = true;
addEventListener('keydown', (e) => { if (e.code === 'KeyG') frame.hidden = !frame.hidden; });
// (in Planet Bomb's info, at its foot's end: the info away, this frame shown; no key needed, on an iPad)
button(foot, 'Debug', 'The info away, the developer’s frame shown (G)', () => { info.hidden = true; frame.hidden = false; });

// (its first line: Close, as the info's, then Items)
const first = Object.assign(row.appendChild(document.createElement('div')), { style: 'display:flex;gap:8px' });
button(first, 'Close', 'The developer’s frame away (G)', () => { frame.hidden = true; });
button(first, 'Items', 'One of each item round you, and a dummy standing still beside you', () => {
  layItems();
  const { cells, wall, item, players } = game, mine = cells[players[0].cell];
  const free = cells.filter((c) => !wall[c.id] && !c.pent && !item[c.id] && !players.some((p) => p.alive && p.cell === c.id));
  const spot = free.reduce((a, b) => (b.center.dot(mine.center) > a.center.dot(mine.center) ? b : a));
  addBuddy(game.addPlayer({ name: 'Dummy', color: 0xb8b8c8, bot: true, idle: true }, spot.id));
});
// the touch pad (the stick, the bomb button): as the screen has it (a touch screen: shown), or shown anyway
tabs(row, [{ value: 'auto', label: 'Pad auto', title: 'The touch pad shown on a touch screen only' }, { value: 'on', label: 'Pad on', title: 'The touch pad shown here too' }], 'auto', (v) => showTouch(v === 'on' || matchMedia('(pointer: coarse)').matches));
// solo: the round's end at once, the planet's fuse burnt down to its last 3 s (online: the room's time, untouched)
if (!ROOM) button(row, 'End', 'The planet’s fuse burnt down to its last 3 s, then the planet blown off', () => { game.time = Math.max(game.time, ROUND - 3); });
// solo: a new board bared, to walk every way, you alone on it, no item nor bomb: Empty, no wall nor pipe; Walls only,
// the pillars; Walls + Pipes, the pillars and the pipes; Half crates, those and the crates on your half of the planet
// (none on: a board as played, after New game)
let bared = null;
const bare = !ROOM && tabs(row, [
  { value: 'empty', label: 'Empty', title: 'No wall nor pipe' },
  { value: 'walls', label: 'Walls only', title: 'The pillars, no pipe' },
  { value: 'pipes', label: 'Walls + Pipes', title: 'The pillars and the pipes' },
  { value: 'half', label: 'Half crates', title: 'The pillars, the pipes, and the crates on your half of the planet' }], '', (v) => {
  newGame(0);
  const { cells, wall, players } = game, pipes = v === 'pipes' || v === 'half', mine = cells[players[0].cell].center;
  for (const c of cells) {
    if (v === 'empty' || (wall[c.id] !== 'pillar' && !(v === 'half' && wall[c.id] === 'crate' && c.center.dot(mine) > 0))) wall[c.id] = null;
    if (!pipes) c.pent = false;   // (a pipe's cell: plain ground)
  }
  if (!pipes) game.twin.clear();
  game.item.fill(null);
  players.length = 1;
  drawBoard();
  bared = game;
});
setInterval(() => { if (bared && game !== bared) { bare.set(''); bared = null; } }, 200);   // (another game: none on)
// who plays your seat: you, or this page by itself (&autoplay: the AI from the start)
let ai = query.has('autoplay');
tabs(row, [{ value: 'you', label: 'You', title: 'Your keys and mouse' }, { value: 'ai', label: 'AI', title: 'This page by itself, as the bots play' }],
  ai ? 'ai' : 'you', (v) => { ai = v === 'ai'; });

// your walker drawn as itself, or as a mark on the ground where it stands, a point or a cross (turned as it faces), to
// see its way exactly (its body hidden, the mark its child: it follows it)
let look = 'buddy', worn = null;
tabs(row, [{ value: 'buddy', label: 'Buddy', title: 'Your walker as it is' }, { value: 'point', label: 'Point', title: 'A point on the ground where you stand' }, { value: 'cross', label: 'Cross', title: 'A cross on the ground where you stand, turned as you face' }],
  look, (v) => { look = v; });
const red = new THREE.MeshBasicMaterial({ color: 0xff2040, depthTest: false });
(function marked() {
  const g = buddies?.[seat]?.g;
  if (g && (worn?.parent !== g || worn.userData.look !== look)) {
    worn?.removeFromParent();
    worn = look === 'point' ? new THREE.Mesh(new THREE.SphereGeometry(s * 0.08, 12, 8), red)
      : look === 'cross' ? new THREE.Group().add(...[1, -1].map((k) => new THREE.Mesh(new THREE.BoxGeometry(s * 0.5, s * 0.02, s * 0.06), red).rotateY(k * Math.PI / 4)))
      : new THREE.Group();
    worn.userData.look = look;
    worn.renderOrder = 2;
    g.add(worn);
    g.children.forEach((m) => { if (m !== worn) m.visible = look === 'buddy'; });
  }
  requestAnimationFrame(marked);
})();
// the planet's fuse's light on or off, to see what it lights (a new board's fuse as the last chosen)
let fuseLit = true;
tabs(row, [{ value: 'on', label: 'Fuse light', title: 'The light of the planet’s fuse on' }, { value: 'off', label: 'Off', title: 'The light of the planet’s fuse off, to compare' }],
  'on', (v) => { fuseLit = v === 'on'; });
(function switched() {
  if (fireLight) fireLight.visible = fuseLit;
  requestAnimationFrame(switched);
})();
// a recording of your moves, to paste (Copy): from Rec, the keys pressed and let go, the cells clicked, and each change
// of your walker's step (from a cell to another, going on 1, stopped 0, turning back −1, warping) and of the cells shown
// ahead, each at its seconds from Rec; Stop ends it, kept till the next Rec
const rec = { on: false, start: 0, lines: [], last: '' };
tabs(row, [{ value: 'stop', label: 'Stop', title: 'Not recording: the last recording kept for Copy' }, { value: 'rec', label: 'Rec', title: 'Your keys, clicks and steps recorded, from now on' }], 'stop',
  (v) => Object.assign(rec, v === 'rec' ? { on: true, start: performance.now(), lines: [], last: '' } : { on: false }));
const note = (line) => rec.on && rec.lines.length < 5000 && rec.lines.push(`${((performance.now() - rec.start) / 1000).toFixed(2)} ${line}`);
addEventListener('keydown', (e) => e.repeat || note(`key ${e.code} down`));
addEventListener('keyup', (e) => note(`key ${e.code} up`));
document.querySelector('canvas').addEventListener('pointerdown', (e) => setTimeout(() => note(`click ${e.button ? 'right' : 'left'}, goal ${view.goal}`)));
(function watch() {
  const p = game?.players[seat], step = p && `${p.cell}→${p.to} go ${p.go ?? 0}${p.warp ? ' warp' : ''}`;
  if (rec.on && step && step !== rec.last) note(`step ${(rec.last = step)} t ${p.t.toFixed(2)}`);
  const ahead = aheads.flatMap((m) => m.userData.cells ?? []).join(' ');   // (the cells shown ahead, as they change)
  if (rec.on && ahead !== rec.ahead) note(`ahead ${(rec.ahead = ahead) || '-'}`);
  requestAnimationFrame(watch);
})();
// the frames a second, and the ms of the last cell looked for under the pointer, its most over the second (each second)
const speed = frame.appendChild(document.createElement('div'));
let frames = 0, most = 0;
(function count() { frames++; most = Math.max(most, looked); requestAnimationFrame(count); })();
setInterval(() => { speed.innerText = `${frames} fps · hover ${looked.toFixed(1)} ms (most ${most.toFixed(1)})`; frames = most = 0; }, 1000);
// (the recording, and online the ping and the last put backs)
let shown = null;
button(row, 'Copy', 'The recording, and online the ping and the last put backs, to paste', () =>
  navigator.clipboard.writeText([shown?.innerText, timing.log.join('\n'), rec.lines.join('\n')].filter(Boolean).join('\n')));

// online: the way to the room and back (ms), its middle and its most over the last 10 s, and the times your walker was
// put back where the room has it, the last one told
if (ROOM) {
  net.lag = Number(query.get('lag')) || 0;   // (&lag=200: a far player's way, ms there and back)
  shown = Object.assign(frame.appendChild(document.createElement('div')), { style: 'line-height:1.6;margin-top:6px' });
  const pings = [];
  setInterval(() => {
    if (timing.ping) pings.splice(0, pings.push(timing.ping) - 10);
    send({ ping: Date.now() });
    const middle = [...pings].sort((a, b) => a - b)[pings.length >> 1] ?? 0;
    shown.innerText = `ping ${middle} ms (max ${Math.max(0, ...pings)}) · put back ${timing.parted} · drops ${timing.drops}${timing.log.length ? `\nlast: ${timing.log.at(-1)}` : ''}`;
  }, 1000);
}

// the AI: your seat played by the bots' own mind (game.js's botThink), its steps and bombs asked as your keys ask them
// (a step: the cell clicked)
setInterval(() => {
  const p = game.players[seat];
  if (ai && p.alive && p.to < 0 && !p.warp) game.botThink(p, 0.05, { move: (q, c) => { view.goal = c; }, dropBomb: (q) => game.dropBomb(q) });
}, 50);
