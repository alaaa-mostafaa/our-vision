{
const $ = i => document.getElementById(i);
// h('div.cls', {props}, ...children): text always goes in as text, never markup
const h = (t, p, ...c) => {
  const [n, ...k] = t.split('.'), e = document.createElement(n);
  if (k.length) e.className = k.join(' ');
  for (const a in p || {}) {
    const v = p[a];
    if (v == null || v === false) continue;
    if (a.startsWith('on')) e.addEventListener(a.slice(2), v);
    else if (a === 'style') for (const s in v) e.style.setProperty(s, v[s]);
    else if (a in e && a !== 'list') e[a] = v;
    else e.setAttribute(a, v);
  }
  e.append(...c.flat().filter(x => x != null && x !== false));
  return e;
};
const art = (n, alt = '') => h('img', { src: `art/${n}.webp`, alt, draggable: false });
const btn = (label, fn, cls = '', icon) => h('button.btn' + cls, { type: 'button', onclick: fn }, icon && art(icon), label);

const cloud = !!window.claude?.cloud;
// saved files: a plain path on claude.ai, a temporary private link on the website
const file = (id, use) => cloud ? claude.blob(id).then(use, () => {}) : use('/_blob/' + encodeURIComponent(id));
const photo = (id, alt) => { const i = h('img', { alt, draggable: false }); file(id, u => i.src = u); return i };
const SIDES = ['left', 'right'], other = s => s === 'left' ? 'right' : 'left';
const TABS = [['visions', 'Visions', 's-camera'], ['todo', 'To do', 's-star'], ['flowers', 'Flowers', 's-flower'], ['music', 'Music', 's-cd'], ['letters', 'Letters', 's-envelope']];
const STICKERS = 'star starpink heart bow swirl swirlblue flower strawberry cherry bunny bear cat house key envelope cup cookie cake moon cloud rosette shell butterfly mushroom camera plane book ring'.split(' ');
const FLOWERS = {
  rose: ['Cabbage rose', 'I love you, the classic way'], tulip: ['Parrot tulip', 'I’m yours, dramatically'], sweetpea: ['Sweet pea', 'Thank you for a lovely time'],
  forgetmenot: ['Forget-me-not', 'Thinking of you, always'], hyacinth: ['Pink hyacinth', 'Come play with me'], narcissus: ['Narcissus', 'Here’s to new beginnings'],
  morningglory: ['Morning glory', 'Good morning, my favourite'], sun: ['Blanket flower', 'You’re my sunshine'], poppy: ['Yellow poppy', 'I hope today goes your way'],
  blossom: ['Apple blossom', 'Good things are coming'], berries: ['Raspberries', 'Sweet, like you'], peach: ['Peaches', 'You’re a peach'],
  bouquet1: ['Garden bouquet', 'Because one flower wasn’t enough'], bouquet2: ['Grand bouquet', 'I’m so proud of you']
};
const PAPERS = ['#ffe3ec', '#ffefb8', '#d9f2ec', '#e2d6f8', '#cfe3f8', '#fffdf6'], CDC = ['#f78fb3', '#ffd76e', '#8fd6cd', '#c7b3ea', '#a9cdf0', '#ffb26b'];
const FRAMES = [['polaroid', 'Polaroid'], ['tape', 'Taped'], ['stamp', 'Stamp'], ['scallop', 'Dotted']];

const data = { profiles: {}, spreads: {}, pins: {}, wishes: {}, flowers: {}, hints: {}, cds: {}, letters: {}, kisses: {}, meta: {} };
let db, assets, uid = null, me = null, tab = 'visions', spread = 'first', sel = null, view = 'left', aim = null, dragging = null, cur = null, playing = false, welcomed = false;
const fresh = {};
const ls = { get: k => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem(k, v) } catch {} } };
const name = s => data.profiles[s]?.name || (s === me ? 'Me' : s === 'left' ? 'Pink page' : 'Mint page');
const rows = c => Object.entries(data[c]).map(([id, d]) => ({ ...d, id }));
const by = (a, d = 1) => (x, y) => ((x[a] || 0) - (y[a] || 0)) * d;
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') };
const nice = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const dayOf = s => { const [y, m, d] = s.split('-'); return new Date(y, m - 1, d) };

/* ---------- toast, saving ---------- */
let tt;
function toast(msg, undo, after) {
  const T = $('toast'), old = toast.after; toast.after = null; old?.();
  clearTimeout(tt); T.firstElementChild.textContent = msg; T.lastElementChild.hidden = !undo; T.hidden = false;
  T.lastElementChild.onclick = () => { toast.after = null; T.hidden = true; clearTimeout(tt); undo() };
  toast.after = after; tt = setTimeout(() => { T.hidden = true; const a = toast.after; toast.after = null; a?.() }, 7000);
}
const banner = m => { $('banner').hidden = !m; $('banner').textContent = m || '' };
const queue = {};
// one write at a time per document
function write(path, op, body) {
  if (!db) { toast('Still opening the book, try again in a moment'); return Promise.resolve(false) }
  const run = async () => {
    const go = () => op === 'delete' ? db.doc(path).delete() : db.doc(path)[op](body);
    try { await go(); return true } catch (e) {
      if (e?.code === 'unavailable') try { await new Promise(r => setTimeout(r, 600 + Math.random() * 600)); await go(); return true } catch (x) { e = x }
      toast(e?.code === 'quota_exceeded' ? 'The book is full. Remove something first.' : e?.code === 'invalid_argument' ? 'That didn’t save. You may need Editor access to this page.' : 'That didn’t save. Check your connection and try again.');
      return false;
    }
  };
  return queue[path] = (queue[path] || Promise.resolve()).then(run);
}
const clean = ({ id, ...d }) => d;
function remove(col, row, msg, blobs = []) {
  write(`${col}/${row.id}`, 'delete');
  toast(msg, () => write(`${col}/${row.id}`, 'set', clean(row)), () => blobs.filter(Boolean).forEach(b => assets?.delete(b).catch(() => {})));
}
const needMe = () => me ? true : (dlg('welcome'), false);

