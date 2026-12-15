// Rules engine for Warhammer 40,000 11th edition (core rules as published on Wahapedia).
// Weapon abilities, eligibility to shoot/fight, and the attack sequence numbers.

const FLAGS = {
  'TORRENT': 'torrent', 'LETHAL HITS': 'lethal', 'DEVASTATING WOUNDS': 'dev', 'TWIN-LINKED': 'twin',
  'IGNORES COVER': 'ignoresCover', 'PISTOL': 'cq', 'CLOSE-QUARTERS': 'cq', 'ASSAULT': 'assault', 'HEAVY': 'heavy',
  'HAZARDOUS': 'hazardous', 'PRECISION': 'precision', 'INDIRECT FIRE': 'indirect', 'LANCE': 'lance',
  'ONE SHOT': 'oneShot', 'PSYCHIC': 'psychic', 'EXTRA ATTACKS': 'extraAttacks',
};
const VALUED = { 'RAPID FIRE': 'rapidFire', 'SUSTAINED HITS': 'sustained', 'MELTA': 'melta', 'BLAST': 'blast', 'CLEAVE': 'cleave' };

export const ABILITY_TEXT = {
  torrent: 'Torrent: every attack automatically hits.',
  lethal: 'Lethal Hits: a critical hit automatically wounds (you may choose to roll instead).',
  dev: 'Devastating Wounds: a critical wound ends the attack and inflicts mortal wounds equal to D (max one model per critical wound).',
  twin: 'Twin-linked: you can re-roll the wound roll.',
  ignoresCover: 'Ignores Cover: target cannot have the benefit of cover (unless it has Stealth).',
  cq: 'Close-Quarters / Pistol: can shoot while engaged (close-quarters shooting). Each model picks either its close-quarters weapons or its other ranged weapons.',
  assault: 'Assault: can shoot after an advance move (assault shooting, only [ASSAULT] weapons).',
  heavy: 'Heavy: +1 to hit if unengaged, not set up this turn and no model moved more than 3".',
  hazardous: 'Hazardous: after the unit resolves its attacks, make one hazard roll per Hazardous weapon selected (1-2 fails: 1 mortal wound, 3 if every model is a MONSTER/VEHICLE).',
  precision: 'Precision: you can pick a visible CHARACTER group in the target to be allocated attacks first.',
  indirect: 'Indirect Fire: can target non-visible units; target gets the benefit of cover; no hit re-rolls.',
  lance: 'Lance: +1 to wound if this unit made a charge move this turn.',
  oneShot: 'One Shot: can only be selected once per battle.',
  psychic: 'Psychic: you can ignore modifiers to BS/WS and to the hit roll.',
  extraAttacks: 'Extra Attacks: used in addition to the model\'s other melee weapon.',
  rapidFire: 'Rapid Fire X: +X attack dice if the target is within half range.',
  sustained: 'Sustained Hits X: each critical hit scores X additional hits.',
  melta: 'Melta X: +X to Damage if the target is within half range.',
  blast: 'Blast (X): +1 (or +X) attack dice for every 5 models in the target unit.',
  cleave: 'Cleave X: +X attack dice for every 5 models in the target unit, if this weapon only targets one unit.',
  anti: 'Anti-KEYWORD Y+: an unmodified wound roll of Y+ against that keyword is a critical wound.',
};

