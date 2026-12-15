// Builds the app's JSON data from Wahapedia's 11th edition CSV export.
// Usage:  node tools/build-data.mjs            (uses CSVs already in ./raw)
//         node tools/build-data.mjs --download (fetches fresh CSVs first)
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const RAW = path.join(ROOT, 'raw');
const OUT = path.join(ROOT, 'data');
const BASE = 'https://wahapedia.ru/wh40k11ed/';
const FILES = ['Factions', 'Source', 'Datasheets', 'Datasheets_abilities', 'Datasheets_keywords', 'Datasheets_models',
  'Datasheets_options', 'Datasheets_wargear', 'Datasheets_unit_composition', 'Datasheets_models_cost',
  'Datasheets_stratagems', 'Datasheets_enhancements', 'Datasheets_detachment_abilities', 'Datasheets_leader',
  'Stratagems', 'Abilities', 'Enhancements', 'Detachment_abilities', 'Detachments', 'Last_update'];

if (process.argv.includes('--download')) {
  fs.mkdirSync(RAW, { recursive: true });
  for (const f of FILES) {
    const res = await fetch(BASE + f + '.csv');
    if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
    fs.writeFileSync(path.join(RAW, f + '.csv'), Buffer.from(await res.arrayBuffer()));
    console.log('downloaded', f);
    await new Promise(r => setTimeout(r, 800));
  }
}

