#!/usr/bin/env node
// Merge a set-times CSV into data/sets.csv without ever changing an existing set's ID.
//
//   node tools/import-csv.js new-times.csv          merge and write
//   node tools/import-csv.js new-times.csv --dry    only show what would change
//   node tools/import-csv.js                        fill in blank IDs and check data/sets.csv
//
// Only stages present in the new file are touched, so a file with just one new stage is fine.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { COLUMNS, TIME_ZONE, parseCsv, toCsv, toMinutes, validId } from '../lib.js';

const LETTERS = 'bcdfghjkmnpqrstvwxz', CHARS = LETTERS + '23456789'; // no vowels, no look-alikes
const PALETTE = ['#E67C73', '#33B679', '#B39DDB', '#F4511E', '#C0CA33', '#F48FB1', '#4DB6AC', '#A1887F'];
const EMOJI = /^(?:[0-9#*]️?⃣|\p{Extended_Pictographic}|\p{So}|\p{Emoji_Modifier}|️|‍)+/u;

const key = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const placeholder = r => /^(tba|tbc|tbd)$/.test(key(r.Title));
const start = r => toMinutes(r['Start Date'], r['Start Time']);
const end = r => toMinutes(r['End Date'], r['End Time']);
const show = r => `${r.Title} (${r.Stage}, ${r['Start Date']} ${r['Start Time']}–${r['End Time']})`;

function similar(a, b) { // spelling fixes: up to about 1 letter in 5 differs
  a = key(a); b = key(b);
  let prev = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1]));
    prev = cur;
  }
  return prev[b.length] <= Math.max(a.length, b.length) / 5;
}

