// Accounts / auth / leaderboard API.
import assert from 'node:assert/strict';
import { createServer } from '../index.js';
import { api } from './client.mjs';

const srv = createServer({ port: 0, dbFile: null, staticDir: '/nonexistent', log: false });
const port = await srv.start();
const B = `http://127.0.0.1:${port}`;
try {
  let r = await api(B, '/api/register', { username: 'ab', password: 'secret1' });
  assert.equal(r.status, 400, 'short name rejected');
  r = await api(B, '/api/register', { username: 'Alice_1', password: '123' });
  assert.equal(r.status, 400, 'short password rejected');
  r = await api(B, '/api/register', { username: 'Alice_1', password: 'secret12' });
  assert.equal(r.status, 200); assert.ok(r.body.token); assert.equal(r.body.user.rank.label, 'Unranked');
  const tok = r.body.token;
  r = await api(B, '/api/register', { username: 'alice_1', password: 'whatever1' });
  assert.equal(r.status, 409, 'names are case-insensitive unique');
  r = await api(B, '/api/login', { username: 'ALICE_1', password: 'nope-nope' });
  assert.equal(r.status, 401);
  r = await api(B, '/api/login', { username: 'alice_1', password: 'secret12' });
  assert.equal(r.status, 200);
  r = await api(B, '/api/me', null, tok);
  assert.equal(r.status, 200); assert.equal(r.body.user.name, 'Alice_1'); assert.equal(r.body.user.mmr, 1000);
  r = await api(B, '/api/me', null, 'bogus');
  assert.equal(r.status, 401);
  r = await api(B, '/api/guest', {});
  assert.equal(r.status, 200); assert.ok(r.body.user.guest);
  r = await api(B, '/api/profile/Alice_1');
  assert.equal(r.status, 200); assert.equal(r.body.user.mmr, undefined, 'MMR is private');
  r = await api(B, '/api/leaderboard');
  assert.equal(r.status, 200); assert.deepEqual(r.body.list, []);
  await api(B, '/api/logout', {}, tok);
  r = await api(B, '/api/me', null, tok);
  assert.equal(r.status, 401, 'logout revokes token');
  // rate limit
  let limitedHit = false;
  for (let i = 0; i < 25; i++) { const x = await api(B, '/api/login', { username: 'x' + i, password: 'yyyyyy' }); if (x.status === 429) { limitedHit = true; break; } }
  assert.ok(limitedHit, 'login attempts are rate limited');
  console.log('API TEST PASS');
} finally { await srv.stop(); }
