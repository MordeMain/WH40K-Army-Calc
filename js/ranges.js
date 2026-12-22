// Aura / ability ranges drawn as circles inside circles, scaled in inches around the model.
import { h } from './ui.js';
import { auraOf } from './triggers.js';

// Nurgle's Gift: Contagion Range by battle round (1st, 2nd, 3rd onwards), and the smaller Boarding Actions version.
export const CONTAGION = [3, 6, 9];
const CONTAGION_BOARDING = [1, 3, 6];
const BOARDING_DETACHMENTS = /vectors of decay|arch-contaminators|unclean uprising/i;
export const contagionSteps = detachments => ((detachments || []).some(d => BOARDING_DETACHMENTS.test(d.name)) ? CONTAGION_BOARDING : CONTAGION);
export const isContagion = name => /nurgle.s gift/i.test(name || '');

const THEME = {
  DG: ['#9bbf3a', '#5d7a1c'], CSM: ['#d64a3a', '#8a1f16'], WE: ['#e0342a', '#7d100b'], TS: ['#38b6e0', '#1a5f9c'], EC: ['#d65fc0', '#7c2c78'], CD: ['#c04ad0', '#6b1f85'],
  NEC: ['#4be07c', '#157a3a'], ORK: ['#6fc043', '#33691e'], TAU: ['#e8a13c', '#9a5a12'], TYR: ['#b765d8', '#5e2a80'], GC: ['#b765d8', '#5e2a80'], SM: ['#5a9be0', '#234f8c'],
  GK: ['#a9c4dc', '#4d6b86'], AC: ['#e6bd4a', '#8a6a14'], AS: ['#e2574a', '#7a1a14'], AM: ['#9aa86a', '#4c5a2c'], AdM: ['#d8583c', '#7a2413'], AE: ['#49c5c0', '#1c6d6a'],
  DRU: ['#8c6be0', '#3f2a86'], LoV: ['#e0923c', '#82480f'], QI: ['#6f9bd0', '#2d4f7c'], QT: ['#d0603c', '#7a2a10'], AoI: ['#d8b45a', '#7c6120'], TL: ['#c9a25a', '#70551f'],
};
export const theme = factionId => THEME[factionId] || ['#ff8a4c', '#7d3414'];

/**
 * Rings: [{ r (inches), label, dashed, ghost, from (animate from this radius), hot }]. The biggest ring fills the picture.
 */
export function ringGraphic(rings, { factionId, size = 190, caption = '' } = {}) {
  const [hi, lo] = theme(factionId);
  const list = [];
  for (const x of rings.filter(y => y.r > 0)) {   // rules with the same reach share one circle
    const same = list.find(y => y.r === x.r && !y.ghost === !x.ghost);
    if (same) Object.assign(same, { label: [same.label, x.label].filter(Boolean).join(' · '), dashed: same.dashed && x.dashed, hot: same.hot || x.hot });
    else list.push({ ...x });
  }
  list.sort((a, b) => b.r - a.r);
  if (!list.length) return null;
  const R = 92, max = list[0].r;
  const scale = r => 9 + (R - 9) * (r / max);   // the model's base is the small disc in the middle
  const usedY = [];
  const parts = list.map((x, i) => {
    const rad = scale(x.r), grow = x.from ? scale(x.from) : null;
    const anim = grow != null ? `<animate attributeName="r" from="${grow}" to="${rad}" dur="1.6s" begin="0.35s" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines=".2 .8 .2 1"/>` : '';
    const pulse = x.hot ? `<circle cx="100" cy="100" r="${rad}" fill="none" stroke="${hi}" stroke-width="2"><animate attributeName="r" values="${Math.max(9, rad * .35)};${rad}" dur="2.6s" repeatCount="indefinite"/><animate attributeName="opacity" values=".7;0" dur="2.6s" repeatCount="indefinite"/></circle>` : '';
    return `<circle cx="100" cy="100" r="${grow ?? rad}" fill="${x.ghost ? 'none' : lo}" fill-opacity="${x.ghost ? 0 : .22 + i * .1}" stroke="${x.ghost ? '#7d837f' : hi}" stroke-opacity="${x.ghost ? .6 : 1}" stroke-width="${x.hot ? 2.4 : 1.4}" ${x.dashed || x.ghost ? 'stroke-dasharray="5 4"' : ''}>${anim}</circle>${pulse}`;
  }).join('');
  const labels = [...list].reverse().map(x => {
    let y = 100 - scale(x.r) + 4;
    while (usedY.some(v => Math.abs(v - y) < 12)) y -= 12;
    if (y < 7) y = 7;
    usedY.push(y);
    const w = String(x.r).length * 7 + 12;
    return `<rect x="${100 - w / 2}" y="${y - 6}" width="${w}" height="12" rx="2" fill="#0d0f10" stroke="${x.ghost ? '#555b5a' : hi}" stroke-width=".8"/><text x="100" y="${y + 3.4}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${x.ghost ? '#858b89' : '#fff'}">${x.r}"</text>`;
  }).join('');
  return h('div', { class: 'rings' },
    h('div', { style: { width: size + 'px', maxWidth: '100%', margin: '0 auto' }, html: `<svg viewBox="0 0 200 200" width="100%" role="img" aria-label="Ranges ${list.map(x => x.r + ' inches').join(', ')}">${parts}<circle cx="100" cy="100" r="7" fill="#ece6d8" stroke="#000"/><circle cx="100" cy="100" r="2.5" fill="${lo}"/>${labels}</svg>` }),
    caption ? h('div', { class: 'rings-cap' }, caption) : null,
    list.some(x => x.label) ? h('div', { class: 'rings-key' }, list.filter(x => x.label).map(x => h('div', {}, h('b', { style: { color: x.ghost ? '' : hi } }, x.r + '"'), ' ', x.label))) : null);
}

/** Every fixed range on a member's datasheet: auras, Synapse, and other abilities that reach N inches. */
export function memberRanges(m) {
  const out = [];
  for (const a of [...(m.data?.abilities || []), ...(m.enhancement ? [{ ...m.enhancement, type: 'Enhancement' }] : [])]) {
    if (a.type === 'Core' || isContagion(a.name)) continue;
    if (a.type === 'Wargear' && !((m.wargear || {})[a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim()] > 0)) continue;
    const name = a.name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
    if (/^synapse$/i.test(name)) { if ((m.data.keywords || []).some(k => /^synapse$/i.test(k))) out.push({ name, r: 6, aura: 'friendly' }); continue; }
    if (a.type === 'Faction') continue;
    const aura = auraOf(a);
    if (aura?.range) { out.push({ name, r: aura.range, aura: aura.side }); continue; }
    const t = (a.desc || '').replace(/<[^>]*>/g, ' ');
    const x = /within (\d+)"/i.exec(t);
    if (x && +x[1] > 0) out.push({ name, r: +x[1], aura: null });
  }
  return out;
}