/* ---------- uploads ---------- */
async function shrink(f) {
  if (f.type === 'image/gif' || (f.type === 'image/png' && f.size < 1.5e6)) return f;
  const b = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = h('canvas', { width: Math.round(b.width * k), height: Math.round(b.height * k) }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
  return new Promise((r, j) => c.toBlob(o => o ? r(o) : j(Error('encode')), 'image/jpeg', .86));
}
async function upload(f, kind = 'image') {
  if (!assets) { toast('Adding files needs Editor access to this page.'); return null }
  let blob = f;
  if (kind === 'image') try { blob = await shrink(f) } catch { toast(`Couldn’t read ${f.name || 'that picture'}. Try a JPG or PNG.`); return null }
  toast('Gluing it in…');
  try { return (await assets.upload(blob)).id } catch (e) {
    toast(e?.code === 'too_large' ? `That file is too big (${cloud ? 50 : 32} MB at most).` : e?.code === 'quota_or_state' ? 'No room left for files. Remove some first.' : e?.code === 'unsupported_type' ? e.message : 'The upload didn’t work. Try again.'); return null;
  }
}
const chooser = (accept, multiple, fn) => { const i = h('input', { type: 'file', accept, multiple }); i.onchange = () => fn([...i.files]); i.click() };
async function addPhotos(files) {
  if (!needMe()) return;
  const sp = spread, side = aim || me; let n = 0;
  for (const f of files.filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic)$/i.test(f.name))) {
    const id = await upload(f); if (id) { await newPin({ type: 'photo', asset: id, frame: FRAMES[n % 2][0], w: 40, side, spread: sp }); n++ }
  }
  if (n) toast(n > 1 ? `${n} pictures glued in` : 'Glued in');
}

/* ---------- visions ---------- */
const canEdit = p => p.side === me || p.by === me;
const topZ = () => Math.max(0, ...rows('pins').filter(p => p.spread === spread).map(p => p.z || 0)) + 1;
async function newPin(o) {
  const id = nid(), side = o.side || aim || me;
  const d = { spread, side, by: me, x: 28 + Math.random() * 44, y: 28 + Math.random() * 46, w: 30, r: Math.round(Math.random() * 16 - 8), z: topZ(), at: Date.now(), ...o };
  if (await write('pins/' + id, 'set', d)) { sel = id; view = side; layout(); draw() }
}
const allSpreads = () => [{ id: 'first', title: '2027', at: 0, ...data.spreads.first }, ...rows('spreads').filter(s => s.id !== 'first').sort(by('at'))];
const pinEls = new Map();
function place(e, p) {
  e.style.left = p.x + '%'; e.style.top = p.y + '%'; e.style.width = p.w + '%'; e.style.zIndex = p.z || 0; e.style.setProperty('--r', (p.r || 0) + 'deg');
  const t = e.querySelector('.nt,.ph p'); if (t) t.style.fontSize = (p.type === 'photo' ? p.w * .085 : p.bare ? p.w * .17 : p.w * .092) + 'cqw';
}
function pinBody(p) {
  if (p.type === 'photo') return h('div.ph.' + (FRAMES.some(f => f[0] === p.frame) ? p.frame : 'polaroid'), {}, photo(p.asset, p.text || 'Photo'), (p.text || p.frame === 'polaroid') && h('p', {}, p.text || ''));
  if (p.type === 'note') return h('div.nt' + (p.bare ? '.bare' : ''), { style: { background: PAPERS[p.color] || PAPERS[0] } }, p.text);
  const ok = p.type === 'flower' ? FLOWERS[p.kind] : STICKERS.includes(p.kind), i = art((p.type === 'flower' ? '' : 's-') + (ok ? p.kind : p.type === 'flower' ? 'rose' : 'star'), p.kind); i.className = 'st'; return i;
}
function drawPins() {
  const seen = new Set();
  for (const p of rows('pins')) {
    if (p.spread !== spread || !SIDES.includes(p.side)) continue;
    seen.add(p.id);
    const sig = JSON.stringify([p.type, p.asset, p.frame, p.text, p.bare, p.color, p.kind, p.loves, p.side, me]);
    let e = pinEls.get(p.id);
    if (!e || e.sig !== sig) {
      const n = h('div.pin', { tabIndex: 0, role: 'group', 'aria-label': `${p.type} ${p.text || p.kind || ''}` }, pinBody(p), h('div.hearts', {}, SIDES.filter(s => p.loves?.[s]).map(s => art('s-heart', name(s) + ' loves this'))));
      n.sig = sig; n.dataset.id = p.id; e?.remove(); e = n; pinEls.set(p.id, n); $(p.side).querySelector('.board')?.append(n);
    }
    if (dragging !== p.id) place(e, p);
    const on = sel === p.id; e.classList.toggle('sel', on); e.classList.toggle('mine', canEdit(p));
    const g = e.querySelector('.grip');
    if (on && canEdit(p) && !g) e.append(h('div.grip', { title: 'Drag to resize and turn' })); else if (g && !(on && canEdit(p))) g.remove();
  }
  for (const [id, e] of pinEls) if (!seen.has(id)) { e.remove(); pinEls.delete(id); if (sel === id) sel = null }
  for (const s of SIDES) { const e = $(s).querySelector('.empty'); if (e) e.hidden = rows('pins').some(p => p.spread === spread && p.side === s) }
}
let moveT, flush = null;
function savePin(id, patch, now) {
  const p = data.pins[id]; if (!p) return; Object.assign(data.pins[id] = { ...p }, patch); const e = pinEls.get(id); if (e) place(e, data.pins[id]);
  if (flush && flush.id !== id) flush.go(); clearTimeout(moveT); const { x, y, w, r, z } = data.pins[id], go = () => { clearTimeout(moveT); flush = null; dragging = null; write('pins/' + id, 'update', { x, y, w, r, z }) };
  if (now) go(); else { dragging = id; flush = { id, go }; moveT = setTimeout(go, 400) }
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
$('book').addEventListener('pointerdown', ev => {
  if (tab !== 'visions') return;
  const e = ev.target.closest('.pin'), page = ev.target.closest('.page');
  if (!e) { if (page && me) aim = page.id; if (sel) sel = null; drawPins(); drawTray(); return }
  const id = e.dataset.id, was = sel === id, p = { ...data.pins[id], id };
  if (flush) flush.go();
  sel = id; drawPins(); drawTray();
  if (!canEdit(p) || (ev.pointerType === 'touch' && !was)) return;
  ev.preventDefault(); e.focus({ preventScroll: true });
  const R = $(p.side).getBoundingClientRect(), grip = ev.target.closest('.grip'), cx = R.left + p.x / 100 * R.width, cy = R.top + p.y / 100 * R.height;
  const d0 = Math.hypot(ev.clientX - cx, ev.clientY - cy), a0 = Math.atan2(ev.clientY - cy, ev.clientX - cx); let patch = null;
  try { e.setPointerCapture(ev.pointerId) } catch {}
  const mv = m => {
    if (!patch && Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) < 4) return;
    dragging = id;
    patch = grip ? { w: clamp(p.w * Math.hypot(m.clientX - cx, m.clientY - cy) / d0, 8, 90), r: Math.round((p.r || 0) + (Math.atan2(m.clientY - cy, m.clientX - cx) - a0) * 57.2958) }
      : { x: clamp(p.x + (m.clientX - ev.clientX) / R.width * 100, 3, 97), y: clamp(p.y + (m.clientY - ev.clientY) / R.height * 100, 3, 97) };
    place(e, { ...p, ...patch });
  };
  const up = () => { e.removeEventListener('pointermove', mv); e.removeEventListener('pointerup', up); e.removeEventListener('pointercancel', up); if (patch) savePin(id, patch, true) };
  e.addEventListener('pointermove', mv); e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up);
});
$('book').addEventListener('keydown', ev => {
  const e = ev.target.closest?.('.pin'); if (!e) return; const id = e.dataset.id, p = data.pins[id]; if (!p) return;
  if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); sel = id; drawPins(); drawTray(); return }
  if (!canEdit(p)) return; const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
  if (d) { ev.preventDefault(); savePin(id, { x: clamp(p.x + d[0], 3, 97), y: clamp(p.y + d[1], 3, 97) }) }
  if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); peel(id) }
});
const peel = id => { const p = { ...data.pins[id], id }; sel = null; remove('pins', p, 'Peeled off', [p.asset]) };
const love = (col, r) => write(`${col}/${r.id}`, 'update', { loves: { [me]: !r.loves?.[me] } });

