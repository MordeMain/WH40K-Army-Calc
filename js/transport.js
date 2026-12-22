// Transports (core rules 18): who fits inside, how much room they take and how they get out.
import { membersOf } from './rules.js';

const plain = t => (t || '').replace(/<br\s*\/?>|<\/?(li|p|ul)[^>]*>/gi, ' ').replace(/<[^>]*>/g, '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const splitAlts = t => t.split(/\s*[/,]\s*(?:and |or )?|\s+(?:and|or)\s+/i).map(x => x.replace(/\b(models?|units?|the)\b/gi, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
const stem = w => w.toLowerCase().replace(/^['"-]+|['"-]+$/g, '').replace(/s$/, '');

/** Does this datasheet have every word of the keyword phrase? */
function hasKw(data, phrase) {
  const kws = [...data.keywords, ...data.factionKeywords, data.name].filter(Boolean).flatMap(k => plain(k).split(/[\s-]+/)).map(stem);
  return phrase.split(/[\s-]+/).map(stem).filter(Boolean).every(w => kws.includes(w));
}

const cache = new Map();
/** Capacity of a transport datasheet: pools of space, what takes more space and what can't go in. */
export function transportInfo(data) {
  if (!data?.transport) return null;
  if (cache.has(data.transport)) return cache.get(data.transport);
  const text = plain(data.transport);
  const pools = [], weights = [];
  let cannot = [], except = [], m;
  const cut = text.split(/(?:Before the battle|At the start of the Declare)/i)[0];
  // brackets: "(excluding X models)" inside "cannot transport" are exceptions, elsewhere they are bans
  for (const sen of cut.split(/\.\s+|\.$/).filter(Boolean)) {
    if (/^(If|While) /.test(sen)) continue;
    if ((m = /cannot (?:transport|be) ([^(]*)(?:\(excluding ([^)]*)\))?([^(]*)/i.exec(sen))) {
      cannot.push(...splitAlts((m[1] + ' ' + (m[3] || '')).replace(/,? and it cannot transport/gi, ',').replace(/models that can /gi, '')));
      if (m[2]) except.push(...splitAlts(m[2]));
      continue;
    }
    if ((m = /Each (.*?)\s*models? (with a Wounds characteristic of more than 1 )?takes? (?:up )?the space of (\d+)/i.exec(sen))) {
      weights.push({ alts: splitAlts(m[1]), multiW: !!m[2], n: +m[3] });
      continue;
    }
    if ((m = /\(excluding ([^)]*)\)/i.exec(sen))) cannot.push(...splitAlts(m[1]));
    const body = sen.replace(/\([^)]*\)/g, ' ');
    if ((m = /capacity of (\d+) models from the following units:? (.*)/i.exec(body))) { pools.push({ n: +m[1], alts: splitAlts(m[2]) }); continue; }
    if (/^Or (?!\d)/.test(body) && pools.length) { pools[0].alts.push(...splitAlts(body.slice(3))); continue; }
    if (!/transport/i.test(body) && !/^(and|or) \d/i.test(body)) continue;
    for (const p of body.matchAll(/(\d+)\s+([^\d]+?)\s+(models?|units?)\b(?:\s+with a Wounds characteristic of (\d+) or less)?/g)) {
      const before = body.slice(0, p.index);
      pools.push({ n: +p[1], alts: splitAlts(p[2]), unit: /unit/i.test(p[3]), maxW: p[4] ? +p[4] : 0, alone: /(^|\s)or\s*$/i.test(before) || /instead/i.test(before) });
    }
  }
  const out = pools.length ? { pools, weights, cannot, except, total: pools.filter(p => !p.alone).reduce((t, p) => t + p.n, 0) } : null;
  cache.set(data.transport, out);
  return out;
}

const woundsOf = d => parseInt(d.models?.[0]?.W) || 1;
function spaceOf(info, d) {
  return info.weights.reduce((n, w) => ((!w.multiW || woundsOf(d) > 1) && (!w.alts.length || w.alts.some(a => hasKw(d, a))) ? Math.max(n, w.n) : n), 1);
}
const poolTakes = (p, d) => p.alts.some(a => hasKw(d, a)) && (!p.maxW || woundsOf(d) <= p.maxW);

/** Can this kind of unit travel in it at all (ignoring how full it is)? */
export function canCarry(info, unit) {
  return !!info && !unit.data.transport && membersOf(unit).every(x => info.pools.some(p => poolTakes(p, x.data))
    && (!info.cannot.some(c => hasKw(x.data, c)) || info.except.some(e => hasKw(x.data, e))));
}
/** cargo = [{unit, counts: models left in each member}]. Returns the space used, or null if they don't all fit. */
export function packing(info, cargo) {
  const items = cargo.flatMap(({ unit, counts }) => membersOf(unit).map((x, i) => ({ d: x.data, n: counts[i], first: i === 0 }))).filter(x => x.n > 0);
  const setups = [info.pools.filter(p => !p.alone), ...info.pools.filter(p => p.alone).map(p => [p])].filter(s => s.length);
  for (const pools of setups) {
    const left = pools.map(p => p.n);
    const place = i => {
      if (i === items.length) return true;
      const it = items[i];
      return pools.some((p, k) => {
        if (!poolTakes(p, it.d)) return false;
        const need = p.unit ? (it.first ? 1 : 0) : it.n * spaceOf(info, it.d);
        if (left[k] < need) return false;
        left[k] -= need;
        if (place(i + 1)) return true;
        left[k] += need;
        return false;
      });
    };
    if (place(0)) return { used: pools.reduce((t, p, k) => t + p.n - left[k], 0), total: pools.reduce((t, p) => t + p.n, 0) };
  }
  return null;
}
export const isDedicated = data => (data.keywords || []).some(k => /^dedicated transport$/i.test(k));
export const firingDeck = data => +((data.abilities || []).find(a => /^firing deck/i.test(a.name))?.param) || 0;

/** Ways out besides the core ones, from the transport's own rules: { moved: 'assault', advanced: 'shock' }. */
export function specialDisembark(data) {
  const out = {};
  for (const a of data.abilities || []) {
    const t = plain(a.desc);
    if (/assault disembark move/i.test(t) && /normal move/i.test(t)) out.moved = { name: a.name, deep: /deep strike/i.test(t) };
    if (/shock disembark move/i.test(t) && /advance/i.test(t)) out.advanced = { name: a.name, cost: (/spend (1 Pain token)/i.exec(t) || [])[1] };
  }
  return out;
}
