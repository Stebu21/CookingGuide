'use strict';
{
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const KEY = 'cookingguide-v1', DAYS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const MEALS = { c: 'Colazione', p: 'Pranzo', d: 'Cena' };

/* ---------- dates ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m - 1, d + n)); };
const monday = () => { const d = new Date(); return addDays(iso(d), -((d.getDay() + 6) % 7)); };
const human = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }); };

/* ---------- state ---------- */
const fresh = () => ({ prefs: { diet: 'all', avoid: [], people: 2, max: 60 }, plan: {}, fav: [], pantry: [], extra: [], checked: {}, custom: [] });
// Rebuilds a state from untrusted JSON (storage or an imported backup), keeping only valid fields.
function clean(raw) {
  const s = fresh(), o = raw && typeof raw === 'object' ? raw : {}, p = o.prefs || {}, arr = x => Array.isArray(x) ? x : [];
  if (has(DIETS, p.diet)) s.prefs.diet = p.diet;
  s.prefs.avoid = arr(p.avoid).filter(a => has(ALLERGENS, a));
  s.prefs.people = Math.min(12, Math.max(1, Math.round(+p.people) || 2));
  if ([20, 30, 45, 60].includes(+p.max)) s.prefs.max = +p.max;
  s.custom = arr(o.custom).filter(r => r && /^my-[a-z0-9]+$/.test(r.id) && r.name).map(r => ({
    id: r.id, name: String(r.name).slice(0, 120), meal: r.meal === 'c' ? 'c' : 'm', time: Math.min(600, Math.max(1, +r.time || 30)), level: 'Tua', custom: true,
    art: ['insalata', '#f0b04a', 'o6#d42a1c l6#3f8f3a'],
    ing: arr(r.ing).filter(i => Array.isArray(i)).map(i => [has(ING, i[0]) ? i[0] : 'x:' + String(i[0]).replace(/^x:/, '').slice(0, 80), Math.max(0, +i[1] || 0), String(i[2] || '').slice(0, 12)]),
    steps: arr(r.steps).filter(i => Array.isArray(i)).map(i => i[1] > 0 ? [String(i[0]), +i[1]] : [String(i[0])]) }));
  const ids = new Set([...RECIPES, ...s.custom].map(r => r.id));
  for (const [d, day] of Object.entries(o.plan || {})) if (/^\d{4}-\d\d-\d\d$/.test(d) && day) {
    s.plan[d] = {};
    for (const m in MEALS) if (day[m] && ids.has(day[m].r)) s.plan[d][m] = { r: day[m].r, lock: !!day[m].lock, done: !!day[m].done };
  }
  s.fav = arr(o.fav).filter(i => ids.has(i));
  s.pantry = [...new Set(arr(o.pantry).filter(i => has(ING, i)))];
  s.extra = arr(o.extra).filter(e => e && e.t).map(e => ({ t: String(e.t).slice(0, 120), on: !!e.on }));
  for (const [k, v] of Object.entries(o.checked || {})) if (typeof v === 'number') s.checked[k] = v;
  return s;
}
let S, canSave = true;
try { S = clean(JSON.parse(localStorage.getItem(KEY))); } catch { S = fresh(); }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); canSave = true; } catch { canSave = false; }
  $('#sync').textContent = canSave ? 'I dati restano in questo browser: niente account, niente tracciamento.' : 'Questo browser non permette di salvare: i dati si perdono chiudendo la pagina.';
}
function change(fn, msg) {
  const before = JSON.stringify(S);
  fn(); save(); render();
  if (msg) toast(msg, () => { S = JSON.parse(before); save(); render(); });
}
let toastT;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Annulla</button>' : ''}`; t.hidden = false;
  if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } // top layer, above dialogs
  if (undo) $('button', t).onclick = () => { t.hidden = true; undo(); };
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 6000);
}

/* ---------- recipes ---------- */
const all = () => [...S.custom, ...RECIPES];
const byId = id => all().find(r => r.id === id);
const info = i => has(ING, i[0]) ? { name: ING[i[0]][0], aisle: ING[i[0]][1], unit: ING[i[0]][2] } : { name: i[0].slice(2), aisle: 5, unit: i[2] || '' };
const tags = r => new Set(r.ing.flatMap(i => has(ING, i[0]) ? [...ING[i[0]][4]] : []));
const kcal = r => Math.round(r.ing.reduce((a, i) => a + (has(ING, i[0]) ? ING[i[0]][3] * i[1] : 0), 0) / 10) * 10;
// Own recipes may hold unknown ingredients, so they are never suggested automatically.
const allowed = r => { if (r.custom) return false; const t = tags(r); return r.time <= S.prefs.max && ![...DIETS[S.prefs.diet][1], ...S.prefs.avoid].some(x => t.has(x)); };
const BASICS = ['sale', 'pepe', 'olio'];
const match = r => { const need = r.ing.filter(i => !BASICS.includes(i[0])), miss = need.filter(i => !S.pantry.includes(i[0])); return { have: need.length - miss.length, need: need.length, miss }; };
const num = n => n.toLocaleString('it-IT', { maximumFractionDigits: 2 });
function qty(q, u, buy) {
  if (!q) return buy ? '' : 'q.b.';
  if (u === 'pz') return num(buy ? Math.ceil(q) : Math.round(q * 4) / 4);
  if (u !== 'g' && u !== 'ml') return `${num(q)} ${u}`.trim();
  if (q >= 1000) return `${num(Math.round(q / 50) / 20)} ${u === 'g' ? 'kg' : 'l'}`;
  return `${num(q < 20 ? Math.round(q * 2) / 2 : Math.round(q / 5) * 5)} ${u}`;
}