function drawTray() {
  const T = $('tray');
  if (tab === 'music') return drawDeck();
  T.replaceChildren(); if (tab !== 'visions') return;
  const p = sel && data.pins[sel] && { ...data.pins[sel], id: sel };
  if (p) {
    const mine = canEdit(p), nudge = o => () => savePin(p.id, o(data.pins[p.id]));
    T.append(h('div.bar', {}, me && btn(p.loves?.[me] ? 'Loved' : 'Love it', () => love('pins', p), p.loves?.[me] ? '.on' : '', 's-heart'),
      mine && [btn('Smaller', nudge(q => ({ w: clamp(q.w / 1.12, 8, 90) }))), btn('Bigger', nudge(q => ({ w: clamp(q.w * 1.12, 8, 90) }))), btn('Tilt left', nudge(q => ({ r: (q.r || 0) - 5 }))), btn('Tilt right', nudge(q => ({ r: (q.r || 0) + 5 }))), btn('To front', nudge(() => ({ z: topZ() }))),
        (p.type === 'photo' || p.type === 'note') && btn(p.type === 'photo' ? 'Caption & frame' : 'Edit words', () => dlg(p.type === 'photo' ? 'photo' : 'note', p.id)), btn('Peel off', () => peel(p.id))],
      btn('Done', () => { sel = null; drawPins(); drawTray() }, '.pink')));
  } else {
    const s = aim || me;
    T.append(h('div.bar', {}, btn('Add photos', () => needMe() && chooser('image/*', true, addPhotos), '.pink', 's-camera'), btn('Write something', () => needMe() && dlg('note'), '', 's-book'), btn('Stickers', () => needMe() && dlg('stickers'), '', 's-star'), btn('Flowers', () => needMe() && dlg('pressed'), '', 's-flower'),
      me && h('span.row', {}, 'onto', SIDES.map(x => h('button.btn' + (s === x ? '.on' : ''), { type: 'button', 'aria-pressed': String(s === x), onclick: () => { aim = x; view = x; layout(); drawTray() } }, x === me ? 'my page' : name(x) + '’s')))));
  }
  const all = allSpreads(), i = all.findIndex(s => s.id === spread), here = all[i];
  T.append(h('div.bar', {}, 'Pages:', all.map(s => h('button.btn' + (s.id === spread ? '.on' : ''), { type: 'button', 'aria-pressed': String(s.id === spread), onclick: () => { spread = s.id; sel = null; build(true) } }, s.title)), btn('Rename', () => needMe() && dlg('spread', spread)), btn('New page', () => needMe() && dlg('spread'), '.pink'),
    here && spread !== 'first' && !rows('pins').some(q => q.spread === spread) && btn('Tear out', () => { spread = 'first'; remove('spreads', here, 'Page torn out'); build(true) })));
}

