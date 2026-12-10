// The developer's tools, never published (pages.yml and tools/bundle.py leave this file out), in a frame of their own
// right of the keys', hidden till G: Items, one of each item round you and a dummy, a buddy standing still, on the free cell nearest
// you; Empty, Walls only, Walls + Pipes, a board bared (solo); You or AI, your seat played by you or by this page (a test player); online, the way to the room and back, the
// put backs, Copy.
import { addBuddy, drawBoard, game, layItems, newGame, query, seat, view } from './main.js';
import { ROOM, net, send, timing } from './online.js';
import { button, tabs } from './ui.js';

// its frame, right of the keys': its buttons, then online its lines
const frame = Object.assign(document.createElement('div'), { className: 'panel' });
const row = Object.assign(frame.appendChild(document.createElement('div')), { style: 'display:flex;gap:8px' });
document.getElementById('panels').appendChild(frame);
// (hidden at first, shown and hidden again by G)
frame.hidden = true;
addEventListener('keydown', (e) => { if (e.code === 'KeyG') frame.hidden = !frame.hidden; });

button(row, 'Items', 'One of each item round you, and a dummy standing still beside you', () => {
  layItems();
  const { cells, wall, item, players } = game, mine = cells[players[0].cell];
  const free = cells.filter((c) => !wall[c.id] && !c.pent && !item[c.id] && !players.some((p) => p.alive && p.cell === c.id));
  const spot = free.reduce((a, b) => (b.center.dot(mine.center) > a.center.dot(mine.center) ? b : a));
  addBuddy(game.addPlayer({ name: 'Dummy', color: 0xb8b8c8, bot: true, idle: true }, spot.id));
});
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

// online: the way to the room and back (ms), its middle and its most over the last 10 s, and the times your walker was
// put back where the room has it, the last one told
if (ROOM) {
  net.lag = Number(query.get('lag')) || 0;   // (&lag=200: a far player's way, ms there and back)
  const shown = Object.assign(frame.appendChild(document.createElement('div')), { style: 'line-height:1.6;margin-top:6px' }), pings = [];
  setInterval(() => {
    if (timing.ping) pings.splice(0, pings.push(timing.ping) - 10);
    send({ ping: Date.now() });
    const middle = [...pings].sort((a, b) => a - b)[pings.length >> 1] ?? 0;
    shown.innerText = `ping ${middle} ms (max ${Math.max(0, ...pings)}) · put back ${timing.parted} · drops ${timing.drops}${timing.log.length ? `\nlast: ${timing.log.at(-1)}` : ''}`;
  }, 1000);
  button(row, 'Copy', 'The ping and the last 10 put backs, to paste', () => navigator.clipboard.writeText(`${shown.innerText}\n${timing.log.join('\n')}`));
}

// the AI: your seat played by the bots' own mind (game.js's botThink), its steps and bombs asked as your keys ask them
// (a step: the cell clicked)
setInterval(() => {
  const p = game.players[seat];
  if (ai && p.alive && p.to < 0 && !p.warp) game.botThink(p, 0.05, { move: (q, c) => { view.goal = c; }, dropBomb: (q) => game.dropBomb(q) });
}, 50);
