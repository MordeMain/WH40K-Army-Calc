// Step-by-step attack sequence with physical dice: tap a face to add a die, hold to remove one.
import { h, clear, sheet, dicePad, stepper, toast } from './ui.js';
import { planAttack, unitDefence, allocate, parseDice, saveText, ABILITY_TEXT } from './rules.js';

const d3 = f => Math.ceil(f / 2);

export function attackWizard({ unit, weapon, profile, target, targetState, attackerState, dist, phase, apply, key, count, isMV, by, ask, opponentName = 'Your opponent' }) {
  const melee = weapon.type === 'Melee';
  const opts = {
    count: count || unit.wargear?.[weapon.name] || 1, distance: dist, engaged: !!attackerState.engaged, move: attackerState.move,
    phase, cover: false, hitMod: 0, woundMod: 0, targetVisible: true, attackerIsMV: !!isMV, critHit: 6, precision: false,
  };
  let def = unitDefence(target, targetState);
  const alloc = packets => allocate(targetState.models, packets, { precision: opts.precision });
  let pending = null;   // roll the opponent is making on their phone
  const cancelPending = () => { if (pending) { pending.cancel(); pending = null; } };
  const s = sheet(`${weapon.name}${weapon.profiles.length > 1 ? ' – ' + profile.name : ''}`, { full: true, onClose: () => cancelPending() });
  const r = {}; // results so far
  let plan;
  const history = [];

  const header = () => {
    def = unitDefence(target, targetState, { precision: opts.precision });
    plan = planAttack(profile, target, def, opts);
    return h('div', { class: 'atk-head' },
      h('div', { class: 'atk-line' }, h('span', { class: 'atk-k' }, 'YOU'), `${by ? by + ': ' : ''}${opts.count}× ${weapon.name} · ${melee ? 'Melee' : profile.range + '"'} A${profile.A} ${profile.BS ? profile.BS + '+' : ''} S${profile.S} AP${profile.AP} D${profile.D}`),
      h('div', { class: 'atk-line' }, h('span', { class: 'atk-k theirs' }, 'TARGET'), `${target.name} · ${def.modelsAlive} models · T${def.T} Sv${def.Sv}+${def.inv ? ' ' + def.inv + '++' : ''} W${def.W}${def.fnp ? ' FNP' + def.fnp + '+' : ''}`),
      def.attached ? h('div', { class: 'atk-line' }, h('span', { class: 'atk-k gold-k' }, 'SAVES'), `Attacks go to: ${def.group}${def.otherGroup ? ` · then ${def.otherGroup.name} (Sv${def.otherGroup.Sv}+${def.otherGroup.inv ? ' ' + def.otherGroup.inv + '++' : ''})` : ''}`) : null);
  };
  const go = (fn) => { history.push(fn); fn(); };
  const back = () => { cancelPending(); history.pop(); const f = history[history.length - 1]; f ? f() : s.close(); };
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
  const frame = (title, ...content) => {
    clear(s.body).append(header(), h('div', { class: 'pad' }, h('div', { class: 'step-title' }, title), ...content));
  };
  const nav = (nextLabel, onNext, { disabled } = {}) => h('div', { class: 'row gap nav' },
    h('button', { class: 'btn ghost', onclick: back }, '‹ Back'),
    h('button', { class: 'btn grow', disabled: disabled ? true : null, onclick: onNext }, nextLabel));
  const info = (rows) => h('div', { class: 'info' }, rows.filter(Boolean).map(([k, v]) => h('div', { class: 'info-row' }, h('span', {}, k), h('b', {}, v))));
  const notes = list => list.length ? h('ul', { class: 'notes' }, list.map(n => h('li', {}, n))) : null;
  const seg = (vals, cur, set) => h('div', { class: 'seg' }, vals.map(([v, l]) => h('button', { class: cur === v ? 'on' : '', onclick: () => set(v) }, l)));

  // ---------------- 0. setup ----------------
  function setup() {
    def = unitDefence(target, targetState, { precision: opts.precision });
    plan = planAttack(profile, target, def, opts);
    const a = plan.attacks;
    const attacksTxt = a.fixed != null ? String(a.fixed) : [a.base.fixed != null ? a.base.fixed : a.base.text, a.bonus ? '+' + a.bonus : '', ...a.bonusDice.map(x => '+' + x)].filter(Boolean).join(' ');
    const abilityHelp = Object.keys(plan.ab).filter(k => ABILITY_TEXT[k]).map(k => ABILITY_TEXT[k]);
    frame('Attack setup',
      h('div', { class: 'field' }, h('label', {}, 'Weapons attacking (models with this weapon)'), stepper(opts.count, { min: 1, max: 60, onChange: v => { opts.count = v; setup(); } })),
      !melee ? h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: opts.cover, onchange: e => { opts.cover = e.target.checked; setup(); } }), h('span', {}, 'Target has the benefit of cover')) : null,
      plan.precision && def.attached && (def.hasChar || opts.precision) ? h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: opts.precision, onchange: e => { opts.precision = e.target.checked; setup(); } }), h('span', {}, 'Precision: allocate attacks to the attached CHARACTER first')) : null,
      plan.ab.indirect ? h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: !opts.targetVisible, onchange: e => { opts.targetVisible = !e.target.checked; setup(); } }), h('span', {}, 'Target is not visible (indirect shooting)')) : null,
      h('div', { class: 'field' }, h('label', {}, 'Other hit modifiers (abilities, stratagems)'), seg([[-1, '−1'], [0, '0'], [1, '+1']], opts.hitMod, v => { opts.hitMod = v; setup(); })),
      h('div', { class: 'field' }, h('label', {}, 'Other wound modifiers'), seg([[-1, '−1'], [0, '0'], [1, '+1']], opts.woundMod, v => { opts.woundMod = v; setup(); })),
      h('div', { class: 'field' }, h('label', {}, 'Critical hits on'), seg([[6, '6'], [5, '5+'], [4, '4+']], opts.critHit, v => { opts.critHit = v; setup(); })),
      info([
        ['Attacks', attacksTxt],
        ['To hit', plan.torrent ? 'Automatic' : `${plan.hitNeed}+ (critical ${opts.critHit}${opts.critHit < 6 ? '+' : ''})`],
        ['To wound', `S${plan.S} vs T${plan.T} → ${plan.wNeed}+${plan.critWound < 6 ? ` (critical ${plan.critWound}+)` : ''}`],
        ['Enemy save', saveText(plan)],
        ['Damage', (plan.D.fixed != null ? String(plan.D.fixed) : plan.D.text) + (plan.dNote ? ' (melta)' : '')],
        plan.half ? ['Range', `Within half range (${dist}")`] : null,
      ]),
      notes([...plan.notes, ...plan.hitNotes, ...plan.wNotes, plan.dNote].filter(Boolean)),
      abilityHelp.length ? h('details', { class: 'det' }, h('summary', {}, h('b', {}, 'Weapon abilities explained')), notes(abilityHelp)) : null,
      plan.ab.notes ? notes(plan.ab.notes.map(n => 'Also: ' + n)) : null,
      nav(a.fixed != null ? `Roll ${a.fixed} attacks to hit ›` : 'Roll for number of attacks ›', () => {
        if (a.fixed != null) { r.attacks = a.fixed; toHit(); } else go(attacksStep);
      }));
  }

  // ---------------- 1. random attacks ----------------
  function attacksStep() {
    const a = plan.attacks;
    const parts = [a.base, ...a.bonusDice.map(parseDice)];
    const fixed = (a.base.fixed ?? 0) + a.bonus + parts.reduce((x, p) => x + (p.fixed == null ? p.plus || 0 : 0), 0);
    const dice = parts.filter(p => p.fixed == null);
    const n = dice.reduce((x, p) => x + p.n, 0);
    const isD3 = dice.every(p => p.sides === 3);
    const out = h('div', { class: 'tally' });
    const pad = dicePad({ selectable: () => true, label: f => isD3 ? '=' + d3(f) : '', onChange: () => upd() });
    const sum = () => pad.counts.reduce((x, c, f) => x + c * (isD3 ? d3(f) : f), 0);
    const upd = () => { out.textContent = `Dice entered: ${pad.total()}/${n} → ${fixed + sum()} attacks`; };
    upd();
    frame('Number of attacks',
      h('p', {}, `Roll ${n} D${isD3 ? '3 (roll D6 and halve, rounding up)' : '6'}${fixed ? ` and add ${fixed}` : ''}. Tap each result.`),
      pad.el, out,
      nav('Roll to hit ›', () => { r.attacks = fixed + sum(); toHit(); }));
  }

  // ---------------- 2. hit ----------------
  function hitStep() {
    const need = plan.hitNeed, crit = opts.critHit;
    const out = h('div', { class: 'tally' });
    const pad = dicePad({
      selectable: f => f !== 1 && (f >= need || f >= crit), kind: f => (f >= crit ? 'crit' : ''),
      label: f => f >= crit ? 'CRIT' : f >= need ? 'hit' : 'miss', onChange: () => upd(),
    });
    const crits = () => pad.counts.reduce((x, c, f) => x + (f >= crit ? c : 0), 0);
    const upd = () => { out.innerHTML = ''; out.append(`Hits entered: ${pad.total()} of ${r.attacks} dice`, crits() ? h('b', { class: 'gold' }, ` · ${crits()} critical`) : ''); };
    upd();
    const tips = [];
    if (plan.sustained) tips.push(`Sustained Hits ${plan.sustained}: each critical hit adds ${plan.sustained} extra hit(s).`);
    if (plan.lethal) tips.push('Lethal Hits: critical hits automatically wound.');
    frame('Roll to hit',
      h('div', { class: 'roll-call' }, h('span', { class: 'big-n' }, r.attacks), h('span', {}, ` dice · hit on `), h('span', { class: 'big-n' }, need + '+')),
      h('p', { class: 'muted' }, 'Tap the faces you rolled that HIT (tap again for each die, hold to remove). Misses are greyed out.'),
      pad.el, out, notes([...plan.hitNotes, ...tips]),
      nav('Roll to wound ›', () => {
        if (pad.total() > r.attacks) toast('More hits than dice rolled — check your entry');
        r.hits = pad.total(); r.critHits = crits();
        r.sustainedExtra = 0;
        if (plan.sustained) {
          const sd = parseDice(plan.sustained);
          r.sustainedExtra = sd.fixed != null ? sd.fixed * r.critHits : null;
        }
        r.useLethal = plan.lethal;
        toSustained();
      }));
  }

  function sustainedStep() {
    // random sustained hits or lethal choice — only show when relevant
    const needSus = plan.sustained && parseDice(plan.sustained).fixed == null && r.critHits > 0;
    const showLethal = plan.lethal && r.critHits > 0 && plan.dev;
    let extra = r.critHits;
    frame('Critical hits',
      needSus ? h('div', { class: 'field' }, h('label', {}, `Sustained Hits ${plan.sustained}: roll ${r.critHits}× ${plan.sustained} and enter the total extra hits`), stepper(extra, { min: 0, max: 200, onChange: v => { extra = v; } })) : null,
      showLethal ? h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: r.useLethal, onchange: e => { r.useLethal = e.target.checked; } }), h('span', {}, 'Use Lethal Hits (auto-wound). Untick to roll them instead so they can still trigger Devastating Wounds.')) : null,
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
    const out = h('div', { class: 'tally' });
    const pad = dicePad({
      selectable: f => f !== 1 && (f >= need || f >= crit), kind: f => (f >= crit ? 'crit' : ''),
      label: f => f >= crit ? 'CRIT' : f >= need ? 'wound' : 'fail', onChange: () => upd(),
    });
    const crits = () => pad.counts.reduce((x, c, f) => x + (f >= crit ? c : 0), 0);
    const upd = () => { out.innerHTML = ''; out.append(`Wounds entered: ${pad.total()} of ${r.woundDice} dice`, crits() ? h('b', { class: 'gold' }, ` · ${crits()} critical`) : ''); };
    upd();
    const tips = [];
    if (r.lethalAuto) tips.push(`${r.lethalAuto} hit(s) already wounded automatically (Lethal Hits).`);
    if (r.sustainedExtra) tips.push(`Includes ${r.sustainedExtra} extra hit(s) from Sustained Hits.`);
    if (plan.dev) tips.push('Devastating Wounds: critical wounds become mortal wounds (no save).');
    frame('Roll to wound',
      h('div', { class: 'roll-call' }, h('span', { class: 'big-n' }, r.woundDice), h('span', {}, ` dice · wound on `), h('span', { class: 'big-n' }, need + '+')),
      h('p', { class: 'muted' }, `Strength ${plan.S} vs Toughness ${plan.T}. Tap the results that WOUND.`),
      pad.el, out, notes([...plan.wNotes, ...tips]),
      nav('Saving throws ›', () => {
        if (pad.total() > r.woundDice) toast('More wounds than dice rolled — check your entry');
        r.wounds = pad.total(); r.critWounds = crits();
        toSave();
      }));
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
        n: r.saves, need, attacker: by ? `${unit.name} (${by})` : unit.name, target: target.name, weapon: weapon.name + (weapon.profiles.length > 1 ? ` – ${profile.name}` : ''),
        notes: [saveNote, r.devWounds ? `Plus ${r.devWounds} Devastating Wound(s) — mortal wounds, no save.` : ''].filter(Boolean), banner: groupNote,
      }, 'Opponent saves', n => { r.failed = Math.min(n, r.saves); toDamage(); }, () => { r.manualSave = true; saveStep(); });
    }
    const out = h('div', { class: 'tally' });
    const pad = dicePad({ selectable: f => f < need || f === 1, label: f => (f < need || f === 1) ? 'fail' : 'saved', onChange: () => upd() });
    const upd = () => { out.textContent = `Failed saves entered: ${pad.total()} of ${r.saves}`; };
    upd();
    frame('Opponent saves',
      h('div', { class: 'roll-call' }, h('span', {}, 'Opponent rolls '), h('span', { class: 'big-n' }, r.saves), h('span', {}, ' dice · save on '), h('span', { class: 'big-n' }, need + '+')),
      h('p', { class: 'muted' }, `${saveNote} Tap the dice that FAILED.`),
      groupNote ? h('p', { class: 'banner' }, groupNote) : null,
      r.devWounds ? h('p', { class: 'banner' }, `${r.devWounds} Devastating Wound(s): ${r.devWounds} × D${profile.D} mortal wounds — no save.`) : null,
      pad.el, out,
      nav('Damage ›', () => { r.failed = pad.total(); toDamage(); }));
  }

  // ---------------- 5. damage ----------------
  function damageStep() {
    const n = r.failed + r.devWounds;
    const D = plan.D;
    const isD3 = D.sides === 3;
    const perDie = D.n; // dice per damage roll (e.g. 2D6 → 2)
    const val = f => (isD3 ? d3(f) : f);
    const out = h('div', { class: 'tally' });
    const pad = dicePad({ selectable: () => true, label: f => isD3 ? '=' + d3(f) : '', onChange: () => upd() });
    const upd = () => { out.textContent = `Dice entered: ${pad.total()}/${n * perDie}`; };
    upd();
    frame('Roll damage',
      h('p', {}, `Roll ${D.text} damage for each of ${r.failed} failed save(s)${r.devWounds ? ` and ${r.devWounds} devastating wound(s)` : ''}. Tap each result${isD3 ? ' (D3: halve the D6, round up)' : ''}.`),
      perDie > 1 ? h('p', { class: 'muted' }, `Each damage roll uses ${perDie} dice — enter them all; they are paired in order.`) : null,
      r.devWounds ? h('p', { class: 'muted' }, 'Enter the failed-save damage rolls first, then the devastating ones.') : null,
      pad.el, out,
      nav('Continue ›', () => {
        const vals = [];
        for (let f = 1; f <= 6; f++) for (let k = 0; k < pad.counts[f]; k++) vals.push(val(f));
        const packets = [];
        for (let i = 0; i < vals.length; i += perDie) packets.push(vals.slice(i, i + perDie).reduce((a, b) => a + b, 0) + (D.plus || 0));
        while (packets.length < n) packets.push(Math.round((perDie * (isD3 ? 2 : 3.5))) + (D.plus || 0));
        r.packets = packets.slice(0, r.failed); r.devPackets = packets.slice(r.failed, n);
        toFnp();
      }));
  }

  // ---------------- 6. feel no pain ----------------
  function fnpStep() {
    const all = [...r.packets, ...r.devPackets];
    const dealt = alloc(all).dealt;
    if (ask && !r.manualFnp) {
      return remoteRoll('fnp', { n: dealt, need: def.fnp, attacker: by ? `${unit.name} (${by})` : unit.name, target: target.name, weapon: weapon.name,
        notes: ['One die per wound your unit would lose.'] }, 'Feel No Pain', n => { r.fnpSaved = Math.min(n, dealt); go(result); }, () => { r.manualFnp = true; fnpStep(); });
    }
    const out = h('div', { class: 'tally' });
    const pad = dicePad({ selectable: f => f >= def.fnp, label: f => f >= def.fnp ? 'ignored' : 'lost', onChange: () => upd() });
    const upd = () => { out.textContent = `Wounds ignored: ${pad.total()} of ${dealt}`; };
    upd();
    frame('Feel No Pain',
      h('div', { class: 'roll-call' }, h('span', {}, 'Opponent rolls '), h('span', { class: 'big-n' }, dealt), h('span', {}, ' dice · ignore on '), h('span', { class: 'big-n' }, def.fnp + '+')),
      h('p', { class: 'muted' }, 'One die per wound that would be lost. Tap the dice that PASSED.'),
      pad.el, out, nav('Result ›', () => { r.fnpSaved = pad.total(); go(result); }));
  }

  // ---------------- 7. result ----------------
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
      h('div', { class: 'row gap nav' },
        h('div', { class: 'applied' }, '✓ Applied to the game'),
        h('button', { class: 'btn grow', onclick: () => s.close() }, 'Done')));
    if (!r.applied) {
      r.applied = true;
      apply({ unit, weapon, profile, target, newTargetModels: res.models, summary, oneShot: plan.oneShot, key })
        .then(() => toast(aliveAfter ? `${res.dealt} damage applied` : `${target.name} destroyed!`));
    }
  }

  go(setup);
}