/* ---------- illustrated plates ---------- */
function plate(r) {
  let seed = [...r.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, f = n => n.toFixed(1);
  const [kind, base, tops] = r.art, deep = kind === 'zuppa';
  let o = '<ellipse cx="104" cy="112" rx="88" ry="84" fill="#35102c" opacity=".22"/><circle cx="100" cy="100" r="88" fill="#fffdf6"/><circle cx="100" cy="100" r="88" fill="none" stroke="#e3d3c4" stroke-width="2"/>';
  o += `<circle cx="100" cy="100" r="${deep ? 71 : 66}" fill="${deep ? '#dccbbd' : '#f3e8db'}"/>`;
  if (deep) o += `<circle cx="100" cy="102" r="65" fill="${base}"/><path d="M52 92a51 51 0 0 1 62-41" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".3"/>`;
  if (kind === 'pasta') {
    o += `<circle cx="100" cy="100" r="51" fill="${base}"/>`;
    for (let i = 0; i < 34; i++) { const a = rnd() * 6.28, d = 8 + rnd() * 44, x = 100 + Math.cos(a) * d, y = 100 + Math.sin(a) * d, b = a + 1.4 + rnd();
      o += `<path d="M${f(x)} ${f(y)}q${f(Math.cos(b) * 26)} ${f(Math.sin(b) * 26)} ${f(Math.cos(b + 1) * 30)} ${f(Math.sin(b + 1) * 30)}" fill="none" stroke="${i % 3 ? base : '#fff'}" stroke-opacity="${i % 3 ? 1 : .35}" stroke-width="5.5" stroke-linecap="round"/><path d="M${f(x)} ${f(y + 3)}q${f(Math.cos(b) * 26)} ${f(Math.sin(b) * 26)} ${f(Math.cos(b + 1) * 30)} ${f(Math.sin(b + 1) * 30)}" fill="none" stroke="#8a4a14" stroke-opacity=".28" stroke-width="1.5"/>`; }
  }
  if (kind === 'riso') {
    o += `<path d="M46 104c-4-34 24-58 56-56s58 26 52 58-30 50-60 48-45-22-48-50z" fill="${base}"/>`;
    for (let i = 0; i < 70; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * 48; o += `<ellipse cx="${f(100 + Math.cos(a) * d)}" cy="${f(101 + Math.sin(a) * d)}" rx="4" ry="1.8" fill="${i % 2 ? '#fff' : '#7a3d10'}" opacity="${i % 2 ? .5 : .14}" transform="rotate(${f(rnd() * 180)} ${f(100 + Math.cos(a) * d)} ${f(101 + Math.sin(a) * d)})"/>`; }
  }
  if (kind === 'insalata') for (let i = 0; i < 26; i++) { const a = i * 2.4, d = Math.sqrt(i / 26) * 50, x = f(100 + Math.cos(a) * d), y = f(100 + Math.sin(a) * d); o += `<path d="M-19 0q8-17 19-13t19 13q-10 15-20 12t-18-12z" transform="translate(${x} ${y}) rotate(${f(rnd() * 360)})" fill="${base}"/><path d="M-13 0h26" transform="translate(${x} ${y}) rotate(${f(rnd() * 360)})" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>`; }
  if (kind === 'fetta') o += `<g transform="rotate(-14 100 100)"><rect x="50" y="68" width="104" height="72" rx="30" fill="#35102c" opacity=".2"/><rect x="47" y="62" width="104" height="72" rx="30" fill="${base}"/><path d="M62 78q34-14 74-2" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".32"/></g>`;
  if (kind === 'torta') o += `<circle cx="102" cy="106" r="55" fill="#35102c" opacity=".2"/><circle cx="100" cy="100" r="55" fill="${base}"/><circle cx="100" cy="100" r="48" fill="#fff" opacity=".14"/>`;
  const specs = tops.split(' ').map(t => t.match(/^(\w)(\d+)(#\w+)$/)), items = [];
  for (const [, sh, n, c] of specs) for (let i = 0; i < +n; i++) items.push([sh, c]);
  items.sort((a, b) => (a[0] === 'l') - (b[0] === 'l') || rnd() - .5);
  items.forEach(([sh, c], i) => {
    const a = i * 2.4 + rnd() * .4, d = Math.sqrt((i + .5) / items.length) * (kind === 'fetta' ? 38 : 46);
    const shape = { o: `<circle cy="2" r="7.5" fill="#35102c" opacity=".25"/><circle r="7.5" fill="${c}"/><circle cx="-2.5" cy="-2.5" r="2" fill="#fff" opacity=".6"/>`,
      k: `<rect x="-7" y="-5" width="14" height="14" rx="3" fill="#35102c" opacity=".25"/><rect x="-7" y="-7" width="14" height="14" rx="3" fill="${c}"/><path d="M-5-5h9" stroke="#fff" stroke-width="2" opacity=".45"/>`,
      h: `<path d="M-11 5a11 11 0 0 1 22 0q-11 5-22 0z" fill="${c}"/><path d="M-7 1a8 7 0 0 1 12-3" fill="none" stroke="#fff" stroke-width="2" opacity=".5"/>`,
      l: `<path d="M-12 0q12-13 24 0q-12 13-24 0z" fill="${c}"/><path d="M-9 0h17" stroke="#fff" stroke-width="1.3" opacity=".5"/>`,
      b: `<path d="M-11 1q0-10 10-9t12 8-9 9-13-8z" fill="${c}"/><path d="M-6-3q5-4 9-1" fill="none" stroke="#fff" stroke-width="2" opacity=".5"/>`,
      u: `<path d="M-17 2q-1-17 16-17t18 15-15 17-19-15z" fill="${c}"/><circle r="8" fill="#ffb81c"/><circle cx="-2.5" cy="-2.5" r="2" fill="#fff"/>` }[sh];
    o += `<g transform="translate(${f(100 + Math.cos(a) * d)} ${f(100 + Math.sin(a) * d)}) rotate(${sh === 'o' || sh === 'u' ? 0 : f(rnd() * 360)})">${shape}</g>`;
  });
  return `<svg class="plate" viewBox="0 0 200 200" aria-hidden="true">${o}</svg>`;
}

/* ---------- planner ---------- */
let week = monday();
const weekDays = () => DAYS.map((_, i) => addDays(week, i));
function choose(day, m, avoidId) {
  const used = {}; weekDays().forEach(d => Object.values(S.plan[d] || {}).forEach(x => { used[x.r] = (used[x.r] || 0) + 1; }));
  const other = byId(S.plan[day]?.[m === 'p' ? 'd' : 'p']?.r);
  let list = RECIPES.filter(r => (r.meal === 'c') === (m === 'c') && allowed(r));
  if (list.length > 1) list = list.filter(r => r.id !== avoidId);
  return list.map(r => { const q = match(r); return [r, (used[r.id] || 0) * -10 + (S.pantry.length ? q.have / q.need * 5 : 0) + (other?.id === r.id ? -20 : other?.art[0] === r.art[0] ? -3 : 0) + Math.random() * 3]; }).sort((a, b) => b[1] - a[1])[0]?.[0];
}
function fill(onlyEmpty) {
  let miss = 0; const today = iso(new Date()), days = weekDays();
  const editable = days.flatMap(d => Object.keys(MEALS).filter(m => { const x = S.plan[d]?.[m]; return onlyEmpty ? !x : !x || (d >= today && !x.lock && !x.done); }).map(m => [d, m]));
  for (const [d, m] of editable) { S.plan[d] ||= {}; delete S.plan[d][m]; }
  for (const [d, m] of editable) { const r = choose(d, m); if (r) S.plan[d][m] = { r: r.id }; else miss++; }
  return miss;
}

/* ---------- shopping list ---------- */
function shopping() {
  const t = {};
  for (const d of weekDays()) for (const x of Object.values(S.plan[d] || {})) if (!x.done) for (const i of byId(x.r)?.ing || []) {
    const n = info(i), k = i[0] + '|' + n.unit; (t[k] ||= { ...n, id: i[0], k: week + '|' + k, q: 0 }).q += i[1] * S.prefs.people;
  }
  return Object.values(t).sort((a, b) => a.name.localeCompare(b.name, 'it')).map(x => ({ ...x, on: has(S.checked, x.k) && S.checked[x.k] >= x.q - .01 }));
}

/* ---------- views ---------- */
let draft = {}, filt = 'tutte', chat = [{ who: 'chef', t: 'Ciao! Ho in memoria una guida su cotture, sostituzioni, conservazione e dosi, e conosco tutte le ricette del sito. Non sono una AI e non invio nulla in rete: se non so qualcosa te lo dico.' }], found = null;
const slotBtn = (d, m, r, size) => `<button class="pic" data-a="open" data-v="${r.id}" data-d="${d}" data-m="${m}">${plate(r)}${size ? '' : `<span>${esc(r.name)}</span>`}</button>`;
const weekNav = `<div class="row"><button class="ghost" data-a="week" data-v="-7" aria-label="Settimana precedente">Indietro</button><button class="ghost" data-a="week" data-v="0">Questa settimana</button><button class="ghost" data-a="week" data-v="7" aria-label="Settimana successiva">Avanti</button></div>`;
const VIEWS = {
  piano() {
    const now = iso(new Date()), T = S.plan[now] || {}, days = weekDays(), any = days.some(d => Object.keys(S.plan[d] || {}).length);
    return `<section class="band yel"><div class="row sp"><h1>Oggi in tavola</h1><p>${esc(new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }))}, per ${S.prefs.people} ${S.prefs.people > 1 ? 'persone' : 'persona'}</p></div>
    <div class="today">${Object.keys(MEALS).map(m => { const r = T[m] && byId(T[m].r); return r ? `<div class="meal">${slotBtn(now, m, r, 1).replace('<button', `<button aria-label="${esc(r.name)}"`)}<p>${MEALS[m]}</p><h3>${esc(r.name)}</h3><p class="small">${r.time} min${T[m].done ? ', già cucinato' : ''}</p><button class="${m === 'c' ? '' : 'red'}" data-a="cook" data-v="${r.id}">Cucina</button></div>` : `<div class="meal"><p>${MEALS[m]}</p><h3>Ancora da decidere</h3><button data-a="pick" data-d="${now}" data-m="${m}">Scegli</button></div>`; }).join('')}</div></section>
    <section class="band"><div class="row sp"><div><h2>Settimana dal ${human(week)} al ${human(days[6])}</h2><p class="mut">I pasti bloccati, passati o già cucinati non cambiano quando rifai il piano.</p></div>${weekNav}</div>
    <div class="row" style="margin-top:16px"><button class="red" data-a="regen">${any ? 'Rifai il piano' : 'Crea il piano'}</button>${any ? '<button class="ghost" data-a="fill">Riempi i vuoti</button><button class="ghost" data-a="clear">Svuota</button>' : ''}<a class="link" href="#spesa">Vai alla spesa</a></div>
    <div class="week">${days.map((d, i) => `<div class="day ${d === now ? 'now' : ''}"><h3>${DAYS[i]} ${+d.slice(8)}</h3>${Object.keys(MEALS).map(m => { const x = S.plan[d]?.[m], r = x && byId(x.r);
      return r ? `<div class="slot ${x.done ? 'done' : ''}">${slotBtn(d, m, r)}<span class="small mut">${MEALS[m]}, ${r.time} min</span><div class="tools"><button data-a="swap" data-d="${d}" data-m="${m}" aria-label="Cambia ${esc(r.name)}">Cambia</button><button data-a="lock" data-d="${d}" data-m="${m}" aria-pressed="${!!x.lock}">Blocca</button><button data-a="done" data-d="${d}" data-m="${m}" aria-pressed="${!!x.done}">Fatto</button></div></div>`
        : `<div class="slot"><span class="small mut">${MEALS[m]}</span><div class="tools"><button data-a="pick" data-d="${d}" data-m="${m}">Aggiungi</button></div></div>`; }).join('')}</div>`).join('')}</div></section>`;
  },
  ricette() {
    return `<section class="band yel stackv"><div class="row sp"><h1>Ricette</h1><button data-a="new">Aggiungi una tua ricetta</button></div>
    <div><label for="q">Cerca per nome o ingrediente</label><input id="q" type="search" placeholder="Per esempio zucca, ceci, risotto" value="${esc(draft.q)}"></div>
    <div class="chips">${Object.entries({ tutte: 'Tutte', adatte: 'Adatte a me', c: 'Colazione', m: 'Pranzo e cena', veloci: 'Entro 20 minuti', vegan: 'Vegane', fav: 'Preferite', mie: 'Le mie' }).map(([k, v]) => `<button class="chip" data-a="filt" data-v="${k}" aria-pressed="${filt === k}">${v}</button>`).join('')}</div></section>
    <section class="band" id="results">${results()}</section>`;
  },
  spesa() {
    const L = shopping(), home = L.filter(x => S.pantry.includes(x.id)), buy = L.filter(x => !S.pantry.includes(x.id)), tot = buy.length + S.extra.length, n = buy.filter(x => x.on).length + S.extra.filter(x => x.on).length;
    const li = x => `<label class="item"><input type="checkbox" data-c="shop" data-v="${esc(x.k)}" data-q="${x.q}" ${x.on ? 'checked' : ''}><span>${esc(x.name)}</span><b>${esc(qty(x.q, x.unit, 1))}</b></label>`;
    return `<section class="band yel stackv"><div class="row sp"><div><h1>Lista della spesa</h1><p>Dal ${human(week)} al ${human(addDays(week, 6))}, per ${S.prefs.people} ${S.prefs.people > 1 ? 'persone' : 'persona'}</p></div>${weekNav}</div>
    <div class="row"><b>${n} di ${tot} nel carrello</b><div class="bar grow"><i style="width:${tot ? n / tot * 100 : 0}%"></i></div></div>
    <form class="row" data-f="extra"><input class="grow" style="width:auto" id="extra" aria-label="Aggiungi un prodotto" placeholder="Aggiungi altro, per esempio caffè" value="${esc(draft.extra)}"><button>Aggiungi</button><button type="button" class="ghost" data-a="copy">Copia la lista</button>${navigator.share ? '<button type="button" class="ghost" data-a="share">Condividi</button>' : ''}</form></section>
    <section class="band">${tot || home.length ? `<div class="cols">${AISLES.map((a, i) => { const l = buy.filter(x => x.aisle === i); return l.length ? `<div><h2>${a}</h2>${l.map(li).join('')}</div>` : ''; }).join('')}
    ${S.extra.length ? `<div><h2>Aggiunti da te</h2>${S.extra.map((e, i) => `<div class="row"><label class="item grow"><input type="checkbox" data-c="extra" data-v="${i}" ${e.on ? 'checked' : ''}><span>${esc(e.t)}</span></label><button class="link" data-a="unextra" data-v="${i}" aria-label="Togli ${esc(e.t)}">Togli</button></div>`).join('')}</div>` : ''}
    ${home.length ? `<div><h2>Forse li hai già</h2><p class="mut">Sono in "Frigo". Controlla che la quantità basti.</p>${home.map(li).join('')}</div>` : ''}</div>` : '<h2>Non c\'è niente da comprare</h2><p>Crea il piano della settimana e la lista si compila da sola.</p><p><button class="red" data-a="regen">Crea il piano</button></p>'}
    ${n ? '<p style="margin-top:24px"><button data-a="stock">Sposta i prodotti presi nel frigo</button></p>' : ''}</section>`;
  },
  frigo() {
    const best = all().filter(r => allowed(r) || r.custom).map(r => [r, match(r)]).filter(x => x[1].have).sort((a, b) => b[1].have / b[1].need - a[1].have / a[1].need || a[1].miss.length - b[1].miss.length).slice(0, 8);
    return `<section class="band yel"><div class="two"><div class="stackv"><h1>Cosa c'è in frigo</h1><p>Segna quello che hai: ti mostro cosa puoi cucinare e lo separo dalla spesa.</p>
    <form class="row" data-f="pantry"><input class="grow" style="width:auto" id="pantry" list="ings" aria-label="Ingrediente" placeholder="Scrivi un ingrediente" value="${esc(draft.pantry)}"><datalist id="ings">${Object.values(ING).map(i => `<option value="${esc(i[0])}">`).join('')}</datalist><button>Aggiungi</button></form>
    <div class="chips">${S.pantry.map(k => `<button class="chip" aria-pressed="true" data-a="unpantry" data-v="${k}" aria-label="Togli ${esc(ING[k][0])}">${esc(ING[k][0])} ×</button>`).join('') || '<p>Per ora è vuoto. Prova con uova, zucchine o ceci.</p>'}</div>${S.pantry.length ? '<div><button class="ghost" data-a="nopantry">Svuota il frigo</button></div>' : ''}</div>
    <div class="card" style="background:var(--card)"><h2>Riconosci da una foto</h2><p>Funziona al meglio con pochi alimenti ben visibili. Riconosce ${LABELS.length} tipi di frutta, verdura e pane, non confezioni o avanzi. Può sbagliare: controlla prima di confermare.</p><p class="small mut">La foto viene analizzata sul tuo dispositivo e non viene inviata. La prima volta scarica circa 35 MB.</p>
    <label class="btn" style="background:var(--red);color:var(--onred);text-align:center;cursor:pointer" for="photo">Scegli o scatta una foto</label><input id="photo" type="file" accept="image/*" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0;padding:0">
    <div id="scan" role="status">${scanBox()}</div></div></div></section>
    <section class="band"><h2>${best.length ? 'Puoi cucinare' : 'Aggiungi qualche ingrediente'}</h2><p class="mut">Olio, sale e pepe li do per scontati.</p><div class="grid">${best.map(([r, q]) => card(r, `<div class="bar"><i style="width:${q.have / q.need * 100}%"></i></div><p class="small">${q.miss.length ? `Mancano: ${esc(q.miss.map(i => info(i).name.toLowerCase()).join(', '))}` : 'Hai tutto'}</p>`)).join('')}</div></section>`;
  },
  chef() {
    const ask = ['Cosa cucino con zucca e funghi?', 'Come sostituisco le uova?', 'Quanto durano gli avanzi in frigo?', 'Il piatto è troppo salato', 'Una cena veloce'];
    return `<section class="band yel" style="min-height:70vh"><h1>Chiedi allo chef</h1><div class="msgs" id="msgs" aria-live="polite">${chat.map(m => `<div class="msg ${m.who}">${esc(m.t)}${m.r?.length ? `<div class="chips" style="margin-top:10px">${m.r.map(id => byId(id)).filter(Boolean).map(r => `<button class="chip" data-a="open" data-v="${r.id}">${esc(r.name)}</button>`).join('')}</div>` : ''}</div>`).join('')}</div>
    <div class="chips" style="margin-bottom:16px">${ask.map(q => `<button class="chip" data-a="ask" data-v="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <form class="row" data-f="chef"><input class="grow" style="width:auto" id="ask" aria-label="La tua domanda" placeholder="Scrivi una domanda" autocomplete="off" value="${esc(draft.ask)}"><button class="red">Chiedi</button></form></section>
    <section class="band"><h2>Tutta la guida</h2><div class="cols">${GUIDE.map(g => `<details class="note"><summary><b>${esc(g[0])}</b></summary><p style="margin-top:8px">${esc(g[2])}</p></details>`).join('')}</div></section>`;
  },
};
const card = (r, extra = '') => `<article class="card"><button class="pic" data-a="open" data-v="${r.id}" aria-label="Apri ${esc(r.name)}">${plate(r)}</button><h3>${esc(r.name)}</h3><p class="small mut">${r.time} min, ${esc(r.level.toLowerCase())}${r.custom ? '' : `, circa ${kcal(r)} kcal`}</p>${extra}<div class="row"><button data-a="open" data-v="${r.id}">Apri</button><button class="ghost" data-a="fav" data-v="${r.id}" aria-pressed="${S.fav.includes(r.id)}">${S.fav.includes(r.id) ? 'Salvata' : 'Salva'}</button></div></article>`;
function results() {
  const w = norm(draft.q || '').split(/\s+/).filter(Boolean);
  const l = all().filter(r => { const t = norm(r.name + ' ' + r.ing.map(i => info(i).name).join(' ')); return w.every(x => t.includes(x)); })
    .filter(r => ({ tutte: () => true, adatte: () => allowed(r), c: () => r.meal === 'c', m: () => r.meal === 'm', veloci: () => r.time <= 20, vegan: () => !r.custom && ![...DIETS.vegan[1]].some(x => tags(r).has(x)), fav: () => S.fav.includes(r.id), mie: () => r.custom }[filt])());
  return `<h2>${l.length} ${l.length === 1 ? 'ricetta' : 'ricette'}</h2>${l.length ? `<div class="grid">${l.map(r => card(r)).join('')}</div>` : '<p>Nessun risultato. Prova con un altro ingrediente o togli il filtro.</p>'}`;
}
const route = () => has(VIEWS, location.hash.slice(1)) ? location.hash.slice(1) : 'piano';
function render() {
  const id = document.activeElement?.id, v = route();
  $('#view').innerHTML = VIEWS[v]();
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (id && $('#view').contains(document.getElementById(id))) document.getElementById(id).focus({ preventScroll: true });
}

/* ---------- dialogs ---------- */
const dlg = $('#dlg'), ck = $('#cook');
let ctx = {}; // recipe or slot shown in the dialog
const show = html => { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
const closeBtn = '<button class="ghost" data-a="close">Chiudi</button>';
const slotOptions = () => weekDays().map((d, i) => Object.keys(MEALS).map(m => `<option value="${d}|${m}">${DAYS[i]} ${+d.slice(8)}, ${MEALS[m].toLowerCase()}${S.plan[d]?.[m] ? ' (sostituisci)' : ''}</option>`).join('')).join('');
function detail() {
  const r = byId(ctx.id); if (!r) return dlg.close();
  const n = ctx.n, t = [...tags(r)].filter(x => has(ALLERGENS, x)), bad = t.filter(x => S.prefs.avoid.includes(x));
  show(`<div class="row sp"><h2>${esc(r.name)}</h2>${closeBtn}</div><div class="two" style="margin-top:16px"><div class="stackv"><div style="max-width:260px;margin:auto;width:100%">${plate(r)}</div>
  <p>${r.time} minuti, ${esc(r.level.toLowerCase())}${r.custom ? '' : `, circa ${kcal(r)} kcal a persona`}.</p>
  <p class="${bad.length ? 'note' : 'small mut'}">${bad.length ? `Attenzione, contiene: ${bad.map(x => ALLERGENS[x].toLowerCase()).join(', ')}. ` : ''}${r.custom ? 'Allergeni non verificati: è una tua ricetta.' : t.length ? `Allergeni negli ingredienti: ${t.map(x => ALLERGENS[x].toLowerCase()).join(', ')}.` : 'Nessuno degli allergeni che il sito controlla.'}</p>
  <div class="row sp"><h3>Ingredienti</h3><div class="row"><button class="ghost" data-a="ppl" data-v="-1" aria-label="Meno persone">−</button><b>${n}</b><button class="ghost" data-a="ppl" data-v="1" aria-label="Più persone">+</button></div></div>
  <ul class="ing">${r.ing.map(i => { const x = info(i); return `<li><span>${esc(x.name)}${S.pantry.includes(i[0]) ? ' <span class="mut small">(in frigo)</span>' : ''}</span><b>${esc(qty(i[1] * n, x.unit))}</b></li>`; }).join('')}</ul></div>
  <div class="stackv"><button class="red" data-a="cook" data-v="${r.id}">Cucina passo passo</button><h3>Preparazione</h3><ol>${r.steps.map(s => `<li>${esc(s[0])}${s[1] && !r.custom ? ` <b>${num(s[1])} min</b>` : ''}</li>`).join('')}</ol>
  <form class="stackv note" data-f="toplan"><label for="slot">Metti nel piano</label><select id="slot">${slotOptions()}</select><button>Aggiungi al piano</button></form>
  <div class="row"><button class="ghost" data-a="fav" data-v="${r.id}">${S.fav.includes(r.id) ? 'Togli dai preferiti' : 'Salva nei preferiti'}</button><button class="ghost" data-a="buy">Metti in lista</button>${r.custom ? '<button class="ghost" data-a="edit">Modifica</button><button class="ghost" data-a="delrec">Elimina</button>' : ''}</div></div></div>`);
  const sel = $('#slot'), today = iso(new Date()); sel.value = ctx.d ? `${ctx.d}|${ctx.m}` : `${weekDays().includes(today) ? today : week}|${r.meal === 'c' ? 'c' : 'd'}`;
}
function picker() {
  const l = all().filter(r => (r.meal === 'c') === (ctx.m === 'c') && (allowed(r) || r.custom));
  show(`<div class="row sp"><h2>${MEALS[ctx.m]} del ${human(ctx.d)}</h2>${closeBtn}</div>${l.length ? `<p class="mut">Ricette adatte alle tue preferenze, più quelle scritte da te.</p><div class="grid">${l.map(r => `<button class="card" style="color:inherit;text-align:left" data-a="choose" data-v="${r.id}"><span style="width:110px;display:block">${plate(r)}</span><span>${esc(r.name)}</span></button>`).join('')}</div>` : '<p class="note" style="margin-top:16px">Nessuna ricetta rispetta tutte le preferenze. Prova ad alzare il tempo massimo.</p>'}`);
}
function prefs() {
  const p = S.prefs;
  show(`<form data-f="prefs" class="stackv"><div class="row sp"><h2>Le tue preferenze</h2>${closeBtn}</div>
  <div><label for="diet">Alimentazione</label><select id="diet">${Object.entries(DIETS).map(([k, v]) => `<option value="${k}" ${p.diet === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></div>
  <div class="two"><div><label for="people">Persone</label><input id="people" type="number" min="1" max="12" required value="${p.people}"></div><div><label for="max">Tempo massimo</label><select id="max">${[20, 30, 45, 60].map(m => `<option value="${m}" ${p.max === m ? 'selected' : ''}>${m} minuti</option>`).join('')}</select></div></div>
  <fieldset style="border:0;padding:0;margin:0"><legend><b>Ingredienti da escludere</b></legend><div class="cols" style="gap:0 24px;margin-top:4px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${Object.entries(ALLERGENS).map(([k, v]) => `<label class="item" style="text-decoration:none"><input type="checkbox" name="avoid" value="${k}" ${p.avoid.includes(k) ? 'checked' : ''}><span style="text-decoration:none;opacity:1">${v}</span></label>`).join('')}</div></fieldset>
  <p class="small mut">Il filtro guarda gli ingredienti delle ricette, non le tracce nei prodotti che compri. In caso di allergia controlla sempre le etichette.</p>
  <label class="item"><input type="checkbox" id="redo" checked><span style="text-decoration:none;opacity:1">Aggiorna il piano della settimana mostrata</span></label>
  <button class="red">Salva le preferenze</button></form>
  <hr style="border:0;border-top:2px solid var(--line);margin:24px 0"><h3>I tuoi dati</h3><p class="mut" style="margin:6px 0 12px">Sono salvati solo in questo browser. Per passarli a un altro dispositivo, scarica una copia e caricala là.</p><div class="row"><button class="ghost" data-a="export">Scarica una copia</button><label class="btn ghost" for="import" style="cursor:pointer">Carica una copia</label><input id="import" type="file" accept="application/json,.json" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0;padding:0"></div>`);
}
function editor(r) {
  const n = r ? S.prefs.people : 2, line = i => { const x = info(i), q = i[1] * n; return `${q ? num(q) + ' ' + (x.unit === 'pz' ? '' : x.unit + ' ') : ''}${x.name}`.replace(/\s+/g, ' ').replace(/(\d)\.(?=\d{3})/g, '$1'); };
  show(`<form data-f="recipe" class="stackv"><div class="row sp"><h2>${r ? 'Modifica ricetta' : 'La tua ricetta'}</h2>${closeBtn}</div>
  <div><label for="rn">Nome</label><input id="rn" required maxlength="120" value="${esc(r?.name)}"></div>
  <div class="two"><div><label for="rt">Minuti</label><input id="rt" type="number" min="1" max="600" required value="${r?.time || 30}"></div><div><label for="rp">Dosi per persone</label><input id="rp" type="number" min="1" max="50" required value="${n}"></div></div>
  <div><label for="rm">Pasto</label><select id="rm"><option value="m">Pranzo o cena</option><option value="c" ${r?.meal === 'c' ? 'selected' : ''}>Colazione</option></select></div>
  <div><label for="ri">Ingredienti, uno per riga</label><textarea id="ri" required placeholder="200 g farina&#10;2 uova&#10;sale">${esc(r?.ing.map(line).join('\n'))}</textarea></div>
  <div><label for="rs">Passaggi, uno per riga</label><textarea id="rs" required placeholder="Impasta farina e uova&#10;Fai riposare per 30 minuti">${esc(r?.steps.map(s => s[0]).join('\n'))}</textarea><p class="small mut">Se scrivi per esempio "10 minuti", compare un timer.</p></div><button class="red">Salva la ricetta</button></form>`);
}
const findIng = s => { const n = norm(s).trim(), E = Object.entries(ING), stem = x => x.split(/\s+/).map(w => w.length > 3 ? w.replace(/[aeio]+$/, '') : w).join(' '); if (!n) return;
  return (E.find(([k, v]) => k === n || norm(v[0]) === n) || E.find(([, v]) => stem(norm(v[0])) === stem(n)) || E.find(([, v]) => stem(norm(v[0]).split(' ')[0]) === stem(n)))?.[0]; };
function parseIng(line, people) {
  const m = line.trim().match(/^(\d+(?:[.,]\d+)?)?\s*(kg|g|gr|ml|cl|l|cucchiaini|cucchiaino|cucchiai|cucchiaio|tazze|tazza)?(?=\s|$)\s*(?:di\s+|d['’]\s*)?(.*)$/i);
  let [q, u, name] = m && m[3] ? [m[1] ? +m[1].replace(',', '.') : 0, (m[2] || '').toLowerCase(), m[3]] : [0, '', line.trim()];
  if (u === 'kg') { q *= 1000; u = 'g'; } if (u === 'l') { q *= 1000; u = 'ml'; } if (u === 'cl') { q *= 10; u = 'ml'; } if (u === 'gr') u = 'g';
  const k = findIng(name); q /= people;
  if (k && (!q || (ING[k][2] === 'pz' ? !u : ING[k][2] === u))) return [k, q];
  return ['x:' + name, q, q && !u ? 'pz' : u];
}

/* ---------- step by step cooking with timers ---------- */
let cook = null, timers = [], audio, wake;
const mmss = t => { const s = Math.max(0, Math.ceil((t.end - Date.now()) / 1000)); return s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Pronto!'; };
function cookView() {
  const r = byId(cook.id), s = r.steps[cook.i], last = cook.i === r.steps.length - 1;
  ck.innerHTML = `<div class="row sp"><h3>${esc(r.name)}</h3><button class="ghost" data-a="endcook">Esci</button></div><div class="dots" aria-hidden="true">${r.steps.map((_, i) => `<i class="${i <= cook.i ? 'on' : ''}"></i>`).join('')}</div>
  <p>Passaggio ${cook.i + 1} di ${r.steps.length}</p><p class="step" tabindex="-1">${esc(s[0])}</p>
  <div class="chips" id="timers"></div>
  <details class="note" style="background:var(--card)"><summary><b>Ingredienti per ${cook.n}</b></summary><ul class="ing">${r.ing.map(i => `<li><span>${esc(info(i).name)}</span><b>${esc(qty(i[1] * cook.n, info(i).unit))}</b></li>`).join('')}</ul></details>
  <div class="row">${cook.i ? '<button class="ghost" data-a="step" data-v="-1">Indietro</button>' : ''}${s[1] ? `<button data-a="timer" data-v="${s[1]}">Avvia timer, ${num(s[1])} min</button>` : ''}<button class="red grow" data-a="${last ? 'finish' : 'step'}" data-v="1">${last ? 'Ho finito' : 'Avanti'}</button></div>`;
  if (!ck.open) ck.showModal();
  drawTimers(); $('.step', ck).focus();
}
function drawTimers() { const b = $('#timers'); if (b) b.innerHTML = timers.map((t, i) => `<button class="chip" data-a="stoptimer" data-v="${i}" aria-label="Ferma il timer del passaggio ${t.n}">Passaggio ${t.n} <span class="timer">${mmss(t)}</span> ×</button>`).join(''); }
function beep() { if (!audio) return; for (let i = 0; i < 4; i++) { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .4; o.frequency.value = 880; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .3); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .3); } }
setInterval(() => { for (const t of timers) if (!t.rang && Date.now() >= t.end) { t.rang = true; beep(); toast(`Timer del passaggio ${t.n} finito`); }
  document.querySelectorAll('#timers .timer').forEach((e, i) => { if (timers[i]) e.textContent = mmss(timers[i]); }); }, 500);
const keepAwake = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* optional */ } };
document.addEventListener('visibilitychange', () => { if (!document.hidden && cook) keepAwake(); });
ck.addEventListener('close', () => { cook = null; timers = []; wake?.release().catch(() => {}); wake = null; });

/* ---------- photo recognition, on the device ---------- */
const LABELS = [['mele', 'mele', [948], ['apple']], ['banane', 'banane', [954], ['banana']], ['arance', 'arance', [950], ['orange']], ['limone', 'limoni', [951]], ['bosco', 'fragole', [949]], ['broccoli', 'broccoli', [937], ['broccoli']], ['carote', 'carote', [], ['carrot']], ['zucchine', 'zucchine', [939]], ['cetrioli', 'cetrioli', [943]], ['peperoni', 'peperoni', [945]], ['zucca', 'zucca', [940, 941, 942]], ['funghi', 'funghi', [947]], ['pane', 'pane', [930]]];
let models;
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error(src)); }; document.head.append(s); });
const loadModels = () => models ||= (async () => {
  if (!self.tf) await script('lib/tf.min.js');
  if (!self.cocoSsd) await script('lib/coco-ssd.min.js');
  return Promise.all([cocoSsd.load({ base: 'lite_mobilenet_v2' }), tf.loadLayersModel('https://storage.googleapis.com/tfjs-models/tfjs/mobilenet_v1_1.0_224/model.json')]);
})().catch(e => { models = null; throw e; });
function scanBox() {
  if (!found) return '';
  if (found.msg) return `<p class="note">${esc(found.msg)}</p>`;
  return `<form data-f="scan"><p><b>Controlla cosa ho visto</b></p>${found.list.map(([k]) => `<label class="item"><input type="checkbox" name="f" value="${k}" checked><span style="text-decoration:none;opacity:1">${esc(ING[k][0])}</span></label>`).join('')}<button class="red" style="margin-top:12px">Aggiungi al frigo</button></form>`;
}
const setScan = f => { found = f; const b = $('#scan'); if (b) b.innerHTML = scanBox(); };
async function scan(file) {
  setScan({ msg: 'Preparo il riconoscimento. La prima volta può richiedere un minuto.' });
  let step = 'model';
  try {
    const [det, cls] = await loadModels(); step = 'image';
    setScan({ msg: 'Analizzo la foto.' });
    const bmp = await createImageBitmap(file), z = Math.min(1, 1200 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * z)); c.height = Math.max(1, Math.round(bmp.height * z)); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const score = {}, add = (k, s) => { score[k] = Math.max(score[k] || 0, s); };
    for (const o of await det.detect(c, 30, .35)) { const l = LABELS.find(x => x[3]?.includes(o.class)); if (l) add(l[0], o.score); }
    // The classifier names one subject at a time, so it also looks at overlapping tiles.
    const boxes = [[0, 0, c.width, c.height]];
    for (const n of [2, 3]) { const s = Math.min(c.width, c.height) / n * 1.25, nx = Math.max(2, Math.round(c.width / s)), ny = Math.max(2, Math.round(c.height / s)); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) boxes.push([(c.width - s) * x / (nx - 1), (c.height - s) * y / (ny - 1), s, s]); }
    const t = document.createElement('canvas'), g = t.getContext('2d', { willReadFrequently: true }); t.width = t.height = 224;
    for (const [x, y, w, h] of boxes) {
      g.drawImage(c, x, y, w, h, 0, 0, 224, 224);
      const out = tf.tidy(() => cls.predict(tf.browser.fromPixels(t).toFloat().div(127.5).sub(1).expandDims())), p = await out.data(); out.dispose();
      for (const l of LABELS) { const s = l[2].reduce((a, i) => a + p[i], 0); if (s > .5) add(l[0], s); }
    }
    const list = Object.entries(score).sort((a, b) => b[1] - a[1]);
    setScan(list.length ? { list } : { msg: 'Non ho riconosciuto alimenti con sufficiente sicurezza. Avvicinati, migliora la luce o aggiungili scrivendo.' });
  } catch (e) { console.error(e); setScan({ msg: step === 'model' ? 'Non riesco a scaricare il riconoscimento. Controlla la connessione e riprova.' : 'Non riesco a leggere questa immagine. Prova con una foto JPEG o PNG.' }); }
}

