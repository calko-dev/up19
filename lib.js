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

/* ---------- Search ---------- */

export const fold = s => (s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
export const PARTS = { morning: [360, 720], afternoon: [720, 1080], evening: [1080, 1440], night: [1440, 1800] };   // minutes into a festival day

const WEEKDAYS = [/^(sun(day)?|dom(ingo)?)$/, /^(mon(day)?|seg(unda)?)$/, /^(tue(s|sday)?|ter(ca)?)$/, /^(wed(nesday)?|qua(rta)?)$/,
  /^(thu(rs?|rsday)?|qui(nta)?)$/, /^(fri(day)?|sex(ta)?)$/, /^(sat(urday)?|sab(ado)?)$/];
const PART_WORDS = { morning: 'morning', manha: 'morning', afternoon: 'afternoon', tarde: 'afternoon', evening: 'evening', noite: 'evening', night: 'night', madrugada: 'night' };
const FILLER = /^(at|on|the|in|of|as|a|o|de|da|do|dia|day|feira)$/;
const month = w => (/^(dec(ember)?|dez(embro)?)$/.test(w || '') ? 12 : /^(jan(uary|eiro)?)$/.test(w || '') ? 1 : 0);

// Understands names, days and times in English and Portuguese, in any order: "alok", "22h", "qua 22h", "30 dec night".
// days: the festival days. today: the current one, or null. Returns
//   days   the days asked for, or null for any     time   minutes since midnight, or null
//   part   a key of PARTS, or null                 now    true for what's on right now
//   words  what's left, to look for in names       plain  true when nothing but words was found
export function parseQuery(text, days, today = null) {
  const words = fold(text).replace(/(\d)\s+(am|pm|h)\b/g, '$1$2').replace(/-feira\b/g, '').split(/[\s,]+/).filter(Boolean);
  const out = { days: null, time: null, part: null, now: false, words: [], plain: true };
  const addDays = list => { out.days = [...new Set([...(out.days ?? []), ...list])].sort(); };
  const onDate = (d, m) => days.filter(x => +x.slice(8) === d && (!m || +x.slice(5, 7) === m));
  for (let i = 0; i < words.length; i++) {
    const w = words[i], next = /^(de|of)$/.test(words[i + 1] || '') ? i + 2 : i + 1;
    let m;
    if ((m = /^(\d\d?)(?::|h)([0-5]\d?)?(?:min|h)?(am|pm)?$/.exec(w)) || (m = /^(\d\d?)()(am|pm)$/.exec(w))) {
      let hour = +m[1];
      if (m[3]) hour = hour % 12 + (m[3] === 'pm' ? 12 : 0);
      if (hour <= 24) { out.time = hour % 24 * 60 + +((m[2] || '0').padEnd(2, '0')); continue; }
    }
    if ((m = /^(\d\d?)\/(\d\d?)$/.exec(w))) {
      const hit = onDate(+m[1], +m[2]);                       // 30/12, or 12/30
      addDays(hit.length ? hit : onDate(+m[2], +m[1])); continue;
    }
    if ((m = /^(\d\d?)(?:st|nd|rd|th)?$/.exec(w))) {
      const n = +m[1];
      if (month(words[next])) { addDays(onDate(n, month(words[next]))); i = next; continue; }
      if (onDate(n).length) { addDays(onDate(n)); continue; }
      if (n <= 24 && w === m[1]) { out.time = n % 24 * 60; continue; }
    }
    if (month(w) && /^\d\d?(st|nd|rd|th)?$/.test(words[i + 1] || '')) { addDays(onDate(parseInt(words[i + 1], 10), month(w))); i++; continue; }
    const weekday = WEEKDAYS.findIndex(r => r.test(w));
    if (weekday >= 0) { addDays(days.filter(d => new Date(d + 'T00:00Z').getUTCDay() === weekday)); continue; }
    if (PART_WORDS[w]) { out.part = PART_WORDS[w]; continue; }
    if (/^(now|agora)$/.test(w)) { out.now = true; continue; }
    if (/^(today|hoje)$/.test(w)) { addDays(today ? [today] : []); continue; }
    if (/^(tomorrow|amanha)$/.test(w)) { addDays(today ? days.filter(d => d > today).slice(0, 1) : []); continue; }
    out.words.push(w);
  }
  out.plain = !out.days && out.time === null && !out.part && !out.now;
  if (!out.plain) out.words = out.words.filter(w => !FILLER.test(w));
  return out;
}

const tight = s => fold(s).replace(/[^\p{L}\p{N}]+/gu, '');
export const hasWords = (set, words) => words.every(w => fold(`${set.title} ${set.stage}`).includes(w) || (tight(w) && tight(set.title).includes(tight(w))));
// "mon" is a day, but also how "Monolink" starts: names that begin with the text are worth showing too.
export const startsName = (set, text) => ` ${fold(set.title)}`.includes(` ${fold(text).trim()}`);
// A clock time on a festival day. Hours before 06:00 are the end of that night.
export const momentOn = (day, time) => toMinutes(day, '00:00') + time + (time < DAY_STARTS_AT ? 1440 : 0);
export function inPart(set, part) {
  const zero = toMinutes(set.day, '00:00'), [from, to] = PARTS[part];
  return set.start < zero + to && set.end > zero + from;
}

function distance(a, b) {
  let prev = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1]));
    prev = cur;
  }
  return prev[b.length];
}
// Misspelled names: "alock" finds Alok.
export function similarSets(sets, text, max = 5) {
  const q = tight(text);
  if (q.length < 3) return [];
  const limit = q.length <= 5 ? 1 : 2;
  return sets.map(s => {
    const tries = [tight(s.title), ...s.title.split(/\s+/).map(tight)].flatMap(x => [x, x.slice(0, q.length)]);
    return [Math.min(...tries.map(x => distance(q, x))), s];
  }).filter(([d]) => d <= limit).sort((a, b) => a[0] - b[0] || a[1].start - b[1].start).slice(0, max).map(([, s]) => s);
}