const up = s => (s || '').toUpperCase().replace(/[’']/g, "'").trim();

function parseCond(c) {
  if (!c) return null;
  let s = up(c), negate = false;
  if (s.startsWith('NON-')) { negate = true; s = s.slice(4); }
  return { negate, kws: s.split('/').map(x => x.trim()).filter(Boolean) };
}

export function parseAbilities(kw) {
  const out = [];
  if (!kw) return out;
  for (let part of kw.split(',')) {
    part = part.trim();
    if (!part) continue;
    const [mainRaw, condRaw] = part.includes(':') ? [part.slice(0, part.indexOf(':')), part.slice(part.indexOf(':') + 1)] : [part, ''];
    const main = up(mainRaw).replace(/\s+/g, ' ');
    const cond = parseCond(condRaw);
    let m;
    if ((m = /^ANTI-(.+?)\s+(\d)\+?$/.exec(main))) {
      out.push({ key: 'anti', target: parseCond(m[1]), y: +m[2], cond, raw: part });
    } else if (FLAGS[main]) {
      out.push({ key: FLAGS[main], cond, raw: part });
    } else if ((m = /^(RAPID FIRE|SUSTAINED HITS|MELTA|BLAST|CLEAVE)\s*(.*)$/.exec(main))) {
      out.push({ key: VALUED[m[1]], x: m[2] || '1', cond, raw: part });
    } else {
      out.push({ key: 'note', raw: part, cond });
    }
  }
  return out;
}

function matches(cond, targetKws) {
  if (!cond) return true;
  const hit = cond.kws.some(k => targetKws.includes(k));
  return cond.negate ? !hit : hit;
}

/** Abilities that apply against this target (conditional abilities filtered). */
export function activeAbilities(profile, targetKws) {
  const res = {};
  for (const a of parseAbilities(profile.kw)) {
    if (a.key === 'note') { (res.notes ||= []).push(a.raw); continue; }
    if (targetKws && !matches(a.cond, targetKws)) continue;
    if (a.key === 'anti') {
      if (!targetKws || matches(a.target, targetKws)) res.anti = Math.min(res.anti ?? 7, a.y);
      continue;
    }
    res[a.key] = a.x ?? true;
  }
  return res;
}

// ---- dice expressions: "3", "D6", "2D3", "D6+2"
export function parseDice(v) {
  if (typeof v === 'number') return { fixed: v };
  const s = String(v ?? '').toUpperCase().replace(/\s/g, '');
  if (/^-?\d+$/.test(s)) return { fixed: +s };
  const m = /^(\d*)D(\d)([+-]\d+)?$/.exec(s);
  if (!m) return { fixed: parseInt(s) || 0, text: s };
  return { n: +(m[1] || 1), sides: +m[2], plus: +(m[3] || 0), text: s };
}
export const diceText = d => d.fixed != null ? String(d.fixed) : d.text;
export function mulDice(v, count) {
  const d = parseDice(v);
  if (d.fixed != null) return { fixed: d.fixed * count };
  return { n: d.n * count, sides: d.sides, plus: d.plus * count, text: `${count > 1 ? count + '×' : ''}${d.text}` };
}

export function woundNeed(S, T) {
  if (S >= 2 * T) return 2;
  if (S > T) return 3;
  if (S === T) return 4;
  if (S * 2 <= T) return 6;
  return 5;
}
const pn = v => parseInt(String(v)) || 0;

/** Defensive profile of a unit (what you need to know when you shoot it). */
export function defence(unit, state) {
  const alive = (state?.models || []).filter(m => m.w > 0);
  const models = unit.models || [];
  const main = models[0] || {};
  const T = Math.max(...models.map(m => pn(m.T)), 0);
  const kws = [...unit.keywords, ...unit.factionKeywords].map(up);
  const fnpAb = unit.abilities.find(a => /feel no pain/i.test(a.name));
  const fnp = fnpAb ? pn(fnpAb.param || (/(\d)\+/.exec(fnpAb.name) || [])[1]) : 0;
  const stealth = unit.abilities.some(a => /^stealth$/i.test(a.name));
  const inv = models.map(m => pn(m.inv)).filter(Boolean);
  return {
    T, Sv: pn(main.Sv), inv: inv.length ? Math.min(...inv) : 0, W: pn(main.W), kws, fnp, stealth,
    modelsAlive: state ? alive.length : 1,
    isMV: kws.includes('MONSTER') || kws.includes('VEHICLE'),
  };
}

/** Members of a play unit (bodyguard first, then leader/support). Works for old snapshots too. */
export const membersOf = pu => pu.members || [{ uid: pu.uid, name: pu.name, role: 'bodyguard', size: pu.size, wargear: pu.wargear || {}, enhancement: pu.enhancement, data: pu.data }];

/**
 * Defensive profile of a (possibly attached) unit, per core rules 19.02/19.03:
 * T from the bodyguard models while any remain, keywords from every component unit,
 * save characteristics from the group the attacks are allocated to.
 */
export function unitDefence(pu, state, { precision = false } = {}) {
  const mem = membersOf(pu);
  const models = state?.models || [];
  const aliveIn = i => models.filter(m => (m.m ?? 0) === i && m.w > 0).length;
  const defs = mem.map(x => defence(x.data));
  const bodyIdx = mem.map((x, i) => i).filter(i => mem[i].role === 'bodyguard');
  const charIdx = mem.map((x, i) => i).filter(i => mem[i].role !== 'bodyguard');
  const bodyAlive = bodyIdx.filter(i => aliveIn(i));
  const charAlive = charIdx.filter(i => aliveIn(i));
  const tFrom = bodyAlive.length ? bodyAlive : (charAlive.length ? charAlive : [0]);
  const groupIdx = precision && charAlive.length ? charAlive[0] : (bodyAlive[0] ?? charAlive[0] ?? 0);
  const g = defs[groupIdx];
  const other = groupIdx === (bodyAlive[0] ?? -1) ? charAlive[0] : (bodyAlive[0] ?? null);
  return {
    ...g,
    T: Math.max(...tFrom.map(i => defs[i].T)),
    kws: [...new Set(defs.flatMap(d => d.kws))],
    stealth: defs.every(d => d.stealth),
    modelsAlive: state ? models.filter(m => m.w > 0).length : 1,
    isMV: defs.some(d => d.isMV),
    group: mem[groupIdx].name,
    attached: mem.length > 1,
    hasChar: charAlive.length > 0,
    otherGroup: other != null && other !== groupIdx ? { name: mem[other].name, ...defs[other] } : null,
  };
}

const plain = h => (h || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const unitText = d => plain(`${d.leaderHead} ${d.leaderFooter} ${d.abilities.map(a => a.desc).join(' ')}`);

/** Leader may join a bodyguard that already has a leader ("…even if one X has already been attached to it"). */
export const canBeSecondLeader = d => /even if .{0,160}already been attached/i.test(plain(`${d.leaderHead} ${d.leaderFooter}`));
/** Bodyguard that may take two leaders (e.g. Kroot Carnivores at Starting Strength 20). */
export function takesTwoLeaders(d, size) {
  const m = /if this unit has a starting strength of (\d+), you can attach up to two leader/i.exec(unitText(d));
  if (m) return size >= +m[1];
  return /you can attach up to two leader units/i.test(unitText(d));
}
/**
 * Core rules 19.01.01: an attached unit normally stays one unit when its bodyguard is destroyed.
 * Only when a rule says so ("…the Leader units attached to it become separate units, with their
 * original Starting Strengths") do the leaders split off. Those rules apply when two leaders were
 * attached under them ("If you do…").
 */
export function splitsOnBodyguardDeath(pu) {
  const mem = membersOf(pu);
  if (mem.filter(x => x.role !== 'bodyguard').length < 2) return false;
  return mem.some(x => /become separate units/i.test(unitText(x.data)));
}

/** Wound tracking for every model of a play unit; leader/support models are marked as CHARACTER groups. */
export function buildUnitModels(pu) {
  return membersOf(pu).flatMap((x, i) => buildModels(x.data, x.size).map(md => ({ ...md, m: i, char: x.role !== 'bodyguard' })));
}

/** Build per-model wound tracking from composition + chosen size. */
export function buildModels(unit, size) {
  const comp = (unit.composition || []).map(line => {
    const m = /^(\d+)(?:-(\d+))?\s+(.+?)(?:\s+models?)?$/i.exec(line.trim());
    return m ? { min: +m[1], max: +(m[2] || m[1]), name: m[3] } : null;
  }).filter(Boolean);
  const lc = x => x.toLowerCase().replace(/s$/, '');
  const statFor = name => (unit.models.find(m => lc(m.name) === lc(name))
    || unit.models.find(m => lc(name).includes(lc(m.name)))
    || unit.models.find(m => lc(m.name).includes(lc(name)))
    || { ...(unit.models[0] || { W: 1 }), name });
  const out = [];
  if (!comp.length) {
    for (let i = 0; i < (size || 1); i++) out.push({ name: unit.models[0]?.name || unit.name, W: pn(unit.models[0]?.W) || 1 });
  } else {
    let left = size || comp.reduce((s, c) => s + c.min, 0);
    const counts = comp.map(c => { const n = Math.min(c.min, left); left -= n; return n; });
    for (let i = comp.length - 1; i >= 0 && left > 0; i--) {
      const add = Math.min(comp[i].max - counts[i], left); counts[i] += add; left -= add;
    }
    comp.forEach((c, i) => {
      const st = statFor(c.name);
      const exact = unit.models.some(m => lc(m.name) === lc(c.name));
      for (let k = 0; k < counts[i]; k++) out.push({ name: exact ? st.name : c.name.replace(/s$/, ""), W: pn(st.W) || 1 });
    });
  }
  return out.map(m => ({ ...m, w: m.W }));
}

/** Parse unit size options from the points list ("5 models" → 5). */
export function sizeOptions(unit) {
  const opts = [];
  for (const c of unit.costs) {
    const m = /(\d+)\s+models?/i.exec(c.desc);
    opts.push({ size: m ? +m[1] : null, cost: c.cost, desc: c.desc });
  }
  if (!opts.length) opts.push({ size: null, cost: 0, desc: '—' });
  return opts;
}
export function defaultSize(unit) {
  const o = sizeOptions(unit)[0];
  if (o.size) return o.size;
  return buildModels(unit, 0).length || 1;
}

/** Starting loadout counts from the datasheet's "X is equipped with:" text. */
export function defaultWargear(unit, size) {
  const models = buildModels(unit, size);
  const res = {};
  const byName = new Map(unit.weapons.map(w => [w.name.toLowerCase(), w.name]));
  const secs = (unit.loadout || '').split(/<b>/i).slice(1);
  for (const sec of secs) {
    const [headRaw, rest = ''] = sec.split(/<\/b>/i);
    const head = headRaw.toLowerCase();
    let n = 1, m;
    if (/every model|each model/.test(head)) n = size;
    else if ((m = /every (.+?) (?:is|are) equipped/.exec(head))) {
      const who = m[1].replace(/s$/, '');
      n = models.filter(x => x.name.toLowerCase().includes(who)).length || 1;
    }
    const items = rest.replace(/<[^>]*>/g, ' ').split(/;|\.\s|\.$/);
    for (const it of items) {
      const im = /^\s*(?:(\d+)\s+)?(.+?)\s*$/.exec(it); // count is sometimes omitted ("bolt pistol; boltgun")
      if (!im) continue;
      const w = byName.get(im[2].toLowerCase());
      if (w) res[w] = (res[w] || 0) + n * +(im[1] || 1);
    }
  }
  if (!Object.keys(res).length) for (const w of unit.weapons) res[w.name] = 1;
  return res;
}

// ---- eligibility ------------------------------------------------------------
/**
 * ctx: { myTurn, phase, engaged, distance, move: 'stationary'|'moved'|'advanced'|'fellback'|'charged',
 *        shot, fought, oneShotUsed:Set, unitIsMV }
 * returns { ok, reason }
 */
export function canUse(weapon, profile, ctx) {
  const ab = activeAbilities(profile, null);
  const melee = profile.type === 'Melee' || profile.range === 'Melee';
  if (melee) {
    if (ctx.phase !== 'fight') return { ok: false, reason: 'Melee weapons are used in the Fight phase' };
    if (!ctx.engaged) return { ok: false, reason: 'Unit must be engaged (within engagement range) to fight' };
    if (ctx.fought) return { ok: false, reason: 'This unit already fought this phase' };
    return { ok: true };
  }
  if (!ctx.myTurn || ctx.phase !== 'shooting') return { ok: false, reason: 'Ranged weapons are used in your Shooting phase' };
  if (ctx.shot) return { ok: false, reason: 'This unit already shot this phase' };
  if (ab.oneShot && ctx.oneShotUsed?.has(ctx.weaponKey || weapon.name)) return { ok: false, reason: 'One Shot weapon already used this battle' };
  const advanced = ctx.move === 'advanced';
  if (ctx.engaged) {
    if (advanced) return { ok: false, reason: 'A unit that advanced cannot shoot while engaged' };
    if (!ctx.unitIsMV && !ab.cq) return { ok: false, reason: 'Engaged: only [CLOSE-QUARTERS]/[PISTOL] weapons can shoot' };
  } else if (advanced && !ab.assault) {
    return { ok: false, reason: 'Advanced this turn: only [ASSAULT] weapons can shoot' };
  }
  if (typeof profile.range === 'number' && ctx.distance > profile.range) return { ok: false, reason: `Out of range (${profile.range}")` };
  return { ok: true };
}

// ---- attack sequence ----------------------------------------------------------
/**
 * opts: { count, distance, engaged, move, phase, cover, hitMod, woundMod, targetVisible, attackerIsMV, setUpThisTurn }
 */
export function planAttack(profile, target, def, opts) {
  const ab = activeAbilities(profile, def.kws);
  const melee = profile.type === 'Melee' || profile.range === 'Melee';
  const range = typeof profile.range === 'number' ? profile.range : 0;
  const half = !melee && range && opts.distance <= range / 2;
  const notes = [];
  // attacks
  const A = mulDice(profile.A, opts.count);
  let bonus = 0, bonusDice = [];
  const addBonus = (label, v, times = 1) => {
    const d = parseDice(v);
    if (d.fixed != null) { bonus += d.fixed * times; notes.push(`${label}: +${d.fixed * times} attacks`); }
    else { bonusDice.push(times > 1 ? `${times}×${d.text}` : d.text); notes.push(`${label}: +${times > 1 ? times + '×' : ''}${d.text} attacks`); }
  };
  if (ab.rapidFire && half) addBonus(`Rapid Fire ${ab.rapidFire} (half range)`, ab.rapidFire, opts.count);
  const fives = Math.floor(def.modelsAlive / 5);
  if (ab.blast && fives) addBonus(`Blast (${def.modelsAlive} models)`, ab.blast, fives * opts.count);
  if (ab.cleave && fives) addBonus(`Cleave ${ab.cleave} (${def.modelsAlive} models)`, ab.cleave, fives * opts.count);
  if (ab.blast && opts.engaged) notes.push('Blast weapons cannot target a unit engaged with your unit');
  const attacksFixed = A.fixed != null && !bonusDice.length ? A.fixed + bonus : null;

  // hit
  let hitNeed = null, hitNotes = [];
  if (ab.torrent) { hitNotes.push('Torrent: automatically hits'); }
  else {
    let bs = pn(profile.BS) || 6, hitMod = opts.hitMod || 0;
    const cover = !melee && (opts.cover || (ab.indirect && !opts.targetVisible)) && (!ab.ignoresCover || def.stealth);
    if (cover) { if (ab.psychic) hitNotes.push('Psychic: ignoring cover penalty to BS'); else { bs += 1; hitNotes.push('Target has benefit of cover: BS worsened by 1'); } }
    if (ab.heavy && !melee && opts.phase === 'shooting' && !opts.engaged && (opts.move === 'stationary') && !opts.setUpThisTurn) { hitMod += 1; hitNotes.push('Heavy: +1 to hit (did not move more than 3")'); }
    if (!melee && opts.engaged && opts.attackerIsMV && !ab.cq) { hitMod -= 1; hitNotes.push('Monster/Vehicle shooting while engaged: -1 to hit'); }
    if (opts.hitMod > 0) hitNotes.push('+1 to hit (other rules)');
    if (opts.hitMod < 0) hitNotes.push('-1 to hit (other rules)');
    if (ab.psychic && hitMod < 0) { hitNotes.push('Psychic: negative hit modifiers ignored'); hitMod = 0; }
    hitMod = Math.max(-1, Math.min(1, hitMod));
    hitNeed = Math.max(2, Math.min(6, bs - hitMod));
    if (bs - hitMod > 6) hitNotes.push('Only unmodified 6s hit');
  }
  const critHit = opts.critHit || 6;

  // wound
  const S = pn(profile.S);
  let woundMod = opts.woundMod || 0, wNotes = [];
  if (ab.lance && opts.move === 'charged') { woundMod += 1; wNotes.push('Lance: +1 to wound (charged this turn)'); }
  if (opts.woundMod > 0) wNotes.push('+1 to wound (other rules)');
  if (opts.woundMod < 0) wNotes.push('-1 to wound (other rules)');
  woundMod = Math.max(-1, Math.min(1, woundMod));
  const baseW = woundNeed(S, def.T);
  const wNeed = Math.max(2, Math.min(6, baseW - woundMod));
  const critWound = ab.anti ? Math.min(ab.anti, 6) : 6;
  if (ab.anti) wNotes.push(`Anti: unmodified ${ab.anti}+ is a critical wound`);
  if (ab.twin) wNotes.push('Twin-linked: re-roll failed wound rolls before entering them');

  // save
  const AP = pn(profile.AP);
  const armour = def.Sv ? def.Sv - AP : 7;
  const inv = def.inv || 7;
  const saveNeed = Math.min(armour, inv);
  const usesInv = inv < armour;

  // damage
  let D = parseDice(profile.D);
  let dNote = '';
  if (ab.melta && half) {
    const m = parseDice(ab.melta);
    if (D.fixed != null && m.fixed != null) D = { fixed: D.fixed + m.fixed };
    else { const plus = (D.plus || 0) + (m.fixed || 0); D = { ...D, plus, text: `${D.n > 1 ? D.n : ''}D${D.sides}${plus ? '+' + plus : ''}` }; }
    dNote = `Melta ${ab.melta} (half range): +${ab.melta} damage`;
  }

  return {
    ab, melee, half, notes,
    attacks: { fixed: attacksFixed, base: A, bonus, bonusDice },
    hitNeed, hitNotes, critHit, torrent: !!ab.torrent,
    sustained: ab.sustained || null, lethal: !!ab.lethal,
    S, T: def.T, wNeed, baseW, wNotes, critWound, dev: !!ab.dev, twin: !!ab.twin,
    AP, armour, inv: def.inv, saveNeed, usesInv, D, dNote, fnp: def.fnp,
    hazardous: !!ab.hazardous, precision: !!ab.precision, oneShot: !!ab.oneShot,
  };
}

/** Apply a list of damage packets to the target's model list. Returns {models, killed, lost} */
export function allocate(models, packets, { precision = false } = {}) {
  const ms = models.map(m => ({ ...m }));
  let killed = 0, dealt = 0;
  // Allocation order (05.03): non-CHARACTER groups before CHARACTER groups, wounded models first.
  // [PRECISION] lets the attacker put a CHARACTER group first.
  const pick = () => {
    const alive = ms.filter(m => m.w > 0);
    const groups = precision ? [alive.filter(m => m.char), alive.filter(m => !m.char)] : [alive.filter(m => !m.char), alive.filter(m => m.char)];
    for (const g of groups) if (g.length) return g.find(m => m.w < m.W) || g[g.length - 1];
    return null;
  };
  for (const dmg of packets) {
    const target = pick();
    if (!target) break;
    const d = Math.min(dmg, target.w);
    target.w -= d; dealt += d;
    if (target.w <= 0) killed++;
  }
  return { models: ms, killed, dealt };
}

export function saveText(plan) {
  if (plan.saveNeed > 6) return 'No save possible';
  return `${plan.saveNeed}+ ${plan.usesInv ? '(invulnerable)' : `(Sv ${plan.armour + plan.AP}+, AP ${plan.AP})`}`;
}
