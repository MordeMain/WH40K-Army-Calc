import { h, clear, sheet, toast, confirmBox, datasheet, stratCard, stepper, initials, statBoxes, rollEntry } from './ui.js';
import { loadIndex, loadFaction } from './data.js';
import { getArmies, getPrefs, setPrefs } from './store.js';
import { openRoom, newCode, online } from './sync.js';
import { buildUnitModels, canUse, activeAbilities, defence, unitDefence, membersOf, splitsOnBodyguardDeath, warlordStatus, warlordGivesCP, wargearItems, wargearLeft, specialCarriers,
  stratParts, parseEffects, effectDuration, stratTargets, matchesKeywords, abilityRerolls, usableAbilities, modsText, stratAction, applyMortals, unitTips, atHalfStrength, unitLeadership, shockEffect, shockModifiers } from './rules.js';
import { attackWizard } from './attack.js';
import { triggersOf, conditionsOf, healDice, reanimate, auraOf, revivesModel, reanimationBoost, reanimationPlus, healTarget } from './triggers.js';
import { getPhoto, avatar } from './photos.js';
import { unitMarks, markIcon } from './marks.js';
import { transportInfo, canCarry, packing, isDedicated, firingDeck, specialDisembark } from './transport.js';
import { withEnhancement, liveBonuses, bonusesOf, activatedText, cpDiscount, comesBack } from './enhance.js';
import { inReserveText, reserveRules, mustReserve, putsInReserve, isAircraft, isFortification } from './reserves.js';
import { updateNow } from './update.js';
import { ringGraphic, memberRanges, contagionSteps, isContagion, theme } from './ranges.js';

const PHASES = [['command', 'Command'], ['movement', 'Move'], ['shooting', 'Shoot'], ['charge', 'Charge'], ['fight', 'Fight']];
const MOVES = [['stationary', 'Stationary'], ['moved', 'Moved'], ['advanced', 'Advanced'], ['fellback', 'Fell back'], ['charged', 'Charged']];
const ROLES = ['host', 'guest', 'p3'];   // turn order; a 3-player free-for-all adds 'p3'
const other = r => (r === 'host' ? 'guest' : 'host');
const SESSION = 'wh40k.game';
const LAST = 'wh40k.lastGame';      // survives closing the app, so a game can be resumed
const remember = g => { sessionStorage.setItem(SESSION, JSON.stringify(g)); localStorage.setItem(LAST, JSON.stringify(g)); };
const lastGame = () => { try { return JSON.parse(localStorage.getItem(LAST)); } catch { return null; } };
/** A new game starts clean: close leftovers on this phone and end + delete the game it was in before. */
async function wipeOldGame(keepCode) {
  document.querySelectorAll('.sheet-wrap, .round-pop').forEach(e => e.remove());
  sessionStorage.removeItem(SESSION);
  const old = lastGame();
  localStorage.removeItem(LAST);
  if (!old || old.code === keepCode) return;
  try {
    const room = await openRoom(old.code), st = await room.get();
    if (st) {
      await room.update({ status: 'ended', endedBy: st.players?.[old.role]?.name || 'A player' });
      setTimeout(() => room.set(null).finally(() => room.close()), 4000);   // once the other phones have seen it
    } else room.close();
  } catch { /* offline: the new code is separate anyway */ }
}

export async function playScreen({ shell, setCleanup }) {
  const saved = JSON.parse(sessionStorage.getItem(SESSION) || 'null');
  if (saved) return gameScreen(saved.code, saved.role, { shell, setCleanup });
  const main = shell('Play', { back: '#/' });
  const armies = getArmies();
  const last = lastGame();
  if (last) (async () => {   // still running? offer to go back in
    const room = await openRoom(last.code), g = await room.get().catch(() => null);
    room.close();
    if (!g || g.status === 'ended') return localStorage.removeItem(LAST);
    if (!main.isConnected) return;
    main.prepend(h('div', { class: 'pad' }, h('button', { class: 'btn big', onclick: () => { remember(last); gameScreen(last.code, last.role, { shell, setCleanup }); } }, `Resume game ${last.code}`),
      h('p', { class: 'muted' }, 'Creating or joining another game ends this one and clears its data.')));
  })();
  if (!online) main.append(h('div', { class: 'banner' }, 'Online play is not set up yet (no Firebase config). Test mode: open the app in two tabs of this browser to play against yourself.'));
  main.append(h('div', { class: 'sec-title' }, 'CHOOSE YOUR ARMY'));
  if (!armies.length) return main.append(h('div', { class: 'empty' }, h('p', {}, 'Build an army first.'), h('a', { class: 'btn', href: '#/armies' }, 'Go to Armies')));
  main.append(h('div', { class: 'list' }, armies.map(a => h('button', { class: 'list-item', onclick: () => chooseMode(a) },
    h('div', { class: 'li-badge' }, (() => { const wl = a.units.find(u => u.uid === a.warlordUid); return wl && getPhoto(wl.unitId) ? avatar(wl.name, getPhoto(wl.unitId)) : initials(a.factionName); })()), h('div', { class: 'li-main' }, h('b', {}, a.name), h('small', {}, `${a.factionName} · ${a.units.length} units`)), h('span', { class: 'chev' }, '›')))));

  async function chooseMode(army) {
    if (!army.units.length) return toast('This army has no units');
    const fd = await loadFaction(army.factionId);
    const wl = warlordStatus(army, au => fd.units.find(x => x.id === au.unitId));
    if (wl.problem) {
      if (await confirmBox(`${army.name} needs a Warlord before it can play: ${wl.problem}`, 'Open army')) location.hash = '#/armies/' + army.id;
      return;
    }
    const s = sheet(army.name);
    const nameIn = h('input', { class: 'input', value: getPrefs().player || '', placeholder: 'Your name' });
    const codeIn = h('input', { class: 'input code-in', maxlength: 4, placeholder: 'CODE', autocapitalize: 'characters' });
    let size = 2;
    const sizeSeg = h('div', { class: 'seg' });
    const drawSize = () => sizeSeg.replaceChildren(...[[2, '1 v 1'], [3, '3 players · free for all']].map(([v, l]) =>
      h('button', { class: size === v ? 'on' : '', onclick: () => { size = v; drawSize(); } }, l)));
    drawSize();
    s.body.append(h('div', { class: 'pad' },
      h('div', { class: 'field' }, h('label', {}, 'Player name'), nameIn),
      h('div', { class: 'field' }, h('label', {}, 'New game'), sizeSeg),
      h('button', { class: 'btn big', onclick: async () => { setPrefs({ player: nameIn.value.trim() }); s.close(); await host(army, nameIn.value.trim() || 'Player 1', size); } }, 'Create game'),
      h('div', { class: 'or' }, 'or join your opponent'),
      h('div', { class: 'row gap' }, codeIn, h('button', { class: 'btn', onclick: async () => { setPrefs({ player: nameIn.value.trim() }); const c = codeIn.value.trim().toUpperCase(); if (c.length !== 4) return toast('Enter the 4-letter code'); s.close(); await join(army, nameIn.value.trim() || 'Player 2', c); } }, 'Join'))));
  }

  async function host(army, name, size = 2) {
    await wipeOldGame();
    const code = newCode();
    const room = await openRoom(code);
    const snap = await snapshot(army);
    await room.set({
      created: Date.now(), status: 'waiting', size,
      players: { host: { name, army: JSON.stringify(snap), cp: 0 } },
      turn: { active: 'host', round: 1, phase: 'command', first: 'host' },
      units: { host: initUnits(snap) },
    });
    room.close();
    remember({ code, role: 'host' });
    gameScreen(code, 'host', { shell, setCleanup });
  }

  async function join(army, name, code) {
    const room = await openRoom(code);
    const st = await room.get();
    if (!st || st.status === 'ended') { room.close(); return toast('No game with code ' + code); }
    const old = lastGame();
    if (old?.code === code && st.status === 'playing' && st.players?.[old.role]) { room.close(); remember(old); return gameScreen(code, old.role, { shell, setCleanup }); }   // back into the same game
    const size = st.size || 2;
    const role = ROLES.slice(1, size).find(r => !st.players?.[r]);
    if (!role) { room.close(); return toast(`That game already has ${size} players`); }
    await wipeOldGame(code);
    const snap = await snapshot(army);
    const upd = { [`players/${role}`]: { name, army: JSON.stringify(snap), cp: 0 }, [`units/${role}`]: initUnits(snap) };
    const joined = ROLES.filter(r => st.players?.[r]).length + 1;
    if (joined >= size) {   // everyone is in: battle round 1, every player gains 1CP (+1 for a Warlord with that ability)
      for (const r of ROLES.slice(0, size)) {
        const cpStart = 1 + (hasCPWarlord(r === role ? snap : JSON.parse(st.players[r].army)) ? 1 : 0);
        if (r === role) upd[`players/${role}`].cp = cpStart;   // can't also write players/<role>/cp in the same update
        else upd[`players/${r}/cp`] = cpStart;
      }
      upd.status = 'playing';
      upd['log/' + Date.now()] = { t: Date.now(), text: `${name} joined. Battle round 1 — every player gains 1CP.` };
    } else upd['log/' + Date.now()] = { t: Date.now(), text: `${name} joined (${joined}/${size}).` };
    await room.update(upd);
    room.close();
    remember({ code, role });
    gameScreen(code, role, { shell, setCleanup });
  }
}

// "At the start of the battle round, if a model with this ability is your WARLORD, gain 1CP."
const hasCPWarlord = snap => snap.units.some(u => membersOf(u).some(m => m.warlordCP));

async function snapshot(army) {
  const f = await loadFaction(army.factionId);
  const idx = await loadIndex();
  const dets = f.detachments.filter(d => army.detachmentIds.includes(d.id));
  return {
    name: army.name, limit: army.limit || 2000, factionId: army.factionId, factionName: army.factionName,
    detachments: dets.map(d => ({ name: d.name, rules: d.rules })),
    strats: [...dets.flatMap(d => d.stratagems.map(s => ({ ...s, detachment: d.name }))), ...idx.coreStratagems],
    units: playUnits(army, f, dets),
  };
}

// Leaders/support units attached in the army list become one attached unit (core rules 19).
function playUnits(army, f, dets) {
  const member = (au, role) => {
    const data = f.units.find(u => u.id === au.unitId);
    const enh = au.enhancementId ? dets.flatMap(d => d.enhancements).find(e => e.id === au.enhancementId) : null;
    return data && { uid: au.uid, name: au.nick ? `${au.nick} (${au.name})` : au.name, photo: getPhoto(data.id), warlord: au.uid === army.warlordUid, warlordCP: au.uid === army.warlordUid && warlordGivesCP(data), role, size: au.size, pts: (au.points || 0) + (au.enhancementCost || 0), wargear: au.wargear || {}, enhancement: enh ? { name: enh.name, desc: enh.desc } : null, data: withEnhancement(data, enh) };
  };
  const uids = new Set(army.units.map(u => u.uid));
  const out = [];
  for (const au of army.units) {
    if (au.attachedTo && uids.has(au.attachedTo)) continue;
    const bg = member(au, 'bodyguard');
    if (!bg) continue;
    const kids = army.units.filter(x => x.attachedTo === au.uid).map(x => member(x, f.units.find(d => d.id === x.unitId)?.support ? 'support' : 'leader')).filter(Boolean);
    const members = [bg, ...kids];
    // abilities an enhancement gives to the whole unit (Stealth, Deep Strike, Scouts…)
    for (const b of members) if (b.enhancement && (members.length > 1 || !/while (?:the|this) (?:bearer|model) is leading/i.test(b.enhancement.desc))) for (const m of members) if (m !== b) m.data = withEnhancement(m.data, b.enhancement, { bearer: false });
    out.push({ uid: bg.uid, name: members.map(m => m.name).join(' + '), size: bg.size, wargear: bg.wargear, enhancement: bg.enhancement, data: bg.data, members });
  }
  return out;
}
function initUnits(snap) {
  const o = {};
  for (const u of snap.units) o[u.uid] = JSON.stringify({ models: buildUnitModels(u), move: 'stationary', engaged: false, fired: [], struck: [], oneShot: [] });
  return o;
}

