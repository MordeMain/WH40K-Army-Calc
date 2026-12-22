import { liveBonuses } from './enhance.js';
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
  ignoresCover: 'Ignores Cover: target cannot have the benefit of cover, not even from Stealth.',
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
  // enhancements that help the whole unit count while their bearer is alive
  const bonus = liveBonuses(mem, state).filter(b => b.when === 'stat' && b.scope === 'unit' && !b.cond);
  const defs = mem.map(x => {
    const d = defence(x.data);
    for (const { mods: m } of bonus) {
      if (m.t) d.T += m.t;
      if (m.svSet) d.Sv = Math.min(d.Sv || 7, m.svSet);
      if (m.sv) d.Sv -= m.sv;
      if (m.inv) d.inv = d.inv ? Math.min(d.inv, m.inv) : m.inv;
      if (m.fnp) d.fnp = d.fnp ? Math.min(d.fnp, m.fnp) : m.fnp;
    }
    return d;
  });
  // every model still in the unit needs Stealth; one granted by an enhancement ends with its bearer
  const stealth = i => mem[i].data.abilities.some(a => /^stealth$/i.test(a.name) && (!a.from || mem.some((y, j) => y.enhancement?.name === a.from && (!state || aliveIn(j)))));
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
    stealth: defs.every((d, i) => (state && !aliveIn(i)) || stealth(i)),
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
  // "1 Sergeant and 9 Troopers" lines and "OR" alternatives: use the variant that fits the chosen size
  const variants = [[]];
  for (const line of unit.composition || []) {
    if (/^or$/i.test(line.trim())) { variants.push([]); continue; }
    variants[variants.length - 1].push(...line.split(/\s+and\s+(?=\d)/));
  }
  const minOf = v => v.reduce((t, l) => t + (parseInt(l) || 0), 0);
  const pickV = variants.length > 1 && size ? variants.reduce((b, v) => (Math.abs(minOf(v) - size) < Math.abs(minOf(b) - size) ? v : b)) : variants[0];
  const comp = pickV.map(line => {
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

/** Smallest and largest legal model count from the unit composition (e.g. "1 Sergeant / 4-9 Intercessors" -> 5..10). */
export function sizeRange(unit) {
  const variants = [[]];
  for (const line of unit.composition || []) {
    if (/^or$/i.test(line.trim())) { variants.push([]); continue; }
    variants[variants.length - 1].push(...line.split(/\s+and\s+(?=\d)/));
  }
  const ranges = variants.map(v => v.reduce((r, l) => { const m = /^(\d+)(?:-(\d+))?/.exec(l.trim()); return m ? [r[0] + +m[1], r[1] + +(m[2] || m[1])] : r; }, [0, 0])).filter(r => r[1] > 0);
  if (!ranges.length) return { min: 1, max: 40 };
  return { min: Math.min(...ranges.map(r => r[0])), max: Math.max(...ranges.map(r => r[1])) };
}

// ---- Warlord (core rules, Muster Armies) ----------------------------------------------
// Pick one CHARACTER unit to be your Warlord's unit. Units whose datasheet says "must be your Warlord"
// (Primarchs, Supreme Commanders) force the choice; "cannot be your Warlord" takes precedence.
const abilityText = u => u.abilities.map(a => (a.desc || '').replace(/<[^>]*>/g, ' ')).join(' ').replace(/\s+/g, ' ');
export function warlordRule(unit) {
  const t = abilityText(unit);
  if (/cannot be (?:selected (?:as|to be) )?(?:your|the) warlord/i.test(t)) return 'cannot';
  if (/must be (?:your|the) warlord/i.test(t)) return 'must';
  return null;
}
export const canBeWarlord = unit => unit.keywords.some(k => /^character$/i.test(k)) && warlordRule(unit) !== 'cannot';
/** "At the start of the battle round, if a model with this ability is your WARLORD, gain 1CP." */
export const warlordGivesCP = unit => /start of the battle round, if a model with this ability is your warlord\s*,\s*gain 1\s?cp/i.test(abilityText(unit));

/** Valid Warlord choices for an army, and the problem with the current choice (if any). */
export function warlordStatus(army, dataOf) {
  const units = army.units.map(au => ({ au, d: dataOf(au) })).filter(x => x.d);
  const must = units.filter(x => warlordRule(x.d) === 'must');
  const eligible = must.length ? must : units.filter(x => canBeWarlord(x.d));
  const current = units.find(x => x.au.uid === army.warlordUid);
  let problem = '';
  if (!eligible.length) problem = 'Add a CHARACTER unit to be your Warlord.';
  else if (!current) problem = 'Choose your Warlord.';
  else if (!eligible.includes(current)) problem = must.length ? `${must.map(x => x.d.name).join(' or ')} must be your Warlord.` : `${current.d.name} cannot be your Warlord.`;
  return { eligible, must, current: current && eligible.includes(current) ? current : null, problem };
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
export function defaultWargear(unit, size, modelList = null) {
  const models = modelList || buildModels(unit, size);   // modelList: e.g. only the models still alive
  if (modelList) size = modelList.length;
  const res = {};
  const look = weaponLookup(unit);
  const byName = { get: n => look(n) };
  const secs = (unit.loadout || '').split(/<b>/i).slice(1);
  for (const sec of secs) {
    const [headRaw, rest = ''] = sec.split(/<\/b>/i);
    const head = headRaw.toLowerCase();
    let n = 1, m;
    if (/every model|each model/.test(head)) n = size;
    else if ((m = /every (.+?) (?:is|are) equipped/.exec(head))) {
      const who = m[1].replace(/s$/, '');
      const sing = x => x.toLowerCase().replace(/s$/, '');
      n = models.filter(x => sing(x.name) === sing(who)).length || models.filter(x => x.name.toLowerCase().includes(who)).length || (modelList ? 0 : 1);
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

// ---- wargear limits ----------------------------------------------------------------
// Turns the datasheet's "Wargear options" into limits: a special weapon can only be added when the
// weapon it replaces has been unequipped and the option still has a use left ("For every 5 models…",
// "The Sergeant…", "1 Battle Sister…", "duplicates are not allowed").
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, a: 1, an: 1 };
const toNum = w => (w == null ? 1 : /^\d+$/.test(w) ? +w : NUM[w.toLowerCase()] ?? 1);
const clean = s => s.replace(/<[^>]*>/g, ' ').replace(/[’‘]/g, "'").replace(/\*/g, '').replace(/\s+/g, ' ').trim();
const key = s => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\*/g, '').replace(/\s+/g, ' ').trim();

function weaponLookup(unit) {
  const map = new Map();
  for (const w of unit.weapons) {
    const k = key(w.name);
    map.set(k, w.name);
    map.set(k.replace(/s$/, ''), w.name);
    if (!k.endsWith('s')) map.set(k + 's', w.name);
  }
  const items = wargearItems(unit);
  return name => {
    const k = key(name).replace(/^\d+\s+/, '');
    if (map.has(k)) return map.get(k);
    // non-weapon wargear (resurrection orb, icons, banners…): matched to the datasheet's Wargear abilities
    if (k.length < 3) return null;
    const it = items.find(i => { const n = key(i.name); return n === k || n.startsWith(k + ' ') || k.startsWith(n + ' ') || n === k.replace(/s$/, ''); });
    if (it) return it.name;
    // wargear that has no rules block of its own on this datasheet (e.g. T'au gun/shield/marker drones)
    if (k.split(' ').length <= 4 && /\b(drones?|turret|icon|banner|standard|tome|vox-caster|simulacrum|beacon)\b/.test(k))
      return k.replace(/s$/, '').replace(/\b\w/g, c => c.toUpperCase());
    return null;
  };
}

/** Non-weapon wargear a unit can carry, with its rules text (from the datasheet's Wargear abilities). */
export function wargearItems(unit) {
  const seen = new Set();
  return unit.abilities.filter(a => a.type === 'Wargear').map(a => ({ name: a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim(), full: a.name, desc: a.desc }))
    .filter(i => i.name && !seen.has(i.name.toLowerCase()) && seen.add(i.name.toLowerCase()));
}
export const isWeapon = (unit, name) => unit.weapons.some(w => w.name === name);

/** "1 plasma pistol and 1 Astartes chainsword" -> [{w:'Plasma Pistol',n:1},{w:'Astartes Chainsword',n:1}] (weapons only). */
const QTY = /^\s*(\d+|one|two|three|four|a|an)\s+/i;
function qty(t) { t = t.replace(/^\s*up to\s+/i, ''); const m = QTY.exec(t); return { n: m ? toNum(m[1]) : 1, name: t.replace(QTY, '').replace(/\(.*?\)/g, '').replace(/[.;]\s*$/, '').trim() }; }
function choiceWeapons(text, find) {
  const whole = qty(text);
  const once = /cannot take duplicates of this/i.test(text);   // "(it cannot take duplicates of this piece of wargear)"
  if (find(whole.name)) return [{ w: find(whole.name), n: whole.n, once }];   // e.g. "1 Knives and Fists"
  return text.split(/\s+and\s+|,\s*(?=\d)/).map(qty).map(x => ({ w: find(x.name), n: x.n })).filter(x => x.w);
}

export function parseWargearOptions(unit) {
  const find = weaponLookup(unit);
  const foot = unit.options.map(clean).find(o => /^\*/.test(o) || /cannot (select|take) the same (weapon|option) more than once/i.test(o)) || '';
  const footDup = /same (weapon|option) more than once/i.test(foot);
  const footTwiceAt = (/unless it contains (\d+) models/i.exec(foot) || [])[1];
  const out = [];
  for (const raw of unit.options) {
    const items = [...raw.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map(m => clean(m[1]));
    const text = clean(raw.replace(/<ul[\s\S]*$/i, ''));
    if (/^\*|^none\.?$/i.test(text)) continue;
    // "If this model is (not) equipped with a tachyon arrow, it can be equipped with 1 resurrection orb."
    let cond = null, body = text;
    const cm = /^if (?:this model|this unit|it|that model)(?:'s [\w\s-]+?)? is (not )?equipped with (?:a |an |1 )?(.+?),\s*(.*)$/i.exec(text);
    if (cm && find(cm[2])) { cond = { w: find(cm[2]), not: !!cm[1] }; body = cm[3]; }
    const m = /^(.*?)\s+(?:can|must|may)\s+(.*)$/i.exec(body);
    if (!m) continue;
    let who = m[1];
    const rest = m[2];
    // weapons being replaced: "X's 2 starcannons can be replaced", "can have their A and B replaced", "can replace their A with"
    let replaces = [];
    const r1 = /(?:'s|\btheir|\bits|\bhis|\bher)\s+(.+?)\s+(?:can\s+(?:each\s+)?be\s+|it is equipped with\s+)?replaced/i.exec(text)
      || /\breplace (?:their|its|his|her|each)\s+(.+?)\s+with\b/i.exec(text);
    if (r1) {
      const t = r1[1].replace(/^each\s+/i, '');
      const whole = qty(t);
      replaces = find(whole.name) ? [{ w: find(whole.name), n: whole.n }] : t.split(/\s+and\s+|,\s*/).map(qty).map(x => ({ w: find(x.name), n: x.n })).filter(x => x.w);
    }
    const possessive = /^(.*?)'s\s+.+$/.exec(who);
    if (possessive) who = possessive[1];
    who = who.replace(/^each of this model$/i, 'this model');
    // choices
    let choices = [];
    if (items.length) choices = items.map(t => choiceWeapons(t, find));
    else {
      const after = /(?:replaced with|equipped with|with)(?: (?:one|up to \w+) of the following[^:]*:)?\s*(.+)$/i.exec(rest);
      if (after) {
        const list = after[1].replace(/\(.*?\)/g, '').replace(/\.$/, '');
        choices = /of the following/i.test(rest) ? list.split(/,\s*(?=\d)|\s+(?=\d+\s+[a-z])/i).map(t => choiceWeapons(t, find)) : [choiceWeapons(list, find)];
      }
    }
    choices = choices.filter(c => c.length);
    if (!choices.length) continue;   // not about weapons (icons, tokens…)
    const upTo = /up to (\w+) of the following/i.exec(rest);   // "up to 2 missile drones" is a quantity, read by qty()
    const starred = /\*/.test(raw.replace(/<li>[\s\S]*?<\/li>/gi, '')) || /following\*/.test(raw);
    out.push({
      text, who, replaces, choices, cond, picks: upTo ? toNum(upTo[1]) : 1,
      dup: (footDup && starred) || /duplicates are not allowed|same weapon more than once|(?:but|and) cannot take duplicates|cannot take duplicate/i.test(text),
      twiceAt: footDup && starred && footTwiceAt ? +footTwiceAt : 0,
    });
  }
  return out;
}

function capFor(who, size, models) {
  const w = clean(who);
  const named = n => {
    const sing = x => key(x).replace(/\s+models?$/, '').replace(/s$/, '');
    const k = sing(n);
    if (!k || /^(model|models'?|this unit)\b/.test(k) || /^models? in (this|the) unit/.test(k)) return size;
    if (/\bthis model\b/.test(k)) return 99;   // "any number of this model's X": limited by how many X it has
    const exact = models.filter(x => sing(x.name) === k).length;
    if (exact) return exact;
    return models.filter(x => sing(x.name).includes(k)).length || models.filter(x => k.includes(sing(x.name))).length;
  };
  let m;
  if ((m = /^if this unit contains (\d+)(?: or more)? models?,?\s*(.*)$/i.exec(w))) return size >= +m[1] ? capFor(m[2], size, models) : 0;
  if ((m = /^for every (\d+) models in (?:this|the) unit,?\s*(?:up to\s+)?(\w+)/i.exec(w))) return Math.floor(size / +m[1]) * toNum(m[2]);
  if (/^(this (model|unit)|it)$/i.test(w) || /^this (model|unit)/i.test(w)) return 1;
  if ((m = /^any number of (.+)$/i.exec(w))) return /this model/i.test(m[1]) ? 99 : named(m[1]);
  if ((m = /^(?:each|every) (.+)$/i.exec(w))) return named(m[1]);
  if ((m = /^up to (\d+|one|two|three|four|five) (.+)$/i.exec(w))) return Math.min(toNum(m[1]), named(m[2]) || toNum(m[1]));
  if ((m = /^(\d+|one|two|three|four|five) (.+)$/i.exec(w))) return Math.min(toNum(m[1]), named(m[2]) || toNum(m[1]));
  if ((m = /^the (.+)$/i.exec(w))) return named(m[1]) || 1;
  return size;
}

/**
 * Wargear limits for a unit of a given size. Returns
 *  { defaults, max(w), canAdd(counts, w) -> {ok, reason}, problems(counts) -> [text] }
 */
export function wargearRules(unit, size) {
  const models = buildModels(unit, size);
  const defaults = defaultWargear(unit, size);
  // "up to two of the following, but cannot take duplicates" is per model: each model can have one of each
  const opts = parseWargearOptions(unit).map(o => { const per = capFor(o.who, size, models); return { ...o, cap: per * (o.picks || 1),
    dupMax: o.dup ? ((o.picks || 1) > 1 ? per : (o.twiceAt && size >= o.twiceAt ? 2 : 1)) : Infinity }; });
  const D = w => defaults[w] || 0;
  const inChoice = (o, w) => o.choices.find(c => c.some(x => x.w === w));
  const optsWith = w => opts.filter(o => inChoice(o, w));
  const known = new Set([...Object.keys(defaults), ...opts.flatMap(o => o.choices.flat().map(x => x.w))]);
  const free = w => !known.has(w);   // the datasheet text couldn't be read for this weapon: don't restrict it
  const max = w => {
    if (free(w)) return Infinity;
    return D(w) + optsWith(w).reduce((s, o) => { const c = inChoice(o, w).find(x => x.w === w); return s + Math.min(o.cap, c.once ? 1 : o.dupMax) * c.n; }, 0);
  };
  /** Weapons in these counts that the default loadout plus the options can't account for. */
  function unexplained(counts, ignoreSlots = false) {
    const slots = {};
    for (const w of Object.keys(defaults)) slots[w] = ignoreSlots ? Infinity : D(w) - Math.min(counts[w] || 0, D(w));
    const left = opts.map(o => o.cap);
    const dupUsed = opts.map(() => new Map());
    const credit = opts.map(() => new Map());   // extra weapons granted by one use (companions, "2 heavy flamers")
    const extras = [];
    for (const w of Object.keys(counts)) if (!free(w)) for (let i = 0; i < (counts[w] || 0) - D(w); i++) extras.push(w);
    extras.sort((a, b) => optsWith(a).length - optsWith(b).length);
    const bad = [];
    for (const w of extras) {
      let done = false;
      for (let i = 0; i < opts.length && !done; i++) {
        if ((credit[i].get(w) || 0) > 0) { credit[i].set(w, credit[i].get(w) - 1); done = true; }
      }
      for (let i = 0; i < opts.length && !done; i++) {
        const o = opts[i];
        const choice = inChoice(o, w);
        if (!choice || left[i] <= 0) continue;
        if (o.cond && ((counts[o.cond.w] || 0) > 0) === o.cond.not) continue;   // "if (not) equipped with X"
        if ((dupUsed[i].get(w) || 0) >= (choice.find(x => x.w === w)?.once ? 1 : o.dupMax)) continue;
        if (o.replaces.some(r => (slots[r.w] ?? 0) < r.n)) continue;
        left[i]--; o.replaces.forEach(r => { slots[r.w] -= r.n; });
        dupUsed[i].set(w, (dupUsed[i].get(w) || 0) + 1);
        for (const x of choice) { const extra = x.n - (x.w === w ? 1 : 0); if (extra > 0) credit[i].set(x.w, (credit[i].get(x.w) || 0) + extra); }
        done = true;
      }
      if (!done) bad.push(w);
    }
    return bad;
  }
  function canAdd(counts, w) {
    const n = counts[w] || 0;
    const mx = max(w);
    if (n >= mx) return { ok: false, reason: mx ? `Max ${mx} for this unit` : 'Not an option for this unit size' };
    if (!unexplained({ ...counts, [w]: n + 1 }).length) return { ok: true };
    const reps = [...new Set(optsWith(w).flatMap(o => o.replaces.map(r => r.w)))];
    const conds = optsWith(w).map(o => o.cond).filter(Boolean);
    if (conds.length && conds.every(c => ((counts[c.w] || 0) > 0) === c.not)) return { ok: false, reason: conds[0].not ? `Only without a ${conds[0].w}` : `Needs a ${conds[0].w}` };
    if (D(w) && n < D(w)) return { ok: false, reason: 'Unequip a replacement weapon first' };
    if (reps.length && !unexplained({ ...counts, [w]: n + 1 }, true).length) return { ok: false, reason: `Unequip ${reps.map(r => 'a ' + r).join(' or ')} first` };
    const rivals = [...new Set(optsWith(w).flatMap(o => o.choices.flat().map(x => x.w)))].filter(x => x !== w && (counts[x] || 0) > D(x));
    return { ok: false, reason: rivals.length ? `Option already used (${rivals.join(', ')})` : 'No more of these allowed' };
  }
  const items = [...new Set(opts.flatMap(o => o.choices.flat().map(x => x.w)).filter(w => !unit.weapons.some(x => x.name === w)))];
  return { defaults, options: opts, max, canAdd, items, problems: counts => unexplained(counts) };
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
  if (ctx.move === 'fellback') return { ok: false, reason: 'Fell back this turn: cannot shoot (unless a rule allows it)' };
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
    const cover = !melee && (opts.cover || def.stealth || (ab.indirect && !opts.targetVisible)) && !ab.ignoresCover;   // Stealth 24.33, Ignores Cover 24.18
    if (cover) { if (ab.psychic) hitNotes.push('Psychic: ignoring cover penalty to BS'); else { bs += 1; hitNotes.push(`Target has benefit of cover${def.stealth ? ' (Stealth)' : ''}: BS worsened by 1`); } }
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

// ---- effects of stratagems / abilities / wargear ------------------------------------------
// Reads the EFFECT text into modifiers that the attack screen can apply automatically, the unit(s)
// it targets and how long it lasts. Anything it can't read is still shown as text to apply by hand.
const plainText = h => (h || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
export function stratParts(desc) {
  const t = plainText(desc);
  const get = (k, next) => ((new RegExp(`${k}:\\s*(.*?)\\s*(?:${next.join('|')}|$)`, 'i')).exec(t) || [])[1] || '';
  return { when: get('WHEN', ['TARGET:', 'EFFECT:']), target: get('TARGET', ['EFFECT:', 'RESTRICTIONS:']), effect: get('EFFECT', ['RESTRICTIONS:']), restrictions: get('RESTRICTIONS', ['$^']), text: t };
}

/** Modifiers in one sentence of rules text. */
export function sentenceMods(s) {
  const m = {};
  const n = w => ({ one: 1, two: 2, '1': 1, '2': 2 }[w] ?? 1);
  let x;
  if ((x = /(add|subtract) (1|one) (?:to|from) the hit roll/i.exec(s)) || (x = /([+-])(1) to hit/i.exec(s))) m.hit = /add|\+/.test(x[1]) ? 1 : -1;
  if ((x = /(add|subtract) (1|one) (?:to|from) the wound roll/i.exec(s)) || (x = /([+-])(1) to wound/i.exec(s))) m.wound = /add|\+/.test(x[1]) ? 1 : -1;
  if ((x = /(improve|worsen) the armour penetration characteristic of (?:that|those|the) attacks? by (\d|one)/i.exec(s))) m.ap = (x[1].toLowerCase() === 'improve' ? 1 : -1) * n(x[2]);
  if ((x = /add (\d|one) to the strength characteristic/i.exec(s))) m.s = n(x[1]);
  if (/subtract 1 from the damage characteristic/i.test(s)) m.dmg = -1;
  if ((x = /worsen the ([^.]*?) characteristics? of [^.]*? by (\d|one)/i.exec(s))) {
    if (/\bsave\b/i.test(x[1])) m.sv = -n(x[2]);
    if (/leadership/i.test(x[1])) m.ld = -n(x[2]);
    if (/objective control/i.test(x[1])) m.oc = -n(x[2]);
    if (/\bmove\b/i.test(x[1])) m.mv = -n(x[2]);
  }
  if ((x = /(add|subtract) (\d|one) (?:to|from) the (?:objective control|oc) characteristic/i.exec(s))) m.oc = (x[1].toLowerCase() === 'add' ? 1 : -1) * n(x[2]);
  if ((x = /(add|subtract) (\d)"? (?:to|from) the (?:move|m) characteristic/i.exec(s))) m.mv = (x[1].toLowerCase() === 'add' ? 1 : -1) * +x[2];
  if ((x = /(subtract|add) (\d|one) (?:from|to) the toughness characteristic/i.exec(s))) m.t = (x[1].toLowerCase() === 'add' ? 1 : -1) * n(x[2]);
  if ((x = /feel no pain (\d)\+/i.exec(s))) m.fnp = +x[1];
  if ((x = /(\d)\+ invulnerable save/i.exec(s))) m.inv = +x[1];
  if ((x = /unmodified hit roll of (\d)\+ scores a critical hit|critical hit on (?:an unmodified hit roll of )?(\d)\+/i.exec(s))) m.crit = +(x[1] || x[2]);
  if (/\[lethal hits\]/i.test(s)) m.lethal = true;
  if ((x = /\[sustained hits (\w+)\]/i.exec(s))) m.sustained = x[1];
  if (/\[devastating wounds\]/i.test(s)) m.dev = true;
  if (/\[ignores cover\]/i.test(s)) m.ignoresCover = true;
  if (/\[lance\]/i.test(s)) m.lance = true;
  if (/has the benefit of cover|have the benefit of cover/i.test(s)) m.cover = true;
  if (/re-roll a hit roll of 1/i.test(s)) m.rrHit = '1'; else if (/re-roll the hit roll/i.test(s)) m.rrHit = 'all';
  if (/re-roll a wound roll of 1/i.test(s)) m.rrWound = '1'; else if (/re-roll the wound roll/i.test(s)) m.rrWound = 'all';
  if (/re-roll a sav(?:e|ing throw)(?: roll)? of 1/i.test(s)) m.rrSave = '1'; else if (/re-roll the sav(?:e|ing throw)/i.test(s)) m.rrSave = 'all';
  return m;
}
const MOD_TEXT = {
  hit: v => `${v > 0 ? '+' : '−'}1 to hit`, wound: v => `${v > 0 ? '+' : '−'}1 to wound`, ap: v => (v > 0 ? `AP improved by ${v}` : `AP worsened by ${-v}`),
  s: v => `+${v} Strength`, t: v => `${v > 0 ? '+' : '−'}${Math.abs(v)} Toughness`, dmg: () => '−1 Damage', fnp: v => `Feel No Pain ${v}+`, inv: v => `${v}+ invulnerable save`, crit: v => `critical hits on ${v}+`,
  lethal: () => '[LETHAL HITS]', sustained: v => `[SUSTAINED HITS ${v}]`, dev: () => '[DEVASTATING WOUNDS]', ignoresCover: () => '[IGNORES COVER]', lance: () => '[LANCE]',
  cover: () => 'benefit of cover', rrHit: v => (v === '1' ? 're-roll hit rolls of 1' : 're-roll hit rolls'), rrWound: v => (v === '1' ? 're-roll wound rolls of 1' : 're-roll wound rolls'),
  rrSave: v => (v === '1' ? 're-roll saves of 1' : 're-roll saves'),
  sv: v => (v < 0 ? `armour save worse by ${-v}` : `armour save better by ${v}`), ld: v => (v < 0 ? `Leadership worse by ${-v}` : `Leadership better by ${v}`),
  a: v => `${v > 0 ? '+' : '−'}${Math.abs(v)} Attacks`, d: v => `+${v} Damage`, ws: v => `hits ${v} better (WS/BS)`, kw: v => v.map(k => `[${k.toUpperCase()}]`).join(' '),
  w: v => `+${v} Wounds`, wSet: v => `${v} Wounds`, svSet: v => `${v}+ Save`, ocSet: v => `OC ${v}`,
  oc: v => `${v > 0 ? '+' : '−'}${Math.abs(v)} OC`, mv: v => `${v > 0 ? '+' : '−'}${Math.abs(v)}" Move`, giveCover: () => 'its targets have the benefit of cover',
};
export const modsText = m => Object.entries(m).map(([k, v]) => MOD_TEXT[k]?.(v)).filter(Boolean).join(', ');

/**
 * Effects in rules text: [{ side: 'friendly'|'enemy', when: 'attacking'|'attacked', filter: 'melee'|'ranged'|null, mods }]
 * 'attacking' = applies when that unit makes attacks; 'attacked' = when an attack targets that unit.
 */
export function parseEffects(effectText) {
  const out = [];
  for (const s of effectText.split(/(?<=\.)\s+(?=[A-Z])/)) {
    const mods = sentenceMods(s);
    if (!Object.keys(mods).length) continue;
    const enemy = /enemy unit|that enemy|enemy model/i.test(s);
    const filter = /\bmelee attack|\bmelee weapon/i.test(s) ? 'melee' : /\branged attack|\branged weapon|shoot/i.test(s) ? 'ranged' : null;
    const attacked = /attack targets|targets? (?:your|this|that|the) [\w' -]*unit|targeting (?:your|this|that) unit|allocated to|models in (?:your|this|that) unit have (?:a |the )?(?:\d\+ invulnerable|feel no pain|benefit of cover)/i.test(s)
      || ((mods.fnp || mods.inv || mods.cover || mods.rrSave || mods.dmg) && !/makes? an? (?:melee |ranged )?attack/i.test(s));
    const passive = Object.keys(mods).every(k => ['ld', 'oc', 'mv'].includes(k));
    out.push({ side: enemy ? 'enemy' : 'friendly', when: passive ? 'status' : attacked || mods.sv || mods.t ? 'attacked' : 'attacking', filter, mods, text: s });
  }
  return out;
}
export function effectDuration(effectText) {
  if (/until the end of the battle/i.test(effectText)) return 'battle';
  if (/until the (?:start|end) of your (?:next )?(?:opponent'?s? )?(?:next )?(?:command phase|turn)/i.test(effectText)) return 'nextCommand';
  if (/until the end of the turn/i.test(effectText)) return 'turn';
  return 'phase';
}

/** Which units a stratagem targets: { friendly: filter|null, enemy: filter|null }; a filter is a list of keyword alternatives. */
export function stratTargets(targetText, factionKeywords = []) {
  const t = targetText;
  const units = [...t.matchAll(/\b(?:one|that|an?|each)\s+((?:[A-Za-z'-]+\s+|\/\s*)*?)unit\b/gi)].map(m => ({ kws: m[1].trim(), raw: m[0] }));
  const res = { friendly: null, enemy: null };
  // keywords are written in capitals; drop ordinary words like "unengaged" or "friendly"
  const alt = kws => kws.split(/\s*\/\s*|\s+or\s+/i).map(a => a.split(/\s+/).filter(w => /[A-Z]/.test(w) && !/^(One|That|An?|Each)$/.test(w)).join(' ').trim()).filter(Boolean);
  for (const u of units) {
    if (/enemy/i.test(u.kws) || /enemy/i.test(u.raw)) { if (!res.enemy) res.enemy = alt(u.kws); }
    else if (!res.friendly) res.friendly = alt(u.kws);
  }
  if (!units.length && /your unit|that unit|this unit/i.test(t)) res.friendly = [];
  return res;
}
/** Does this datasheet match one of the keyword alternatives (e.g. ['ADEPTUS ASTARTES INFANTRY', 'MOUNTED'])? */
export function matchesKeywords(unit, alts) {
  if (!alts || !alts.length) return true;
  const kws = [...unit.keywords, ...unit.factionKeywords].map(k => k.toLowerCase());
  const name = unit.name.toLowerCase();
  return alts.some(a => a.toLowerCase().split(/\s+/).filter(w => w.length > 1).every(w => kws.some(k => k.split(/\s+/).includes(w) || k === w) || name.includes(w)));
}

/** Re-rolls a unit's own abilities give it (may have conditions, so they're offered as switches). */
export function abilityRerolls(unit) {
  const out = [];
  for (const a of unit.abilities) {
    const t = plainText(a.desc);
    for (const s of t.split(/(?<=\.)\s+/)) {
      const m = sentenceMods(s);
      for (const k of ['rrHit', 'rrWound', 'rrSave']) if (m[k]) out.push({ key: k, value: m[k], source: a.name, conditional: /\b(if|while|when|until|each time .* (selected|charge))\b/i.test(s.split(/re-roll/i)[0]), filter: /melee/i.test(s) ? 'melee' : /ranged|shoot/i.test(s) ? 'ranged' : null });
    }
  }
  return out;
}

/** Abilities / wargear a player can activate from the unit sheet ("Once per battle", "you can use this ability"). */
export function usableAbilities(unit, wargearCounts = {}) {
  const items = wargearItems(unit).map(i => i.full);
  return unit.abilities.filter(a => (a.type !== 'Wargear' || (wargearCounts[a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim()] || 0) > 0))
    .filter(a => !/^one shot$/i.test(a.name) && a.type !== 'Core')
    .filter(a => /once per (battle|turn|phase)|you can use this ability|can use (this ability|this enhancement|it\b)/i.test(a.name + ' ' + plainText(a.desc)))
    .map(a => {
      const t = plainText(a.use || a.desc);
      const once = /once per battle round/i.test(a.name + ' ' + t) ? 'round' : /once per battle/i.test(a.name + ' ' + t) ? 'battle' : /once per turn/i.test(a.name + ' ' + t) ? 'turn' : /once per phase/i.test(a.name + ' ' + t) ? 'phase' : null;
      const tgt = /select one (?:other )?friendly ([\w' /-]*?)unit/i.exec(t) || /one (?:other )?friendly ([\w' /-]*?)unit (?:within|that)/i.exec(t);
      return { name: a.name, desc: a.desc, wargear: items.includes(a.name), once, targetFriendly: tgt ? tgt[1].trim().split(/\s*\/\s*|\s+or\s+/i).filter(Boolean) : null,
        effects: parseEffects(t), duration: effectDuration(t), heals: /resurrect|reanimation protocols|return .* destroyed|regains? up to|heal/i.test(t) };
    });
}

/**
 * Weapons a damaged unit can still use. Wargear is tracked per unit, so we assume casualties are
 * taken from models with the standard loadout first: special weapons (options that replace a default
 * weapon) are kept while there are models to carry them, and the default weapon drops to fit.
 * Weapons every model carries simply follow the number of models alive.
 */
export function wargearLeft(unit, size, wargear, aliveModels, lost = {}) {
  // weapons the owner said were lost with their models come off first
  wargear = Object.fromEntries(Object.entries(wargear || {}).map(([k, n]) => [k, Math.max(0, (n || 0) - (lost[k] || 0))]));
  const out = {};
  const alive = Array.isArray(aliveModels) ? aliveModels.length : aliveModels;
  if (alive <= 0) { for (const k of Object.keys(wargear || {})) out[k] = 0; return out; }
  const W = wargearRules(unit, size);
  // starting loadout of just the surviving models (by model type: Nob vs Boy, Sergeant vs trooper)
  const aliveDefaults = Array.isArray(aliveModels) ? defaultWargear(unit, alive, aliveModels) : null;
  const groups = {};   // default weapon -> weapons that replace it
  for (const o of W.options) for (const r of o.replaces) for (const c of o.choices) for (const x of c) (groups[r.w] ||= new Set()).add(x.w);
  for (const [k, n] of Object.entries(wargear || {})) {
    const cap = aliveDefaults && k in W.defaults ? (aliveDefaults[k] ?? 0) : alive;
    out[k] = Math.min(n || 0, cap);
  }
  for (const [base, reps] of Object.entries(groups)) {
    if (!(base in out)) continue;
    const special = [...reps].reduce((s, w) => s + (out[w] || 0), 0);
    const room = aliveDefaults ? (aliveDefaults[base] ?? alive) : alive;
    out[base] = Math.min(wargear[base] || 0, Math.max(0, room - special));
  }
  return out;
}

/**
 * Models in a unit that carry special weapons (wargear that isn't the starting loadout), grouped the
 * way they're carried: everything one named model took ("The Sergeant…") is one model, a combined
 * choice ("1 plasma pistol and 1 chainsword") is one model, "up to two of the following" is per model.
 * Returns { carriers, groups: [{ key, weapons: [names], single }] } after subtracting lost weapons.
 */
export function specialCarriers(unit, size, wargear, lost = {}) {
  const W = wargearRules(unit, size);
  const left = Object.fromEntries(Object.entries(wargear || {}).map(([k, n]) => [k, Math.max(0, (n || 0) - (lost[k] || 0))]));
  const groups = new Map();
  for (const [w, n] of Object.entries(left)) {
    if (!n || w in W.defaults) continue;
    const i = W.options.findIndex(o => o.choices.some(c => c.some(x => x.w === w)));
    if (i < 0) continue;
    const o = W.options[i];
    const single = o.cap <= (o.picks || 1) && /^(the |this model)/i.test(o.who);   // one named model takes it
    const key = single ? 'model:' + o.who.toLowerCase() : 'opt:' + i;
    if (!groups.has(key)) groups.set(key, { key, single, base: o.replaces[0]?.w || 'extra', picks: o.picks || 1, weapons: new Map(), combos: o.choices.filter(c => c.length > 1) });
    groups.get(key).weapons.set(w, n);
  }
  let named = 0;
  const pools = new Map();   // models counted per weapon they swapped: the same model can swap two different weapons
  const out = [];
  for (const g of groups.values()) {
    if (g.single) { named += 1; out.push({ key: g.key, single: true, weapons: [...g.weapons.keys()] }); continue; }
    // combined choices count once; "up to N of the following" counts per model
    let units = 0;
    const seen = new Set();
    for (const [w, n] of g.weapons) {
      if (seen.has(w)) continue;
      const combo = g.combos.find(c => c.some(x => x.w === w));
      const ws = combo ? combo.map(x => x.w).filter(x => g.weapons.has(x)) : [w];
      ws.forEach(x => seen.add(x));
      units += Math.max(...ws.map(x => g.weapons.get(x)));
      out.push({ key: g.key + ':' + w, single: false, weapons: ws });
    }
    pools.set(g.base, (pools.get(g.base) || 0) + Math.ceil(units / g.picks));
  }
  // a unit can never have more carriers than models; a single model is one carrier whatever it holds
  const carriers = Math.min(size, named + Math.max(0, ...pools.values()));
  return { carriers, groups: out };
}

// ---- interactive stratagems (shoot / fight / mortal-wound rolls) -------------------------------
/**
 * True when a rule makes a unit shoot now, on top of its normal shooting ("your unit can shoot as if it were your
 * Shooting phase"). Rules that only allow or change normal shooting ("eligible to shoot in a turn in which it Fell
 * Back", "each time this unit shoots") are not extra shooting.
 */
function givesShooting(text) {
  const t = text.replace(/<[^>]*>/g, ' ').replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
    .replace(/eligible to (?:shoot|be selected to shoot|make ranged attacks)|selected to shoot|(?:cannot|can't|not) shoot|stratagem to shoot|(?:each time|when|whenever) [^.,]*?\bshoots\b|only models equipped[^.]*/gi, ' ');
  return /\bshoots\b|\bcan (?:immediately |then )?(?:either )?shoot\b|can make ranged attacks|\bshoot (?:again|using|at that)|as if it were your shooting phase/i.test(t);
}
/**
 * What a stratagem makes you do, if it's an action the app can walk through:
 *  { type: 'shoot', snap } | { type: 'fight' } | { type: 'mortal', dice, need, per, cap, selfOn1 }
 */
export function stratAction(effectText) {
  const e = effectText || '';
  if (givesShooting(e))
    return { type: 'shoot', snap: /snap shooting/i.test(e) };
  if (/(?<!fights first[^.]*)\b(can fight|fights\b(?! first)|select it to fight)/i.test(e.replace(/each time [^.,]*?\bshoots? or fights\b/gi, ' ')) && !/fights first ability/i.test(e))
    return { type: 'fight' };
  let m;
  if ((m = /roll (\w+|a number of) D6\s*(equal to the T characteristic[^:.]*)?[^:.]*?:?[^.]*?for each (\d)\+[^.]*?suffers (\d|D3|D6) mortal wounds?/i.exec(e))) {
    const word = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 }[m[1].toLowerCase()];
    const cap = /maximum of (\d+) mortal wounds/i.exec(e);
    return { type: 'mortal', dice: m[2] ? 'T' : (word || +m[1] || 'ask'), need: +m[3], per: m[4], cap: cap ? +cap[1] : null, selfOn1: /for each 1, your unit suffers 1 mortal wound/i.test(e) };
  }
  if ((m = /roll one D6[^.]*?on a (\d)\+(?![^.]*?(?:this model|this unit|your unit|the bearer(?:'s unit)?) suffers)[^.]*?suffers (\d|D3|D6) mortal wounds?/i.exec(e)))
    return { type: 'mortal', dice: 1, need: +m[1], per: m[2], cap: null, selfOn1: false };
  return null;
}

/** Mortal wounds spill over from model to model (unlike normal damage). */
export function applyMortals(models, n, { precision = false } = {}) {
  return allocate(models, Array(Math.max(0, n)).fill(1), { precision });
}

// ---- two-sentence tactics tip for a unit ---------------------------------------------------------
export function unitTips(unit, leadNames = []) {
  const kw = [...unit.keywords, ...unit.factionKeywords].map(k => k.toLowerCase());
  const has = k => kw.includes(k);
  const abHas = r => unit.abilities.some(a => r.test(a.name.toLowerCase()));
  const m0 = unit.models[0] || {};
  const T = parseInt(m0.T) || 0, Sv = parseInt(m0.Sv) || 7, W = parseInt(m0.W) || 1, inv = parseInt(m0.inv) || 0;
  const n = x => parseInt(String(x)) || (String(x).includes('D6') ? 3.5 : String(x).includes('D3') ? 2 : 0);
  // judge the unit by the weapons it actually starts with, weighted by how many it carries
  const size = defaultSize(unit), start = defaultWargear(unit, size);
  const prof = unit.weapons.filter(w => (start[w.name] || 0) > 0).flatMap(w => w.profiles.map(p => ({ ...p, weapon: w.name, count: start[w.name], melee: w.type === 'Melee' || p.range === 'Melee', kw: (p.kw || '').toLowerCase() })))
    .filter(p => !/one shot/.test(p.kw));
  const score = p => n(p.A) * p.count * (1 + Math.max(0, -n(p.AP)) * .3) * n(p.D) * (1 + n(p.S) / 10) * (p.melee ? 1 : 1 + n(p.range) / 96);
  const best = list => list.slice().sort((a, b) => score(b) - score(a))[0];
  const bestR = best(prof.filter(p => !p.melee)), bestM = best(prof.filter(p => p.melee));
  const antiTank = p => p && (n(p.S) >= 8 || /anti-(vehicle|monster)|melta|lance/.test(p.kw)) && n(p.D) >= 2 && n(p.AP) <= -1;
  const antiHorde = p => p && (/torrent|blast|sustained/.test(p.kw) || n(p.A) * p.count >= 10) && n(p.D) <= 1;
  const tough = (T >= 9 && W >= 10) || (Sv <= 2 && W >= 3) || (inv && inv <= 4 && W >= 4);
  const longRange = prof.some(p => !p.melee && n(p.range) >= 36);
  const shortRange = bestR && n(bestR.range) <= 12;
  const meleeFocus = bestM && (!bestR || score(bestM) > score(bestR) * 1.3);

  // sentence 1: its job and how to get it there
  let role;
  if (has('character') && leadNames.length) role = `Attach it to ${leadNames.slice(0, 2).join(' or ')} so its leader abilities boost that squad, and keep the bodyguards between it and the enemy.`;
  else if (has('transport') || has('dedicated transport')) role = `Carry an assault or objective-holding unit forward and drop it off where it's needed, using the hull to block lines of sight and charges.`;
  else if (abHas(/deep strike/) && !has('battleline')) role = `Keep it in reserve and Deep Strike it in more than 8" from the enemy where its ${meleeFocus ? 'charge' : 'guns'} can reach a weak flank or an undefended objective.`;
  else if (abHas(/infiltrators|scouts/)) role = `Deploy it forward with Infiltrators/Scouts to grab objectives early, screen against enemy Deep Strike and pressure the enemy's backfield.`;
  else if (has('battleline')) role = `Use it to take and hold objectives, ${tough ? 'sitting on the contested middle ones where its durability matters' : shortRange ? 'pushing up to the contested ones where its short-ranged weapons can bite' : 'ideally in cover on your side or the flanks'}.`;
  else if (has('fly') && meleeFocus) role = `Use its speed and FLY to strike where the enemy is weakest and to reach objectives late in the game.`;
  else if (longRange && !meleeFocus) role = `Set it up in cover with long sight lines and keep it still so it can shoot every turn from safety.`;
  else if (meleeFocus) role = `Get it into combat fast — move it up behind cover${has('infantry') ? ' or in a transport' : ''}, then charge the target it was built to kill.`;
  else if (shortRange) role = `It needs to get close: move it up behind cover${has('infantry') ? ' or in a transport' : ''} so its short-ranged weapons fire at full effect.`;
  else role = `Advance it steadily with the main battle line, using cover, and trade with whatever comes into range.`;

  // sentence 2: what to point it at
  let target;
  const ranged = prof.filter(p => !p.melee), melee = prof.filter(p => p.melee);
  const tank = best(ranged.filter(antiTank)) || best(melee.filter(antiTank)) || null;
  const horde = best(ranged.filter(antiHorde)) || best(melee.filter(antiHorde)) || null;
  if (tank) target = `Its ${tank.weapon} hits hard enough to crack vehicles, monsters and elite multi-wound models — save it for those targets rather than chaff.`;
  else if (horde) target = `Its ${horde.weapon} puts out lots of attacks, so use it to clear hordes, screens and lightly armoured objective holders.`;
  else if (meleeFocus && bestM && n(bestM.D) >= 2) target = `In melee its ${bestM.weapon} trades well with elite infantry and characters; pick fights it can win and avoid charging tough vehicles.`;
  else if (tough) target = `It's very hard to remove, so park it where the enemy must deal with it and let it soak firepower meant for the rest of your army.`;
  else target = `It's at its best supporting other units — finish off weakened targets and avoid trading with anything tougher than itself.`;
  return `${role} ${target}`;
}

// ---- battle-shock (core rules 01.07, 08.03) -----------------------------------------------------
/** At or below half-strength: half the starting models, or half the wounds of a unit of one model. */
export function atHalfStrength(models) {
  const ms = (models || []).filter(m => !m.gone), alive = ms.filter(m => m.w > 0);
  if (!alive.length) return false;
  return ms.length === 1 ? alive[0].w * 2 <= alive[0].W : alive.length * 2 <= ms.length;
}
/** Best Leadership in the unit (any model's Ld is enough): "6+" → 6. */
export function unitLeadership(pu, state) {
  const vals = membersOf(pu).map((x, i) => [i, Math.min(...(x.data.models || []).map(m => parseInt(m.Ld) || 99))])
    .filter(([i]) => !state || state.models.some(m => (m.m ?? 0) === i && m.w > 0)).map(([, v]) => v);
  const v = Math.min(99, ...vals);
  return v === 99 ? 7 : v;
}
/**
 * What a rule does to battle-shock: { type: 'test', side, mod } makes a unit test, { type: 'set', side } shocks it
 * straight away, { type: 'clear' } removes it. Null when it doesn't (including "each time a unit tests…" passives).
 */
export function shockEffect(text) {
  const t = plainText(text);
  for (const s of t.split(/(?<=\.)\s+(?=[A-Z])/)) {
    if (!/battle-?shock/i.test(s) || /each time/i.test(s)) continue;
    if (/no longer battle-?shocked/i.test(s)) return { type: 'clear' };
    const side = /\b(friendly|your unit|this unit)\b/i.test(s) && !/enemy/i.test(s) ? 'friendly' : 'enemy';
    if (/\b(must take|must make|takes?|makes?) a battle-?shock (test|roll)/i.test(s)) {
      const m = /subtract(?:ing)? (\d|one) from (?:that|the)|[-−–](\d) to that battle-?shock/i.exec(s);
      return { type: 'test', side, mod: m ? -(parseInt(m[1] || m[2]) || 1) : 0 };
    }
    if (/\b(that|the target|target|enemy) unit is battle-?shocked/i.test(s) && !/\b(if|while|when|on an? \d)\b/i.test(s)) return { type: 'set', side };
  }
  return null;
}
/** Rules that change Battle-shock tests of a unit: [{ dice?, mod?, reroll?, text }] from ability text. */
export function shockModifiers(text) {
  const out = [];
  const t = plainText(text);
  for (const s of t.split(/(?<=\.)\s+(?=[A-Z])/)) {
    if (!/battle-?shock (test|roll)/i.test(s)) continue;
    let m;
    if (/on 3D6/i.test(s)) out.push({ dice: 3, text: s });
    else if ((m = /(add|subtract) (\d|one) (?:to|from) (?:that|the|those) (?:battle-?shock )?(?:tests?|rolls?)|([+\-−–])(\d) to that battle-?shock/i.exec(s)) && /each time/i.test(s))
      out.push({ mod: (/add|\+/i.test(m[1] || m[3]) ? 1 : -1) * (parseInt(m[2] || m[4]) || 1), text: s });
    else if (/re-roll [^.]*battle-?shock/i.test(s)) out.push({ reroll: true, text: s });
  }
  return out;
}
