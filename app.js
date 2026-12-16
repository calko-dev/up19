import {
  parseCsv, toSets, findClashes, clock, duration, dateOf, bahiaNow, festivalDay,
  buildShareHash, parseShare, splitKnown, cleanName,
  parseGroup, parseCode,
  PARTS, fold, parseQuery, hasWords, startsName, similarSets, momentOn, inPart, diffPicks, mergePicks, tally,
} from './lib.js';
import { LANGUAGES, detectLanguage } from './i18n.js';
import { GROUP_API } from './config.js';

const DATA_CACHE = 'up19-data';               // same name in sw.js
const DATA = ['data/sets.csv', 'data/stages.json'];
const PX = 1.15;                              // timeline pixels per minute
const GAP_MIN = 90, GAP_PX = 46;              // longer empty stretches are folded up
const GUTTER = 50, COL_MIN = 132;
const IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const $ = id => document.getElementById(id);
// Left alone, the browser puts focus on the first button, the close or back one, and may draw a ring around it.
// Focus on the sheet itself keeps screen readers and the Tab key working without that.
function openSheet(id) { const d = $(id); d.tabIndex = -1; d.showModal(); d.focus({ preventScroll: true }); }

/* ---------- Saved on this device ---------- */

const memory = {};                            // fallback when storage is blocked
function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem('up19.' + key)); return v ?? fallback; } catch { return memory[key] ?? fallback; }
}
function save(key, value) {
  memory[key] = value;
  try { localStorage.setItem('up19.' + key, JSON.stringify(value)); return true; } catch { return false; }
}
const readFavs = () => { const v = load('favorites', []); return new Set(Array.isArray(v) ? v : []); };
// Always start from what is stored now, so another open tab can't lose picks.
// IDs missing from the current schedule are kept in case the set comes back.
function changeFavs(fn) {
  const next = readFavs(); fn(next);
  favs = next;
  if (!save('favorites', [...next])) toast(t.storageBlocked);
  navigator.storage?.persist?.().catch(() => {});
  queueSync();
}

/* ---------- State ---------- */

let sets = [], byId = new Map(), stages = [], days = [], raw = [];
let favs = readFavs();
let hidden = new Set(load('hiddenStages', []));
let onlyFavs = load('onlyFavs', false) === true;
let day = null;
let offlineReady = !!navigator.serviceWorker?.controller;   // already running from the saved copy
let lang = load('lang', null);                // only saved once someone picks one
if (!LANGUAGES[lang]) lang = detectLanguage(navigator.languages ?? [navigator.language]);
let t = LANGUAGES[lang];                      // the words in the current language
let incoming = null;                          // { name, ids, selected, view }

/* ---------- Helpers ---------- */

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}
const fmt = (date, opts) => new Intl.DateTimeFormat(t.dates, { timeZone: 'UTC', ...opts }).format(new Date(date + 'T00:00Z')).replaceAll('.', '');
const dur = mins => duration(mins).replace(/m$/, t.minutes);
const longDay = d => fmt(d, { weekday: 'long', day: 'numeric', month: 'short' });
const weekday = d => fmt(d, { weekday: 'short' });
const times = s => `${clock(s.start)}–${clock(s.end)}${dateOf(s.start) !== s.day ? ` ${weekday(dateOf(s.start))}` : ''}`;
const overlapText = c => t.overlap(dur(c.end - c.start));

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const tint = hex => `rgb(${rgb(hex).map(v => Math.round(v * .3 + 255 * .7))})`;
const onColor = hex => { const [r, g, b] = rgb(hex); return r * .299 + g * .587 + b * .114 > 105 ? '#0b2230' : '#ffffff'; };
const stageOf = name => stages.find(s => s.name === name);
const stageStyle = s => ({ '--c': s.color, '--on': onColor(s.color), '--tint': tint(s.color) });

