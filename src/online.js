// Online: a room's game (?room=), run by its server (server/worker.js) by these same rules, 60 times a second; this page
// draws the game it gets and sends your steps and bombs, under a nickname drawn once and kept by this browser.
const SERVER = 'wss://planet-bomb.tessera-server.workers.dev';
export const ROOM = new URLSearchParams(location.search).get('room');

// a nickname: an adjective and an animal, drawn at random
const ADJECTIVES = ['Brave', 'Sneaky', 'Fuzzy', 'Lucky', 'Grumpy', 'Swift', 'Sleepy', 'Jolly', 'Clumsy', 'Mighty', 'Tiny', 'Wild', 'Shy', 'Bold', 'Dizzy', 'Fancy'];
const ANIMALS = ['Otter', 'Badger', 'Gecko', 'Panda', 'Moose', 'Ferret', 'Koala', 'Lynx', 'Puffin', 'Walrus', 'Yak', 'Newt', 'Hedgehog', 'Llama', 'Toucan', 'Wombat'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const NICKNAME = localStorage.getItem('planetbomb.name') ?? `${pick(ADJECTIVES)} ${pick(ANIMALS)}`;
localStorage.setItem('planetbomb.name', NICKNAME);

// a new room's name, for a link
export const newRoom = () => Math.random().toString(36).slice(2, 8);

let socket;
// the states come 60 times a second, but unevenly (two at once, then none for a while): kept in a queue, played DELAY
// behind the server's time, each walker's step and each bomb's fuse and slide blended between the two around it
const DELAY = 60;            // (ms)
const queue = [];
let shown = null, behind = Infinity;   // (behind: the least a state has taken to come, the server's clock apart)
// your seat (−1: a room full, watching): your walker not played behind but ahead, by your own page (main.js), its place
// taken from the server's only when they part: the server's step on none of the cells your page went by lately (the
// server a way-and-back behind it: far, a step or more)
export let mine = -1;
const way = [];   // (the cells your page went by lately, the last one its own)
const WAY = 6;
const WHERE = ['cell', 'to', 't', 'warp', 'go', 'next'];
// (to watch it, debug.js: the way to the room and back, in ms, and the times your walker was put back where the room has it)
export const timing = { ping: 0, parted: 0, log: [] };   // (log: the last put backs, your page's way and the room's step)

// in the room of size f: board(m) for each game it starts (its f, seed, people, walls, items and your seat), gone()
// when the server is out of reach; current(): the page's game
export function join(f, current, board, gone) {
  socket = new WebSocket(`${SERVER}/room/${ROOM}?f=${f}&name=${encodeURIComponent(NICKNAME)}`);
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.pong) return void (timing.ping = Date.now() - m.pong);
    if (m.seed === undefined) {
      queue.push(m);
      behind = Math.min(behind, Date.now() - m.at);
      const p = current().players[mine], q = m.players[mine];
      if (p && way.at(-1) !== p.cell) way.splice(0, way.push(p.cell) - WAY);
      if (p && !p.warp && ![q.cell, q.to].some((c) => c >= 0 && (c === p.to || way.includes(c)))) {
        timing.log.splice(0, timing.log.push(`${new Date().toLocaleTimeString()} page ${way.join('›')}→${p.to} t${p.t.toFixed(2)} go${p.go}, room ${q.cell}→${q.to} t${q.t.toFixed(2)} go${q.go} next${q.next}`) - 10);
        for (const k of WHERE) p[k] = structuredClone(q[k]);   // (parted)
        timing.parted++;
      }
      return;
    }
    queue.length = way.length = 0;
    shown = null;
    mine = m.seat;
    board(m);
  };
  socket.onclose = gone;
}
export const send = (m) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(m));

// the game as it was DELAY ago: the states due laid into the page's, then the walkers and bombs blended toward the next
export function show(game) {
  const now = Date.now() - behind - DELAY;
  while (queue.length && queue[0].at <= now) apply(game, (shown = queue.shift()));
  const next = queue[0];
  if (!shown || !next) return;
  const k = (now - shown.at) / (next.at - shown.at), mix = (a, b) => a + (b - a) * k;
  shown.players.forEach((a, i) => {
    if (i === mine) return;
    const b = next.players[i], p = game.players[i];
    if (a.cell === b.cell && a.to === b.to) p.t = mix(a.t, b.t);   // (the same step)
    if (a.warp && b.warp) p.warp.t = mix(a.warp.t, b.warp.t);
  });
  for (const a of shown.bombs) {
    const b = next.bombs.find((x) => x.id === a.id), bomb = game.bombs.find((x) => x.id === a.id);
    if (!b) continue;
    bomb.t = mix(a.t, b.t);
    if (a.slide && b.slide && a.cell === b.cell) bomb.slide.u = mix(a.slide.u, b.slide.u);
  }
}

// a state laid into the page's game: each bomb and blast its object kept by its id (main.js draws them by it)
function apply(game, m) {
  m.players.forEach((q, i) => {
    const p = game.players[i], where = i === mine && WHERE.map((k) => [k, p[k]]);   // (yours: where your page has it)
    Object.assign(p, q, { warp: q.warp && { ...q.warp } }, where && Object.fromEntries(where));   // (its own warp: blended)
  });
  merge(game.bombs, m.bombs);
  merge(game.blasts, m.blasts);
  game.flames.clear();
  for (const [c, t] of m.flames) game.flames.set(c, t);
  for (const [c, v] of m.wall) game.wall[c] = v;
  for (const [c, v] of m.item) game.item[c] = v;
}
function merge(list, now) {
  const kept = new Map(list.map((x) => [x.id, x]));
  list.length = 0;
  for (const x of now) list.push(Object.assign(kept.get(x.id) ?? {}, x, x.slide && { slide: { ...x.slide } }));   // (its own: blended)
}