// ======================================================================================
async function gameScreen(code, role, { shell, setCleanup }) {
  const room = await openRoom(code);
  const root = document.getElementById('app');
  const app = h('div', { class: 'screen' });
  clear(root).append(app);
  const me = role;
  let st = null, armies = {}, units = {}, extras = {};
  const exCache = new Map();
  let view = { dist: 12 }, closed = false;
  const markMaps = {};   // role -> icons that tell apart units with the same datasheet
  const mk = u => markIcon((markMaps[u._role] || [me, ...ROLES].map(r => markMaps[r]).find(m => m?.map.has(u.uid)))?.map.get(u.uid));

  function parse() {
    if (!st) return;
    for (const r of ROLES) {
      const p = st.players?.[r];
      if (p?.army && (!armies[r] || armies[r]._raw !== p.army)) { armies[r] = JSON.parse(p.army); armies[r]._raw = p.army; }
      const ex = st.players?.[r]?.extra || {};
      extras[r] = Object.values(ex).map(v => { if (!exCache.has(v)) exCache.set(v, JSON.parse(v)); return exCache.get(v); });
      units[r] = {};
      for (const [k, v] of Object.entries(st.units?.[r] || {})) units[r][k] = JSON.parse(v);
      const list = unitList(r), key = list.map(u => u.uid + membersOf(u).length).join();
      if (markMaps[r]?.key !== key) markMaps[r] = { key, map: unitMarks(list) };
    }
  }
  let opp = other(role);   // the opponent currently shown / aimed at (switchable in 3-player games)
  const roles = () => ROLES.filter(r => st?.players?.[r]);
  const opps = () => roles().filter(r => r !== me);
  const ffa = () => (st?.size || 2) > 2;
  const nameOf = r => st?.players?.[r]?.name || 'Player';
  const syncOpp = () => { const o = opps(); if (!o.includes(opp)) opp = view.focus && o.includes(view.focus) ? view.focus : (o[0] || opp); };
  const myTurn = () => st?.turn?.active === me;
  const phase = () => st?.turn?.phase || 'command';
  const cp = r => st?.players?.[r]?.cp ?? 0;
  const log = text => ({ ['log/' + Date.now() + Math.floor(Math.random() * 1000)]: { t: Date.now(), by: me, text } });
  const unitState = (r, uid) => units[r]?.[uid];
  const putUnit = (r, uid, s) => ({ [`units/${r}/${uid}`]: JSON.stringify(s) });
  let openSheetRefresh = null;

  // Units currently on the table: attached units whose leaders split off (19.01.01) become
  // a bodyguard-only unit plus one unit per leader.
  function unitList(r) {
    const splits = st?.players?.[r]?.splits || {};
    return [...(armies[r]?.units || []), ...(extras[r] || [])].flatMap(pu => {
      if (!splits[pu.uid]) return [pu];
      const [bg, ...rest] = membersOf(pu);
      return [{ ...pu, name: bg.name, members: [bg] },
        ...rest.map(x => ({ uid: x.uid, name: x.name, size: x.size, wargear: x.wargear, enhancement: x.enhancement, data: x.data, members: [{ ...x, role: 'bodyguard' }] }))];
    });
  }
  /** Room updates for a new unit state, splitting off leaders if its bodyguard was just destroyed. */
  function stateUpdates(r, pu, ns) {
    const upd = putUnit(r, pu.uid, ns);
    if (st?.players?.[r]?.splits?.[pu.uid] || !splitsOnBodyguardDeath(pu)) return upd;
    const mem = membersOf(pu);
    const alive = i => ns.models.some(m => (m.m ?? 0) === i && m.w > 0);
    const bodyIdx = mem.map((x, i) => (x.role === 'bodyguard' ? i : -1)).filter(i => i >= 0);
    if (bodyIdx.some(alive) || !mem.some((x, i) => x.role !== 'bodyguard' && alive(i))) return upd;
    const keys = (list, i) => (list || []).filter(k => k.startsWith(i + ':')).map(k => '0:' + k.slice(k.indexOf(':') + 1));
    const part = i => ({ ...ns, models: ns.models.filter(m => (m.m ?? 0) === i).map(m => ({ ...m, m: 0, char: false })),
      fired: keys(ns.fired, i), struck: keys(ns.struck, i), oneShot: keys(ns.oneShot, i), lost: ns.lost?.[i] ? { 0: ns.lost[i] } : {} });
    Object.assign(upd, putUnit(r, pu.uid, part(0)), { [`players/${r}/splits/${pu.uid}`]: true });
    const names = [];
    mem.forEach((x, i) => { if (i > 0) { Object.assign(upd, putUnit(r, x.uid, part(i))); names.push(x.name); } });
    Object.assign(upd, log(`${mem[0].name} destroyed — ${names.join(' and ')} become separate units.`));
    setTimeout(() => toast(`${mem[0].name} destroyed: ${names.join(', ')} split off`, 3000), 50);
    return upd;
  }
  const refreshOpenSheet = () => openSheetRefresh && openSheetRefresh();
  // Photo for a unit: the one sent with its army, otherwise this phone's own photo of that datasheet.
  const photoOf = m => m.photo || getPhoto(m.data?.id);
  const nextPhase = () => PHASES[PHASES.findIndex(p => p[0] === phase()) + 1];

  // ---- rolls the opponent makes on their own phone (saves, Feel No Pain) ----
  const waiting = new Map();   // request id -> resolve
  const shownReqs = new Map(); // request id -> open sheet (defender side)
  function ask(kind, payload) {
    const id = 'r' + Date.now() + Math.floor(Math.random() * 1000);
    room.update({ [`req/${id}`]: { to: opp, from: me, kind, t: Date.now(), ...payload } });
    return { id, promise: new Promise(res => waiting.set(id, res)), cancel: () => { waiting.delete(id); room.update({ [`req/${id}`]: null }); } };
  }
  function handleRequests() {
    const reqs = st?.req || {};
    for (const [id, res] of waiting) {
      const q = reqs[id];
      if (q && q.answer != null) { waiting.delete(id); room.update({ [`req/${id}`]: null }); res(q.answer); }
    }
    for (const [id, sh] of shownReqs) if (!reqs[id] || reqs[id].answer != null) { sh.el.remove(); shownReqs.delete(id); }
    for (const [id, q] of Object.entries(reqs)) if (q.to === me && q.answer == null && !shownReqs.has(id)) shownReqs.set(id, q.kind === 'react' ? reactSheet(id, q) : q.kind === 'shock' ? shockRequest(id, q) : defenderRoll(id, q));
  }
  function defenderRoll(id, q) {
    const save = q.kind === 'save';
    const s = sheet(save ? 'Roll your saves' : 'Roll Feel No Pain');
    const pass = f => (save ? f >= q.need && f !== 1 : f >= q.need);
    // re-rolls: from active effects (sent by the attacker) and this unit's own abilities
    const unit = unitList(me).find(u => u.uid === q.uid);
    const own = save && unit ? membersOf(unit).flatMap(m => abilityRerolls(m.data).filter(x => x.key === 'rrSave').map(x => ({ ...x, source: x.source + (membersOf(unit).length > 1 ? ` (${m.name})` : '') }))) : [];
    const opts = [...(q.rr ? [{ value: q.rr, source: 'active effect', conditional: false }] : []), ...own];
    const onOpt = opts.map(o => !o.conditional);
    const host = h('div');
    const start = () => {
      const rr = opts.reduce((best, o, i) => (onOpt[i] ? (best === 'all' || o.value === 'all' ? 'all' : '1') : best), null);
      rollEntry(host, {
        n: q.n, all: true, success: pass, label: f => (save ? (pass(f) ? 'saved' : 'fail') : (pass(f) ? 'ignored' : 'lost')),
        reroll: rr === '1' ? f => f === 1 : rr === 'all' ? f => !pass(f) : null,
        command: save ? commandFor(me, unit) : null,
        hint: `Tap every die you rolled (${q.n}), hold to remove one.${rr ? ` You'll re-roll ${rr === '1' ? '1s' : 'failed dice'} next.` : ''}`,
        tally: c => (save ? `Failed: ${c.reduce((t, k, f) => t + (f && !pass(f) ? k : 0), 0)}` : `Ignored: ${c.reduce((t, k, f) => t + (f && pass(f) ? k : 0), 0)}`) + ` · ${c.reduce((t, k) => t + k, 0)}/${q.n} entered`,
        confirm: () => 'Done',
      }).then(c => {
        const answer = c.reduce((t, k, f) => t + (f && (save ? !pass(f) : pass(f)) ? k : 0), 0);
        room.update({ [`req/${id}/answer`]: answer }); s.close(); shownReqs.delete(id); toast('Sent to your opponent');
      });
    };
    s.body.append(h('div', { class: 'pad' },
      h('div', { class: 'def-from' }, h('b', {}, q.attacker), ` attacks your `, h('b', {}, q.target), q.weapon ? ` with ${q.weapon}` : ''),
      (() => {   // how much the unit can still take
        const us = unitState(me, q.uid);
        if (!us) return null;
        const alive = us.models.filter(m => m.w > 0);
        const hurt = alive.find(m => m.w < m.W && !m.char) || alive.find(m => m.w < m.W);
        return h('div', { class: 'wounds-left' },
          h('div', {}, h('b', {}, `${alive.length}/${us.models.length}`), h('small', {}, 'models')),
          h('div', {}, h('b', {}, String(alive.reduce((t, m) => t + m.w, 0))), h('small', {}, 'wounds left')),
          h('div', {}, h('b', {}, hurt ? `${hurt.w}/${hurt.W}` : `${alive[0]?.W ?? 0}`), h('small', {}, hurt ? 'wounded model' : 'W per model')));
      })(),
      h('div', { class: 'roll-call' }, h('span', {}, 'Roll '), h('span', { class: 'big-n' }, q.n), h('span', {}, save ? ' dice · save on ' : ' dice · ignore on '), h('span', { class: 'big-n' }, q.need + '+')),
      (q.notes || []).map(n => h('p', { class: 'muted' }, n)),
      q.banner ? h('p', { class: 'banner' }, q.banner) : null,
      opts.length ? h('div', { class: 'fx-box' }, h('div', { class: 'fx-title' }, 'RE-ROLLS'), opts.map((o, i) => h('label', { class: 'toggle' },
        h('input', { type: 'checkbox', checked: onOpt[i], onchange: e => { onOpt[i] = e.target.checked; start(); } }),
        h('span', {}, h('b', {}, `Re-roll ${o.value === '1' ? 'saves of 1' : 'failed saves'}`), h('small', {}, ` · ${o.source}${o.conditional ? ' (check its condition)' : ''}`))))) : null,
      host));
    start();
    return s;
  }

  // ---- stratagem / ability effects -------------------------------------------------------
  const stamp = () => ({ round: st.turn.round, active: st.turn.active, phase: st.turn.phase });
  const samePhase = x => !!x && x.round === st.turn.round && x.active === st.turn.active && x.phase === st.turn.phase;
  function effectLive(e) {
    const t = st.turn, sameTurn = t.round === e.set.round && t.active === e.set.active;
    if (e.aura && e.src && !aliveIn(e.by, e.src)) return false;   // its source is gone
    if (e.until === 'battle' || e.until === 'removed') return true;
    if (e.until === 'turn') return sameTurn;
    if (e.until === 'nextCommand') return !(t.active === e.by && !sameTurn);   // until the user's next turn starts
    return sameTurn && t.phase === e.set.phase;                                // 'phase' (default)
  }
  const liveEffects = () => Object.entries(st?.effects || {}).filter(([, e]) => effectLive(e));
  /** Effects on one unit: when it attacks ('attacking') or is attacked ('attacked'). */
  function effectsOn(role, uid, when, weaponType) {
    const out = [];
    for (const [id, e] of liveEffects()) (e.items || []).forEach((it, i) => {
      if (it.role === role && it.uid === uid && it.when === when && (!it.filter || (it.filter === 'melee') === (weaponType === 'Melee'))) out.push({ id: id + ':' + i, source: e.name, mods: it.mods });
    });
    return out;
  }
  /** Status names (e.g. "Afflicted") currently on a unit from buffs/debuffs. */
  const unitTags = (role, uid) => [...new Set(liveEffects().filter(([, e]) => e.tag && (e.items || []).some(it => it.role === role && it.uid === uid)).map(([, e]) => e.tag))];
  const unitHasEffects = (role, uid) => liveEffects().some(([, e]) => (e.items || []).some(it => it.role === role && it.uid === uid) || e.unit === uid);
  function pruneEffects() {
    if (!myTurn()) return;
    const dead = Object.entries(st?.effects || {}).filter(([, e]) => !effectLive(e)).map(([id]) => id);
    if (dead.length) room.update(Object.fromEntries(dead.map(id => [`effects/${id}`, null])));
  }
  /** Command Re-roll for a player: 1CP, once per phase, re-rolls one die. */
  function commandFor(role, unit = null) {
    const rule = { name: 'COMMAND RE-ROLL', cp: 1 }, cost = () => (unit ? stratCost(rule, unit, role) : 1);
    return {
      cost,
      available: () => cp(role) >= cost() && !samePhase(st.used?.[role]?.['COMMAND RE-ROLL']),
      use: async () => {
        const c = cost();
        if (cp(role) < c) { toast('Not enough CP'); return false; }
        await room.update({ [`players/${role}/cp`]: cp(role) - c, [`used/${role}/COMMAND RE-ROLL`]: stamp(), ...discountUsed(rule, unit, role), ...log(`${st.players[role].name} used COMMAND RE-ROLL (${c}CP).`) });
        return true;
      },
    };
  }
  /** Pick a unit for a stratagem/ability; units matching the keywords first, the rest under "Other units". */
  function pickUnit(role, alts, title, { exclude, only, reserves } = {}) {
    const rs = Array.isArray(role) ? role : [role];   // several roles = units of every opponent
    return new Promise(res => {
      let done = false;
      const s = sheet(title, { onClose: () => { if (!done) res(null); } });
      const all = rs.flatMap(r => unitList(r).filter(u => (reserves ? inRes(r, u) : aliveIn(r, u.uid)) && u.uid !== exclude && (!only || only(u))).map(u => ({ ...u, _role: r, name: rs.length > 1 ? `${u.name} · ${nameOf(r)}` : u.name })));
      const fits = u => membersOf(u).some(m => matchesKeywords(m.data, alts));
      const item = u => h('button', { class: 'list-item', onclick: () => { done = true; s.close(); res(u); } },
        h('div', { class: 'li-badge' + (u._role !== me ? ' theirs' : '') }, avatar(u.data.name, photoOf(membersOf(u)[0]))), h('div', { class: 'li-main' }, h('b', {}, mk(u), u.name)));
      const yes = all.filter(fits), no = all.filter(u => !fits(u));
      s.body.append(h('div', {},
        alts && alts.length ? h('p', { class: 'muted pad' }, 'Eligible: ' + alts.join(' / ')) : null,
        h('div', { class: 'list' }, yes.map(item)),
        !yes.length ? h('p', { class: 'muted pad' }, 'No unit matches — pick one below if the rule allows it.') : null,
        no.length ? h('details', { class: 'det pad-x' }, h('summary', {}, h('b', {}, `Other units (${no.length})`)), h('div', { class: 'list' }, no.map(item))) : null));
    });
  }
  /** Record an effect (stratagem or ability) so attacks pick it up automatically while it lasts. */
  function effectUpdate(name, effectText, friendly, enemy, until) {
    const items = parseEffects(effectText).map(e => ({ role: e.side === 'enemy' ? (enemy?._role || opp) : me, uid: e.side === 'enemy' ? enemy?.uid : friendly?.uid, when: e.when, filter: e.filter, mods: e.mods }))
      .filter(it => it.uid);
    const id = 'e' + Date.now() + Math.floor(Math.random() * 1000);
    return { [`effects/${id}`]: { name, by: me, until, set: stamp(), items, text: effectText, unit: friendly?.uid || enemy?.uid || null } };
  }

  // ---- special weapons lost with their models ----------------------------------------------
  // Once the standard-loadout models are gone, the owner says which special weapon each removed model had.
  let lossOpen = false, lossTimer = 0;
  const lossSkip = new Map();   // uid:mi -> models alive when "decide later" was tapped
  function checkSpecialLosses() {
    if (closed || lossOpen || !st || st.status !== 'playing') return;
    if (document.querySelector('.sheet-wrap, .round-pop')) { clearTimeout(lossTimer); lossTimer = setTimeout(checkSpecialLosses, 900); return; }
    for (const u of unitList(me)) {
      const s = unitState(me, u.uid);
      if (!s) continue;
      const mem = membersOf(u);
      for (let mi = 0; mi < mem.length; mi++) {
        const x = mem[mi];
        const alive = s.models.filter(m => (m.m ?? 0) === mi && m.w > 0).length;
        // one-model units (Helbrute…) and units at full strength can't have lost a carrier
        if (!alive || x.size <= 1 || alive >= s.models.filter(m => (m.m ?? 0) === mi && !m.gone).length) continue;
        const lost = s.lost?.[mi] || {};
        const c = specialCarriers(x.data, x.size, x.wargear, lost);
        // one kind of special weapon left: the survivors all have it, nothing to choose
        if (alive >= c.carriers || c.groups.length < 2 || lossSkip.get(u.uid + ':' + mi) === alive) continue;
        lossOpen = true;
        const sh = sheet('Special weapon lost', { onClose: () => { lossOpen = false; lossSkip.set(u.uid + ':' + mi, alive); } });
        const pick = async g => {
          const left = wargearLeft(x.data, x.size, x.wargear, x.size, lost);   // what each group still has
          const nl = { ...lost };
          for (const w of g.weapons) nl[w] = (nl[w] || 0) + (g.single ? (left[w] || 0) : 1);
          const cur = unitState(me, u.uid);
          await room.update({ ...putUnit(me, u.uid, { ...cur, lost: { ...(cur.lost || {}), [mi]: nl } }), ...log(`${u.name}: the model with ${g.weapons.join(' + ')} was removed.`) });
          lossOpen = false; sh.el.remove();
          setTimeout(checkSpecialLosses, 50);   // more than one special model may have died
        };
        sh.body.append(h('div', { class: 'pad' },
          h('p', {}, h('b', {}, x.name), ` has ${alive} model${alive > 1 ? 's' : ''} left but ${c.carriers} carry special weapons. Which model was removed?`),
          h('div', { class: 'aboxes' }, c.groups.map(g => h('button', { class: 'abox', onclick: () => pick(g) },
            h('div', { class: 'abox-top' }, h('b', {}, g.weapons.join(' + '))), h('div', { class: 'abox-prof' }, g.single ? 'one model carrying all of these' : 'one model with this weapon')))),
          h('button', { class: 'btn ghost', style: { marginTop: '10px' }, onclick: () => sh.close() }, 'Decide later')));
        return;
      }
    }
  }

  async function endGame() {
    if (!await confirmBox('End this game for both players and go back to the main page?', 'End game')) return;
    await room.update({ status: 'ended', endedBy: st.players[me]?.name || 'A player' });
    setTimeout(() => room.set(null), 4000);   // remove the room once the other phone has seen it
  }

  function leave(gone = true) {
    sessionStorage.removeItem(SESSION);
    if (gone) localStorage.removeItem(LAST);
    location.hash = '#/';
  }

  function render() {
    if (!st) {
      clear(app).append(h('div', { class: 'waiting' }, h('p', {}, 'This game no longer exists.'), h('button', { class: 'btn', onclick: () => leave() }, 'Back home')));
      return;
    }
    if (st.status === 'waiting') return renderWaiting();
    if (st.status === 'ended') {
      document.querySelectorAll('.sheet-wrap').forEach(w => w.remove());
      toast(`${st.endedBy || 'A player'} ended the game`, 3000);
      return leave();
    }
    renderGame();
  }

  function renderWaiting() {
    clear(app).append(h('div', { class: 'waiting' },
      h('div', { class: 'spinner' }),
      h('div', { class: 'muted' }, ffa() ? `Waiting for players… ${roles().length}/${st.size}` : 'Waiting for your opponent…'),
      h('div', { class: 'big-code' }, code),
      h('p', { class: 'muted' }, ffa() ? 'Tell the other two players to open Play, choose their army and join with this code.' : 'Tell your opponent to open Play, choose their army and join with this code.'),
      ffa() ? h('div', { class: 'muted' }, 'In: ' + roles().map(nameOf).join(', ')) : null,
      !online ? h('p', { class: 'banner' }, 'Test mode: open this app in another tab and join with the code.') : null,
      h('div', { class: 'muted' }, 'Your army: ' + (armies[me]?.name || '')),
      h('button', { class: 'btn ghost', onclick: async () => { if (await confirmBox('Cancel this game?', 'Cancel game')) { await room.set(null); leave(); } } }, 'Cancel')));
  }

  function unitTile(r, u) {
    const s0 = unitState(r, u.uid) || { models: [] };
    const s = { ...s0, models: s0.models.filter(m => !m.gone) };
    const alive = s.models.filter(m => m.w > 0);
    const pr = r === me ? unitPrompts(u) : [];
    const totalW = s.models.reduce((a, m) => a + m.W, 0), leftW = s.models.reduce((a, m) => a + Math.max(0, m.w), 0);
    const dead = !alive.length;
    const flags = [];
    if (s.shock && !dead) flags.push(h('span', { class: 'flag shock' }, 'SHOCKED'));
    if (s.engaged) flags.push(h('span', { class: 'flag eng' }, 'ENG'));
    if (s.setUp && !dead) flags.push(h('span', { class: 'flag mv' }, 'SET UP'));
    const cargo = cargoOf(r, u.uid);
    const tags = unitTags(r, u.uid);
    if (tags.length) tags.slice(0, 2).forEach(t => flags.push(h('span', { class: 'flag fx' }, t.toUpperCase().slice(0, 10))));
    else if (unitHasEffects(r, u.uid)) flags.push(h('span', { class: 'flag fx' }, 'FX'));
    if (s.fired?.length) flags.push(h('span', { class: 'flag' }, 'SHOT'));
    if (s.struck?.length) flags.push(h('span', { class: 'flag' }, 'FOUGHT'));
    if (s.move && s.move !== 'stationary') flags.push(h('span', { class: 'flag mv' }, MOVES.find(m => m[0] === s.move)?.[1].toUpperCase()));
    const mem = membersOf(u);
    // a leader brought back as its own unit (e.g. Protocol of the Eternal Revenant) is no longer part of this one
    const leaders = mem.slice(1).filter((x, i) => !s0.models.some(m => (m.m ?? 0) === i + 1) || s0.models.some(m => (m.m ?? 0) === i + 1 && !m.gone));
    const mark = markMaps[r]?.map.get(u.uid);
    // Fight phase: units that aren't in a fight are greyed out
    const f = st.fight, out = !dead && phase() === 'fight' && f && !f.over && (r === me && f.picker === me ? !canFight(me, u, f.done, f.step) : !engagedNow(r, u));
    return h('button', { class: 'tile' + (dead ? ' dead' : '') + (out ? ' out' : '') + (s.shock && !dead ? ' shocked' : '') + (leaders.length ? ' attached' : '') + (pr.length ? ' alert' : ''), onclick: () => (pr.length ? promptList(pr, u) : r === me ? myUnitSheet(u) : enemyUnitSheet(u, r)) },
      pr.length ? h('span', { class: 'bang' }, '!') : null,
      h('div', { class: 'tile-badge ' + (r === me ? 'mine' : 'theirs') }, avatar(u.data.name, photoOf(mem[0]))),
      markIcon(mark),
      h('div', { class: 'tile-name' }, mem[0].name),
      mark ? h('div', { class: 'tile-diff' }, mark.label) : null,
      mem.some(m => m.warlord) ? h('span', { class: 'tile-wl', title: 'Warlord' }, '♛') : null,
      leaders.length ? h('div', { class: 'tile-lead' }, '★ ' + leaders.map(l => l.name).join(', ')) : null,
      cargo.length ? h('div', { class: 'tile-cargo' }, `▣ ${cargo.reduce((t, x) => t + modelsIn(r, x), 0)} inside`) : null,
      h('div', { class: 'tile-models' }, dead ? 'DESTROYED' : `${alive.length}/${s.models.length} · ${leftW}W`),
      h('div', { class: 'wbar' }, h('span', { style: { width: (totalW ? (100 * leftW / totalW) : 0) + '%' } })),
      h('div', { class: 'flags' }, flags));
  }

  const ringBtn = r => (armies[r] && hasRanges(r) ? h('button', { class: 'ring-btn', style: `--ring:${theme(armies[r].factionId)[0]}`, 'aria-label': 'Ranges', onclick: () => rangeSheet(r) }, h('i', {}), hasContagion(r) ? contagionRange(r) + '"' : '') : null);
  function renderGame() {
    const myA = armies[me], opA = armies[opp];
    const t = st.turn;
    clear(app).append(h('div', { class: 'game' },
      h('section', { class: 'half mine' },
        h('div', { class: 'half-head' }, h('b', {}, (st.players[me]?.name || 'You') + ' · ' + (myA?.factionName || '')), h('span', { class: 'row gap' }, resBtn(me), ringBtn(me), h('span', { class: 'cp-pill' }, cp(me) + ' CP'))),
        h('div', { class: 'tiles' }, unitList(me).filter(u => !isOff(me, u.uid)).map(u => unitTile(me, u)))),
      h('div', { class: 'midbar' },
        h('div', { class: 'phases' }, PHASES.map(([k, l]) => h('button', {
          class: 'ph' + (t.phase === k ? ' on' : ''), disabled: !myTurn() ? true : null,
          onclick: () => (shockPending().length ? shockStepSheet() : advancePhase(k)),
        }, l))),
        h('div', { class: 'mid-row' },
          h('button', { class: 'btn strat-btn' + (armyPrompts().length ? ' alert' : ''), onclick: stratSheet }, '✦ Strat', h('span', { class: 'cp-badge' }, cp(me) + 'CP'), armyPrompts().length ? h('span', { class: 'bang' }, '!') : null),
          h('button', { class: 'btn fx-btn', onclick: () => buffSheet() }, '⚑ FX'),
          h('div', { class: 'turn-info' }, h('div', { class: 'round' }, 'ROUND ' + t.round), h('div', { class: myTurn() ? 'yt' : 'ot' }, myTurn() ? 'YOUR TURN' : ffa() ? `${nameOf(t.active).toUpperCase()}'S TURN` : 'OPPONENT\'S TURN')),
          !myTurn() ? h('button', { class: 'btn ghost end-btn', onclick: gameMenu }, '⋯ Menu')
            : t.closing ? h('button', { class: 'btn end-btn next wait', onclick: async () => { if (await confirmBox('Some players can still react at the end of this phase. Move on without them?', 'Move on')) { if (t.closing === 'end') finishTurn(); else advancePhase(); } } }, h('span', {}, 'WAITING…'), h('small', {}, `${endPrompts().length} reaction(s)`))
            : nextPhase() ? h('button', { class: 'btn end-btn next', onclick: () => closePhase('next') }, h('span', {}, 'NEXT PHASE'), h('small', {}, '→ ' + nextPhase()[1]))
            : h('button', { class: 'btn end-btn', onclick: endTurn }, 'END TURN')),
        phaseAction(),
        myTurn() ? h('button', { class: 'menu-link', onclick: gameMenu }, 'Game menu · log · CP') : null),
      ffa() && !view.focus ? opponentPicker() :
      h('section', { class: 'half theirs' },
        h('div', { class: 'half-head' },
          h('b', {}, (st.players[opp]?.name || 'Opponent') + ' · ' + (opA?.factionName || '')),
          h('span', { class: 'row gap' }, resBtn(opp), ringBtn(opp), h('span', { class: 'cp-pill' }, cp(opp) + ' CP'),
            ffa() ? h('button', { class: 'cycle-btn', 'aria-label': 'Switch opponent', onclick: () => { const o = opps(); opp = o[(o.indexOf(opp) + 1) % o.length]; view.focus = opp; renderGame(); } }, '⟳') : null)),
        h('div', { class: 'tiles' }, unitList(opp).filter(u => !isOff(opp, u.uid)).map(u => unitTile(opp, u))))));
  }

  function phaseAction() {
    const f = st.fight;
    if (st.turn.closing) return h('div', { class: 'phase-act off' }, `End of phase: waiting for ${endPrompts().length} reaction(s)…`);
    const wr = wrecked().length;
    if (wr) return h('button', { class: 'phase-act hot', onclick: wreckSheet }, `☠ Emergency disembark: ${wr} unit${wr > 1 ? 's' : ''}`);
    if (needsLoad(me) && phase() !== 'fight') return h('button', { class: 'phase-act hot', onclick: loadSheet }, '▣ Before the battle: transports and reserves');
    const ld = phase() === 'command' && opps().find(needsLoad);
    if (ld) return h('div', { class: 'phase-act off' }, `${nameOf(ld)} is setting up transports and reserves…`);
    const sh = shockPending().length;
    if (sh) return h('button', { class: 'phase-act hot', onclick: () => shockStepSheet() }, `☠ Battle-shock step: ${sh} unit${sh > 1 ? 's' : ''} must test`);
    const late = lateUnits(me), can = myTurn() && phase() === 'movement' ? reserveList(me).filter(u => canArrive(u)) : [];
    if (can.length) return h('button', { class: 'phase-act' + (late.length ? ' hot' : ''), onclick: () => reserveSheet(me) }, late.length ? `▽ Last chance: ${late.length} unit${late.length > 1 ? 's' : ''} must arrive now` : `▽ ${can.length} unit${can.length > 1 ? 's' : ''} can arrive from reserves`);
    if (phase() === 'charge' && myTurn()) return h('button', { class: 'phase-act', onclick: chargeFlow }, '⚡ Declare a charge');
    if (phase() === 'fight') {
      if (!f) return myTurn() ? h('button', { class: 'phase-act', onclick: () => room.update({ fight: tidy(initFight()) }) }, '⚔ Start the fights') : null;
      if (f.over) return h('div', { class: 'phase-act off' }, 'All fights resolved');
      if (f.picker === me) return h('button', { class: 'phase-act hot', onclick: fightPicker }, `⚔ Your pick: choose a unit to fight${f.step === 'ff' ? ' (Fights First)' : ''}`);
      return h('div', { class: 'phase-act off' }, `${nameOf(f.picker)} is choosing a unit to fight…`);
    }
    return null;
  }

  /** 3-player games: the bottom half shows one icon per opponent (their Warlord); tap one to see that army. */
  function opponentPicker() {
    return h('section', { class: 'half theirs' },
      h('div', { class: 'half-head' }, h('b', {}, 'OPPONENTS'), h('span', { class: 'muted' }, 'tap an army')),
      h('div', { class: 'opp-pick' }, opps().map(r => {
        const a = armies[r];
        const wl = (a?.units || []).flatMap(u => membersOf(u)).find(m => m.warlord) || membersOf((a?.units || [])[0] || { members: [] })[0];
        const alive = unitList(r).filter(u => (unitState(r, u.uid)?.models || []).some(m => m.w > 0)).length;
        return h('button', { class: 'opp-card' + (st.turn.active === r ? ' active' : ''), onclick: () => { view.focus = r; opp = r; renderGame(); } },
          h('div', { class: 'opp-badge' }, wl ? avatar(wl.data?.name || wl.name, photoOf(wl)) : initials(a?.factionName || '?')),
          h('b', {}, nameOf(r)), h('small', {}, a?.factionName || ''),
          h('div', { class: 'opp-meta' }, `${cp(r)} CP · ${alive}/${unitList(r).length} units`),
          st.turn.active === r ? h('div', { class: 'flag fx' }, 'THEIR TURN') : null);
      })));
  }

  /** Is this player's Warlord (with a "gain 1CP" ability) still on the battlefield? */
  function warlordCPAlive(r) {
    for (const pu of armies[r]?.units || []) {
      const mi = membersOf(pu).findIndex(m => m.warlordCP);
      if (mi < 0) continue;
      const m = membersOf(pu)[mi];
      const own = unitState(r, m.uid);   // after a split the leader has its own state
      if (st.players[r].splits?.[pu.uid] && own) return own.models.some(x => x.w > 0);
      return (unitState(r, pu.uid)?.models || []).some(x => (x.m ?? 0) === mi && x.w > 0);
    }
    return false;
  }

  async function endTurn() {
    if (!await confirmBox('End your turn? Your opponent\'s turn starts and both players gain 1CP (Gain Core CP).', 'End turn')) return;
    closePhase('end');
  }
  async function finishTurn() {
    if (advancing) return;
    advancing = true;
    const order = roles();
    const next = order[(order.indexOf(me) + 1) % order.length];
    let round = st.turn.round;
    if (next === (st.turn.first || 'host')) round++;
    const newRound = round !== st.turn.round;
    const bonus = r => (newRound && warlordCPAlive(r) ? 1 : 0);
    const wlNote = roles().filter(r => bonus(r)).map(r => `${st.players[r].name} +1CP (Warlord)`).join(', ');
    const upd = {
      'turn/active': next, 'turn/phase': 'command', 'turn/round': round,
      ...Object.fromEntries(roles().map(r => [`players/${r}/cp`, cp(r) + 1 + bonus(r)])),
      ...log(`${st.players[me].name} ended their turn. ${newRound ? 'Battle round ' + round + '. ' : ''}${st.players[next].name}'s turn — ${roles().length > 2 ? 'every player gains' : 'both players gain'} 1CP.${wlNote ? ' ' + wlNote + '.' : ''}`),
    };
    for (const r of roles()) for (const [uid, s] of Object.entries(units[r] || {})) {
      // foes that were destroyed no longer keep a unit engaged
      const ew = (s.engagedWith || []).filter(f => aliveIn(f.role, f.uid));
      const engaged = !!s.engaged && (!(s.engagedWith || []).length || ew.length > 0);
      Object.assign(upd, putUnit(r, uid, { ...s, fired: [], struck: [], move: 'stationary', setUp: false, arrived: undefined, engagedWith: ew, engaged }));
    }
    reserveTurnEnd(upd, round, newRound);
    Object.assign(upd, pruneAllPrompts(), { 'turn/closing': null, 'turn/shocked': null, fight: null }, emitPrompts({ kind: 'phase', at: 'start', phase: 'command', active: next }));
    try { await room.update(upd); } finally { advancing = false; }
    if (round > 5) toast('Battle round 5 is over — the battle ends!');
  }

  function gameMenu() {
    const s = sheet('Game ' + code, { full: true });
    const logs = Object.values(st.log || {}).sort((a, b) => b.t - a.t);
    s.body.append(h('div', { class: 'pad' },
      h('button', { class: 'btn danger', style: { width: '100%', marginBottom: '6px' }, onclick: () => { s.close(); endGame(); } }, 'End game'),
      h('button', { class: 'btn ghost', style: { width: '100%', marginBottom: '6px' }, onclick: updateNow }, '⟳ Update app (the game stays open)'),
      h('div', { class: 'field' }, h('label', {}, 'Your CP (manual adjust)'), stepper(cp(me), { min: 0, max: 99, onChange: v => room.update({ [`players/${me}/cp`]: v }) })),
      st.turn.round === 1 && st.turn.phase === 'command' ? opps().map(o => h('button', {
        class: 'btn ghost', style: { width: '100%', marginBottom: '6px' }, onclick: async () => {
          s.close();
          // turn order follows host → guest → p3 from whoever won the roll-off
          await room.update({ 'turn/active': o, 'turn/first': o, ...log(`${st.players[o].name} takes the first turn.`) });
        },
      }, `${nameOf(o)} goes first (roll-off)`)) : null,
      h('div', { class: 'ds-sec' }, 'ACTIVE EFFECTS'),
      liveEffects().length ? liveEffects().map(([, e]) => h('div', { class: 'log' }, h('b', {}, e.name), ` (${st.players[e.by]?.name}, until ${e.until === 'phase' ? 'end of phase' : e.until === 'turn' ? 'end of turn' : e.until === 'nextCommand' ? 'their next turn' : 'end of battle'}): `,
        (e.items || []).length ? e.items.map(it => `${unitList(it.role).find(u => u.uid === it.uid)?.name || 'unit'} — ${modsText(it.mods)}`).join('; ') : h('span', { class: 'muted' }, e.text.slice(0, 160)))) : h('p', { class: 'muted' }, 'None right now.'),
      h('div', { class: 'ds-sec' }, 'BATTLE LOG'),
      logs.length ? logs.map(l => h('div', { class: 'log' }, h('small', {}, new Date(l.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), ' ', l.text)) : h('p', { class: 'muted' }, 'Nothing yet.'),
      h('div', { class: 'ds-sec' }, 'YOUR DETACHMENT RULES'),
      (armies[me]?.detachments || []).map(d => h('div', {}, h('b', {}, d.name), d.rules.map(r => h('div', { class: 'ab' }, h('b', {}, r.name + ': '), h('span', { html: r.desc }))))),
      h('button', { class: 'btn ghost', style: { marginTop: '16px' }, onclick: async () => { if (await confirmBox('Leave this game? You can rejoin with the code ' + code + '.', 'Leave')) { s.close(); leave(false); } } }, 'Leave for now (rejoin later)')));
  }

  // ---- buffs & debuffs (army rules, auras, statuses like Afflicted) ----------------------
  const strip = t => (t || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  function buffSources() {
    const seen = new Set(), out = [];
    const add = (name, desc, from) => { const k = name.toLowerCase(); if (!desc || seen.has(k)) return; seen.add(k); out.push({ name, desc, from }); };
    for (const u of unitList(me)) for (const m of membersOf(u)) for (const a of m.data.abilities) {
      if (a.type === 'Faction') add(a.name, a.desc, 'Army rule');
    }
    for (const d of armies[me]?.detachments || []) for (const r of d.rules) add(r.name, r.desc, 'Detachment: ' + d.name);
    for (const u of unitList(me)) for (const m of membersOf(u)) for (const a of m.data.abilities) {
      const t = strip(a.desc);
      if (a.type !== 'Core' && a.type !== 'Wargear' && (/aura/i.test(a.name) || /\b(friendly|enemy) [\w' -]*units? within\b/i.test(t))) add(a.name, a.desc, m.name);
    }
    return out;
  }
  function buffSheet() {
    const s = sheet('Buffs & debuffs', { full: true });
    const draw = () => {
      const live = liveEffects();
      const srcs = buffSources();
      clear(s.body).append(h('div', { class: 'pad' },
        h('p', { class: 'muted' }, 'Put an army rule, aura or status (e.g. Afflicted) on the units it affects. Attacks apply what the app can read, and the unit tiles show the status.'),
        h('div', { class: 'ds-sec' }, `ACTIVE (${live.length})`),
        live.length ? live.map(([id, e]) => h('div', { class: 'fx-row' },
          h('div', { class: 'grow' }, h('b', {}, e.tag || e.name), h('small', { class: 'muted' }, ` · ${st.players[e.by]?.name} · ${({ phase: 'end of phase', turn: 'end of turn', nextCommand: 'their next turn', battle: 'end of battle', removed: 'until removed' })[e.until] || e.until}`),
            h('div', { class: 'fx-units' }, (e.items || []).length ? [...new Set(e.items.map(it => unitList(it.role).find(u => u.uid === it.uid)?.name).filter(Boolean))].join(', ') + (e.items.some(it => Object.keys(it.mods || {}).length) ? ' — ' + [...new Set(e.items.map(it => modsText(it.mods)).filter(Boolean))].join(' · ') : '') : strip(e.text).slice(0, 120))),
          h('button', { class: 'btn small ghost', onclick: async () => { await room.update({ [`effects/${id}`]: null, ...log(`${st.players[me].name} removed ${e.tag || e.name}.`) }); draw(); } }, 'Remove'))) : h('p', { class: 'muted' }, 'None right now.'),
        h('div', { class: 'ds-sec' }, 'ADD FROM YOUR ARMY'),
        h('div', { class: 'aboxes' }, srcs.map(src => h('button', { class: 'abox use-box', onclick: () => buffBuilder(src, draw) },
          h('div', { class: 'abox-top' }, h('b', {}, src.name), h('span', { class: 'cnt' }, '+')), h('div', { class: 'abox-prof' }, src.from)))),
        h('button', { class: 'btn ghost big', style: { marginTop: '10px' }, onclick: () => buffBuilder({ name: 'Custom effect', desc: '', from: 'custom' }, draw) }, '+ Custom buff / debuff')));
    };
    draw();
  }
  const QUICK = {
    attacked: [['t', -1, '−1 Toughness'], ['hit', -1, '−1 to be hit'], ['wound', -1, '−1 to be wounded'], ['cover', true, 'Benefit of cover'], ['fnp', 6, 'Feel No Pain 6+'], ['fnp', 5, 'Feel No Pain 5+'], ['ap', -1, 'Worsen incoming AP by 1'], ['dmg', -1, '−1 Damage taken'], ['rrSave', '1', 'Re-roll saves of 1']],
    attacking: [['hit', 1, '+1 to hit'], ['hit', -1, '−1 to hit'], ['wound', 1, '+1 to wound'], ['wound', -1, '−1 to wound'], ['ap', 1, 'Improve AP by 1'], ['s', 1, '+1 Strength'], ['lethal', true, '[Lethal Hits]'], ['sustained', '1', '[Sustained Hits 1]'], ['crit', 5, 'Critical hits on 5+'], ['rrHit', '1', 'Re-roll hit rolls of 1'], ['rrWound', '1', 'Re-roll wound rolls of 1']],
  };
  function buffBuilder(src, onDone, preset = null) {
    const text = strip(src.desc);
    const status = (/\bit is ([A-Z][a-z]+)\b/.exec(text) || /\bare ([A-Z][a-z]+)\b \(see below\)/.exec(text) || [])[1];
    const fx = parseEffects(text);
    const st2 = {
      tag: status || (src.from === 'custom' ? '' : src.name.replace(/\s*\(.*?\)\s*/g, ' ').trim()),
      side: /\benemy\b/i.test(text) || status ? opp : me,   // any player's army in 3-player games
      until: status ? 'removed' : 'turn',
      attacked: Object.assign({}, ...fx.filter(e => e.when === 'attacked').map(e => e.mods)),
      attacking: Object.assign({}, ...fx.filter(e => e.when === 'attacking').map(e => e.mods)),
      units: new Set(preset?.units || []),
    };
    if (preset?.side) st2.side = preset.side;
    if (status) {   // a status like Afflicted: only its fixed part (−1 Toughness); options chosen before the battle (Plagues) are added with the switches
      st2.attacked = /subtract 1 from the toughness/i.test(text) ? { t: -1 } : {};
      st2.attacking = {};
    }
    const s = sheet(src.name.replace(/\s*\(.*?\)\s*/g, ' ').trim(), { full: true });
    const draw = () => {
      const chip = (when, [k, v, label]) => h('button', { class: 'chip' + (st2[when][k] === v ? ' on' : ''), onclick: () => { if (st2[when][k] === v) delete st2[when][k]; else st2[when][k] = v; draw(); } }, label);
      const units = unitList(st2.side).filter(u => aliveIn(st2.side, u.uid));
      clear(s.body).append(h('div', { class: 'pad' },
        text ? h('details', { class: 'det' }, h('summary', {}, h('b', {}, 'Rules text')), h('div', { class: 'ab', html: src.desc })) : null,
        h('div', { class: 'field' }, h('label', {}, 'Status name (shown on the units)'), h('input', { class: 'input', value: st2.tag, placeholder: 'e.g. Afflicted', oninput: e => { st2.tag = e.target.value; } })),
        h('div', { class: 'field' }, h('label', {}, 'Affects'), h('div', { class: 'seg wrap' },
          ...opps().map(o => h('button', { class: st2.side === o ? 'on' : '', onclick: () => { st2.side = o; st2.units.clear(); draw(); } }, opps().length > 1 ? nameOf(o) : 'Enemy units')),
          h('button', { class: st2.side === me ? 'on' : '', onclick: () => { st2.side = me; st2.units.clear(); draw(); } }, 'Your units'))),
        h('div', { class: 'field' }, h('label', {}, `Units (${st2.units.size} selected)`),
          h('div', { class: 'chips' }, h('button', { class: 'chip', onclick: () => { units.forEach(u => st2.units.add(u.uid)); draw(); } }, 'Select all'), h('button', { class: 'chip', onclick: () => { st2.units.clear(); draw(); } }, 'None')),
          h('div', { class: 'list unit-pick' }, units.map(u => h('label', { class: 'list-item check' },
            h('input', { type: 'checkbox', checked: st2.units.has(u.uid), onchange: e => { e.target.checked ? st2.units.add(u.uid) : st2.units.delete(u.uid); draw(); } }),
            h('div', { class: 'li-badge' + (st2.side !== me ? ' theirs' : '') }, avatar(u.data.name, photoOf(membersOf(u)[0]))), h('div', { class: 'li-main' }, h('b', {}, u.name)))))),
        h('div', { class: 'field' }, h('label', {}, 'When these units are attacked'), h('div', { class: 'chips' }, QUICK.attacked.map(q => chip('attacked', q)))),
        h('div', { class: 'field' }, h('label', {}, 'When these units attack'), h('div', { class: 'chips' }, QUICK.attacking.map(q => chip('attacking', q)))),
        h('div', { class: 'field' }, h('label', {}, 'Lasts'), h('div', { class: 'seg wrap' }, [['phase', 'Phase'], ['turn', 'Turn'], ['nextCommand', 'My next turn'], ['removed', 'Until removed']].map(([v, l]) =>
          h('button', { class: st2.until === v ? 'on' : '', onclick: () => { st2.until = v; draw(); } }, l)))),
        h('button', {
          class: 'btn big', disabled: st2.units.size ? null : true, onclick: async () => {
            const items = [];
            for (const uid of st2.units) {
              if (Object.keys(st2.attacked).length) items.push({ role: st2.side, uid, when: 'attacked', filter: null, mods: { ...st2.attacked } });
              if (Object.keys(st2.attacking).length) items.push({ role: st2.side, uid, when: 'attacking', filter: null, mods: { ...st2.attacking } });
              if (!Object.keys(st2.attacked).length && !Object.keys(st2.attacking).length) items.push({ role: st2.side, uid, when: 'status', filter: null, mods: {} });
            }
            const name = st2.tag.trim() || src.name;
            const id = 'e' + Date.now() + Math.floor(Math.random() * 1000);
            const names = [...st2.units].map(uid => unitList(st2.side).find(u => u.uid === uid)?.name).filter(Boolean);
            await room.update({ [`effects/${id}`]: { name, tag: st2.tag.trim() || null, by: me, until: st2.until, set: stamp(), items, text: text || name },
              ...log(`${st.players[me].name}: ${name} on ${names.join(', ')}.`) });
            s.close(); toast(`${name} → ${names.length} unit(s)`); onDone && onDone();
          },
        }, 'Apply')));
    };
    draw();
  }

  // ---- stratagems ----
  const ONCE_BATTLE = /cannot use this stratagem more than once per battle|can only use this stratagem once\b(?! per)|once per battle\b(?! round)/i;
  function stratEligible(s) {
    const turnOk = /either/i.test(s.turn) || (/your turn/i.test(s.turn) && myTurn()) || (/opponent/i.test(s.turn) && !myTurn()) || !s.turn;
    const ph = phase();
    const phOk = !s.phase || /any phase/i.test(s.phase) || s.phase.toLowerCase().includes(ph === 'movement' ? 'movement' : ph);
    return turnOk && phOk;
  }
  /** Why a stratagem can't be used right now (no eligible units, CP, used this phase), or '' if it can. */
  function stratBlocked(s, forUnit = null) {
    if (cp(me) < (forUnit ? stratCost(s, forUnit) : cheapest(s, me))) return 'Not enough CP';
    if (samePhase(st.used?.[me]?.[s.name])) return 'Used this phase';
    if (st.turn.round === 1 && /cannot use this stratagem (during|in) the first battle round/i.test(plainT(s.desc))) return 'Not in the first battle round';
    const fromRes = inReserveText(stratParts(s.desc).target);
    if (fromRes) return (forUnit ? [forUnit] : unitList(me)).some(u => canComeBy(s, me, u)) ? '' : 'No eligible unit in reserves';
    if (st.used?.[me]?.[s.name] && ONCE_BATTLE.test(plainT(s.desc))) return 'Used this battle';
    if (/^insane bravery$/i.test(s.name)) return 'Offered when you take a Battle-shock test';
    if (forUnit && isShocked(me, forUnit.uid)) return 'This unit is Battle-shocked';
    const tg = stratTargets(stratParts(s.desc).target);
    if (tg.friendly && tg.friendly.length) {
      const units = forUnit ? [forUnit] : unitList(me);
      const ok = units.some(u => aliveIn(me, u.uid) && !isShocked(me, u.uid) && membersOf(u).some(m => matchesKeywords(m.data, tg.friendly)));
      if (!ok) return `No eligible unit (${tg.friendly.join(' / ')})`;
    }
    return '';
  }
  async function useStrat(s, preset, ctx = {}) {
    let cost = +s.cp || 0;
    if (cp(me) < cheapest(s, me)) return toast('Not enough CP');
    const key = s.name;
    // core rules: the same stratagem only once per phase; a unit only targeted by one stratagem per phase
    if (samePhase(st.used?.[me]?.[key])) return toast(`${s.name} was already used this phase`);
    if (st.used?.[me]?.[key] && ONCE_BATTLE.test(plainT(s.desc))) return toast(`${s.name} can only be used once per battle`);
    if (/^insane bravery$/i.test(s.name)) return toast('Insane Bravery is offered when you take a Battle-shock test in your Command phase', 3500);
    if (/^COMMAND RE-?ROLL$/i.test(s.name)) return toast('Use ↻ Command Re-roll on the dice screen when you roll');
    const p = stratParts(s.desc);
    if (revivesModel(p.effect)) return reviveModel(s, cost, ctx.ev);
    const tg = stratTargets(p.target), fromRes = inReserveText(p.target);
    if (fromRes && !tg.friendly) tg.friendly = [];
    let friendly = null, enemy = null;
    if (tg.friendly) { friendly = preset || await pickUnit(me, tg.friendly, `${s.name}: choose your unit`, fromRes ? { reserves: true, only: u => canComeBy(s, me, u) } : {}); if (!friendly) return;
      if (isShocked(me, friendly.uid) && !await confirmBox(`${friendly.name} is Battle-shocked, so you can't use stratagems on it. Use it anyway (only if a rule allows it)?`, 'Use anyway')) return; }
    if (tg.enemy) { enemy = ctx.enemy || await pickUnit(opps(), tg.enemy, `${s.name}: choose the enemy unit`); if (!enemy) return; }
    else if (ctx.enemy) enemy = ctx.enemy;
    cost = stratCost(s, friendly);
    if (cp(me) < cost) return toast('Not enough CP');
    if (friendly && samePhase(st.targeted?.[me]?.[friendly.uid]) && !await confirmBox(`${friendly.name} was already targeted by one of your stratagems this phase. Use it anyway (only if a rule allows it)?`, 'Use anyway')) return;
    const upd = {
      [`players/${me}/cp`]: cp(me) - cost, [`used/${me}/${key}`]: stamp(), ...discountUsed(s, friendly),
      ...log(`${st.players[me].name} used ${s.name} (${cost}CP)${friendly ? ' on ' + friendly.name : ''}${enemy ? (friendly ? ' and ' : ' on ') + enemy.name : ''}.`),
      ...effectUpdate(s.name, p.effect, friendly, enemy, effectDuration(p.effect)),
    };
    if (friendly) upd[`targeted/${me}/${friendly.uid}`] = stamp();
    await room.update(upd);
    toast(`${s.name}: −${cost}CP`);
    if (fromRes && friendly) return arriveSheet(friendly, { by: s.name, text: plainT(p.effect) });
    if (friendly && putsInReserve(p.effect)) return offerReserve(friendly, s.name, p.effect);
    if (friendly && isRP(p.effect) && !/for each of your/i.test(plainT(p.effect))) {
      const t = plainT(p.effect), led = membersOf(friendly).some((m, i) => m.role !== 'bodyguard' && matchesKeywords(m.data, ['CHARACTER']) && unitState(me, friendly.uid).models.some(x => (x.m ?? 0) === i && x.w > 0));
      const plus = (/D3\+1 wounds if/i.test(t) && led) || (/cryptek unit, it reanimates an additional 1/i.test(t) && membersOf(friendly).some(m => matchesKeywords(m.data, ['CRYPTEK']))) ? 1 : 0;
      return reanimateSheet(friendly, 'D3', s.name, { rp: true, plus });
    }
    const action = stratAction(p.effect);
    if (action && friendly && (action.type === 'shoot' || action.type === 'fight')) return actionAttack(friendly, action, s.name, /only that enemy unit|target only that/i.test(p.effect) ? enemy : null);
    if (action && action.type === 'mortal' && friendly) return mortalRoll(friendly, action, s.name, enemy);
    const se = shockEffect(p.effect);
    if (se) await doShock(se, s.name, friendly, enemy);
    else effectSummary(s.name, p.effect, friendly, enemy);
  }

  /** After an effect stratagem: show which units it affects and what changes. */
  function effectSummary(name, effectText, friendly, enemy) {
    const fx = parseEffects(effectText);
    const dur = { phase: 'until the end of this phase', turn: 'until the end of the turn', nextCommand: 'until your next turn', battle: 'until the end of the battle' }[effectDuration(effectText)];
    const s2 = sheet(name);
    const unitFor = e => (e.side === 'enemy' ? enemy : friendly);
    s2.body.append(h('div', { class: 'pad' },
      fx.length ? h('div', { class: 'aboxes' }, fx.filter(e => unitFor(e)).map(e => h('div', { class: 'abox' + (e.side === 'enemy' ? ' theirs-box' : '') },
        h('div', { class: 'abox-top' }, h('b', {}, unitFor(e).name), h('span', { class: 'cnt' }, e.side === 'enemy' ? 'ENEMY' : 'YOURS')),
        h('div', { class: 'abox-prof' }, `${e.when === 'attacked' ? 'When attacked: ' : e.when === 'attacking' ? 'When attacking: ' : ''}${e.filter ? `(${e.filter}) ` : ''}${modsText(e.mods)}`)))) : null,
      fx.length ? h('p', { class: 'muted' }, `Applied automatically to attacks ${dur}.`) : h('p', { class: 'muted' }, `${friendly ? friendly.name + ': ' : ''}this effect isn't something the app applies to dice — follow it on the table:`),
      h('div', { class: 'ab' }, effectText),
      h('button', { class: 'btn big', onclick: () => s2.close() }, 'OK')));
  }

  /**
   * Stratagems and rules that let a unit shoot or fight (e.g. Fire Overwatch). The unit uses ALL its weapons:
   * the list stays open, ticks off each weapon once it has been resolved, and closes with "Finish".
   */
  function actionAttack(unit, action, name, onlyTarget = null) {
    const mem = membersOf(unit);
    const isMV = mem.some(x => defence(x.data).isMV);
    const melee = action.type === 'fight', done = new Set();   // weapons used in THIS action (not the turn's normal shooting)
    const deck = melee ? 0 : firingDeck(unit.data);
    let deckUsed = 0;
    const leftOf = (u, s) => membersOf(u).map((x, mi) => wargearLeft(x.data, x.size, x.wargear, s.models.filter(m => (m.m ?? 0) === mi && m.w > 0), s.lost?.[mi] || {}));
    const oneShot = w => w.profiles.every(p => /one shot/i.test(p.kw || ''));
    const weapons = () => {
      const s = unitState(me, unit.uid), left = leftOf(unit, s);
      const own = mem.flatMap((x, mi) => x.data.weapons.filter(w => melee === (w.type === 'Melee') && (left[mi][w.name] ?? 0) > 0)
        .map(w => ({ id: `${mi}:${w.name}`, key: `${mi}:${w.name}`, x, w, count: left[mi][w.name], by: mem.length > 1 ? x.name : '' })))
        .filter(o => done.has(o.id) || !(oneShot(o.w) && (s.oneShot || []).includes(o.key)));
      // Firing Deck X (24.14): a transport also shoots with up to X weapons of the models inside
      const carried = !deck ? [] : cargoOf(me, unit.uid).flatMap(pu => { const lf = leftOf(pu, unitState(me, pu.uid)); return membersOf(pu).flatMap((x, mi) =>
        x.data.weapons.filter(w => w.type !== 'Melee' && (lf[mi][w.name] ?? 0) > 0 && !oneShot(w)).map(w => {
          const id = `fd:${pu.uid}:${mi}:${w.name}`, count = Math.min(Math.max(0, deck - deckUsed), lf[mi][w.name]);
          return { id, key: `fd${count}:${pu.uid}:${mi}:${w.name}`, x, w, count, by: x.name + ' (Firing Deck)', fd: true };
        })); });
      return [...own, ...carried.filter(o => o.count > 0 || done.has(o.id))];
    };
    const sh = sheet(`${name}: ${melee ? 'fight' : 'shoot'}`, { full: true });
    const use = o => {
      const extra = { key: o.key, count: o.count, isMV, by: o.by, snap: !!action.snap, forced: true, onlyTarget,
        onApplied: () => { done.add(o.id); if (o.fd) deckUsed += o.count; draw(); } };
      if (o.w.profiles.length === 1) return targetPicker(unit, o.w, o.w.profiles[0], extra);
      const s2 = sheet('Choose profile: ' + o.w.name);
      s2.body.append(h('div', { class: 'aboxes pad' }, o.w.profiles.map(p => h('button', { class: 'abox', onclick: () => { s2.close(); targetPicker(unit, o.w, p, extra); } },
        h('b', {}, p.name), h('div', { class: 'abox-prof' }, `${p.range}${p.range === 'Melee' ? '' : '"'} · A${p.A} · S${p.S} · AP${p.AP} · D${p.D}`)))));
    };
    const draw = () => {
      const list = weapons(), rest = list.filter(o => !done.has(o.id)).length;
      clear(sh.body).append(h('div', { class: 'pad' },
        action.snap ? h('p', { class: 'banner' }, 'Snap shooting: each attack only hits on an unmodified 6 (not a critical hit), no hit re-rolls, and the target must be visible and within 24".') : null,
        list.length ? h('p', { class: 'muted' }, melee ? 'Each model fights with one melee weapon (plus any [EXTRA ATTACKS] weapons). Tap each weapon you use.' : `${unit.name} can shoot with all its ranged weapons, once each. Tap them one by one.`) : null,
        list.length ? h('div', { class: 'aboxes' }, list.map(o => { const used = done.has(o.id); return h('button', { class: 'abox' + (used ? ' off' : ''), disabled: used ? true : null, onclick: () => use(o) },
          h('div', { class: 'abox-top' }, h('b', {}, o.w.name, o.by ? h('small', { class: 'by' }, ' · ' + o.by) : null), h('span', { class: 'cnt' }, used ? '✓' : '×' + o.count)),
          o.w.profiles.map(p => h('div', { class: 'abox-prof' }, `${o.w.profiles.length > 1 ? p.name + ': ' : ''}${p.range === 'Melee' ? 'Melee' : p.range + '"'} · A${p.A} · S${p.S} · AP${p.AP} · D${p.D}`)),
          used ? h('div', { class: 'why' }, melee ? 'Already fought' : 'Already fired') : null); })) : h('p', { class: 'muted' }, `${unit.name} has no ${melee ? 'melee' : 'ranged'} weapons left.`),
        h('button', { class: 'btn big' + (rest ? ' ghost' : ''), onclick: () => sh.close() }, !done.size ? 'Close' : rest ? `Finish (${rest} weapon${rest > 1 ? 's' : ''} not used)` : 'Finish')));
    };
    draw();
  }

  /** Stratagems that roll dice for mortal wounds (Explosives, Crushing Impact…). */
  async function mortalRoll(unit, action, name, enemy) {
    enemy = enemy || await pickUnit(opps(), [], `${name}: choose the enemy unit`);
    if (!enemy) return;
    const T = Math.max(...membersOf(unit).map(m => parseInt(m.data.models[0]?.T) || 0));
    let dice = action.dice === 'T' ? T : typeof action.dice === 'number' ? action.dice : 6;
    const sh = sheet(name, { full: true });
    const host = h('div');
    const draw = () => {
      clear(sh.body).append(h('div', { class: 'pad' },
        h('div', { class: 'atk-line' }, h('span', { class: 'atk-k' }, 'YOU'), unit.name, h('span', { class: 'atk-k theirs', style: { marginLeft: '8px' } }, 'TARGET'), enemy.name),
        action.dice === 'T' || action.dice === 'ask' ? h('div', { class: 'field' }, h('label', {}, action.dice === 'T' ? "Dice to roll (the model's Toughness)" : 'Dice to roll'), stepper(dice, { min: 1, max: 20, onChange: v => { dice = v; draw(); } })) : null,
        h('div', { class: 'roll-call' }, h('span', {}, 'Roll '), h('span', { class: 'big-n' }, dice), h('span', {}, ' D6 · mortal wound on '), h('span', { class: 'big-n' }, action.need + '+')),
        action.selfOn1 ? h('p', { class: 'banner' }, `Each 1 inflicts 1 mortal wound on ${unit.name}.`) : null,
        action.cap ? h('p', { class: 'muted' }, `Maximum ${action.cap} mortal wounds.`) : null,
        host));
      rollEntry(host, { n: dice, all: true, success: f => f >= action.need, label: f => (f >= action.need ? 'wound' : f === 1 && action.selfOn1 ? 'ouch' : ''), command: commandFor(me),
        tally: c => `Successes: ${c.reduce((t, k, f) => t + (f >= action.need ? k : 0), 0)}${action.selfOn1 ? ` · 1s: ${c[1]}` : ''}`, confirm: () => 'Apply' })
        .then(async c => {
          const hits = c.reduce((t, k, f) => t + (f >= action.need ? k : 0), 0);
          let mw = action.per === '1' ? hits : hits * (action.per === 'D3' ? 2 : 3.5);
          if (action.per !== '1' && hits) {
            const tot = await new Promise(res => { let v = Math.round(mw); const s3 = sheet('Mortal wounds rolled', { onClose: () => res(v) });
              s3.body.append(h('div', { class: 'pad' }, h('p', {}, `Roll ${hits} × ${action.per} and enter the total.`), stepper(v, { min: 0, max: 99, onChange: x => { v = x; } }), h('button', { class: 'btn big', onclick: () => s3.close() }, 'Apply'))); });
            mw = tot;
          }
          if (action.cap) mw = Math.min(mw, action.cap);
          const self = action.selfOn1 ? c[1] : 0;
          const eRole = enemy._role || opp;
          const ts = unitState(eRole, enemy.uid), us = unitState(me, unit.uid);
          const resE = applyMortals(ts.models, mw), resS = applyMortals(us.models, self);
          await room.update({ ...stateUpdates(eRole, unitList(eRole).find(x => x.uid === enemy.uid) || enemy, { ...ts, models: resE.models }), ...(self ? stateUpdates(me, unit, { ...us, models: resS.models }) : {}),
            ...attackEvents(eRole, enemy, ts.models, resE.models, unit, { type: 'Mortal' }),
            ...log(`${name}: ${enemy.name} suffers ${mw} mortal wound(s)${self ? `, ${unit.name} suffers ${self}` : ''}.`) });
          clear(sh.body).append(h('div', { class: 'pad' }, h('div', { class: 'res-big' },
            h('div', {}, h('b', {}, String(mw)), h('small', {}, 'mortal wounds')), h('div', {}, h('b', {}, String(resE.killed)), h('small', {}, 'models slain')),
            h('div', {}, h('b', {}, `${resE.models.filter(m => m.w > 0).length}/${resE.models.length}`), h('small', {}, 'left'))),
            self ? h('p', { class: 'banner' }, `${unit.name} suffered ${self} mortal wound(s).`) : null,
            h('p', { class: 'muted' }, 'Mortal wounds ignore saves; if the target has Feel No Pain, the defender can restore wounds on their unit.'),
            h('button', { class: 'btn big', onclick: () => sh.close() }, 'Done')));
        });
    };
    draw();
  }
  function stratSheet() {
    const s = sheet(`Stratagems · ${cp(me)} CP`, { full: true });
    let showAll = false;
    const out = h('div', { class: 'pad' });
    const draw = () => {
      clear(out);
      const list = (armies[me]?.strats || []);
      const ok = list.filter(stratEligible), rest = list.filter(x => !stratEligible(x));
      const trig = armyPrompts();
      out.append(h('div', {}, h('p', { class: 'muted' }, `${myTurn() ? 'Your' : 'Opponent\'s'} turn · ${PHASES.find(p => p[0] === phase())?.[1]} phase`),
        trig.length ? [h('div', { class: 'ds-sec alert-sec' }, `COULD TRIGGER NOW (${trig.length})`), h('div', { class: 'aboxes' }, trig.map(([id, p]) => h('button', { class: 'abox use-box alert-box', onclick: () => { s.close(); openPrompt(id, p); } },
          h('div', { class: 'abox-top' }, h('b', {}, cleanName(p.name)), h('span', { class: 'cnt' }, p.kind === 'strat' ? p.cp + 'CP' : '!')), h('div', { class: 'abox-prof' }, p.evText))))] : null,
        h('div', { class: 'ds-sec' }, `AVAILABLE NOW (${ok.length})`),
        ok.map(x => stratCard(x, { onUse: x2 => { s.close(); useStrat(x2); }, disabled: stratBlocked(x) || null })),
        h('button', { class: 'btn ghost', onclick: () => { showAll = !showAll; draw(); } }, showAll ? 'Hide other stratagems' : `Show other stratagems (${rest.length})`),
        showAll ? rest.map(x => stratCard(x, { onUse: x2 => { s.close(); useStrat(x2); } })) : null));
    };
    draw();
    s.body.append(out);
  }

  // ---- unit sheets ----
  function modelTracker(r, u, editable) {
    const s = unitState(r, u.uid);
    const mem = membersOf(u);
    const card = (m, i) => h('div', { class: 'model' + (m.w <= 0 ? ' dead' : '') + (m.char ? ' char' : '') },
      h('div', { class: 'm-name' }, m.name), h('div', { class: 'm-w' }, `${Math.max(0, m.w)}/${m.W}W`),
      editable ? h('div', { class: 'm-btns' },
        h('button', { class: 'step-btn', onclick: () => { const ns = structuredClone(s); ns.models[i].w = Math.max(0, ns.models[i].w - 1); room.update(stateUpdates(r, u, ns)); } }, '−'),
        h('button', { class: 'step-btn', onclick: () => { const ns = structuredClone(s); ns.models[i].w = Math.min(ns.models[i].W, ns.models[i].w + 1); room.update(putUnit(r, u.uid, ns)); } }, '+')) : null);
    if (mem.length === 1) return h('div', { class: 'models' }, s.models.map(card));
    return h('div', {}, mem.map((x, mi) => [
      h('div', { class: 'member-title' }, `${x.name}${x.role !== 'bodyguard' ? ' · ' + x.role : ''}`),
      h('div', { class: 'models' }, s.models.map((m, i) => ((m.m ?? 0) === mi ? card(m, i) : null)).filter(Boolean))]));
  }

  const ringPart = (r, u) => { const x = unitRings(r, u); return x.length ? [h('div', { class: 'ds-sec' }, 'RANGES'), ringGraphic(x, { factionId: armies[r].factionId })] : null; };
  function enemyUnitSheet(u, owner = opp) {
    const s = sheet(u.name, { full: true, onClose: () => { openSheetRefresh = null; } });
    const draw = () => {
      clear(s.body).append(
        h('div', { class: 'pad' }, h('div', { class: 'tip' }, h('b', {}, 'TACTICS '), unitTips(u.data)), h('div', { class: 'ds-sec' }, 'MODELS'), modelTracker(owner, u, true),
          unitState(owner, u.uid)?.shock ? h('div', { class: 'banner shock' }, h('b', {}, 'BATTLE-SHOCKED')) : null,
          aliveIn(owner, u.uid) ? h('div', { class: 'chips' }, h('button', { class: 'chip', onclick: () => { s.close(); forceShock(owner, u, 0, 'Your opponent’s rule'); } }, '☠ Make it take a Battle-shock test')) : null,
          insidePart(owner, u), ringPart(owner, u), enhancements(u)),
        ...membersOf(u).map(x => datasheet(x.data, { counts: x.wargear })));
    };
    openSheetRefresh = draw;
    draw();
  }

  function myUnitSheet(u) {
    const sh = sheet(u.name, { full: true, onClose: () => { openSheetRefresh = null; } });
    const draw = () => {
      const s = unitState(me, u.uid);
      if (!s) return;
      const mem = membersOf(u);
      const isMV = mem.some(x => defence(x.data).isMV);
      const set = patch => room.update(putUnit(me, u.uid, { ...s, ...patch }));
      const ctxBase = { myTurn: myTurn(), phase: phase(), engaged: s.engaged, distance: s.engaged ? 1 : view.dist, move: s.move, unitIsMV: isMV, oneShotUsed: new Set(s.oneShot || []) };
      const distOut = h('b', {}, view.dist + '"');
      const dist = h('div', { class: 'dist' + (s.engaged ? ' off' : '') },
        h('div', { class: 'dist-top' }, h('span', {}, 'Distance to target'), distOut),
        h('input', { type: 'range', min: 1, max: 72, value: view.dist, disabled: s.engaged ? true : null, oninput: e => { view.dist = +e.target.value; distOut.textContent = view.dist + '"'; }, onchange: () => draw() }),
        h('div', { class: 'chips tight' }, [3, 6, 9, 12, 18, 24, 36, 48].map(d => h('button', { class: 'chip' + (view.dist === d ? ' on' : ''), disabled: s.engaged ? true : null, onclick: () => { view.dist = d; draw(); } }, d + '"'))));
      const alive = s.models.filter(m => m.w > 0).length;
      // weapons left depend on the models still alive in each part of the unit
      const left = mem.map((x, mi) => wargearLeft(x.data, x.size, x.wargear, s.models.filter(m => (m.m ?? 0) === mi && m.w > 0), s.lost?.[mi] || {}));
      const weaponBoxes = (type) => mem.flatMap((x, mi) => x.data.weapons.filter(w => (type === 'Melee') === (w.type === 'Melee'))
        .filter(w => (x.wargear[w.name] ?? 0) > 0)
        .map(w => {
          const full = x.wargear[w.name];
          const count = left[mi][w.name] ?? full;
          const key = `${mi}:${w.name}`;
          const used = (type === 'Melee' ? s.struck : s.fired)?.includes(key);
          const results = w.profiles.map(p => (count > 0 ? canUse(w, enhProfile(u, mi, w, p), { ...ctxBase, shot: used, fought: used, weaponKey: key }) : { ok: false, reason: 'No models left with this weapon' }));
          const ok = results.some(r => r.ok);
          const reason = used ? (type === 'Melee' ? 'Already fought with this weapon this turn' : 'Already fired this turn') : results.find(r => !r.ok)?.reason;
          const fightNow = type === 'Melee' && phase() === 'fight' && st.fight && !st.fight.over;
          return h('button', { class: 'abox' + (ok ? '' : ' off'), onclick: () => (fightNow ? (st.fight.picker === me && canFight(me, u, st.fight.done, st.fight.step) ? (sh.close(), fightPicker()) : toast(st.fight.done?.[me]?.[u.uid] ? 'This unit has already fought this phase' : engagedNow(me, u) ? 'It is not this unit’s turn to fight yet' : 'This unit is not engaged')) : pickProfile(u, w, results, ok ? null : reason, { key, count, isMV, by: mem.length > 1 ? x.name : '' })) },
            h('div', { class: 'abox-top' }, h('b', {}, w.name, mem.length > 1 ? h('small', { class: 'by' }, ' · ' + x.name) : null), h('span', { class: 'cnt' }, '×' + count, count < full ? h('small', { class: 'of' }, ` of ${full}`) : null)),
            w.profiles.map(p => h('div', { class: 'abox-prof' }, `${w.profiles.length > 1 ? p.name + ': ' : ''}${p.range === 'Melee' ? 'Melee' : p.range + '"'} · A${p.A} · ${p.BS ? p.BS + '+' : 'auto'} · S${p.S} · AP${p.AP} · D${p.D}`, p.kw ? h('div', { class: 'wkw' }, '[' + p.kw.toUpperCase() + ']') : null)),
            enhLine(u, mi, w),
            ok ? null : h('div', { class: 'why' }, reason));
        }));
      // Firing Deck X (24.14): the transport also shoots with up to X weapons of the models inside
      const deckPart = () => {
        const X = firingDeck(u.data), inside = cargoOf(me, u.uid);
        if (!X || !inside.length || !alive) return null;
        const free = X - (s.fired || []).reduce((t, k) => t + (+(/^fd(\d+):/.exec(k) || [])[1] || 0), 0);
        const boxes = inside.flatMap(pu => { const ps = unitState(me, pu.uid); return membersOf(pu).flatMap((x, mi) => {
          const lf = wargearLeft(x.data, x.size, x.wargear, ps.models.filter(m => (m.m ?? 0) === mi && m.w > 0), ps.lost?.[mi] || {});
          return x.data.weapons.filter(w => w.type !== 'Melee' && (lf[w.name] ?? 0) > 0 && !w.profiles.every(p => /one shot/i.test(p.kw || ''))).map(w => {
            const tail = `:${pu.uid}:${mi}:${w.name}`, used = (s.fired || []).some(k => k.endsWith(tail) && k.startsWith('fd')), count = Math.min(Math.max(free, 0), lf[w.name]);
            const results = w.profiles.map(p => (!count && !used ? { ok: false, reason: `All ${X} Firing Deck weapons used` } : canUse(w, p, { ...ctxBase, shot: used, weaponKey: 'fd' + tail })));
            const ok = results.some(r => r.ok), reason = used ? 'Already fired this turn' : results.find(r => !r.ok)?.reason;
            return h('button', { class: 'abox' + (ok ? '' : ' off'), onclick: () => (count ? pickProfile(u, w, results, ok ? null : reason, { key: `fd${count}${tail}`, count, isMV, by: x.name }) : toast(reason)) },
              h('div', { class: 'abox-top' }, h('b', {}, w.name, h('small', { class: 'by' }, ' · ' + x.name)), h('span', { class: 'cnt' }, '×' + (count || lf[w.name]))),
              w.profiles.map(p => h('div', { class: 'abox-prof' }, `${w.profiles.length > 1 ? p.name + ': ' : ''}${p.range}" · A${p.A} · ${p.BS ? p.BS + '+' : 'auto'} · S${p.S} · AP${p.AP} · D${p.D}`, p.kw ? h('div', { class: 'wkw' }, '[' + p.kw.toUpperCase() + ']') : null)),
              ok ? null : h('div', { class: 'why' }, reason));
          });
        }); });
        return boxes.length ? [h('div', { class: 'ds-sec' }, `FIRING DECK ${X} · ${Math.max(free, 0)} LEFT`), h('p', { class: 'muted' }, 'Weapons of the models inside, fired by this transport. One weapon per model.'), h('div', { class: 'aboxes' }, boxes)] : null;
      };
      const unitStrats = (armies[me].strats || []).filter(x => mem.some(m => (m.data.stratagems || []).includes(x.id)) || !x.detachmentId);
      const leaderAbilities = mem.slice(1).map(x => [x, x.data.abilities.filter(a => a.type !== 'Core' && a.type !== 'Faction' && a.type !== 'Wargear')]);
      const nowStrats = unitStrats.filter(stratEligible);
      const usable = mem.flatMap(m => usableAbilities(enhUse(m), m.wargear).map(a => ({ m, a })));
      clear(sh.body).append(h('div', { class: 'pad' },
        h('div', { class: 'tip' }, h('b', {}, 'TACTICS '), unitTips(u.data, (u.data.leads || []).map(id => (armies[me].units.find(z => z.data.id === id) || {}).name).filter(Boolean))),
        mem.length > 1 ? mem.map(x => [h('div', { class: 'member-title' }, x.name + (x.role !== 'bodyguard' ? ' · ' + x.role : '')), statBoxes(x.data.models[0] || {})]) : statBoxes(u.data.models[0] || {}),
        insidePart(me, u, () => sh.close()),
        h('div', { class: 'ds-sec' }, 'THIS TURN'),
        h('div', { class: 'chips' }, MOVES.map(([k, l]) => h('button', { class: 'chip' + (s.move === k ? ' on' : ''), onclick: () => setMove(u, k) }, l))),
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: s.engaged, onchange: e => set({ engaged: e.target.checked }) }), h('span', {}, 'Engaged (within engagement range of an enemy)')),
        s.shock ? h('div', { class: 'banner shock' }, h('b', {}, 'BATTLE-SHOCKED'), ' · its Objective Control counts as nothing, you can’t use stratagems on it, it can’t start actions and it can only fall back with a Desperate Escape.') : null,
        alive ? h('div', { class: 'chips' }, h('button', { class: 'chip', onclick: () => shockSheet(u) }, '☠ Battle-shock test'),
          h('button', { class: 'chip' + (s.shock ? ' on' : ''), onclick: () => set({ shock: !s.shock }) }, s.shock ? 'Battle-shocked ✓' : 'Mark Battle-shocked'),
          canEmbark(u) ? h('button', { class: 'chip', onclick: () => embarkSheet(u, () => sh.close()) }, '▣ Embark') : null,
          isFortification(u) ? null : h('button', { class: 'chip', onclick: async () => { if (await confirmBox(`Put ${u.name} in strategic reserves? During the battle this needs a rule that says so.`, 'Put in reserves')) { sh.close(); await toReserve(u); } } }, '▽ Into reserves')) : null,
        s.arrived ? h('p', { class: 'banner' }, `Arrived from reserves this turn: no other move until the Charge phase. It can shoot${isAircraft(u) ? '' : ' and charge'}.`) : null,
        dist,
        alive ? null : h('div', { class: 'banner' }, 'This unit is destroyed.'),
        h('div', { class: 'ds-sec' }, 'RANGED WEAPONS'), h('div', { class: 'aboxes' }, weaponBoxes('Ranged')),
        deckPart(),
        h('div', { class: 'ds-sec' }, 'MELEE WEAPONS'), h('div', { class: 'aboxes' }, weaponBoxes('Melee')),
        h('div', { class: 'ds-sec' }, `STRATAGEMS NOW (${nowStrats.length}) · ${cp(me)}CP`),
        h('div', { class: 'aboxes' }, nowStrats.map(x => h('button', { class: 'abox strat-box' + (stratBlocked(x, u) ? ' off' : ''), onclick: () => stratDetail(x, u) },
          h('div', { class: 'abox-top' }, h('b', {}, x.name), h('span', { class: 'cnt' }, x.cp + 'CP')), h('div', { class: 'abox-prof' }, x.phase)))),
        usable.length ? [h('div', { class: 'ds-sec' }, 'ABILITIES & WARGEAR TO USE'), h('div', { class: 'aboxes' }, usable.map(({ m, a }) => {
          const used = usedNow(s, m, a);
          return h('button', { class: 'abox use-box' + (used ? ' off' : ''), onclick: () => useAbility(u, m, a) },
            h('div', { class: 'abox-top' }, h('b', {}, (a.wargear ? '⚙ ' : '✦ ') + a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim()), h('span', { class: 'cnt' }, a.once ? 'once per ' + a.once : '')),
            mem.length > 1 ? h('div', { class: 'abox-prof' }, m.name) : null,
            a.effects.length ? h('div', { class: 'abox-prof' }, a.effects.map(e => modsText(e.mods)).join(' · ')) : null,
            used ? h('div', { class: 'why' }, `Already used${a.once === 'battle' ? ' this battle' : ''}`) : null);
        }))] : null,
        leaderAbilities.some(([, a]) => a.length) ? [h('div', { class: 'ds-sec' }, 'LEADER / SUPPORT ABILITIES'),
          leaderAbilities.map(([x, list]) => list.map(a => h('div', { class: 'ab' }, h('b', {}, `${a.name} (${x.name}): `), h('span', { html: a.desc }))))] : null,
        h('div', { class: 'ds-sec' }, 'MODELS'), modelTracker(me, u, true),
        ringPart(me, u),
        enhancements(u),
        mem.map(x => h('details', { class: 'det' }, h('summary', {}, h('b', {}, 'Datasheet: ' + x.name)), datasheet(x.data, { counts: x.wargear }))),
        h('button', { class: 'btn ghost', onclick: () => set({ fired: [], struck: [] }) }, 'Reset shot/fought for this unit')));
    };
    openSheetRefresh = draw;
    draw();

    function usedNow(s, m, a) {
      const k = m.uid + ':' + a.name, x = s.usedAb?.[k];
      if (!x || !a.once) return false;
      if (a.once === 'battle') return true;
      if (a.once === 'round') return x.round === st.turn.round;
      if (a.once === 'turn') return x.round === st.turn.round && x.active === st.turn.active;
      return samePhase(x);
    }
    async function useAbility(unit, m, a) {
      const s = unitState(me, unit.uid);
      if (usedNow(s, m, a) && !await confirmBox(`${a.name} has already been used. Use it again anyway?`, 'Use anyway')) return;
      const ok = await new Promise(res => {
        const s2 = sheet(a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim(), { onClose: () => res(false) });
        s2.body.append(h('div', { class: 'pad' }, h('div', { class: 'ab', html: a.desc }),
          a.effects.length ? h('p', { class: 'muted' }, 'Applied automatically: ' + a.effects.map(e => modsText(e.mods)).join(' · ')) : null,
          h('button', { class: 'btn big', onclick: () => { res(true); s2.el.remove(); } }, 'Use')));
      });
      if (!ok) return;
      let friendly = unit, enemy = null;
      if (a.targetFriendly) { friendly = await pickUnit(me, a.targetFriendly, `${a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim()}: choose a unit`); if (!friendly) return; }
      if (a.effects.some(e => e.side === 'enemy')) { enemy = await pickUnit(opps(), [], 'Choose the enemy unit'); if (!enemy) return; }
      const ns = { ...s, usedAb: { ...(s.usedAb || {}), [m.uid + ':' + a.name]: stamp() } };
      await room.update({ ...putUnit(me, unit.uid, ns), ...effectUpdate(a.name, a.desc.replace(/<[^>]*>/g, ' '), friendly, enemy, a.duration),
        ...log(`${unit.name} used ${a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim()}${friendly && friendly !== unit ? ' on ' + friendly.name : ''}.`) });
      toast(`${a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim()} used`);
      const se = shockEffect(a.desc);
      if (se) await doShock(se, a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim(), friendly, enemy);
      if (putsInReserve(a.desc) && friendly) await offerReserve(friendly, cleanName(a.name), a.desc);
      if (isRP(a.desc)) {
        const kw = !a.targetFriendly && healTarget(a.desc);
        const t = kw ? await pickUnit(me, kw, `${cleanName(a.name)}: which unit heals?`) : friendly;
        if (t) reanimateSheet(t, healDice(a.desc) || 'D3', a.name, { rp: true });
      } else if (a.heals) restoreModels(friendly, a);
    }
    function restoreModels(target, a) {
      const s3 = sheet('Restore models: ' + target.name, { onClose: () => { openSheetRefresh = prevRefresh; } });
      const prevRefresh = openSheetRefresh;
      const draw = () => { clear(s3.body).append(h('div', { class: 'pad' }, h('p', { class: 'banner' }, 'Roll what the ability says (e.g. D3 wounds) and add wounds / return destroyed models with +.'), modelTracker(me, target, true), h('button', { class: 'btn big', onclick: () => s3.close() }, 'Done'))); };
      openSheetRefresh = () => { prevRefresh && prevRefresh(); draw(); };
      draw();
    }
    function stratDetail(x, unit) {
      const s2 = sheet(x.name);
      s2.body.append(h('div', { class: 'pad' }, stratCard(x, { onUse: y => { s2.close(); useStrat(y, unit); }, disabled: stratBlocked(x, unit) || null })));
    }

    function pickProfile(unit, w, results, reason, extra) {
      const go = p => targetPicker(unit, w, p, extra);
      const choose = async () => {
        if (w.profiles.length === 1) return go(w.profiles[0]);
        const s2 = sheet('Choose profile: ' + w.name);
        s2.body.append(h('div', { class: 'aboxes pad' }, w.profiles.map((p, i) => h('button', { class: 'abox' + (results[i].ok ? '' : ' off'), onclick: () => { s2.close(); go(p); } },
          h('b', {}, p.name), h('div', { class: 'abox-prof' }, `${p.range}" · A${p.A} · S${p.S} · AP${p.AP} · D${p.D}`), p.kw ? h('div', { class: 'wkw' }, '[' + p.kw.toUpperCase() + ']') : null))));
      };
      if (reason) confirmBox(`Not eligible: ${reason}. Use it anyway (e.g. a stratagem or ability allows it)?`, 'Use anyway').then(ok => ok && choose());
      else choose();
    }
  }

  /** What the app does with an enhancement, in one or two lines. */
  function enhNotes(e) {
    const txt = b => [b.when === 'attacked' ? 'when attacked' : b.when === 'attacking' ? 'when attacking' : '', modsText(b.mods), ...(b.abilities || []), ...(b.kws || [])].filter(Boolean).join(' ');
    const list = bonusesOf(e), auto = list.filter(b => !b.cond), ask = list.filter(b => b.cond);
    return [auto.length ? h('div', { class: 'enh' }, '✓ Counted automatically: ' + auto.map(txt).join(' · ')) : null,
      ask.length ? h('div', { class: 'enh' }, '? Switch it on in the attack when it applies: ' + ask.map(txt).join(' · ')) : null];
  }
  function enhancements(u) {
    const mem = membersOf(u);
    return [
      ...mem.filter(x => x.enhancement).map(x => h('div', { class: 'ab' }, h('b', {}, `★ ${x.enhancement.name} (${x.name}): `), h('span', { html: x.enhancement.desc }),
        ...enhNotes(x.enhancement))),
      // equipped non-weapon wargear (resurrection orb, icons…) with its rules
      ...mem.flatMap(x => wargearItems(x.data).filter(i => (x.wargear?.[i.name] || 0) > 0)
        .map(i => h('div', { class: 'ab' }, h('b', {}, `⚙ ${i.full}${mem.length > 1 ? ' (' + x.name + ')' : ''}: `), h('span', { html: i.desc })))),
    ];
  }

  const passes = (filter, w) => !filter || (filter === 'melee') === (w.type === 'Melee');
  /** Enhancement bonuses that count for this attack; the ones with a condition start switched off. */
  /** Conditions the app can see for itself: true / false, or null = the player decides. */
  function condNow(cond, R, u) {
    const s = unitState(R, u.uid), t = cond || '';
    if (/\bor (?:if|while|you)\b/i.test(t)) return null;
    if (/\bif [^,]*made a charge move this turn/i.test(t)) return s.move === 'charged';
    if (/\bif [^,]*disembarked[^,]* this turn/i.test(t)) return !!(s.noCharge || s.setUp) && !s.arrived;
    if (/\bif [^,]*was set up on the battlefield this turn/i.test(t)) return !!s.setUp;
    return null;
  }
  function enhEffects(unit, t, tRole, ts, w, key) {
    const mi = /^(\d+):/.exec(key || '')?.[1], out = [];   // which part of the unit is attacking ("fd…" = Firing Deck: nobody of this unit)
    for (const b of liveBonuses(membersOf(unit), unitState(me, unit.uid))) {
      if (b.when !== 'attacking' || !passes(b.filter, w) || mi == null || (b.scope === 'model' && b.mi !== +mi)) continue;
      const now = b.cond ? condNow(b.cond, me, unit) : null;
      if (now === false) continue;
      out.push({ id: 'ea' + out.length, side: 'attacker', source: '★ ' + b.name, mods: b.mods, cond: now ? null : b.cond });
    }
    const alive = i => ts.models.some(m => (m.m ?? 0) === i && m.w > 0), mem = membersOf(t);
    for (const b of liveBonuses(mem, ts)) {
      if (b.when !== 'attacked' || !passes(b.filter, w)) continue;
      const alone = mem.every((x, i) => i === b.mi || !alive(i));
      out.push({ id: 'et' + out.length, side: 'target', source: '★ ' + b.name, mods: b.mods, cond: b.cond || (b.scope === 'model' && !alone ? `only for attacks that go into ${b.bearer}` : null) });
    }
    return out;
  }
  /** The weapon profile with the keywords enhancements always give it ([ASSAULT] decides who may shoot). */
  function enhProfile(u, mi, w, p) {
    const kw = liveBonuses(membersOf(u), unitState(me, u.uid)).filter(b => b.when === 'attacking' && !b.cond && b.mods.kw && passes(b.filter, w) && (b.scope === 'unit' || b.mi === mi)).flatMap(b => b.mods.kw);
    return kw.length ? { ...p, kw: [p.kw, ...kw].filter(Boolean).join(', ') } : p;
  }
  const enhLine = (u, mi, w) => {
    const l = liveBonuses(membersOf(u), unitState(me, u.uid)).filter(b => b.when === 'attacking' && !b.cond && passes(b.filter, w) && (b.scope === 'unit' || b.mi === mi));
    return l.length ? h('div', { class: 'abox-prof enh' }, l.map(b => `★ ${b.name}: ${modsText(b.mods)}`).join(' · ')) : null;
  };
  /** The enhancement as something to activate ("Once per battle, the bearer can use…"), or null. */
  const enhUse = m => {
    const use = m.enhancement && activatedText(m.enhancement);
    return use && !/that use is|for 0 ?CP|increase the CP cost/i.test(use) ? { ...m.data, abilities: [...m.data.abilities, { name: m.enhancement.name, desc: m.enhancement.desc, use, type: 'Enhancement' }] } : m.data;
  };
  /** CP cost of a stratagem on this unit (some enhancements make it cheaper). */
  const discKey = e => 'disc ' + e.name.replace(/[.#$/[\]]/g, '');
  /** The enhancement in this unit that makes the stratagem cheaper now ("once per battle round" ones only once). */
  function discountOf(s, u, R) {
    let best = null;
    for (const m of u ? membersOf(u) : []) {
      const e = m.enhancement, off = e ? cpDiscount(e, s.name, +s.cp || 0) : 0;
      if (!off || (best && best.off >= off)) continue;
      const t = plainT(e.desc), was = st.used?.[R]?.[discKey(e)];
      if (was && (/once per battle(?! round)/i.test(t) || (/once per battle round/i.test(t) && was.round === st.turn.round) || (/once per (?:turn|phase)/i.test(t) && was.round === st.turn.round && was.active === st.turn.active))) continue;
      best = { off, e };
    }
    return best;
  }
  const stratCost = (s, u, R = me) => (+s.cp || 0) - (discountOf(s, u, R)?.off || 0);
  const discountUsed = (s, u, R = me) => { const d = discountOf(s, u, R); return d ? { [`used/${R}/${discKey(d.e)}`]: stamp() } : {}; };
  const cheapest = (s, R) => Math.min(+s.cp || 0, ...unitList(R).filter(u => hasModels(R, u.uid)).map(u => stratCost(s, u, R)));

  function targetPicker(unit, w, p, extra) {
    const s = sheet('Select target');
    // focused opponent first; in 3-player games the other opponent's units are listed too
    const owners = [opp, ...opps().filter(r => r !== opp)];
    const only = extra?.onlyTarget, foes = (extra?.foes || (w.type === 'Melee' ? unitState(me, unit.uid).engagedWith : null) || []).filter(f => aliveIn(f.role, f.uid));
    const melee = w.type === 'Melee';
    /** Why this enemy can't be chosen ('' = it can). Melee: only units engaged with the attacker. */
    const blocked = (t, r) => {
      if (only) return only.uid === t.uid ? '' : 'This rule only allows the other unit';
      if (!melee) return '';
      if (foes.length) return foes.some(f => f.role === r && f.uid === t.uid) ? '' : 'Not engaged with this unit';
      const anyEngaged = owners.some(o => unitList(o).some(x => aliveIn(o, x.uid) && unitState(o, x.uid).engaged));
      return !anyEngaged || unitState(r, t.uid).engaged ? '' : 'Not engaged';
    };
    const pick = async (t, tRole, ts) => {
      s.close();
      // the defender may react to being targeted (stratagems / abilities "just after an enemy unit has selected its targets")
      const rk = `${st.turn.round}|${st.turn.active}|${phase()}|${unit.uid}|${t.uid}`;
      if (!reacted.has(rk)) {
        reacted.add(rk);
        await reactWait(tRole, { kind: 'targeted', role: me, uid: unit.uid, name: unit.name, targetRole: tRole, targetUid: t.uid, targetName: t.name }, `${unit.name} targets ${t.name}`);
      }
      ts = unitState(tRole, t.uid) || ts;
      attackWizard({ unit, weapon: w, profile: p, target: t, targetState: ts, attackerState: unitState(me, unit.uid), dist: unitState(me, unit.uid).engaged ? 1 : view.dist, phase: phase(), apply: async args => { const res = await apply({ ...args, targetRole: tRole, forced: !!extra?.forced }); extra?.onApplied?.(); return res; }, ask: (k, pl) => ask(k, { ...pl, to: tRole }), opponentName: nameOf(tRole),
        effects: [...effectsOn(me, unit.uid, 'attacking', w.type).map(e => ({ ...e, side: 'attacker' })), ...effectsOn(tRole, t.uid, 'attacked', w.type).map(e => ({ ...e, side: 'target' })), ...enhEffects(unit, t, tRole, ts, w, extra?.key)],
        rerolls: membersOf(unit).flatMap(m => abilityRerolls(m.data)).filter(x => x.key !== 'rrSave' && (!x.filter || (x.filter === 'melee') === (w.type === 'Melee'))),
        command: extra?.snap ? null : commandFor(me, unit), snap: !!extra?.snap, targetTags: unitTags(tRole, t.uid),
        tagNotes: unitTags(tRole, t.uid).flatMap(tag => membersOf(unit).flatMap(m => m.data.abilities.filter(a => new RegExp('\\b' + tag + '\\b', 'i').test(a.desc.replace(/<[^>]*>/g, ' ')) && !new RegExp('\\bit is ' + tag + '\\b', 'i').test(a.desc.replace(/<[^>]*>/g, ' ')))
          .map(a => `Target is ${tag}: check ${a.name}${membersOf(unit).length > 1 ? ' (' + m.name + ')' : ''} — ${a.desc.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 140)}…`))),
        ...extra });
    };
    const row = (t, tRole) => {
      const ts = unitState(tRole, t.uid);
      const alive = ts.models.filter(m => m.w > 0).length;
      const d = unitDefence(t, ts);
      const ab = activeAbilities(p, d.kws);
      const hl = [];
      if (ab.anti && ab.anti < 7) hl.push('ANTI ' + ab.anti + '+');
      for (const k of ['lethal', 'sustained', 'dev']) if (ab[k]) hl.push(k === 'dev' ? 'DEV WOUNDS' : k.toUpperCase());
      const no = alive ? blocked(t, tRole) : 'Destroyed';
      return h('button', { class: 'list-item' + (alive ? (no ? ' out' : melee ? ' hot' : '') : ' dead'), disabled: no ? true : null, onclick: () => pick(t, tRole, ts) },
        h('div', { class: 'li-badge theirs' }, avatar(t.data.name, photoOf(membersOf(t)[0]))),
        h('div', { class: 'li-main' }, h('b', {}, mk(t), t.name), no && alive ? h('small', { class: 'why' }, no) : null, h('small', {}, `${alive}/${ts.models.filter(m => !m.gone).length} models · T${d.T} · Sv${d.Sv}+${d.inv ? ' · ' + d.inv + '++' : ''} · W${d.W}${d.fnp ? ' · FNP ' + d.fnp + '+' : ''}`),
          d.otherGroup ? h('small', { class: 'hl' }, `ATTACHED: ${d.otherGroup.name} Sv${d.otherGroup.Sv}+${d.otherGroup.inv ? ' ' + d.otherGroup.inv + '++' : ''} W${d.otherGroup.W}`) : null,
          hl.length ? h('div', { class: 'hl' }, hl.join(' · ')) : null));
    };
    const open = (t, r) => aliveIn(r, t.uid) && !blocked(t, r);
    s.body.append(h('div', { class: 'list' },
      only ? h('p', { class: 'muted pad' }, 'This rule only lets you target this unit.') : melee ? h('p', { class: 'muted pad' }, `Only units engaged with ${unit.name} can be attacked.`) : null,
      owners.flatMap(tRole => [owners.length > 1 ? h('div', { class: 'group-title' }, nameOf(tRole) + ' · ' + (armies[tRole]?.factionName || '')) : null,
        ...unitList(tRole).filter(t => unitState(tRole, t.uid) && !isOff(tRole, t.uid)).sort((a, b) => open(b, tRole) - open(a, tRole)).map(t => row(t, tRole))])));
  }

  async function apply({ unit, weapon, profile, target, newTargetModels, summary, oneShot, key, targetRole, forced }) {
    const tr = targetRole || opp;
    const a = unitState(me, unit.uid);
    const melee = weapon.type === 'Melee';
    const na = { ...a };
    key = key || '0:' + weapon.name;
    if (melee) na.struck = [...new Set([...(a.struck || []), key])];
    // shooting granted by a rule outside your Shooting phase never uses up the unit's normal shooting
    else if (!forced || (myTurn() && phase() === 'shooting')) na.fired = [...new Set([...(a.fired || []), key])];
    if (oneShot) na.oneShot = [...new Set([...(a.oneShot || []), key])];
    const ts = unitState(tr, target.uid);
    await room.update({
      ...putUnit(me, unit.uid, na),
      ...stateUpdates(tr, target, { ...ts, models: newTargetModels }),
      ...attackEvents(tr, target, ts.models, newTargetModels, unit, weapon),
      ...log(`${unit.name} → ${target.name} with ${weapon.name}${weapon.profiles.length > 1 ? ' (' + profile.name + ')' : ''}: ${summary}`),
    });
  }

  // ======== triggered rules: abilities, army rules and stratagems that could go off now =========
  // Each game event (phase start/end, a move, a charge, a unit targeted or destroyed, a fight…) is
  // checked against every player's rules. What could trigger becomes a prompt on its owner's phone:
  // one prompt pops up straight away; several mark their units with a glowing "!".
  const PNAME = { command: 'Command', movement: 'Movement', shooting: 'Shooting', charge: 'Charge', fight: 'Fight' };
  const cleanName = n => (n || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
  const plainT = t => (t || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
  const trigCache = new Map();
  const trigOf = (key, text) => { if (!trigCache.has(key)) trigCache.set(key, triggersOf(text)); return trigCache.get(key); };
  function stratTriggers(s) {
    const k = 's:' + (s.id || s.name);
    if (!trigCache.has(k)) {
      const p = stratParts(s.desc);
      let t = triggersOf(p.when);
      if (!t.some(x => x.kind !== 'phase') && /just destroyed/i.test(p.target)) t = [{ kind: 'destroyedOwn', who: 'own', phases: [], model: /\bmodel\b/i.test(p.target) }];
      trigCache.set(k, t);
    }
    return trigCache.get(k);
  }
  const whoseOk = (w, R, active) => w === 'any' || (w === 'own') === (active === R);
  const phasesOk = (phases, R, ev) => !phases.length || phases.some(p => (p.phase === (ev.phase || phase()) || p.phase === '*') && whoseOk(p.whose, R, ev.active || st.turn.active));
  /** Alive and on the table (units inside a transport are not on the battlefield). */
  const aliveIn = (R, uid) => (unitState(R, uid)?.models || []).some(m => m.w > 0) && !isOff(R, uid);
  const findUnit = (R, uid) => unitList(R).find(u => u.uid === uid);
  const isCharModel = (u, m) => (membersOf(u)[m.m ?? 0]?.data.keywords || []).some(k => /^character$/i.test(k));
  const ACTIVE_VERB = /\b(you can|can use|select (one|up to)|roll (one|a|\w+) D6|heals?|activates?|resurrect|gains? \d+ ?CP|must)\b/i;
  const PASSIVE = /each time (an?|this) [\w' -]*(model|unit)[\w' -]* makes an attack|each time an attack (is made|targets)/i;
  const onceOf = t => (/once per battle round/i.test(t) ? 'round' : /once per battle/i.test(t) ? 'battle' : /once per turn/i.test(t) ? 'turn' : /once per phase/i.test(t) ? 'phase' : null);
  function usedAlready(R, uid, key, once) {
    const x = unitState(R, uid)?.usedAb?.[key];
    if (!x || !once) return false;
    if (once === 'battle') return true;
    if (once === 'round') return x.round === st.turn.round;
    if (once === 'turn') return x.round === st.turn.round && x.active === st.turn.active;
    return samePhase(x);
  }
  const engagedNow = (R, u) => { const s = unitState(R, u.uid); return !!s?.engaged && (!(s.engagedWith || []).length || s.engagedWith.some(f => aliveIn(f.role, f.uid))); };

  /** Abilities a player's army has on the table: datasheet abilities, enhancements, army and detachment rules. */
  function abilitySources(R) {
    const out = [], armyWide = new Set(), perUnit = new Set();
    for (const u of unitList(R)) {
      const s = unitState(R, u.uid);
      if (!s || !s.models.some(m => m.w > 0)) continue;
      membersOf(u).forEach((m, mi) => {
        const mAlive = s.models.some(x => (x.m ?? 0) === mi && x.w > 0);
        const list = [...m.data.abilities, ...(m.enhancement ? [{ name: m.enhancement.name, desc: m.enhancement.desc, type: 'Enhancement' }] : [])];
        for (const a of list) {
          if ((s.in || s.res) && a.type !== 'Faction') continue;   // embarked: nothing to measure from
          if (a.type === 'Core' || !a.desc || /^one shot$/i.test(a.name)) continue;
          if (a.type === 'Wargear' && !((m.wargear || {})[cleanName(a.name)] > 0)) continue;
          const heal = healDice(a.desc);
          if (heal && (s.in || s.res)) continue;
          if (heal) { const k = u.uid + '|' + a.name; if (perUnit.has(k)) continue; perUnit.add(k); }
          else if (a.type === 'Faction') { if (armyWide.has(a.name)) continue; armyWide.add(a.name); }
          else if (!mAlive) continue;
          out.push({ u, m, a, heal, armyWide: a.type === 'Faction' && !heal });
        }
      });
    }
    for (const d of armies[R]?.detachments || []) for (const r of d.rules) out.push({ u: null, m: null, a: { name: r.name, desc: r.desc, type: 'Detachment' }, armyWide: true });
    return out;
  }
  function stratTurnOk(s, R, active, ph) {
    const tOk = !s.turn || /either/i.test(s.turn) || (/opponent/i.test(s.turn) ? active !== R : active === R);
    const pOk = !s.phase || /any phase/i.test(s.phase) || s.phase.toLowerCase().includes(ph);
    return tOk && pOk;
  }
  function roleStratBlocked(s, R, ev) {
    if (cp(R) < cheapest(s, R)) return 'Not enough CP';
    if (st.turn.round === 1 && /cannot use this stratagem (during|in) the first battle round/i.test(stratParts(s.desc).restrictions)) return 'Not in the first battle round';
    if (ev.kind !== 'phase' && samePhase(st.used?.[R]?.[s.name])) return 'Used this phase';
    if (st.used?.[R]?.[s.name] && ONCE_BATTLE.test(plainT(s.desc))) return 'Used this battle';
    if (inReserveText(stratParts(s.desc).target)) return unitList(R).some(u => canComeBy(s, R, u)) ? '' : 'No eligible unit in reserves';
    const tg = stratTargets(stratParts(s.desc).target);
    if (tg.friendly && tg.friendly.length) {
      // when the stratagem targets the unit involved (selected to fight, ends a charge…), that unit must fit
      const rel = ['selFight', 'selShoot', 'charge', 'move', 'shot', 'fought'].includes(ev.kind) && ev.role === R ? [findUnit(R, ev.uid)]
        : ev.kind === 'targeted' ? [findUnit(R, ev.targetUid)]
        : ev.kind === 'destroyed' && ev.role === R ? unitList(R).filter(u => u.uid !== ev.uid) : unitList(R);   // not the unit just destroyed
      if (!rel.filter(Boolean).some(u => aliveIn(R, u.uid) && !isShocked(R, u.uid) && membersOf(u).some(m => matchesKeywords(m.data, tg.friendly)))) return 'No eligible unit';
    }
    return '';
  }

  /** "While a friendly NECRONS INFANTRY unit is within…": does the unit have those keywords? */
  function auraFits(text, u) {
    const m = /while an? (?:friendly|enemy) ([A-Za-z][\w' /-]*?)\s*(?:unit|model)s?\b[^.]*? within/i.exec(text);
    const kw = m && m[1].replace(/\(.*/, '').trim();
    if (!u || !kw || kw !== kw.toUpperCase() && !/^[A-Z]/.test(kw)) return true;
    return membersOf(u).some(x => matchesKeywords(x.data, kw.split(/\s*\/\s*|\s+or\s+/i).filter(Boolean)));
  }
  /** What in player R's army could trigger on this event. */
  /** Does this unit carry that rule itself? Then it is already in its own aura, and the same aura counts once. */
  const hasRule = (R, uid, name) => { const u = findUnit(R, uid); return !!u && membersOf(u).some((m, i) => m.data.abilities.some(x => x.name === name) && unitState(R, uid).models.some(x => (x.m ?? 0) === i && x.w > 0)); };
  function candidatesFor(R, ev) {
    if (!st?.turn) return [];
    const out = [];
    const own = ev.role === R;
    const active = ev.active || st.turn.active, ph = ev.phase || phase();
    const fits = t => {
      if (ev.kind === 'phase') return t.kind === 'phase' && (t.phase === ph || t.phase === '*') && whoseOk(t.whose, R, active) && (t.at === ev.at || (t.at === 'during' && ev.at === 'start')) && (!t.round || active === st.turn.first);
      if (ev.kind === 'destroyed') return own ? t.kind === 'destroyedOwn' && (t.model ? !!(ev.models || []).length : !!ev.gone) : ev.by?.role === R && !!ev.gone && t.kind === 'destroysEnemy';
      if (ev.kind === 'targeted') return R === ev.targetRole && t.kind === 'targeted';
      if (ev.move === 'arrived') return t.kind === 'arrive' && (t.who === 'own') === own && (!t.deep || !!ev.deep);
      return t.kind === ev.kind && ev.move !== 'disembarked' && (t.who === 'own') === own;
    };
    // the unit of R's that the event is about (for rules that say "this unit")
    const relUid = ev.kind === 'targeted' ? ev.targetUid : ev.kind === 'destroyed' ? (own ? ev.uid : ev.by?.uid) : own ? ev.uid : null;
    for (const src of abilitySources(R)) {
      const { u, m, a } = src;
      const text = plainT(a.desc);
      const trs = trigOf('a:' + a.name + ':' + a.desc.length, a.desc).filter(t => fits(t) && (t.kind === 'phase' || phasesOk(t.phases, R, ev)));
      // "when the bearer is destroyed": only for the model that carries the rule
      const died = ev.kind === 'destroyed' && own && m && !(comesBack(a.desc) && unitState(R, u.uid)?.usedAb?.[m.uid + ':' + a.name]) && trigOf('a:' + a.name + ':' + a.desc.length, a.desc).some(t => t.kind === 'bearerDestroyed')
        && (ev.models || []).some(x => x.uid === u.uid && (unitState(R, u.uid).models[x.i]?.m ?? 0) === membersOf(u).indexOf(m));
      let hit = trs.length > 0 || died, viaAura = false;
      if (hit && !died && trs.every(t => t.kind === 'phase')) {
        if (trs.every(t => t.phase === '*') && !src.heal) hit = false;
        if (trs.every(t => t.at === 'during') && !src.heal && (!ACTIVE_VERB.test(text) || PASSIVE.test(text))) hit = false;
      }
      const boost = reanimationBoost(a), healKw = src.heal && healTarget(a.desc);
      const hurt = x => unitState(R, x.uid).models.some(y => !y.gone && y.w < y.W);
      if (hit && src.heal && !(healKw ? unitList(R).some(x => aliveIn(R, x.uid) && hurt(x) && membersOf(x).some(y => matchesKeywords(y.data, healKw))) : hurt(u))) hit = false;   // nothing to heal
      if (hit && ev.kind !== 'phase' && u && relUid && !/friendly|from your army/i.test(text) && relUid !== u.uid && !membersOf(u).some(x => x.uid === relUid)) hit = false;
      const once = onceOf(a.name + ' ' + text);
      if (hit && once && u && usedAlready(R, u.uid, (m?.uid || u.uid) + ':' + a.name, once)) hit = false;
      // auras: a unit that just moved or charged may now be in (or out of) range
      const aura = auraOf(a);
      if (!hit && aura && u && !(boost && hasRule(R, ev.uid, a.name)) && (ev.kind === 'move' || ev.kind === 'charge') && (aura.side === 'enemy') !== own && !shockEffect(a.desc) && auraFits(text, findUnit(ev.role, ev.uid)) && (!isContagion(a.name) || hasContagion(R))) { hit = true; viaAura = true; }
      if (hit) out.push({ kind: src.heal ? 'heal' : 'ability', name: a.name, src: isContagion(a.name) ? null : u?.uid || null, member: isContagion(a.name) ? 'Army rule' : m?.name || (src.armyWide ? 'Army rule' : 'Detachment rule'), memberUid: m?.uid || null, text: a.desc, aura: aura?.side || null, viaAura, when: died ? 'bearerDestroyed' : null, once, heal: src.heal || null });
    }
    for (const s of armies[R]?.strats || []) {
      if (/^(COMMAND RE-?ROLL|INSANE BRAVERY)$/i.test(s.name)) continue;
      const trs = stratTriggers(s).filter(t => fits(t) && (t.kind === 'phase' ? t.at !== 'during' && t.phase !== '*' : phasesOk(t.phases, R, ev)));
      if (!trs.length || !stratTurnOk(s, R, active, ph) || roleStratBlocked(s, R, ev)) continue;
      if (trs.some(t => t.model)) {   // a model that was just destroyed (e.g. brought back as a new unit)
        const kw = (/One ([A-Z][A-Z /-]*?) model/.exec(stratParts(s.desc).target) || [])[1];
        const okM = (ev.models || []).some(x => { const u = findUnit(R, x.uid), m = unitState(R, x.uid)?.models[x.i]; return u && m && (!kw || matchesKeywords(membersOf(u)[m.m ?? 0].data, [kw])) && !st.revived?.[R]?.[x.uid + '_' + x.i]; });
        if (!okM) continue;
      }
      out.push({ kind: 'strat', name: s.name, stratId: s.id || s.name, text: s.desc, cp: cheapest(s, R), src: null, member: s.detachment || 'Core stratagem' });
    }
    return out;
  }

  function evText(ev, R) {
    const who = r => (r === R ? 'Your' : nameOf(r) + "'s");
    switch (ev.kind) {
      case 'phase': return `${ev.at === 'start' ? 'Start' : 'End'} of ${ev.active === R ? 'your' : nameOf(ev.active) + "'s"} ${PNAME[ev.phase]} phase`;
      case 'move': return `${who(ev.role)} ${ev.name} ${ev.move === 'advanced' ? 'advanced' : ev.move === 'fellback' ? 'fell back' : ev.move === 'disembarked' ? 'disembarked' : ev.move === 'arrived' ? 'arrived from reserves' : 'made a Normal move'}`;
      case 'chargeDeclare': return `${who(ev.role)} ${ev.name} declared a charge against ${ev.targetName}`;
      case 'charge': return `${who(ev.role)} ${ev.name} made a charge move and is engaged with ${ev.targetName}`;
      case 'targeted': return `${who(ev.role)} ${ev.name} targets ${ev.targetRole === R ? 'your ' : ''}${ev.targetName}`;
      case 'destroyed': return ev.gone ? `${who(ev.role)} ${ev.name} was destroyed by ${ev.by?.name || 'an attack'}` : `${(ev.models || []).map(x => x.name).join(', ')} (${who(ev.role)} ${ev.name}) was destroyed`;
      case 'fought': return `${who(ev.role)} ${ev.name} has fought`;
      case 'shot': return `${who(ev.role)} ${ev.name} has shot`;
      case 'selFight': return `${who(ev.role)} ${ev.name} was selected to fight`;
      default: return '';
    }
  }
  const tidy = o => JSON.parse(JSON.stringify(o));   // Firebase refuses undefined values
  /** Room updates that create prompts for every player for this event. */
  function emitPrompts(ev, { endOf = false } = {}) {
    const upd = {};
    if (!st?.turn) return upd;
    for (const R of roles()) {
      const existing = Object.values(st.prompts?.[R] || {});
      for (const c of candidatesFor(R, ev)) {
        const key = [c.kind, c.name, c.src || '', ev.kind, ev.uid || '', ev.at || '', ev.phase || phase(), st.turn.round, ev.active || st.turn.active].join('|');
        if (existing.some(p => p.key === key) || Object.values(upd).some(p => p.key === key)) continue;
        upd[`prompts/${R}/p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`] = tidy({ ...c, key, ev, evText: evText(ev, R), endOf: endOf || null, t: Date.now() });
      }
    }
    return upd;
  }
  const pruneAllPrompts = () => Object.fromEntries(roles().flatMap(r => Object.keys(st.prompts?.[r] || {}).map(id => [`prompts/${r}/${id}`, null])));
  const myPrompts = () => Object.entries(st?.prompts?.[me] || {});
  const unitPrompts = u => myPrompts().filter(([, p]) => p.src && (p.src === u.uid || membersOf(u).some(x => x.uid === p.src)));
  const armyPrompts = () => myPrompts().filter(([, p]) => !p.src || !unitList(me).some(u => !isOff(me, u.uid) && (u.uid === p.src || membersOf(u).some(x => x.uid === p.src))));
  const endPrompts = () => roles().flatMap(r => Object.values(st.prompts?.[r] || {}).filter(p => p.endOf));

  // New prompts for this phone. Rules set off by a unit (it moved, charged, was hit…) pop up one after
  // the other, longest range first: once one range is confirmed, shorter ones go off too. Rules tied to a
  // phase starting or ending are marked with "!" unless there is just one.
  const seenPrompts = new Set();
  let promptsInit = false;
  const queued = new Set();
  function checkNewPrompts() {
    if (!st?.turn || st.status !== 'playing') return;
    const fresh = myPrompts().filter(([id]) => !seenPrompts.has(id));
    fresh.forEach(([id]) => seenPrompts.add(id));
    if (!promptsInit) { promptsInit = true; return; }
    if (!fresh.length) return;
    const byUnit = fresh.filter(([, p]) => p.kind !== 'fallback' && p.ev?.kind !== 'phase');
    if (byUnit.length) { byUnit.forEach(([id]) => queued.add(id)); runQueue(); }
    const rest = fresh.length - byUnit.length;
    if (!rest) return;
    if (rest === 1 && !byUnit.length && !document.querySelector('.sheet-wrap')) openPrompt(...fresh[0]);
    else toast(`${rest} rule${rest > 1 ? 's' : ''} could trigger — tap the glowing !`, 3500);
  }
  /** How far a rule reaches, in inches (null when it has no distance). */
  function promptRange(p) {
    if (isContagion(p.name)) return contagionRange(me);
    const sp = p.kind === 'strat' ? stratParts(p.text) : null;
    const t = plainT(sp ? `${sp.when} ${sp.target}` : p.text);
    if (/within contagion range/i.test(t) && hasContagion(me)) return contagionRange(me);
    const x = /within (\d+)"/i.exec(t.slice(0, 500));
    return x ? +x[1] : /engagement range/i.test(t.slice(0, 400)) ? 1 : null;
  }
  const evGroup = ev => [ev.kind, ev.role, ev.uid, ev.move || '', ev.targetUid || ''].join('|');
  const manualOnly = p => p.kind === 'strat' || p.once === 'battle' || !!reanimationBoost({ name: p.name, desc: p.text });   // CP and one-use rules are always the player's call
  let queueBusy = false;
  async function runQueue() {
    if (queueBusy) return;
    queueBusy = true;
    const confirmed = new Map();   // event -> the range that was confirmed
    const wait = ms => new Promise(r => setTimeout(r, ms));
    try {
      while (!closed) {
        const list = myPrompts().filter(([id]) => queued.has(id));
        if (!list.length) break;
        if (document.querySelector('.sheet-wrap, .round-pop')) { await wait(350); continue; }
        const g0 = evGroup(list.reduce((a, b) => (b[1].t < a[1].t ? b : a))[1].ev);
        const [id, p] = list.filter(([, x]) => evGroup(x.ev) === g0).sort((a, b) => (promptRange(b[1]) ?? -1) - (promptRange(a[1]) ?? -1))[0];
        const r = promptRange(p), ok = confirmed.get(g0);
        const auto = ok != null && r != null && r <= ok && !manualOnly(p);
        const ans = await openPrompt(id, p, { auto: auto ? ok : null });
        queued.delete(id);
        if (ans === 'yes' && r != null && ok == null && !manualOnly(p)) confirmed.set(g0, r);
        await wait(250);
      }
    } finally { queueBusy = false; }
  }

  function promptList(list, unit) {
    const s = sheet(unit ? unit.name : 'Could trigger now');
    s.body.append(h('div', { class: 'pad' },
      h('p', { class: 'muted' }, 'These rules could go off right now. Tap one to check its conditions.'),
      h('div', { class: 'aboxes' }, list.map(([id, p]) => h('button', { class: 'abox use-box alert-box', onclick: () => { s.close(); openPrompt(id, p); } },
        h('div', { class: 'abox-top' }, h('b', {}, cleanName(p.name)), h('span', { class: 'cnt' }, p.kind === 'strat' ? p.cp + 'CP' : p.kind === 'fallback' ? 'MOVE' : '!')),
        h('div', { class: 'abox-prof' }, p.evText), p.member && p.kind !== 'fallback' ? h('div', { class: 'abox-prof' }, p.member) : null))),
      unit ? h('button', { class: 'btn ghost', style: { marginTop: '10px', width: '100%' }, onclick: () => { s.close(); myUnitSheet(unit); } }, 'Open unit sheet') : null));
  }

  /** One rule that could go off. Resolves 'yes' | 'no' | 'closed'. auto = range already confirmed for this event. */
  function openPrompt(id, p, { auto = null } = {}) {
    const clearIt = () => (id ? room.update({ [`prompts/${me}/${id}`]: null }) : Promise.resolve());
    if (p.kind === 'fallback') { const u = findUnit(me, p.src); if (u) fallbackSheet(u, clearIt); else clearIt(); return Promise.resolve('closed'); }
    return new Promise(res => {
      let done = false;
      const end = v => { if (!done) { done = true; res(v); } };
      const s = sheet(cleanName(p.name), { onClose: () => end('closed') });
      const sp = p.kind === 'strat' ? stratParts(p.text) : null;
      const conds = p.kind === 'heal' || p.when === 'bearerDestroyed' ? [] : conditionsOf(sp ? `${sp.when}. ${sp.target}` : p.text);
      const range = p.kind === 'heal' || p.when === 'bearerDestroyed' ? null : promptRange(p), cont = isContagion(p.name);
      const does = p.kind === 'ability' ? ruleSummary(p) : '';
      const no = async () => { done = true; s.close(); res('no'); await clearIt(); if (p.aura) dropAura(p, p.ev); };
      const yes = async () => { done = true; s.close(); await clearIt(); await resolveCandidate(p, p.ev); res('yes'); };
      const src = p.src && findUnit(me, p.src);
      s.body.append(h('div', { class: 'pad' },
        h('div', { class: 'def-from' }, p.evText),
        h('div', { class: 'muted' }, p.kind === 'strat' ? `Stratagem · ${p.cp}CP (you have ${cp(me)}CP) · ${p.member}` : p.member ? 'From ' + (src && src.name !== p.member ? `${p.member} · ${src.name}` : p.member) : ''),
        range ? ringGraphic(cont ? contagionRings(me) : [{ r: range, hot: true }], { factionId: armies[me].factionId, size: 130, caption: cont ? `Contagion Range is ${range}" this round` : range === 1 && !/within 1"/.test(p.text) ? 'Engagement range' : `Reaches ${range}"` }) : null,
        auto != null ? h('p', { class: 'banner ok' }, `You confirmed ${auto}", so this goes off too.`)
          : p.viaAura || (range && conds.some(c => /^within/i.test(c))) ? h('p', { class: 'banner' }, p.viaAura ? `Is ${p.ev?.name} within ${range ? range + '"' : 'range'}${src ? ` of ${src.name}` : cont ? ' of one of your Death Guard units' : ''}?` : `Within ${range}"?`) : null,
        does ? h('div', { class: 'fx-box what' }, h('div', { class: 'fx-title' }, 'APPLIED AUTOMATICALLY'), does) : null,
        conds.length && auto == null && !p.viaAura ? h('div', { class: 'fx-box' }, h('div', { class: 'fx-title' }, 'ARE THESE CONDITIONS MET?'), h('ul', { class: 'conds' }, conds.map(c => h('li', {}, c)))) : null,
        p.once === 'battle' ? h('p', { class: 'muted' }, 'Once per battle: keep it for later if you like.') : null,
        h('details', { class: 'det', open: p.kind !== 'strat' && !does ? true : null }, h('summary', {}, h('b', {}, 'Rules text')), h('div', { class: 'ab', html: p.text })),
        h('div', { class: 'row gap', style: { marginTop: '10px' } },
          h('button', { class: 'btn ghost grow', onclick: no }, auto != null ? 'Not in range' : p.once === 'battle' ? 'Not now' : conds.length || p.viaAura ? 'No' : 'Skip'),
          h('button', { class: 'btn grow', onclick: yes }, auto != null ? 'OK ›' : p.kind === 'heal' ? 'Roll it' : p.kind === 'strat' ? `Yes — use (${p.cp}CP)` : 'Yes'))));
    });
  }

  // ---- what a triggered rule does, applied without asking ----
  const statusOf = t => { const m = /\bit is ([A-Z][a-z]+)\b/.exec(t) || /\bare ([A-Z][a-z]+)\b \(see below\)/.exec(t); return m && !/^battle/i.test(m[1]) ? m[1] : null; };
  function ruleItems(R, c) {
    if (isContagion(c.name)) return { tag: 'Afflicted', items: [{ side: 'enemy', when: 'attacked', filter: null, mods: { t: -1 } }, ...(PLAGUES[st.players?.[R]?.choices?.plague]?.items || [])] };
    const text = plainT(c.text), status = statusOf(text);
    let items = parseEffects(text);
    if (c.aura) items = items.map(i => ({ ...i, side: c.aura }));
    else if (status) items = items.map(i => ({ ...i, side: 'enemy' }));
    return { tag: status || (c.aura ? cleanName(c.name) : null), items };
  }
  const itemText = i => `${i.when === 'attacked' ? 'when attacked' : i.when === 'attacking' ? 'when attacking' : ''}${i.filter ? ` (${i.filter})` : ''}${i.when === 'status' ? '' : ': '}${modsText(i.mods)}`;
  function ruleSummary(c) {
    const { tag, items } = ruleItems(me, c);
    const se = shockEffect(c.text), boost = reanimationBoost({ name: c.name, desc: c.text });
    const lines = [boost ? `Yes = the next time its Reanimation Protocols activate, you also roll ${boost.extra} extra wounds. Nothing is healed now.` : null, ...items.map(i => `${i.side === 'enemy' ? 'Enemy unit' : 'Your unit'} ${itemText(i)}`),
      se ? (se.type === 'test' ? `Battle-shock test${se.mod ? ` at ${se.mod}` : ''} for the ${se.side === 'enemy' ? 'enemy' : 'friendly'} unit` : se.type === 'set' ? 'The unit is Battle-shocked' : 'The unit is no longer Battle-shocked') : null].filter(Boolean);
    return lines.length ? [tag && isContagion(c.name) ? h('p', { style: { margin: '4px 0' } }, h('b', {}, tag)) : null, h('ul', { class: 'conds' }, lines.map(l => h('li', {}, l)))] : null;
  }
  const auraId = (c, uid) => ['a', me, cleanName(c.name), c.src || 'army', uid].join('_').replace(/[^A-Za-z0-9_-]/g, '');
  function auraEffect(c, role, uid) {
    const { tag, items } = ruleItems(me, c);
    const own = items.map(i => ({ role, uid, when: i.when, filter: i.filter || null, mods: i.mods }));
    return tidy({ name: cleanName(c.name), tag, by: me, until: 'removed', set: stamp(), items: own.length ? own : [{ role, uid, when: 'status', filter: null, mods: {} }], text: plainT(c.text).slice(0, 600), unit: uid, aura: true, src: c.src || null });
  }
  /** The unit left the aura (or was never in it): its effect ends. */
  function dropAura(c, ev) {
    const { enemy, mine } = eventUnits(ev), t = c.aura === 'enemy' ? enemy : mine;
    const id = t && auraId(c, t.uid);
    if (id && st.effects?.[id]) room.update({ [`effects/${id}`]: null, ...log(`${t.name} is no longer affected by ${cleanName(c.name)}.`) });
  }
  async function applyRule(c, ev, u) {
    const { enemy, mine } = eventUnits(ev), text = plainT(c.text), name = cleanName(c.name);
    if (isContagion(c.name) && !st.players[me].choices?.plague) await plagueSheet();
    const { tag, items } = ruleItems(me, c);
    if (c.aura) {
      const t = c.aura === 'enemy' ? enemy || await pickUnit(opps(), [], `${name}: which enemy unit?`) : mine || await pickUnit(me, [], `${name}: which unit?`);
      if (!t) return;
      const se = shockEffect(c.text);
      if (se) return doShock(se, name, c.aura === 'enemy' ? null : t, c.aura === 'enemy' ? t : null);
      await room.update({ [`effects/${auraId(c, t.uid)}`]: auraEffect(c, t._role || me, t.uid), ...log(`${t.name}: ${tag || name}${items.length ? ' (' + items.map(i => modsText(i.mods)).join(', ') + ')' : ''}.`) });
      return toast(`${t.name}: ${tag || name}${items.length ? ' — ' + items.map(i => modsText(i.mods)).join(', ') : ''}`, 3500);
    }
    const se = shockEffect(c.text);
    const needFoe = items.some(i => i.side === 'enemy') || (se && se.type !== 'clear' && se.side === 'enemy') || !!statusOf(text);
    const pickOwn = /select one (?:other )?friendly ([\w' /-]*?)unit/i.exec(text);
    let foe = enemy, own = u || mine;
    if (needFoe && !foe) { foe = await pickUnit(opps(), [], `${name}: which enemy unit?`); if (!foe) return; }
    if (pickOwn && se?.type !== 'clear') { own = await pickUnit(me, pickOwn[1].trim().split(/\s*\/\s*|\s+or\s+/i).filter(Boolean), `${name}: choose your unit`); if (!own) return; }
    else if (!own && items.some(i => i.side !== 'enemy')) { own = await pickUnit(me, [], `${name}: choose your unit`); if (!own) return; }
    const its = items.map(i => ({ role: i.side === 'enemy' ? foe._role || opp : me, uid: (i.side === 'enemy' ? foe : own)?.uid, when: i.when, filter: i.filter || null, mods: i.mods })).filter(i => i.uid);
    if (tag && foe && !its.length) its.push({ role: foe._role || opp, uid: foe.uid, when: 'status', filter: null, mods: {} });
    if (its.length) {
      const id = 'e' + Date.now() + Math.floor(Math.random() * 1000);
      await room.update({ [`effects/${id}`]: tidy({ name, tag, by: me, until: tag ? 'removed' : effectDuration(text), set: stamp(), items: its, text: text.slice(0, 600), unit: its[0].uid }), ...log(`${name}: ${its.map(i => `${findUnit(i.role, i.uid)?.name} ${modsText(i.mods)}`).join('; ')}.`) });
      toast(`${name}: ${its.map(i => modsText(i.mods)).filter(Boolean).join(', ') || tag}`, 3500);
    }
    if (se) return doShock(se, name, own, foe);
    if (!its.length) { await room.update(log(`${name} was used${own ? ` (${own.name})` : ''}.`)); toast(`${name}: do what the rule says on the table`, 3000); }
  }

  /** The units an event is about, as seen by this player: theirs (enemy) and mine. */
  function eventUnits(ev) {
    if (!ev) return { enemy: null, mine: null };
    const pack = (r, uid) => { const u = r && uid && findUnit(r, uid); return u ? { ...u, _role: r } : null; };
    let enemy = null, mine = null;
    if (ev.kind === 'targeted') { enemy = pack(ev.role, ev.uid); mine = pack(ev.targetRole, ev.targetUid); }
    else if (ev.kind === 'destroyed') { if (ev.role === me) { enemy = pack(ev.by?.role, ev.by?.uid); mine = pack(me, ev.uid); } else enemy = pack(ev.role, ev.uid); }
    else if (ev.role && ev.role !== me) { enemy = pack(ev.role, ev.uid); }
    else if (ev.role === me) { mine = pack(me, ev.uid); if (ev.targetRole) enemy = pack(ev.targetRole, ev.targetUid); }
    return { enemy, mine };
  }

  async function resolveCandidate(c, ev) {
    const { enemy, mine } = eventUnits(ev);
    if (c.kind === 'strat') {
      const s = (armies[me]?.strats || []).find(x => (x.id || x.name) === c.stratId);
      if (!s) return;
      const tg = stratTargets(stratParts(s.desc).target);
      const presetMine = mine && aliveIn(me, mine.uid) && ['selFight', 'selShoot', 'charge', 'move', 'targeted', 'shot', 'fought'].includes(ev?.kind) && tg.friendly && membersOf(mine).some(m => matchesKeywords(m.data, tg.friendly)) ? mine : null;
      return useStrat(s, presetMine, { enemy, ev });
    }
    const u = c.src ? findUnit(me, c.src) || unitList(me).find(x => membersOf(x).some(y => y.uid === c.src)) : null;
    const markUsed = async () => {
      if (!c.once || !u) return;
      const s = unitState(me, u.uid);
      await room.update(putUnit(me, u.uid, { ...s, usedAb: { ...(s.usedAb || {}), [(c.memberUid || u.uid) + ':' + c.name]: stamp() } }));
    };
    if (c.kind === 'heal') {
      const kw = healTarget(c.text);
      const t = kw ? await pickUnit(me, kw, `${cleanName(c.name)}: which unit heals?`) : u;
      if (!t) return;
      await markUsed();
      return reanimateSheet(t, c.heal, c.name, { rp: isRP(c.text) });
    }
    await markUsed();
    const text = plainT(c.text);
    const action = c.viaAura ? null : stratAction(text);
    if (action?.type === 'mortal' && u) return mortalRoll(u, action, cleanName(c.name), enemy);
    const back = c.when === 'bearerDestroyed' || (c.memberUid && comesBack(c.text) && !hasMember(u, c.memberUid)) ? comesBack(c.text) : null;
    if (back && u) return comeBackSheet(u, c, back);
    if (u && putsInReserve(text) && aliveIn(me, u.uid)) return toReserve(u, cleanName(c.name), text);
    if (!u && putsInReserve(text)) {   // army rules such as Hyperphasing: choose the units one by one
      for (let n = 0; n < 6; n++) {
        const t = await pickUnit(me, null, `${cleanName(c.name)}: choose ${n ? 'another' : 'a'} unit (close when done)`, { only: x => !isFortification(x) });
        if (!t) return;
        await toReserve(t, cleanName(c.name), text);
      }
      return;
    }
    if (action && (action.type === 'shoot' || action.type === 'fight') && u) return actionAttack(u, action, cleanName(c.name), /only that enemy unit|target only/i.test(text) ? enemy : null);
    return applyRule(c, ev, u);
  }

  /** Reanimation Protocols and other healing: tap what the die landed on; wounds go to wounded models, then bring models back. */
  const isRP = text => /reanimation protocols|\bresurrects?\b/i.test(plainT(text)) && !!healDice(text);
  /** Other units on the table whose rule adds wounds to this unit's Reanimation Protocols (Canoptek Reanimator…). */
  function boostsFor(u) {
    const out = [];
    if (!aliveIn(me, u.uid)) return out;
    for (const x of unitList(me)) {
      if (!aliveIn(me, x.uid)) continue;
      const s = unitState(me, x.uid);
      membersOf(x).forEach((m, mi) => {
        if (!s.models.some(y => (y.m ?? 0) === mi && y.w > 0)) return;
        for (const a of m.data.abilities) {
          const b = reanimationBoost(a);
          if (!b || !auraFits(plainT(a.desc), u)) continue;
          if (a.type === 'Wargear' && !((m.wargear || {})[cleanName(a.name)] > 0)) continue;
          const once = onceOf(a.name + ' ' + plainT(a.desc)), key = m.uid + ':' + a.name;
          if (once && usedAlready(me, x.uid, key, once)) continue;
          const c = { name: a.name, text: a.desc, aura: b.aura ? 'friendly' : null, src: x.uid }, self = b.aura && x.uid === u.uid, known = self || (b.aura && st.effects?.[auraId(c, u.uid)]) ? true : null;   // a model is always in range of its own aura (22.01)
          const same = b.aura && out.find(o => o.c.name === a.name);   // the same aura only counts once (22.01)
          if (same) { same.srcs.push(c); if (known) same.yes = true; if (self) Object.assign(same, { self, from: m.name }); continue; }
          out.push({ ...b, c, srcs: [c], from: m.name, self, x, key, once, yes: known });
        }
      });
    }
    return out;
  }
  function reanimateSheet(u, dice, name, { rp = false, plus = 0 } = {}) {
    if (!u) return;
    const sides = d => (d === 'D6' ? 6 : d === 'D3' ? 3 : 0);
    const s = sheet(cleanName(name)), boosts = rp ? boostsFor(u) : [];
    const own = rp ? membersOf(u).reduce((t, m) => t + (m.enhancement ? reanimationPlus(m.enhancement.desc) : 0), 0) + plus : 0;
    const reroll = rp && membersOf(u).some(m => m.data.abilities.some(a => /reanimation protocols activate, you can re-roll/i.test(plainT(a.desc))));
    let base = sides(dice) ? null : Math.max(1, +dice || 1);
    const extra = b => (b.yes ? (sides(b.extra) ? b.roll || 0 : +b.extra) : 0);
    const ready = () => base != null && boosts.every(b => b.yes != null && (!b.yes || !sides(b.extra) || b.roll));
    const pick = (n, val, set) => h('div', { class: 'die-pick' }, Array.from({ length: n }, (_, i) => h('button', { class: 'die-btn' + (val === i + 1 ? ' on' : ''), onclick: () => { set(i + 1); draw(); } }, String(i + 1))));
    const draw = () => {
      const cur = unitState(me, u.uid);
      const live = cur.models.filter(m => !m.gone);
      clear(s.body).append(h('div', { class: 'pad' },
        h('div', { class: 'def-from' }, h('b', {}, u.name), ` heals ${dice}${own ? '+' + own : ''} wound${dice === '1' && !own ? '' : 's'}`),
        h('div', { class: 'wounds-left' },
          h('div', {}, h('b', {}, `${live.filter(m => m.w > 0).length}/${live.length}`), h('small', {}, 'models')),
          h('div', {}, h('b', {}, String(live.reduce((t, m) => t + m.W - Math.max(0, m.w), 0))), h('small', {}, 'wounds lost'))),
        boosts.map(b => h('div', { class: 'fx-box' }, h('div', { class: 'fx-title' }, cleanName(b.c.name)),
          b.self ? h('p', {}, `${b.from} is always within range of its own aura: +${b.extra}.`) : h('p', {}, `Is ${u.name} within ${b.range}" of ${b.srcs.length > 1 ? 'a ' : ''}${b.from}?${b.once ? ' Use it now?' : ''}`),
          b.self ? null : h('div', { class: 'seg' }, [[true, `Yes · +${b.extra}`], [false, 'No']].map(([v, l]) => h('button', { class: b.yes === v ? 'on' : '', onclick: () => { b.yes = v; draw(); } }, l))))),
        sides(dice) ? h('p', {}, dice === 'D3' ? 'Roll a D3 (or a D6: 1–2 = 1, 3–4 = 2, 5–6 = 3) and tap what it landed on.' : 'Roll a D6 and tap the result.') : null,
        reroll ? h('p', { class: 'muted' }, 'This unit may re-roll this dice.') : null,
        sides(dice) ? pick(sides(dice), base, v => { base = v; if (!boosts.length) go(); }) : null,
        boosts.filter(b => b.yes && sides(b.extra)).map(b => [h('p', {}, `Extra ${b.extra} from ${b.from}:`), pick(sides(b.extra), b.roll, v => { b.roll = v; })]),
        boosts.length || !sides(dice) ? h('button', { class: 'btn big', disabled: ready() ? null : true, onclick: () => go() }, ready() ? (n => `Heal ${n} wound${n > 1 ? 's' : ''}`)(base + own + boosts.reduce((t, b) => t + extra(b), 0)) : 'Heal') : null,
        h('p', { class: 'muted' }, 'Each wound heals a wounded model first; when none is wounded it returns a destroyed model with 1 wound, which the next wounds keep healing.')));
    };
    let fin = false;
    const go = async () => {
      if (fin) return;
      fin = true;
      const v = base + own + boosts.reduce((t, b) => t + extra(b), 0);
      const cur = unitState(me, u.uid), upd = {};
      const r = reanimate(cur.models, v);
      Object.assign(upd, putUnit(me, u.uid, { ...cur, models: r.models }));
      for (const b of boosts) {   // remember who is near; mark once-per-round rules as used
        if (b.self) continue;
        if (b.aura) for (const c of b.srcs) { const id = `effects/${auraId(c, u.uid)}`; if (!b.yes) upd[id] = null; else if (c === b.srcs[0] && !b.srcs.some(y => st.effects?.[auraId(y, u.uid)])) upd[id] = auraEffect(c, me, u.uid); }
        else if (b.yes) { const k = `units/${me}/${b.x.uid}`, bs = upd[k] ? JSON.parse(upd[k]) : unitState(me, b.x.uid); Object.assign(upd, putUnit(me, b.x.uid, { ...bs, usedAb: { ...(bs.usedAb || {}), [b.key]: stamp() } })); }
      }
      const how = [`rolled ${base}`, own ? `+${own}` : '', ...boosts.filter(b => b.yes).map(b => `+${extra(b)} ${b.from}`)].filter(Boolean).join(', ');
      await room.update({ ...upd, ...log(`${cleanName(name)}: ${u.name} healed ${r.healed} wound(s)${r.returned ? ` and ${r.returned} model(s) returned` : ''} (${how}).`) });
      clear(s.body).append(h('div', { class: 'pad' }, h('div', { class: 'res-big' },
        h('div', {}, h('b', {}, String(v)), h('small', {}, 'wounds rolled')), h('div', {}, h('b', {}, String(r.healed)), h('small', {}, 'wounds healed')), h('div', {}, h('b', {}, String(r.returned)), h('small', {}, 'models back'))),
        h('p', { class: 'muted' }, `${u.name}: ${r.models.filter(m => !m.gone && m.w > 0).length}/${r.models.filter(m => !m.gone).length} models.`),
        h('button', { class: 'btn big', onclick: () => s.close() }, 'Done')));
    };
    draw();
  }

  /** Stratagems that set a just-destroyed CHARACTER model back up as a new unit of 1 model. */
  async function reviveModel(s, cost, ev) {
    const kw = (/One ([A-Z][A-Z /-]*?) model/.exec(stratParts(s.desc).target) || [])[1];
    const dead = unitList(me).flatMap(u => (unitState(me, u.uid)?.models || []).map((m, i) => ({ u, m, i })))
      .filter(({ u, m, i }) => m.w <= 0 && !m.gone && isCharModel(u, m) && (!kw || matchesKeywords(membersOf(u)[m.m ?? 0].data, [kw])) && !st.revived?.[me]?.[u.uid + '_' + i]);
    if (!dead.length) return toast('No destroyed model this stratagem can bring back');
    const pre = (ev?.models || [])[0];
    let pick = pre && dead.find(d => d.u.uid === pre.uid && d.i === pre.i);
    if (!pick) pick = dead.length === 1 ? dead[0] : await new Promise(res => {
      let done = false;
      const sh = sheet(`${s.name}: which model?`, { onClose: () => { if (!done) res(null); } });
      sh.body.append(h('div', { class: 'list' }, dead.map(d => h('button', { class: 'list-item', onclick: () => { done = true; sh.close(); res(d); } }, h('div', { class: 'li-main' }, h('b', {}, d.m.name), h('small', {}, 'from ' + d.u.name))))));
    });
    if (!pick) return;
    if (cp(me) < cost) return toast('Not enough CP');
    const half = Math.ceil(pick.m.W / 2);
    await bringBack(pick, half, `${st.players[me].name} used ${s.name} (${cost}CP): ${pick.m.name} returns as a new unit of 1 model with ${half} wounds (set up at the end of the phase, unengaged).`,
      { [`players/${me}/cp`]: cp(me) - cost, [`used/${me}/${s.name}`]: stamp() });
  }
  /** A destroyed model comes back as its own unit with w wounds. pick = { u, m, i } (unit, model, index). */
  async function bringBack(pick, w, text, more = {}, usedRule = '') {
    const member = membersOf(pick.u)[pick.m.m ?? 0];
    const nu = member.uid + 'r' + Date.now().toString(36);
    const one = { uid: nu, name: member.name, role: 'bodyguard', size: 1, wargear: member.wargear || {}, enhancement: member.enhancement || null, data: member.data, warlord: !!member.warlord, photo: member.photo || null };
    const pu = { uid: nu, name: member.name, size: 1, wargear: one.wargear, enhancement: one.enhancement, data: member.data, members: [one], revived: true };
    const cur = unitState(me, pick.u.uid);
    const used = Object.fromEntries(Object.entries(cur.usedAb || {}).filter(([k]) => k.startsWith(member.uid + ':')).map(([k, v]) => [nu + k.slice(member.uid.length), v]));   // once per battle stays used
    if (usedRule) used[nu + ':' + usedRule] = stamp();   // "the first time the bearer is destroyed"
    await room.update({
      ...more,
      [`players/${me}/extra/${nu}`]: JSON.stringify(tidy(pu)),
      ...putUnit(me, pick.u.uid, { ...cur, models: cur.models.map((m, i) => (i === pick.i ? { ...m, gone: true } : m)) }),
      ...putUnit(me, nu, { models: [{ name: pick.m.name, W: pick.m.W, w, m: 0, char: false }], move: 'stationary', engaged: false, engagedWith: [], fired: [], struck: [], oneShot: [], usedAb: used }),
      [`revived/${me}/${pick.u.uid}_${pick.i}`]: true,
      ...log(text),
    });
    toast(`${pick.m.name} returns with ${w}W`);
  }

  // ======== battle-shock (core rules 01.07, 08.03) ================================================
  const isShocked = (R, uid) => !!unitState(R, uid)?.shock;
  const statusSum = (R, uid, key) => liveEffects().reduce((t, [, e]) => t + (e.items || []).reduce((a, it) => a + (it.role === R && it.uid === uid ? it.mods?.[key] || 0 : 0), 0), 0);
  const ldNeed = u => Math.min(12, unitLeadership(u, unitState(me, u.uid)) - statusSum(me, u.uid, 'ld') - liveBonuses(membersOf(u), unitState(me, u.uid)).filter(b => b.when === 'stat' && b.scope === 'unit' && !b.cond).reduce((t, b) => t + (b.mods.ld || 0), 0));
  /** Units of the active player that must test in the Battle-shock step and haven't yet. */
  const shockPending = () => (st?.status === 'playing' && phase() === 'command' && myTurn()
    ? unitList(me).filter(u => aliveIn(me, u.uid) && !st.turn.shocked?.[u.uid] && (isShocked(me, u.uid) || atHalfStrength(unitState(me, u.uid).models))) : []);
  let shockShown = '';
  function checkShockStep() {
    const key = `${st.turn.round}|${st.turn.active}`;
    if (shockShown === key || !shockPending().length || myPrompts().length || document.querySelector('.sheet-wrap, .round-pop')) return;
    shockShown = key;
    shockStepSheet();
  }
  function shockStepSheet(then) {
    const s = sheet('Battle-shock step', { onClose: () => { openSheetRefresh = null; } });
    const draw = () => {
      const list = shockPending();
      if (!list.length) { s.close(); then?.(); return; }
      clear(s.body).append(h('div', { class: 'pad' },
        h('p', { class: 'muted' }, 'These units are at or below half-strength, or already Battle-shocked. Each one must take a Battle-shock test (2D6, equal to or above its Leadership).'),
        h('div', { class: 'list' }, list.map(u => {
          const us = unitState(me, u.uid), ms = us.models.filter(m => !m.gone), alive = ms.filter(m => m.w > 0);
          return h('button', { class: 'list-item hot', onclick: () => shockSheet(u, { step: true }) },
            h('div', { class: 'li-badge' }, avatar(u.data.name, photoOf(membersOf(u)[0]))),
            h('div', { class: 'li-main' }, h('b', {}, mk(u), u.name), h('small', {}, (us.shock ? 'BATTLE-SHOCKED · ' : '') + (ms.length === 1 ? `${alive[0].w}/${alive[0].W} wounds` : `${alive.length}/${ms.length} models`) + ` · Ld ${ldNeed(u)}+`)), h('span', { class: 'chev' }, '⚄'));
        }))));
    };
    openSheetRefresh = draw;
    draw();
  }
  /** Rules on the table that change this unit's Battle-shock tests, as switches. */
  function shockOptions(u) {
    const out = [], seen = new Set();
    const add = (name, desc, on) => shockModifiers(desc).forEach(x => { const k = x.text.slice(0, 90); if (!seen.has(k)) { seen.add(k); out.push({ ...x, name: cleanName(name), on: on(x) }); } });
    const synapse = membersOf(u).some(m => (m.data.keywords || []).some(k => /^synapse$/i.test(k)));
    for (const m of membersOf(u)) for (const a of m.data.abilities) add(a.name, a.desc, x => (/synapse/i.test(a.name) ? synapse : !/\b(while|if|within)\b/i.test(x.text)));
    for (const o of unitList(me)) if (o.uid !== u.uid && aliveIn(me, o.uid)) for (const m of membersOf(o)) for (const a of m.data.abilities) if (a.type !== 'Faction' && /friendly|from your army/i.test(plainT(a.desc))) add(a.name, a.desc, () => false);
    for (const r of opps()) for (const o of unitList(r)) if (aliveIn(r, o.uid)) for (const m of membersOf(o)) for (const a of m.data.abilities) if (/enemy unit/i.test(plainT(a.desc))) add(a.name, a.desc, () => false);
    return out;
  }
  /**
   * The Battle-shock dice pop-up for one of my units. step = the Command phase step (a pass clears the status);
   * at any other time a pass leaves an existing Battle-shock as it is.
   */
  function shockSheet(u, { step = false, mod = 0, reason = '', onDone } = {}) {
    let finished = false;
    const s = sheet('Battle-shock test', { onClose: () => { onDone?.(finished ? passed : null); } });
    let passed = null;
    const opts = shockOptions(u);
    const bravery = (armies[me]?.strats || []).find(x => /^insane bravery$/i.test(x.name));
    const finish = async (ok, txt, extra = {}) => {
      const cur = unitState(me, u.uid);
      passed = ok; finished = true;
      const shock = ok ? (step ? false : !!cur.shock) : true;
      await room.update({ ...putUnit(me, u.uid, { ...cur, shock }), ...(step ? { [`turn/shocked/${u.uid}`]: true } : {}), ...extra, ...log(`${u.name} ${ok ? 'passed' : 'FAILED'} its Battle-shock test (${txt})${ok ? (cur.shock && !shock ? ' and is no longer Battle-shocked' : '') : ' and is Battle-shocked'}.`) });
      clear(s.body).append(h('div', { class: 'pad' },
        h('p', { class: ok ? 'banner ok' : 'banner shock' }, h('b', {}, ok ? 'PASSED' : 'BATTLE-SHOCKED'), ` · ${u.name} · ${txt}`),
        shock ? h('ul', { class: 'conds' }, h('li', {}, 'Its Objective Control counts as nothing.'), h('li', {}, 'You can’t use stratagems on it.'), h('li', {}, 'It can’t start actions, and only a Desperate Escape lets it fall back.'), h('li', {}, 'It tests again in your next Command phase; passing there clears it.'))
          : h('p', { class: 'muted' }, 'The unit holds its nerve.'),
        h('button', { class: 'btn big', onclick: () => s.close() }, 'Done')));
    };
    const draw = () => {
      const dice = opts.some(o => o.on && o.dice === 3) ? 3 : 2;
      const m = mod + opts.reduce((t, o) => t + (o.on && o.mod ? o.mod : 0), 0), need = ldNeed(u);
      const total = c => c.reduce((a, k, f) => a + k * f, 0) + m;
      const host = h('div');
      clear(s.body).append(h('div', { class: 'pad' },
        h('div', { class: 'def-from' }, h('b', {}, u.name), reason ? ` · ${reason}` : step ? ' · Command phase' : ''),
        h('div', { class: 'roll-call' }, h('span', {}, 'Roll '), h('span', { class: 'big-n' }, dice + 'D6'), h('span', {}, m ? ` ${m > 0 ? '+' : '−'}${Math.abs(m)} · pass on ` : ' · pass on '), h('span', { class: 'big-n' }, need + '+')),
        opts.length ? h('div', { class: 'fx-box' }, h('div', { class: 'fx-title' }, 'RULES THAT CHANGE THIS TEST'), opts.map(o => h('label', { class: 'toggle' },
          h('input', { type: 'checkbox', checked: o.on, onchange: e => { o.on = e.target.checked; draw(); } }),
          h('span', {}, h('b', {}, o.dice ? '3D6' : o.reroll ? 'Can re-roll' : `${o.mod > 0 ? '+' : '−'}${Math.abs(o.mod)}`), h('small', {}, ` · ${o.name}`))))) : null,
        step && bravery && cp(me) >= 1 && !st.used?.[me]?.[bravery.name] && !isShocked(me, u.uid)
          ? h('button', { class: 'btn ghost big', onclick: () => finish(true, 'Insane Bravery', { [`players/${me}/cp`]: cp(me) - 1, [`used/${me}/${bravery.name}`]: stamp() }) }, 'Insane Bravery: pass automatically (1CP, once per battle)') : null,
        host));
      rollEntry(host, { n: dice, all: true, success: () => true, command: commandFor(me), hint: 'Tap what each die shows.',
        tally: c => `Total: ${total(c)} · need ${need}+`, confirm: () => 'Done' })
        .then(c => finish(total(c) >= need, `rolled ${total(c)}, needed ${need}+`));
    };
    draw();
    return s;
  }
  /** An enemy rule makes a unit test: its owner rolls on their own phone. */
  function forceShock(R, u, mod, reason) {
    if (R === me) return new Promise(res => shockSheet(u, { mod, reason, onDone: res }));
    toast(`${nameOf(R)} rolls a Battle-shock test for ${u.name}…`, 3000);
    ask('shock', { to: R, uid: u.uid, mod: mod || 0, reason: reason || '' }).promise.then(a => toast(`${u.name} ${a === 'pass' ? 'passed its Battle-shock test' : 'is Battle-shocked!'}`, 3500));
    return Promise.resolve();
  }
  function shockRequest(id, q) {
    const u = findUnit(me, q.uid);
    if (!u) { room.update({ [`req/${id}/answer`]: 'pass' }); return { el: h('div') }; }
    return shockSheet(u, { mod: q.mod || 0, reason: q.reason, onDone: ok => { if (ok != null) room.update({ [`req/${id}/answer`]: ok ? 'pass' : 'fail' }); else setTimeout(() => { shownReqs.delete(id); handleRequests(); }, 1500); } });
  }
  /** Do what a rule says about battle-shock: make a unit test, shock it, or clear it. */
  async function doShock(se, name, friendly, enemy) {
    if (se.type === 'clear') {
      let t = friendly && isShocked(me, friendly.uid) ? friendly : null;
      if (!t) {
        const list = unitList(me).filter(u => aliveIn(me, u.uid) && isShocked(me, u.uid));
        if (!list.length) return toast('None of your units is Battle-shocked');
        t = list.length === 1 ? list[0] : await pickUnit(me, [], `${name}: which unit?`, { only: u => isShocked(me, u.uid) });
      }
      if (t) await room.update({ ...putUnit(me, t.uid, { ...unitState(me, t.uid), shock: false }), ...log(`${name}: ${t.name} is no longer Battle-shocked.`) });
      if (t) toast(`${t.name} is no longer Battle-shocked`);
      return;
    }
    const target = se.side === 'friendly' ? friendly : enemy || await pickUnit(opps(), [], `${name}: which enemy unit?`);
    if (!target) return;
    const R = se.side === 'friendly' ? me : target._role || opp;
    if (se.type === 'set') { await room.update({ ...putUnit(R, target.uid, { ...unitState(R, target.uid), shock: true }), ...log(`${name}: ${target.name} is Battle-shocked.`) }); return toast(`${target.name} is Battle-shocked`); }
    return forceShock(R, findUnit(R, target.uid) || target, se.mod, name);
  }
  /**
   * One hazard roll per model: 1–2 = 1 mortal wound (3 if the whole unit is MONSTER/VEHICLE).
   * patch/extra are saved in the same update as the wounds. Resolves true once rolled, false if closed.
   */
  function hazardRolls(u, reason, patch = null, extra = null) {
    return new Promise(res => {
      const s0 = unitState(me, u.uid), n = s0.models.filter(m => m.w > 0).length;
      const per = membersOf(u).every(x => defence(x.data).isMV) ? 3 : 1;
      let fin = false;
      const s = sheet('Hazard rolls', { onClose: () => { if (!fin) { fin = true; res(false); } } });
      const host = h('div');
      s.body.append(h('div', { class: 'pad' }, h('div', { class: 'def-from' }, h('b', {}, u.name), ' · ' + reason),
        h('div', { class: 'roll-call' }, h('span', {}, 'Roll '), h('span', { class: 'big-n' }, n), h('span', {}, ' dice · safe on '), h('span', { class: 'big-n' }, '3+')),
        h('p', { class: 'muted' }, `One hazard roll per model. Each 1 or 2 is ${per} mortal wound${per > 1 ? 's' : ''}.`), host));
      const fails = c => c[1] + c[2];
      rollEntry(host, { n, all: true, success: f => f >= 3, label: f => (f >= 3 ? 'safe' : 'ouch'), command: commandFor(me), tally: c => `Failed: ${fails(c)}`, confirm: () => 'Apply' }).then(async c => {
        fin = true;
        const mw = fails(c) * per, cur = unitState(me, u.uid);
        const models = mw ? applyMortals(cur.models, mw).models : cur.models;
        if (mw || patch) await room.update({ ...stateUpdates(me, u, { ...cur, ...(patch || {}), models }), ...(extra ? extra() : {}), ...(mw ? log(`${u.name} suffers ${mw} mortal wound(s) from hazard rolls (${reason}).`) : {}) });
        toast(mw ? `${mw} mortal wound${mw > 1 ? 's' : ''} on ${u.name}` : 'No wounds lost');
        s.el.remove(); res(true);
      });
    });
  }

  // ======== transports (core rules 18): loading, embarking, disembarking ==========================
  const hasModels = (R, uid) => (unitState(R, uid)?.models || []).some(m => m.w > 0);
  const isInside = (R, uid) => !!unitState(R, uid)?.in;
  /** Not on the battlefield: inside a transport or in strategic reserves. */
  const isOff = (R, uid) => { const s = unitState(R, uid); return !!(s?.in || s?.res); };
  const cargoOf = (R, uid) => unitList(R).filter(u => unitState(R, u.uid)?.in === uid && hasModels(R, u.uid));
  const cargoItem = (R, u) => ({ unit: u, counts: membersOf(u).map((x, i) => unitState(R, u.uid).models.filter(m => (m.m ?? 0) === i && m.w > 0).length) });
  const modelsIn = (R, u) => unitState(R, u.uid).models.filter(m => m.w > 0).length;
  const transportsOf = R => unitList(R).filter(u => hasModels(R, u.uid) && transportInfo(u.data));
  const transportsHere = R => transportsOf(R).filter(u => !isOff(R, u.uid));
  const roomText = (t, cargo) => { const i = transportInfo(t.data), p = packing(i, cargo); return `${p ? p.used : '?'}/${p ? p.total : i.total}`; };
  /** Battle round 1: does this player still have to say who starts inside transports and in reserves? */
  const needsLoad = R => st?.status === 'playing' && st.turn.round === 1 && !st.players?.[R]?.choices?.loaded
    && unitList(R).length > 0;
  let loadAsked = false;
  function loadSheet() {
    const s = sheet('Before the battle', { full: true, onClose: () => setTimeout(tick, 200) });
    const ts = transportsOf(me), where = new Map(unitList(me).map(u => [u.uid, unitState(me, u.uid)?.in || null]));
    const must = new Map(unitList(me).map(u => [u.uid, mustReserve(u)]));
    const resv = new Set(unitList(me).filter(u => must.get(u.uid) || unitState(me, u.uid)?.res).map(u => u.uid));
    const limit = armies[me].limit || 2000, half = Math.floor(limit / 2);
    const cost = u => (reserveRules(u).free ? 0 : ptsOf(u) + riders(u).reduce((t, x) => t + ptsOf(x), 0));
    const total = () => unitList(me).filter(u => resv.has(u.uid)).reduce((t, u) => t + cost(u), 0);
    const riders = t => unitList(me).filter(u => where.get(u.uid) === t.uid && hasModels(me, u.uid));
    const draw = () => {
      clear(s.body).append(h('div', { class: 'pad' },
        ts.length ? [h('div', { class: 'ds-sec' }, 'TRANSPORTS'),
        h('p', { class: 'muted' }, 'Tick the units that start the battle inside. They don’t show on either phone until they disembark; tap the vehicle to see them.')] : null,
        ts.map(t => {
          const info = transportInfo(t.data), inside = riders(t);
          const can = unitList(me).filter(u => hasModels(me, u.uid) && canCarry(info, u));
          return h('div', { class: 'load-box' },
            h('div', { class: 'load-head' }, h('div', { class: 'li-badge' }, avatar(t.data.name, photoOf(membersOf(t)[0]))), h('b', {}, mk(t), t.name), h('span', { class: 'cnt' }, roomText(t, inside.map(u => cargoItem(me, u))))),
            can.length ? h('div', { class: 'list' }, can.map(u => {
              const on = where.get(u.uid) === t.uid, elsewhere = !on && where.get(u.uid) && ts.find(x => x.uid === where.get(u.uid));
              const no = on ? '' : elsewhere ? `Inside ${elsewhere.name}` : packing(info, [...inside, u].map(x => cargoItem(me, x))) ? '' : 'Not enough room';
              return h('label', { class: 'list-item check' + (no ? ' out' : on ? ' hot' : '') },
                h('input', { type: 'checkbox', checked: on, disabled: no ? true : null, onchange: e => { where.set(u.uid, e.target.checked ? t.uid : null); if (e.target.checked) resv.delete(u.uid); draw(); } }),
                h('div', { class: 'li-main' }, h('b', {}, mk(u), u.name), h('small', { class: no ? 'why' : '' }, no || `${modelsIn(me, u)} model${modelsIn(me, u) > 1 ? 's' : ''}`)));
            })) : h('p', { class: 'muted' }, 'None of your units can ride in it.'),
            isDedicated(t.data) && !inside.length ? h('p', { class: 'banner' }, 'Dedicated Transport: if nobody starts inside, it counts as destroyed.') : null);
        }),
        h('div', { class: 'ds-sec' }, 'STRATEGIC RESERVES'),
        h('p', { class: 'muted' }, 'Tick the units that stay off the battlefield. From battle round 2 they can arrive in your Movement phase. Units that have not arrived by the end of battle round 3 are destroyed.'),
        h('div', { class: 'load-box' },
          h('div', { class: 'load-head' }, h('b', {}, 'Points in reserve'), h('span', { class: 'cnt' + (total() > half ? ' why' : '') }, `${total()}/${half}`)),
          h('div', { class: 'list' }, unitList(me).filter(u => hasModels(me, u.uid) && !where.get(u.uid) && !isFortification(u)).map(u => {
            const on = resv.has(u.uid), forced = must.get(u.uid), c = cost(u), n = riders(u).length;
            const no = !on && total() + c > half ? 'Over the 50% limit' : '';
            return h('label', { class: 'list-item check' + (no ? ' out' : on ? ' hot' : '') },
              h('input', { type: 'checkbox', checked: on, disabled: no || forced ? true : null, onchange: e => { e.target.checked ? resv.add(u.uid) : resv.delete(u.uid); draw(); } }),
              h('div', { class: 'li-main' }, h('b', {}, mk(u), u.name), h('small', { class: no ? 'why' : '' }, no || [`${c} pts${n ? ` with ${n} unit${n > 1 ? 's' : ''} inside` : ''}`, forced, hasDeep(me, u) ? 'Deep Strike' : ''].filter(Boolean).join(' · '))));
          }))),
        h('button', { class: 'btn big', style: { marginTop: '10px' }, onclick: save }, 'Ready')));
    };
    const save = async () => {
      if (total() > half && unitList(me).some(u => resv.has(u.uid) && !must.get(u.uid))) return toast(`Reserves can’t be worth more than ${half} points (50%)`, 3500);
      const empty = ts.filter(t => isDedicated(t.data) && !riders(t).length);
      if (empty.length && !await confirmBox(`${empty.map(t => t.name).join(', ')}: nobody starts inside. By the core rules an empty Dedicated Transport is destroyed before the battle. Continue?`, 'Continue')) return;
      const upd = { [`players/${me}/choices/loaded`]: true };
      for (const u of unitList(me)) {
        const cur = unitState(me, u.uid), to = where.get(u.uid) || undefined;
        const r = resv.has(u.uid) && !to ? { start: true } : undefined;
        if (cur && ((cur.in || undefined) !== to || !!cur.res !== !!r)) Object.assign(upd, putUnit(me, u.uid, { ...cur, in: to, res: r }));
      }
      for (const t of empty) { const cur = unitState(me, t.uid); Object.assign(upd, putUnit(me, t.uid, { ...cur, models: cur.models.map(m => ({ ...m, w: 0 })) })); }
      const kept = unitList(me).filter(u => resv.has(u.uid) && hasModels(me, u.uid)).map(u => u.name).join(', ');
      const txt = ts.filter(t => riders(t).length).map(t => `${riders(t).map(u => u.name).join(', ')} in ${t.name}`).join('; ');
      await room.update({ ...upd, ...log(`${nameOf(me)} is ready.${txt ? ` In transports: ${txt}.` : ''}${kept ? ` In reserves: ${kept}.` : ''}${empty.length ? ` Empty Dedicated Transport destroyed: ${empty.map(t => t.name).join(', ')}.` : ''}`) });
      s.close();
    };
    draw();
  }

  /** The "inside" part of a transport's sheet. */
  function insidePart(R, t, close) {
    if (!transportInfo(t.data)) return null;
    const list = cargoOf(R, t.uid), mine = R === me;
    return [h('div', { class: 'ds-sec' }, `INSIDE · ${roomText(t, list.map(u => cargoItem(R, u)))}`),
      list.length ? h('div', { class: 'list' }, list.map(u => h('div', { class: 'list-item inside' },
        h('div', { class: 'li-badge' + (mine ? '' : ' theirs') }, avatar(u.data.name, photoOf(membersOf(u)[0]))),
        h('div', { class: 'li-main' }, h('b', {}, mk(u), u.name), h('small', {}, `${modelsIn(R, u)} model${modelsIn(R, u) > 1 ? 's' : ''}${isShocked(R, u.uid) ? ' · BATTLE-SHOCKED' : ''}`)),
        mine ? h('button', { class: 'btn', onclick: () => disembarkSheet(u, t, close) }, 'Disembark') : null)))
        : h('p', { class: 'muted' }, 'Nobody inside.'),
      mine && st.turn.round === 1 && phase() === 'command' ? h('button', { class: 'btn ghost', onclick: () => { close(); loadSheet(); } }, 'Change who starts inside') : null];
  }

  const OUT = {
    tactical: { name: 'Tactical Disembark', dist: 3, text: 'Set up unengaged. It can then make a Normal or Advance move, and it can charge this turn.' },
    combat: { name: 'Combat Disembark', dist: 6, hazard: true, noCharge: true, text: 'Only if a Tactical Disembark has no room. One hazard roll per model, then Battle-shocked. No charge this turn.' },
    rapid: { name: 'Rapid Disembark', dist: 3, noCharge: true, text: 'The transport has already moved. Set up unengaged; no further move and no charge this turn.' },
    assault: { name: 'Assault Disembark', dist: 3, text: 'The transport has already moved. Set up unengaged; no further move, but it can charge this turn.' },
    shock: { name: 'Shock Disembark', dist: 3, noCharge: true, text: 'The transport has advanced. Set up unengaged; no further move and no charge this turn.' },
  };
  function disembarkSheet(u, t, closeParent) {
    const ts = unitState(me, t.uid), us = unitState(me, u.uid), sp = specialDisembark(t.data);
    const deep = membersOf(u).every(m => m.data.abilities.some(a => /^deep strike$/i.test(a.name)));
    let list = [], why = '';
    if (ts.res) why = `${t.name} is still in reserves.`;
    else if (ts.arrived) list = reserveRules(t).assault ? ['assault', 'rapid'] : ['rapid'];
    else if (!myTurn() || phase() !== 'movement') why = 'Units can only disembark in your Movement phase.';
    else if (samePhase(us.embarkedAt)) why = 'It got in this phase, so it can’t get out yet.';
    else if (ts.move === 'fellback') why = `${t.name} fell back this phase, so nobody can disembark.`;
    else if (ts.move === 'advanced') { if (sp.advanced) list = ['shock']; else why = `${t.name} advanced this phase, so nobody can disembark.`; }
    else if (ts.move === 'moved') list = sp.moved && (!sp.moved.deep || deep) ? ['assault', 'rapid'] : ['rapid'];
    else list = ['tactical', 'combat'];
    const foes = (ts.engagedWith || []).filter(f => aliveIn(f.role, f.uid)), withFoes = new Set();
    const s = sheet('Disembark · ' + u.name);
    const card = (k, main) => h('button', { class: 'abox' + (main ? ' use-box' : ''), onclick: async () => {
      const m = OUT[k];
      if (!m.hazard) { s.close(); closeParent?.(); return getOut(u, t, m, []); }
      if (await getOut(u, t, m, foes.filter(f => withFoes.has(f.uid)))) { s.close(); closeParent?.(); }
    } }, h('div', { class: 'abox-top' }, h('b', {}, OUT[k].name), h('span', { class: 'cnt' }, `within ${OUT[k].dist}"`)), h('div', { class: 'abox-prof' }, OUT[k].text),
      k === 'assault' && sp.moved ? h('div', { class: 'abox-prof' }, sp.moved.name) : k === 'shock' && sp.advanced ? h('div', { class: 'abox-prof' }, sp.advanced.name + (sp.advanced.cost ? ` · costs ${sp.advanced.cost}` : '')) : null);
    s.body.append(h('div', { class: 'pad' },
      h('div', { class: 'def-from' }, h('b', {}, u.name), ' gets out of ', h('b', {}, t.name)),
      ts.arrived ? h('p', { class: 'banner' }, `${t.name} arrived from reserves this turn: set this unit up more than 8" from every enemy unit too${st.turn.round < 3 && !hasDeep(me, t) ? ', and not in your opponent’s deployment zone' : ''}.`) : null,
      why ? h('p', { class: 'banner' }, why) : h('div', { class: 'aboxes' }, list.map((k, i) => card(k, i === 0))),
      list.includes('combat') && foes.length ? h('div', { class: 'fx-box' }, h('div', { class: 'fx-title' }, 'COMBAT DISEMBARK: SET UP ENGAGED WITH'), foes.map(f => h('label', { class: 'toggle' },
        h('input', { type: 'checkbox', onchange: e => (e.target.checked ? withFoes.add(f.uid) : withFoes.delete(f.uid)) }), h('span', {}, findUnit(f.role, f.uid)?.name || 'enemy unit')))) : null,
      h('details', { class: 'det' }, h('summary', {}, h('b', {}, 'Other ways out')), h('p', { class: 'muted' }, 'Only if a rule allows it.'),
        h('div', { class: 'aboxes' }, Object.keys(OUT).filter(k => !list.includes(k)).map(k => card(k, false))))));
  }
  /** Put a unit back on the table. Resolves false if the hazard rolls were closed without rolling. */
  async function getOut(u, t, m, foes) {
    const cur = unitState(me, u.uid);
    const patch = { in: undefined, embarkedAt: undefined, setUp: true, move: 'stationary', engaged: foes.length > 0, engagedWith: foes.map(f => ({ role: f.role, uid: f.uid })), ...(m.noCharge ? { noCharge: stamp() } : {}), ...(m.hazard ? { shock: true } : {}) };
    const extra = () => ({
      ...Object.assign({}, ...foes.map(f => { const fs = unitState(f.role, f.uid); return putUnit(f.role, f.uid, { ...fs, engaged: true, engagedWith: addFoe(fs.engagedWith, me, u.uid) }); })),
      ...emitPrompts({ kind: 'move', role: me, uid: u.uid, name: u.name, move: 'disembarked' }),
      ...log(`${u.name} disembarked from ${t.name} (${m.name})${m.hazard ? ' and is Battle-shocked' : ''}.`),
    });
    if (m.hazard) return hazardRolls(u, m.name, patch, extra);
    await room.update({ ...putUnit(me, u.uid, { ...cur, ...patch }), ...extra() });
    toast(`${u.name} disembarked: set up within ${m.dist}"${m.noCharge ? ', no charge this turn' : ''}`, 3500);
    return true;
  }

  // ======== strategic reserves (core rules 20) ====================================================
  // state.res = { start: true } (declared before the battle) or { start: false } (put there during it)
  const inRes = (R, u) => !!unitState(R, u.uid)?.res && hasModels(R, u.uid);
  const reserveList = R => unitList(R).filter(u => inRes(R, u));
  const ptsOf = u => membersOf(u).reduce((t, m) => t + (m.pts || 0), 0);
  /** Deep Strike only works when every model left in the unit has it. */
  const hasDeep = (R, u) => !!unitState(R, u.uid)?.res?.deep || membersOf(u).every((m, i) => !unitState(R, u.uid)?.models.some(x => (x.m ?? 0) === i && x.w > 0) || m.data.abilities.some(a => /^deep strike$/i.test(a.name)));
  const canArrive = u => st.turn.round >= 2 || !!unitState(me, u.uid)?.res?.early || reserveRules(u).early;
  /** Round 3, this player's own turn: units declared before the battle that still have not arrived. */
  const lateUnits = R => (st.turn.round === 3 && st.turn.active === R && ['command', 'movement'].includes(phase()) ? reserveList(R).filter(u => unitState(R, u.uid).res.start) : []);
  /** Can this stratagem bring this unit in from reserves (Rapid Ingress…)? */
  function canComeBy(s, R, u) {
    const t = stratParts(s.desc).target, kw = stratTargets(t).friendly;
    return inRes(R, u) && !(isAircraft(u) && /excluding aircraft/i.test(plainT(t))) && (!kw?.length || membersOf(u).some(m => matchesKeywords(m.data, kw)));
  }
  const resBtn = R => { const n = armies[R] ? reserveList(R).length : 0; return n ? h('button', { class: 'res-btn' + (lateUnits(R).length ? ' late' : ''), 'aria-label': 'In reserves', onclick: () => reserveSheet(R) }, `▽ Reserve ${n}`) : null; };

  function reserveSheet(R) {
    const s = sheet(R === me ? 'In reserves' : `In reserves · ${nameOf(R)}`, { full: true, onClose: () => { openSheetRefresh = null; } });
    const draw = () => {
      const list = reserveList(R), late = lateUnits(R);
      clear(s.body).append(h('div', { class: 'pad' },
        late.length ? h('p', { class: 'banner shock' }, h('b', {}, 'LAST CHANCE'), ' · units declared in reserves before the battle are destroyed if they have not arrived by the end of battle round 3.') : null,
        list.length ? h('div', { class: 'list' }, list.map(u => {
          const inside = cargoOf(R, u.uid), now = R === me && canArrive(u) && myTurn() && phase() === 'movement';
          return h('div', { class: 'list-item inside' + (now ? ' hot' : '') },
            h('div', { class: 'li-badge' + (R === me ? '' : ' theirs') }, avatar(u.data.name, photoOf(membersOf(u)[0]))),
            h('div', { class: 'li-main' }, h('b', {}, mk(u), u.name),
              h('small', {}, [`${modelsIn(R, u)} model${modelsIn(R, u) > 1 ? 's' : ''}`, hasDeep(R, u) ? 'Deep Strike' : '', isAircraft(u) ? 'Aircraft' : '', canArrive(u) ? '' : 'from round 2'].filter(Boolean).join(' · ')),
              inside.length ? h('small', {}, 'Inside: ' + inside.map(x => x.name).join(', ')) : null),
            R === me ? h('button', { class: 'btn' + (now ? '' : ' ghost'), onclick: () => arriveSheet(u) }, 'Arrive') : null);
        })) : h('p', { class: 'muted' }, 'Nobody in reserves.'),
        R === me && st.turn.round === 1 && phase() === 'command' ? h('button', { class: 'btn ghost', style: { marginTop: '10px' }, onclick: () => { s.close(); loadSheet(); } }, 'Change who starts in reserves') : null));
    };
    openSheetRefresh = draw;
    draw();
  }

  /** The unit's own rules that change where or when it may arrive. */
  const arriveRules = u => membersOf(u).flatMap(m => [...m.data.abilities, ...(m.enhancement ? [m.enhancement] : [])]).filter((a, i, l) => a.type !== 'Core' && l.findIndex(x => x.name === a.name) === i
    && /deep strike|ingress move|(?:strategic )?reserves/i.test(plainT(a.desc)) && /(?:can|must) be set up|set (?:it|this unit) up|current battle round number/i.test(plainT(a.desc)));
  /** Ingress move (20.04): the placement rules for this unit, then it is on the table. by = the stratagem that allows it. */
  function arriveSheet(u, { by = '', text = '' } = {}) {
    const rr = reserveRules(u), round = st.turn.round, deep = hasDeep(me, u) || /deep strike/i.test(text);
    const why = by ? '' : !myTurn() || phase() !== 'movement' ? 'Units arrive in your own Movement phase.' : !canArrive(u) ? 'Units arrive from battle round 2 onwards.' : '';
    const s = sheet('Arrive · ' + u.name);
    const go = how => async () => {
      if (why && !await confirmBox(`${why} Set it up anyway (only if a rule allows it)?`, 'Set up anyway')) return;
      s.close();
      const cur = unitState(me, u.uid), cargo = cargoOf(me, u.uid);
      await room.update({ ...putUnit(me, u.uid, { ...cur, res: undefined, setUp: true, arrived: stamp(), move: 'stationary', engaged: false, engagedWith: [] }),
        ...emitPrompts({ kind: 'move', role: me, uid: u.uid, name: u.name, move: 'arrived', deep: how === 'Deep Strike' || undefined }), ...log(`${u.name} arrived from reserves (${how}${by ? ', ' + by : ''}).`) });
      toast(`${u.name} is on the battlefield. It can’t move again this phase, but it can shoot${isAircraft(u) ? '' : ' and charge'}.`, 4000);
      if (!cargo.length && !reserveList(me).length) { document.querySelectorAll('.sheet-wrap').forEach(x => x.remove()); openSheetRefresh = null; }
      if (cargo.length) { document.querySelectorAll('.sheet-wrap').forEach(x => x.remove()); openSheetRefresh = null; myUnitSheet(findUnit(me, u.uid)); }
    };
    const card = (name, tag, lines, main) => h('button', { class: 'abox' + (main ? ' use-box' : ''), onclick: go(name) }, h('div', { class: 'abox-top' }, h('b', {}, name), h('span', { class: 'cnt' }, tag)), lines.map(l => h('div', { class: 'abox-prof' }, '• ' + l)));
    s.body.append(h('div', { class: 'pad' },
      why ? h('p', { class: 'banner' }, why) : null,
      h('p', { class: 'muted' }, 'Set the whole unit up on the table, then tap how it arrived:'),
      h('div', { class: 'aboxes' },
        deep ? card('Deep Strike', '> 8" from enemies', ['Anywhere on the battlefield, more than 8" horizontally from every enemy unit.', 'Also inside your opponent’s deployment zone.'], true) : null,
        card('Table edge', 'within 6"', ['Wholly within 6" of one or more battlefield edges.', 'More than 8" horizontally from every enemy unit.', round < 3 ? 'Not in your opponent’s deployment zone (allowed from battle round 3).' : 'Your opponent’s deployment zone is allowed now.'], !deep)),
      text ? h('div', { class: 'fx-box' }, h('div', { class: 'fx-title' }, by), h('div', { class: 'ab' }, text)) : null,
      arriveRules(u).map(a => h('div', { class: 'fx-box' }, h('div', { class: 'fx-title' }, a.name), h('div', { class: 'ab', html: a.desc }))),
      rr.early ? h('p', { class: 'muted' }, `${rr.name}: this unit may arrive in battle round 1.`) : null,
      cargoOf(me, u.uid).length ? h('p', { class: 'banner' }, rr.assault ? 'Everyone inside must get out as soon as it has arrived, more than 8" from every enemy unit.' : 'Once it has arrived, the units inside can make a Rapid Disembark, following the same distance limits. They can’t charge this turn.') : null));
  }

  /** Take a unit off the table into reserves during the battle (it keeps its battle-shock, its auras end). */
  async function toReserve(u, by = '', text = '') {
    const t = plainT(text), more = { ...(/deep strike/i.test(t) ? { deep: true } : {}), ...(/your next movement phase|first turn/i.test(t) ? { early: true } : {}) };   // what the rule grants
    const auras = Object.fromEntries(liveEffects().filter(([, e]) => e.aura && (e.unit === u.uid || e.src === u.uid)).map(([id]) => [`effects/${id}`, null]));
    await room.update({ ...releaseFoes(u), ...putUnit(me, u.uid, { ...unitState(me, u.uid), res: { start: false, ...more }, setUp: false, arrived: undefined, engaged: false, engagedWith: [] }), ...auras,
      ...log(`${u.name} went into strategic reserves${by ? ` (${by})` : ''}.`) });
    toast(`${u.name} is in reserves`);
  }
  const offerReserve = async (u, by, text) => { if (await confirmBox(`Put ${u.name} in strategic reserves now?`, 'Put in reserves')) await toReserve(u, by, text); };

  /** End of a turn: opposing Aircraft leave the table (23.01); after rounds 3 and 5 the units left in reserves are destroyed. */
  function reserveTurnEnd(upd, round, newRound) {
    const edit = (r, uid, patch) => { const k = `units/${r}/${uid}`; upd[k] = JSON.stringify({ ...(upd[k] ? JSON.parse(upd[k]) : unitState(r, uid)), ...patch }); };
    const gone = [], left = [];
    for (const r of roles()) for (const u of unitList(r)) {
      if (r !== me && isAircraft(u) && aliveIn(r, u.uid)) { edit(r, u.uid, { res: { start: false }, engaged: false, engagedWith: [] }); left.push(u.name); }
      if (newRound && (round === 4 || round === 6) && inRes(r, u) && (round === 6 || unitState(r, u.uid).res.start)) {
        for (const x of [u, ...cargoOf(r, u.uid)]) { edit(r, x.uid, { res: undefined, in: undefined, models: unitState(r, x.uid).models.map(m => ({ ...m, w: 0 })) }); gone.push(x.name); }
      }
    }
    if (left.length) Object.assign(upd, log(`Aircraft back in reserves: ${left.join(', ')}.`));
    if (gone.length) Object.assign(upd, log(`Never arrived from reserves, destroyed: ${gone.join(', ')}.`));
  }

  // ======== "set the bearer back up" (enhancements, abilities) ====================================
  const hasMember = (u, uid) => (unitState(me, u.uid)?.models || []).some(m => m.w > 0 && membersOf(u)[m.m ?? 0]?.uid === uid);
  function comeBackSheet(u, c, back) {
    const i = (unitState(me, u.uid)?.models || []).findIndex(m => m.w <= 0 && !m.gone && membersOf(u)[m.m ?? 0]?.uid === c.memberUid);
    if (i < 0) return toast('That model is not destroyed');
    const m = unitState(me, u.uid).models[i], name = cleanName(c.name);
    const s = sheet(name), host = h('div');
    const won = () => {
      let w = back.wounds === 'full' ? m.W : back.wounds === 'half' ? Math.ceil(m.W / 2) : typeof back.wounds === 'number' ? Math.min(m.W, back.wounds) : 1;
      const save = async () => { s.close(); await bringBack({ u, m, i }, w, `${name}: ${m.name} is back with ${w} wound${w > 1 ? 's' : ''} (set up at the end of the phase, unengaged).`, {}, c.name); };
      if (!/^d\d$/.test(String(back.wounds))) return save();
      clear(host).append(h('p', {}, `Roll a ${back.wounds.toUpperCase()}: that is how many wounds ${m.name} has left.`), stepper(w, { min: 1, max: Math.min(m.W, +back.wounds[1]), onChange: v => { w = v; } }), h('button', { class: 'btn big', onclick: save }, 'Bring it back'));
    };
    const lost = async () => { s.close(); await room.update(log(`${name}: the roll failed, ${m.name} stays destroyed.`)); };
    s.body.append(h('div', { class: 'pad' }, h('div', { class: 'ab', html: c.text }), host));
    if (back.test) host.append(h('p', {}, `Take a Leadership test for ${m.name} (2D6).`), h('div', { class: 'row gap' }, h('button', { class: 'btn ghost grow', onclick: lost }, 'Failed'), h('button', { class: 'btn grow', onclick: won }, 'Passed')));
    else { host.append(h('div', { class: 'roll-call' }, h('span', {}, 'Roll one D6 · back on '), h('span', { class: 'big-n' }, back.need + '+')));
      const dice = h('div'); host.append(dice);
      rollEntry(dice, { n: 1, all: true, success: f => f >= back.need, label: f => (f >= back.need ? 'back!' : 'no'), command: commandFor(me), tally: () => '', confirm: () => 'Done' }).then(k => (k.some((n, f) => n && f >= back.need) ? won() : lost())); }
  }

  // A destroyed transport: everyone inside makes an emergency disembark (18.05) before it is removed.
  const wrecked = () => (st?.status === 'playing' ? unitList(me).filter(u => isInside(me, u.uid) && hasModels(me, u.uid) && !hasModels(me, unitState(me, u.uid).in)) : []);
  let wreckAsked = '', wreckTimer = 0;
  function checkWrecks() {
    const key = wrecked().map(u => u.uid).join();
    if (!key) { wreckAsked = ''; return; }
    if (key === wreckAsked) return;
    if (document.querySelector('.sheet-wrap, .round-pop')) { clearTimeout(wreckTimer); wreckTimer = setTimeout(() => !closed && checkWrecks(), 900); return; }
    wreckAsked = key;
    wreckSheet();
  }
  function wreckSheet() {
    const s = sheet('Transport destroyed!', { onClose: () => { openSheetRefresh = null; } });
    const draw = () => {
      const list = wrecked();
      if (!list.length) return s.close();
      clear(s.body).append(h('div', { class: 'pad' },
        h('p', { class: 'banner shock' }, h('b', {}, 'EMERGENCY DISEMBARK'), ' · set up each model within 6" of the transport and as close to it as possible, unengaged if you can. Models that can’t be set up are destroyed.'),
        h('p', { class: 'muted' }, 'One hazard roll per model. The unit is then Battle-shocked and can’t charge this turn.'),
        h('div', { class: 'list' }, list.map(u => { const t = findUnit(me, unitState(me, u.uid).in);
          return h('button', { class: 'list-item hot', onclick: () => getOut(u, t || { name: 'its transport' }, { name: 'Emergency Disembark', dist: 6, hazard: true, noCharge: true }, []) },
            h('div', { class: 'li-badge' }, avatar(u.data.name, photoOf(membersOf(u)[0]))), h('div', { class: 'li-main' }, h('b', {}, mk(u), u.name), h('small', {}, `${modelsIn(me, u)} hazard rolls · out of ${t?.name || 'its transport'}`)), h('span', { class: 'chev' }, '⚄')); }))));
    };
    openSheetRefresh = draw;
    draw();
  }

  /** Updates that free the enemies a unit was engaged with (it left the fight). */
  function releaseFoes(u) {
    const upd = {};
    for (const f of unitState(me, u.uid).engagedWith || []) {
      const fs = unitState(f.role, f.uid);
      if (!fs) continue;
      const rest = (fs.engagedWith || []).filter(x => !(x.role === me && x.uid === u.uid));
      Object.assign(upd, putUnit(f.role, f.uid, { ...fs, engagedWith: rest, engaged: rest.some(x => aliveIn(x.role, x.uid)) }));
    }
    return upd;
  }
  const canEmbark = u => !u.data.transport && transportsHere(me).some(t => canCarry(transportInfo(t.data), u));
  function embarkSheet(u, closeParent) {
    const cur = unitState(me, u.uid);
    const why = !myTurn() || phase() !== 'movement' ? 'Units embark in your Movement phase' : cur.setUp ? 'It was set up on the table this turn' : !['moved', 'advanced', 'fellback'].includes(cur.move) ? 'It must make a Normal, Advance or Fall Back move first' : '';
    const s = sheet('Embark · ' + u.name);
    s.body.append(h('div', { class: 'pad' }, h('p', { class: 'muted' }, 'Every model must be within 3" of the transport after its move.'), why ? h('p', { class: 'banner' }, why + '.') : null,
      h('div', { class: 'list' }, transportsHere(me).filter(t => canCarry(transportInfo(t.data), u)).map(t => {
        const inside = cargoOf(me, t.uid).map(x => cargoItem(me, x)), fits = packing(transportInfo(t.data), [...inside, cargoItem(me, u)]);
        return h('button', { class: 'list-item' + (fits ? '' : ' out'), disabled: fits ? null : true, onclick: async () => {
          if (why && !await confirmBox(`${why}. Embark anyway (only if a rule allows it)?`, 'Embark anyway')) return;
          s.close(); closeParent?.();
          const auras = Object.fromEntries(liveEffects().filter(([, e]) => e.aura && e.unit === u.uid).map(([id]) => [`effects/${id}`, null]));
          await room.update({ ...releaseFoes(u), ...putUnit(me, u.uid, { ...unitState(me, u.uid), in: t.uid, embarkedAt: stamp(), engaged: false, engagedWith: [] }), ...auras, ...log(`${u.name} embarked in ${t.name}.`) });
          toast(`${u.name} is inside ${t.name}`);
        } }, h('div', { class: 'li-badge' }, avatar(t.data.name, photoOf(membersOf(t)[0]))), h('div', { class: 'li-main' }, h('b', {}, mk(t), t.name), h('small', { class: fits ? '' : 'why' }, `${roomText(t, inside)} used${fits ? '' : ' · not enough room'}`)));
      }))));
  }

  // ======== ranges: Contagion Range by round, auras, circles =====================================
  /** Death Guard armies only: "If your Army Faction is DEATH GUARD…". */
  const hasContagion = R => armies[R]?.factionId === 'DG' && unitList(R).some(u => membersOf(u).some(m => m.data.abilities.some(a => isContagion(a.name))));
  const baseContagion = (R, round) => contagionSteps(armies[R]?.detachments)[Math.min(3, Math.max(1, round)) - 1];
  function contagionRange(R, u = null, round = st.turn.round) {
    if (!u) return Math.max(baseContagion(R, round), ...unitList(R).filter(x => aliveIn(R, x.uid)).map(x => contagionRange(R, x, round)));
    let r = baseContagion(R, round);
    for (const m of membersOf(u)) for (const t of [...m.data.abilities.map(a => a.desc), m.enhancement?.desc]) {
      const x = /add (\d)" to the (?:range of this model's )?contagion range(?! of (?:units|models) from)/i.exec(plainT(t));
      if (x) r += +x[1];
    }
    const rules = (armies[R].detachments || []).flatMap(d => d.rules);
    if (rules.some(x => /hypervirulent/i.test(x.name)) && membersOf(u).some(m => (m.data.keywords || []).some(k => /^character$/i.test(k)))) r += 3;
    if (rules.some(x => /sevenfold/i.test(x.name))) r += 2 * Math.floor(roles().filter(o => o !== R).flatMap(o => Object.values(units[o] || {})).reduce((t, s) => t + s.models.filter(m => m.w <= 0).length, 0) / 7);
    for (const [, e] of liveEffects()) if (e.by === R && /add 3" to the contagion range of models/i.test(plainT(e.text)) && (/from your army/i.test(plainT(e.text)) || e.unit === u.uid)) r += 3;
    return Math.min(12, r);
  }
  const contagionRings = (R, u = null, from = 0) => {
    const now = contagionRange(R, u), next = [2, 3].filter(r => r > st.turn.round).map(r => [r, contagionRange(R, u, r)]);
    return [{ r: now, hot: true, from, label: `Contagion Range now (round ${st.turn.round})` }, ...next.filter(([, v]) => v > now).map(([rd, v]) => ({ r: v, ghost: true, label: `from round ${rd}` }))];
  };
  const unitRings = (R, u) => {
    const by = new Map();
    membersOf(u).forEach((m, mi) => {
      if (!unitState(R, u.uid)?.models.some(x => (x.m ?? 0) === mi && x.w > 0)) return;
      for (const x of memberRanges(m)) { const k = x.r + (x.aura ? 'a' : 'd'); const c = by.get(k) || { r: x.r, dashed: !x.aura, names: new Set() }; c.names.add(x.name + (x.aura ? ' (aura)' : '')); by.set(k, c); }
    });
    return [...(hasContagion(R) && membersOf(u).some(m => m.data.abilities.some(a => isContagion(a.name))) ? contagionRings(R, u) : []), ...[...by.values()].map(x => ({ r: x.r, dashed: x.dashed, label: [...x.names].join(', ') }))];
  };
  const hasRanges = R => unitList(R).some(u => aliveIn(R, u.uid) && unitRings(R, u).length);
  function rangeSheet(R) {
    const s = sheet(`Ranges · ${armies[R]?.factionName || ''}`, { full: true });
    const f = armies[R]?.factionId;
    const list = unitList(R).filter(u => aliveIn(R, u.uid)).map(u => [u, unitRings(R, u)]).filter(([, r]) => r.length);
    s.body.append(h('div', { class: 'pad' },
      hasContagion(R) ? [h('div', { class: 'ds-sec' }, `CONTAGION RANGE · BATTLE ROUND ${st.turn.round}`), ringGraphic(contagionRings(R), { factionId: f, size: 230 }),
        R === me ? h('button', { class: 'btn big', onclick: () => { s.close(); afflictSheet(); } }, 'Set who is in range') : null] : null,
      h('p', { class: 'muted' }, 'Solid circles are auras that are always on. Dashed circles are how far an ability reaches when it is used.'),
      h('div', { class: 'ring-grid' }, list.map(([u, r]) => h('div', { class: 'ring-card' }, h('b', {}, mk(u), u.name), ringGraphic(r, { factionId: f, size: 150 }))))));
  }
  /** Tick every enemy unit within Contagion Range: they become Afflicted, the others stop being Afflicted. */
  function afflictSheet() {
    const c = { name: 'Nurgle’s Gift (Aura)', text: '', aura: 'enemy', src: null };
    const ab = unitList(me).flatMap(u => membersOf(u)).flatMap(m => m.data.abilities).find(a => isContagion(a.name));
    if (ab) c.text = ab.desc;
    const all = opps().flatMap(r => unitList(r).filter(u => aliveIn(r, u.uid)).map(u => ({ ...u, _role: r })));
    const on = new Set(all.filter(u => st.effects?.[auraId(c, u.uid)]).map(u => u.uid));
    const s = sheet('Who is in Contagion Range?', { full: true });
    const list = h('div', { class: 'list' }, all.map(u => h('label', { class: 'list-item check' },
      h('input', { type: 'checkbox', checked: on.has(u.uid), onchange: e => (e.target.checked ? on.add(u.uid) : on.delete(u.uid)) }),
      h('div', { class: 'li-badge theirs' }, avatar(u.data.name, photoOf(membersOf(u)[0]))), h('div', { class: 'li-main' }, h('b', {}, mk(u), u.name)))));
    s.body.append(h('div', { class: 'pad' }, ringGraphic(contagionRings(me), { factionId: 'DG', size: 150 }),
      h('p', { class: 'muted' }, `Tick the enemy units within ${contagionRange(me)}" of your Death Guard. They are Afflicted.`), list,
      h('button', { class: 'btn big', style: { marginTop: '10px' }, onclick: async () => {
        const upd = {};
        for (const u of all) upd[`effects/${auraId(c, u.uid)}`] = on.has(u.uid) ? auraEffect(c, u._role, u.uid) : null;
        s.close(); await room.update({ ...upd, ...log(`Afflicted: ${all.filter(u => on.has(u.uid)).map(u => u.name).join(', ') || 'no units'}.`) });
        toast(`${on.size} unit${on.size === 1 ? '' : 's'} Afflicted`);
      } }, 'Apply')));
  }
  /** New battle round: show the ranges that just grew. */
  let lastRound = null;
  function checkRound() {
    const r = st.turn.round, first = lastRound == null;
    if (r === lastRound) return;
    const prev = lastRound; lastRound = r;
    if (first && !(r === 1 && phase() === 'command' && !Object.keys(st.effects || {}).length)) return;
    const who = roles().filter(hasContagion).filter(R => first || contagionRange(R, null, r) !== contagionRange(R, null, prev));
    if (!who.length) return;
    const el = h('div', { class: 'round-pop' }, h('div', { class: 'round-card' }, h('div', { class: 'round-n' }, 'BATTLE ROUND ' + r),
      who.map(R => h('div', {}, ringGraphic(contagionRings(R, null, first ? 0 : contagionRange(R, null, prev)), { factionId: 'DG', size: 220 }),
        h('p', {}, h('b', {}, `${nameOf(R)}: Contagion Range ${first ? 'is' : 'grows to'} ${contagionRange(R, null, r)}"`)))),
      who.includes(me) && !first ? h('button', { class: 'btn big', onclick: () => { el.remove(); afflictSheet(); } }, 'Set who is in range') : null,
      h('button', { class: 'btn ghost big', onclick: () => { el.remove(); tick(); } }, 'Continue')));
    document.getElementById('app').append(el);
  }

  // ---- choices made before the battle: the Death Guard Plague ----
  const PLAGUES = {
    skullsquirm: { name: 'Skullsquirm Blight', text: 'Their ranged attacks give your units the benefit of cover; their melee attacks are −1 to hit.', items: [{ side: 'enemy', when: 'attacking', filter: 'ranged', mods: { giveCover: true } }, { side: 'enemy', when: 'attacking', filter: 'melee', mods: { hit: -1 } }] },
    rattlejoint: { name: 'Rattlejoint Ague', text: 'Their armour save is worse by 1.', items: [{ side: 'enemy', when: 'attacked', filter: null, mods: { sv: -1 } }] },
    soulrot: { name: 'Scabrous Soulrot', text: 'Their Move, Leadership and Objective Control are worse by 1.', items: [{ side: 'enemy', when: 'status', filter: null, mods: { mv: -1, ld: -1, oc: -1 } }] },
  };
  let plagueAsked = false;
  function checkChoices() {
    if (st.status !== 'playing' || document.querySelector('.sheet-wrap, .round-pop')) return;
    if (!plagueAsked && hasContagion(me) && !st.players[me].choices?.plague) { plagueAsked = true; plagueSheet(); return; }
    if (!loadAsked && needsLoad(me)) { loadAsked = true; loadSheet(); }
  }
  function plagueSheet() {
    return new Promise(res => {
      const s = sheet('Choose your Plague', { onClose: () => { res(); setTimeout(tick, 200); } });
      s.body.append(h('div', { class: 'pad' }, h('p', { class: 'muted' }, 'It lasts the whole battle. Every Afflicted enemy unit has −1 Toughness and this effect; the app applies both.'),
        h('div', { class: 'aboxes' }, Object.entries(PLAGUES).map(([k, p]) => h('button', { class: 'abox use-box', onclick: async () => { await room.update({ [`players/${me}/choices/plague`]: k, ...log(`${nameOf(me)} chose ${p.name}.`) }); s.close(); } },
          h('div', { class: 'abox-top' }, h('b', {}, p.name)), h('div', { class: 'abox-prof' }, p.text))))));
    });
  }

  // ---- reactions: the attacker / charger waits while the other player may use a rule ----
  const reacted = new Set();
  function reactWait(tRole, ev, text) {
    if (!tRole || tRole === me) return Promise.resolve();
    const list = candidatesFor(tRole, ev);
    if (!list.length) return Promise.resolve();
    return new Promise(res => {
      let fin = false;
      const q = ask('react', { to: tRole, ev: tidy(ev), text });
      const s = sheet('Waiting for ' + nameOf(tRole), { onClose: () => { if (!fin) { fin = true; q.cancel(); res(); } } });
      s.body.append(h('div', { class: 'pad' }, h('div', { class: 'spinner' }),
        h('p', {}, `${nameOf(tRole)} can react (${list.map(c => cleanName(c.name)).join(', ')}).`),
        h('button', { class: 'btn ghost', onclick: () => s.close() }, "Don't wait")));
      q.promise.then(() => { if (!fin) { fin = true; s.el.remove(); res(); } });
    });
  }
  function reactSheet(id, q) {
    const list = candidatesFor(me, q.ev);
    let answered = false;
    const answer = () => { if (answered) return; answered = true; room.update({ [`req/${id}/answer`]: true }); };
    const s = sheet('React?', { onClose: answer });
    s.body.append(h('div', { class: 'pad' },
      h('div', { class: 'def-from' }, evText(q.ev, me)),
      h('p', { class: 'muted' }, `${nameOf(q.from)} is waiting. You can use one of these now:`),
      h('div', { class: 'aboxes' }, list.map(c => h('button', { class: 'abox use-box alert-box', onclick: async () => { s.el.remove(); await resolveCandidate(c, q.ev); answer(); } },
        h('div', { class: 'abox-top' }, h('b', {}, cleanName(c.name)), h('span', { class: 'cnt' }, c.kind === 'strat' ? c.cp + 'CP' : '')),
        h('div', { class: 'abox-prof' }, c.member), conditionsOf(c.kind === 'strat' ? stratParts(c.text).target : c.text).slice(0, 2).map(x => h('div', { class: 'abox-prof' }, x))))),
      h('button', { class: 'btn big', style: { marginTop: '10px' }, onclick: () => { s.close(); } }, 'No reaction — continue')));
    return s;
  }

  // ---- fall back (start of your Movement phase, for engaged units) ----
  const fallbackPrompts = () => Object.fromEntries(unitList(me).filter(u => aliveIn(me, u.uid) && engagedNow(me, u)).map(u => [`prompts/${me}/f${u.uid}${Date.now().toString(36)}`,
    tidy({ kind: 'fallback', name: 'Fall back?', src: u.uid, member: '', text: '', key: 'fallback|' + u.uid + '|' + st.turn.round, evText: `${u.name} is engaged at the start of your Movement phase`, ev: { kind: 'phase', at: 'start', phase: 'movement', active: me }, t: Date.now() })]));
  function fallbackSheet(u, onDone) {
    const s = sheet('Fall back? · ' + u.name);
    const cur = unitState(me, u.uid);
    const foes = (cur.engagedWith || []).filter(f => aliveIn(f.role, f.uid)).map(f => findUnit(f.role, f.uid)?.name).filter(Boolean);
    const go = async mode => { s.el.remove(); await onDone?.(); if (mode) fallBack(u, mode); };
    s.body.append(h('div', { class: 'pad' },
      h('div', { class: 'def-from' }, h('b', {}, u.name), ' is engaged', foes.length ? ' with ' + foes.join(', ') : '', '.'),
      h('div', { class: 'fx-box' }, h('div', { class: 'fx-title' }, 'IF IT FALLS BACK'),
        h('ul', { class: 'conds' }, h('li', {}, 'It moves up to its Move characteristic and must end unengaged.'), h('li', {}, 'Until the end of the turn it cannot shoot, declare a charge or start an action — unless one of your rules says otherwise.'), h('li', {}, 'The enemy units it leaves stop being engaged with it.'))),
      cur.shock ? h('p', { class: 'banner shock' }, 'This unit is Battle-shocked, so it can only make a Desperate Escape.')
        : h('button', { class: 'btn big', onclick: () => go('Ordered Retreat') }, 'Ordered Retreat'),
      h('button', { class: 'btn big' + (cur.shock ? '' : ' ghost'), onclick: () => go('Desperate Escape') }, 'Desperate Escape'), h('p', { class: 'muted' }, `One hazard roll per model${cur.shock ? '' : ', then a Battle-shock test'}. Models can move through enemy models.`),
      h('button', { class: 'btn ghost big', onclick: () => go(null) }, 'Stay and fight')));
  }
  async function fallBack(u, mode) {
    const cur = unitState(me, u.uid);
    const upd = { ...putUnit(me, u.uid, { ...cur, move: 'fellback', engaged: false, engagedWith: [] }), ...releaseFoes(u) };
    await room.update({ ...upd, ...emitPrompts({ kind: 'move', role: me, uid: u.uid, name: u.name, move: 'fellback' }), ...log(`${u.name} fell back (${mode}).`) });
    toast(`${u.name} fell back — it can't shoot or charge this turn`, 3000);
    if (mode === 'Desperate Escape') {
      await hazardRolls(u, 'Desperate Escape');
      if (aliveIn(me, u.uid) && !isShocked(me, u.uid)) shockSheet(u, { reason: 'Desperate Escape' });
    }
  }
  /** A unit that boosts Reanimation Protocols moved: who is near it has to be asked again. */
  const forgetBoosts = u => Object.fromEntries(liveEffects().filter(([, e]) => e.aura && e.src === u.uid && reanimationBoost({ name: '', desc: e.text || '' })).map(([id]) => [`effects/${id}`, null]));
  async function setMove(u, k) {
    const s = unitState(me, u.uid);
    if (k === 'fellback' && s.engaged) return fallbackSheet(u, null);
    if (s.arrived && phase() === 'movement' && ['moved', 'advanced'].includes(k) && !await confirmBox(`${u.name} arrived from reserves this turn, so it can’t move again. Move anyway (only if a rule allows it)?`, 'Move anyway')) return;
    const ev = ['moved', 'advanced', 'fellback'].includes(k) && s.move !== k ? emitPrompts({ kind: 'move', role: me, uid: u.uid, name: u.name, move: k }) : {};
    await room.update({ ...putUnit(me, u.uid, { ...s, move: k }), ...(k !== 'stationary' && s.move !== k ? forgetBoosts(u) : {}), ...ev });
  }

  // ---- charge phase: one unit at a time, target, distance, 2D6 ----
  const addFoe = (list, role, uid) => [...(list || []).filter(x => !(x.role === role && x.uid === uid)), { role, uid }];
  function chargeFlow() {
    const sh = sheet('Charge phase', { full: true });
    const listView = () => {
      const why = u => {
        const s = unitState(me, u.uid);
        if (samePhase(s.chargeTry)) return 'Already declared a charge this phase';
        if (engagedNow(me, u)) return 'Engaged';
        if (s.move === 'advanced') return 'Advanced this turn';
        if (s.noCharge && s.noCharge.round === st.turn.round && s.noCharge.active === me) return 'Disembarked this turn';
        if (s.move === 'fellback') return 'Fell back this turn';
        return '';
      };
      const mine = unitList(me).filter(u => aliveIn(me, u.uid));
      clear(sh.body).append(h('div', { class: 'pad' },
        h('p', { class: 'muted' }, 'Choose one unit to charge with. It must be within 12" of an enemy unit.'),
        h('div', { class: 'list' }, mine.map(u => { const w = why(u); return h('button', { class: 'list-item' + (w ? ' dim' : ''), onclick: () => (w ? confirmBox(`${u.name}: ${w}. Charge anyway (only if a rule allows it)?`, 'Charge anyway').then(ok => ok && targetView(u)) : targetView(u)) },
          h('div', { class: 'li-badge' }, avatar(u.data.name, photoOf(membersOf(u)[0]))), h('div', { class: 'li-main' }, h('b', {}, mk(u), u.name), w ? h('small', {}, w) : h('small', { class: 'hl' }, 'Can charge'))); })),
        h('button', { class: 'btn ghost big', style: { marginTop: '10px' }, onclick: () => sh.close() }, 'Done charging')));
    };
    const targetView = u => {
      clear(sh.body).append(h('div', { class: 'pad' },
        h('p', {}, h('b', {}, u.name), ' charges… choose the charge target:'),
        h('div', { class: 'list' }, [opp, ...opps().filter(r => r !== opp)].flatMap(r => [opps().length > 1 ? h('div', { class: 'group-title' }, nameOf(r)) : null,
          ...unitList(r).filter(t => aliveIn(r, t.uid)).map(t => h('button', { class: 'list-item', onclick: () => rollView(u, { ...t, _role: r }) },
            h('div', { class: 'li-badge theirs' }, avatar(t.data.name, photoOf(membersOf(t)[0]))), h('div', { class: 'li-main' }, h('b', {}, mk(t), t.name))))])),
        h('button', { class: 'btn ghost', onclick: listView }, '‹ Back')));
    };
    const rollView = async (u, t) => {
      const ev = { kind: 'chargeDeclare', role: me, uid: u.uid, name: u.name, targetRole: t._role, targetUid: t.uid, targetName: t.name };
      await room.update({ ...putUnit(me, u.uid, { ...unitState(me, u.uid), chargeTry: stamp() }), ...log(`${u.name} declares a charge against ${t.name}.`) });
      for (const r of opps()) await reactWait(r, ev, `${u.name} declared a charge against ${t.name}`);
      let dist = Math.min(12, Math.max(2, view.charge || 7));
      const distOut = h('b', {}, dist + '"');
      const host = h('div');
      clear(sh.body).append(h('div', { class: 'pad' },
        h('div', { class: 'atk-line' }, h('span', { class: 'atk-k' }, 'CHARGER'), u.name, h('span', { class: 'atk-k theirs', style: { marginLeft: '8px' } }, 'TARGET'), t.name),
        h('div', { class: 'dist' }, h('div', { class: 'dist-top' }, h('span', {}, 'Distance needed to get engaged'), distOut),
          h('input', { type: 'range', min: 1, max: 12, value: dist, oninput: e => { dist = view.charge = +e.target.value; distOut.textContent = dist + '"'; } })),
        h('div', { class: 'roll-call' }, h('span', {}, 'Roll '), h('span', { class: 'big-n' }, '2D6'), h('span', {}, ' and tap both dice')),
        host));
      rollEntry(host, { n: 2, all: true, success: () => true, command: commandFor(me), tally: c => `Charge roll: ${c.reduce((a, k, f) => a + k * f, 0)}" · need ${dist}"`, confirm: () => 'Charge' })
        .then(c => result(u, t, c.reduce((a, k, f) => a + k * f, 0), dist));
    };
    const result = async (u, t, total, dist) => {
      const ok = total >= dist;
      if (ok) {
        const a = unitState(me, u.uid), b = unitState(t._role, t.uid);
        await room.update({
          ...putUnit(me, u.uid, { ...a, engaged: true, move: 'charged', engagedWith: addFoe(a.engagedWith, t._role, t.uid) }),
          ...putUnit(t._role, t.uid, { ...b, engaged: true, engagedWith: addFoe(b.engagedWith, me, u.uid) }),
          ...emitPrompts({ kind: 'charge', role: me, uid: u.uid, name: u.name, targetRole: t._role, targetUid: t.uid, targetName: t.name }),
          ...log(`${u.name} charged ${t.name}: rolled ${total}" (needed ${dist}") — they are engaged.`) });
      } else await room.update(log(`${u.name} failed its charge against ${t.name} (rolled ${total}", needed ${dist}").`));
      clear(sh.body).append(h('div', { class: 'pad' },
        h('div', { class: 'res-big' }, h('div', {}, h('b', {}, total + '"'), h('small', {}, 'rolled')), h('div', {}, h('b', {}, dist + '"'), h('small', {}, 'needed'))),
        h('p', { class: ok ? 'banner ok' : 'banner' }, ok ? `Charge successful! ${u.name} is engaged with ${t.name} and fights first this turn.` : 'Charge failed — the unit does not move.'),
        h('button', { class: 'btn big', onclick: listView }, 'Charge with another unit'),
        h('button', { class: 'btn ghost big', onclick: () => sh.close() }, 'Done charging')));
    };
    listView();
  }

  // ---- fight phase: players alternate choosing units; units that charged fight first ----
  const fightsFirst = (R, u) => unitState(R, u.uid)?.move === 'charged' || membersOf(u).some(m => m.data.abilities.some(a => /^fights first$/i.test(a.name)));
  const canFight = (R, u, done, step) => aliveIn(R, u.uid) && engagedNow(R, u) && !done?.[R]?.[u.uid] && (step !== 'ff' || fightsFirst(R, u));
  function nextFight(after, done) {
    const order = roles(), n = order.length;
    const start = after ? order.indexOf(after) + 1 : order.indexOf(st.turn.active);
    for (const step of ['ff', 'rest']) for (let k = 0; k < n; k++) {
      const r = order[(start + k) % n];
      if (unitList(r).some(u => canFight(r, u, done, step))) return { step, picker: r, over: false };
    }
    return { step: 'rest', picker: null, over: true };
  }
  const initFight = () => ({ seq: 1, done: {}, last: null, ...nextFight(null, {}) });
  let shownFight = '', fightRefresh = null;
  function checkFight() {
    const f = st?.fight;
    if (phase() !== 'fight' || !f || f.over || f.picker !== me) return;
    const key = `${st.turn.round}|${st.turn.active}|${f.seq}`;
    if (key === shownFight) return;
    shownFight = key;
    if (!document.querySelector('.sheet-wrap')) fightPicker();
    else toast('Your turn to choose a unit to fight', 3000);
  }
  function fightPicker() {
    const f = st.fight || {};
    const list = unitList(me).filter(u => canFight(me, u, f.done, f.step));
    const last = f.last && findUnit(f.last.role, f.last.uid);
    const vsLast = u => !!f.last && (unitState(me, u.uid).engagedWith || []).some(x => x.role === f.last.role && x.uid === f.last.uid);
    list.sort((a, b) => vsLast(b) - vsLast(a));
    const s = sheet(f.step === 'ff' ? 'Fights First: choose a unit' : 'Fight: choose a unit');
    const foeNames = u => (unitState(me, u.uid).engagedWith || []).filter(x => aliveIn(x.role, x.uid)).map(x => findUnit(x.role, x.uid)?.name).filter(Boolean).join(', ');
    // a unit that has started its attacks has to finish them first
    const started = list.find(u => unitState(me, u.uid).struck?.length);
    const whyNot = u => (f.done?.[me]?.[u.uid] ? 'Has already fought' : !engagedNow(me, u) ? 'Not engaged' : started && started !== u ? `${started.name} is still fighting` : !list.includes(u) ? 'Fights after the Fights First units' : '');
    const all = [...list, ...unitList(me).filter(u => aliveIn(me, u.uid) && !list.includes(u))];
    s.body.append(h('div', { class: 'pad' },
      h('p', { class: 'muted' }, last ? `${f.last.role === me ? 'Your' : nameOf(f.last.role) + "'s"} ${last.name} just fought. Your pick: one unit, which fights once with all its melee weapons.` : 'Players take turns choosing one engaged unit to fight, starting with the player whose turn it is. Units that charged this turn fight first.'),
      !list.length ? h('p', {}, 'None of your units can fight now.') : null,
      h('div', { class: 'list' }, all.map(u => { const no = whyNot(u); return h('button', { class: 'list-item' + (no ? ' out' : vsLast(u) || started === u ? ' hot' : ''), disabled: no ? true : null, onclick: () => { s.close(); started === u ? fightSheet(u) : beforeFight(u); } },
        h('div', { class: 'li-badge' }, avatar(u.data.name, photoOf(membersOf(u)[0]))),
        h('div', { class: 'li-main' }, h('b', {}, mk(u), u.name), no ? h('small', { class: 'why' }, no) : h('small', {}, (fightsFirst(me, u) ? 'FIGHTS FIRST · ' : '') + (foeNames(u) ? 'vs ' + foeNames(u) : 'engaged')))); })),
      !list.length ? h('button', { class: 'btn big', onclick: () => { s.close(); passFight(); } }, 'Pass') : null));
  }
  async function passFight() {
    const f = st.fight || {};
    const nx = nextFight(me, f.done || {});
    await room.update({ fight: tidy({ ...f, ...nx, seq: (f.seq || 0) + 1 }) });
  }
  function beforeFight(u) {
    const ev = { kind: 'selFight', role: me, uid: u.uid, name: u.name };
    const cands = candidatesFor(me, ev);
    // fight-phase stratagems that can target this unit now
    const now = (armies[me]?.strats || []).filter(x => !cands.some(c => c.stratId === (x.id || x.name)) && !/^COMMAND RE-?ROLL$/i.test(x.name) && stratEligible(x) && /fight/i.test(x.phase || '')
      && !stratTriggers(x).some(t => t.kind !== 'phase') && !stratBlocked(x, u) && (() => { const tg = stratTargets(stratParts(x.desc).target); return tg.friendly && membersOf(u).some(m => matchesKeywords(m.data, tg.friendly)); })());
    if (!cands.length && !now.length) return fightSheet(u);
    const s = sheet('Before ' + u.name + ' fights');
    s.body.append(h('div', { class: 'pad' },
      h('p', { class: 'muted' }, 'You can use these now. Then tap Fight.'),
      h('div', { class: 'aboxes' }, [...cands.map(c => h('button', { class: 'abox use-box alert-box', onclick: () => resolveCandidate(c, ev) },
        h('div', { class: 'abox-top' }, h('b', {}, cleanName(c.name)), h('span', { class: 'cnt' }, c.kind === 'strat' ? c.cp + 'CP' : '')), h('div', { class: 'abox-prof' }, c.member))),
      ...now.map(x => h('button', { class: 'abox strat-box', onclick: () => useStrat(x, u) }, h('div', { class: 'abox-top' }, h('b', {}, x.name), h('span', { class: 'cnt' }, x.cp + 'CP')), h('div', { class: 'abox-prof' }, plainT(stratParts(x.desc).effect).slice(0, 110))))]),
      h('button', { class: 'btn big', style: { marginTop: '10px' }, onclick: () => { s.close(); fightSheet(u); } }, '⚔ Fight')));
  }
  function fightSheet(u) {
    const sh = sheet('⚔ ' + u.name, { full: true, onClose: () => { fightRefresh = null; } });
    const finish = async () => {
      sh.close();
      const f = st.fight || {};
      const done = { ...(f.done || {}), [me]: { ...((f.done || {})[me] || {}), [u.uid]: true } };
      const nx = nextFight(me, done);
      await room.update({ fight: tidy({ ...f, ...nx, done, seq: (f.seq || 0) + 1, last: { role: me, uid: u.uid } }), ...emitPrompts({ kind: 'fought', role: me, uid: u.uid, name: u.name }), ...log(`${u.name} has fought.`) });
      toast(nx.over ? 'All fights resolved' : `${nx.picker === me ? 'You choose' : nameOf(nx.picker) + ' chooses'} the next unit`, 3000);
    };
    const draw = () => {
      const s = unitState(me, u.uid);
      if (!s) return;
      const mem = membersOf(u);
      const isMV = mem.some(x => defence(x.data).isMV);
      const left = mem.map((x, mi) => wargearLeft(x.data, x.size, x.wargear, s.models.filter(m => (m.m ?? 0) === mi && m.w > 0), s.lost?.[mi] || {}));
      const foes = (s.engagedWith || []).filter(f => aliveIn(f.role, f.uid));
      const boxes = mem.flatMap((x, mi) => x.data.weapons.filter(w => w.type === 'Melee' && (left[mi][w.name] ?? 0) > 0).map(w => {
        const key = `${mi}:${w.name}`, count = left[mi][w.name], used = (s.struck || []).includes(key);
        const extra = { key, count, isMV, by: mem.length > 1 ? x.name : '', foes };
        return h('button', { class: 'abox' + (used ? ' off' : ''), onclick: () => {
          if (used) return toast('This weapon has already made its attacks');
          if (w.profiles.length === 1) return targetPicker(u, w, w.profiles[0], extra);
          const s2 = sheet('Choose profile: ' + w.name);
          s2.body.append(h('div', { class: 'aboxes pad' }, w.profiles.map(p => h('button', { class: 'abox', onclick: () => { s2.close(); targetPicker(u, w, p, extra); } }, h('b', {}, p.name), h('div', { class: 'abox-prof' }, `A${p.A} · ${p.BS}+ · S${p.S} · AP${p.AP} · D${p.D}`)))));
        } },
          h('div', { class: 'abox-top' }, h('b', {}, w.name, mem.length > 1 ? h('small', { class: 'by' }, ' · ' + x.name) : null), h('span', { class: 'cnt' }, '×' + count)),
          w.profiles.map(p => h('div', { class: 'abox-prof' }, `${w.profiles.length > 1 ? p.name + ': ' : ''}A${p.A} · ${p.BS}+ · S${p.S} · AP${p.AP} · D${p.D}`, p.kw ? h('div', { class: 'wkw' }, '[' + p.kw.toUpperCase() + ']') : null)),
          used ? h('div', { class: 'why' }, 'Attacks made') : null);
      }));
      clear(sh.body).append(h('div', { class: 'pad' },
        h('div', { class: 'def-from' }, foes.length ? ['Engaged with ', h('b', {}, foes.map(f => findUnit(f.role, f.uid)?.name).join(', '))] : 'Engaged'),
        h('p', { class: 'muted' }, 'Pile in: each model can move up to 3" closer to the nearest enemy. Then make attacks with each melee weapon:'),
        boxes.length ? h('div', { class: 'aboxes' }, boxes) : h('p', { class: 'muted' }, 'No melee weapons left.'),
        h('p', { class: 'muted' }, 'Consolidate: afterwards each model can move up to 3".'),
        h('button', { class: 'btn big', style: { marginTop: '10px' }, onclick: finish }, 'Done fighting')));
    };
    fightRefresh = draw;
    draw();
  }

  // ---- phases: end-of-phase reactions, then the next phase starts ----
  let advancing = false;
  async function closePhase(then) {
    const ld = roles().filter(needsLoad);
    if (ld.length && !await confirmBox(`${ld.map(r => (r === me ? 'You are' : nameOf(r) + ' is')).join(' and ')} not done setting up transports and reserves. Move on anyway?`, 'Move on')) return;
    if (phase() === 'movement' && lateUnits(me).length && !await confirmBox(`${lateUnits(me).map(u => u.name).join(', ')} still in reserves. Units that have not arrived by the end of battle round 3 are destroyed, and this is your last Movement phase before that. Move on anyway?`, 'Move on')) return;
    if (shockPending().length) return shockStepSheet(() => closePhase(then));
    const upd = emitPrompts({ kind: 'phase', at: 'end', phase: phase(), active: me }, { endOf: true });
    if (!Object.keys(upd).length) return then === 'end' ? finishTurn() : advancePhase();
    await room.update({ ...upd, 'turn/closing': then });
  }
  function checkClosing() {
    if (!myTurn() || !st.turn.closing || advancing || endPrompts().length) return;
    if (st.turn.closing === 'end') finishTurn(); else advancePhase();
  }
  async function advancePhase(to) {
    to = to || nextPhase()?.[0];
    if (!to || advancing) return;
    advancing = true;
    try {
      const ev = { kind: 'phase', at: 'start', phase: to, active: me };
      await room.update({ ...pruneAllPrompts(), 'turn/phase': to, 'turn/closing': null, fight: to === 'fight' ? tidy(initFight()) : null,
        ...emitPrompts(ev), ...(to === 'movement' ? fallbackPrompts() : {}) });
    } finally { advancing = false; }
    if (to === 'charge') setTimeout(chargeFlow, 250);
  }

  // ---- events from attacks: targeted (reactions), shot, destroyed ----
  const shotOnce = new Set();
  function attackEvents(tr, target, before, after, unit, weapon) {
    const upd = {};
    if (weapon.type !== 'Melee' && phase() === 'shooting') {
      const k = `${st.turn.round}|${st.turn.active}|${unit.uid}`;
      if (!shotOnce.has(k)) { shotOnce.add(k); Object.assign(upd, emitPrompts({ kind: 'shot', role: me, uid: unit.uid, name: unit.name })); }
    }
    const gone = before.some(m => m.w > 0) && !after.some(m => m.w > 0);
    const models = after.map((m, i) => ({ m, i })).filter(({ m, i }) => before[i]?.w > 0 && m.w <= 0 && isCharModel(target, m)).map(({ m, i }) => ({ uid: target.uid, i, name: m.name }));
    if (gone || models.length) Object.assign(upd, emitPrompts({ kind: 'destroyed', role: tr, uid: target.uid, name: target.name, gone, models, by: { role: me, uid: unit.uid, name: unit.name } }));
    return upd;
  }

  /** After every change: pop-ups that belong to the current moment of the game. */
  function tick() {
    if (closed || !st?.turn) return;
    if (st.status === 'playing') { checkRound(); checkChoices(); }
    checkWrecks(); checkNewPrompts(); checkShockStep(); checkFight();
    fightRefresh && fightRefresh();
  }
  const unsub = room.subscribe(s => { st = s; parse(); syncOpp(); render(); refreshOpenSheet(); handleRequests(); if (st?.turn) { pruneEffects(); checkClosing(); setTimeout(tick, 150); } setTimeout(checkSpecialLosses, 300); });
  setCleanup(() => { closed = true; unsub && unsub(); room.close(); });
}