/* ---------- chef: keyword search over the guide and the recipes ---------- */
function answer(q) {
  const w = norm(q).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(x => x.length > 2), st = x => x.length > 4 ? x.slice(0, Math.max(4, x.length - 2)) : x, same = (a, b) => a === b || (Math.min(a.length, b.length) > 3 && st(a) === st(b)) || (Math.min(a.length, b.length) > 5 && a.slice(0, 6) === b.slice(0, 6));
  const keys = [...new Set(w.map(findIng).filter(Boolean))], ok = r => allowed(r) || r.custom;
  const wants = /cucin|prepar|ricett|cena|pranzo|colazione|mangi|veloc|idea|idee/.test(norm(q)) && !/sostitu|conserv|dura|gradi|temperatur|quant/.test(norm(q));
  if (wants) {
    const br = /colazione/.test(norm(q)), fast = /veloc|rapid|fretta/.test(norm(q));
    const l = all().filter(ok).filter(r => !fast || r.time <= 25).filter(r => br ? r.meal === 'c' : keys.length || r.meal === 'm').map(r => [r, keys.filter(k => r.ing.some(i => i[0] === k)).length + match(r).have / match(r).need / 2]).filter(x => !keys.length || x[1] >= 1).sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0].id);
    if (l.length) return { t: keys.length ? `Con ${keys.map(k => ING[k][0].toLowerCase()).join(' e ')}, tra le ricette adatte a te, ti propongo:` : 'Tra le ricette adatte a te, ti propongo:', r: l };
    return { t: 'Non ho ricette che uniscano questa richiesta e le tue preferenze. Puoi alzare il tempo massimo o togliere un\'esclusione nelle preferenze.' };
  }
  const g = GUIDE.map(x => [x, x[1].split(' ').filter(k => w.some(y => same(k, y))).length + w.filter(y => norm(x[0]).split(' ').some(k => same(k, y))).length]).sort((a, b) => b[1] - a[1])[0];
  if (g[1] >= 2) return { t: `${g[0][0]}\n${g[0][2]}` };
  const rec = all().filter(ok).filter(r => keys.some(k => r.ing.some(i => i[0] === k))).slice(0, 4).map(r => r.id);
  if (rec.length) return { t: 'Non ho una risposta precisa, ma ecco alcune ricette con quell\'ingrediente:', r: rec };
  return { t: 'Questo non è nella mia guida. Posso aiutarti con sostituzioni, conservazione, temperature, dosi, cotture di base e idee con gli ingredienti che hai.' };
}
function ask(q) { q = q.trim(); if (!q) return; draft.ask = ''; chat.push({ who: 'me', t: q.slice(0, 500) }, { who: 'chef', ...answer(q) }); render(); $('#msgs').lastElementChild.scrollIntoView({ block: 'nearest' }); }