export function merge(current, retired, incoming, stages) {
  const log = [], used = new Set([...current, ...retired].map(r => r.ID).filter(Boolean));
  const newId = () => {
    for (;;) {
      const id = LETTERS[randomInt(LETTERS.length)] + CHARS[randomInt(CHARS.length)] + CHARS[randomInt(CHARS.length)];
      if (!used.has(id)) { used.add(id); return id; }
    }
  };
  stages = stages.map(s => ({ ...s }));

  const fresh = incoming.map((r, i) => {
    const emoji = EMOJI.exec(r.Title)?.[0] ?? '';
    const stage = stages.find(s => s.formerly?.includes(r.Stage))?.name ?? r.Stage;   // a stage renamed in stages.json
    const row = { ...r, Stage: stage, Title: r.Title.slice(emoji.length).trim(), 'Time Zone': r['Time Zone'] || TIME_ZONE };
    const at = `Row ${i + 2}`;
    if (!row.Title || !row.Stage) throw new Error(`${at}: missing title or stage`);
    if (!(end(row) > start(row))) throw new Error(`${at}: bad dates or times for "${row.Title}"`);
    if (row['Time Zone'] !== TIME_ZONE) throw new Error(`${at}: time zone must be ${TIME_ZONE}`);
    if (!stages.some(s => s.name === row.Stage)) {
      const color = PALETTE.find(c => !stages.some(s => s.color === c)) ?? '#90A4AE';
      stages.push({ name: row.Stage, emoji: emoji || '🎵', color });
      log.push(`New stage: ${row.Stage} (${color}, edit data/stages.json to change it)`);
    }
    return row;
  });

  const touched = new Set(fresh.map(r => r.Stage));
  const old = [...current.filter(r => touched.has(r.Stage)), ...retired];
  const isRetired = new Set(retired);
  const match = new Map(), taken = new Set();
  const pass = test => {
    const pairs = [];
    for (const n of fresh) if (!match.has(n)) for (const o of old) if (!taken.has(o) && o.ID && test(n, o)) pairs.push([isRetired.has(o) ? 1 : 0, Math.abs(start(n) - start(o)), n, o]);
    pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [, , n, o] of pairs) if (!match.has(n) && !taken.has(o)) { match.set(n, o); taken.add(o); }
  };
  const sameStage = (n, o) => n.Stage === o.Stage, sameStart = (n, o) => start(n) === start(o);
  const sameTitle = (n, o) => key(n.Title) === key(o.Title);
  pass((n, o) => n.ID && n.ID === o.ID);                                             // the file already carries IDs
  pass((n, o) => sameStage(n, o) && sameTitle(n, o) && sameStart(n, o));             // unchanged
  pass((n, o) => sameStage(n, o) && sameTitle(n, o) && !placeholder(n));             // moved in time
  pass((n, o) => sameStage(n, o) && sameStart(n, o) && similar(n.Title, o.Title));   // spelling fixed
  pass((n, o) => sameStage(n, o) && sameStart(n, o) && placeholder(o));              // TBA slot got a name
  pass((n, o) => sameTitle(n, o) && !placeholder(n) && !isRetired.has(o));           // moved to another stage

  for (const n of fresh) {
    const o = match.get(n);
    if (!o) {
      n.ID = validId(n.ID ?? '') && !used.has(n.ID) ? n.ID : newId();
      used.add(n.ID);
      log.push(`Added    ${n.ID}  ${show(n)}`);
    } else {
      n.ID = o.ID;
      if (isRetired.has(o)) log.push(`Restored ${n.ID}  ${show(n)}`);
      else if (show(o) !== show(n)) log.push(`Changed  ${n.ID}  ${show(o)}  ->  ${show(n)}`);
    }
  }
  const gone = current.filter(r => touched.has(r.Stage) && !taken.has(r));
  gone.forEach(r => log.push(`Removed  ${r.ID}  ${show(r)}`));

  const sets = [...current.filter(r => !touched.has(r.Stage)), ...fresh]
    .sort((a, b) => start(a) - start(b) || a.Stage.localeCompare(b.Stage));
  for (const s of sets) if (!s.ID) { s.ID = newId(); log.push(`ID added ${s.ID}  ${show(s)}`); }
  const ids = sets.map(s => s.ID), bad = ids.filter((id, i) => !validId(id) || ids.indexOf(id) !== i);
  if (bad.length) throw new Error(`Invalid or duplicate IDs: ${bad.join(', ')}`);
  for (const name of new Set(sets.map(s => s.Stage))) {
    const list = sets.filter(s => s.Stage === name);
    list.slice(1).forEach((s, i) => { if (start(s) < end(list[i])) log.push(`Check:   ${show(list[i])} overlaps ${show(s)} on the same stage`); });
  }
  return { sets, retired: [...retired.filter(r => !taken.has(r)), ...gone.filter(r => r.ID)], stages, log };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), dry = args.includes('--dry'), file = args.find(a => !a.startsWith('--'));
  const at = f => fileURLToPath(new URL(`../data/${f}`, import.meta.url));
  const csv = p => (existsSync(p) ? parseCsv(readFileSync(p, 'utf8')) : []);
  try {
    const incoming = file ? parseCsv(readFileSync(file, 'utf8')) : [];
    const missing = file ? COLUMNS.slice(1, 7).filter(c => !(c in (incoming[0] ?? {}))) : [];
    if (missing.length) throw new Error(`The file has no rows or is missing columns: ${missing.join(', ')}`);
    const out = merge(csv(at('sets.csv')), csv(at('retired.csv')), incoming, JSON.parse(readFileSync(at('stages.json'), 'utf8')));
    console.log(out.log.join('\n') || 'No changes.');
    console.log(`\n${out.sets.length} sets${dry ? ' (dry run, nothing written)' : ''}`);
    if (!dry) {
      writeFileSync(at('sets.csv'), toCsv(out.sets));
      writeFileSync(at('retired.csv'), toCsv(out.retired));
      writeFileSync(at('stages.json'), `[\n${out.stages.map(s => `  { ${Object.entries(s).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')} }`).join(',\n')}\n]\n`);
    }
  } catch (e) { console.error(`Import stopped, nothing written. ${e.message}`); process.exit(1); }
}