let toastTimer;
function toast(text, action, fn) {
  const [span, btn] = $('toast').children;
  span.textContent = text;
  btn.hidden = !action; btn.textContent = action || '';
  btn.onclick = () => { $('toast').hidden = true; fn?.(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000);
}

const favSets = () => sets.filter(s => favs.has(s.id));

function toggleFav(s) {
  const adding = !favs.has(s.id);
  const top = () => document.querySelector(`.set[data-id="${s.id}"]`)?.getBoundingClientRect().top;
  const before = top();
  $('toast').hidden = true;
  changeFavs(f => (adding ? f.add(s.id) : f.delete(s.id)));
  render();
  const after = top();                        // the clash banner may have come or gone above it
  if (!searching() && after != null && after !== before) scrollBy(0, after - before);
  if (adding) {
    const hits = findClashes(favSets()).filter(c => c.a === s || c.b === s);
    if (hits.length === 1) toast(t.clashesWith((hits[0].a === s ? hits[0].b : hits[0].a).title, dur(hits[0].end - hits[0].start)));
    else if (hits.length) toast(t.clashesWithMany(hits.length));
  } else toast(t.removed(s.title), t.undo, () => { changeFavs(f => f.add(s.id)); render(); });
}

/* ---------- Timeline ---------- */

// Sky colors by minutes since midnight. Late December in Pratigi: sunrise about 05:10, sunset about 18:05.
const SKY = [[0, '#141f4a'], [255, '#1b2a5c'], [290, '#5a4a86'], [312, '#f2997c'], [365, '#ffd9a8'], [480, '#bfe7ee'], [720, '#93d6e6'],
  [990, '#b5e3e6'], [1050, '#ffcf8f'], [1088, '#f0836c'], [1130, '#6a4a8c'], [1190, '#222f66'], [1440, '#141f4a']];
const isDark = m => { const t = m % 1440; return t < 300 || t >= 1110; };

function layout(list) {
  // Busy stretches keep their real length; long empty ones become a short fold.
  const runs = [];
  for (const s of list) {
    const last = runs.at(-1);
    if (last && s.start - last.end < GAP_MIN) last.end = Math.max(last.end, s.end);
    else runs.push({ start: s.start, end: s.end });
  }
  const knots = []; let y = 14;
  const gaps = [];
  runs.forEach((r, i) => {
    if (i) { gaps.push({ start: runs[i - 1].end, end: r.start, y }); y += GAP_PX; }
    knots.push([r.start, y]); y += (r.end - r.start) * PX; knots.push([r.end, y]);
  });
  const at = m => {
    if (m <= knots[0][0]) return knots[0][1] - (knots[0][0] - m) * PX;
    for (let i = 1; i < knots.length; i++) {
      const [a, ya] = knots[i - 1], [b, yb] = knots[i];
      if (m <= b) return ya + (m - a) / (b - a) * (yb - ya);
    }
    return y + (m - knots.at(-1)[0]) * PX;
  };
  return { runs, gaps, at, start: runs[0].start, end: runs.at(-1).end, height: y + 20 };
}

function sky(l) {
  const base = Math.floor(l.start / 1440) * 1440, stops = [];
  for (let d = 0; d <= 1440; d += 1440) for (const [m, c] of SKY) stops.push(`${c} ${l.at(base + d + m).toFixed(1)}px`);
  return `linear-gradient(${stops.join(',')})`;
}

function renderTimeline() {
  const visible = stages.filter(s => !hidden.has(s.name));
  let list = sets.filter(s => s.day === day && !hidden.has(s.stage));
  if (onlyFavs) list = list.filter(s => favs.has(s.id));
  const box = $('timeline');
  const left = box.querySelector('.sky')?.scrollLeft ?? 0;
  if (!list.length) {
    box.replaceChildren(h('div', { class: 'empty' },
      !sets.length ? t.loadFailed
        : !visible.length ? h('div', {}, t.stagesOff, h('br'), h('button', { class: 'solid', onclick: () => { hidden.clear(); save('hiddenStages', []); render(); } }, t.showStages))
          : onlyFavs ? h('div', {}, t.noFavs(longDay(day), hidden.size > 0), h('br'), h('button', { class: 'solid', onclick: () => setOnlyFavs(false) }, t.showSets))
            : t.noSets(longDay(day))));
    return;
  }
  const cols = visible.filter(v => list.some(s => s.stage === v.name));
  const clashing = new Set(findClashes(favSets()).flatMap(c => [c.a.id, c.b.id]));
  const l = layout(list), kids = [];

  for (let m = Math.ceil(l.start / 60) * 60; m <= l.end; m += 60) {
    if (!l.runs.some(r => m >= r.start && m <= r.end)) continue;
    const midnight = m % 1440 === 0;
    kids.push(h('div', { class: `hour${isDark(m) ? ' dark' : ''}${midnight ? ' midnight' : ''}`, style: { top: `${l.at(m)}px` } },
      h('span', {}, clock(m), midnight && h('em', {}, fmt(dateOf(m), { weekday: 'short', day: 'numeric' })))));
  }
  for (const g of l.gaps) kids.push(h('div', { class: `gap${isDark((g.start + g.end) / 2) ? ' dark' : ''}`, style: { top: `${g.y + 6}px`, height: `${GAP_PX - 12}px` } },
    (onlyFavs ? t.free : t.withoutSets)(dur(g.end - g.start))));

  for (const s of list) {
    const st = stageOf(s.stage), i = cols.indexOf(st), on = favs.has(s.id), height = l.at(s.end) - l.at(s.start) - 3;
    const clash = on && clashing.has(s.id), w = `(100% - ${GUTTER + 6}px) / ${cols.length}`;
    const fans = who.get(s.id) ?? [], others = fans.some(m => m.id !== group.id);
    kids.push(h('button', {
      class: `set${height < 50 ? ' short' : ''}${s === found || (s.id && s.id === found?.id) ? ' found' : ''}`, 'data-id': s.id, 'aria-pressed': s.id ? String(on) : null, disabled: !s.id,
      'aria-label': `${s.title}, ${s.stage}, ${times(s)}${clash ? `, ${t.clashesWithFavorite}` : ''}`,
      style: { ...stageStyle(st), top: `${l.at(s.start) + 1}px`, height: `${height}px`, left: `calc(${GUTTER}px + ${w} * ${i})`, width: `calc(${w} - 5px)` },
      onclick: () => toggleFav(s),
    },
    h('span', { class: 't' }, `${st.emoji} ${clock(s.start)}–${clock(s.end)}`),
    h('span', { class: 'n' }, s.title),
    s.id && h('span', { class: 's', 'aria-hidden': 'true' }, on ? '★' : '☆'),
    clash && h('span', { class: 'w', 'aria-hidden': 'true' }, '⚠')));
    if (others) kids.push(h('button', {          // a sibling, because a button can't hold another button
      class: `who${on ? ' on' : ''}`, 'aria-label': t.seeWho(fans.length, s.title), onclick: () => openSet(s),
      style: { ...stageStyle(st), top: `${l.at(s.end) - 2 - (height < 50 ? height / 2 + 22 : 44)}px`, left: `calc(${GUTTER}px + ${w} * ${i + 1} - 5px - 30px)` },
    }, h('span', {}, `👥 ${fans.length}`)));
  }
  const now = bahiaNow();
  if (now >= l.start && now <= l.end) kids.push(h('div', { class: 'now', style: { top: `${l.at(now)}px` } }, h('span', {}, t.now)));

  const wrap = h('div', { class: 'sky', style: { background: sky(l) } },
    h('div', { class: 'grid', style: { height: `${l.height}px`, 'min-width': `${GUTTER + 6 + cols.length * COL_MIN}px` } }, kids));
  box.replaceChildren(wrap);
  wrap.scrollLeft = left;
}

function render() {
  const focused = document.activeElement?.dataset?.id;
  const clashes = findClashes(favSets()), today = festivalDay(bahiaNow());
  renderGroup();
  $('days').replaceChildren(...days.map(d => {
    const clash = clashes.some(c => c.a.day === d), mine = favSets().filter(s => s.day === d).length;
    return h('button', { 'aria-current': d === day && 'date', 'aria-label': `${longDay(d)}${d === today ? `, ${t.today}` : ''}${mine ? `, ${t.dayFavs(mine)}` : ''}${clash ? `, ${t.hasClashes}` : ''}`, onclick: () => { goTo(d); } },
      h('span', { class: d === today && 'today' }, weekday(d)), h('b', {}, String(+d.slice(8))), h('small', {}, mine ? `★${mine}` : ''), clash && h('i', { class: 'dot' }));
  }));
  $('stages').replaceChildren(...stages.map(s => h('button', {
    'aria-pressed': String(!hidden.has(s.name)), style: stageStyle(s),
    onclick: e => {
      hidden.has(s.name) ? hidden.delete(s.name) : hidden.add(s.name);
      save('hiddenStages', [...hidden]);
      const i = [...$('stages').children].indexOf(e.currentTarget), x = $('stages').scrollLeft;
      render(); $('stages').scrollLeft = x; $('stages').children[i].focus({ preventScroll: true });
    },
  }, h('span', {}, s.emoji), ` ${s.name}`)));
  $('onlyFavs').setAttribute('aria-checked', String(onlyFavs));
  $('favCount').textContent = favSets().length;

  const here = clashes.filter(c => c.a.day === day), open = $('clashes').querySelector('details')?.open;
  $('clashes').replaceChildren(...(here.length ? [h('details', { open }, h('summary', {}, `⚠ ${t.dayClashes(here.length)}`),
    h('ul', {}, here.map(c => h('li', {}, h('b', {}, t.list(c.a.title, c.b.title)), h('br'), `${clock(c.start)}–${clock(c.end)}, ${overlapText(c)}`))))] : []));
  renderTimeline();
  renderSearch();
  if (focused) document.querySelector(`.set[data-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

function goTo(d, showNow = false) {
  day = d; render();
  const now = showNow && document.querySelector('.now');
  const over = showNow && !now && sets.some(s => s.day === d) && bahiaNow() > Math.max(...sets.filter(s => s.day === d).map(s => s.end));
  scrollTo(0, now ? Math.max(0, now.getBoundingClientRect().top + scrollY - $('top').offsetHeight - 90) : over ? document.documentElement.scrollHeight : 0);
  $('days').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
const todayInFestival = () => { const d = festivalDay(bahiaNow()); return days.includes(d) ? d : null; };
// Today at the current time; before the festival its first day, after it the last known day.
function goToNow() { goTo(todayInFestival() ?? days.find(d => d > festivalDay(bahiaNow())) ?? days.at(-1), true); }
// Before the festival, land on a day that has favorites, so new ones are in view.
function showMyPicks() {
  if (todayInFestival() || favSets().some(s => s.day === day)) return;
  const first = favSets()[0];
  if (first) goTo(first.day);
}
function setOnlyFavs(on) { onlyFavs = on; save('onlyFavs', on); $('toast').hidden = true; render(); scrollTo(0, 0); }

/* ---------- Share my picks ---------- */

const baseUrl = () => location.href.split(/[?#]/)[0];
function updateShareUrl() {
  $('shareUrl').value = baseUrl() + buildShareHash(favSets().map(s => s.id), $('shareName').value);
  $('copyLink').textContent = t.copyLink;
}
async function copy(text, field) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    if (!field) return false;
    field.focus(); field.select();
    try { return document.execCommand('copy'); } catch { return false; }
  }
}
function openShare() {
  const n = favSets().length;
  if (!n) return toast(t.shareEmpty);
  $('shareCount').textContent = t.shareCount(n);
  $('shareName').value = load('name', '');
  $('nativeShare').hidden = !navigator.share;
  $('copyLink').className = navigator.share ? 'quiet' : 'solid';
  updateShareUrl();
  openSheet('shareDialog');
}
const saveName = () => save('name', cleanName($('shareName').value));

/* ---------- Receiving picks ---------- */

function receive(share) {
  incoming = { ...share, hash: location.hash, selected: new Set(), view: newView() };
  const today = todayInFestival();
  if (today && incoming.ids.some(id => byId.get(id)?.day === today)) incoming.view.day = today;
  renderIncoming();
  if (!$('incoming').open) openSheet('incoming');
  $('incomingBody').scrollTop = 0;
}

/* The days, stages and rows shared by someone's picks and the group's */

const newView = () => ({ day: null, off: new Set() });     // day: null means all of them; off: stages turned off
const inView = (view, s) => (!view.day || s.day === view.day) && !view.off.has(s.stage);

// A day row like the calendar's, with "All" first, and the stage chips. Days without any of these sets can't be picked.
function viewControls(box, view, list, redraw) {
  const [dayRow, stageRow] = box.children, at = box.contains(document.activeElement) && document.activeElement.dataset.at;
  const tap = fn => () => { fn(); redraw(); };
  dayRow.setAttribute('aria-label', t.daysLabel); stageRow.setAttribute('aria-label', t.stagesLabel);
  dayRow.replaceChildren(
    h('button', { type: 'button', 'data-at': 'all', class: 'all', 'aria-label': t.allDays, 'aria-pressed': String(!view.day), onclick: tap(() => { view.day = null; }) }, h('b', {}, t.all)),
    ...days.map(d => h('button', { type: 'button', 'data-at': d, 'aria-label': longDay(d), 'aria-pressed': String(view.day === d), disabled: view.day !== d && !list.some(s => s.day === d), onclick: tap(() => { view.day = d; }) },
      h('span', { class: d === todayInFestival() && 'today' }, weekday(d)), h('b', {}, String(+d.slice(8))))));
  stageRow.replaceChildren(...stages.map(st => h('button', { type: 'button', 'data-at': st.name, 'aria-pressed': String(!view.off.has(st.name)), style: stageStyle(st),
    onclick: tap(() => { if (!view.off.delete(st.name)) view.off.add(st.name); }) }, h('span', {}, st.emoji), ` ${st.name}`)));
  if (at) box.querySelector(`[data-at="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
}

// Tap a set to tick it, tap its count to see who.
function pickRow(s, selected, { withDay, clashes, changed }) {
  const mine = favs.has(s.id), st = stageOf(s.stage), fans = who.get(s.id)?.length ?? 0;
  const hits = mine || !clashes ? [] : findClashes([...favSets(), s]).filter(c => c.a === s || c.b === s).map(c => (c.a === s ? c.b : c.a).title);
  const text = h('span', {}, h('b', {}, s.title), h('small', {}, `${st.emoji} ${withDay ? `${shortDay(s.day)}, ` : ''}${times(s)}`),
    mine && h('small', {}, t.owned), hits.length > 0 && h('small', { class: 'warn' }, `⚠ ${t.clashesWithYour(hits.reduce(t.list))}`));
  const box = !mine && h('input', { type: 'checkbox', 'data-tick': s.id, onchange: e => { selected[e.target.checked ? 'add' : 'delete'](s.id); changed(); } });
  if (box) box.checked = selected.has(s.id);
  return h('li', { style: { ...stageStyle(st), '--share': group && fans ? `${Math.round(fans / group.members.length * 100)}%` : '0%' } },
    h(mine ? 'div' : 'label', { class: 'pick', 'data-pick': s.id }, box || h('span', { class: 'star', 'aria-hidden': 'true' }, '★'), text),
    fans > 0 && h('button', { type: 'button', class: 'count', 'aria-label': t.seeWho(fans, s.title), onclick: () => openSet(s) }, h('span', {}, `👥 ${fans}`)));
}
// Redraws a list without losing the focused checkbox.
function fill(box, ...kids) {
  const tick = box.contains(document.activeElement) && document.activeElement.dataset.tick;
  box.replaceChildren(...kids.flat().filter(Boolean));
  if (tick) box.querySelector(`[data-tick="${CSS.escape(tick)}"]`)?.focus({ preventScroll: true });
}

function renderIncoming() {
  if (!incoming) return;
  const { view, selected } = incoming, { known, unknown } = splitKnown(incoming.ids, byId);
  const list = known.map(id => byId.get(id)).sort((a, b) => a.start - b.start);
  const fresh = list.filter(s => !favs.has(s.id)), shown = list.filter(s => inView(view, s));
  for (const id of selected) if (favs.has(id) || !byId.has(id)) selected.delete(id);
  $('incomingTitle').textContent = t.picksFrom(incoming.name);
  $('incomingView').hidden = !list.length;
  viewControls($('incomingView'), view, list, () => { renderIncoming(); $('incomingBody').scrollTop = 0; });

  const actions = () => {
    const picked = [...selected].map(id => byId.get(id)), here = fresh.filter(s => inView(view, s));
    $('incomingActions').replaceChildren(...(fresh.length ? [
      h('button', { type: 'button', id: 'addSelected', class: 'quiet', disabled: !picked.length, onclick: () => accept(picked) }, t.addSelected(picked.length)),
      h('button', { type: 'button', id: 'addAll', class: 'solid', disabled: !here.length, onclick: () => accept(here) }, t.addAllCount(here.length)),
    ] : [h('button', { type: 'button', class: 'solid', onclick: () => $('incoming').close() }, t.close)]));
  };
  const rows = l => h('ul', { class: 'picks' }, l.map(s => pickRow(s, selected, { clashes: true, changed: actions })));
  fill($('incomingBody'),
    h('p', {}, !list.length ? t.noneKnown : !fresh.length ? t.allOwned(list.length) : t.summary(list.length, list.length - fresh.length)),
    unknown.length > 0 && list.length > 0 && h('p', { class: 'hint' }, t.skipped(unknown.length)),
    list.length > 0 && !shown.length && h('p', { class: 'empty' }, t.noSetsHere),
    view.day ? shown.length > 0 && rows(shown) : days.filter(d => shown.some(s => s.day === d)).map(d => h('section', {}, h('h3', {}, longDay(d)), rows(shown.filter(s => s.day === d)))),
    !STANDALONE && !group && fresh.length > 0 && h('p', { class: 'hint' }, t.homeScreen,
      h('button', { type: 'button', style: { 'text-decoration': 'underline', 'min-height': '32px' }, onclick: async e => {
        const b = e.currentTarget;
        b.textContent = await copy(baseUrl() + buildShareHash(incoming.ids, incoming.name)) ? t.copied : t.copyFromBar;
      } }, t.copyLink)));
  actions();
}

function accept(list) {                       // only ever adds
  const added = [...list].sort((a, b) => a.start - b.start);
  changeFavs(f => added.forEach(s => f.add(s.id)));
  for (const id of ['incoming', 'setDialog', 'groupDialog']) $(id).close();
  goTo((added.find(s => s.day === todayInFestival()) ?? added[0]).day);
  const n = findClashes(favSets()).filter(c => added.includes(c.a) || added.includes(c.b)).length;
  toast(t.added(added.length, n), t.undo, () => { changeFavs(f => added.forEach(s => f.delete(s.id))); render(); });
}

function readHash(atStart = false) {
  const code = parseGroup(location.hash);
  if (code) {
    const settled = atStart && (group ? group.code === code || STANDALONE : STANDALONE && isSolo());
    if (!GROUP_API || settled) clearHash();   // the iPhone shortcut opens with its code every time
    else enterCode(code);
    return;
  }
  if (!/picks=/i.test(location.hash)) return;
  const share = parseShare(location.hash);
  if (share) receive(share);
  else { clearHash(); toast(t.emptyLink); }
}
const clearHash = () => history.replaceState(null, '', location.pathname + location.search + homeHash());

/* ---------- Home screen ---------- */

// An iPhone shortcut gets its own empty storage, and without a manifest it opens the address the page had when it was added.
// So in Safari the invite stays in the address, and the shortcut can show the list of names right away.
// Everywhere else the manifest is used as usual, and the installed app shares the browser's storage.
if (!IPHONE) document.head.append(h('link', { rel: 'manifest', href: 'manifest.webmanifest' }));
const currentCode = () => group?.code || (isSolo() ? NO_GROUP : load('invite', null));
function homeHash() {
  const code = GROUP_API && IPHONE && !STANDALONE && currentCode();
  return code ? `#group=${code}` : '';
}

const SHARE_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M8 6.500 12 2.500l4 4M8 10H5v11h14V10h-3"/></svg>';
function openInstall() {
  toggleMenu(false);
  clearHash();                                // puts the invite back in the address, ready to be saved
  const step = (text, hint, icon) => {
    const li = h('li', {}, h('div', {}, h('span', {}, text), hint && h('small', {}, hint)));
    if (icon) li.querySelector('span').insertAdjacentHTML('beforeend', icon);
    return li;
  };
  const otherBrowser = /CriOS|FxiOS|EdgiOS|GSA|Instagram|FBAN|FBAV/.test(navigator.userAgent), code = GROUP_API && currentCode();
  $('installBody').replaceChildren(h('p', {}, t.installWhy), h('ol', { class: 'steps' },
    otherBrowser && step(t.installSafari),
    step(t.installShare, t.installShareHint, SHARE_ICON),
    step(t.installAdd, t.installAddHint),
    step(t.installOpen),
    code && code !== NO_GROUP && step(t.installName(group?.name), t.installNameHint)),
  ...(code ? [h('p', { class: 'hint' }, t.installCode, h('b', {}, code))] : []));
  if (!$('installDialog').open) openSheet('installDialog');
  $('installBody').scrollTop = 0;
}

/* ---------- Group picks ---------- */

// Saved on this device: { code, id, name, base, members, updated }
//   base     my picks as the server last confirmed them; the difference from my favorites is what's left to send
//   members  the last answer, shown while offline
let group = GROUP_API ? load('group', null) : null;
let who = new Map();                          // set ID -> members who favorited it
let joining = null;                           // { code, members, pick, name, error, failed }
let groupTab = 'sets', sheetSet = null, groupDayFor = null, groupView = newView();
const chosen = new Set();                     // ticked in the top sets list
let syncTimer, syncing = false, syncAgain = false, syncFailed = '', askedAgain = false;

const setGroup = g => { group = g; save('group', g); };
const pending = () => { const d = diffPicks(group.base, favs); return d.add.length + d.remove.length > 0; };
const initials = name => Array.from(name)[0]?.toUpperCase() ?? '';

async function callGroup(body) {
  const r = await fetch(GROUP_API, {
    method: 'POST', body: JSON.stringify(body), keepalive: document.hidden,
    signal: AbortSignal.timeout?.(20000),     // festival signal: fail and retry later rather than hang
  });
  if (!r.ok) throw Object.assign(new Error('group ' + r.status), { status: r.status });
  const { members } = await r.json();
  if (!Array.isArray(members)) throw new Error('not the group server');   // a wifi login page
  return members;
}

function queueSync() {
  if (!group) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, 1200);         // wait for a burst of taps to finish
}

// Sends only what changed, then takes the server's answer. Returns an error, or null.
async function sync() {
  clearTimeout(syncTimer);
  group = GROUP_API ? load('group', null) : null;    // another tab may have synced meanwhile
  if (!group) return null;
  if (syncing) { syncAgain = true; return null; }
  syncing = true; syncAgain = false;
  const { code, id, base } = group, sent = readFavs();
  let error = null;
  try {
    const members = await callGroup({ code, id, ...diffPicks(base, sent) });
    if (group?.id === id && group.code === code) applyGroup(members, sent);
  } catch (e) { error = e; }
  syncing = false; syncFailed = !error ? '' : error.status === 403 ? 'code' : navigator.onLine === false ? 'offline' : 'server';
  renderGroup();
  if (error?.status === 403 && group && !askedAgain && !document.querySelector('dialog[open]')) { askedAgain = true; openJoin(null); }   // the code was changed
  if (!error && group && (syncAgain || pending())) queueSync();
  else if (syncFailed === 'server') { clearTimeout(syncTimer); syncTimer = setTimeout(sync, 30000); }   // online, so try again soon
  return error;
}

function applyGroup(members, sent) {
  const me = members.find(m => m.id === group.id);
  if (!me) {                                  // left from another phone, or removed
    setGroup(null); $('groupDialog').close(); render(); toast(t.groupGone);
    return;
  }
  const now = readFavs(), next = mergePicks(me.picks, sent, now);
  const same = next.size === now.size && [...next].every(id => now.has(id));
  favs = next;
  if (!same) save('favorites', [...next]);
  setGroup({ ...group, name: me.name, base: me.picks, members, updated: Date.now() });
  render();
}

/* Joining: everyone needs a group code to use the app. With one, ask if they've been here before, then show the names or ask for a new one. */

// This code means "no group": for friends who only want to pick sets and share them as a link.
const NO_GROUP = 'nogroup';
const isSolo = () => load('solo', false) === true;
const mayClose = () => !!group || isSolo();   // nobody gets past the first screen without a code

function enterCode(code) { if (code === NO_GROUP) goSolo(); else openJoin(code); }
// If this phone was in the group, the person and their picks stay on the group's list.
function goSolo() {
  const was = isSolo() && !group;
  clearTimeout(syncTimer);
  save('solo', true); setGroup(null); joining = null;
  for (const id of ['joinDialog', 'groupDialog', 'setDialog']) $(id).close();
  clearHash(); render();
  if (!was) toast(t.soloOn);
}
// Asks for a code on the first visit, once nothing else is open.
function askForCode() {
  if (GROUP_API && !mayClose() && !document.querySelector('dialog[open]')) openJoin(load('invite', null), true);
}

// step: code, ask, names, new. `quiet` means the code came from this phone, so a bad one needs no error.
async function openJoin(code, quiet = false) {
  if (group && group.code === code) { openGroup(); return; }
  const j = joining = { code, step: code ? 'ask' : 'code', members: null, pick: null, typed: '', name: group?.name || load('name', '') };
  renderJoin();
  if (!$('joinDialog').open) openSheet('joinDialog');
  if (!code) return;
  try {
    const members = await callGroup({ code });
    if (joining !== j) return;
    if (group && members.some(m => m.id === group.id)) {     // same group, new code
      setGroup({ ...group, code }); save('invite', code); clearHash();
      $('joinDialog').close(); render(); sync();
      return;
    }
    save('invite', code); clearHash();
    j.members = members;
    if (!members.length) j.step = 'new';      // nobody to find yet
  } catch (e) {
    const bad = e.status === 403;
    if (bad && load('invite', null) === code) save('invite', null);
    if (joining !== j) return;
    if (bad) { clearHash(); joinStep('code', { code: null, typed: quiet ? '' : code, error: quiet ? '' : t.groupBadCode }); return; }
    j.failed = true; j.error = joinError(e);
  }
  renderJoin();
}
const joinError = e => (e.status === 403 ? t.groupBadCode : t.groupOffline);
function joinStep(step, more = {}) {
  Object.assign(joining, { step, error: '', twin: null, pick: null }, more);
  renderJoin();
  $('joinBody').scrollTop = 0;
}

function renderJoin() {
  if (!joining) return;
  const j = joining, picked = j.members?.find(m => m.id === j.pick), waiting = j.step !== 'code' && !j.members;
  const error = h('p', { class: 'error', role: 'alert', id: 'joinError' }, j.error || '');
  const canGoBack = !waiting && (j.step === 'names' || j.step === 'new') && j.members.length > 0;
  $('joinNo').hidden = !canGoBack;
  $('joinDialog').querySelector('.x').hidden = !mayClose();
  $('joinBtn').hidden = waiting ? !j.failed : j.step === 'ask';
  $('joinDialog').querySelector('.actions').hidden = $('joinBtn').hidden && !canGoBack;
  $('joinBtn').disabled = !waiting && j.step === 'names' && !picked;
  $('joinBtn').textContent = waiting ? t.tryAgain : j.step === 'code' ? t.joinNext : j.step === 'names' ? (picked ? t.joinAs(picked.name) : t.joinPickBtn) : t.join;

  const body = (...kids) => $('joinBody').replaceChildren(...kids.filter(Boolean));
  if (waiting) return body(j.failed ? error : h('p', {}, t.joinLoading));
  if (j.step === 'code') {
    return body(h('label', {}, h('span', {}, t.joinCode), h('input', {
      id: 'joinCode', maxlength: 400, autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', value: j.typed,
      oninput: e => { j.typed = e.target.value; $('joinError').textContent = j.error = ''; },
    })), error);
  }
  if (j.step === 'ask') {
    return body(h('p', { class: 'ask' }, t.joinAsk), h('p', { class: 'hint' }, t.joinAskHint),
      h('div', { class: 'choices' },
        h('button', { type: 'button', id: 'joinYes', class: 'solid', onclick: () => joinStep('names') }, t.joinYes),
        h('button', { type: 'button', id: 'joinNew', class: 'solid', onclick: () => joinStep('new') }, t.joinNew)));
  }
  if (j.step === 'names') {
    return body(h('p', { class: 'ask' }, t.joinPick), error,
      h('div', { class: 'names' }, j.members.map(m => h('button', { type: 'button', 'aria-pressed': String(m.id === j.pick), onclick: () => { j.pick = j.pick === m.id ? null : m.id; j.error = ''; renderJoin(); } }, m.name))),
      picked && h('p', { class: 'hint' }, t.joinAsHint(picked.name)),
      h('button', { type: 'button', id: 'joinNotListed', class: 'textlink', onclick: () => joinStep('new') }, t.joinNotListed));
  }
  return body(h('label', {}, h('span', {}, t.joinName), h('input', {
    id: 'joinName', maxlength: 40, autocomplete: 'nickname', enterkeyhint: 'go', value: j.name,
    oninput: e => { j.name = e.target.value; $('joinError').textContent = j.error = ''; $('joinTwin')?.remove(); j.twin = null; },
  })), error,
  j.twin && h('button', { type: 'button', id: 'joinTwin', class: 'quiet', onclick: () => joinStep('names', { pick: j.twin }) }, t.joinThatsMe),
  h('p', {}, t.joinRemember), h('p', { class: 'hint' }, t.joinPrivacy));
}

const sameName = (members, name) => members.find(m => m.name.localeCompare(name, 'pt', { sensitivity: 'base' }) === 0);

async function submitJoin() {
  const j = joining;
  if (!j || j.busy) return;
  const fail = text => { j.error = text; renderJoin(); };
  if (j.step === 'code') {
    const code = parseCode(j.typed);
    if (code) enterCode(code); else fail(t.joinCodeMissing);
    return;
  }
  if (j.failed) { openJoin(j.code); return; }
  if (!j.members || j.step === 'ask' || (j.step === 'names' && !j.pick)) return;
  let id = j.pick, name = j.members.find(m => m.id === id)?.name;
  if (!id) {
    name = cleanName(j.name);
    if (!name) { fail(t.joinNameMissing); $('joinName').focus(); return; }
    const twin = sameName(j.members, name);
    if (twin) { j.twin = twin.id; fail(t.joinNameTaken(twin.name)); return; }
    id = j.newId ??= crypto.randomUUID();     // kept for retries, so a lost answer can't add me twice
  }
  j.busy = true; $('joinBtn').disabled = true;
  const sent = readFavs();
  try {
    const members = await callGroup({ code: j.code, id, ...(j.pick ? {} : { name, join: true }), add: [...sent] });
    if (!members.some(m => m.id === id)) { j.members = members; j.pick = null; fail(members.length >= 100 ? t.groupFull : t.groupOffline); return; }
    setGroup({ code: j.code, id, name, base: [], members, updated: 0 });
    if (!load('name', '')) save('name', name);
    save('invite', j.code); save('solo', false);
    if (!save('favorites', [...readFavs()])) toast(t.storageBlocked);
    navigator.storage?.persist?.().catch(() => {});
    applyGroup(members, sent);
    $('joinDialog').close();
    clearHash();
    showMyPicks();
    toast(t.joined);
    if (pending()) queueSync();
  } catch (e) { fail(joinError(e)); } finally { j.busy = false; if (joining === j) $('joinBtn').disabled = false; }
}

/* Looking at the group */

function ago(ms) {
  const f = new Intl.RelativeTimeFormat(t.dates, { numeric: 'auto' }), min = Math.round((ms - Date.now()) / 60000);
  return min > -1 ? f.format(0, 'second') : min > -60 ? f.format(min, 'minute') : min > -1440 ? f.format(Math.round(min / 60), 'hour') : f.format(Math.round(min / 1440), 'day');
}
const byCount = (a, b) => who.get(b.id).length - who.get(a.id).length || a.start - b.start;
const memberNames = list => [...list].sort((a, b) => (b.id === group.id) - (a.id === group.id)).map(m =>
  h('li', {}, h('button', { type: 'button', class: 'person', onclick: () => openPerson(m) },
    h('i', { 'aria-hidden': 'true' }, initials(m.name)), h('b', {}, m.id === group.id ? t.you(m.name) : m.name),
    h('small', {}, t.pickCount(picksOf(m).filter(id => byId.has(id)).length)))));
const picksOf = m => (m.id === group.id ? [...favs] : m.picks);

function openPerson(m) {
  if (m.id === group.id) { $('setDialog').close(); $('groupDialog').close(); setOnlyFavs(true); return; }
  if (!m.picks.length) return;
  receive({ name: m.name, ids: m.picks });
}

function openGroup() {
  if (!group) return;
  const today = todayInFestival();
  if (today && groupDayFor !== today) { groupView.day = today; groupDayFor = today; }   // start from today, once a day
  if (!$('groupDialog').open) chosen.clear();
  renderGroup();
  if (!$('groupDialog').open) openSheet('groupDialog');
  $('groupBody').scrollTop = 0;
  sync();
}

function renderGroup() {
  who = group ? tally(group.members, group.id, favs) : new Map();
  $('groupBtn').hidden = $('groupMe').hidden = $('nameOpt').hidden = !group;
  $('joinOpt').hidden = !GROUP_API || !!group;
  $('openImport').hidden = $('openShare').hidden = !!group;      // in a group, picks are shared on their own
  if (!group) return;
  $('groupBtn').textContent = `👥 ${group.members.length}`;
  $('groupBtn').setAttribute('aria-label', t.groupButton(group.members.length));
  $('tabSets').setAttribute('aria-pressed', String(groupTab === 'sets'));
  $('tabPeople').setAttribute('aria-pressed', String(groupTab === 'people'));
  $('groupView').hidden = groupTab !== 'sets';
  $('groupMe').textContent = t.inGroupAs(group.name);
  const why = { code: t.groupCodeChanged, offline: pending() ? t.groupPending : '', server: t.groupServer }[syncFailed] ?? '';
  $('groupStatus').replaceChildren([group.updated ? t.groupUpdated(ago(group.updated)) : '', why].filter(Boolean).join('. '),
    ...(syncFailed === 'code' ? [h('button', { type: 'button', id: 'newCode', class: 'textlink', onclick: () => { $('groupDialog').close(); openJoin(null); } }, t.enterCode)] : []));

  $('groupActions').hidden = groupTab !== 'sets';
  if (groupTab === 'people') fill($('groupBody'), h('ul', { class: 'people' }, memberNames(group.members)));
  else renderTop();
  renderSheet();
}

function renderTop() {
  const all = sets.filter(s => who.has(s.id)), list = all.filter(s => inView(groupView, s)).sort(byCount);
  for (const id of chosen) if (favs.has(id) || !byId.has(id)) chosen.delete(id);
  viewControls($('groupView'), groupView, all, () => { renderGroup(); $('groupBody').scrollTop = 0; });
  const actions = () => {
    const fresh = list.filter(s => !favs.has(s.id)), picked = [...chosen].map(id => byId.get(id)), oneDay = !!groupView.day;
    $('groupActions').replaceChildren(...[
      h('button', { type: 'button', id: 'topSelected', class: oneDay ? 'quiet' : 'solid', disabled: !picked.length, onclick: () => accept(picked) }, t.addSelected(picked.length)),
      // Not for all days: that would add nearly the whole festival.
      oneDay && h('button', { type: 'button', id: 'topAll', class: 'solid', disabled: !fresh.length, onclick: () => accept(fresh) }, t.addAllCount(fresh.length)),
    ].filter(Boolean));
  };
  fill($('groupBody'), list.length ? h('ol', { class: 'picks' }, list.map(s => pickRow(s, chosen, { withDay: !groupView.day, changed: actions }))) : h('p', { class: 'empty' }, t.groupEmpty));
  actions();
}

function openSet(s) {
  sheetSet = s.id;
  renderSheet();
  if (!$('setDialog').open) openSheet('setDialog');
}
function renderSheet() {
  const s = byId.get(sheetSet);
  if (!s || !group) return;
  const list = who.get(s.id) ?? [], on = favs.has(s.id), st = stageOf(s.stage);
  $('setTitle').textContent = s.title;
  $('setBody').replaceChildren(h('p', {}, `${st.emoji} ${s.stage}, ${longDay(s.day)}, ${times(s)}`),
    h('p', { class: 'hint' }, list.length ? t.ofGroup(list.length, group.members.length) : t.nobody),
    h('ul', { class: 'people' }, memberNames(list)));
  $('setFav').textContent = on ? t.removeFav : t.addFav;
  $('setFav').className = on ? 'quiet' : 'solid';
  $('setFav').onclick = () => toggleFav(s);
}

function openName() {
  toggleMenu(false);
  if (!group) return;
  $('newName').value = group.name; $('nameError').textContent = '';
  openSheet('nameDialog');
  $('newName').focus();
}
async function saveNewName() {
  const name = cleanName($('newName').value), error = text => { $('nameError').textContent = text; };
  if (!group || name === group.name) { $('nameDialog').close(); return; }
  if (!name) { error(t.joinNameMissing); return; }
  const twin = sameName(group.members.filter(m => m.id !== group.id), name);
  if (twin) { error(t.joinNameTaken(twin.name)); return; }
  const { code, id } = group, sent = readFavs();
  $('nameSave').disabled = true;
  try {
    const members = await callGroup({ code, id, name, ...diffPicks(group.base, sent) });   // unsent picks go along
    if (group?.id === id) {
      applyGroup(members, sent);
      save('name', name);
      $('nameDialog').close();
      if (group) toast(t.nameSaved(group.name));
      if (group && pending()) queueSync();
    }
  } catch (e) { error(joinError(e)); }
  $('nameSave').disabled = false;
}

/* ---------- Search ---------- */

let filter = {};                              // what's tapped: { day, part, now, stage }
let found = null, foundTimer;                 // the set someone just jumped to
const searching = () => !$('search').hidden;
const partHours = p => PARTS[p].map(m => String(m / 60 % 24).padStart(2, '0')).join('–');
const shortDay = d => `${weekday(d)} ${+d.slice(8)}`;

function openSearch() {
  if (searching()) return;
  filter = {}; $('searchText').value = '';
  $('toast').hidden = true;
  $('search').hidden = false;
  for (const el of [$('top'), document.querySelector('main'), $('bar')]) el.inert = true;
  document.documentElement.classList.add('searching');
  history.pushState({ search: true }, '');    // so the phone's back button closes the search
  renderSearch();
  $('searchText').focus();
}
function closeSearch() {
  if (!searching()) return;
  $('search').hidden = true;
  for (const el of [$('top'), document.querySelector('main'), $('bar')]) el.inert = false;
  document.documentElement.classList.remove('searching');
  if (history.state?.search) history.back();
}

function jumpTo(s) {
  closeSearch();
  if (hidden.delete(s.stage)) { save('hiddenStages', [...hidden]); toast(t.stageShown(s.stage)); }
  if (onlyFavs && !favs.has(s.id)) { onlyFavs = false; save('onlyFavs', false); }
  found = s;
  goTo(s.day);
  document.querySelector('.set.found')?.scrollIntoView({ block: 'center', inline: 'center' });
  clearTimeout(foundTimer);
  foundTimer = setTimeout(() => { found = null; document.querySelector('.set.found')?.classList.remove('found'); }, 4000);
}

function setFilter(key, value) { filter = { ...filter, [key]: value }; renderSearch(); $('search').scrollTop = $('searchChips').scrollLeft = 0; }

// Returns { note, groups: [[heading, sets]], suggest }. Stages that are turned off are included.
function findSets(text) {
  const today = todayInFestival(), q = parseQuery(text, days, today);
  const now = q.now || filter.now, part = filter.part ?? q.part;
  const onDays = filter.day ? [filter.day] : now ? (today ? [today] : []) : q.days ?? days;
  const pool = sets.filter(s => (!filter.stage || s.stage === filter.stage) && hasWords(s, q.words));
  const byDay = list => days.map(d => [longDay(d), list.filter(s => s.day === d)]).filter(([, l]) => l.length);
  if (now && !today) return { note: t.notOnYet, groups: [] };

  const dayText = onDays.length < days.length ? onDays.map(longDay).join(', ') : '';
  let note = '', groups;
  if (now || q.time !== null) {
    const at = d => (now ? bahiaNow() : momentOn(d, q.time));
    const playing = pool.filter(s => onDays.includes(s.day) && s.start <= at(s.day) && at(s.day) < s.end);
    const when = now ? t.rightNow : t.playingAt(clock(q.time));
    if (onDays.length === 1) {
      const next = pool.filter(s => s.day === onDays[0] && s.start > at(s.day)).slice(0, 4);
      note = now ? '' : `${dayText}, ${when}`;
      groups = [[now ? t.rightNow : t.playing, playing], [t.next, next]].filter(([, l]) => l.length);
      if (!playing.length && next.length) note = `${note ? note + ': ' : ''}${t.nothingThen}`;
    } else { groups = byDay(playing); note = dayText ? `${dayText}, ${when}` : t.everyDay(when); }
  } else {
    groups = byDay(pool.filter(s => onDays.includes(s.day) && (!part || inPart(s, part))));
    if (part && !filter.part) note = `${t.parts[part]} ${partHours(part)}`;
  }
  // "mon" may be Monday or the start of a name
  if (!q.plain && text.trim().length > 2) {
    const names = sets.filter(s => startsName(s, text));
    if (names.length) groups = [[t.byName, names], ...groups];
  }
  if (!groups.length && q.plain) {
    const close = similarSets(sets, text);
    if (close.length) return { note: '', groups: byDay(close), suggest: true };
  }
  return { note, groups };
}

function renderSearch() {
  if (!searching()) return;
  const text = $('searchText').value.trim(), today = todayInFestival(), keep = document.activeElement?.dataset?.star;
  const active = Object.values(filter).some(Boolean);
  $('searchClear').hidden = !$('searchText').value;
  const chip = (label, hours, key, value, on) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!!on), onclick: () => setFilter(key, on ? null : value) },
    label, hours && h('small', {}, hours), on && h('span', { 'aria-hidden': 'true' }, '✕'));
  const dayChips = days.map(d => chip(shortDay(d), null, 'day', d, filter.day === d));
  const nowChip = today && chip(t.rightNow, null, 'now', true, filter.now);
  const partChips = Object.keys(PARTS).map(p => chip(t.parts[p], filter.part === p ? null : partHours(p), 'part', p, filter.part === p));
  const stageChips = stages.length > 1 ? stages.map(s => chip(`${s.emoji} ${s.name}`, null, 'stage', s.name, filter.stage === s.name)) : [];

  if (!text && !active) {
    $('searchChips').hidden = true;
    const section = (title, chips) => chips.length > 0 && h('section', {}, h('h2', {}, title), h('div', { class: 'chips' }, chips));
    $('searchBody').replaceChildren(...[section(t.day, dayChips), section(t.time, [nowChip, ...partChips].filter(Boolean)), section(t.stage, stageChips)].filter(Boolean));
    return;
  }
  // Chosen filters first, then the ones that can still narrow things down.
  const on = c => c.getAttribute('aria-pressed') === 'true';
  const rows = [filter.now ? [] : dayChips, filter.now ? [nowChip] : partChips, stageChips].map(l => (l.some(on) ? l.filter(on) : l));
  const x = $('searchChips').scrollLeft;
  $('searchChips').hidden = !active;
  $('searchChips').replaceChildren(...[...rows.flat().filter(on), ...(filter.day ? rows[1] : []).filter(c => !on(c)), ...(rows[2] ?? []).filter(c => !on(c)), ...(filter.day || filter.now ? [] : rows[0])]);
  $('searchChips').scrollLeft = x;

  const { note, groups, suggest } = findSets(text), count = new Set(groups.flatMap(([, l]) => l)).size;
  const row = s => {
    const st = stageOf(s.stage), mine = favs.has(s.id), fans = who.get(s.id)?.length ?? 0;
    return h('li', { style: stageStyle(st) },
      h('button', { type: 'button', class: 'hit', onclick: () => jumpTo(s) }, h('b', {}, ...marked(s.title, text)),
        h('small', {}, `${st.emoji} ${times(s)}`, fans > 0 && h('span', { class: 'fans', 'aria-label': t.ofGroup(fans, group.members.length) }, `👥 ${fans}`))),
      s.id && h('button', { type: 'button', class: 'fav', 'data-star': s.id, 'aria-pressed': String(mine), 'aria-label': `${mine ? t.removeFav : t.addFav}: ${s.title}`, onclick: () => toggleFav(s) }, mine ? '★' : '☆'));
  };
  $('searchBody').replaceChildren(...[
    (!groups.length || suggest) && h('div', {}, h('h2', { class: 'none' }, note || (text ? t.noMatch(text) : t.noSetsHere)), suggest && h('p', {}, t.didYouMean)),
    groups.length > 0 && !suggest && !(filter.now && !note) && h('p', { role: 'status' }, note || t.setCount(count)),
    ...groups.map(([title, list]) => h('section', {}, h('h2', {}, title), h('ul', {}, list.map(row)))),
  ].filter(Boolean));
  if (keep) $('searchBody').querySelector(`[data-star="${CSS.escape(keep)}"]`)?.focus({ preventScroll: true });
}

