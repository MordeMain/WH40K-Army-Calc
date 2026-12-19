import { h, clear, sheet, toast, confirmBox, datasheet, stratCard, stepper, initials, statBoxes, dicePad } from './ui.js';
import { loadIndex, loadFaction } from './data.js';
import { getArmies, getPrefs, setPrefs } from './store.js';
import { openRoom, newCode, online } from './sync.js';
import { buildUnitModels, canUse, activeAbilities, defence, unitDefence, membersOf, splitsOnBodyguardDeath, warlordStatus, warlordGivesCP, wargearItems } from './rules.js';
import { attackWizard } from './attack.js';
import { getPhoto, avatar } from './photos.js';

const PHASES = [['command', 'Command'], ['movement', 'Move'], ['shooting', 'Shoot'], ['charge', 'Charge'], ['fight', 'Fight']];
const MOVES = [['stationary', 'Stationary'], ['moved', 'Moved'], ['advanced', 'Advanced'], ['fellback', 'Fell back'], ['charged', 'Charged']];
const other = r => (r === 'host' ? 'guest' : 'host');
const SESSION = 'wh40k.game';

export async function playScreen({ shell, setCleanup }) {
  const saved = JSON.parse(sessionStorage.getItem(SESSION) || 'null');
  if (saved) return gameScreen(saved.code, saved.role, { shell, setCleanup });
  const main = shell('Play', { back: '#/' });
  const armies = getArmies();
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
    s.body.append(h('div', { class: 'pad' },
      h('div', { class: 'field' }, h('label', {}, 'Player name'), nameIn),
      h('button', { class: 'btn big', onclick: async () => { setPrefs({ player: nameIn.value.trim() }); s.close(); await host(army, nameIn.value.trim() || 'Player 1'); } }, 'Create game'),
      h('div', { class: 'or' }, 'or join your opponent'),
      h('div', { class: 'row gap' }, codeIn, h('button', { class: 'btn', onclick: async () => { setPrefs({ player: nameIn.value.trim() }); const c = codeIn.value.trim().toUpperCase(); if (c.length !== 4) return toast('Enter the 4-letter code'); s.close(); await join(army, nameIn.value.trim() || 'Player 2', c); } }, 'Join'))));
  }

  async function host(army, name) {
    const code = newCode();
    const room = await openRoom(code);
    const snap = await snapshot(army);
    await room.set({
      created: Date.now(), status: 'waiting',
      players: { host: { name, army: JSON.stringify(snap), cp: 0 } },
      turn: { active: 'host', round: 1, phase: 'command', first: 'host' },
      units: { host: initUnits(snap) },
    });
    room.close();
    sessionStorage.setItem(SESSION, JSON.stringify({ code, role: 'host' }));
    gameScreen(code, 'host', { shell, setCleanup });
  }

  async function join(army, name, code) {
    const room = await openRoom(code);
    const st = await room.get();
    if (!st) { room.close(); return toast('No game with code ' + code); }
    if (st.players?.guest) { room.close(); return toast('That game already has two players'); }
    const snap = await snapshot(army);
    await room.update({
      'players/guest': { name, army: JSON.stringify(snap), cp: 1 + (hasCPWarlord(snap) ? 1 : 0) },
      'players/host/cp': 1 + (hasCPWarlord(JSON.parse(st.players.host.army)) ? 1 : 0),
      'units/guest': initUnits(snap),
      status: 'playing',
      ['log/' + Date.now()]: { t: Date.now(), text: `${name} joined. Battle round 1 — both players gain 1CP.` },
    });
    room.close();
    sessionStorage.setItem(SESSION, JSON.stringify({ code, role: 'guest' }));
    gameScreen(code, 'guest', { shell, setCleanup });
  }
}

// "At the start of the battle round, if a model with this ability is your WARLORD, gain 1CP."
const hasCPWarlord = snap => snap.units.some(u => membersOf(u).some(m => m.warlordCP));