/* ---------- the two pages ---------- */
const empty = (img, t) => h('div.empty', {}, art(img), h('p', {}, t));
function build(anim) {
  pinEls.clear();
  for (const s of SIDES) {
    const P = $(s), mine = s === me, N = name(s);
    let c;
    if (tab === 'visions') c = h('div.board', {}, h('h2', {}, N), h('div.in', { style: { 'pointer-events': 'none' } }, empty(s === 'left' ? 's-house' : 's-plane', mine ? 'Your half is waiting. Add a photo of something you’re dreaming about.' : `${N} hasn’t pinned anything here yet.`)));
    if (tab === 'todo') {
      const inp = h('input', { id: 'wish-' + s, maxLength: 200, placeholder: 'I want us to…', 'aria-label': 'Something to do' });
      c = h('div.in', {}, h('h2', {}, `${N}’s wishes`), h('ul.list', { id: 'l-' + s }), (mine || !me) && h('form.add', { onsubmit: async e => { e.preventDefault(); const text = inp.value.trim(); if (!text || !needMe()) return; inp.value = ''; if (!await write('wishes/' + nid(), 'set', { text, by: me, at: Date.now(), done: false, loves: {} })) inp.value = inp.value || text } }, inp, h('button.btn.pink', { type: 'submit' }, 'Add')));
    }
    if (tab === 'flowers') c = h('div.in', {}, h('h2', {}, `${N}’s vase`), h('div.vase', { id: 'v-' + s }), h('div.list', { id: 'l-' + s }), h('div.hint', { id: 'h-' + s }), h('div.row', { style: { 'justify-content': 'center' } }, mine ? btn('Flowers I’d love', () => dlg('hints'), '', 's-heart') : btn('Send flowers', () => needMe() && dlg('send', s), '.pink', 's-flower')));
    if (tab === 'music') c = h('div.in', {}, h('h2', {}, `${N}’s songs`), h('div.cds', { id: 'l-' + s }), mine && h('div.row', { style: { 'justify-content': 'center' } }, btn('Add a CD', () => dlg('cd'), '.pink', 's-cd')));
    if (tab === 'letters') c = h('div.in', {}, h('h2', {}, `Letters for ${N}`), h('div.list', { id: 'l-' + s }), !mine && h('div.row', { style: { 'justify-content': 'center' } }, btn('Write a letter', () => needMe() && dlg('letter', s), '.pink', 's-envelope')));
    P.replaceChildren(c); P.classList.remove('turn'); if (anim) { void P.offsetWidth; P.classList.add('turn') }
  }
  $('tabs').replaceChildren(...TABS.map(([k, l, i]) => h('button', { type: 'button', 'aria-current': k === tab ? 'page' : null, onclick: () => go(k) }, art(i), l)));
  layout(); draw();
}
function layout() {
  $('flip').replaceChildren(...SIDES.map(s => h('button.btn' + (view === s ? '.on' : ''), { type: 'button', 'aria-pressed': String(view === s), onclick: () => { view = s; if (me) aim = s; layout(); drawTray() } }, name(s))));
  SIDES.forEach(s => $(s).classList.toggle('away', view !== s));
}
function go(k) { if (k === tab) return; tab = k; sel = null; try { history.replaceState(null, '', '#' + k) } catch {} build(true) }
addEventListener('hashchange', () => { const k = location.hash.slice(1); if (TABS.some(t => t[0] === k)) go(k) });