// Marks the typed words in a title. Accents may differ, so compare letter by letter.
function marked(title, text) {
  const q = parseQuery(text, days, todayInFestival()), letters = Array.from(title), plain = letters.map(fold);
  const on = new Set();
  for (const w of q.plain || q.words.length ? q.words : [fold(text)]) {
    for (let i = 0; i < plain.length; i++) {
      let n = 0, got = '';
      while (i + n < plain.length && got.length < w.length) got += plain[i + n++];
      if (got === w) { for (let k = 0; k < n; k++) on.add(i + k); break; }
    }
  }
  const out = [];
  letters.forEach((c, i) => { const m = on.has(i), last = out.at(-1); if (last && last.m === m) last.s += c; else out.push({ m, s: c }); });
  return out.map(p => (p.m ? h('mark', {}, p.s) : p.s));
}

/* ---------- Language ---------- */

const flag = code => `icons/flag-${code}.svg`;

function showStatus() {
  $('offlineNote').replaceChildren(h('span', { 'aria-hidden': 'true' }, offlineReady ? '✓' : '✕'), offlineReady ? t.offlineSaved : t.offlineNot);
}
function applyLanguage() {
  document.documentElement.lang = lang;
  document.title = t.pageTitle;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t[el.dataset.i18n];
  for (const x of document.querySelectorAll('dialog .x')) x.setAttribute('aria-label', t.close);
  $('days').setAttribute('aria-label', t.daysLabel);
  $('stages').setAttribute('aria-label', t.stagesLabel);
  showStatus();
  $('languages').setAttribute('aria-label', t.language);
  $('languages').replaceChildren(...Object.entries(LANGUAGES).map(([code, l]) =>
    h('button', { lang: code, 'aria-current': code === lang && 'true', onclick: () => setLanguage(code) },
      h('img', { src: flag(code), alt: '', width: 20, height: 14 }), h('span', {}, l.label), code === lang && h('span', { 'aria-hidden': 'true' }, '✓'))));
  $('settingsBtn').setAttribute('aria-label', t.settings);
  $('searchBtn').setAttribute('aria-label', t.searchSets);
  $('searchText').setAttribute('aria-label', t.searchSets);
  $('searchText').placeholder = t.searchHint;
  $('searchBack').setAttribute('aria-label', t.back);
  $('searchClear').setAttribute('aria-label', t.clear);
}
function setLanguage(code) {
  lang = code; t = LANGUAGES[code];
  save('lang', code);
  $('toast').hidden = true;
  applyLanguage(); render();
  toggleMenu(false);
  $('settingsBtn').focus();
}
function toggleMenu(open) {
  $('settingsMenu').hidden = !open;
  $('settingsBtn').setAttribute('aria-expanded', String(open));
  if (open) $('settingsMenu').querySelector('button:not([hidden])')?.focus();
}

