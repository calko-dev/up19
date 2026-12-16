import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildShareHash, parseShare, splitKnown, findClashes, toSets, parseCsv, festivalDay, toMinutes } from '../lib.js';
import { LANGUAGES, detectLanguage } from '../i18n.js';
import { merge } from '../tools/import-csv.js';

const row = (Title, Stage, t1, t2, d = '2026-12-27') => ({ Title, Stage, 'Start Date': d, 'Start Time': t1, 'End Date': d, 'End Time': t2, 'Time Zone': 'America/Bahia' });
const stages = [{ name: 'Beach Club', emoji: '🏖️', color: '#F6BF26' }];
const first = rows => merge([], [], rows, stages).sets;

test('share links survive names with symbols, accents and emoji', () => {
  for (const name of ['', 'Ana', 'João & Zé #1', "D'Ávila (100%)", '👩‍🚀 Lu', 'a=b&picks=zzz'])
    assert.deepEqual(parseShare('https://x.github.io/up19/' + buildShareHash(['bcd', 'fgh'], name)), { name, ids: ['bcd', 'fgh'] });
});
test('links are found inside messages and damaged links do not crash', () => {
  assert.deepEqual(parseShare('look! https://x.io/#name=Ana&picks=bcd-fgh. see you').ids, ['bcd', 'fgh']);
  assert.deepEqual(parseShare('https://x.io/%23picks%3Dbcd-fgh').ids, ['bcd', 'fgh']);
  assert.deepEqual(parseShare('#picks=BCD-bcd&utm=1').ids, ['bcd']);
  assert.deepEqual(parseShare('#name=%E0%A4%A&picks=bcd'), { name: '', ids: ['bcd'] });
  for (const t of ['', null, 'hello', 'https://x.io/', '#picks=', '100%']) assert.equal(parseShare(t), null);
});
test('unknown IDs are separated out', () => {
  assert.deepEqual(splitKnown(['bcd', 'zzz'], new Map([['bcd', {}]])), { known: ['bcd'], unknown: ['zzz'] });
});
test('back-to-back sets do not clash, overlaps do', () => {
  const s = toSets(first([row('A', 'Beach Club', '12:00', '13:00'), row('B', 'Main', '13:00', '14:00'), row('C', 'Main', '13:30', '15:00')]));
  assert.deepEqual(findClashes(s).map(c => c.a.title + c.b.title + (c.end - c.start)), ['BC30']);
});
test('sets before 06:00 belong to the night before', () => {
  assert.equal(festivalDay(toMinutes('2027-01-01', '05:30')), '2026-12-31');
  assert.equal(festivalDay(toMinutes('2027-01-01', '06:30')), '2027-01-01');
});
test('IDs survive time changes, TBA slots being named, typo fixes and new stages', () => {
  const a = first([row('🏖️ Jula', 'Beach Club', '12:00', '13:00'), row('🏖️ TBA', 'Beach Club', '13:00', '14:00'), row('🏖️ Northen Lights', 'Beach Club', '14:00', '15:00')]);
  const id = Object.fromEntries(a.map(r => [r.Title, r.ID]));
  const b = merge(a, [], [row('🏖️ Jula', 'Beach Club', '18:00', '19:00'), row('🏖️ Belisa', 'Beach Club', '13:00', '14:00'), row('🏖️ Northern Lights', 'Beach Club', '14:00', '15:00')], stages);
  assert.deepEqual(Object.fromEntries(b.sets.map(r => [r.Title, r.ID])), { Jula: id.Jula, Belisa: id.TBA, 'Northern Lights': id['Northen Lights'] });
  const c = merge(b.sets, [], [row('🌀 Someone', 'Chill Out', '12:00', '15:00')], stages);
  assert.equal(c.sets.length, 4);
  assert.deepEqual(c.stages[1], { name: 'Chill Out', emoji: '🌀', color: '#E67C73' });
});
test('a dropped set is retired and gets its old ID back if it returns', () => {
  const a = first([row('Jula', 'Beach Club', '12:00', '13:00'), row('Eder', 'Beach Club', '13:00', '14:00')]);
  const b = merge(a, [], [row('Jula', 'Beach Club', '12:00', '13:00')], stages);
  assert.equal(b.retired[0].ID, a[1].ID);
  const c = merge(b.sets, b.retired, [row('Jula', 'Beach Club', '12:00', '13:00'), row('Eder', 'Beach Club', '16:00', '17:00')], stages);
  assert.equal(c.sets[1].ID, a[1].ID);
  assert.equal(c.retired.length, 0);
});
test('published data is valid', () => {
  const rows = parseCsv(readFileSync(new URL('../data/sets.csv', import.meta.url), 'utf8')), sets = toSets(rows);
  assert.equal(sets.length, rows.length);
  assert.equal(new Set(sets.map(s => s.id)).size, rows.length);
  assert.ok(sets.every(s => s.id));
});
test('every language has the same texts, and index.html only uses existing ones', () => {
  const shape = l => Object.entries(l).map(([k, v]) => `${k}:${typeof v}`).sort();
  for (const l of Object.values(LANGUAGES)) assert.deepEqual(shape(l), shape(LANGUAGES['en-US']));
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const [, key] of html.matchAll(/data-i18n="(\w+)"/g)) assert.equal(typeof LANGUAGES['pt-BR'][key], 'string', key);
});
test('the phone language picks the starting language, Portuguese otherwise', () => {
  assert.equal(detectLanguage(['pt-PT', 'en']), 'pt-BR');
  assert.equal(detectLanguage(['fr', 'en-GB', 'pt']), 'en-US');
  assert.equal(detectLanguage(['de']), 'pt-BR');
});
test('a renamed stage still matches files that use its old name', () => {
  const renamed = [{ name: 'Main Stage', emoji: 'M', color: '#039BE5', formerly: ['Main Floor'] }];
  const a = merge([], [], [row('Alok', 'Main Stage', '18:00', '20:00')], renamed);
  const b = merge(a.sets, [], [row('Alok', 'Main Floor', '19:00', '21:00')], renamed);
  assert.deepEqual(b.sets.map(s => [s.ID, s.Stage]), [[a.sets[0].ID, 'Main Stage']]);
  assert.equal(b.stages.length, 1);
});
