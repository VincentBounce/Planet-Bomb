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
// the rooms with people in them, from the server's lobby: [{ room, f, people (their names) }]
export const rooms = () => fetch(`${SERVER.replace('wss', 'https')}/rooms`).then((r) => r.json());

let socket;
// the states come 60 times a second, but unevenly (two at once, then none for a while): kept in a queue, played DELAY
// behind the server's time, each walker's step and each bomb's fuse and slide blended between the two around it
const DELAY = 60;            // (ms)
const queue = [];
let shown = null, behind = Infinity;   // (behind: the least a state has taken to come, the server's clock apart)
// your seat (−1: a room full, watching): your walker not played behind but ahead, by your page: each frame of yours a
// command (game.js's command), numbered, walked at once and sent; at each state, your walker set as the server has it
// (its place, its speed and curse: all of it, the latest), then the commands it has not walked yet (after its ack, the
// last it walked) walked again over it: the same steps
export let mine = -1;
const pending = [];
let made = 0;
// (to watch it, debug.js: the way to the room and back, in ms, and the times your walker was put back elsewhere than
// your page had it, the last ones told; lag: a far player's way, in ms there and back, played by holding the messages)
export const timing = { ping: 0, parted: 0, log: [], drops: 0 };   // (drops: the times the room was out of reach)
export const net = { lag: 0 };

// in the room of size f: board(m) for each game it starts (its f, seed, people, walls, items and your seat), gone()
// when the server is out of reach; current(): the page's game
export function join(f, current, board, gone) {
  socket = new WebSocket(`${SERVER}/room/${ROOM}?f=${f}&name=${encodeURIComponent(NICKNAME)}`);
  socket.onclose = () => {   // (out of reach, a network's hiccup: gone() told, in again a second later, a seat taken anew)
    timing.drops++;
    gone();
    setTimeout(() => join(f, current, board, gone), 1000);
  };
  socket.onmessage = (e) => (net.lag ? setTimeout(() => heard(e), net.lag / 2) : heard(e));
  function heard(e) {
    const m = JSON.parse(e.data);
    if (m.pong) return void (timing.ping = Date.now() - m.pong);
    if (m.seed === undefined) {
      queue.push(m);
      behind = Math.min(behind, Date.now() - m.at);
      const game = current(), p = game.players[mine], q = m.players[mine];
      if (!p) return;
      while (pending.length && pending[0].n <= q.ack) pending.shift();
      const page = `${p.cell}→${p.to} t${p.t.toFixed(2)}`;
      Object.assign(p, structuredClone(q));
      for (const k of pending) game.command(p, k);
      if (!page.startsWith(`${p.cell}→${p.to} `)) {
        timing.parted++;
        timing.log.splice(0, timing.log.push(`${new Date().toLocaleTimeString()} page ${page}, room ${q.cell}→${q.to} t${q.t.toFixed(2)} + ${pending.length} frames: ${p.cell}→${p.to} t${p.t.toFixed(2)}`) - 10);
      }
      return;
    }
    queue.length = pending.length = 0;
    shown = null;
    mine = m.seat;
    board(m);
  }
}
export function send(m) {
  const go = () => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(m));
  if (net.lag) setTimeout(go, net.lag / 2);
  else go();
}
// a frame of yours, k: { dt, move, go, bomb }: walked at once, kept till the server has walked it, sent
export function order(game, p, k) {
  k.n = ++made;
  game.command(p, k);
  pending.push(k);
  send({ do: [k] });
}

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
  m.players.forEach((q, i) => i !== mine && Object.assign(game.players[i], q, { warp: q.warp && { ...q.warp } }));   // (yours: as it comes; a warp its own: blended)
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
