// Step-by-step attack sequence with physical dice: tap a face to add a die, hold to remove one.
// Active stratagem/ability effects and re-rolls are applied automatically (each can be switched off).
import { h, clear, sheet, stepper, toast, rollEntry } from './ui.js';
import { planAttack, unitDefence, allocate, parseDice, saveText, ABILITY_TEXT, modsText } from './rules.js';

const d3 = f => Math.ceil(f / 2);
const sum = (c, fn) => c.reduce((s, n, f) => s + (f && fn(f) ? n : 0), 0);

/**
 * effects: [{ id, source, mods, side: 'attacker'|'target' }] live effects on these two units
 * rerolls: [{ key: 'rrHit'|'rrWound', value: '1'|'all', source, conditional }] from the attacker's abilities
 * command:  { available, use } Command Re-roll for the attacker
 */
/** "D6" + 1 → "D6+1", 4 + 1 → 5 */
function addFlat(v, n) {
  const d = parseDice(v);
  if (d.fixed != null) return Math.max(1, d.fixed + n);
  const plus = d.plus + n;
  return `${d.n > 1 ? d.n : ''}D${d.sides}${plus ? (plus > 0 ? '+' : '') + plus : ''}`;
}

export function attackWizard({ unit, weapon, profile: baseProfile, target, targetState, attackerState, dist, phase, apply, key, count, isMV, by, ask,
  opponentName = 'Your opponent', effects = [], rerolls = [], command = null, targetTags = [], tagNotes = [], snap = false }) {
  const melee = weapon.type === 'Melee';
  const opts = {
    count: count || unit.wargear?.[weapon.name] || 1, distance: dist, engaged: !!attackerState.engaged, move: attackerState.move, setUpThisTurn: !!attackerState.setUp,
    phase, cover: false, targetVisible: true, attackerIsMV: !!isMV, precision: false,
  };
  // every effect / re-roll starts switched on, except abilities whose text has a condition
  const on = new Map([...effects.map(e => [e.id, !e.cond]), ...rerolls.map((x, i) => ['rr' + i, !x.conditional])]);
  let def, plan, profile, fx;
  const alloc = packets => allocate(targetState.models, packets, { precision: opts.precision });
  let pending = null;   // roll the opponent is making on their phone
  const cancelPending = () => { if (pending) { pending.cancel(); pending = null; } };
  const s = sheet(`${weapon.name}${weapon.profiles.length > 1 ? ' – ' + baseProfile.name : ''}`, { full: true, onClose: () => cancelPending() });
  const r = {}; // results so far
  const history = [];

  /** Merge the switched-on effects into the weapon profile, target profile and modifiers. */
  function compute() {
    def = { ...unitDefence(target, targetState, { precision: opts.precision }) };
    profile = { ...baseProfile };
    fx = { hit: 0, wound: 0, crit: 6, cover: false, rrHit: null, rrWound: null, rrSave: null, dmg: 0, notes: [] };
    const best = (a, b) => (a === 'all' || b === 'all' ? 'all' : a || b);
    const kw = [];
    for (const e of effects) {
      if (!on.get(e.id)) continue;
      const m = e.mods;
      if (e.side === 'attacker') {
        if (m.hit) fx.hit += m.hit;
        if (m.wound) fx.wound += m.wound;
        if (m.crit) fx.crit = Math.min(fx.crit, m.crit);
        if (m.a) profile.A = addFlat(profile.A, m.a);
        if (m.d) profile.D = addFlat(profile.D, m.d);
        if (m.ws && parseInt(profile.BS)) profile.BS = Math.max(2, parseInt(profile.BS) - m.ws);
        if (m.kw) kw.push(...m.kw);
        if (m.s) profile.S = (parseInt(profile.S) || 0) + m.s;
        if (m.ap) profile.AP = Math.min(0, (parseInt(profile.AP) || 0) - m.ap);
        if (m.lethal) kw.push('Lethal Hits');
        if (m.sustained) kw.push('Sustained Hits ' + m.sustained);
        if (m.dev) kw.push('Devastating Wounds');
        if (m.ignoresCover) kw.push('Ignores Cover');
        if (m.lance) kw.push('Lance');
        if (m.giveCover && !melee) fx.cover = true;
        if (m.rrHit) fx.rrHit = best(fx.rrHit, m.rrHit);
        if (m.rrWound) fx.rrWound = best(fx.rrWound, m.rrWound);
      } else {   // effects on the target unit (when it is attacked)
        if (m.hit) fx.hit += m.hit;
        if (m.wound) fx.wound += m.wound;
        if (m.ap) profile.AP = Math.min(0, (parseInt(profile.AP) || 0) + m.ap);   // "worsen the AP of that attack"
        if (m.cover) fx.cover = true;
        if (m.t) def.T = Math.max(1, def.T + m.t);
        if (m.sv) { def.Sv = Math.min(7, def.Sv - m.sv); if (def.otherGroup) def.otherGroup = { ...def.otherGroup, Sv: Math.min(7, def.otherGroup.Sv - m.sv) }; }
        if (m.fnp) def.fnp = def.fnp ? Math.min(def.fnp, m.fnp) : m.fnp;
        if (m.inv) def.inv = def.inv ? Math.min(def.inv, m.inv) : m.inv;
        if (m.dmg) fx.dmg += m.dmg;
        if (m.rrSave) fx.rrSave = best(fx.rrSave, m.rrSave);
      }
    }
    rerolls.forEach((x, i) => { if (on.get('rr' + i)) fx[x.key] = best(fx[x.key], x.value); });
    if (kw.length) profile.kw = [profile.kw, ...kw].filter(Boolean).join(', ');
    plan = planAttack(profile, target, def, { ...opts, hitMod: fx.hit, woundMod: fx.wound, cover: opts.cover || fx.cover, critHit: fx.crit });
    if (plan.twin) fx.rrWound = 'all';
    if (snap && !plan.torrent) {   // snap shooting (core 15.09): unmodified 6s only, not critical, no hit re-rolls
      plan.hitNeed = 6; fx.rrHit = null;
      plan.hitNotes = ['Snap shooting: only unmodified 6s hit, they are not critical hits, and hit rolls cannot be re-rolled'];
    }
    if (fx.dmg && plan.D.fixed != null) plan.D = { fixed: Math.max(1, plan.D.fixed + fx.dmg) };
    else if (fx.dmg) fx.notes.push('−1 Damage: subtract 1 from each damage roll (minimum 1)');
    r.critHit = snap ? 7 : fx.crit;
  }

  const header = () => {
    compute();
    return h('div', { class: 'atk-head' },
      h('div', { class: 'atk-line' }, h('span', { class: 'atk-k' }, 'YOU'), `${by ? by + ': ' : ''}${opts.count}× ${weapon.name} · ${melee ? 'Melee' : profile.range + '"'} A${profile.A} ${profile.BS ? profile.BS + '+' : ''} S${profile.S} AP${profile.AP} D${profile.D}`),
      h('div', { class: 'atk-line' }, h('span', { class: 'atk-k theirs' }, 'TARGET'), `${target.name} · ${def.modelsAlive} models · T${def.T} Sv${def.Sv}+${def.inv ? ' ' + def.inv + '++' : ''} W${def.W}${def.fnp ? ' FNP' + def.fnp + '+' : ''}`,
        targetTags.map(t => h('span', { class: 'tag' }, t))),
      def.attached ? h('div', { class: 'atk-line' }, h('span', { class: 'atk-k gold-k' }, 'SAVES'), `Attacks go to: ${def.group}${def.otherGroup ? ` · then ${def.otherGroup.name} (Sv${def.otherGroup.Sv}+${def.otherGroup.inv ? ' ' + def.otherGroup.inv + '++' : ''})` : ''}`) : null);
  };
  const go = (fn) => { history.push(fn); fn(); };
  const back = () => { cancelPending(); history.pop(); const f = history[history.length - 1]; f ? f() : s.close(); };
  const frame = (title, ...content) => { clear(s.body).append(header(), h('div', { class: 'pad' }, h('div', { class: 'step-title' }, title), ...content)); };
  const backRow = () => h('div', { class: 'row gap nav' }, h('button', { class: 'btn ghost', onclick: back }, '‹ Back'));
  const nav = (nextLabel, onNext) => h('div', { class: 'row gap nav' }, h('button', { class: 'btn ghost', onclick: back }, '‹ Back'), h('button', { class: 'btn grow', onclick: onNext }, nextLabel));
  const info = rows => h('div', { class: 'info' }, rows.filter(Boolean).map(([k, v]) => h('div', { class: 'info-row' }, h('span', {}, k), h('b', {}, v))));
  const notes = list => (list.length ? h('ul', { class: 'notes' }, list.map(n => h('li', {}, n))) : null);
  const seg = (vals, cur, set) => h('div', { class: 'seg' }, vals.map(([v, l]) => h('button', { class: cur === v ? 'on' : '', onclick: () => set(v) }, l)));
  const toggle = (checked, text, onChange) => h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked, onchange: e => onChange(e.target.checked) }), h('span', {}, text));
  const rrText = v => (v === '1' ? 'rolls of 1' : 'failed rolls');

  /** Ask the opponent to roll on their phone; shows a waiting screen with a fallback to enter it here. */
  function remoteRoll(kind, payload, title, onAnswer, manual) {
    cancelPending();
    const req = ask(kind, payload);
    pending = req;
    frame(title,
      h('div', { class: 'waiting-roll' }, h('div', { class: 'spinner dark' }),
        h('p', {}, h('b', {}, opponentName), kind === 'save' ? ` is rolling ${payload.n} save${payload.n > 1 ? 's' : ''} (${payload.need}+) on their phone…` : ` is rolling ${payload.n} Feel No Pain dice (${payload.need}+) on their phone…`)),
      h('div', { class: 'row gap nav' }, h('button', { class: 'btn ghost', onclick: back }, '‹ Back'),
        h('button', { class: 'btn ghost grow', onclick: () => { cancelPending(); manual(); } }, 'Enter it on this phone instead')));
    req.promise.then(n => { if (pending !== req) return; pending = null; onAnswer(n); });
  }

  // ---------------- 0. setup ----------------
  function setup() {
    compute();
    const a = plan.attacks;
    const attacksTxt = a.fixed != null ? String(a.fixed) : [a.base.fixed != null ? a.base.fixed : a.base.text, a.bonus ? '+' + a.bonus : '', ...a.bonusDice.map(x => '+' + x)].filter(Boolean).join(' ');
    const abilityHelp = Object.keys(plan.ab).filter(k => ABILITY_TEXT[k]).map(k => ABILITY_TEXT[k]);
    const fxList = [...effects.map(e => [e.id, `${e.side === 'attacker' ? 'Your unit' : 'Target'}: ${modsText(e.mods)}${e.cond ? ' (switch on if it applies)' : ''}`, e.cond ? `${e.source}: ${e.cond}` : e.source]),
      ...rerolls.map((x, i) => ['rr' + i, `Re-roll ${x.key === 'rrHit' ? 'hit' : 'wound'} ${rrText(x.value)}${x.conditional ? ' (check its condition)' : ''}`, x.source])];
    frame('Attack setup',
      fxList.length ? h('div', { class: 'fx-box' }, h('div', { class: 'fx-title' }, 'ACTIVE EFFECTS'),
        fxList.map(([id, text, src]) => toggle(on.get(id), h('span', {}, h('b', {}, text), h('small', {}, ' · ' + src)), v => { on.set(id, v); setup(); }))) : null,
      h('div', { class: 'field' }, h('label', {}, 'Weapons attacking (models with this weapon)'), stepper(opts.count, { min: 1, max: 60, onChange: v => { opts.count = v; setup(); } }),
        /^fd\d/.test(key || '') ? h('div', { class: 'hint' }, 'Firing Deck: at most one weapon per model inside.') : attackerState?.models ? h('div', { class: 'hint' }, `${attackerState.models.filter(m => m.w > 0).length} of ${attackerState.models.length} models left — count set from the survivors; change it if a different model was removed.`) : null),
      !melee && def.stealth ? h('p', { class: 'banner' }, h('b', {}, 'STEALTH'), plan.ab.ignoresCover ? ' · ignored by this weapon (Ignores Cover).' : ' · the target always has the benefit of cover: BS is 1 worse.')
        : !melee ? toggle(opts.cover || fx.cover, 'Target has the benefit of cover', v => { opts.cover = v; setup(); }) : null,
      plan.precision && def.attached && (def.hasChar || opts.precision) ? toggle(opts.precision, 'Precision: allocate attacks to the attached CHARACTER first', v => { opts.precision = v; setup(); }) : null,
      plan.ab.indirect ? toggle(!opts.targetVisible, 'Target is not visible (indirect shooting)', v => { opts.targetVisible = !v; setup(); }) : null,
      info([
        ['Attacks', attacksTxt],
        ['To hit', plan.torrent ? 'Automatic' : `${plan.hitNeed}+ (${r.critHit > 6 ? 'no critical hits' : 'critical ' + r.critHit + (r.critHit < 6 ? '+' : '')})${fx.rrHit ? ' · re-roll ' + rrText(fx.rrHit) : ''}`],
        ['To wound', `S${plan.S} vs T${plan.T} → ${plan.wNeed}+${plan.critWound < 6 ? ` (critical ${plan.critWound}+)` : ''}${fx.rrWound ? ' · re-roll ' + rrText(fx.rrWound) : ''}`],
        ['Enemy save', saveText(plan) + (fx.rrSave ? ' · re-roll ' + rrText(fx.rrSave) : '')],
        ['Damage', (plan.D.fixed != null ? String(plan.D.fixed) : plan.D.text) + (plan.dNote ? ' (melta)' : '')],
        plan.half ? ['Range', `Within half range (${dist}")`] : null,
      ]),
      notes([...plan.notes, ...plan.hitNotes, ...plan.wNotes, plan.dNote, ...fx.notes].filter(Boolean)),
      tagNotes.length ? h('div', { class: 'banner' }, h('b', {}, 'Your abilities that depend on the target\'s status:'), notes(tagNotes)) : null,
      abilityHelp.length ? h('details', { class: 'det' }, h('summary', {}, h('b', {}, 'Weapon abilities explained')), notes(abilityHelp)) : null,
      plan.ab.notes ? notes(plan.ab.notes.map(n => 'Also: ' + n)) : null,
      nav(a.fixed != null ? `Roll ${a.fixed} attacks to hit ›` : 'Roll for number of attacks ›', () => {
        if (a.fixed != null) { r.attacks = a.fixed; toHit(); } else go(attacksStep);
      }));
  }

  // ---------------- 1. random attacks (e.g. D6, 2D3+1) ----------------
  function attacksStep() {
    const a = plan.attacks;
    const parts = [a.base, ...a.bonusDice.map(parseDice)];
    const fixed = (a.base.fixed ?? 0) + a.bonus + parts.reduce((x, p) => x + (p.fixed == null ? p.plus || 0 : 0), 0);
    const dice = parts.filter(p => p.fixed == null);
    const n = dice.reduce((x, p) => x + p.n, 0);
    const isD3 = dice.every(p => p.sides === 3);
    const val = f => (isD3 ? d3(f) : f);
    const host = h('div');
    frame('Number of attacks', h('p', {}, `Roll ${n} D${isD3 ? '3 (roll a D6 and halve, rounding up)' : '6'}${fixed ? ` and add ${fixed}` : ''}. Tap each result.`), host, backRow());
    rollEntry(host, { n, all: true, success: () => true, label: f => (isD3 ? '=' + d3(f) : ''), command,
      tally: c => `Dice: ${sum(c, () => true)}/${n} → ${fixed + c.reduce((s2, k, f) => s2 + k * val(f), 0)} attacks`, confirm: () => 'Roll to hit ›' })
      .then(c => { r.attacks = fixed + c.reduce((s2, k, f) => s2 + k * val(f), 0); toHit(); });
  }

  // ---------------- 2. hit ----------------
  function hitStep() {
    const need = plan.hitNeed, crit = r.critHit;
    const ok = f => f !== 1 && (f >= need || f >= crit);
    const rr = fx.rrHit === '1' ? f => f === 1 : fx.rrHit === 'all' ? f => !ok(f) : null;
    const host = h('div');
    const tips = [];
    if (plan.sustained) tips.push(`Sustained Hits ${plan.sustained}: each critical hit adds ${plan.sustained} extra hit(s).`);
    if (plan.lethal) tips.push('Lethal Hits: critical hits automatically wound.');
    frame('Roll to hit',
      h('div', { class: 'roll-call' }, h('span', { class: 'big-n' }, r.attacks), h('span', {}, ' dice · hit on '), h('span', { class: 'big-n' }, need + '+')),
      host, notes([...plan.hitNotes, ...tips]), backRow());
    rollEntry(host, {
      n: r.attacks, success: ok, crit: f => f >= crit, reroll: rr, command,
      label: f => (f >= crit ? 'CRIT' : ok(f) ? 'hit' : rr && rr(f) ? 're-roll' : 'miss'),
      hint: rr ? `Tap the hits${fx.rrHit === '1' ? ' and any 1s' : ' and the misses'} — you'll re-roll ${rrText(fx.rrHit)} next.` : 'Tap the faces you rolled that HIT (hold to remove one). Misses are greyed out.',
      tally: c => `Hits: ${sum(c, ok)} of ${r.attacks}${sum(c, f => f >= crit) ? ` · ${sum(c, f => f >= crit)} critical` : ''}`, confirm: () => 'Roll to wound ›',
    }).then(c => {
      r.hits = sum(c, ok); r.critHits = sum(c, f => f >= crit);
      r.sustainedExtra = 0;
      if (plan.sustained) { const sd = parseDice(plan.sustained); r.sustainedExtra = sd.fixed != null ? sd.fixed * r.critHits : null; }
      r.useLethal = plan.lethal;
      toSustained();
    });
  }

  function sustainedStep() {
    const needSus = plan.sustained && parseDice(plan.sustained).fixed == null && r.critHits > 0;
    const showLethal = plan.lethal && r.critHits > 0 && plan.dev;
    let extra = r.critHits;
    frame('Critical hits',
      needSus ? h('div', { class: 'field' }, h('label', {}, `Sustained Hits ${plan.sustained}: roll ${r.critHits}× ${plan.sustained} and enter the total extra hits`), stepper(extra, { min: 0, max: 200, onChange: v => { extra = v; } })) : null,
      showLethal ? toggle(r.useLethal, 'Use Lethal Hits (auto-wound). Untick to roll them instead so they can still trigger Devastating Wounds.', v => { r.useLethal = v; }) : null,
      nav('Continue ›', () => { if (needSus) r.sustainedExtra = extra; toWound(); }));
  }

  // ---- forward transitions (auto-skipped steps are never put on the Back stack) ----
  function toHit() {
    if (plan.torrent) { r.hits = r.attacks; r.critHits = 0; r.sustainedExtra = 0; r.useLethal = false; return toWound(); }
    go(hitStep);
  }
  function toSustained() {
    const needSus = plan.sustained && parseDice(plan.sustained).fixed == null && r.critHits > 0;
    const showLethal = plan.lethal && r.critHits > 0 && plan.dev;
    if (needSus || showLethal) return go(sustainedStep);
    if (r.sustainedExtra == null) r.sustainedExtra = 0;
    toWound();
  }
  function toWound() {
    if (r.sustainedExtra == null) r.sustainedExtra = 0;
    r.lethalAuto = r.useLethal ? r.critHits : 0;
    r.woundDice = r.hits + (r.sustainedExtra || 0) - r.lethalAuto;
    if (r.woundDice <= 0) { r.wounds = 0; r.critWounds = 0; return toSave(); }
    go(woundStep);
  }
  function toSave() {
    r.devWounds = plan.dev ? r.critWounds : 0;
    r.saves = r.wounds - r.devWounds + r.lethalAuto;
    if (r.saves <= 0) { r.failed = 0; return toDamage(); }
    go(saveStep);
  }
  function toDamage() {
    const n = r.failed + r.devWounds;
    if (n <= 0) { r.packets = []; r.devPackets = []; r.fnpSaved = 0; return go(result); }
    if (plan.D.fixed != null) { r.packets = Array(r.failed).fill(plan.D.fixed); r.devPackets = Array(r.devWounds).fill(plan.D.fixed); return toFnp(); }
    go(damageStep);
  }
  function toFnp() {
    const dealt = alloc([...r.packets, ...r.devPackets]).dealt;
    if (!def.fnp || !dealt) { r.fnpSaved = 0; return go(result); }
    go(fnpStep);
  }

  // ---------------- 3. wound ----------------
  function woundStep() {
    const need = plan.wNeed, crit = plan.critWound;
    const ok = f => f !== 1 && (f >= need || f >= crit);
    const rr = fx.rrWound === '1' ? f => f === 1 : fx.rrWound === 'all' ? f => !ok(f) : null;
    const host = h('div');
    const tips = [];
    if (r.lethalAuto) tips.push(`${r.lethalAuto} hit(s) already wounded automatically (Lethal Hits).`);
    if (r.sustainedExtra) tips.push(`Includes ${r.sustainedExtra} extra hit(s) from Sustained Hits.`);
    if (plan.dev) tips.push('Devastating Wounds: critical wounds become mortal wounds (no save).');
    frame('Roll to wound',
      h('div', { class: 'roll-call' }, h('span', { class: 'big-n' }, r.woundDice), h('span', {}, ' dice · wound on '), h('span', { class: 'big-n' }, need + '+')),
      h('p', { class: 'muted' }, `Strength ${plan.S} vs Toughness ${plan.T}.`),
      host, notes([...plan.wNotes.filter(n => !/^Twin-linked/.test(n)), ...tips]), backRow());
    rollEntry(host, {
      n: r.woundDice, success: ok, crit: f => f >= crit, reroll: rr, command,
      label: f => (f >= crit ? 'CRIT' : ok(f) ? 'wound' : rr && rr(f) ? 're-roll' : 'fail'),
      hint: rr ? `Tap the wounds${fx.rrWound === '1' ? ' and any 1s' : ' and the failed dice'} — you'll re-roll ${rrText(fx.rrWound)} next${plan.twin ? ' (Twin-linked)' : ''}.` : 'Tap the results that WOUND (hold to remove one).',
      tally: c => `Wounds: ${sum(c, ok)} of ${r.woundDice}${sum(c, f => f >= crit) ? ` · ${sum(c, f => f >= crit)} critical` : ''}`, confirm: () => 'Saving throws ›',
    }).then(c => { r.wounds = sum(c, ok); r.critWounds = sum(c, f => f >= crit); toSave(); });
  }

  // ---------------- 4. saves ----------------
  function saveStep() {
    if (plan.saveNeed > 6) {
      frame('Saving throws', h('p', {}, `${r.saves} wound(s): no save is possible (AP ${plan.AP} vs Sv ${def.Sv}+${def.inv ? ', no usable invulnerable save' : ''}).`),
        nav('Damage ›', () => { r.failed = r.saves; toDamage(); }));
      return;
    }
    const need = plan.saveNeed;
    const saveNote = plan.usesInv ? `Invulnerable save ${def.inv}+ (better than armour ${def.Sv}+ with AP ${plan.AP}).` : `Armour ${def.Sv}+ with AP ${plan.AP}${def.inv ? `; invulnerable ${def.inv}+ is not better` : ''}.`;
    const groupNote = def.otherGroup ? (() => { const o = def.otherGroup; const n2 = Math.min(o.Sv ? o.Sv - plan.AP : 7, o.inv || 7); return `Attached unit: these saves are for ${def.group}. If they are all destroyed, roll the remaining saves for ${o.name} on ${n2 > 6 ? 'no save' : n2 + '+'}${o.inv && o.inv <= (o.Sv - plan.AP) ? ' (invulnerable)' : ''}.`; })() : '';
    if (ask && !r.manualSave) {
      return remoteRoll('save', {
        n: r.saves, need, rr: fx.rrSave || null, uid: target.uid, attacker: by ? `${unit.name} (${by})` : unit.name, target: target.name, weapon: weapon.name + (weapon.profiles.length > 1 ? ` – ${baseProfile.name}` : ''),
        notes: [saveNote, r.devWounds ? `Plus ${r.devWounds} Devastating Wound(s) — mortal wounds, no save.` : ''].filter(Boolean), banner: groupNote,
      }, 'Opponent saves', n => { r.failed = Math.min(n, r.saves); toDamage(); }, () => { r.manualSave = true; saveStep(); });
    }
    const fail = f => f < need || f === 1;
    const rr = fx.rrSave === '1' ? f => f === 1 : fx.rrSave === 'all' ? fail : null;
    const host = h('div');
    frame('Opponent saves',
      h('div', { class: 'roll-call' }, h('span', {}, 'Opponent rolls '), h('span', { class: 'big-n' }, r.saves), h('span', {}, ' dice · save on '), h('span', { class: 'big-n' }, need + '+')),
      h('p', { class: 'muted' }, `${saveNote} Tap every die rolled.`),
      groupNote ? h('p', { class: 'banner' }, groupNote) : null,
      r.devWounds ? h('p', { class: 'banner' }, `${r.devWounds} Devastating Wound(s): ${r.devWounds} × D${baseProfile.D} mortal wounds — no save.`) : null,
      host, backRow());
    rollEntry(host, { n: r.saves, all: true, success: f => !fail(f), reroll: rr, label: f => (fail(f) ? 'fail' : 'saved'),
      tally: c => `Failed saves: ${sum(c, fail)} of ${r.saves}`, confirm: () => 'Done' })
      .then(c => { r.failed = sum(c, fail); toDamage(); });
  }

  // ---------------- 5. damage ----------------
  function damageStep() {
    const n = r.failed + r.devWounds;
    const D = plan.D;
    const isD3 = D.sides === 3;
    const perDie = D.n;
    const val = f => (isD3 ? d3(f) : f);
    const host = h('div');
    frame('Roll damage',
      h('p', {}, `Roll ${D.text} damage for each of ${r.failed} failed save(s)${r.devWounds ? ` and ${r.devWounds} devastating wound(s)` : ''}. Tap each result${isD3 ? ' (D3: halve the D6, round up)' : ''}.`),
      perDie > 1 ? h('p', { class: 'muted' }, `Each damage roll uses ${perDie} dice — enter them all.`) : null,
      r.devWounds ? h('p', { class: 'muted' }, 'Enter the failed-save damage rolls first, then the devastating ones.') : null,
      notes(fx.notes), host, backRow());
    rollEntry(host, { n: n * perDie, all: true, success: () => true, label: f => (isD3 ? '=' + d3(f) : ''), command, confirm: () => 'Continue ›' }).then(c => {
      const vals = [];
      for (let f = 1; f <= 6; f++) for (let k = 0; k < c[f]; k++) vals.push(val(f));
      const packets = [];
      for (let i = 0; i < vals.length; i += perDie) packets.push(Math.max(1, vals.slice(i, i + perDie).reduce((a2, b2) => a2 + b2, 0) + (D.plus || 0) + fx.dmg));
      r.packets = packets.slice(0, r.failed); r.devPackets = packets.slice(r.failed, n);
      toFnp();
    });
  }

  // ---------------- 6. feel no pain ----------------
  function fnpStep() {
    const dealt = alloc([...r.packets, ...r.devPackets]).dealt;
    if (ask && !r.manualFnp) {
      return remoteRoll('fnp', { n: dealt, need: def.fnp, uid: target.uid, attacker: by ? `${unit.name} (${by})` : unit.name, target: target.name, weapon: weapon.name,
        notes: ['One die per wound your unit would lose.'] }, 'Feel No Pain', n => { r.fnpSaved = Math.min(n, dealt); go(result); }, () => { r.manualFnp = true; fnpStep(); });
    }
    const host = h('div');
    frame('Feel No Pain',
      h('div', { class: 'roll-call' }, h('span', {}, 'Opponent rolls '), h('span', { class: 'big-n' }, dealt), h('span', {}, ' dice · ignore on '), h('span', { class: 'big-n' }, def.fnp + '+')),
      h('p', { class: 'muted' }, 'One die per wound that would be lost. Tap every die rolled.'), host, backRow());
    rollEntry(host, { n: dealt, all: true, success: f => f >= def.fnp, label: f => (f >= def.fnp ? 'ignored' : 'lost'),
      tally: c => `Wounds ignored: ${sum(c, f => f >= def.fnp)} of ${dealt}`, confirm: () => 'Result ›' })
      .then(c => { r.fnpSaved = sum(c, f => f >= def.fnp); go(result); });
  }

  // ---------------- 7. result (applied automatically) ----------------
  function result() {
    let saved = r.fnpSaved || 0;
    const reduce = arr => arr.map(d => { const cut = Math.min(d, saved); saved -= cut; return d - cut; });
    const normal = reduce(r.packets || []);
    const dev = reduce(r.devPackets || []);
    const res = alloc([...normal, ...dev].filter(x => x > 0));
    const aliveBefore = targetState.models.filter(m => m.w > 0).length;
    const aliveAfter = res.models.filter(m => m.w > 0).length;
    const summary = `${r.attacks} attacks, ${r.hits ?? r.attacks} hits, ${r.wounds + (r.lethalAuto || 0)} wounds${r.devWounds ? ` (${r.devWounds} devastating)` : ''}, ${r.failed} failed saves → ${res.dealt} damage, ${aliveBefore - aliveAfter} model(s) destroyed.`;
    frame('Result',
      h('div', { class: 'result' },
        h('div', { class: 'res-big' }, h('div', {}, h('b', {}, String(res.dealt)), h('small', {}, 'damage')), h('div', {}, h('b', {}, String(aliveBefore - aliveAfter)), h('small', {}, 'models slain')), h('div', {}, h('b', {}, `${aliveAfter}/${targetState.models.length}`), h('small', {}, 'models left'))),
        info([
          ['Attacks', String(r.attacks)],
          ['Hits', plan.torrent ? `${r.attacks} (Torrent)` : `${r.hits}${r.critHits ? ` (${r.critHits} crit)` : ''}${r.sustainedExtra ? ` +${r.sustainedExtra} sustained` : ''}`],
          ['Wounds', `${r.wounds}${r.lethalAuto ? ` +${r.lethalAuto} lethal` : ''}${r.critWounds ? ` (${r.critWounds} crit)` : ''}`],
          r.devWounds ? ['Devastating', `${r.devWounds} → mortal wounds`] : null,
          ['Failed saves', String(r.failed)],
          r.fnpSaved ? ['Feel No Pain', `${r.fnpSaved} ignored`] : null,
        ]),
        notes([
          plan.hazardous ? 'HAZARDOUS: after this unit finishes attacking, make 1 hazard roll per Hazardous weapon selected (1-2: 1 mortal wound, 3 if all models are MONSTER/VEHICLE).' : null,
          plan.precision ? 'PRECISION: you may allocate these attacks to a visible CHARACTER in the target.' : null,
          'The defender chooses which models are removed — adjust individual models in the unit if needed.',
        ].filter(Boolean))),
      h('div', { class: 'row gap nav' }, h('div', { class: 'applied' }, '✓ Applied to the game'), h('button', { class: 'btn grow', onclick: () => s.close() }, 'Done')));
    if (!r.applied) {
      r.applied = true;
      apply({ unit, weapon, profile: baseProfile, target, newTargetModels: res.models, summary, oneShot: plan.oneShot, key })
        .then(() => toast(aliveAfter ? `${res.dealt} damage applied` : `${target.name} destroyed!`));
    }
  }

  go(setup);
}