function readCsv(name) {
  const text = fs.readFileSync(path.join(RAW, name + '.csv'), 'utf8').replace(/^﻿/, '');
  const lines = text.split(/\r?\n/).filter(l => l.length);
  const head = lines[0].split('|');
  return lines.slice(1).map(l => {
    const cells = l.split('|');
    const o = {};
    head.forEach((h, i) => { if (h) o[h] = (cells[i] ?? '').trim(); });
    return o;
  });
}
const group = (rows, key) => {
  const m = new Map();
  for (const r of rows) { const k = r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
};
// keep a small safe subset of HTML
function clean(html = '') {
  return html
    .replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '')
    .replace(/<a [^>]*>([\s\S]*?)<\/a>/gi, '$1')
    .replace(/<(\/?)(b|i|br|ul|li|p|span|table|tr|td|th|tbody)(\s[^>]*)?>/gi, (m, slash, tag, attrs = '') => {
      const cls = /class="(kwb|kwb2|kwbu|redfont|tooltip\w*)"/.exec(attrs);
      return `<${slash}${tag.toLowerCase()}${!slash && cls ? ` class="${cls[1]}"` : ''}>`;
    })
    .replace(/<(?!\/?(b|i|br|ul|li|p|span|table|tr|td|th|tbody)\b)[^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const text = (html = '') => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const num = v => (v === '' || v == null || isNaN(+v) ? v : +v);

const factions = readCsv('Factions');
const sources = new Map(readCsv('Source').map(s => [s.id, s]));
const datasheets = readCsv('Datasheets').filter(d => d.virtual !== 'true');
const dsAbil = group(readCsv('Datasheets_abilities'), 'datasheet_id');
const dsKw = group(readCsv('Datasheets_keywords'), 'datasheet_id');
const dsModels = group(readCsv('Datasheets_models'), 'datasheet_id');
const dsOpts = group(readCsv('Datasheets_options'), 'datasheet_id');
const dsGear = group(readCsv('Datasheets_wargear'), 'datasheet_id');
const dsComp = group(readCsv('Datasheets_unit_composition'), 'datasheet_id');
const dsCost = group(readCsv('Datasheets_models_cost'), 'datasheet_id');
const dsStrat = group(readCsv('Datasheets_stratagems'), 'datasheet_id');
const dsEnh = group(readCsv('Datasheets_enhancements'), 'datasheet_id');
const leaders = group(readCsv('Datasheets_leader'), 'leader_id');
const abilities = new Map();
for (const a of readCsv('Abilities')) if (!abilities.has(a.id)) abilities.set(a.id, a);
const allAbilities = readCsv('Abilities');
const stratagems = readCsv('Stratagems');
const enhancements = readCsv('Enhancements');
const detAbil = readCsv('Detachment_abilities');
const detachments = readCsv('Detachments');
const updated = readCsv('Last_update')[0]?.last_update ?? '';

function buildUnit(d) {
  const src = sources.get(d.source_id);
  const weapons = [];
  for (const w of (dsGear.get(d.id) || []).sort((a, b) => a.line - b.line)) {
    const full = text(w.name);
    const parts = full.split(/\s[-–—]\s/);
    const [base, prof] = parts.length > 1 ? [parts[0], parts.slice(1).join(' - ')] : [full, ''];
    const profile = {
      name: prof || full, range: w.range === 'Melee' ? 'Melee' : num(w.range), type: w.type,
      A: num(w.A), BS: w.BS_WS === '-' || w.BS_WS === '' ? null : num(w.BS_WS), S: num(w.S), AP: num(w.AP), D: num(w.D),
      kw: text(w.description),
    };
    const last = weapons[weapons.length - 1];
    if (+w.line_in_wargear > 1 && last && last.name === base) last.profiles.push(profile);
    else weapons.push({ name: base, type: w.type, profiles: [profile] });
  }
  for (const w of weapons) if (w.profiles.length === 1) w.profiles[0].name = w.name;
  const seenCost = new Set();
  const costs = [];
  for (const c of dsCost.get(d.id) || []) {
    if (!c.cost) continue;
    const k = c.description + '|' + c.cost;
    if (seenCost.has(k)) continue;
    seenCost.add(k);
    costs.push({ desc: text(c.description), cost: +c.cost });
  }
  const abil = (dsAbil.get(d.id) || []).map(a => {
    const ref = a.ability_id ? abilities.get(a.ability_id) : null;
    return {
      name: text(a.name || ref?.name || ''), desc: clean(a.description || ref?.description || ''),
      type: a.type, param: a.parameter || '',
    };
  }).filter(a => a.name);
  const kws = dsKw.get(d.id) || [];
  return {
    id: d.id, name: text(d.name), role: d.role || 'Other', support: d.is_support === 'true', legends: /legends/i.test(src?.name || ''),
    source: src?.name || '', loadout: clean(d.loadout), transport: clean(d.transport),
    leaderHead: clean(d.leader_head), leaderFooter: clean(d.leader_footer),
    damaged: d.damaged_w ? { w: d.damaged_w, desc: clean(d.damaged_description) } : null,
    composition: (dsComp.get(d.id) || []).map(c => text(c.description)),
    models: (dsModels.get(d.id) || []).map(m => ({
      name: text(m.name), M: m.M, T: num(m.T), Sv: m.Sv, inv: m.inv_sv && m.inv_sv !== '-' ? m.inv_sv.replace(/\+?$/, '+') : '',
      invDesc: text(m.inv_sv_descr), W: num(m.W), Ld: m.Ld, OC: num(m.OC), base: m.base_size,
    })),
    costs, weapons, abilities: abil,
    keywords: [...new Set(kws.filter(k => k.is_faction_keyword !== 'true').map(k => k.keyword))],
    factionKeywords: [...new Set(kws.filter(k => k.is_faction_keyword === 'true').map(k => k.keyword))],
    options: (dsOpts.get(d.id) || []).map(o => clean(o.description)),
    leads: (leaders.get(d.id) || []).map(l => l.attached_id),
    stratagems: (dsStrat.get(d.id) || []).map(s => s.stratagem_id),
    enhancements: (dsEnh.get(d.id) || []).map(s => s.enhancement_id),
    link: d.link,
  };
}
const strat = s => ({
  id: s.id, name: text(s.name), type: text(s.type), cp: num(s.cp_cost), turn: s.turn, phase: s.phase,
  legend: text(s.legend), desc: clean(s.description), detachmentId: s.detachment_id || null,
});

fs.mkdirSync(path.join(OUT, 'f'), { recursive: true });
const index = { updated, edition: '11th', factions: [] };

for (const f of factions) {
  const units = datasheets.filter(d => d.faction_id === f.id).map(buildUnit).sort((a, b) => a.name.localeCompare(b.name));
  const dets = detachments.filter(d => d.faction_id === f.id).map(d => ({
    id: d.id, name: text(d.name), legend: text(d.legend), type: d.type, dp: num(d.dp), disposition: d.force_disposition,
    rules: detAbil.filter(a => a.detachment_id === d.id).map(a => ({ id: a.id, name: text(a.name), desc: clean(a.description) })),
    enhancements: enhancements.filter(e => e.detachment_id === d.id).map(e => ({
      id: e.id, name: text(e.name), cost: num(e.cost), upgrade: e.upgrade === 'true', desc: clean(e.description),
    })),
    stratagems: stratagems.filter(s => s.detachment_id === d.id).map(strat),
  })).filter(d => d.rules.length || d.stratagems.length || d.enhancements.length);
  const factionRules = allAbilities.filter(a => a.faction_id === f.id && a.description)
    .map(a => ({ id: a.id, name: text(a.name), desc: clean(a.description) }));
  const data = { id: f.id, name: text(f.name), updated, units, detachments: dets, factionRules };
  fs.writeFileSync(path.join(OUT, 'f', f.id + '.json'), JSON.stringify(data));
  index.factions.push({ id: f.id, name: data.name, units: units.length, detachments: dets.length });
}
index.factions.sort((a, b) => a.name.localeCompare(b.name));
index.coreStratagems = stratagems.filter(s => /^000010810/.test(s.id)).map(strat);
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index));
console.log('built', index.factions.length, 'factions, updated', updated);