async function snapshot(army) {
  const f = await loadFaction(army.factionId);
  const idx = await loadIndex();
  const dets = f.detachments.filter(d => army.detachmentIds.includes(d.id));
  return {
    name: army.name, factionId: army.factionId, factionName: army.factionName,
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
    return data && { uid: au.uid, name: au.nick ? `${au.nick} (${au.name})` : au.name, photo: getPhoto(data.id), warlord: au.uid === army.warlordUid, warlordCP: au.uid === army.warlordUid && warlordGivesCP(data), role, size: au.size, wargear: au.wargear || {}, enhancement: enh ? { name: enh.name, desc: enh.desc } : null, data };
  };
  const uids = new Set(army.units.map(u => u.uid));
  const out = [];
  for (const au of army.units) {
    if (au.attachedTo && uids.has(au.attachedTo)) continue;
    const bg = member(au, 'bodyguard');
    if (!bg) continue;
    const kids = army.units.filter(x => x.attachedTo === au.uid).map(x => member(x, f.units.find(d => d.id === x.unitId)?.support ? 'support' : 'leader')).filter(Boolean);
    const members = [bg, ...kids];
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
  let st = null, armies = {}, units = {};
  let view = { dist: 12 };

  function parse() {
    if (!st) return;
    for (const r of ['host', 'guest']) {
      const p = st.players?.[r];
      if (p?.army && (!armies[r] || armies[r]._raw !== p.army)) { armies[r] = JSON.parse(p.army); armies[r]._raw = p.army; }
      units[r] = {};
      for (const [k, v] of Object.entries(st.units?.[r] || {})) units[r][k] = JSON.parse(v);
    }
  }
  const me = role, opp = other(role);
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
    return (armies[r]?.units || []).flatMap(pu => {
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
      fired: keys(ns.fired, i), struck: keys(ns.struck, i), oneShot: keys(ns.oneShot, i) });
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
    for (const [id, q] of Object.entries(reqs)) if (q.to === me && q.answer == null && !shownReqs.has(id)) shownReqs.set(id, defenderRoll(id, q));
  }
  function defenderRoll(id, q) {
    const save = q.kind === 'save';
    const s = sheet(save ? 'Roll your saves' : 'Roll Feel No Pain');
    const fails = f => (save ? f < q.need || f === 1 : f >= q.need);
    const out = h('div', { class: 'tally' });
    const pad = dicePad({ selectable: fails, label: f => (save ? (fails(f) ? 'fail' : 'saved') : (fails(f) ? 'ignored' : 'lost')), onChange: () => upd() });
    const btn = h('button', { class: 'btn big', onclick: () => { room.update({ [`req/${id}/answer`]: pad.total() }); s.close(); shownReqs.delete(id); toast('Sent to your opponent'); } });
    const upd = () => { out.textContent = save ? `Failed saves: ${pad.total()} of ${q.n}` : `Wounds ignored: ${pad.total()} of ${q.n}`; btn.textContent = save ? `Done — ${pad.total()} failed` : `Done — ${pad.total()} ignored`; };
    upd();
    s.body.append(h('div', { class: 'pad' },
      h('div', { class: 'def-from' }, h('b', {}, q.attacker), ` attacks your `, h('b', {}, q.target), q.weapon ? ` with ${q.weapon}` : ''),
      h('div', { class: 'roll-call' }, h('span', {}, 'Roll '), h('span', { class: 'big-n' }, q.n), h('span', {}, save ? ' dice · save on ' : ' dice · ignore on '), h('span', { class: 'big-n' }, q.need + '+')),
      (q.notes || []).map(n => h('p', { class: 'muted' }, n)),
      q.banner ? h('p', { class: 'banner' }, q.banner) : null,
      h('p', { class: 'muted' }, save ? 'Tap the dice that FAILED (hold to remove one). Saved dice are greyed out.' : 'Tap the dice that PASSED (hold to remove one).'),
      pad.el, out, btn));
    return s;
  }

  async function endGame() {
    if (!await confirmBox('End this game for both players and go back to the main page?', 'End game')) return;
    await room.update({ status: 'ended', endedBy: st.players[me]?.name || 'A player' });
    setTimeout(() => room.set(null), 4000);   // remove the room once the other phone has seen it
  }

  function leave() {
    sessionStorage.removeItem(SESSION);
    location.hash = '#/';
  }

  function render() {
    if (!st) {
      clear(app).append(h('div', { class: 'waiting' }, h('p', {}, 'This game no longer exists.'), h('button', { class: 'btn', onclick: leave }, 'Back home')));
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
      h('div', { class: 'muted' }, 'Waiting for your opponent…'),
      h('div', { class: 'big-code' }, code),
      h('p', { class: 'muted' }, 'Tell your opponent to open Play, choose their army and join with this code.'),
      !online ? h('p', { class: 'banner' }, 'Test mode: open this app in another tab and join with the code.') : null,
      h('div', { class: 'muted' }, 'Your army: ' + (armies[me]?.name || '')),
      h('button', { class: 'btn ghost', onclick: async () => { if (await confirmBox('Cancel this game?', 'Cancel game')) { await room.set(null); leave(); } } }, 'Cancel')));
  }

  function unitTile(r, u) {
    const s = unitState(r, u.uid) || { models: [] };
    const alive = s.models.filter(m => m.w > 0);
    const totalW = s.models.reduce((a, m) => a + m.W, 0), leftW = s.models.reduce((a, m) => a + Math.max(0, m.w), 0);
    const dead = !alive.length;
    const flags = [];
    if (s.engaged) flags.push(h('span', { class: 'flag eng' }, 'ENG'));
    if (s.fired?.length) flags.push(h('span', { class: 'flag' }, 'SHOT'));
    if (s.struck?.length) flags.push(h('span', { class: 'flag' }, 'FOUGHT'));
    if (s.move && s.move !== 'stationary') flags.push(h('span', { class: 'flag mv' }, MOVES.find(m => m[0] === s.move)?.[1].toUpperCase()));
    const mem = membersOf(u);
    const leaders = mem.slice(1);
    return h('button', { class: 'tile' + (dead ? ' dead' : '') + (leaders.length ? ' attached' : ''), onclick: () => (r === me ? myUnitSheet(u) : enemyUnitSheet(u)) },
      h('div', { class: 'tile-badge ' + (r === me ? 'mine' : 'theirs') }, avatar(u.data.name, photoOf(mem[0]))),
      h('div', { class: 'tile-name' }, mem[0].name),
      mem.some(m => m.warlord) ? h('span', { class: 'tile-wl', title: 'Warlord' }, '♛') : null,
      leaders.length ? h('div', { class: 'tile-lead' }, '★ ' + leaders.map(l => l.name).join(', ')) : null,
      h('div', { class: 'tile-models' }, dead ? 'DESTROYED' : `${alive.length}/${s.models.length} · ${leftW}W`),
      h('div', { class: 'wbar' }, h('span', { style: { width: (totalW ? (100 * leftW / totalW) : 0) + '%' } })),
      h('div', { class: 'flags' }, flags));
  }

  function renderGame() {
    const myA = armies[me], opA = armies[opp];
    const t = st.turn;
    clear(app).append(h('div', { class: 'game' },
      h('section', { class: 'half mine' },
        h('div', { class: 'half-head' }, h('b', {}, (st.players[me]?.name || 'You') + ' · ' + (myA?.factionName || '')), h('span', { class: 'cp-pill' }, cp(me) + ' CP')),
        h('div', { class: 'tiles' }, unitList(me).map(u => unitTile(me, u)))),
      h('div', { class: 'midbar' },
        h('div', { class: 'phases' }, PHASES.map(([k, l]) => h('button', {
          class: 'ph' + (t.phase === k ? ' on' : ''), disabled: !myTurn() ? true : null,
          onclick: () => room.update({ 'turn/phase': k }),
        }, l))),
        h('div', { class: 'mid-row' },
          h('button', { class: 'btn strat-btn', onclick: stratSheet }, '✦ Stratagems', h('span', { class: 'cp-badge' }, cp(me) + 'CP')),
          h('div', { class: 'turn-info' }, h('div', { class: 'round' }, 'ROUND ' + t.round), h('div', { class: myTurn() ? 'yt' : 'ot' }, myTurn() ? 'YOUR TURN' : 'OPPONENT\'S TURN')),
          !myTurn() ? h('button', { class: 'btn ghost end-btn', onclick: gameMenu }, '⋯ Menu')
            : nextPhase() ? h('button', { class: 'btn end-btn next', onclick: () => room.update({ 'turn/phase': nextPhase()[0] }) }, h('span', {}, 'NEXT PHASE'), h('small', {}, '→ ' + nextPhase()[1]))
            : h('button', { class: 'btn end-btn', onclick: endTurn }, 'END TURN')),
        myTurn() ? h('button', { class: 'menu-link', onclick: gameMenu }, 'Game menu · log · CP') : null),
      h('section', { class: 'half theirs' },
        h('div', { class: 'half-head' }, h('b', {}, (st.players[opp]?.name || 'Opponent') + ' · ' + (opA?.factionName || '')), h('span', { class: 'cp-pill' }, cp(opp) + ' CP')),
        h('div', { class: 'tiles' }, unitList(opp).map(u => unitTile(opp, u))))));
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
    const next = opp;
    let round = st.turn.round;
    if (next === (st.turn.first || 'host')) round++;
    const newRound = round !== st.turn.round;
    const bonus = r => (newRound && warlordCPAlive(r) ? 1 : 0);
    const wlNote = ['host', 'guest'].filter(r => bonus(r)).map(r => `${st.players[r].name} +1CP (Warlord)`).join(', ');
    const upd = {
      'turn/active': next, 'turn/phase': 'command', 'turn/round': round,
      'players/host/cp': cp('host') + 1 + bonus('host'), 'players/guest/cp': cp('guest') + 1 + bonus('guest'),
      ...log(`${st.players[me].name} ended their turn. ${newRound ? 'Battle round ' + round + '. ' : ''}${st.players[next].name}'s turn — both players gain 1CP.${wlNote ? ' ' + wlNote + '.' : ''}`),
    };
    for (const r of ['host', 'guest']) for (const [uid, s] of Object.entries(units[r] || {})) {
      Object.assign(upd, putUnit(r, uid, { ...s, fired: [], struck: [], move: 'stationary' }));
    }
    await room.update(upd);
    if (round > 5) toast('Battle round 5 is over — the battle ends!');
  }

  function gameMenu() {
    const s = sheet('Game ' + code, { full: true });
    const logs = Object.values(st.log || {}).sort((a, b) => b.t - a.t);
    s.body.append(h('div', { class: 'pad' },
      h('button', { class: 'btn danger', style: { width: '100%', marginBottom: '6px' }, onclick: () => { s.close(); endGame(); } }, 'End game'),
      h('div', { class: 'field' }, h('label', {}, 'Your CP (manual adjust)'), stepper(cp(me), { min: 0, max: 99, onChange: v => room.update({ [`players/${me}/cp`]: v }) })),
      st.turn.round === 1 && st.turn.phase === 'command' ? h('button', {
        class: 'btn ghost', onclick: async () => { s.close(); await room.update({ 'turn/active': opp, 'turn/first': opp, ...log(`${st.players[opp].name} takes the first turn.`) }); },
      }, 'Opponent goes first (roll-off)') : null,
      h('div', { class: 'ds-sec' }, 'BATTLE LOG'),
      logs.length ? logs.map(l => h('div', { class: 'log' }, h('small', {}, new Date(l.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), ' ', l.text)) : h('p', { class: 'muted' }, 'Nothing yet.'),
      h('div', { class: 'ds-sec' }, 'YOUR DETACHMENT RULES'),
      (armies[me]?.detachments || []).map(d => h('div', {}, h('b', {}, d.name), d.rules.map(r => h('div', { class: 'ab' }, h('b', {}, r.name + ': '), h('span', { html: r.desc }))))),
      h('button', { class: 'btn ghost', style: { marginTop: '16px' }, onclick: async () => { if (await confirmBox('Leave this game? You can rejoin with the code ' + code + '.', 'Leave')) { s.close(); leave(); } } }, 'Leave for now (rejoin later)')));
  }

  // ---- stratagems ----
  function stratEligible(s) {
    const turnOk = /either/i.test(s.turn) || (/your turn/i.test(s.turn) && myTurn()) || (/opponent/i.test(s.turn) && !myTurn()) || !s.turn;
    const ph = phase();
    const phOk = !s.phase || /any phase/i.test(s.phase) || s.phase.toLowerCase().includes(ph === 'movement' ? 'movement' : ph);
    return turnOk && phOk;
  }
  function useStrat(s, unitName) {
    const cost = +s.cp || 0;
    if (cp(me) < cost) return toast('Not enough CP');
    room.update({ [`players/${me}/cp`]: cp(me) - cost, ...log(`${st.players[me].name} used ${s.name} (${cost}CP)${unitName ? ' on ' + unitName : ''}.`) });
    toast(`${s.name} used: −${cost}CP`);
  }
  function stratSheet() {
    const s = sheet(`Stratagems · ${cp(me)} CP`, { full: true });
    let showAll = false;
    const out = h('div', { class: 'pad' });
    const draw = () => {
      clear(out);
      const list = (armies[me]?.strats || []);
      const ok = list.filter(stratEligible), rest = list.filter(x => !stratEligible(x));
      out.append(h('div', {}, h('p', { class: 'muted' }, `${myTurn() ? 'Your' : 'Opponent\'s'} turn · ${PHASES.find(p => p[0] === phase())?.[1]} phase`),
        h('div', { class: 'ds-sec' }, `AVAILABLE NOW (${ok.length})`),
        ok.map(x => stratCard(x, { onUse: x2 => { useStrat(x2); s.close(); }, disabled: cp(me) < (+x.cp || 0) ? 'Not enough CP' : null })),
        h('button', { class: 'btn ghost', onclick: () => { showAll = !showAll; draw(); } }, showAll ? 'Hide other stratagems' : `Show other stratagems (${rest.length})`),
        showAll ? rest.map(x => stratCard(x, { onUse: x2 => { useStrat(x2); s.close(); } })) : null));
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

  function enemyUnitSheet(u) {
    const s = sheet(u.name, { full: true, onClose: () => { openSheetRefresh = null; } });
    const draw = () => {
      clear(s.body).append(
        h('div', { class: 'pad' }, h('div', { class: 'ds-sec' }, 'MODELS'), modelTracker(opp, u, true), enhancements(u)),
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
      const weaponBoxes = (type) => mem.flatMap((x, mi) => x.data.weapons.filter(w => (type === 'Melee') === (w.type === 'Melee'))
        .filter(w => (x.wargear[w.name] ?? 0) > 0)
        .map(w => {
          const count = x.wargear[w.name];
          const key = `${mi}:${w.name}`;
          const used = (type === 'Melee' ? s.struck : s.fired)?.includes(key);
          const results = w.profiles.map(p => canUse(w, p, { ...ctxBase, shot: used, fought: used, weaponKey: key }));
          const ok = results.some(r => r.ok);
          const reason = used ? (type === 'Melee' ? 'Already fought with this weapon this turn' : 'Already fired this turn') : results.find(r => !r.ok)?.reason;
          return h('button', { class: 'abox' + (ok ? '' : ' off'), onclick: () => pickProfile(u, w, results, ok ? null : reason, { key, count, isMV, by: mem.length > 1 ? x.name : '' }) },
            h('div', { class: 'abox-top' }, h('b', {}, w.name, mem.length > 1 ? h('small', { class: 'by' }, ' · ' + x.name) : null), h('span', { class: 'cnt' }, '×' + count)),
            w.profiles.map(p => h('div', { class: 'abox-prof' }, `${w.profiles.length > 1 ? p.name + ': ' : ''}${p.range === 'Melee' ? 'Melee' : p.range + '"'} · A${p.A} · ${p.BS ? p.BS + '+' : 'auto'} · S${p.S} · AP${p.AP} · D${p.D}`, p.kw ? h('div', { class: 'wkw' }, '[' + p.kw.toUpperCase() + ']') : null)),
            ok ? null : h('div', { class: 'why' }, reason));
        }));
      const unitStrats = (armies[me].strats || []).filter(x => mem.some(m => (m.data.stratagems || []).includes(x.id)) || !x.detachmentId);
      const leaderAbilities = mem.slice(1).map(x => [x, x.data.abilities.filter(a => a.type !== 'Core' && a.type !== 'Faction' && a.type !== 'Wargear')]);
      const nowStrats = unitStrats.filter(stratEligible);
      clear(sh.body).append(h('div', { class: 'pad' },
        mem.length > 1 ? mem.map(x => [h('div', { class: 'member-title' }, x.name + (x.role !== 'bodyguard' ? ' · ' + x.role : '')), statBoxes(x.data.models[0] || {})]) : statBoxes(u.data.models[0] || {}),
        h('div', { class: 'ds-sec' }, 'THIS TURN'),
        h('div', { class: 'chips' }, MOVES.map(([k, l]) => h('button', { class: 'chip' + (s.move === k ? ' on' : ''), onclick: () => set({ move: k }) }, l))),
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: s.engaged, onchange: e => set({ engaged: e.target.checked }) }), h('span', {}, 'Engaged (within engagement range of an enemy)')),
        dist,
        alive ? null : h('div', { class: 'banner' }, 'This unit is destroyed.'),
        h('div', { class: 'ds-sec' }, 'RANGED WEAPONS'), h('div', { class: 'aboxes' }, weaponBoxes('Ranged')),
        h('div', { class: 'ds-sec' }, 'MELEE WEAPONS'), h('div', { class: 'aboxes' }, weaponBoxes('Melee')),
        h('div', { class: 'ds-sec' }, `STRATAGEMS NOW (${nowStrats.length}) · ${cp(me)}CP`),
        h('div', { class: 'aboxes' }, nowStrats.map(x => h('button', { class: 'abox strat-box' + (cp(me) < (+x.cp || 0) ? ' off' : ''), onclick: () => stratDetail(x, u) },
          h('div', { class: 'abox-top' }, h('b', {}, x.name), h('span', { class: 'cnt' }, x.cp + 'CP')), h('div', { class: 'abox-prof' }, x.phase)))),
        leaderAbilities.some(([, a]) => a.length) ? [h('div', { class: 'ds-sec' }, 'LEADER / SUPPORT ABILITIES'),
          leaderAbilities.map(([x, list]) => list.map(a => h('div', { class: 'ab' }, h('b', {}, `${a.name} (${x.name}): `), h('span', { html: a.desc }))))] : null,
        h('div', { class: 'ds-sec' }, 'MODELS'), modelTracker(me, u, true),
        enhancements(u),
        mem.map(x => h('details', { class: 'det' }, h('summary', {}, h('b', {}, 'Datasheet: ' + x.name)), datasheet(x.data, { counts: x.wargear }))),
        h('button', { class: 'btn ghost', onclick: () => set({ fired: [], struck: [] }) }, 'Reset shot/fought for this unit')));
    };
    openSheetRefresh = draw;
    draw();

    function stratDetail(x, unit) {
      const s2 = sheet(x.name);
      s2.body.append(h('div', { class: 'pad' }, stratCard(x, { onUse: y => { useStrat(y, unit.name); s2.close(); }, disabled: cp(me) < (+x.cp || 0) ? 'Not enough CP' : null })));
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

  function enhancements(u) {
    const mem = membersOf(u);
    return [
      ...mem.filter(x => x.enhancement).map(x => h('div', { class: 'ab' }, h('b', {}, `★ ${x.enhancement.name} (${x.name}): `), h('span', { html: x.enhancement.desc }))),
      // equipped non-weapon wargear (resurrection orb, icons…) with its rules
      ...mem.flatMap(x => wargearItems(x.data).filter(i => (x.wargear?.[i.name] || 0) > 0)
        .map(i => h('div', { class: 'ab' }, h('b', {}, `⚙ ${i.full}${mem.length > 1 ? ' (' + x.name + ')' : ''}: `), h('span', { html: i.desc })))),
    ];
  }

  function targetPicker(unit, w, p, extra) {
    const s = sheet('Select target');
    const list = unitList(opp);
    s.body.append(h('div', { class: 'list' }, list.map(t => {
      const ts = unitState(opp, t.uid);
      const alive = ts.models.filter(m => m.w > 0).length;
      const d = unitDefence(t, ts);
      const ab = activeAbilities(p, d.kws);
      const hl = [];
      if (ab.anti && ab.anti < 7) hl.push('ANTI ' + ab.anti + '+');
      for (const k of ['lethal', 'sustained', 'dev']) if (ab[k]) hl.push(k === 'dev' ? 'DEV WOUNDS' : k.toUpperCase());
      return h('button', { class: 'list-item' + (alive ? '' : ' dead'), disabled: alive ? null : true, onclick: () => { s.close(); attackWizard({ unit, weapon: w, profile: p, target: t, targetState: ts, attackerState: unitState(me, unit.uid), dist: unitState(me, unit.uid).engaged ? 1 : view.dist, phase: phase(), apply, ask, opponentName: st.players[opp]?.name || 'Your opponent', ...extra }); } },
        h('div', { class: 'li-badge theirs' }, avatar(t.data.name, photoOf(membersOf(t)[0]))),
        h('div', { class: 'li-main' }, h('b', {}, t.name), h('small', {}, `${alive}/${ts.models.length} models · T${d.T} · Sv${d.Sv}+${d.inv ? ' · ' + d.inv + '++' : ''} · W${d.W}${d.fnp ? ' · FNP ' + d.fnp + '+' : ''}`),
          d.otherGroup ? h('small', { class: 'hl' }, `ATTACHED: ${d.otherGroup.name} Sv${d.otherGroup.Sv}+${d.otherGroup.inv ? ' ' + d.otherGroup.inv + '++' : ''} W${d.otherGroup.W}`) : null,
          hl.length ? h('div', { class: 'hl' }, hl.join(' · ')) : null));
    })));
  }

  async function apply({ unit, weapon, profile, target, newTargetModels, summary, oneShot, key }) {
    const a = unitState(me, unit.uid);
    const melee = weapon.type === 'Melee';
    const na = { ...a };
    key = key || '0:' + weapon.name;
    if (melee) na.struck = [...new Set([...(a.struck || []), key])];
    else na.fired = [...new Set([...(a.fired || []), key])];
    if (oneShot) na.oneShot = [...new Set([...(a.oneShot || []), key])];
    const ts = unitState(opp, target.uid);
    await room.update({
      ...putUnit(me, unit.uid, na),
      ...stateUpdates(opp, target, { ...ts, models: newTargetModels }),
      ...log(`${unit.name} → ${target.name} with ${weapon.name}${weapon.profiles.length > 1 ? ' (' + profile.name + ')' : ''}: ${summary}`),
    });
  }

  const unsub = room.subscribe(s => { st = s; parse(); render(); refreshOpenSheet(); handleRequests(); });
  setCleanup(() => { unsub && unsub(); room.close(); });
}
