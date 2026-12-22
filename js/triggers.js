// Finds when abilities, army rules and stratagems could go off, from their rules text.
// The game screen raises a prompt ("!") for each one when the matching game event happens; the
// player confirms the conditions (range, keywords…) and the app applies what it can.

const plain = h => (h || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const PH = { command: 'command', movement: 'movement', shooting: 'shooting', charge: 'charge', fight: 'fight' };

/**
 * Trigger events in a rules text. Kinds:
 *  phase {phase, at: start|end|during, whose: own|opp|any}
 *  move {who: own|enemy}  charge {who}  targeted  destroyedOwn  destroysEnemy  selShoot  selFight
 * When an event trigger also names a phase ("In your opponent's Shooting phase, when…"), that phase
 * is kept as a filter (phases) instead of being its own trigger.
 */
export function triggersOf(text) {
  // "can shoot as if it were your Shooting phase" says how, not when
  const t = plain(text).replace(/,? as if it were (?:your|the) (?:command|movement|shooting|charge|fight) phase/gi, '');
  const events = [];
  const add = e => { if (!events.some(x => x.kind === e.kind && x.who === e.who)) events.push(e); };
  const U = "(?:(?!\\benemy\\b)[\\w'\" ,./-])*?";   // keywords (and a range like 6\") between "friendly" and "unit"
  const EV = [
    ['targeted', 'own', new RegExp(`enemy unit (has )?selected its targets|enemy unit (that )?targets? (a|one or more) friendly|that targeted a friendly|(friendly|your|this)${U}unit${U} is selected as the target|targets one or more units from your army`, 'i')],
    ['shot', 'enemy', /enemy unit has shot|enemy unit is selected to shoot, after that unit has shot/i],
    ['shot', 'own', new RegExp(`friendly${U}unit has shot|(this|your) unit has shot`, 'i')],
    ['fought', 'enemy', /enemy unit has (resolved its attacks|(shot or )?fought)/i],
    ['fought', 'own', new RegExp(`friendly${U}unit has (resolved its attacks|fought)`, 'i')],
    ['selShoot', 'own', new RegExp(`(friendly|this|your|an?)${U}unit (from your army )?is selected to shoot|when (it|this unit) is selected to shoot`, 'i')],
    ['selFight', 'own', new RegExp(`(friendly|this|your|an?)${U}unit (from your army )?is selected to fight|when (it|this unit) is selected to fight`, 'i')],
    ['chargeDeclare', 'enemy', /enemy unit (has )?declare[sd]? a charge/i],
    ['charge', 'enemy', /enemy unit (ends|makes|has made) a charge move/i],
    ['charge', 'own', new RegExp(`(friendly|this|your|that)${U}unit (ends|makes) a charge move|just after (it|this unit|a friendly${U}unit) (has )?(made|makes|ends) a charge move|(this|your|friendly)${U}unit declares? a charge`, 'i')],
    ['move', 'enemy', /enemy unit (ends|makes|starts) an? (normal|advance|fall[- ]back|move)|enemy unit ends a move|enemy units? (ends?|makes?) an? [\w ,-]*?(normal|advance|fall[- ]back)/i],
    ['move', 'own', new RegExp(`(friendly|this|your|that)${U}(unit|model) (ends|makes) an? (normal|advance|fall[- ]back)|selected to make a fall-back|from your army falls back`, 'i')],
    ['arrive', 'enemy', /enemy unit (?:is set up|arrives)\b/i],
    ['arrive', 'own', /(?:when|each time|just after) (?:this|that|your|the bearer's) (?:unit|model) (?:is set up on the battlefield(?!,? (?:from|using)[^.]*it can be set up| using[^.]*set up anywhere)|arrives from (?:strategic )?reserves(?!, it can be set up)|ends an ingress move)/i],
    ['destroyedOwn', 'own', new RegExp(`enemy unit destroys an?${U}unit from your army|(unit|model) from your army (that )?(was|is) (just )?destroyed|was just destroyed`, 'i')],
    ['bearerDestroyed', 'own', /(when|if|first time|in which) (the bearer|this model) is destroyed/i],
    ['destroysEnemy', 'own', new RegExp(`(this|your|that|a)${U}unit (from your army )?destroys (an|one or more) enemy unit`, 'i')],
  ];
  for (const [kind, who, re] of EV) if (re.test(t)) add(kind === 'arrive' && /set up on the battlefield using the deep strike ability/i.test(t) ? { kind, who, deep: true } : { kind, who });
  // a friendly charge trigger only counts when no enemy charge matched the same words
  if (events.some(e => e.kind === 'chargeDeclare') && /declares? a charge/i.test(t) && !/(friendly|this|your)[\w' /-]*?unit declares? a charge/i.test(t)) events.splice(events.findIndex(e => e.kind === 'charge' && e.who === 'own'), events.some(e => e.kind === 'charge' && e.who === 'own') ? 1 : 0);
  const phases = [];
  const first = t.replace(/^[^.]{0,140}?\bonly\.\s*/i, '').replace(/^\([^)]*\)\s*/, '').split(/(?<=[.:])\s+(?=[A-Z])/)[0];   // the trigger is in the first sentence
  const re = /\b(?:(?:at the )?(start|end) of |in |during )?(either player's |each |your opponent's |your |the |any )(command|movement|shooting|charge|fight) phase/gi;
  let m;
  while ((m = re.exec(first))) {
    const w = (m[2] || '').toLowerCase();
    phases.push({ phase: PH[m[3].toLowerCase()], at: m[1] ? m[1].toLowerCase() : 'during', whose: /opponent/.test(w) ? 'opp' : /your/.test(w) ? 'own' : 'any' });
  }
  // whole turns: the start is the Command phase, the end is the end of the Fight phase
  for (const x of first.matchAll(/(?<!until (?:the )?)\b(start|end) of (your opponent's|your|any|each(?: player's)?|a|the|either player's) turn\b/gi)) { const at = x[1].toLowerCase(); phases.push({ phase: at === 'end' ? 'fight' : 'command', at, whose: /opponent/i.test(x[2]) ? 'opp' : /^your/i.test(x[2]) ? 'own' : 'any' }); }
  if (/(?<!until (?:the )?)\bstart of (?:the|each) battle round\b/i.test(first) && !/warlord/i.test(t)) phases.push({ phase: 'command', at: 'start', whose: 'any', round: true });
  if (/\b(?:start|end) of (?:the |its |this )?battle-?shock step/i.test(t) || /battle-shock step of your command phase/i.test(t)) phases.push({ phase: 'command', at: 'during', whose: 'own' });
  if (/(?:at the )?end of any phase/i.test(first)) phases.push({ phase: '*', at: 'end', whose: 'any' });
  if (events.length) return events.map(e => ({ ...e, phases }));
  return phases.map(p => ({ kind: 'phase', ...p }));
}

/** The "if / while / within" parts a player has to confirm, as short bullet points. */
export function conditionsOf(text) {
  let t = plain(text);
  const out = new Set();
  t = t.slice(0, 700);   // the rule itself, not long reference tables after it
  for (const m of t.matchAll(/\bwithin (\d+"?|engagement range)[^,.;:]{0,80}/gi)) out.add(m[0].trim());
  for (const m of t.matchAll(/\b(if|while|unless|provided)\b[^,.;:]{4,120}/gi)) {
    const c = m[0].trim();
    if (/^(if (it|you) do(es)?|if it were|if not|if so)\b/i.test(c) || /\bas if$/i.test(t.slice(0, m.index).trim())) continue;
    out.add(c);
  }
  return [...out].slice(0, 5);
}

/** Does this ability heal / bring back models? Returns the dice to roll ('D3', 'D6', or a number). */
export function healDice(text) {
  if (reanimationBoost({ name: "", desc: text }) || reanimationPlus(text) || /each time this unit.s reanimation protocols activate, you can re-roll/i.test(plain(text))) return null;   // only adds to Reanimation Protocols
  const t = plain(text);
  let m;
  if ((m = /heals? (D3|D6|\d+) wounds?/i.exec(t))) return m[1].toUpperCase();
  if ((m = /reanimating (D3|D6) wounds/i.exec(t))) return m[1].toUpperCase();
  if (/reanimation protocols activate|activates its reanimation protocols/i.test(t)) return 'D3';
  return null;
}

/**
 * Heal a unit wound by wound (Reanimation Protocols): each wound first restores a wounded model;
 * when none is wounded, it returns a destroyed model with 1 wound, which the next wounds keep healing.
 */
export function reanimate(models, n) {
  const ms = models.map(m => ({ ...m }));
  let healed = 0, returned = 0;
  for (let i = 0; i < n; i++) {
    const hurt = ms.find(m => !m.gone && m.w > 0 && m.w < m.W && !m.char) || ms.find(m => !m.gone && m.w > 0 && m.w < m.W);
    if (hurt) { hurt.w++; healed++; continue; }
    const dead = ms.find(m => !m.gone && m.w <= 0 && !m.char) || ms.find(m => !m.gone && m.w <= 0);
    if (dead) { dead.w = 1; returned++; healed++; continue; }
    break;
  }
  return { models: ms, healed, returned };
}

/** Auras: "(Aura)" abilities that affect friendly or enemy units within a range. */
export function auraOf(ability) {
  const t = plain(ability.desc);
  if (!/\(aura\)/i.test(ability.name) && !/\bwhile an? (friendly|enemy) [\w' /-]*?unit is within \d+"/i.test(t)) return null;
  const range = (/within (\d+)"/i.exec(t) || [])[1];
  const side = /while an? enemy|enemy units? (is|are) within|each enemy unit within/i.test(t) ? 'enemy' : 'friendly';
  return { range: range ? +range : null, side };
}

/** Stratagem actions beyond modifiers: bring back a just-destroyed model as its own unit. */
export const revivesModel = effectText => /set up the destroyed model|starting strength of 1/i.test(plain(effectText));
export const halfStartingWounds = effectText => /half of its starting number of wounds/i.test(plain(effectText));

/**
 * Rules of ANOTHER unit that make Reanimation Protocols heal more ("While a friendly NECRONS unit is within 3" of
 * this model, each time that unit's Reanimation Protocols activate, that unit heals an additional D3 wounds").
 * They never heal by themselves: they are added when Reanimation Protocols are rolled. Null for other rules.
 */
export function reanimationBoost(ability) {
  const t = plain(ability.desc);
  if (!/reanimation protocols/i.test(t) || !/friendly [\w' /-]*?unit/i.test(t)) return null;
  const x = /(?:heals|reanimates) (?:an additional (D3|D6|\d+) wounds?|(\d+) additional wounds?)/i.exec(t);
  if (!x) return null;
  return { extra: (x[1] || x[2]).toUpperCase(), range: +(/within (\d+)"/i.exec(t) || [])[1] || null, aura: /\(aura\)/i.test(ability.name) };
}
/** "+1 to the roll" a unit gets on its own Reanimation Protocols. */
export const reanimationPlus = text => +(/reanimation protocols, \+(\d) to the roll/i.exec(plain(text)) || [])[1] || 0;
/** Heals one chosen friendly unit instead of its own: the keywords it can choose from, or null. */
export function healTarget(text) {
  const m = /select (?:up to )?one (?:friendly|of those) ([A-Z][A-Z' /-]+?) units?\b/.exec(plain(text));
  return m ? m[1].split(/\s*\/\s*/).map(k => k.trim()) : null;
}
