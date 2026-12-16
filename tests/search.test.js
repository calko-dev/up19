import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, toSets, parseQuery, hasWords, startsName, similarSets, momentOn, inPart, clock, dateOf } from '../lib.js';

const sets = toSets(parseCsv(readFileSync(new URL('../data/sets.csv', import.meta.url), 'utf8')));
const days = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];
const q = (text, today) => {
  const r = parseQuery(text, days, today);
  return [r.days?.map(d => +d.slice(8)).join('+') ?? null, r.time === null ? null : clock(r.time), r.part, r.now, r.words.join(' ')];
};

test('times, the ways people type them', () => {
  for (const t of ['22h', '22:00', '22h00', '22', '10pm', '10 pm', '22 h', 'at 22h', 'às 22h', '22:']) assert.deepEqual(q(t), [null, '22:00', null, false, ''], t);
  assert.equal(q('22h30')[1], '22:30');
  assert.equal(q('12am')[1], '00:00');
  assert.equal(q('24h')[1], '00:00');
  assert.equal(q('22:3')[1], '22:30');
});
test('days, in English and Portuguese', () => {
  for (const t of ['30', '30 dec', 'dec 30', '30th', '30/12', '12/30', 'wed', 'Wednesday', 'qua', 'quarta-feira', '30 de dezembro', 'dia 30']) assert.deepEqual(q(t), ['30', null, null, false, ''], t);
  assert.equal(q('sunday')[0], '27+3');
  assert.equal(q('1')[0], '1');
  assert.equal(q('sáb')[0], '2');
  assert.equal(q('5 jan')[0], '');
  assert.equal(q('hoje', '2026-12-29')[0], '29');
  assert.equal(q('amanhã', '2026-12-29')[0], '30');
});
test('combinations, in any order', () => {
  for (const t of ['30 dec 22h', '22h qua', 'wed at 10pm', '30/12 22:00']) assert.deepEqual(q(t), ['30', '22:00', null, false, ''], t);
  assert.deepEqual(q('30 dez madrugada'), ['30', null, 'night', false, '']);
  assert.deepEqual(q('alok 27'), ['27', null, null, false, 'alok']);
  assert.deepEqual(q('beach sat morning'), ['2', null, 'morning', false, 'beach']);
  assert.equal(q('agora')[3], true);
});
test('names stay names', () => {
  assert.deepEqual(q('Charlotte de Witte'), [null, null, null, false, 'charlotte de witte']);
  assert.equal(parseQuery('b2b', days).plain, true);
  const find = t => sets.filter(s => hasWords(s, parseQuery(t, days).words)).map(s => s.title);
  assert.deepEqual(find('vin'), ['Vintage Culture', 'Alok B2B Vintage Culture']);
  assert.deepEqual(find('culture alok'), ['Alok B2B Vintage Culture']);
  assert.ok(sets.every(s => startsName(s, s.title) && hasWords(s, parseQuery(s.title, days).words) || !parseQuery(s.title, days).plain));
});
test('every artist can be found by typing their full name', () => {
  for (const s of sets) {
    const r = parseQuery(s.title, days);
    assert.ok(r.plain ? hasWords(s, r.words) : startsName(s, s.title), s.title);
  }
});
test('misspellings get suggestions', () => {
  assert.deepEqual(similarSets(sets, 'alock').map(s => s.title), ['Alok', 'Alok B2B Vintage Culture']);
  assert.equal(similarSets(sets, 'charlote')[0].title, 'Charlotte de Witte');
  assert.deepEqual(similarSets(sets, 'zzzzzz'), []);
  assert.deepEqual(similarSets(sets, 'al'), []);
});
test('hours after midnight belong to the night before', () => {
  assert.equal(dateOf(momentOn('2026-12-30', 120)), '2026-12-31');
  assert.equal(dateOf(momentOn('2026-12-30', 1320)), '2026-12-30');
  assert.deepEqual(sets.filter(s => s.day === '2026-12-30' && inPart(s, 'night')).map(s => s.title), ['Yara', 'Umber Vamber', 'Phagos Sonnus', 'Gahara']);
});