const ib = (icon, label, fn, off) => h('button.ib' + (off ? '.off' : ''), { type: 'button', title: label, 'aria-label': label, onclick: fn }, icon ? art(icon) : '✕');
const draws = {
  visions() { drawPins(); drawTray() },
  todo(s) {
    const L = rows('wishes').filter(w => w.by === s).sort((a, b) => (a.done - b.done) || (a.done ? b.doneAt - a.doneAt : a.at - b.at));
    $('l-' + s).replaceChildren(...(L.length ? L.map(w => {
      const both = w.loves?.[other(s)];
      return h('li.wish' + (w.done ? '.done' : ''), {}, h('button.tick', { type: 'button', role: 'checkbox', 'aria-checked': String(!!w.done), 'aria-label': 'Done: ' + w.text, onclick: () => { if (needMe()) { if (!w.done) float('s-star'); write('wishes/' + w.id, 'update', { done: !w.done, doneAt: w.done ? 0 : Date.now() }) } } }, h('i')),
        h('span', {}, h('span.txt', {}, w.text), w.done ? h('small', {}, 'We did it, ' + nice(w.doneAt)) : both && h('small', {}, `${name(other(s))} wants this too`)),
        s === me ? h('span.acts', {}, h('button.ib.txt', { type: 'button', 'aria-label': 'Edit: ' + w.text, onclick: () => dlg('wish', w.id) }, 'Edit'), ib('', 'Remove: ' + w.text, () => remove('wishes', w, 'Crossed out'))) : ib('s-heart', both ? 'You want this too' : 'I want this too', () => needMe() && love('wishes', w), !both));
    }) : [h('li.empty', {}, art('s-rosette'), s === me ? 'Trips, recipes, silly dares. Write the first thing you want to do together.' : 'No wishes here yet.')]));
  },
  flowers(s) {
    const L = rows('flowers').filter(f => f.to === s && FLOWERS[f.kind]).sort(by('at', -1)), V = L.slice(0, 5), n = V.length;
    $('v-' + s).replaceChildren(...V.map((f, i) => { const k = (i % 2 ? 1 : -1) * Math.ceil(i / 2), e = art(f.kind, FLOWERS[f.kind][0]); e.className = 'stem'; e.style.transform = `rotate(${k * 17}deg)`; e.style.zIndex = n > 1 && !i ? 1 : 0; return e }), Object.assign(art('s-vase', 'Vase'), { className: 'v' }));
    $('l-' + s).replaceChildren(...(L.length ? L.map(f => h('div.tag', {}, art(f.kind), h('div', {}, f.note || FLOWERS[f.kind][1], h('small', {}, `${FLOWERS[f.kind][0]} from ${name(f.from)}, ${nice(f.at)}`)), (f.from === me || s === me) && ib('', 'Remove this flower', () => remove('flowers', f, 'Flower removed')))) : [h('p', { style: { margin: 'auto', 'text-align': 'center' } }, s === me ? 'An empty vase, for now.' : `${name(s)}’s vase is empty. You know what to do.`)]));
    const H = (data.hints[s]?.kinds || []).filter(k => FLOWERS[k]); $('h-' + s).replaceChildren(...(H.length ? [s === me ? 'I’d love:' : `${name(s)} would love:`, ...H.slice(0, 6).map(k => art(k, FLOWERS[k][0]))] : []));
  },
  music(s) {
    const L = rows('cds').filter(c => c.by === s).sort(by('at', -1));
    $('l-' + s).replaceChildren(...(L.length ? L.map(c => h('button.cd' + (cur === c.id ? '.on' : ''), { type: 'button', style: { '--c': CDC[c.color] || CDC[0] }, onclick: () => { stop(); cur = c.id; play(); draw() } }, h('span.case', {}, h('span.disc'), sleeve(c.cover, !c.cover && art('s-' + (STICKERS.includes(c.sticker) ? c.sticker : 'heart')))), c.title, h('small', {}, c.artist || ''))) : [h('div', { style: { 'grid-column': '1/-1', margin: 'auto' } }, empty('s-cd', s === me ? 'No CDs yet. Burn one for each other.' : 'No CDs on this side yet.'))]));
    if (s === 'right') drawDeck();
  },
  letters(s) {
    const L = rows('letters').filter(l => l.to === s).sort(by('at', -1));
    $('l-' + s).replaceChildren(...(L.length ? L.map(l => { const lock = l.open && l.open > today(); return h('button.env' + (s === me && !l.read && !lock ? '.new' : ''), { type: 'button', onclick: () => lock && s === me ? toast('Sealed until ' + nice(dayOf(l.open)) + '. No peeking!') : dlg('read', l.id) }, art('s-envelope'), h('span', {}, h('b', {}, l.title || 'A letter'), h('small', {}, lock ? 'Sealed until ' + nice(dayOf(l.open)) : `From ${name(l.from)}, ${nice(l.at)}` + (l.read ? '' : s === me ? ' · new' : ' · not opened yet')))) }) : [empty('s-envelope', s === me ? 'Nothing in your mailbox yet.' : `Leave ${name(s)} something to open.`)]));
  }
};
function draw() { if (tab === 'visions') draws.visions(); else SIDES.forEach(s => draws[tab](s)); drawTrayIf(); drawDay() }
const drawTrayIf = () => { if (tab !== 'visions' && tab !== 'music') $('tray').replaceChildren() };
function drawDay() { const d = data.meta.us?.since, n = d ? Math.floor((dayOf(today()) - dayOf(d)) / 864e5 + .5) + 1 : 0; $('day').textContent = n > 0 ? `Day ${n.toLocaleString()} of us` : me ? `${name('left')} & ${name('right')}` : 'One book, two halves' }

/* ---------- CD player ---------- */
const sleeve = (id, kid) => { const e = h('span.sleeve', {}, kid); if (id) file(id, u => e.style.backgroundImage = `url("${u}")`); return e };
function drawDeck() {
  const c = cur && data.cds[cur], link = c && /^https:\/\//i.test(c.link || '') ? c.link : null;
  $('tray').replaceChildren(h('div', { id: 'deck' }, h('div.play' + (playing ? '.spin' : ''), { style: { '--c': c ? CDC[c.color] || CDC[0] : '#fbc4d4' } }, art('s-player'), h('div.disc')),
    h('div', {}, h('h3', {}, c ? c.title : 'Pick a CD to play'), h('p', {}, c ? [c.artist, c.note && `“${c.note}”`].filter(Boolean).join(' · ') : 'Tap any case on either page.'), c && h('p', { style: { 'font-size': '14px' } }, c.video ? 'Playing your uploaded song' : `Player tune: ${(TUNES[c.tune] || TUNES.canon).name}`),
      c && h('div.row', { style: { 'margin-top': '8px' } }, btn(playing ? 'Pause' : 'Play', () => { playing ? stop() : play(); drawDeck() }, '.pink'), link && h('a.btn', { href: link, target: '_blank', rel: 'noopener' }, 'Open the song'), c.by === me && [btn('Edit', () => dlg('cd', cur)), btn('Remove', () => { stop(); const r = { ...c, id: cur }; cur = null; remove('cds', r, 'CD removed', [r.cover, r.video]) })]))));
}
function stop() { playing = false; box.stop(); $('vid').pause() }
function play() {
  const c = data.cds[cur]; if (!c) return; playing = true;
  if (c.video) file(c.video, u => { if (!playing || data.cds[cur]?.video !== c.video) return; const v = $('vid'); if (v.getAttribute('src') !== u) v.src = u; v.loop = true; v.play().catch(e => { if (e.name === 'AbortError') return; playing = false; drawDeck(); toast('That file wouldn’t play here.') }) }); else box.play(c.tune);
}

