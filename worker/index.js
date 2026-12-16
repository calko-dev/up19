// Group picks for the UP19 app: one Cloudflare Worker and one small D1 database.
// Everything is a POST with a JSON body, sent as text/plain so phones skip the CORS preflight:
//   { code }                                  read the group
//   { code, id, name, add, join: true }       join (safe to repeat)
//   { code, id, add, remove }                 send changes
//   { code, id, name }                        change name
//   { code, id, leave: true }                 leave
// Each one answers { members: [{ id, name, picks, updated }] }.
// Members with hidden = 1 are left out of everyone's answer but their own, so their app carries on as normal.
// Anyone holding the group code is trusted: they can read everything and edit any member.

import { cleanName, validId } from '../lib.js';

const MAX_MEMBERS = 100, MAX_PICKS = 1000, MAX_BODY = 32000;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
const reply = (status, body) => Response.json(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store' } });

const TABLE = "CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, name TEXT NOT NULL, picks TEXT NOT NULL DEFAULT '[]', updated INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0)";
const JOIN = `INSERT INTO members (id, name, picks, updated)
  SELECT ?1, ?2, '[]', ?3 WHERE (SELECT COUNT(*) FROM members) < ${MAX_MEMBERS} ON CONFLICT (id) DO NOTHING`;
const RENAME = 'UPDATE members SET name = ?2, updated = ?3 WHERE id = ?1';
// One statement, so two phones saving at the same moment can't overwrite each other.
const CHANGE = `UPDATE members SET updated = ?4, picks = (SELECT json_group_array(value) FROM (
    SELECT value FROM json_each(members.picks) WHERE value NOT IN (SELECT value FROM json_each(?3))
    UNION SELECT value FROM json_each(?2) LIMIT ${MAX_PICKS})) WHERE id = ?1`;

const ids = v => (Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && validId(x)))].slice(0, MAX_PICKS) : []);
const ready = new WeakSet();

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'POST') return reply(405, { error: 'method' });
    let body;
    try {
      const text = await request.text();
      if (text.length > MAX_BODY) return reply(413, { error: 'size' });
      body = JSON.parse(text);
    } catch { return reply(400, { error: 'json' }); }
    if (!env.GROUP_CODE) return reply(503, { error: 'setup' });
    if (body?.code !== env.GROUP_CODE.trim()) return reply(403, { error: 'code' });

    try {
      const db = env.DB, now = Date.now(), steps = [];
      if (!ready.has(db)) { await db.prepare(TABLE).run(); ready.add(db); }

      if (body.id !== undefined) {
        if (typeof body.id !== 'string' || !/^[\w-]{8,64}$/.test(body.id)) return reply(400, { error: 'id' });
        if (body.leave) steps.push(db.prepare('DELETE FROM members WHERE id = ?1').bind(body.id));
        else {
          if (body.join || body.name !== undefined) {
            const name = typeof body.name === 'string' ? cleanName(body.name) : '';
            if (!name) return reply(400, { error: 'name' });
            steps.push(db.prepare(body.join ? JOIN : RENAME).bind(body.id, name, now));
          }
          const add = ids(body.add), remove = ids(body.remove);
          if (add.length || remove.length) steps.push(db.prepare(CHANGE).bind(body.id, JSON.stringify(add), JSON.stringify(remove), now));
        }
      }
      steps.push(db.prepare('SELECT id, name, picks, updated FROM members WHERE hidden = 0 OR id = ?1 ORDER BY name COLLATE NOCASE, id').bind(body.id ?? ''));
      const rows = (await db.batch(steps)).at(-1).results;
      return reply(200, { members: rows.map(r => ({ ...r, picks: JSON.parse(r.picks) })) });
    } catch (e) {
      console.error(e);
      return reply(500, { error: 'server' });
    }
  },
};
