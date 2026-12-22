// Enhancements: turns their rules text into bonuses the app applies by itself.
// Permanent bonuses ("this model has +2 W", "this unit's melee attacks have [LANCE]") are worked out here;
// anything a player activates ("Once per battle…", "select one…") stays a prompt or a Use button.
import { sentenceMods } from './rules.js';

const clean = t => (t || '').replace(/<[^>]*>/g, ' ').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').replace(/\s+([.,:;])/g, '$1').trim();

/** The text as separate clauses; list items keep the line that introduces them ("This model has: 2+ Sv"). */
function clauses(html) {
  const out = [];
  let intro = '', group = 0;
  for (const tok of (html || '').replace(/<br\s*\/?>/gi, '\n').split(/(<\/?(?:ul|li)[^>]*>|\n)/i)) {
    if (/^<ul/i.test(tok)) { intro = out.length ? out.pop().text : ''; group++; continue; }
    if (/^<\/ul/i.test(tok)) { intro = ''; continue; }
    if (/^<\/?li|^\n$/i.test(tok)) continue;
    const t = clean(tok);
    if (!t) continue;
    const parts = t.split(/(?<=\.)\s+(?=[A-Z(])/);
    if (intro && parts.length) { const own = intro.replace(/:$/, ''); parts.forEach((p, i) => out.push({ text: i ? p : `${own} ${p}`, group, or: /^Or: /.test(p) })); } else for (const p of parts.flatMap(q => q.split(/,? and (?=an? \d\+ invulnerable)/))) out.push({ text: p, group: 0 });
  }
  return out;
}

const ACTIVATED = /once per|first time|can use (this|it)|can (perform|select|choose)|\bselect (one|up to|another|a )|at the (start|end) of|each time (the bearer|this unit|that unit|this model|the bearer's unit|a friendly)[^,]*? (is selected|uses|ends|destroys|advances|makes a (?!n? ?attack|melee|ranged)|disembarks|is set up|channels|issues)|when (?!an attack|a ranged|a melee)|just after|roll one|after |for the purposes|while an? (friendly|enemy)|friendly [^.]* units? within|until the (start|end)|in your (command|movement) phase|each time you|instead of/i;
const STAT = { attacks: 'a', a: 'a', strength: 's', s: 's', damage: 'd', d: 'd', 'armour penetration': 'ap', ap: 'ap', 'weapon skill': 'ws', ws: 'ws', 'ballistic skill': 'ws', bs: 'ws', wounds: 'w', w: 'w', toughness: 't', t: 't', save: 'sv', sv: 'sv', move: 'mv', movement: 'mv', m: 'mv', 'objective control': 'oc', oc: 'oc', leadership: 'ld', ld: 'ld' };
const WEAPON = new Set(['a', 's', 'd', 'ap', 'ws']);
const ABIL = /\b(Stealth|Deep Strike|Infiltrators|Lone Operative|Fights First|Hover|Scouts \d+"|Deadly Demise [\dD+]+)/g;

function modsIn(s, attackClause) {
  const m = {}, words = String.raw`(?:attacks|strength|damage|armour penetration|weapon skill|ballistic skill|wounds|toughness|save|movement|move|objective control|leadership)`;
  const put = (names, n) => { for (const x of names.toLowerCase().split(/\s*(?:,|\/|\band\b)\s*/)) { const k = STAT[x.trim()]; if (k) m[k] = n; } };
  for (const x of s.matchAll(new RegExp(String.raw`(add|subtract) (\d|one)"? (?:to|from) (?:the )?(?:bearer'?s?'? )?(${words}(?:(?:, | and |, and )${words})*) characteristics?`, 'gi'))) put(x[3], (/add/i.test(x[1]) ? 1 : -1) * (+x[2] || 1));
  for (const x of s.matchAll(new RegExp(String.raw`(improve|worsen) (?:the )?(?:bearer'?s?'? )?(${words}(?:(?:, | and |, and )${words})*) characteristics?(?: of [^.]*?)? by (\d|one)`, 'gi'))) put(x[2], (/improve/i.test(x[1]) ? 1 : -1) * (+x[3] || 1));
  for (const x of s.matchAll(/([+-]\d)"? ((?:AP|WS|BS|Sv|OC|Ld|[ASDWTM])(?:(?:, | and |\/)(?:AP|WS|BS|Sv|OC|Ld|[ASDWTM]))*)(?![\w'])/g)) put(x[2], +x[1]);
  let x;
  if ((x = /(\d) to the strength and add (\d) to the attacks characteristics/i.exec(s))) { m.s = +x[1]; m.a = +x[2]; }
  if ((x = /objective control characteristic of (\d)/i.exec(s))) m.ocSet = +x[1];
  if ((x = /wounds characteristic of (\d+)/i.exec(s))) m.wSet = +x[1];
  if ((x = /(\d)\+ Sv\b|save characteristic of (\d)\+|(\d)\+ save characteristic/i.exec(s))) m.svSet = +(x[1] || x[2] || x[3]);
  if ((x = /(\d)\+ InSv\b/i.exec(s))) m.inv = +x[1];
  // the shared reader for hit / wound / save rules; characteristics are already read above
  const b = sentenceMods(s);
  for (const k of ['hit', 'wound', 'dmg', 'fnp', 'inv', 'crit', 'cover', 'rrHit', 'rrWound', 'rrSave']) if (b[k] != null) m[k] ??= b[k];
  if (b.ap != null && m.ap == null) m.ap = b.ap;
  if (/([+-])1 to hit rolls? and wound rolls?/i.test(s)) m.wound = /\+1/.test(s) ? 1 : -1;
  if ((x = /re-?roll (?:the |a )?hit rolls?( of 1)?/i.exec(s))) m.rrHit ||= x[1] ? '1' : 'all';
  if ((x = /re-?roll (?:the |a )?wound rolls?( of 1)?/i.exec(s))) m.rrWound ||= x[1] ? '1' : 'all';
  if (m.dmg && m.d) delete m.d;
  if (attackClause) { const kw = [...s.matchAll(/\[([^\]]+)\](?! weapons)/g)].map(k => k[1].replace(/\s+/g, ' ').trim()); if (kw.length) m.kw = kw; }
  return m;
}

const cache = new Map();
/**
 * Permanent bonuses of an enhancement: [{ scope: 'model'|'unit', when: 'attacking'|'attacked'|'stat', filter, mods, abilities, cond, leading }]
 * cond: the condition to check on the table (offered as a switch), or null when it always applies.
 */
export function bonusesOf(enh) {
  if (!enh?.desc) return [];
  if (cache.has(enh.desc)) return cache.get(enh.desc);
  const out = [];
  let skip = false, skipGroup = 0;
  for (const c of clauses(enh.desc)) {
    let s = c.text;
    if (/^an? \d\+ invulnerable/i.test(s)) s = 'The bearer has ' + s;
    if (/^In addition/i.test(s)) skip = false;
    if (c.group && c.group !== skipGroup && skipGroup) { skip = false; skipGroup = 0; }
    if (skip || /on a critical wound|supa-hazardous\]\s*:/i.test(s)) continue;
    if (/^[^.]*\bonly( \([^)]*\))?\.?$/i.test(s) && !/\bhas\b|\bhave\b/.test(s)) continue;   // "NECRONS model only."
    if (ACTIVATED.test(s) || /\(aura\)|following ability/i.test(s) || /\(aura\)/i.test(enh.name || '')) { skip = true; skipGroup = c.group; continue; }
    const except = /\((?:excluding|note)[^)]*\)/i.exec(s);   // "(excluding [TORRENT] attacks)"
    if (except) s = s.replace(except[0], '').replace(/\s+/g, ' ');
    const leading = /while (?:the|this) (?:bearer|model) is leading ([^,]*),\s*/i.exec(s);
    if (leading) s = s.replace(leading[0], '');
    // "If …, you can re-roll the Hit roll instead": goes on from the sentence before it
    const prev = out.at(-1), inst = /^if [^,]*,[^.]*re-?roll the (hit|wound) roll instead/i.exec(s);
    if (inst && prev?.when === 'attacking') { out.push({ ...prev, cond: s, text: s, mods: { [/hit/i.test(inst[1]) ? 'rrHit' : 'rrWound']: 'all' } }); continue; }
    const unit = /models in (?:that|this|the bearer'?s) unit|(?:this|that|the bearer'?s) unit/i.test(s), model = /\bbearer|\bthis model/i.test(s);
    if (!unit && !model) continue;
    // "each time an attack targets the bearer's unit": a rule for being attacked
    const attacked = /attack(?:s)? (?:that )?targets? (?:that|this|the bearer|your)|attacks? (?:is|are) (?:made|allocated)[^,]*(?:to|against) (?:the bearer|this|that)|allocated to (?:the bearer|this model)/i.test(s);
    const defensive = /invulnerable save|feel no pain|InSv/i.test(s);
    const attacking = !attacked && !defensive && (/makes an? (?:melee |ranged |psychic )?attack|attacks (?:have|has|can|made)|attacks:|weapons?|\battacks characteristic/i.test(s) || /\battacks\b/i.test(s));
    const m = modsIn(s, attacking);
    if (attacking) for (const k of ['fnp', 'inv', 'svSet']) delete m[k];
    const rest = leading && !/^(a|an|this|its) unit$/i.test(leading[1].trim()) ? leading[1].trim() : '';
    let cond = null;
    if (except && /\[/.test(except[0])) cond = c.text;
    if (/\[[^\]]+\] weapons|not fully visible/i.test(s)) cond = s;
    if (leading && /within|that /i.test(leading[1])) cond = leading[0].trim() + ' ' + s;
    if (attacking && /(?:bearer'?s|model's|unit's) (?!ranged|melee|weapons|attacks|unit|psychic)[A-Z][\w' -]*? ?(?:weapons?\b|pistols)|bearers pistols/i.test(s) && !/bearer'?s (?:ranged|melee) weapons/i.test(s)) cond = s;
    if (/^Or: |\bOr: /.test(s) || /\bif\b|\bwhile\b|\bunless\b|\bwithin\b|\bbattle round|against (?:psychic|mortal)|\bgreater than|\bmore\b|\bfewer\b|Order\b/i.test(s) || (attacking && /targets? (?:an?|one|the closest|units?|enem)|that targets/i.test(s))) cond = s;
    if (attacking && /\b(torrent|pistol|psychic|plasma|melta|flamer?|bolt|snazzgun|hot-shot|gauss|storm|force) weapons|(?:(?:unit|model)'s|bearer'?s) (?!ranged|melee|weapons|attacks)[\w' -]+? weapons? (?:have|has)/i.test(s)) cond = s;
    const filter = /\bmelee (?:attack|weapon)/i.test(s) ? 'melee' : /\branged (?:attack|weapon)|shooting phase/i.test(s) ? 'ranged' : /fight phase/i.test(s) ? 'melee' : null;
    const scope = unit && !(/^each time the bearer (?!'s)|equipped by (?:the bearer|this model)|^(?:the bearer|this model)(?!'?s? unit)/i.test(s) || (attacking && !/models in/i.test(s) && /(?:this model'?s|the bearer'?s?) (?:melee |ranged |psychic )?(?:weapons|attacks)/i.test(s))) ? 'unit' : 'model';
    const base = { scope, cond, leading: !!leading, leads: rest || null, text: s };
    const abilities = !cond && !attacking && !attacked && /\b(has|have|gains?)\b/i.test(s) ? [...s.replace(/using (?:its|the) Deep Strike/gi, '').matchAll(ABIL)].map(x => x[1]) : [];
    const kws = !cond ? [...s.matchAll(/\b(?:has|have|gains?) the ([A-Z][\w' -]*?) keyword/g)].map(x => x[1]).filter(k => !/ability/.test(k)) : [];
    if (abilities.length || kws.length) out.push({ ...base, when: 'stat', filter: null, mods: {}, abilities, kws });
    const w = {}, st = {}, hitBy = {};
    for (const [k, v] of Object.entries(m)) {
      if (attacked && k === 'd') hitBy.dmg = -1;
      else if (attacked) hitBy[k] = k === 'ap' && /worsen/i.test(s) ? -Math.abs(v) : v;
      else if ((k === 'inv' || k === 'fnp') && (cond || /against (?:ranged|melee) attacks/i.test(s))) hitBy[k] = v;
      else if (['w', 't', 'sv', 'mv', 'oc', 'ld', 'svSet', 'ocSet', 'wSet', 'inv', 'fnp'].includes(k)) st[k] = v;
      else if (k === 'dmg' || k === 'cover' || k === 'rrSave') hitBy[k] = v;
      else if (attacking || WEAPON.has(k)) w[k] = v;
    }
    // "add 2 … instead" / "Or: if…" replaces the bonus before it: only the difference is added when switched on
    if (cond && (/\binstead\b|\bOr: /i.test(s))) { const p = out.filter(b => b.when === 'attacking' && !b.cond).at(-1); if (p) for (const k of ['a', 's', 'd', 'ap']) if (w[k] && p.mods[k]) w[k] -= p.mods[k]; }
    if (Object.keys(w).length) out.push({ ...base, when: 'attacking', filter, mods: w });
    if (Object.keys(hitBy).length) out.push({ ...base, when: 'attacked', filter: /against ranged/i.test(s) ? 'ranged' : /against melee/i.test(s) ? 'melee' : filter, mods: hitBy });
    if (st.w && scope === 'unit' && Object.keys(st).length > 1) { out.push({ ...base, scope: 'model', when: 'stat', filter: null, mods: { w: st.w } }); delete st.w; }
    if (Object.keys(st).length) out.push({ ...base, when: 'stat', filter: null, mods: st });
  }
  cache.set(enh.desc, out);
  return out;
}

const num = v => parseInt(String(v)) || 0;
const put = (v, n) => String(v).replace(/\d+/, d => Math.max(0, +d + n));
/** The bearer's datasheet with its own permanent bonuses filled in (wounds, save, Feel No Pain, abilities…). */
export function withEnhancement(data, enh, { bearer = true } = {}) {
  const list = bonusesOf(enh).filter(b => b.when === 'stat' && !b.cond && (bearer ? true : b.scope === 'unit'));
  if (!list.length) return data;
  const d = { ...data, models: data.models.map(m => ({ ...m })), abilities: [...data.abilities], keywords: [...data.keywords] };
  for (const b of list) {
    const add = name => {
      const x = /^(Stealth|Deep Strike|Infiltrators|Lone Operative|Fights First|Hover|Scouts|Deadly Demise|Feel No Pain)\s*(.*)$/.exec(name);
      if (!d.abilities.some(a => a.name.toLowerCase().startsWith(x[1].toLowerCase()))) d.abilities.push({ name: x[1], desc: `From the ${enh.name} enhancement.`, type: 'Core', param: x[2] || '', from: enh.name });
    };
    (b.abilities || []).forEach(add);
    for (const k of b.kws || []) if (!d.keywords.some(x => x.toLowerCase() === k.toLowerCase())) d.keywords.push(k);
    if (b.scope !== 'model') continue;   // bonuses for the whole unit only last while the bearer lives
    const m = b.mods;
    for (const x of d.models) {
      if (m.wSet) x.W = m.wSet;
      if (m.w) x.W = num(x.W) + m.w;
      if (m.t) x.T = num(x.T) + m.t;
      if (m.ocSet) x.OC = m.ocSet;
      if (m.oc) x.OC = Math.max(0, num(x.OC) + m.oc);
      if (m.mv) x.M = put(x.M, m.mv);
      if (m.ld) x.Ld = put(x.Ld, -m.ld);
      if (m.sv) x.Sv = put(x.Sv, -m.sv);
      if (m.svSet) x.Sv = Math.min(num(x.Sv) || 7, m.svSet) + '+';
      if (m.inv) x.inv = Math.min(num(x.inv) || 7, m.inv) + '+';
    }
    if (m.fnp) { d.abilities = d.abilities.filter(a => !/feel no pain/i.test(a.name) || num(a.param || a.name.replace(/\D/g, '')) < m.fnp); if (!d.abilities.some(a => /feel no pain/i.test(a.name))) d.abilities.push({ name: 'Feel No Pain', desc: `From the ${enh.name} enhancement.`, type: 'Core', param: m.fnp + '+', from: enh.name }); }
  }
  return d;
}

/** Bonuses in force on a unit now: the bearer is alive (and leading, when the rule asks for it). */
export function liveBonuses(members, state) {
  const alive = i => !state || state.models.some(m => (m.m ?? 0) === i && m.w > 0);
  return members.flatMap((x, mi) => (x.enhancement && alive(mi)
    ? bonusesOf(x.enhancement).filter(b => !b.leading || members.some((y, i) => i !== mi && y.role === 'bodyguard' && alive(i))).map(b => ({ ...b, mi, bearer: x.name, name: x.enhancement.name })) : []));
}

/** The part of the text a player activates, for the Use button ('' when there is none). */
export function activatedText(enh) {
  const all = clauses(enh?.desc), i = all.findIndex(c => ACTIVATED.test(c.text));
  return i < 0 ? '' : all.slice(i).map(c => c.text).join(' ');
}

/** CP saved when a stratagem targets the bearer's unit ("that use is -1 CP", "for 0CP"). */
export function cpDiscount(enh, stratName, cost) {
  const t = clean(enh?.desc);
  if (!t || !stratName) return 0;
  const near = t.split(/(?=When you target|You can target|you can target|In addition)/);
  for (const p of near) {
    if (!p.toLowerCase().includes(stratName.toLowerCase()) || /your opponent targets/i.test(p) || !/target (this unit|the bearer'?s unit|this model|the bearer)/i.test(p)) continue;
    if (/for 0 ?CP/i.test(p)) return cost;
    if (/that use is -\s?1 ?CP/i.test(p)) return Math.min(1, cost);
  }
  return 0;
}

/** "On a 2+, set the bearer back up…": { need, wounds: number|'full'|'half'|'D3'… } or null. */
export function comesBack(text) {
  const t = clean(text);
  if (!/set (?:the bearer|this model|it|up this model)[^.]*(?:back )?up|set up this model/i.test(t) || !/destroyed/i.test(t)) return null;
  const need = +(/on an? (\d)\+/i.exec(t) || [])[1] || 0;
  const w = /with (?:its )?(full|half|D3|D6|\d+)[^.]*?wounds?/i.exec(t);
  const test = /leadership test/i.test(t);
  if (!need && !test) return null;
  return { need, wounds: !w ? 'full' : /^\d+$/.test(w[1]) ? +w[1] : w[1].toLowerCase(), test };
}
