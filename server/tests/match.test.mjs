// Full online match over real WebSockets: matchmaking → draft → lockstep play
// (accelerated) → forced desync + recovery → disconnect/reconnect → result + MMR.
import assert from 'node:assert/strict';
import { createServer } from '../index.js';
import { api, TestClient } from './client.mjs';

const speed = Number(process.env.SPEED || 25);
const srv = createServer({ port: 0, dbFile: null, staticDir: '/nonexistent', log: false, fillRanked: 1, draftSecs: 6, loadSecs: 10, speed, surrenderAfter: 99999 });
const port = await srv.start();
const B = `http://127.0.0.1:${port}`;
const t0 = Date.now();
const say = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
try {
  const ra = (await api(B, '/api/register', { username: 'Aster', password: 'pw123456' })).body;
  const rb = (await api(B, '/api/register', { username: 'Briar', password: 'pw123456' })).body;
  const A = new TestClient(B, ra.token, 'A', { hero: 'lyra' });
  const Bc = new TestClient(B, rb.token, 'B', { hero: 'lyra' }); // same wish: server must give B another hero
  await A.connect(); await Bc.connect();
  A.send({ op: 'queue', mode: 'ranked' }); Bc.send({ op: 'queue', mode: 'ranked' });
  const d = await A.wait((m) => m.op === 'draft', 10000);
  say('draft', d.matchId, d.slots.map((s) => `${s.team}:${s.name}`).join(' '));
  const sa = await A.wait((m) => m.op === 'start', 15000);
  const sb = await Bc.wait((m) => m.op === 'start', 15000);
  assert.equal(sa.seed, sb.seed); assert.equal(sa.humans.length, 2);
  assert.notEqual(sa.humans[0].heroId, sa.humans[1].heroId, 'unique heroes');
  assert.notEqual(sa.humans[0].team, sa.humans[1].team, 'equal MMR players split across teams');
  say('start', sa.humans.map((h) => `${h.name}=${h.heroId}/t${h.team}`).join(' '));
  const match = [...srv.matches][0];
  await A.wait((m) => m.op === 'go', 15000);

  // --- forced desync on B: tamper local state, server must detect and resync
  while (!Bc.ls || Bc.ls.game.tick < 600) await new Promise((r) => setTimeout(r, 50));
  Bc.ls.game.player.gold += 5000;
  say('tampered B at tick', Bc.ls.game.tick);
  await Bc.wait((m) => m.op === 'replay' && m.reason === 'desync', 20000);
  while (Bc.replaying || Bc.replays < 1) await new Promise((r) => setTimeout(r, 50));
  const slotB = match.slots.find((s) => s.name === 'Briar');
  const desyncsAfterFix = slotB.desyncs;
  say('B resynced; desyncs so far', desyncsAfterFix);

  // --- disconnect A, then reconnect with a fresh client using the same token
  while (A.ls.game.tick < 2400) await new Promise((r) => setTimeout(r, 50));
  A.close();
  say('A disconnected at tick', A.ls.game.tick);
  await new Promise((r) => setTimeout(r, 1500));
  const A2 = new TestClient(B, ra.token, 'A2', { hero: 'lyra' });
  await A2.connect();
  await A2.wait((m) => m.op === 'replay' && m.reason === 'reconnect', 20000);
  while (A2.replaying || A2.replays < 1) await new Promise((r) => setTimeout(r, 50));
  say('A reconnected, replayed to tick', A2.ls.game.tick);

  // --- play to the end
  const endA = await A2.wait((m) => m.op === 'end', 600000);
  const endB = await Bc.wait((m) => m.op === 'end', 60000);
  // let the clients drain the final ticks
  await new Promise((r) => setTimeout(r, 300));
  say('end', JSON.stringify(endA.results));
  assert.equal(endA.winner, endB.winner);
  assert.ok(endA.winner === 0 || endA.winner === 1);
  const hs = match.sim.stateHash();
  assert.equal(A2.ls.game.stateHash(), hs, 'reconnected client matches server state at the end');
  assert.equal(Bc.ls.game.stateHash(), hs, 'resynced client matches server state at the end');
  assert.equal(A2.ls.game.winner, match.sim.winner);
  assert.equal(slotB.desyncs, desyncsAfterFix, 'no further desyncs after recovery');
  assert.ok(!match.slots.find((s) => s.name === 'Aster').desyncs, 'A never desynced');
  assert.ok(A2.hashesSent > 20 && Bc.hashesSent > 20, 'clients reported hashes');

  const meA = (await api(B, '/api/me', null, ra.token)).body.user;
  const meB = (await api(B, '/api/me', null, rb.token)).body.user;
  say('MMR', meA.name, meA.mmr, meA.rank.label, '|', meB.name, meB.mmr, meB.rank.label);
  assert.equal(meA.ranked.games, 1); assert.equal(meB.ranked.games, 1);
  const [win, lose] = endA.results.find((r) => r.won)?.name === 'Aster' ? [meA, meB] : [meB, meA];
  assert.ok(win.mmr > 1000 && lose.mmr < 1000, 'winner gains, loser drops');
  const lb = (await api(B, '/api/leaderboard')).body.list;
  assert.equal(lb.length, 2); assert.equal(lb[0].name, win.name);
  const prof = (await api(B, '/api/profile/Aster')).body;
  assert.equal(prof.matches.length, 1); assert.equal(prof.matches[0].players.length, 10);
  say(`MATCH TEST PASS (game time ${Math.round(match.sim.time)}s, ticks ${match.sim.tick}, log entries ${match.log.length})`);
  A2.close(); Bc.close();
} finally { await srv.stop(); }
