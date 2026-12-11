// Planet Bomb's rooms online: a room (a Durable Object, one per link's ?room=) runs a game by the page's own rules
// (../src/game.js, the same file), 60 times a second, and sends each of its players the game as it is; a player sends
// back its steps and bombs. Its seats as many as its planet holds (game.js's seatsOf): the people playing take the bots'
// seats, given back to bots as they leave or watch; a page may come in watching (&watch), playing later. Its host, the
// first in it (the next one when it leaves), sets its size, for the next round, and starts a new game.
// The lobby (one Durable Object) keeps the rooms with people in them, as the rooms tell it: GET /rooms, the pages' list.
// Deployed by tools/ship.sh (wrangler deploy) when it or the rules change.
import { SEATS, makeGame, seatsOf } from '../src/game.js';

const TICK = 1000 / 60;   // (ms)
const AGAIN = 4;          // a game over: the next one in so many seconds
// (a player's own, sent each tick; the rest of it known by the page from the start)
const SHOWN = ['cell', 'to', 't', 'alive', 'bombs', 'fire', 'speed', 'curse', 'climb', 'punch', 'shield', 'warp', 'from', 'go', 'bot', 'name', 'picked', 'ack'];   // (ack: a person's last command walked)
const shown = (p) => Object.fromEntries(SHOWN.map((k) => [k, p[k] ?? null]));
// the pages allowed: the published game, the developer's
const allowed = (origin) => origin === 'https://vincentbounce.github.io' || /^http:\/\/localhost:\d+$/.test(origin ?? '');

// (this deployment's lobby: its rooms only, the older ones running another code)
const lobbyOf = (env) => env.LOBBY.get(env.LOBBY.idFromName(`lobby@${env.BUILD.id}`));