/* ---------- actions ---------- */
const listText = () => { const L = shopping().filter(x => !x.on && !S.pantry.includes(x.id)); return AISLES.map((a, i) => { const l = L.filter(x => x.aisle === i); return l.length ? `${a}\n${l.map(x => `- ${x.name} ${qty(x.q, x.unit, 1)}`.trim()).join('\n')}` : ''; }).concat(S.extra.some(e => !e.on) ? 'Altro\n' + S.extra.filter(e => !e.on).map(e => '- ' + e.t).join('\n') : '').filter(Boolean).join('\n\n'); };
const ACT = {
  prefs, close: () => dlg.close(),
  week: v => { week = +v ? addDays(week, +v) : monday(); render(); },
  regen: () => { let n; change(() => { n = fill(); }, 'Piano aggiornato'); if (n) toast(`${n} pasti senza ricette adatte: allarga le preferenze`); },
  fill: () => { let n; change(() => { n = fill(true); }, 'Vuoti riempiti'); if (n) toast(`${n} pasti senza ricette adatte: allarga le preferenze`); },
  clear: () => change(() => weekDays().forEach(d => { S.plan[d] = {}; }), 'Settimana svuotata'),
  swap: (v, e) => { const { d, m } = e.dataset, r = choose(d, m, S.plan[d][m].r); if (!r || r.id === S.plan[d][m].r) return toast('Non ci sono altre ricette adatte alle preferenze'); change(() => { S.plan[d][m] = { r: r.id }; }, 'Ricetta cambiata'); },
  lock: (v, e) => change(() => { const x = S.plan[e.dataset.d][e.dataset.m]; x.lock = !x.lock; }),
  done: (v, e) => change(() => { const x = S.plan[e.dataset.d][e.dataset.m]; x.done = !x.done; }),
  pick: (v, e) => { ctx = { d: e.dataset.d, m: e.dataset.m }; picker(); },
  choose: v => { const { d, m } = ctx; dlg.close(); change(() => { (S.plan[d] ||= {})[m] = { r: v }; }, 'Aggiunto al piano'); },
  open: (v, e) => { ctx = { id: v, n: S.prefs.people, d: e.dataset.d, m: e.dataset.m }; detail(); },
  ppl: v => { ctx.n = Math.min(12, Math.max(1, ctx.n + +v)); detail(); },
  fav: v => { const on = S.fav.includes(v); change(() => { S.fav = on ? S.fav.filter(x => x !== v) : [...S.fav, v]; }); if (dlg.open) detail(); toast(on ? 'Tolta dai preferiti' : 'Salvata nei preferiti'); },
  buy: () => { const r = byId(ctx.id); change(() => r.ing.forEach(i => { if (!BASICS.includes(i[0])) S.extra.push({ t: `${info(i).name} ${qty(i[1] * ctx.n, info(i).unit, 1)}`.trim(), on: false }); }), 'Ingredienti aggiunti alla lista'); },
  filt: v => { filt = v; render(); }, new: () => { ctx = {}; editor(); }, edit: () => editor(byId(ctx.id)),
  delrec: () => { dlg.close(); change(() => { S.custom = S.custom.filter(r => r.id !== ctx.id); S.fav = S.fav.filter(x => x !== ctx.id); Object.values(S.plan).forEach(d => Object.keys(d).forEach(m => { if (d[m].r === ctx.id) delete d[m]; })); }, 'Ricetta eliminata'); },
  unextra: v => change(() => S.extra.splice(+v, 1), 'Prodotto tolto'),
  copy: async () => { try { await navigator.clipboard.writeText(listText()); toast('Lista copiata'); } catch { toast('Il browser non permette di copiare'); } },
  share: () => navigator.share({ title: 'Lista della spesa', text: listText() }).catch(() => {}),
  stock: () => change(() => { const L = shopping(); L.filter(x => x.on && has(ING, x.id)).forEach(x => { if (!S.pantry.includes(x.id)) S.pantry.push(x.id); }); S.extra = S.extra.filter(e => !e.on); }, 'Prodotti spostati nel frigo'),
  unpantry: v => change(() => { S.pantry = S.pantry.filter(x => x !== v); }), nopantry: () => change(() => { S.pantry = []; }, 'Frigo svuotato'),
  ask, cook: v => { if (dlg.open) dlg.close(); cook = { id: v, i: 0, n: ctx.id === v && ctx.n || S.prefs.people }; keepAwake(); cookView(); },
  step: v => { cook.i += +v; cookView(); }, endcook: () => ck.close(),
  timer: v => { audio ||= new (self.AudioContext || self.webkitAudioContext)(); audio.resume(); timers.push({ n: cook.i + 1, end: Date.now() + v * 60000 }); drawTimers(); },
  stoptimer: v => { timers.splice(+v, 1); drawTimers(); },
  finish: () => { const id = cook.id, d = iso(new Date()), m = Object.keys(S.plan[d] || {}).find(k => S.plan[d][k].r === id && !S.plan[d][k].done); ck.close(); if (m) change(() => { S.plan[d][m].done = true; }, 'Buon appetito! Segnato come fatto'); else toast('Buon appetito!'); },
  export: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' })); a.download = `cookingguide-${iso(new Date())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); },
};
const FORM = {
  extra: () => { const t = draft.extra?.trim(); if (t) { draft.extra = ''; change(() => S.extra.push({ t: t.slice(0, 120), on: false })); } },
  pantry: () => { const k = findIng(draft.pantry || ''); if (!k) return toast('Non trovo questo ingrediente: scegline uno dai suggerimenti'); draft.pantry = ''; change(() => { if (!S.pantry.includes(k)) S.pantry.push(k); }); },
  scan: f => { const l = new FormData(f).getAll('f'); found = null; change(() => { S.pantry = [...new Set([...S.pantry, ...l])]; }, 'Frigo aggiornato'); },
  chef: () => ask(draft.ask || ''),
  toplan: () => { const [d, m] = $('#slot').value.split('|'), id = ctx.id; dlg.close(); change(() => { (S.plan[d] ||= {})[m] = { r: id }; }, 'Aggiunto al piano'); },
  prefs: f => { const p = { diet: $('#diet').value, people: +$('#people').value, max: +$('#max').value, avoid: new FormData(f).getAll('avoid') }, redo = $('#redo').checked; let n = 0; dlg.close(); change(() => { S.prefs = p; if (redo) n = fill(); }, 'Preferenze salvate'); if (n) toast(`${n} pasti senza ricette adatte: allarga le preferenze`); },
  recipe: () => { const n = +$('#rp').value, lines = i => $(i).value.split('\n').map(x => x.trim()).filter(Boolean), old = byId(ctx.id);
    const r = { id: old?.custom ? old.id : 'my-' + Date.now().toString(36), name: $('#rn').value.trim(), meal: $('#rm').value, time: +$('#rt').value, ing: lines('#ri').map(l => parseIng(l, n)), steps: lines('#rs').map(l => { const m = l.match(/(\d+)\s*(?:min\b|minut)/i); return m ? [l, +m[1]] : [l]; }) };
    if (!r.name || !r.ing.length || !r.steps.length) return toast('Servono nome, ingredienti e passaggi');
    const [c] = clean({ custom: [r] }).custom; change(() => { S.custom = [c, ...S.custom.filter(x => x.id !== c.id)]; }); ctx = { id: c.id, n: S.prefs.people }; detail(); toast('Ricetta salvata'); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) ACT[b.dataset.a](b.dataset.v, b); else if (e.target === dlg) dlg.close(); });
