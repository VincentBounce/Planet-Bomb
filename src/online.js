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
// in the room of size f: board(m) for each game it starts (its f, seed, people, walls, items and your seat), state(m)
// 60 times a second, gone() when the server is out of reach
export function join(f, board, state, gone) {
  socket = new WebSocket(`${SERVER}/room/${ROOM}?f=${f}&name=${encodeURIComponent(NICKNAME)}`);
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.seed !== undefined) board(m);
    else state(m);
  };
  socket.onclose = gone;
}
export const send = (m) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(m));

// the game as the server sent it, laid into the page's: each bomb and blast its object kept by its id (main.js draws
// them by it)
export function apply(game, m) {
  m.players.forEach((q, i) => Object.assign(game.players[i], q));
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
  for (const x of now) list.push(Object.assign(kept.get(x.id) ?? {}, x));
}
