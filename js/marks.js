// Small icons that tell apart units with the same datasheet (icon of despair, plasma, flamer, enhancement…).
import { h } from './ui.js';
import { wargearItems, wargearRules, membersOf } from './rules.js';

const P = {
  banner: 'M5 2v20M5 3h13l-4 4.5 4 4.5H5', flame: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z', orb: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 1v4M12 19v4M1 12h4M19 12h4',
  melta: 'M2 9h12v6H2zM14 10l8-4M14 12h8M14 14l8 4', rocket: 'M3 21l4-8 7-9 6-1-1 6-9 7zM7 13l4 4', gun: 'M2 8h20v4H12l-2 3H8l-1 5H3l1-8H2z', gatling: 'M2 7h20M2 11h20M2 15h12M14 15v5M5 15v5',
  sword: 'M4 20l3-3M5 15l4 4M8 16L20 4l1-1-1 1M8 16l-1-1L19 3h2v2L9 17z', hammer: 'M4 5h12v6H4zM9 11v11M12 11v11M16 6l4 2-4 2', axe: 'M7 22L14 4M12 3c5-2 9 1 9 6-4-1-7 0-9 2M12 3l-3 7',
  fist: 'M5 10V7h3V5h3v1h3v1h3v2h2v6l-4 6H9l-4-6z', shield: 'M12 2l8 3v7c0 5-4 8-8 10-4-2-8-5-8-10V5z', star: 'M12 2l3 7 7 .5-5.500 4.500 2 7.500-6.500-4-6.500 4 2-7.500L2 9.500 9 9z',
  skull: 'M12 2a8 8 0 0 0-5 14v4h10v-4a8 8 0 0 0-5-14zM8.500 10v2M15.500 10v2M10 20v-2M14 20v-2', drone: 'M4 12h16l-3-5H7zM12 12v4M9 18h6M12 16v2', orbgem: 'M12 2l7 7-7 13L5 9zM5 9h14', beam: 'M2 12h20M6 8l-4 4 4 4M12 6v12M17 8v8', book: 'M4 4h7l1 2 1-2h7v15h-7l-1 2-1-2H4zM12 6v13',
};
const KIND = [
  [/icon|banner|standard|vexil|totem|colours|insignia|pennant/i, 'banner'], [/flame|spewer|belcher|burna|inferno|immolat|pyre|incinerat/i, 'flame'], [/plasma|particle|gauss|tesla/i, 'orb'], [/melta|fusion|thermal/i, 'melta'],
  [/missile|rocket|launcher|grenade|mortar/i, 'rocket'], [/autocannon|heavy bolter|stubber|burst|reaper|assault cannon|gatling|chaincannon|shoota/i, 'gatling'], [/las|lance|beam|volkite|rail|ion|enlicit|synaptic|disintegrat/i, 'beam'],
  [/hammer|maul|mace|crozius/i, 'hammer'], [/axe|halberd|scythe|glaive|bubotic/i, 'axe'], [/fist|claw|klaw|gauntlet|scourge/i, 'fist'], [/shield|barrier/i, 'shield'], [/sword|blade|knife|spear|staff|sabre|talon|chain/i, 'sword'],
  [/drone/i, 'drone'], [/orb|relic|gem|crystal|resurrection/i, 'orbgem'], [/book|tome|scroll|vox|medi|reliq/i, 'book'], [/gun|rifle|bolt|pistol|carbine|cannon|blaster/i, 'gun'],
];
export function markIcon(mark) {
  if (!mark) return null;
  if (mark.num) return h('span', { class: 'mark num', title: mark.label }, String(mark.num));
  return h('span', { class: 'mark', title: mark.label, html: `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${P[mark.icon] || P.star}"/></svg>` });
}

/** What makes a unit different, most recognisable first: wargear items, enhancement, special weapons, leader, size. */
function features(u) {
  const [bg, ...rest] = membersOf(u);
  const out = [], wg = bg.wargear || {};
  const add = (label, icon) => out.push({ label, icon: icon || (KIND.find(([re]) => re.test(label)) || [, 'star'])[1] });
  for (const i of wargearItems(bg.data)) if ((wg[i.name] || 0) > 0) add(i.name);
  if (bg.enhancement) add(bg.enhancement.name, 'star');
  let defs = {};
  try { defs = wargearRules(bg.data, bg.size).defaults; } catch { /* no parsed options */ }
  for (const [w, n] of Object.entries(wg)) if (n > 0 && !(w in defs) && bg.data.weapons.some(x => x.name === w)) add(w);
  for (const m of rest) add(m.name, 'skull');
  for (const [w, n] of Object.entries(wg)) if (n > 0 && bg.data.weapons.some(x => x.name === w)) out.push({ label: `${n}× ${w}`, icon: (KIND.find(([re]) => re.test(w)) || [, 'gun'])[1] });
  return out;
}

/** Map uid → { icon, label } | { num, label } for units that share a datasheet; units on their own get none. */
export function unitMarks(units) {
  const marks = new Map(), groups = new Map();
  for (const u of units) { const k = u.data?.id; if (k) groups.set(k, [...(groups.get(k) || []), u]); }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const fs = g.map(features), taken = new Set();
    g.forEach((u, i) => {
      const own = fs[i].filter(x => !fs.some((o, j) => j !== i && o.some(y => y.label === x.label)));
      const f = own.find(x => !taken.has(x.icon));
      if (f) { taken.add(f.icon); marks.set(u.uid, f); } else marks.set(u.uid, { num: i + 1, label: own[0]?.label || 'Unit ' + (i + 1) });
    });
  }
  return marks;
}
