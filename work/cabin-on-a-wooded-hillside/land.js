import { $, D, el, clamp, against, SEASONS, world } from './world.js';
const query = new URLSearchParams(location.search), still = query.has('still'), calm = () => still || matchMedia('(prefers-reduced-motion: reduce)').matches, narrow = matchMedia('(max-width: 720px)'), root = $('land'), stage = $('stage'), here = root.dataset.base || '';
const later = () => new Promise(r => requestAnimationFrame(r)); window.__ready = false;
const step = k => $('coming').style.setProperty('--done', k), coming = t => { root.classList.remove('there'); $('coming').classList.add('stopped'); $('coming').querySelector('span').textContent = t; };
const plain = () => { root.classList.add('plain'); document.documentElement.style.height = document.body.style.height = 'auto'; };
const story = await fetch(here + 'data/story.json').then(r => r.ok ? r.json() : null).catch(() => null); if (!story) { plain(); throw new Error('no story'); }
const NUMBER = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'], count = n => NUMBER[n - 1] || String(n);
const pages = [{ id: '', kind: 'opening' }];
for (const c of story.chapters) {
  if (c.phase) pages.push({ id: c.key, kind: 'phase', chapter: c });
  for (const b of c.blocks) {
    if (b.type === 'moments') for (const m of b.moments) pages.push({ id: `${c.key}/${m.id}`, kind: 'moment', view: m.id, chapter: c, block: b, title: m.title, text: m.text });
    else pages.push({ id: `${c.key}/${b.key}`, kind: b.type === 'walk' || b.type === 'tour' ? 'door' : 'board', chapter: c, block: b, title: b.title, text: [b.text, b.hint].filter(Boolean).join(' ') });
  }
}
pages.push({ id: 'end', kind: 'closing', chapter: story.chapters[story.chapters.length - 1] });
const find = id => pages.find(p => p.id === id) || pages.find(p => p.id.endsWith('/' + id)) || (id === 'opening' ? pages[0] : id === 'closing' ? pages[pages.length - 1] : null), told = c => pages.filter(p => p.chapter === c && !['phase', 'closing'].includes(p.kind));
let at = pages[0], W = null, freeOn = false, study = null, within = null, turnNo = 0;
let opening = null;
async function house(pack, keep) {
  if (W && W.pack === pack) return W; if (opening && opening.pack === pack) return opening.ready;
  const host = el('div', { class: 'view' }), old = W; $('views').append(host); if (old) stage.classList.add('fetching');
  const job = { pack }; opening = job;
  job.ready = (async () => {
    const w = await world(host, { base: here + pack, story, stage, still, calm, narrow, step: old ? () => {} : step }); w.pack = pack;
    if (opening !== job) { w.dispose(); return null; } opening = null; stage.classList.remove('fetching');
    if (old) { old.stop(); old.unmark(); } W = w; daySet(w); if (keep) keep(w, old); await later(); await later(); w.v.renderer.domElement.setAttribute('role', 'img'); w.v.renderer.domElement.setAttribute('aria-label', 'The house on its land, in three dimensions');
    host.classList.add('on'); if (old) setTimeout(() => old.dispose(), calm() ? 0 : 900); return w;
  })().catch(e => { stage.classList.remove('fetching'); if (opening === job) opening = null; host.remove(); throw e; });
  return job.ready;
}
const viewOf = p => p.kind === 'opening' || p.kind === 'phase' ? 'opening' : p.kind === 'closing' ? 'closing' : p.kind === 'moment' ? p.view : p.kind === 'door' ? 'door' : null, packOf = p => (p.chapter || story.chapters[0]).pack;
function composed(w, p) {
  const k = viewOf(p); if (!k) return null; if (k !== 'door') return { ...w.VIEWS[k](), id: k };
  const e = p.block.entry, n = narrow.matches; const h = e.heading * D, f = w.open(); return { id: 'door', cam: { eye: e.at, target: [e.at[0] + Math.cos(h) * 40, e.at[1] + Math.sin(h) * 40, e.at[2]], fov: n ? 62 : 48, px: f.x + f.w * 0.5, py: f.y + f.h * (n ? 0.62 : 0.56) }, vig: w.vig(w.H.centre, 520), hour: w.goodHour(w.bearing(w.H.down) + 180), reach: 150, haze: [150, 760] };
}
const say = (t, x) => { $('heading').textContent = t || ''; $('text').textContent = x || ''; $('text').hidden = !x; };
function dressPage(p, was) {
  const chaptered = !!(p.chapter && p.chapter.phase), kind = p.kind; root.dataset.at = { opening: 'open', phase: 'phase', closing: 'close', board: 'board', moment: 'walk', door: 'walk' }[kind]; root.dataset.view = viewOf(p) || (p.block && p.block.type) || '';
  $('opening').classList.toggle('showing', kind === 'opening'); $('phase').classList.toggle('showing', kind === 'phase'); $('opening').inert = kind !== 'opening'; $('phase').inert = kind !== 'phase'; $('closing').hidden = false; $('closing').inert = kind !== 'closing'; $('board').inert = kind !== 'board'; if (kind === 'closing') $('closing').scrollTop = 0; $('board').scrollTop = 0;
  $('own').hidden = $('walk').hidden = true; $('steps').hidden = $('words').hidden = false; $('hands').hidden = false; $('flip').hidden = true; $('within').hidden = true; $('pad').hidden = true; $('sun').hidden = viewOf(p) !== 'day'; if ($('sun').parentElement !== $('panel')) $('panel').insertBefore($('sun'), $('flip')); $('enter').hidden = kind !== 'door';
  if (kind === 'phase') { const c = p.chapter, i = story.chapters.filter(q => q.phase).indexOf(c); $('phaseno').textContent = [`Chapter ${count(i + 1).toLowerCase()}`, c.date].filter(Boolean).join(', '); $('phasename').textContent = c.phase; $('phaselede').textContent = c.lede || ''; }
  if (kind === 'door') { $('stepword').textContent = p.block.enter || 'Step inside'; $('enternote').textContent = p.block.note || ''; }
  if (kind === 'board') plates(p); if (kind === 'closing') close(p);
  if (p.title != null) { const w = $('words'), now = () => say(p.title, p.text); if (calm() || !was || was.title == null) now(); else { w.classList.add('turning'); setTimeout(() => { if (at === p) { now(); w.classList.remove('turning'); } }, 260); } ticks(p); }
  book(p);
}
async function go(id, { ms = 1250 } = {}) {
  const p = typeof id === 'string' ? find(id) : id; if (!p) return; const n = ++turnNo, was = at; if (within) stepOut(); window.__ready = false; stopDay(); contents(false); at = p; freeOn = false; study = null;
  try { history.replaceState(null, '', p.id ? '#' + p.id : location.pathname + location.search); } catch {  }
  if (W) { W.freely(false); W.unmark(); W.survey(false); W.line(false); if (treesOff) W.showTrees(true); if (photoOn) W.showPhoto(false); }
  dressPage(p, was); let fresh = false;
  if (p.kind === 'board') { if (W) W.stop(); await settled(); return; }
  const pose = w => { if (viewOf(p) === 'day') { day.season = 'summer'; day.hours = null; w.season('summer'); dial(); } else w.season('summer'); const q = composed(w, p); if (viewOf(p) === 'day') q.hour = day.hours; return q; };
  try { await house(packOf(p), (w, old) => { fresh = true; const q = pose(w), eye = old && old.shown === q.id && old.eye(); if (q.hour != null) w.now.hours = q.hour; eye && !q.cut ? w.resume(q, eye) : (w.settle(q), w.shine()); w.shown = q.id; if (q.cut) w.travel(q, 0); }); } catch (e) { return failed(e); }
  if (n !== turnNo || !W) return; first();
  const q = pose(W); W.shown = q.id; if (!fresh || q.cut) { if (!await W.travel(q, calm() || was.kind === 'board' ? 0 : ms) || n !== turnNo) return; }
  if (q.id === 'section') W.sectionNotes(); if (q.id === 'land') { W.line(true); W.landNotes(); W.survey(true); } if (q.id === 'opening' || q.id === 'closing') W.breathe(q); if (q.id === 'day' && !calm()) playDay(); W.v.redraw(); await settled();
}
function failed(e) { console.warn(e && e.message); if (!root.classList.contains('there')) plain(); else coming('This part could not be opened. Please try again in a moment.'); window.__ready = true; }
async function settled() { if (W) W.v.redraw(); await later(); await later(); await later(); window.__ready = true; }
const turn = k => { if (freeOn || within) return; if (study) { study = null; return go(at); } const i = pages.indexOf(at) + k; if (i >= 0 && i < pages.length) go(pages[i]); };
function first() { root.classList.add('there'); }
const PART = { studies: 'The studies', moments: 'On the land', walk: 'Walk inside', tour: 'The rooms', pictures: 'Pictures', drawings: 'Drawings' }, partOf = b => b.part || PART[b.type], chaptered = story.chapters.some(c => c.phase);
function ticks(p) { const list = told(p.chapter); if ($('ticks').dataset.of !== p.chapter.key) { $('ticks').dataset.of = p.chapter.key; $('ticks').replaceChildren(...list.map((m, i) => { const b = el('button', { type: 'button', 'aria-label': `${i + 1} of ${list.length}: ${m.title}`, title: m.title }, el('i')); b.onclick = () => go(m); return b; })); } [...$('ticks').children].forEach((b, i) => b.setAttribute('aria-current', list[i] === p ? 'step' : 'false')); $('next').textContent = pages[pages.indexOf(p) + 1].kind === 'closing' ? 'Finish' : 'Next'; }
const twin = c => { const v = at.kind === 'moment' ? pages.find(p => p.chapter === c && p.kind === 'moment' && p.view === at.view) : null; return v || pages.find(p => p.chapter === c); };
const chapters = story.chapters.filter(c => c.phase), partButton = (c, b) => { const x = el('button', { type: 'button' }, partOf(b)); x.block = b; x.onclick = () => go(pages.find(p => p.block === b)); return x; };
function book(p) {
  if (!chaptered) return; $('book').hidden = false; const c = p.chapter && p.kind !== 'closing' ? p.chapter : null, B = $('book');
  if (!$('phases').children.length) { for (const q of chapters) { const b = el('button', { type: 'button', class: 'caps' }, el('span', {}, `Chapter ${count(chapters.indexOf(q) + 1).toLowerCase()}`), el('b', {}, q.phase)); b.of = q; b.onclick = () => go(at.chapter === q && at.kind !== 'closing' ? pages.find(x => x.chapter === q) : twin(q)); $('phases').append(b); } $('more').onclick = () => contents($('contents').hidden); }
  for (const b of $('phases').children) b.setAttribute('aria-current', b.of === c ? 'true' : 'false'); const show = c || (chapters.length === 1 ? chapters[0] : null);
  if (B.of !== show) { B.of = show; $('parts').replaceChildren(...(show ? show.blocks.map(b => partButton(show, b)) : [])); } for (const b of $('parts').children) b.setAttribute('aria-current', b.block === p.block ? 'true' : 'false'); fit();
}
function fit() { const B = $('book'); B.classList.remove('tight'); if (narrow.matches || B.scrollWidth > B.clientWidth + 1) B.classList.add('tight'); }
function contents(on) {
  const C = $('contents'); if (on === !C.hidden) return; C.hidden = !on; $('more').setAttribute('aria-expanded', on); $('more').textContent = on ? 'Close' : 'Contents'; if (!on) return; C.replaceChildren();
  chapters.forEach((c, i) => { const h = el('button', { type: 'button', class: 'big' }, el('span', { class: 'caps' }, `Chapter ${count(i + 1).toLowerCase()}`), el('b', {}, c.phase)); h.onclick = () => go(pages.find(p => p.chapter === c)); const l = el('div', { class: 'under' }, ...c.blocks.map(b => { const x = partButton(c, b); if (at.block === b) x.setAttribute('aria-current', 'true'); return x; })); C.append(el('div', {}, h, l)); });
  if (story.next) C.append(el('p', { class: 'coming-next' }, `Next: ${story.next.toLowerCase()}`)); C.querySelector('button').focus({ preventScroll: true });
}
function large(q) { $('largepic').src = here + q.file; $('largepic').alt = q.alt || ''; $('largecap').textContent = q.caption || q.name || ''; $('large').showModal(); }
$('largex').onclick = () => $('large').close(); $('large').onclick = e => { if (e.target === $('large')) $('large').close(); };
function plates(p) {
  const b = p.block, box = $('plates'); if (box.of === b) return; box.of = b; box.className = 'plates ' + b.type; box.dataset.n = b.items.length;
  box.replaceChildren(...b.items.map((q, i) => {
    const pic = q.file ? el('img', { src: here + q.file, alt: q.alt || q.name || '', width: q.width, height: q.height, decoding: 'async' }) : null, words = b.type === 'studies' ? [el('b', {}, q.name), q.line ? el('span', {}, q.line) : null, q.chosen ? el('em', { class: 'caps' }, b.carried || 'Carried forward') : null] : [el('span', {}, q.caption || '')];
    const x = el('button', { type: 'button', class: q.chosen ? 'plate chosen' : 'plate' }, el('span', { class: 'ph' }, pic), el('span', { class: 'cap' }, ...words)); x.onclick = () => b.type === 'studies' && q.pack && !root.classList.contains('plain') ? lookAt(p, q) : large(q); return x;
  }));
}
async function lookAt(p, q) {
  const n = ++turnNo; study = q; window.__ready = false; root.dataset.at = 'walk'; root.dataset.view = 'study'; $('board').inert = true; say(q.name, q.line); if (W) { W.stop(); W.unmark(); }
  $('flip').hidden = false; $('flip').replaceChildren(...p.block.items.map(o => { const b = el('button', { type: 'button', 'aria-pressed': o === q }, el('i'), el('span', {}, o.name)); b.onclick = () => o !== study && lookAt(p, o); return b; }), (() => { const b = el('button', { type: 'button', class: 'turn all' }, `All ${count(p.block.items.length).toLowerCase()}`); b.onclick = () => go(p); return b; })());
  try { await house(q.pack, w => { const v = w.VIEWS.study(q.stand); w.season('summer'); w.now.hours = v.hour; w.settle(v); w.shine(); w.shown = 'study'; }); } catch (e) { return failed(e); }
  if (n !== turnNo || !W) return; first(); if (W.shown !== 'study') { const v = W.VIEWS.study(q.stand); W.shown = 'study'; W.season('summer'); await W.travel(v, 0); } await settled();
}
async function stepIn() {
  const p = at, b = p.block, n = turnNo, btn = $('stepin'); if (btn.disabled) return; btn.disabled = true; window.__ready = false; const was = $('stepword').textContent; $('stepword').textContent = 'Opening the door';
  try {
    const [{ inside }, data] = await Promise.all([import('./inside.js'), fetch(W.base + b.data).then(r => { if (!r.ok) throw new Error('no inside'); return r.json(); })]); if (n !== turnNo) return;
    W.stop(); W.season('summer'); const w = await inside(W, data, { base: W.base, still, onProgress: k => btn.style.setProperty('--done', k) }); if (n !== turnNo) { w.leave(); return; }
    within = w; root.dataset.at = 'inside'; $('hands').hidden = true; $('within').hidden = false; $('within').dataset.quiet = ''; const coarse = matchMedia('(pointer: coarse)').matches;
    $('how').textContent = coarse ? 'Drag to look. Tap the floor to walk there, or use the pad.' : 'Drag to look. Click the floor to walk there, or use the arrow keys.'; $('pad').replaceChildren(); $('pad').hidden = !coarse; if (coarse) w.ctl.pad($('pad'));
    planOf(w, data); W.v.renderer.domElement.focus({ preventScroll: true });
  } catch (e) { console.warn(e && e.message); $('enternote').textContent = 'The walk could not be opened on this device.'; }
  finally { btn.disabled = false; btn.style.removeProperty('--done'); $('stepword').textContent = was; await settled(); }
}
function stepOut() { if (!within) return; within.leave(); within = null; $('within').hidden = $('pad').hidden = true; $('hands').hidden = false; }
$('stepin').onclick = stepIn; $('inback').onclick = () => go(at, { ms: 0 });
const NS = 'http://www.w3.org/2000/svg', svg = (t, a = {}, ...k) => { const e = document.createElementNS(NS, t); for (const x in a) e.setAttribute(x, a[x]); e.append(...k); return e; };
function planOf(w, data) {
  const S = $('plan'), P = data.plan, a = P.turn * D, T = q => { const x = q[0] * Math.cos(a) - q[1] * Math.sin(a), y = q[0] * Math.sin(a) + q[1] * Math.cos(a); return [x, -y]; }, d = rings => rings.map(r => 'M' + r.map(q => T(q).map(x => x.toFixed(2)).join(' ')).join('L') + 'Z').join('');
  const all = P.frame.map(T), x0 = Math.min(...all.map(q => q[0])), x1 = Math.max(...all.map(q => q[0])), y0 = Math.min(...all.map(q => q[1])), y1 = Math.max(...all.map(q => q[1])); S.setAttribute('viewBox', `${x0 - 1} ${y0 - 1} ${x1 - x0 + 2} ${y1 - y0 + 2}`); S.style.setProperty('--shape', `${(x1 - x0 + 2).toFixed(1)} / ${(y1 - y0 + 2).toFixed(1)}`);
  let shown = null, you = null, floors = {};
  const draw = key => { if (shown === key) return; shown = key; const l = data.levels.find(q => q.key === key); S.replaceChildren(svg('path', { d: d(P.decks || []), class: 'deck' })); if (l) { S.append(svg('path', { d: d([l.outline]), class: 'poche' }), svg('path', { d: d(l.rings), class: 'floor-in', 'fill-rule': 'evenodd' }), svg('path', { d: l.glass.map(g => 'M' + g.map(q => T(q).map(x => x.toFixed(2)).join(' ')).join('L')).join(''), class: 'pane' })); const r = svg('path', { class: 'stand-in' }); S.append(r); S.room = r; } you = svg('g', { class: 'you' }, svg('path', { d: 'M0 0L6.4 -3.4A7.2 7.2 0 0 1 6.4 3.4Z' }), svg('circle', { r: 1.05 })); S.append(you); };
  $('inlevels').replaceChildren(...data.levels.map(l => { const b = el('button', { type: 'button', 'data-k': l.key }, l.name); b.onclick = () => w.to(l.key); return b; })); $('inlevels').hidden = data.levels.length < 2;
  const stands = data.stands || []; $('instands').hidden = !stands.length; $('instands').replaceChildren(...stands.map(s => { const b = el('button', { type: 'button', 'data-k': s.id }, s.name); b.onclick = () => w.tour.go(s.id); return b; }));
  w.on(s => { const key = s.level || (Math.abs(s.feet - data.levels[data.levels.length - 1].floor) < 3 && s.room ? data.levels[data.levels.length - 1].key : data.levels[0].key), l = data.levels.find(q => q.key === key); draw(key); const f = T(s.at), x = clamp(f[0], x0, x1), y = clamp(f[1], y0, y1); you.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(-(s.heading + P.turn)).toFixed(1)})`);
    const room = s.stand ? s.stand.name : s.room, out = !room && (() => { const o = data.outside || []; let best = null; for (const q of o) if (Math.abs(q.floor - s.feet) < 3 && ringHas(q.poly, s.at)) best = q.name; return best; })(); $('inroom').textContent = room || out || 'Outside'; $('inlevel').textContent = room ? l.name : story.title; for (const b of $('inlevels').children) b.setAttribute('aria-pressed', b.dataset.k === key && !!room); for (const b of $('instands').children) b.setAttribute('aria-pressed', !!s.stand && b.dataset.k === s.stand.id); });
}
const ringHas = (r, p) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
$('begin').onclick = $('phasego').onclick = $('next').onclick = () => turn(1); $('prev').onclick = () => turn(-1); if ($('home')) $('home').onclick = e => { e.preventDefault(); go(''); }; $('again').onclick = () => turn(-1); $('walk').onclick = () => go(at.kind === 'closing' ? pages[pages.length - 2] : at);
addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey || $('large').open || e.target.matches('input, textarea, select')) return; if (!$('contents').hidden) { if (e.key === 'Escape') { contents(false); $('more').focus(); } return; } if (e.key === 'Escape' && within) return $('inback').click(); if (within) return; if (e.key === 'ArrowRight' || (e.key === 'PageDown' && !root.classList.contains('embedded'))) { e.preventDefault(); turn(1); } else if (e.key === 'ArrowLeft' || (e.key === 'PageUp' && !root.classList.contains('embedded'))) { e.preventDefault(); turn(-1); } else if (e.key === 'Escape' && freeOn) $('walk').click(); });
{ let p = null; for (const n of [$('hands'), $('panel'), $('board')]) { n.addEventListener('pointerdown', e => { p = e.isPrimary && !e.target.closest(n === $('board') ? 'input' : 'button,input') ? [e.clientX, e.clientY] : null; }); n.addEventListener('pointerup', e => { if (!p) return; const x = e.clientX - p[0], y = e.clientY - p[1]; p = null; if (Math.abs(x) > 44 && Math.abs(x) > 1.6 * Math.abs(y)) turn(x < 0 ? 1 : -1); }); n.addEventListener('pointercancel', () => { p = null; }); } }
const day = { season: 'summer', hours: null, rise: 6, set: 20 }, daySet = w => Object.assign(day, w.daylight(day.season)), clock = h => { let m = Math.round(h * 60 / 5) * 5; const q = Math.floor(m / 60) % 24; m %= 60; return `${q % 12 || 12}:${String(m).padStart(2, '0')} ${q < 12 ? 'am' : 'pm'}`; }; let playing = 0;
function dial() { Object.assign(day, W.daylight(day.season)); if (day.hours == null) day.hours = day.rise + (day.set - day.rise) * (calm() ? 0.3 : 0.06); day.hours = clamp(day.hours, day.rise, day.set); $('hour').value = Math.round((day.hours - day.rise) / (day.set - day.rise) * 1000); $('hour').style.setProperty('--at', $('hour').value / 10 + '%'); $('clock').textContent = clock(day.hours); $('hour').setAttribute('aria-valuetext', clock(day.hours)); for (const b of $('seasons').children) b.setAttribute('aria-pressed', b.dataset.k === day.season); }
function light() { W.season(day.season); W.now.hours = day.hours; dial(); W.shine(); }
for (const [k, t] of SEASONS) { const b = el('button', { type: 'button', 'data-k': k, 'aria-pressed': 'false' }, t); b.onclick = () => { const f = (day.hours - day.rise) / (day.set - day.rise); day.season = k; Object.assign(day, W.daylight(k)); day.hours = day.rise + f * (day.set - day.rise); light(); }; $('seasons').append(b); }
$('hour').addEventListener('input', e => { stopDay(); day.hours = day.rise + (day.set - day.rise) * e.target.value / 1000; light(); });
function playDay() { const n = ++playing; $('play').classList.add('on'); $('play').setAttribute('aria-label', 'Pause the day'); if (day.hours > day.set - 0.1) day.hours = day.rise; let t0 = performance.now(), last = 0; const coarse = matchMedia('(pointer: coarse)').matches ? 66 : 33; (function run() { if (n !== playing) return; requestAnimationFrame(run); const w = performance.now(); if (w - last < coarse) return; last = w; const dt = Math.min(0.2, (w - t0) / 1000); t0 = w; day.hours += (day.set - day.rise) / 26 * dt; if (day.hours >= day.set) { day.hours = day.set; stopDay(); } light(); })(); }
function stopDay() { playing++; $('play').classList.remove('on'); $('play').setAttribute('aria-label', 'Play the day'); }
$('play').onclick = () => $('play').classList.contains('on') ? stopDay() : playDay();
let treesOff = false, photoOn = false;
const pair = (box, list, now, f) => { box.replaceChildren(...list.map(([k, t]) => { const b = el('button', { type: 'button', 'data-k': k, 'aria-pressed': k === now }, t); b.onclick = () => { for (const c of box.children) c.setAttribute('aria-pressed', c === b); f(k); }; return b; })); };
async function around() {
  if (!W) return; const n = ++turnNo, fromDay = root.dataset.view === 'day'; window.__ready = false; stopDay(); freeOn = true; root.dataset.at = 'free'; root.dataset.view = 'free'; W.unmark(); W.survey(false); W.line(true, true); $('words').hidden = $('steps').hidden = $('flip').hidden = $('enter').hidden = true; $('own').hidden = $('walk').hidden = false; $('lightat').append($('sun')); $('sun').hidden = false; $('hands').hidden = true; $('opening').inert = $('phase').inert = $('closing').inert = true; $('words').style.minHeight = '';
  pair($('trees'), [['on', 'Shown'], ['off', 'Hidden']], treesOff ? 'off' : 'on', k => { treesOff = k === 'off'; W.showTrees(!treesOff); }); if (W.page.aerial) pair($('ground'), [['drawn', 'Drawn'], ['photo', 'Aerial photograph']], photoOn ? 'photo' : 'drawn', k => { photoOn = k === 'photo'; W.showPhoto(photoOn); }); $('groundrow').hidden = !W.page.aerial;
  if (!fromDay) { day.season = 'summer'; day.hours = null; dial(); day.hours = W.goodHour(W.bearing(W.H.down)); } W.season(day.season); dial(); W.showTrees(!treesOff);
  const q = W.VIEWS.day(); q.vig = W.vig(W.H.centre, 620, 0.35); q.reach = 260; q.hour = day.hours; q.cam = W.compose({ way: W.highWay, tilt: 24, fov: 30, share: narrow.matches ? [0.66, 0.5] : [0.40, 0.44], sit: [0.5, 0.55], about: [...W.H.centre, W.H.floor] }); W.shown = 'free'; if (!await W.travel(q, calm() ? 0 : 1250) || n !== turnNo) return;
  W.freely(true); W.showPhoto(photoOn); await settled();
}
$('free').onclick = $('around').onclick = around;
function close(p) {
  const F = p.chapter.facts, dl = $('facts'); if (dl.of === p.chapter) return; dl.of = p.chapter; dl.replaceChildren(); const row = (k, t) => t && dl.append(el('div', {}, el('dt', {}, k), el('dd', {}, t))), up = t => t && t[0].toUpperCase() + t.slice(1);
  row('Heated area', F.heated_sf ? `${Math.round(F.heated_sf).toLocaleString('en-US')} sq ft` : null); row('Levels', F.levels ? NUMBER[F.levels - 1] || String(F.levels) : null); for (const f of F.floors) row(f.name, up(f.holds || (f.over_up != null ? against(f).join(', ') : '')));
  $('honesty').textContent = p.chapter.honesty || story.honesty || ''; $('after').hidden = !story.next; if (story.next) $('after').textContent = `Next: ${story.next.toLowerCase()}`;
}
function sizePanel() { const w = $('words'); w.style.minHeight = ''; if (!narrow.matches) return; const t = [$('heading').textContent, $('text').textContent]; let h = 0; for (const m of pages) if (m.kind === 'moment') { say(m.title, m.text); h = Math.max(h, w.offsetHeight); } say(...t); w.style.minHeight = h + 'px'; }
let w0 = 0, h0 = 0; new ResizeObserver(() => { const w = stage.clientWidth, h = stage.clientHeight; if (w === w0 && h === h0) return; const first = !w0; w0 = w; h0 = h; if (first || root.classList.contains('plain')) return; sizePanel(); fit(); if (within || !W) return; if (freeOn) { const f = W.open(), c = W.v.camera(); W.aim({ ...c, fov: W.cam.fov, px: f.x + f.w / 2, py: f.y + f.h / 2 }); return; } study ? lookAt(at, study) : go(at, { ms: 0 }); }).observe(stage);
if (document.fonts) await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]);
window.land = { go, around, stepIn, pages: pages.map(p => p.id), study: k => { const p = pages.find(q => q.block && q.block.type === 'studies'); at = p; return lookAt(p, p.block.items[k]); }, get world() { return W; }, get inside() { return within; }, setDay(season, hours) { stopDay(); day.season = season; Object.assign(day, W.daylight(season)); day.hours = hours; light(); } };
if (query.has('bare')) { root.classList.add('bare'); window.land.bare = async (id, k) => { window.__ready = false; const p = find(id), pack = k == null ? packOf(p) : p.block.items[k].pack; const w = await house(pack), kind = 'bare', V = w.VIEWS; w.closeCut(); w.unmark(); w.season('summer'); let q = k == null ? V[p.view]() : V.study(p.block.items[k].stand, kind); if (k == null) q.cam = { ...q.cam, px: q.cam.px + (stage.clientWidth / 2 - (w.open().x + w.open().w / 2)) }; await w.travel(q, 0); first(); await settled(); }; at = pages[0]; await house(packOf(at)); window.__ready = true; }
else { sizePanel(); const start = find(location.hash.slice(1)) || pages[0]; if (start.kind === 'board') first(); else step(1); await go(start, { ms: 0 }); }
