// The developer's tools, never published (pages.yml and tools/bundle.py leave this file out): a Debug button beside New
// game, laying one of each item round you and a dummy, a buddy standing still, on the free cell nearest you; online,
// the way to the room and back shown, and &autoplay: a page playing by itself, a test player.
import { addBuddy, game, layItems, query, seat, view } from './main.js';
import { ROOM, net, send, timing } from './online.js';
import { button } from './ui.js';

button(document.getElementById('bar'), 'Debug', 'One of each item round you, and a dummy standing still beside you', () => {
  layItems();
  const { cells, wall, item, players } = game, mine = cells[players[0].cell];
  const free = cells.filter((c) => !wall[c.id] && !c.pent && !item[c.id] && !players.some((p) => p.alive && p.cell === c.id));
  const spot = free.reduce((a, b) => (b.center.dot(mine.center) > a.center.dot(mine.center) ? b : a));
  addBuddy(game.addPlayer({ name: 'Dummy', color: 0xb8b8c8, bot: true, idle: true }, spot.id));
});

// online: the way to the room and back (ms), its middle and its most over the last 10 s, and the times your walker was
// put back where the room has it
if (ROOM) {
  net.lag = Number(query.get('lag')) || 0;   // (&lag=200: a far player's way, ms there and back)
  const shown = document.getElementById('hint').appendChild(document.createElement('div')), pings = [];   // (under the keys, in their frame)
  setInterval(() => {
    if (timing.ping) pings.splice(0, pings.push(timing.ping) - 10);
    send({ ping: Date.now() });
    const middle = [...pings].sort((a, b) => a - b)[pings.length >> 1] ?? 0;
    shown.innerText = `ping ${middle} ms (max ${Math.max(0, ...pings)}) · put back ${timing.parted}${timing.log.length ? `\nlast: ${timing.log.at(-1)}` : ''}`;
  }, 1000);
  button(document.getElementById('bar'), 'Copy', 'The ping and the last 10 put backs, to paste', () => navigator.clipboard.writeText(`${shown.innerText}\n${timing.log.join('\n')}`));
}

// &autoplay: now and then a click on a free cell within a few steps that you can get to, now and then a bomb
if (query.has('autoplay')) {
  setInterval(() => {
    const p = game.players[seat], { cells, wall } = game;
    if (!p.alive) return;
    const near = cells.filter((c) => !wall[c.id] && !c.pent && c.center.distanceTo(cells[p.cell].center) < 0.25 && game.wayTo(p, c.id) >= 0);
    if (near.length) view.goal = near[Math.floor(Math.random() * near.length)].id;
    if (Math.random() < 0.3) game.dropBomb(p);
  }, 1200);
}
