// Strategic reserves (core rules 20): who has to start there, and when and how units arrive.
import { membersOf } from './rules.js';

const plain = t => (t || '').replace(/<[^>]*>/g, ' ').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const hasKw = (u, re) => membersOf(u).some(m => (m.data.keywords || []).some(k => re.test(k)));
export const isAircraft = u => hasKw(u, /^aircraft$/i);
export const isFortification = u => hasKw(u, /^fortifications?$/i);

/** The unit's own reserve rules: { must, early, free, assault, name }. */
export function reserveRules(u) {
  const out = { must: false, early: false, free: false, assault: false, name: '' };
  for (const m of membersOf(u)) for (const a of [...m.data.abilities, ...(m.enhancement ? [m.enhancement] : [])]) {
    if (a.type === 'Core') continue;
    const t = plain(a.desc);
    if (/must (?:start|begin) the battle in (?:strategic )?reserves/i.test(t)) { out.must = true; out.name = a.name; }
    if (/first movement phase,? (?:this|that) unit can make an ingress move|your first, second or third movement phase/i.test(t)) { out.early = true; out.name = a.name; }
    if (/neither it nor any units embarked within it are counted/i.test(t)) out.free = true;
    if (/make a disembark\/assault disembark move/i.test(t)) out.assault = true;
  }
  return out;
}
/** Why this unit has to start in reserves ('' = the player decides). */
export const mustReserve = u => (isAircraft(u) ? 'Aircraft always start in reserves' : reserveRules(u).must ? `${reserveRules(u).name}: must start in reserves` : '');

/** Stratagem target "…unit that is in strategic reserves". */
export const inReserveText = t => /\b(?:in|from) (?:strategic )?reserves?\b/i.test(plain(t));
/** Rules that take a unit off the table: "place your unit in strategic reserves". */
export const putsInReserve = t => /\b(?:place|put|remove)\b[^.]*\b(?:into|in) (?:strategic )?reserves/i.test(plain(t));
