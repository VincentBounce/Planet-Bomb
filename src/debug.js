// The developer's tools, never published (pages.yml and tools/bundle.py leave this file out): a Debug button beside New
// game, laying one of each item round you and a dummy, a buddy standing still, on the free cell nearest you.
import { addBuddy, game, layItems } from './main.js';
import { button } from './ui.js';

button(document.getElementById('bar'), 'Debug', 'One of each item round you, and a dummy standing still beside you', () => {
  layItems();
  const { cells, wall, item, players } = game, mine = cells[players[0].cell];
  const free = cells.filter((c) => !wall[c.id] && !c.pent && !item[c.id] && !players.some((p) => p.alive && p.cell === c.id));
  const spot = free.reduce((a, b) => (b.center.dot(mine.center) > a.center.dot(mine.center) ? b : a));
  addBuddy(game.addPlayer({ name: 'Dummy', color: 0xb8b8c8, bot: true, idle: true }, spot.id));
});
