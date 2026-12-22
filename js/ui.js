// Small DOM helpers and shared widgets (datasheet card, dice pad, sheets).
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export const clear = el => { el.replaceChildren(); return el; };
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function toast(msg, ms = 2200) {
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

/** Bottom sheet / modal. Returns {el, body, close}. */
export function sheet(title, { full = false, onClose } = {}) {
  const body = h('div', { class: 'sheet-body' });
  const close = () => { wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 200); onClose && onClose(); };
  const wrap = h('div', { class: 'sheet-wrap', onclick: e => { if (e.target === wrap) close(); } },
    h('div', { class: 'sheet' + (full ? ' full' : '') },
      h('div', { class: 'sheet-head' }, h('div', { class: 'sheet-title' }, title), h('button', { class: 'icon-btn', onclick: close, 'aria-label': 'Close' }, '✕')),
      body));
  document.getElementById('app').append(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  return { el: wrap, body, close, setTitle: t => { wrap.querySelector('.sheet-title').textContent = t; } };
}

export function confirmBox(msg, okText = 'OK') {
  return new Promise(res => {
    const s = sheet('Confirm', { onClose: () => res(false) });
    s.body.append(h('p', { class: 'pad' }, msg), h('div', { class: 'row gap pad' },
      h('button', { class: 'btn ghost grow', onclick: () => { s.close(); } }, 'Cancel'),
      h('button', { class: 'btn grow', onclick: () => { res(true); s.el.remove(); } }, okText)));
  });
}

export function promptBox(title, value = '', placeholder = '') {
  return new Promise(res => {
    const input = h('input', { class: 'input', value, placeholder });
    const s = sheet(title, { onClose: () => res(null) });
    const ok = () => { res(input.value.trim()); s.el.remove(); };
    input.addEventListener('keydown', e => e.key === 'Enter' && ok());
    s.body.append(h('div', { class: 'pad' }, input), h('div', { class: 'row gap pad' },
      h('button', { class: 'btn ghost grow', onclick: () => s.close() }, 'Cancel'),
      h('button', { class: 'btn grow', onclick: ok }, 'OK')));
    setTimeout(() => input.focus(), 50);
  });
}

/** Tap = +1, hold = -1. */
export function tapHold(el, onTap, onHold) {
  let timer = null, held = false;
  el.addEventListener('pointerdown', () => { held = false; timer = setTimeout(() => { held = true; onHold(); navigator.vibrate?.(20); }, 450); });
  const end = () => { clearTimeout(timer); };
  el.addEventListener('pointerup', () => { end(); if (!held) onTap(); });
  el.addEventListener('pointerleave', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('contextmenu', e => e.preventDefault());
}

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
export function dieFace(n) {
  const f = h('div', { class: 'die-face' });
  for (let i = 0; i < 9; i++) f.append(h('span', { class: PIPS[n].includes(i) ? 'pip' : '' }));
  return f;
}

/**
 * Dice entry pad. selectable(face) → bool, kind(face) → '' | 'crit'
 * Returns {el, counts, total()}
 */
export function dicePad({ selectable, kind = () => '', label = f => '', onChange = () => {} }) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const el = h('div', { class: 'dice-pad' });
  for (let f = 1; f <= 6; f++) {
    const ok = selectable(f);
    const badge = h('div', { class: 'die-count' });
    const btn = h('button', { class: `die ${ok ? '' : 'off'} ${kind(f)}`, type: 'button', 'aria-label': 'Die ' + f }, dieFace(f), badge, h('div', { class: 'die-label' }, label(f)));
    const render = () => { badge.textContent = counts[f] ? '×' + counts[f] : ''; btn.classList.toggle('has', counts[f] > 0); };
    if (ok) tapHold(btn, () => { counts[f]++; render(); onChange(); }, () => { if (counts[f]) counts[f]--; render(); onChange(); });
    el.append(btn);
  }
  return { el, counts, total: () => counts.reduce((a, b) => a + b, 0) };
}

/** Numeric stepper */
export function stepper(value, { min = 0, max = 999, onChange, label, canInc = true }) {
  const out = h('span', { class: 'step-val' }, String(value));
  const set = v => { value = Math.max(min, Math.min(max, v)); out.textContent = value; onChange && onChange(value); };
  return h('div', { class: 'stepper' }, label ? h('span', { class: 'step-label' }, label) : null,
    h('button', { class: 'step-btn', type: 'button', disabled: value <= min ? true : null, onclick: () => set(value - 1) }, '−'), out,
    h('button', { class: 'step-btn', type: 'button', disabled: !canInc || value >= max ? true : null, onclick: () => set(value + 1) }, '+'));
}

// ---------- datasheet rendering (styled after the printed cards) ----------------------
export function statBoxes(model, extra = {}) {
  const stats = [['M', model.M], ['T', model.T], ['SV', model.Sv], ['W', model.W], ['LD', model.Ld], ['OC', model.OC]];
  return h('div', { class: 'stats' }, stats.map(([k, v]) => h('div', { class: 'stat' }, h('div', { class: 'stat-k' }, k), h('div', { class: 'stat-v' }, String(v ?? '-')))),
    model.inv ? h('div', { class: 'stat inv' }, h('div', { class: 'stat-k' }, 'INV'), h('div', { class: 'stat-v' }, model.inv)) : null);
}

export function kwTags(kw) {
  if (!kw) return null;
  return h('span', { class: 'wkw' }, '[' + kw.toUpperCase() + ']');
}

export function weaponTable(weapons, type, { counts, onClickProfile, isDisabled } = {}) {
  const list = weapons.filter(w => (type === 'Melee') === (w.type === 'Melee' || w.profiles[0].range === 'Melee'));
  if (!list.length) return null;
  const melee = type === 'Melee';
  const rows = [];
  for (const w of list) {
    const multi = w.profiles.length > 1;
    if (multi) rows.push(h('tr', { class: 'wgroup' }, h('td', { colspan: 7 }, '▸ ' + w.name, counts && counts[w.name] ? h('span', { class: 'cnt' }, ' ×' + counts[w.name]) : null)));
    for (const p of w.profiles) {
      const dis = isDisabled ? isDisabled(w, p) : null;
      const tr = h('tr', { class: (onClickProfile ? 'clickable ' : '') + (dis ? 'disabled' : '') },
        h('td', { class: 'wname' }, h('div', {}, multi ? (w.name + ' – ' + p.name) : p.name, !multi && counts && counts[w.name] ? h('span', { class: 'cnt' }, ' ×' + counts[w.name]) : null), kwTags(p.kw), dis ? h('div', { class: 'why' }, dis) : null),
        h('td', {}, melee ? 'Melee' : (p.range + '"')), h('td', {}, String(p.A)), h('td', {}, p.BS ? p.BS + '+' : 'N/A'),
        h('td', {}, String(p.S)), h('td', {}, String(p.AP)), h('td', {}, String(p.D)));
      if (onClickProfile) tr.addEventListener('click', () => onClickProfile(w, p, dis));
      rows.push(tr);
    }
  }
  return h('table', { class: 'wtable' },
    h('thead', {}, h('tr', {}, h('th', { class: 'wname' }, h('span', { class: 'ico' }, melee ? '⚔' : '⌖'), melee ? 'MELEE WEAPONS' : 'RANGED WEAPONS'), h('th', {}, 'RANGE'), h('th', {}, 'A'), h('th', {}, melee ? 'WS' : 'BS'), h('th', {}, 'S'), h('th', {}, 'AP'), h('th', {}, 'D'))),
    h('tbody', {}, rows));
}

export function datasheet(unit, { counts } = {}) {
  const models = unit.models.length ? unit.models : [{}];
  const head = h('div', { class: 'ds-head' },
    h('div', { class: 'ds-name' }, unit.name.toUpperCase()),
    statBoxes(models[0]),
    models.slice(1).filter(m => JSON.stringify({ ...m, name: '' }) !== JSON.stringify({ ...models[0], name: '' })).map(m => h('div', { class: 'ds-sub' }, h('div', { class: 'ds-subname' }, m.name), statBoxes(m))));
  const abil = unit.abilities.filter(a => a.type !== 'Wargear');
  const core = abil.filter(a => a.type === 'Core').map(a => a.name + (a.param ? ' ' + a.param : ''));
  const fac = abil.filter(a => a.type === 'Faction').map(a => a.name);
  const other = abil.filter(a => a.type !== 'Core' && a.type !== 'Faction');
  const wargearAb = unit.abilities.filter(a => a.type === 'Wargear');
  return h('div', { class: 'datasheet' }, head,
    h('div', { class: 'ds-body' },
      weaponTable(unit.weapons, 'Ranged', { counts }), weaponTable(unit.weapons, 'Melee', { counts }),
      h('div', { class: 'ds-sec' }, 'ABILITIES'),
      core.length ? h('div', { class: 'ab' }, h('b', {}, 'CORE: '), core.join(', ')) : null,
      fac.length ? h('div', { class: 'ab' }, h('b', {}, 'FACTION: '), fac.join(', ')) : null,
      other.map(a => h('div', { class: 'ab' }, h('b', {}, a.name + ': '), h('span', { html: a.desc }))),
      wargearAb.length ? [h('div', { class: 'ds-sec' }, 'WARGEAR ABILITIES'), wargearAb.map(a => h('div', { class: 'ab' }, h('b', {}, a.name + ': '), h('span', { html: a.desc })))] : null,
      unit.damaged ? [h('div', { class: 'ds-sec' }, 'DAMAGED: ' + unit.damaged.w + ' WOUNDS REMAINING'), h('div', { class: 'ab', html: unit.damaged.desc })] : null,
      unit.leaderHead || unit.leaderFooter ? [h('div', { class: 'ds-sec' }, 'LEADER'), h('div', { class: 'ab', html: unit.leaderHead + ' ' + unit.leaderFooter })] : null,
      unit.transport ? [h('div', { class: 'ds-sec' }, 'TRANSPORT'), h('div', { class: 'ab', html: unit.transport })] : null,
      h('div', { class: 'ds-sec' }, 'UNIT COMPOSITION'),
      unit.composition.map(c => h('div', { class: 'ab' }, '• ' + c)),
      h('div', { class: 'ab', html: unit.loadout }),
      unit.options.length ? [h('div', { class: 'ds-sec' }, 'WARGEAR OPTIONS'), unit.options.map(o => h('div', { class: 'ab', html: '• ' + o }))] : null,
      unit.costs.length ? [h('div', { class: 'ds-sec' }, 'POINTS'), unit.costs.map(c => h('div', { class: 'ab' }, `${c.desc}: ${c.cost} pts`))] : null),
    h('div', { class: 'ds-foot' },
      h('div', {}, h('span', { class: 'k' }, 'KEYWORDS: '), unit.keywords.join(', ')),
      h('div', {}, h('span', { class: 'k' }, 'FACTION KEYWORDS: '), unit.factionKeywords.join(', '))));
}

export function stratCard(s, { onUse, disabled } = {}) {
  return h('div', { class: 'strat' + (disabled ? ' disabled' : '') },
    h('div', { class: 'strat-head' }, h('div', {}, h('div', { class: 'strat-name' }, s.name), h('div', { class: 'strat-type' }, s.type + (s.detachment ? ' · ' + s.detachment : ''))), h('div', { class: 'cp' }, (s.cp ?? 0) + 'CP')),
    h('div', { class: 'strat-when' }, [s.turn, s.phase].filter(Boolean).join(' · ')),
    h('div', { class: 'strat-desc', html: s.desc }),
    onUse ? h('button', { class: 'btn small', disabled: disabled ? true : null, onclick: () => onUse(s) }, disabled ? disabled : `Use (−${s.cp ?? 0} CP)`) : null);
}

export function initials(name) {
  const w = name.replace(/[^A-Za-z' ]/g, ' ').split(/\s+/).filter(x => x && !/^(of|the|in|with|and)$/i.test(x));
  return (w[0]?.[0] || '?') + (w[1]?.[0] || w[0]?.[1] || '');
}

/**
 * Dice entry with the re-roll rules built in. Resolves with counts[1..6] of the final results.
 *  n        — dice rolled (you can't enter more than this)
 *  all      — every face is tappable and all n dice must be entered (saves, damage…);
 *             otherwise only successes (plus dice you may re-roll) are tapped
 *  success  — f => is this face a success; crit — f => critical
 *  reroll   — f => may this face be re-rolled by an ability (e.g. 1s); null for none
 *  command  — { available: () => bool, use: () => Promise<bool> } for Command Re-roll (one die)
 *  tally    — counts => text under the pad; confirm — counts => button text
 * A die can never be re-rolled more than once (core rules 01.05.02).
 */
export function rollEntry(host, { n, all = false, success, crit = () => false, reroll = null, label = () => '', command = null, tally, confirm, hint = '' }) {
  return new Promise(resolve => {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    const locked = [0, 0, 0, 0, 0, 0, 0];   // dice already re-rolled (Command Re-roll)
    let mode = 'enter';                      // enter | pick | new | reroll
    let cmdUsed = false, keep = null, need = 0;
    const total = c => c.reduce((a, b) => a + b, 0);
    const rerollable = () => (reroll ? [1, 2, 3, 4, 5, 6].reduce((s, f) => s + (reroll(f) ? counts[f] - locked[f] : 0), 0) : 0);
    function draw() {
      host.replaceChildren();
      const cur = mode === 'reroll' ? keep.next : counts;
      const max = mode === 'reroll' ? need : n;
      const tappable = f => mode === 'new' || mode === 'reroll' || all || success(f) || (reroll && reroll(f)) ? true : false;
      const pad = h('div', { class: 'dice-pad' + (mode === 'pick' ? ' picking' : '') });
      for (let f = 1; f <= 6; f++) {
        const ok = mode === 'pick' ? cur[f] - locked[f] > 0 : tappable(f);
        const k = crit(f) ? 'crit' : (!success(f) ? 'miss' : '');
        const btn = h('button', { class: `die ${ok ? '' : 'off'} ${k}`, type: 'button', 'aria-label': 'Die ' + f }, dieFace(f),
          h('div', { class: 'die-count' }, cur[f] ? '×' + cur[f] : ''), h('div', { class: 'die-label' }, label(f)));
        btn.classList.toggle('has', cur[f] > 0);
        if (ok) tapHold(btn, () => {
          if (mode === 'pick') { counts[f]--; mode = 'new'; return draw(); }
          if (total(cur) >= max) { toast(`Only ${max} dice`); return; }
          cur[f]++;
          if (mode === 'new') { locked[f]++; mode = 'enter'; }
          draw();
        }, () => { if (mode === 'enter' || mode === 'reroll') { if (cur[f] > (mode === 'enter' ? locked[f] : 0)) { cur[f]--; draw(); } } });
        pad.append(btn);
      }
      const msg = mode === 'pick' ? 'Command Re-roll: tap the die you are re-rolling'
        : mode === 'new' ? 'Roll that die again and tap the new result'
        : mode === 'reroll' ? `Re-roll ${need} dice and tap the new results (${total(keep.next)}/${need})` : '';
      const ready = mode === 'reroll' ? total(keep.next) === need : mode === 'enter' && (!all || total(counts) === n);
      const btns = h('div', { class: 'row gap nav-inline' });
      if (mode === 'enter' && command && !cmdUsed && command.available() && total(counts) > 0)
        btns.append(h('button', { class: 'btn ghost cmd-rr', type: 'button', onclick: async () => { if (await command.use()) { cmdUsed = true; mode = 'pick'; draw(); } } }, `↻ Command Re-roll (${command.cost?.() ?? 1}CP)`));
      btns.append(h('button', { class: 'btn grow', type: 'button', disabled: ready ? null : true, onclick: () => finish() },
        mode === 'reroll' ? 'Use re-rolled dice' : (confirm ? confirm(counts) : 'Continue')));
      host.append(...[
        hint && mode === 'enter' ? h('p', { class: 'muted' }, hint) : null,
        msg ? h('p', { class: 'rr-msg' }, msg) : null,
        pad,
        h('div', { class: 'tally' }, mode === 'reroll' ? `${need} dice to re-roll` : (tally ? tally(counts) : `${total(counts)} of ${n} dice`), all && mode === 'enter' && total(counts) !== n ? h('small', {}, ` · enter all ${n}`) : ''),
        btns].filter(Boolean));
    }
    function finish() {
      if (mode === 'reroll') {
        const out = keep.base.map((c, f) => c + keep.next[f]);
        return resolve(out);
      }
      const k = rerollable();
      if (k > 0) {
        const base = counts.map((c, f) => (reroll(f) ? locked[f] : c));
        keep = { base, next: [0, 0, 0, 0, 0, 0, 0] }; need = k; mode = 'reroll';
        return draw();
      }
      resolve(counts.slice());
    }
    draw();
  });
}