export default {
  fetch(request, env) {
    const origin = request.headers.get('Origin'), path = new URL(request.url).pathname;
    if (path === '/rooms') {
      if (!allowed(origin)) return new Response('Not an allowed page', { status: 403 });
      return lobbyOf(env).fetch('https://lobby/').then((r) => new Response(r.body, { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': origin } }));
    }
    const room = path.match(/^\/room\/([a-z0-9]{1,16})$/)?.[1];
    if (!room || request.headers.get('Upgrade') !== 'websocket') return new Response('Planet Bomb: a room is /room/<name>, by a WebSocket', { status: 404 });
    if (!allowed(origin)) return new Response('Not an allowed page', { status: 403 });
    // (a room of this deployment: one still running an older code, its pages kept on it, is another, its own)
    return env.ROOMS.get(env.ROOMS.idFromName(`${room}@${env.BUILD.id}`)).fetch(request);
  },
};

export class Room {
  constructor(ctx, env) {
    this.env = env;
    this.people = new Map();   // socket → { seat, name } (seat −1: a room full, watching)
  }

  // a page in: playing, a bot's seat taken (a room full: none, it watches), or watching; the game sent, a first page's
  // game started, the first page the host
  fetch(request) {
    const url = new URL(request.url), [page, socket] = Object.values(new WebSocketPair());
    socket.accept();
    const name = (url.searchParams.get('name') || 'Guest').slice(0, 24);
    this.room = url.pathname.split('/').pop();
    this.host ??= socket;
    this.people.set(socket, { seat: -1, name });
    if (!this.game) this.start(Number(url.searchParams.get('f')) || 12);
    if (!url.searchParams.has('watch')) this.play(socket);
    else this.send(socket, this.board(socket));
    socket.addEventListener('message', (e) => this.heard(socket, JSON.parse(e.data)));
    socket.addEventListener('close', () => this.left(socket));
    socket.addEventListener('error', () => this.left(socket));
    return new Response(null, { status: 101, webSocket: page });
  }

  // a new game of f (the host's size for it, else the last), the people playing in its first seats (as many as it has:
  // the others watch), the others bots
  start(f) {
    this.f = this.size ?? f;
    this.size = null;
    this.seed = Math.floor(Math.random() * 1e6);
    const seats = seatsOf(this.f);
    this.game = makeGame(this.f, this.seed, SEATS.slice(0, seats).map((p) => ({ ...p, bot: true })));
    let next = 0;
    for (const person of this.people.values()) {
      if (person.seat < 0) continue;
      person.seat = next < seats ? next++ : -1;
      this.seated(person.seat, person.name);
    }
    this.wall = [...this.game.wall];
    this.item = [...this.game.item];
    this.over = 0;
    this.last = Date.now();
    clearInterval(this.ticking);
    this.ticking = setInterval(() => this.tick(), TICK);
    for (const socket of this.people.keys()) this.send(socket, this.board(socket));
    this.tell();
  }
  // a page playing: a bot's seat taken, if there is one; a page watching: its seat given back to the bot
  play(socket) {
    const person = this.people.get(socket);
    person.seat = this.game.players.findIndex((p) => p.bot);
    this.seated(person.seat, person.name);
    this.send(socket, this.board(socket));
    this.tell();
  }
  watch(socket) {
    const person = this.people.get(socket);
    this.seated(person.seat, null);
    person.seat = -1;
    this.send(socket, this.board(socket));
    this.tell();
  }
  // the lobby told who is here (none: the room out of its list), each telling after the one before (else an older one,
  // come last, would undo a newer)
  tell() {
    const all = [...this.people.values()], body = JSON.stringify({ room: this.room, f: this.f, people: all.filter((p) => p.seat >= 0).map((p) => p.name), watching: all.filter((p) => p.seat < 0).length });
    this.telling = (this.telling ?? Promise.resolve()).then(() => lobbyOf(this.env).fetch('https://lobby/', { method: 'POST', body })).catch(() => {});
  }
  // (a seat a person's, or back to a bot's: name null)
  seated(seat, name) {
    if (seat >= 0) Object.assign(this.game.players[seat], name ? { bot: false, name, go: 0, clock: 0.2 } : { bot: true, name: SEATS[seat].name });
  }

  // the game as the page of socket makes it again: its size, its seed, its seats; the walkers, walls and items as they
  // are now (a game going on: the walkers away from their spawns); its seat (−1: watching), whether it is the host, the
  // size set for the next round
  board(socket) {
    const { players, wall, item } = this.game;
    return { f: this.f, seed: this.seed, people: players.map(({ name, color, bot }) => ({ name, color, bot })), players: players.map(shown), wall, item,
      seat: this.people.get(socket).seat, host: socket === this.host, size: this.size };
  }

  heard(socket, m) {
    const p = this.game?.players[this.people.get(socket)?.seat];
    if (m.ping) return this.send(socket, { pong: m.ping });   // (a page timing its way here and back)
    if (m.play) return p ? undefined : this.play(socket);
    if (m.watch) return p ? this.watch(socket) : undefined;
    // (the host's: a size for the next round, a new game now)
    if (socket === this.host && m.size) {
      this.size = Math.max(2, Math.min(18, 2 * Math.round(Number(m.size) / 2)));
      for (const other of this.people.keys()) this.send(other, { size: this.size });
    }
    if (socket === this.host && m.new) return this.start(this.f);
    if (!p || p.bot) return;
    // a page's frames, in its order (game.js's command), each walked for its own time as long as the time gone here
    // allows (no walker faster than this clock), its bomb dropped where its frame left it
    for (const k of Array.isArray(m.do) ? m.do : []) {
      const dt = Math.min(Math.max(0, Number(k.dt) || 0), 0.05, p.clock);
      p.clock -= dt;
      this.game.command(p, { dt, move: Number.isInteger(k.move) ? k.move : -1, go: Math.sign(Number(k.go) || 0) });
      if (k.bomb) this.game.dropBomb(p);
      p.ack = k.n;
    }
  }

  left(socket) {
    const { seat } = this.people.get(socket) ?? {};
    if (!this.people.delete(socket)) return;
    if (this.game) this.seated(seat, null);
    if (socket === this.host) {   // (the host gone: the next page in its place)
      this.host = this.people.keys().next().value ?? null;
      if (this.host) this.send(this.host, { host: true });
    }
    this.tell();
    if (!this.people.size) { clearInterval(this.ticking); this.game = null; }   // (an empty room: nothing runs)
  }

  // a tick: the game on by the time gone, then sent: the walkers, bombs, flames and blasts, the walls and items changed
  tick() {
    const now = Date.now(), gone = (now - this.last) / 1000, dt = Math.min(0.05, gone), g = this.game;
    this.last = now;
    g.update(dt, null);   // (the people's steps: their commands, heard())
    for (const p of g.players) if (!p.bot) p.clock = Math.min(0.5, p.clock + gone);   // (the time a person may walk: all the time gone, a late tick's too)
    const changed = (was, is) => is.flatMap((v, c) => (v !== was[c] ? [[c, (was[c] = v)]] : []));
    const state = {
      at: now,   // (the page plays the states by it, a moment behind: evenly, however the network brings them)
      players: g.players.map(shown),
      time: g.time, bombs: g.bombs, flames: [...g.flames], blasts: g.blasts,
      wall: changed(this.wall, g.wall), item: changed(this.item, g.item),
    };
    for (const p of g.players) p.picked = null;   // (sent once: a sound)
    const text = JSON.stringify(state);
    for (const socket of this.people.keys()) this.send(socket, text);
    // (over: one left standing, or none of the people playing left, if some played; the next game a moment later)
    const alive = g.players.filter((p) => p.alive);
    if (!this.over && (alive.length <= 1 || (g.players.some((p) => !p.bot) && !alive.some((p) => !p.bot)))) this.over = now;
    if (this.over && now - this.over > AGAIN * 1000) this.start(this.f);
  }

  send(socket, m) {
    try { socket.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch { this.left(socket); }
  }
}

// the lobby: the rooms with people in them, { f, people (their names) } by room's name, kept by its storage
export class Lobby {
  constructor(ctx) {
    this.storage = ctx.storage;
  }
  async fetch(request) {
    if (request.method !== 'POST') return Response.json([...(await this.storage.list())].map(([room, r]) => ({ room, ...r })));
    const { room, f, people } = await request.json();
    if (people.length) await this.storage.put(room, { f, people });
    else await this.storage.delete(room);
    return new Response(null, { status: 204 });
  }
}
