// Pure logic shared by the app, the import tool and the tests. No DOM here.

export const TIME_ZONE = 'America/Bahia';
// Sets starting before 06:00 belong to the previous festival day (the night before).
export const DAY_STARTS_AT = 6 * 60;
export const COLUMNS = ['ID', 'Title', 'Stage', 'Start Date', 'Start Time', 'End Date', 'End Time', 'Time Zone'];

/* ---------- CSV ---------- */

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head = [], ...body] = rows;
  const keys = head.map(k => k.trim());
  return body
    .filter(r => r.some(v => v.trim()))
    .map(r => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

export function toCsv(rows) {
  const q = v => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [COLUMNS, ...rows.map(r => COLUMNS.map(c => r[c] ?? ''))].map(r => r.map(q).join(',')).join('\n') + '\n';
}

/* ---------- Time: every time is Bahia wall-clock time, held as minutes ---------- */

export function toMinutes(date, time) {
  const d = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date), t = /^(\d\d?):(\d\d)/.exec(time);
  return d && t ? Date.UTC(d[1], d[2] - 1, d[3], t[1], t[2]) / 60000 : NaN;
}
export const clock = m => new Date(m * 60000).toISOString().slice(11, 16);
export const dateOf = m => new Date(m * 60000).toISOString().slice(0, 10);
export const festivalDay = m => dateOf(m - DAY_STARTS_AT);

export function duration(mins) {
  const h = Math.floor(mins / 60), m = mins % 60;
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ') || '0m';
}

export function bahiaNow(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(now).map(x => [x.type, x.value]));
  return toMinutes(`${p.year}-${p.month}-${p.day}`, `${p.hour}:${p.minute}`);
}

/* ---------- Schedule ---------- */

export const validId = id => /^[a-z][a-z0-9]{1,7}$/.test(id);

export function toSets(rows) {
  const seen = new Set();
  return rows.map(r => {
    const start = toMinutes(r['Start Date'], r['Start Time']);
    const end = toMinutes(r['End Date'], r['End Time']);
    let id = r.ID || '';
    if (!validId(id) || seen.has(id)) id = '';   // still shown, but can't be favorited
    seen.add(id);
    return { id, title: r.Title, stage: r.Stage, start, end, day: festivalDay(Number.isNaN(start) ? 0 : start) };
  }).filter(s => s.title && s.stage && s.end > s.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

// Pairs of sets that overlap by at least a minute. Back-to-back sets don't clash.
export function findClashes(sets) {
  const out = [], list = [...sets].sort((a, b) => a.start - b.start);
  list.forEach((a, i) => {
    for (const b of list.slice(i + 1)) {
      if (b.start >= a.end) break;
      out.push({ a, b, start: b.start, end: Math.min(a.end, b.end) });
    }
  });
  return out;
}

/* ---------- Share links:  #name=Ana&picks=bcd-fgh-jkm ---------- */

// One line, no control or text-direction characters, 40 characters at most.
export const cleanName = n => Array.from(
  (n || '').replace(/[\p{Cc}\s‪-‮⁦-⁩​‎‏﻿]+/gu, ' ').trim(),
).slice(0, 40).join('').trim();

const encode = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

export function buildShareHash(ids, name = '') {
  const n = cleanName(name);
  return `#${n ? `name=${encode(n)}&` : ''}picks=${ids.join('-')}`;
}

// Accepts a hash, a full link, or a whole chat message with the link inside it.
export function parseShare(text) {
  const re = /(?:^|\s|#|%23)(?:name=([^\s&]*)&)?picks=([^\s&]*)/i;
  let m = re.exec(text || '');
  if (!m) { try { m = re.exec(decodeURIComponent(text)); } catch { /* not a link */ } }
  if (!m) return null;
  let name = '';
  try { name = cleanName(decodeURIComponent(m[1] || '')); } catch { /* damaged name, ignore it */ }
  const ids = [...new Set(m[2].toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))].slice(0, 1000);
  return ids.length ? { name, ids } : null;
}

export function splitKnown(ids, byId) {
  return { known: ids.filter(id => byId.has(id)), unknown: ids.filter(id => !byId.has(id)) };
}

/* ---------- Group picks ---------- */

// Like parseShare: accepts a hash, a full link, or a whole chat message. Codes ignore case.
export function parseGroup(text) {
  const m = /(?:^|\s|#|%23)group(?:=|%3D)([a-z0-9]{3,64})(?![a-z0-9])/i.exec(text || '');
  return m ? m[1].toLowerCase() : null;
}
// What someone types as the group code: the code itself, or the link that has it.
export function parseCode(text) {
  const t = (text || '').trim();
  return parseGroup(t) ?? (/^[a-z0-9]{3,64}$/i.test(t) ? t.toLowerCase() : null);
}

// What changed on this phone since the server last confirmed `base`.
export const diffPicks = (base, mine) => ({
  add: [...mine].filter(id => !base.includes(id)),
  remove: base.filter(id => !mine.has(id)),
});

// The server's answer, plus anything tapped here while the request was on its way.
export function mergePicks(server, sent, current) {
  const out = new Set(server);
  for (const id of current) if (!sent.has(id)) out.add(id);
  for (const id of sent) if (!current.has(id)) out.delete(id);
  return out;
}

// set ID -> members who favorited it. My own picks come from this phone, so counts react at once.
export function tally(members, myId, mine) {
  const out = new Map();
  for (const m of members) {
    for (const id of m.id === myId ? mine : m.picks) {
      if (!out.has(id)) out.set(id, []);
      out.get(id).push(m);
    }
  }
  return out;
}
