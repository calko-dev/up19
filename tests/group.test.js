import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';
import { parseGroup, parseCode, diffPicks, mergePicks, tally } from '../lib.js';

// Just enough of Cloudflare's D1 on top of Node's SQLite.
function fakeD1(db = new DatabaseSync(':memory:')) {
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    run: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  return { prepare: sql => statement(sql), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
}
const CODE = 'a1b2c3d4e5f6a7b8';
function server(db) {
  const env = { DB: fakeD1(db), GROUP_CODE: CODE + '\n' };
  return async body => {
    const r = await worker.fetch(new Request('https://w.dev/', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify({ code: CODE, ...body }) }), env);
    return { status: r.status, ...(await r.json()) };
  };
}
const ana = 'ana-00000001', ze = 'ze-000000001';

test('group links are found in links and messages', () => {
  for (const s of [`#group=${CODE}`, `https://x.io/up19/#group=${CODE}`, `join us https://x.io/#group=${CODE}. bora!`, `https://x.io/%23group%3D${CODE}`]) assert.equal(parseGroup(s), CODE);
  for (const s of ['', null, '#group=', '#picks=bcd-fgh', 'our group is great']) assert.equal(parseGroup(s), null);
});
test('short codes work, in any case, typed or as a link', () => {
  for (const s of ['word', ' Word ', 'WORD', 'https://x.io/up19/#group=Word', 'oi! https://x.io/#group=word.']) assert.equal(parseCode(s), 'word');
  for (const s of ['', null, 'ab', 'two words', 'https://x.io/']) assert.equal(parseCode(s), null);
});
test('join, change, rejoin and leave', async () => {
  const call = server();
  assert.deepEqual((await call({})).members, []);
  await call({ id: ana, name: ' Ana ', join: true, add: ['bcd', 'fgh'] });
  await call({ id: ana, name: 'Ana', join: true, add: ['bcd', 'fgh'] });         // a retry after a lost answer
  const r = await call({ id: ze, name: 'Zé', join: true, add: ['bcd'] });
  assert.deepEqual(r.members.map(m => [m.name, m.picks.sort()]), [['Ana', ['bcd', 'fgh']], ['Zé', ['bcd']]]);
  const c = await call({ id: ana, add: ['jkm'], remove: ['fgh'] });
  assert.deepEqual(c.members[0].picks.sort(), ['bcd', 'jkm']);
  const renamed = (await call({ id: ana, name: ' Ana  Lu ' })).members[0];
  assert.deepEqual([renamed.name, renamed.picks.sort()], ['Ana Lu', ['bcd', 'jkm']]);
  assert.equal((await call({ id: ana, name: '' })).status, 400);
  assert.equal((await call({ id: 'nobody-0001', name: 'Ghost' })).members.length, 2);
  assert.deepEqual((await call({ id: ana, leave: true })).members.map(m => m.name), ['Zé']);
  assert.deepEqual((await call({ id: ana, add: ['bcd'] })).members.map(m => m.name), ['Zé']);   // a removed member stays removed
});
test('a hidden member disappears for everyone but themselves, and can come back', async () => {
  const db = new DatabaseSync(':memory:'), call = server(db), names = r => r.members.map(m => m.name);
  await call({ id: ana, name: 'Ana', join: true, add: ['bcd'] });
  await call({ id: ze, name: 'Zé', join: true, add: ['bcd'] });
  db.exec("UPDATE members SET hidden = 1 WHERE name = 'Ana'");
  assert.deepEqual(names(await call({})), ['Zé']);
  assert.deepEqual(names(await call({ id: ze })), ['Zé']);
  assert.deepEqual(names(await call({ id: ana, add: ['fgh'] })), ['Ana', 'Zé']);
  db.exec("UPDATE members SET hidden = 0 WHERE name = 'Ana'");
  const back = await call({ id: ze });
  assert.deepEqual(names(back), ['Ana', 'Zé']);
  assert.deepEqual(back.members[0].picks.sort(), ['bcd', 'fgh']);
});
test('bad requests are refused', async () => {
  const call = server();
  assert.equal((await call({ code: 'nope' })).status, 403);
  assert.equal((await call('not json')).status, 400);
  assert.equal((await call('null')).status, 403);
  assert.equal((await call({ id: 'x' })).status, 400);
  assert.equal((await call({ id: ana, name: ' ', join: true })).status, 400);
  assert.equal((await call('x'.repeat(40000))).status, 413);
  const r = await call({ id: ana, name: "'); DROP TABLE members;--", join: true, add: ['bcd', 'NOT AN ID', 5, null] });
  assert.deepEqual(r.members[0].picks, ['bcd']);
});
test('the group has a size limit', async () => {
  const call = server();
  let r;
  for (let i = 0; i < 102; i++) r = await call({ id: `member-${1000 + i}`, name: `M${i}`, join: true });
  assert.equal(r.members.length, 100);
});
test('two phones of the same person merge instead of overwriting', () => {
  const base = ['a1', 'b1'];
  assert.deepEqual(diffPicks(base, new Set(['b1', 'c1'])), { add: ['c1'], remove: ['a1'] });
  // The other phone added d1. While waiting, this phone added e1 and dropped c1.
  assert.deepEqual([...mergePicks(['b1', 'c1', 'd1'], new Set(['b1', 'c1']), new Set(['b1', 'e1']))].sort(), ['b1', 'd1', 'e1']);
});
test('my own picks are counted from this phone', () => {
  const members = [{ id: ana, name: 'Ana', picks: ['bcd'] }, { id: ze, name: 'Zé', picks: ['bcd', 'fgh'] }];
  const t = tally(members, ana, new Set(['fgh']));
  assert.deepEqual([...t].map(([id, who]) => [id, who.map(m => m.name)]), [['fgh', ['Ana', 'Zé']], ['bcd', ['Zé']]]);
});