document.addEventListener('submit', e => { const f = e.target.dataset.f; if (f) { e.preventDefault(); FORM[f](e.target); } });
document.addEventListener('input', e => { if (['q', 'extra', 'pantry', 'ask'].includes(e.target.id)) { draft[e.target.id] = e.target.value; if (e.target.id === 'q') $('#results').innerHTML = results(); } });
document.addEventListener('change', async e => {
  const t = e.target, c = t.dataset.c;
  if (c === 'shop') change(() => { if (t.checked) S.checked[t.dataset.v] = +t.dataset.q; else delete S.checked[t.dataset.v]; });
  if (c === 'extra') change(() => { S.extra[+t.dataset.v].on = t.checked; });
  if (t.id === 'photo' && t.files[0]) { const f = t.files[0]; t.value = ''; scan(f); }
  if (t.id === 'import' && t.files[0]) { try { const o = JSON.parse(await t.files[0].text()); if (!o?.prefs || !o.plan) throw 0; dlg.close(); change(() => { S = clean(o); }, 'Copia caricata'); } catch { toast('Questo file non è una copia di CookingGuide'); } }
});
addEventListener('hashchange', () => { render(); scrollTo(0, 0); $('#view').focus({ preventScroll: true }); });
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { try { S = clean(JSON.parse(e.newValue)); render(); } catch { /* keep the current state */ } } });
if (!Object.keys(S.plan).length) fill();
save(); render();
}