/* ---------- Data ---------- */

function useData([csv, stageJson]) {
  const nextSets = toSets(parseCsv(csv)), list = JSON.parse(stageJson);
  if (!nextSets.length || !Array.isArray(list)) throw new Error('bad data');
  raw = [csv, stageJson];
  sets = nextSets;
  byId = new Map(sets.filter(s => s.id).map(s => [s.id, s]));
  stages = list.map(s => ({ emoji: '🎵', ...s, color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#90A4AE' }));
  // A stage used in the CSV but missing from stages.json still shows up, in grey.
  for (const name of new Set(sets.map(s => s.stage))) if (!stageOf(name)) stages.push({ name, emoji: '🎵', color: '#90A4AE' });
  days = [...new Set(sets.map(s => s.day))].sort();
}
const getAll = async (suffix = '') => Promise.all(DATA.map(async u => {
  const r = await fetch(u + suffix, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${u}: ${r.status}`);
  return r.text();
}));

// The saved copy shows first; then look for newer set times whenever there is a connection.
let checked = 0;
/* ---------- App updates ---------- */

// A new version installs itself in the background, but the open page keeps running the old one until it reloads.
// Favorites, name and group live in storage, so a reload never loses them.
let hadWorker = !!navigator.serviceWorker?.controller, updateReady = false, touched = false;
const busy = () => searching() || !!document.querySelector('dialog[open]');
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (!hadWorker) { hadWorker = true; return; }                        // the very first install
  updateReady = true;
  if (!touched && !busy()) location.reload();                          // just opened, nothing to interrupt
});
addEventListener('pointerdown', () => { touched = true; }, { once: true, capture: true });
const checkVersion = () => navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});

// The button: get whatever is new, then reload either way.
async function updateApp() {
  const b = $('updateOpt'), label = b.lastElementChild;
  b.disabled = true; label.textContent = t.updating;
  try {
    const r = await fetch('data/stages.json?fresh', { cache: 'no-store', signal: AbortSignal.timeout?.(15000) });
    if (!r.ok) throw new Error('offline');
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
    const next = reg?.installing ?? reg?.waiting;
    if (next && next.state !== 'activated') await new Promise((done, failed) => {
      next.addEventListener('statechange', () => { if (next.state === 'activated') done(); if (next.state === 'redundant') failed(); });
      setTimeout(failed, 30000);
    });
    checked = 0;
    await refresh();
    try { sessionStorage.setItem('up19.updated', '1'); } catch { /* only for the message */ }
    location.reload();
  } catch {
    toggleMenu(false); toast(t.updateOffline);
    b.disabled = false; label.textContent = t.updateApp;
  }
}

async function refresh() {
  if (Date.now() - checked < 60000) return;
  checked = Date.now();
  try {
    const next = await getAll('?fresh'), changed = next.some((text, i) => text !== raw[i]), had = sets.length;
    if (changed) useData(next);               // throws on a wifi login page, so that is never saved
    if ('caches' in window) {
      const c = await caches.open(DATA_CACHE);
      await Promise.all(DATA.map((u, i) => c.put(u, new Response(next[i], { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))));
    }
    if (changed) { if (!days.includes(day)) day = days[0]; render(); renderIncoming(); if (had) toast(t.updated); }
  } catch { checked = 0; }
}

async function start() {
  applyLanguage();
  try { useData(await getAll()); } catch { /* refresh() below tries again */ }
  try { history.scrollRestoration = 'manual'; } catch { /* not important */ }
  goToNow();
  readHash(true);
  askForCode();
  try { if (sessionStorage.getItem('up19.updated')) { sessionStorage.removeItem('up19.updated'); toast(t.upToDate); } } catch { /* only for the message */ }
  refresh();
  sync();
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready;
      offlineReady = true;
      showStatus();
    } catch { /* still works online */ }
  }
}

/* ---------- Events ---------- */

$('settingsBtn').onclick = () => toggleMenu($('settingsMenu').hidden);
// A tap outside only closes the menu; it doesn't also favorite the set underneath.
document.addEventListener('click', e => {
  if ($('settingsMenu').hidden || e.target.closest('#settings')) return;
  e.preventDefault(); e.stopPropagation(); toggleMenu(false);
}, true);
$('settings').onkeydown = e => { if (e.key === 'Escape' && !$('settingsMenu').hidden) { toggleMenu(false); $('settingsBtn').focus(); } };

$('searchBtn').onclick = openSearch;
$('searchBack').onclick = () => { closeSearch(); $('searchBtn').focus(); };
$('searchText').oninput = () => { renderSearch(); $('search').scrollTop = 0; };
$('searchForm').onsubmit = e => { e.preventDefault(); $('searchText').blur(); };
$('searchClear').onclick = () => { $('searchText').value = ''; renderSearch(); $('searchText').focus(); };
$('search').onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); closeSearch(); $('searchBtn').focus(); } };
$('searchBody').addEventListener('touchmove', () => $('searchText').blur(), { passive: true });   // scrolling puts the keyboard away
addEventListener('popstate', () => { if (!history.state?.search) closeSearch(); });
$('onlyFavs').onclick = () => setOnlyFavs(!onlyFavs);
$('openShare').onclick = openShare;
$('shareName').oninput = updateShareUrl;
$('shareName').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
$('shareUrl').onfocus = e => e.target.select();
$('copyLink').onclick = async () => { saveName(); $('copyLink').textContent = await copy($('shareUrl').value, $('shareUrl')) ? t.copied : t.copyManually; };
$('nativeShare').onclick = () => {
  saveName(); const n = cleanName($('shareName').value);
  navigator.share({ title: t.shareMessage(n), url: $('shareUrl').value }).catch(() => {});
};
$('openImport').onclick = () => {
  $('importText').value = ''; $('importError').textContent = '';
  $('pasteBtn').hidden = !navigator.clipboard?.readText;
  openSheet('importDialog');
};
$('importText').oninput = () => { $('importError').textContent = ''; };
$('pasteBtn').onclick = async () => {
  try { $('importText').value = await navigator.clipboard.readText(); $('importForm').requestSubmit(); } catch { $('importText').focus(); }
};
$('importForm').onsubmit = e => {
  e.preventDefault();
  const code = GROUP_API && parseGroup($('importText').value.trim());
  if (code) { $('importDialog').close(); enterCode(code); return; }
  const share = parseShare($('importText').value.trim());
  if (!share) { $('importError').textContent = t.importError; return; }
  $('importDialog').close();
  receive(share);
};
$('groupBtn').onclick = openGroup;
$('tabSets').onclick = () => { groupTab = 'sets'; renderGroup(); $('groupBody').scrollTop = 0; };
$('tabPeople').onclick = () => { groupTab = 'people'; renderGroup(); $('groupBody').scrollTop = 0; };
$('joinForm').onsubmit = e => { e.preventDefault(); submitJoin(); };
$('joinDialog').addEventListener('cancel', e => { if (!mayClose()) e.preventDefault(); });
$('joinDialog').addEventListener('close', () => {
  if ($('joinDialog').open) return;
  joining = null;
  askForCode();                               // some browsers let a second Esc through
});
$('joinOpt').onclick = () => { toggleMenu(false); openJoin(null); };
$('installOpt').hidden = !IPHONE || STANDALONE;
$('installOpt').onclick = openInstall;
$('updateOpt').onclick = updateApp;
$('nameOpt').onclick = openName;
$('nameForm').onsubmit = e => { e.preventDefault(); saveNewName(); };
$('newName').oninput = () => { $('nameError').textContent = ''; };
for (const d of document.querySelectorAll('dialog')) {
  d.querySelector('.x').addEventListener('click', e => { e.preventDefault(); d.close(); });
  d.addEventListener('click', e => { if (e.target === d && (d.id !== 'joinDialog' || mayClose())) d.close(); });
}
$('incoming').addEventListener('close', () => {
  if ($('incoming').open) return;             // another link already reopened it
  const hash = incoming?.hash;
  incoming = null;
  if (hash && location.hash === hash) clearHash();   // leave a newer link alone
  askForCode();
});
addEventListener('hashchange', () => readHash());
addEventListener('storage', e => { if (e.key === 'up19.favorites' || e.key === null) { favs = readFavs(); render(); renderIncoming(); } });
addEventListener('storage', e => { if (GROUP_API && (e.key === 'up19.group' || e.key === null)) { group = load('group', null); render(); } });
addEventListener('online', () => { refresh(); sync(); });
let hiddenAt = Date.now();
document.addEventListener('visibilitychange', () => { 
  if (document.hidden) { hiddenAt = Date.now(); if (group && pending()) sync(); return; }
  if (updateReady && !busy()) { location.reload(); return; }
  checkVersion();
  // Phones keep the app open for days. After a real break, start from now again.
  if (Date.now() - hiddenAt > 20 * 60000 && !searching() && !document.querySelector('dialog[open]')) goToNow(); else render();
  refresh(); sync();
});
setInterval(() => { if (!document.hidden && sets.length) renderNow(); }, 60000);
setInterval(() => { if (!document.hidden) sync(); }, 5 * 60000);
function renderNow() { if (!document.activeElement?.matches?.('.set')) renderTimeline(); }

start();