/* ---------- little animations ---------- */
function float(img, n = 9) { for (let i = 0; i < n; i++) { const e = art(img); e.style.left = Math.random() * 92 + '%'; e.style.animationDelay = i * .12 + 's'; $('sky').append(e); setTimeout(() => e.remove(), 5000) } }
$('kiss').onclick = () => { if (!needMe()) return; float('s-heart'); write('kisses/' + me, 'set', { at: Date.now() }).then(ok => ok && toast(`Kiss sent to ${name(other(me))}`)) };
$('us').onclick = () => dlg('welcome');
function kissCheck() { if (!me) return; const k = data.kisses[other(me)]?.at || 0, key = 'kiss-' + me; if (k > +(ls.get(key) || 0)) { ls.set(key, k); if (k !== kissCheck.last) { kissCheck.last = k; float('s-heart', 16); toast(`${name(other(me))} sent you a kiss`) } } }
function deliveries() { if (!me || $('dlg').open) return; const f = rows('flowers').filter(f => f.to === me && !f.seen && FLOWERS[f.kind]).sort(by('at'))[0]; if (f && fresh.flowers) dlg('delivery', f.id) }

/* ---------- dialogs ---------- */
let open = null;
const F = $('form'), D = $('dlg');
const field = (label, e) => h('label', {}, label, e);
const acts = (label, ...x) => h('div.row', {}, h('button.btn.pink', { type: 'submit' }, label), x, btn('Close', () => D.close()));
const choice = (cls, items, val, set) => { const w = h('div.' + cls); const d = v => w.replaceChildren(...items.map(([k, kids, p]) => h('button', { type: 'button', 'aria-pressed': String(k === v), onclick: () => { set(k); d(k) }, ...p }, kids))); d(val); return w };
const picker = (keys, pre, fn, luv = []) => h('div.pick', {}, keys.map(k => h('button', { type: 'button', 'aria-label': FLOWERS[k]?.[0] || k, onclick: e => fn(k, e.currentTarget) }, art(pre + k), !pre && FLOWERS[k][0], luv.includes(k) && Object.assign(art('s-heart', 'On their wish list'), { className: 'luv' }))));
const DL = {
  welcome() {
    let side = me || SIDES.find(s => !data.profiles[s]) || null; const nm = h('input', { id: 'f-name', maxLength: 24, value: side && data.profiles[side]?.name || '', required: true, autocomplete: 'off' }), dt = h('input', { id: 'f-since', type: 'date', max: today(), value: data.meta.us?.since || '' });
    return [h('h2', {}, me ? 'Names & date' : 'Which half is yours?'), h('p', {}, me ? 'Change your name, your half, or the day it all began.' : 'Pick a page and write your name on it. Your love takes the other one.'),
      choice('sides', SIDES.map(s => [s, data.profiles[s] ? `${data.profiles[s].name}’s page` : s === 'left' ? 'Pink page' : 'Mint page']), side, k => { side = k; if (data.profiles[k]) nm.value = data.profiles[k].name }), field('Your name', nm), field('Together since (optional)', dt), acts(me ? 'Save' : 'Open our book'),
      ...(cloud && me ? [h('div.row', {}, btn('Change password', () => dlg('password')), btn('Sign out', () => claude.leave()))] : []),
      async () => {
        if (!side) { toast('Pick a page first'); return false } const n = nm.value.trim(); if (!n) return false;
        if (!await write('profiles/' + side, 'set', { name: n, uid: uid || '' })) return false;
        if (me && me !== side && data.profiles[me]?.uid === uid) await write('profiles/' + me, 'update', { uid: '' });
        me = side; aim = view = side; ls.set('side', side); if (dt.value !== (data.meta.us?.since || '')) write('meta/us', 'set', { since: dt.value }); build(); setTimeout(deliveries, 400);
      }];
  },
  password() {
    const a = h('input', { id: 'f-password', type: 'password', minLength: 8, required: true, autocomplete: 'new-password' }), m = h('p', { role: 'status' }, 'At least 8 characters.');
    return [h('h2', {}, 'Change password'), field('New password', a), m, acts('Save'), async () => { const e = await claude.password(a.value); if (e) { m.textContent = e; return false } toast('Password changed') }];
  },
  note(id) {
    const p = id && data.pins[id]; let color = p ? p.bare ? 'bare' : p.color || 0 : 0; const t = h('textarea', { id: 'f-text', rows: 4, maxLength: 600, required: true, value: p?.text || '', placeholder: 'Someday we will…' });
    return [h('h2', {}, 'Write something'), field('Your words', t), h('div', {}, 'Paper', choice('sw', [...PAPERS.map((c, i) => [i, '', { style: { background: c }, 'aria-label': 'Paper ' + (i + 1) }]), ['bare', 'none', { style: { background: '#fff' } }]], color, k => color = k)), acts(p ? 'Save' : 'Stick it on'),
      () => { const text = t.value.trim(); if (!text) return false; const d = { text, bare: color === 'bare', color: color === 'bare' ? 0 : color }; return p ? write('pins/' + id, 'update', d) : newPin({ type: 'note', w: d.bare ? 60 : 38, ...d }) }];
  },
  photo(id) { const p = data.pins[id]; if (!p) return; let fr = p.frame; const t = h('input', { id: 'f-text', maxLength: 80, value: p.text || '' }); return [h('h2', {}, 'Caption & frame'), field('Caption', t), h('div.row', {}, choice('sides', FRAMES.map(([k, l]) => [k, l]), fr, k => fr = k)), acts('Save'), () => write('pins/' + id, 'update', { text: t.value.trim(), frame: fr })] },
  stickers() { return [h('h2', {}, 'Stickers'), picker(STICKERS, 's-', k => { D.close(); newPin({ type: 'sticker', kind: k, w: 20 }) }), h('div.row', {}, btn('Close', () => D.close()))] },
  pressed() { return [h('h2', {}, 'Pressed flowers'), picker(Object.keys(FLOWERS), '', k => { D.close(); newPin({ type: 'flower', kind: k, w: 34 }) }), h('div.row', {}, btn('Close', () => D.close()))] },
  spread(id) {
    const s = id && allSpreads().find(x => x.id === id), t = h('input', { id: 'f-title', maxLength: 28, required: true, value: s?.title || '', placeholder: 'Our home, Travel, 2030…' });
    return [h('h2', {}, s ? 'Rename this page' : 'A new page'), field('What’s it about?', t), acts(s ? 'Save' : 'Add it'), async () => { const title = t.value.trim(); if (!title) return false; const k = id || nid(); if (!await write('spreads/' + k, 'set', { title, at: s?.at ?? Date.now() })) return false; spread = k; sel = null; build(true) }];
  },
  wish(id) { const w = data.wishes[id]; if (!w) return; const t = h('input', { id: 'f-text', maxLength: 200, required: true, value: w.text }); return [h('h2', {}, 'Change this wish'), field('I want us to…', t), acts('Save'), () => t.value.trim() ? write('wishes/' + id, 'update', { text: t.value.trim() }) : false] },
  send(to) {
    let kind = null; const luv = data.hints[to]?.kinds || [], says = h('p', { role: 'status' }, luv.length ? `Hearts mark the ones ${name(to)} would love.` : 'Every flower says something.'), n = h('textarea', { id: 'f-note', rows: 2, maxLength: 240 });
    const G = picker(Object.keys(FLOWERS).sort((a, b) => luv.includes(b) - luv.includes(a)), '', (k, b) => { kind = k; [...G.children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); says.textContent = `${FLOWERS[k][0]}: “${FLOWERS[k][1]}”` }, luv);
    return [h('h2', {}, `Flowers for ${name(to)}`), says, G, field('Tag (or let the flower speak)', n), acts('Send', btn('Surprise me', () => { const p = luv.length ? luv : Object.keys(FLOWERS), k = p[Math.random() * p.length | 0]; [...G.children].find(x => x.getAttribute('aria-label') === FLOWERS[k][0])?.click() })),
      async () => { if (!kind) { says.textContent = 'Pick a flower first.'; return false } if (!await write('flowers/' + nid(), 'set', { kind, note: n.value.trim(), from: me, to, at: Date.now(), seen: false })) return false; float(kind, 6); toast('Flowers on their way') }];
  },
  hints() {
    const set = new Set(data.hints[me]?.kinds || []), G = picker(Object.keys(FLOWERS), '', (k, b) => { set.has(k) ? set.delete(k) : set.add(k); b.setAttribute('aria-pressed', String(set.has(k))) });
    [...G.children].forEach((b, i) => b.setAttribute('aria-pressed', String(set.has(Object.keys(FLOWERS)[i])))); return [h('h2', {}, 'Flowers I’d love'), h('p', {}, `Choose as many as you like. ${name(other(me))} will see the hint.`), G, acts('Leave the hint'), () => write('hints/' + me, 'set', { kinds: [...set] })];
  },
  delivery(id) { const f = data.flowers[id]; if (!f) return; return [h('div.give', {}, h('h2', {}, `Flowers from ${name(f.from)}`), art(f.kind, FLOWERS[f.kind][0]), h('p', {}, f.note || FLOWERS[f.kind][1])), h('div.row', { style: { 'justify-content': 'center' } }, h('button.btn.pink', { type: 'submit' }, 'Put them in my vase')), async () => { await write('flowers/' + id, 'update', { seen: true }); go('flowers'); setTimeout(deliveries, 500) }] },
  cd(id) {
    const c = id && data.cds[id] || {}; let color = c.color ?? Math.random() * CDC.length | 0, sticker = c.sticker || 'heart', cover = c.cover || '', video = c.video || '', busy = 0;
    const I = (k, o) => h('input', { id: 'f-' + k, maxLength: 120, value: c[k] || '', ...o }), t = I('title', { required: true }), a = I('artist'), l = I('link', { type: 'url', maxLength: 500, placeholder: 'https:// Spotify, YouTube, Apple Music…' }), n = I('note', { placeholder: 'This one is us because…' });
    const tune = h('select', { id: 'f-tune' }, Object.entries(TUNES).map(([k, v]) => h('option', { value: k, selected: k === (c.tune || 'canon') }, v.name))), st = h('p', { role: 'status' }, video ? 'This CD plays your uploaded song.' : '');
    const up = async (f, k) => { if (!f) return; busy++; st.textContent = 'Uploading…'; const r = await upload(f, k); busy--; st.textContent = r ? (k === 'image' ? 'Cover added.' : 'This CD will play your song.') : 'That didn’t upload.'; return r };
    return [h('h2', {}, id ? 'Change this CD' : 'Burn a CD'), field('Song', t), field('Artist', a), field('Link to the song', l), field('Why this one', n), field('Tune the player hums', tune),
      h('div.row', {}, btn('Cover photo', () => chooser('image/*', false, async f => { cover = await up(f[0], 'image') || cover }), '', 's-camera'), btn(cloud ? 'Add the song (MP3)' : 'Use a video’s sound (MP4)', () => chooser(cloud ? 'audio/*,video/mp4' : 'video/mp4,video/webm', false, async f => { video = await up(f[0], 'video') || video }))), st,
      h('div', {}, 'Disc colour', choice('sw', CDC.map((x, i) => [i, '', { style: { background: x }, 'aria-label': 'Colour ' + (i + 1) }]), color, k => color = k)), acts(id ? 'Save' : 'Add it'),
      async () => { if (busy) { toast('Wait for the upload to finish'); return false } const link = l.value.trim(); if (link && !/^https:\/\//i.test(link)) { st.textContent = 'The link needs to start with https://'; return false } if (!t.value.trim()) return false; return write('cds/' + (id || nid()), 'set', { title: t.value.trim(), artist: a.value.trim(), link, note: n.value.trim(), tune: tune.value, color, sticker: id ? sticker : STICKERS[Math.random() * STICKERS.length | 0], cover, video, by: me, at: c.at || Date.now() }) }];
  },
  letter(to) {
    const t = h('input', { id: 'f-title', maxLength: 60, placeholder: 'Open when you miss me' }), b = h('textarea', { id: 'f-text', rows: 8, maxLength: 8000, required: true }), o = h('input', { id: 'f-open', type: 'date', min: today() });
    return [h('h2', {}, `A letter for ${name(to)}`), field('On the envelope', t), field('Dear you,', b), field('Keep it sealed until (optional)', o), acts('Seal & send'), () => b.value.trim() ? write('letters/' + nid(), 'set', { title: t.value.trim(), text: b.value.trim(), open: o.value, from: me, to, at: Date.now(), read: 0 }) : false];
  },
  read(id) {
    const l = data.letters[id]; if (!l) return; if (l.to === me && !l.read) write('letters/' + id, 'update', { read: Date.now() });
    return [h('h2', {}, l.title || 'A letter'), h('div.letter', {}, l.text), h('p', {}, `With love, ${name(l.from)}`), h('div.row', {}, h('button.btn.pink', { type: 'submit' }, 'Fold it back up'), l.from === me && btn('Remove', () => { D.close(); remove('letters', { ...l, id }, 'Letter removed') }))];
  }
};
function dlg(k, arg, vals) {
  const parts = DL[k]?.(arg); if (!parts) return; const save = typeof parts.at(-1) === 'function' ? parts.pop() : null;
  open = { k, arg }; F.replaceChildren(...parts);
  for (const i in vals || {}) if ($(i) && F.contains($(i))) $(i).value = vals[i];
  F.onsubmit = async e => { e.preventDefault(); const b = F.querySelector('[type=submit]'); if (b.disabled) return; b.disabled = true; let r; try { r = await save?.() } finally { b.disabled = false } if (r !== false) D.close() };
  if (!D.open) D.showModal();
}
D.addEventListener('close', () => { open = null; F.replaceChildren(); setTimeout(deliveries, 600) });
D.addEventListener('click', e => { if (e.target === D && !F.querySelector('input,textarea')) D.close() });

/* ---------- drop and paste ---------- */
addEventListener('dragover', e => { if ([...e.dataTransfer?.types || []].includes('Files')) e.preventDefault() });
addEventListener('drop', e => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); if (tab !== 'visions' || D.open) return; const P = e.target.closest?.('.page'); if (P && me) aim = P.id; addPhotos([...e.dataTransfer.files]) });
addEventListener('paste', e => { if (tab === 'visions' && !D.open && e.clipboardData?.files.length) addPhotos([...e.clipboardData.files]) });

/* ---------- start ---------- */
function who() {
  if (!me && fresh.profiles) {
    me = SIDES.find(s => uid && data.profiles[s]?.uid === uid) || (!uid && SIDES.includes(ls.get('side')) && data.profiles[ls.get('side')] ? ls.get('side') : null);
    if (me) { aim = view = me; build() } else if (!welcomed && !D.open) { welcomed = true; dlg('welcome') }
  }
}
async function start(st) {
  if (TABS.some(t => t[0] === (st?.tab || location.hash.slice(1)))) tab = st?.tab || location.hash.slice(1);
  if (st?.spread) spread = st.spread; build();
  if (!window.claude?.use) return banner('This is just the cover. The book isn’t connected yet, so nothing can be saved.');
  if (cloud) await claude.use('db');
  const slow = setTimeout(() => banner('Still fetching your pages. Check your connection if this stays.'), 10000);
  const [d, a, u] = await Promise.all(['db', 'assets', 'user'].map(n => claude.use(n).catch(() => null)));
  assets = a; uid = u ? await u.id().catch(() => null) : null;
  if (!d) { clearTimeout(slow); return banner('Sign in to claude.ai with the account this book is shared with to open its pages.') }
  db = d; let left = Object.keys(data).length;
  for (const c of Object.keys(data)) d.collection(c).onSnapshot(s => {
    const o = {}; s.docs.forEach(x => o[x.id] = x.data()); if (c === 'pins' && dragging && o[dragging] && data.pins[dragging]) o[dragging] = data.pins[dragging]; data[c] = o;
    if (!s.metadata?.fromCache && !fresh[c]) { fresh[c] = true; if (!--left) { clearTimeout(slow); banner('') } }
    if (c === 'profiles') { who(); if (me) { const keep = SIDES.map(x => $('wish-' + x)).find(Boolean), v = keep?.value, sg = JSON.stringify(o); if (sg !== start.sg) { start.sg = sg; build(); const n = SIDES.map(x => $('wish-' + x)).find(Boolean); if (n && v) n.value = v } } }
    if (c === 'spreads' && fresh.spreads && !allSpreads().some(x => x.id === spread)) { spread = 'first'; build() }
    draw(); kissCheck(); if (c === 'flowers' || c === 'profiles') deliveries();
    if (st?.dlg && me && c === st.wait) { const q = st.dlg; st.dlg = null; dlg(q.k, q.arg, q.vals) }
  }, () => { clearTimeout(slow); banner('The book lost its connection. Reopen the page to keep writing.') });
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ tab, spread, wait: 'meta', dlg: open && open.k !== 'delivery' && { ...open, vals: Object.fromEntries([...F.querySelectorAll('input,textarea,select')].map(e => [e.id, e.value])) } }));
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
