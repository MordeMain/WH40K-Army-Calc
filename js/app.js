import { h, clear, sheet, toast, confirmBox, promptBox, datasheet, stratCard, stepper, initials } from './ui.js';
import { loadIndex, loadFaction } from './data.js';
import { getArmies, getArmy, saveArmy, deleteArmy, uid } from './store.js';
import { sizeOptions, defaultSize, defaultWargear, canBeSecondLeader, takesTwoLeaders, wargearRules, sizeRange, warlordStatus, warlordRule, wargearItems, unitTips } from './rules.js';
import { playScreen } from './play.js';
import { startGlossary } from './glossary.js';
import { unitMarks, markIcon } from './marks.js';
import { getPhoto, avatar, photoField, loadPhotos, downloadPhotos, photosDownloaded } from './photos.js';

const app = document.getElementById('app');
startGlossary();
let cleanup = null;

function shell(title, { back, right } = {}) {
  if (cleanup) { cleanup(); cleanup = null; }
  const main = h('main', { class: 'view' });
  clear(app).append(
    h('header', { class: 'topbar' },
      back ? h('button', { class: 'icon-btn', onclick: () => (location.hash = back), 'aria-label': 'Back' }, '‹') : h('span', { class: 'icon-btn ghost' }),
      h('div', { class: 'top-title' }, title), right || h('span', { class: 'icon-btn ghost' })),
    main);
  return main;
}
export const setCleanup = fn => { cleanup = fn; };
const roleOrder = ['Epic Hero', 'Character', 'Battleline', 'Infantry', 'Mounted', 'Beast', 'Swarm', 'Monster', 'Vehicle', 'Walker', 'Transport', 'Dedicated Transport', 'Fortification', 'Other'];
const roleRank = r => { const i = roleOrder.indexOf(r); return i < 0 ? 99 : i; };

// ---------------- HOME ----------------
function home() {
  if (cleanup) { cleanup(); cleanup = null; }
  clear(app).append(h('div', { class: 'home' },
    h('div', { class: 'home-brand' }, h('div', { class: 'aquila' }, '⚜'), h('div', { class: 'home-title' }, 'WH40K ARMY CALC'), h('div', { class: 'home-sub' }, '11th Edition · data from Wahapedia')),
    h('nav', { class: 'home-menu' },
      h('a', { class: 'home-btn', href: '#/armies' }, h('span', { class: 'hb-ico' }, '⛨'), h('span', {}, h('b', {}, 'ARMIES'), h('small', {}, 'Build lists, wargear, detachments'))),
      h('a', { class: 'home-btn', href: '#/play' }, h('span', { class: 'hb-ico' }, '⚔'), h('span', {}, h('b', {}, 'PLAY'), h('small', {}, 'Battle your opponent live'))),
      h('a', { class: 'home-btn', href: '#/library' }, h('span', { class: 'hb-ico' }, '☰'), h('span', {}, h('b', {}, 'LIBRARY'), h('small', {}, 'Datasheets, stratagems, detachments'))),
      // shown until this phone has the unit photos, then it goes away
      photosDownloaded() ? null : h('button', { class: 'home-btn dl', onclick: () => downloadPhotos(() => home()) },
        h('span', { class: 'hb-ico' }, '⇩'), h('span', {}, h('b', {}, 'DOWNLOAD PHOTOS'), h('small', {}, 'Get the unit photos from your PC (same Wi-Fi)')))),
    h('div', { class: 'home-foot', id: 'upd' })));
  loadIndex().then(i => { const u = document.getElementById('upd'); if (u) u.textContent = `Data updated ${i.updated.slice(0, 10)} · app ${APP_VERSION}`; });
  checkForUpdate();
}

// ---- make sure phones run the newest version (browsers keep old copies of the files) ----
const APP_VERSION = document.querySelector('meta[name="app-version"]')?.content || 'dev';
async function checkForUpdate() {
  try {
    const html = await fetch('index.html?check=' + Date.now(), { cache: 'no-store' }).then(r => r.text());
    const latest = (/name="app-version" content="(\w+)"/.exec(html) || [])[1];
    if (!latest || latest === APP_VERSION || document.querySelector('.update-bar')) return;
    document.getElementById('app').append(h('button', {
      class: 'update-bar', onclick: () => { location.href = location.pathname + '?u=' + latest + location.hash; },
    }, '⟳ A newer version is available — tap to update'));
  } catch { /* offline */ }
}
window.addEventListener('focus', () => checkForUpdate());

// ---------------- LIBRARY ----------------
async function library() {
  const main = shell('Library', { back: '#/' });
  const idx = await loadIndex();
  main.append(h('div', { class: 'list' },
    h('a', { class: 'list-item', href: '#/library/core' }, h('div', { class: 'li-badge core' }, 'C'), h('div', { class: 'li-main' }, h('b', {}, 'Core Stratagems'), h('small', {}, idx.coreStratagems.length + ' stratagems'))),
    idx.factions.filter(f => f.units).map(f => h('a', { class: 'list-item', href: '#/library/' + f.id },
      h('div', { class: 'li-badge' }, initials(f.name)), h('div', { class: 'li-main' }, h('b', {}, f.name), h('small', {}, `${f.units} units · ${f.detachments} detachments`)), h('span', { class: 'chev' }, '›')))));
}

async function libraryCore() {
  const main = shell('Core Stratagems', { back: '#/library' });
  const idx = await loadIndex();
  main.append(h('div', { class: 'pad' }, idx.coreStratagems.map(s => stratCard(s))));
}

const libState = { tab: 'units', q: '', role: 'All', legends: false, det: '' };
async function libraryFaction(fid) {
  const f = await loadFaction(fid);
  const main = shell(f.name, { back: '#/library' });
  const tabs = h('div', { class: 'tabs' });
  const tools = h('div', { class: 'tools' });
  const out = h('div', { class: 'pad' });
  main.append(tabs, tools, out);
  const roles = ['All', ...[...new Set(f.units.map(u => u.role))].sort((a, b) => roleRank(a) - roleRank(b))];
  const draw = () => {
    clear(tabs).append(...[['units', 'Units'], ['dets', 'Detachments'], ['strats', 'Stratagems']].map(([k, l]) =>
      h('button', { class: 'tab' + (libState.tab === k ? ' on' : ''), onclick: () => { libState.tab = k; draw(); } }, l)));
    clear(tools); clear(out);
    const search = h('input', { class: 'input', placeholder: 'Search…', value: libState.q, oninput: e => { libState.q = e.target.value; drawList(); } });
    tools.append(search);
    if (libState.tab === 'units') {
      tools.append(h('div', { class: 'chips' }, roles.map(r => h('button', { class: 'chip' + (libState.role === r ? ' on' : ''), onclick: () => { libState.role = r; draw(); } }, r)),
        h('button', { class: 'chip' + (libState.legends ? ' on' : ''), onclick: () => { libState.legends = !libState.legends; draw(); } }, 'Legends')));
    }
    if (libState.tab === 'strats') {
      const sel = h('select', { class: 'input', onchange: e => { libState.det = e.target.value; drawList(); } }, h('option', { value: '' }, 'All detachments'), f.detachments.map(d => h('option', { value: d.id, selected: libState.det === d.id }, d.name)));
      tools.append(sel);
    }
    drawList();
  };
  const drawList = () => {
    clear(out);
    const q = libState.q.toLowerCase();
    if (libState.tab === 'units') {
      const list = f.units.filter(u => (libState.legends || !u.legends) && (libState.role === 'All' || u.role === libState.role) && (!q || u.name.toLowerCase().includes(q) || u.keywords.join(' ').toLowerCase().includes(q)));
      out.append(h('div', { class: 'count' }, list.length + ' units'), ...list.map(u => h('a', { class: 'list-item', href: `#/library/${fid}/u/${u.id}` },
        h('div', { class: 'li-badge' }, avatar(u.name, getPhoto(u.id))), h('div', { class: 'li-main' }, h('b', {}, u.name), h('small', {}, [u.role, u.costs[0] ? u.costs[0].cost + ' pts' : '', u.legends ? 'Legends' : ''].filter(Boolean).join(' · '))), h('span', { class: 'chev' }, '›'))));
    } else if (libState.tab === 'dets') {
      for (const d of f.detachments.filter(d => !q || d.name.toLowerCase().includes(q))) {
        out.append(h('details', { class: 'det' },
          h('summary', {}, h('b', {}, d.name), h('small', {}, [d.dp ? d.dp + ' DP' : '', d.disposition].filter(Boolean).join(' · '))),
          d.legend ? h('p', { class: 'muted' }, d.legend) : null,
          d.rules.map(r => h('div', { class: 'ab' }, h('b', {}, r.name + ': '), h('span', { html: r.desc }))),
          d.enhancements.length ? [h('div', { class: 'ds-sec' }, 'ENHANCEMENTS'), d.enhancements.map(e => h('div', { class: 'ab' }, h('b', {}, `${e.name} (${e.cost} pts)${e.upgrade ? ' · Upgrade' : ''}: `), h('span', { html: e.desc })))] : null,
          d.stratagems.length ? [h('div', { class: 'ds-sec' }, 'STRATAGEMS'), d.stratagems.map(s => stratCard(s))] : null));
      }
    } else {
      const list = f.detachments.filter(d => !libState.det || d.id === libState.det).flatMap(d => d.stratagems.map(s => ({ ...s, detachment: d.name })))
        .filter(s => !q || s.name.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q));
      out.append(h('div', { class: 'count' }, list.length + ' stratagems'), ...list.map(s => stratCard(s)));
    }
  };
  draw();
}

async function libraryUnit(fid, id) {
  const f = await loadFaction(fid);
  const u = f.units.find(x => x.id === id);
  const main = shell(u?.name || 'Unit', { back: '#/library/' + fid });
  if (!u) return main.append(h('p', { class: 'pad' }, 'Unit not found.'));
  const leads = u.leads.map(lid => f.units.find(x => x.id === lid)).filter(Boolean);
  const ledBy = f.units.filter(x => x.leads.includes(u.id));
  const links = (label, list) => list.length ? h('div', { class: 'pad' }, h('div', { class: 'ds-sec' }, label),
    h('div', { class: 'chips' }, list.sort((a, b) => a.name.localeCompare(b.name)).map(x => h('a', { class: 'chip', href: `#/library/${fid}/u/${x.id}` }, x.name)))) : null;
  main.append(h('div', { class: 'pad' }, photoField(u.id, u.name), h('div', { class: 'tip' }, h('b', {}, 'TACTICS '), unitTips(u, leads.map(x => x.name)))), datasheet(u),
    ...[links(`${u.support ? 'SUPPORT' : 'LEADER'}: CAN BE ATTACHED TO`, leads), links('CAN BE LED BY', ledBy)].filter(Boolean),
    h('div', { class: 'pad' }, h('a', { class: 'btn ghost', href: u.link, target: '_blank', rel: 'noopener' }, 'Open on Wahapedia ↗')));
}

// ---------------- ARMIES ----------------
/** An army's picture: its Warlord's photo, otherwise the faction's initials. */
export function armyAvatar(a) {
  const wl = a.units.find(u => u.uid === a.warlordUid);
  return wl && getPhoto(wl.unitId) ? avatar(wl.name, getPhoto(wl.unitId)) : initials(a.factionName || '?');
}
export function armyPoints(a) { return (a.units || []).reduce((s, u) => s + (u.points || 0) + (u.enhancementCost || 0), 0); }

async function armies() {
  const main = shell('Armies', { back: '#/', right: h('button', { class: 'icon-btn', onclick: newArmy, 'aria-label': 'New army' }, '+') });
  const list = getArmies();
  if (!list.length) main.append(h('div', { class: 'empty' }, h('p', {}, 'No armies yet.'), h('button', { class: 'btn', onclick: newArmy }, '+ New army')));
  main.append(h('div', { class: 'list' }, list.map(a => h('a', { class: 'list-item', href: '#/armies/' + a.id },
    h('div', { class: 'li-badge' }, armyAvatar(a)), h('div', { class: 'li-main' }, h('b', {}, a.name), h('small', {}, `${a.factionName} · ${a.units.length} units · ${armyPoints(a)} pts`)), h('span', { class: 'chev' }, '›')))));
}

async function newArmy() {
  const idx = await loadIndex();
  const s = sheet('Choose faction', { full: true });
  s.body.append(h('div', { class: 'list' }, idx.factions.filter(f => f.units).map(f => h('button', {
    class: 'list-item', onclick: async () => {
      s.close();
      const name = await promptBox('Army name', f.name + ' army');
      if (name == null) return;
      const a = saveArmy({ id: uid(), name: name || f.name, factionId: f.id, factionName: f.name, detachmentIds: [], units: [], limit: 2000 });
      location.hash = '#/armies/' + a.id;
    },
  }, h('div', { class: 'li-badge' }, initials(f.name)), h('div', { class: 'li-main' }, h('b', {}, f.name))))));
}

async function armyEditor(id) {
  const army = getArmy(id);
  if (!army) { location.hash = '#/armies'; return; }
  const f = await loadFaction(army.factionId);
  const main = shell(army.name, {
    back: '#/armies', right: h('button', {
      class: 'icon-btn', 'aria-label': 'Army menu', onclick: () => {
        const s = sheet('Army');
        s.body.append(h('div', { class: 'list' },
          h('button', { class: 'list-item', onclick: async () => { s.close(); const n = await promptBox('Rename army', army.name); if (n) { army.name = n; saveArmy(army); armyEditor(id); } } }, 'Rename'),
          h('button', { class: 'list-item', onclick: async () => { s.close(); const n = await promptBox('Points limit', String(army.limit || 2000)); if (n && +n) { army.limit = +n; saveArmy(army); armyEditor(id); } } }, 'Points limit'),
          h('button', { class: 'list-item', onclick: () => { const c = structuredClone(army); c.id = uid(); c.name += ' (copy)'; saveArmy(c); s.close(); location.hash = '#/armies/' + c.id; } }, 'Duplicate'),
          h('button', { class: 'list-item', onclick: () => { s.close(); exportArmy(army); } }, 'Share / export'),
          h('button', { class: 'list-item danger', onclick: async () => { s.close(); if (await confirmBox(`Delete "${army.name}"?`, 'Delete')) { deleteArmy(id); location.hash = '#/armies'; } } }, 'Delete army')));
      },
    }, '⋯'),
  });
  const save = () => { saveArmy(army); };
  const pts = armyPoints(army);
  const dets = f.detachments.filter(d => army.detachmentIds.includes(d.id));
  const dp = dets.reduce((s, d) => s + (+d.dp || 0), 0);
  // Warlord: mandatory, one CHARACTER unit; "must be your Warlord" units (Primarchs, Supreme Commanders) take it.
  const dataOf = au => f.units.find(x => x.id === au.unitId);
  let wl = warlordStatus(army, dataOf);
  const autoPick = wl.must.length ? wl.must[0] : (wl.eligible.length === 1 ? wl.eligible[0] : null);
  if (!wl.current && autoPick && army.warlordUid !== autoPick.au.uid) {
    if (army.warlordUid && wl.must.length) toast(`${autoPick.d.name} must be your Warlord`, 2600);
    army.warlordUid = autoPick.au.uid; save(); wl = warlordStatus(army, dataOf);
  }

  main.append(
    h('div', { class: 'army-sum' },
      h('div', {}, h('div', { class: 'big' + (pts > (army.limit || 2000) ? ' over' : '') }, `${pts} / ${army.limit || 2000}`), h('small', {}, 'points')),
      h('div', {}, h('div', { class: 'big' }, String(army.units.length)), h('small', {}, 'units')),
      h('div', {}, h('div', { class: 'big' }, String(dp)), h('small', {}, 'detachment pts'))),
    h('div', { class: 'sec-title' }, 'DETACHMENTS', h('button', { class: 'btn small ghost', onclick: pickDetachments }, 'Edit')),
    h('div', { class: 'pad-x' }, dets.length ? dets.map(d => h('details', { class: 'det' }, h('summary', {}, h('b', {}, d.name), h('small', {}, [d.dp ? d.dp + ' DP' : '', d.disposition].filter(Boolean).join(' · '))),
      d.rules.map(r => h('div', { class: 'ab' }, h('b', {}, r.name + ': '), h('span', { html: r.desc }))))) : h('p', { class: 'muted' }, 'No detachment selected.')),
    h('div', { class: 'sec-title' }, 'WARLORD'),
    h('div', { class: 'pad-x' },
      wl.eligible.length ? h('select', {
        class: 'input warlord-sel' + (wl.current ? '' : ' bad'), disabled: wl.must.length === 1 ? true : null,
        onchange: e => { army.warlordUid = e.target.value || null; save(); armyEditor(id); },
      }, wl.current ? null : h('option', { value: '' }, 'Choose your Warlord…'),
        wl.eligible.map(x => h('option', { value: x.au.uid, selected: x.au.uid === army.warlordUid }, '♛ ' + (x.au.nick || x.d.name)))) : null,
      wl.problem ? h('p', { class: 'warn' }, wl.problem) : null,
      wl.must.length ? h('p', { class: 'muted small-note' }, `${wl.must.map(x => x.d.name).join(' / ')}: "If this model is in your army, it must be your Warlord."`) : null),
    h('div', { class: 'sec-title' }, 'UNITS', h('button', { class: 'btn small', onclick: addUnit }, '+ Add unit')),
    h('div', { class: 'list' }, (() => {
      const byUid = new Map(army.units.map(u => [u.uid, u]));
      // icons that tell apart units with the same datasheet
      const marks = unitMarks(army.units.map(u => ({ uid: u.uid, data: f.units.find(x => x.id === u.unitId), size: u.size, wargear: u.wargear || {}, enhancement: u.enhancementName ? { name: u.enhancementName } : null, name: u.name })).filter(u => u.data));
      const row = (u, child) => {
        const i = army.units.indexOf(u);
        const enh = u.enhancementName ? ` · ★ ${u.enhancementName}` : '';
        const data = f.units.find(x => x.id === u.unitId);
        return h('button', { class: 'list-item' + (child ? ' child' : ''), onclick: () => editUnit(i) },
          child ? h('span', { class: 'attach-ico' }, '↳') : null,
          h('div', { class: 'li-badge' + (child ? ' lead' : '') }, avatar(u.name, getPhoto(u.unitId))),
          h('div', { class: 'li-main' }, h('b', {}, markIcon(marks.get(u.uid)), u.nick || u.name, u.uid === army.warlordUid && wl.current ? h('span', { class: 'wl-tag' }, ' ♛ Warlord') : null),
            h('small', {}, child ? `${data?.support ? 'Support' : 'Leader'} · ${(u.points || 0) + (u.enhancementCost || 0)} pts${enh}` : `${u.size} model${u.size > 1 ? 's' : ''} · ${(u.points || 0) + (u.enhancementCost || 0)} pts${enh}`)), h('span', { class: 'chev' }, '›'));
      };
      const out = [];
      for (const u of army.units) {
        if (u.attachedTo && byUid.has(u.attachedTo)) continue;
        const kids = army.units.filter(x => x.attachedTo === u.uid);
        if (kids.length) out.push(h('div', { class: 'attached-group' }, row(u), kids.map(k => row(k, true))));
        else out.push(row(u));
      }
      return out;
    })()),
    h('div', { class: 'sec-title' }, 'STRATAGEMS'),
    h('div', { class: 'pad-x' }, h('p', { class: 'muted' }, 'Core stratagems plus those from your detachments are available in Play.'),
      h('button', { class: 'btn ghost', onclick: showStrats }, 'View available stratagems')));

  async function showStrats() {
    const idx = await loadIndex();
    const s = sheet('Stratagems', { full: true });
    s.body.append(h('div', { class: 'pad' }, dets.flatMap(d => d.stratagems.map(x => stratCard({ ...x, detachment: d.name }))), h('div', { class: 'ds-sec' }, 'CORE'), idx.coreStratagems.map(x => stratCard(x))));
  }

  function pickDetachments() {
    const s = sheet('Detachments', { full: true, onClose: () => armyEditor(id) });
    s.body.append(h('p', { class: 'muted pad' }, 'Pick the detachment(s) for this army. Their rules, enhancements and stratagems become available.'),
      h('div', { class: 'list' }, f.detachments.map(d => {
        const on = army.detachmentIds.includes(d.id);
        return h('label', { class: 'list-item check' }, h('input', {
          type: 'checkbox', checked: on, onchange: e => {
            army.detachmentIds = e.target.checked ? [...army.detachmentIds, d.id] : army.detachmentIds.filter(x => x !== d.id);
            save();
          },
        }), h('div', { class: 'li-main' }, h('b', {}, d.name), h('small', {}, [d.dp ? d.dp + ' DP' : '', d.disposition, `${d.stratagems.length} stratagems`, `${d.enhancements.length} enhancements`].filter(Boolean).join(' · '))));
      })));
  }

  function addUnit() {
    const s = sheet('Add unit', { full: true });
    let q = '', legends = false;
    const out = h('div', { class: 'list' });
    const draw = () => {
      clear(out);
      const list = f.units.filter(u => (legends || !u.legends) && (!q || u.name.toLowerCase().includes(q)));
      const groups = new Map();
      for (const u of list.sort((a, b) => roleRank(a.role) - roleRank(b.role))) { if (!groups.has(u.role)) groups.set(u.role, []); groups.get(u.role).push(u); }
      for (const [role, us] of groups) {
        out.append(h('div', { class: 'group-title' }, role.toUpperCase()));
        for (const u of us) out.append(h('button', {
          class: 'list-item', onclick: () => {
            const size = defaultSize(u);
            const opt = sizeOptions(u)[0];
            army.units.push({ uid: uid(), unitId: u.id, name: u.name, size, points: opt.cost, costIdx: 0, wargear: defaultWargear(u, size) });
            save(); s.close(); toast(u.name + ' added'); armyEditor(id);
          },
        }, h('div', { class: 'li-badge' }, avatar(u.name, getPhoto(u.id))), h('div', { class: 'li-main' }, h('b', {}, u.name), h('small', {}, u.costs.map(c => `${c.desc}: ${c.cost}`).join(' · '))), h('span', { class: 'chev' }, '+')));
      }
    };
    s.body.append(h('div', { class: 'tools' }, h('input', { class: 'input', placeholder: 'Search units…', oninput: e => { q = e.target.value.toLowerCase(); draw(); } }),
      h('div', { class: 'chips' }, h('button', { class: 'chip', onclick: e => { legends = !legends; e.target.classList.toggle('on', legends); draw(); } }, 'Show Legends'))), out);
    draw();
  }

  function editUnit(i) {
    const au = army.units[i];
    const u = f.units.find(x => x.id === au.unitId);
    if (!u) return toast('Unit data missing');
    const s = sheet(au.name, { full: true, onClose: () => armyEditor(id) });
    const opts = sizeOptions(u);
    const body = h('div', { class: 'pad' });
    s.body.append(body);
    const range = sizeRange(u);
    const draw = () => {
      clear(body);
      const W = wargearRules(u, au.size);
      const counts = au.wargear || {};
      const bad = W.problems(counts);
      function gearRow(name, sub, desc) {
        const n = counts[name] || 0;
        const add = W.canAdd(counts, name);
        const mx = W.max(name);
        const note = !add.ok ? add.reason : (Number.isFinite(mx) && mx > 0 ? `up to ${mx}` : '');
        return h('div', { class: 'gear-row' + (!n && !add.ok ? ' locked' : '') },
          h('div', { class: 'gear-name' }, name, sub ? h('small', {}, sub) : null, note ? h('div', { class: 'gear-note' + (add.ok ? '' : ' why') }, note) : null,
            desc ? h('details', { class: 'gear-desc' }, h('summary', {}, 'What it does'), h('div', { html: desc })) : null),
          stepper(n, { min: 0, max: 999, canInc: add.ok, onChange: v => { au.wargear = { ...counts, [name]: v }; save(); draw(); } }));
      }
      body.append(
        photoField(u.id, u.name),
        h('div', { class: 'field' }, h('label', {}, 'Unit size / points'),
          h('select', {
            class: 'input', onchange: e => {
              const o = opts[+e.target.value];
              au.costIdx = +e.target.value; au.points = o.cost;
              if (o.size && o.size !== au.size) { au.size = o.size; au.wargear = defaultWargear(u, o.size); }
              save(); draw();
            },
          }, opts.map((o, k) => h('option', { value: k, selected: (au.costIdx || 0) === k }, `${o.desc} — ${o.cost} pts`)))),
        h('div', { class: 'field' }, h('label', {}, `Models in unit (${range.min === range.max ? range.min : range.min + '–' + range.max})`),
          stepper(au.size, { min: range.min, max: range.max, onChange: v => { au.size = v; au.wargear = defaultWargear(u, v); save(); draw(); } })),
        h('div', { class: 'field' }, h('label', {}, 'Wargear (how many of each weapon the unit carries)'),
          h('div', { class: 'hint', html: u.loadout }),
          u.options.length ? h('details', { class: 'hint' }, h('summary', {}, 'Wargear options'), u.options.map(o => h('div', { html: '• ' + o }))) : null,
          bad.length ? h('div', { class: 'banner' }, `This loadout isn't allowed by the datasheet (${[...new Set(bad)].join(', ')}).`,
            h('button', { class: 'btn small', style: { marginTop: '8px' }, onclick: () => { au.wargear = defaultWargear(u, au.size); save(); draw(); } }, 'Reset to starting loadout')) : null,
          h('div', { class: 'hint' }, 'To take a special weapon, first unequip (−) the weapon it replaces.'),
          u.weapons.filter((w, i, all) => all.findIndex(x => x.name === w.name) === i).map(w => {
            const both = u.weapons.filter(x => x.name === w.name);   // e.g. Staff of light: one weapon, ranged and melee profiles
            return gearRow(w.name, both.map(x => (x.type === 'Melee' ? ' melee' : ` ${x.profiles[0].range}"`)).join(' /'));
          }),
          // non-weapon wargear (resurrection orb, icons, banners…) that this unit's options allow
          (() => {
            const known = wargearItems(u);
            const extra = W.items.filter(n => !known.some(i => i.name === n)).map(n => ({ name: n, desc: '' }));   // e.g. T'au drones
            const items = [...known, ...extra].filter(i => W.max(i.name) > 0 || counts[i.name]);
            return items.length ? [h('div', { class: 'gear-sub' }, 'OTHER WARGEAR'), items.map(i => gearRow(i.name, '', i.desc))] : null;
          })()),
        attachField(),
        enhancementField(),
        h('div', { class: 'field' }, h('label', {}, 'Nickname (optional)'), h('input', { class: 'input', value: au.nick || '', placeholder: 'e.g. Squad Ardent', onchange: e => { au.nick = e.target.value.trim(); save(); } })),
        h('div', { class: 'row gap' },
          h('button', { class: 'btn ghost grow', onclick: () => { const c = structuredClone(au); c.uid = uid(); delete c.attachedTo; army.units.splice(i + 1, 0, c); save(); s.close(); } }, 'Duplicate'),
          h('button', { class: 'btn danger grow', onclick: () => { army.units.splice(i, 1); for (const x of army.units) if (x.attachedTo === au.uid) delete x.attachedTo; save(); s.close(); } }, 'Remove')),
        h('div', { class: 'ds-sec' }, 'DATASHEET'), datasheet(u, { counts: au.wargear }));
    };
    // Leader / Support (core rules 24.22 / 24.34): attach to one bodyguard unit listed on the datasheet;
    // each bodyguard can have one leader unit and one support unit.
    function attachField() {
      const label = u.support ? 'Support' : 'Leader';
      if (u.leads.length) {
        const dataOf = x => f.units.find(d => d.id === x.unitId);
        // One leader and one support per bodyguard (24.22/24.34), unless a datasheet rule allows a second leader.
        const slotTaken = target => {
          const same = army.units.filter(x => x !== au && x.attachedTo === target.uid && !!dataOf(x)?.support === !!u.support);
          if (!same.length) return false;
          if (u.support || same.length >= 2) return true;
          if (same.some(x => x.unitId === au.unitId)) return true; // no duplicate leaders
          const tData = dataOf(target);
          return !(canBeSecondLeader(u) || same.some(x => dataOf(x) && canBeSecondLeader(dataOf(x))) || (tData && takesTwoLeaders(tData, target.size)));
        };
        const targets = army.units.filter(x => x !== au && u.leads.includes(x.unitId));
        return h('div', { class: 'field' }, h('label', {}, `${label}: attach to a bodyguard unit`),
          targets.length ? h('select', {
            class: 'input', onchange: e => { if (e.target.value) au.attachedTo = e.target.value; else delete au.attachedTo; save(); draw(); },
          }, h('option', { value: '' }, 'Not attached (separate unit)'), targets.map(t => {
            const taken = slotTaken(t);
            return h('option', { value: t.uid, selected: au.attachedTo === t.uid, disabled: taken && au.attachedTo !== t.uid ? true : null }, `${t.nick || t.name} (${t.size})${taken && au.attachedTo !== t.uid ? ` — already has a ${label.toLowerCase()}` : ''}`);
          })) : h('div', { class: 'hint' }, 'Add one of these units to attach this ' + label.toLowerCase() + ':'),
          h('details', { class: 'hint' }, h('summary', {}, 'Can lead'), u.leads.map(lid => f.units.find(x => x.id === lid)?.name).filter(Boolean).sort().join(', ')));
      }
      const led = army.units.filter(x => x.attachedTo === au.uid);
      if (!led.length) return '';
      return h('div', { class: 'field' }, h('label', {}, 'Attached'),
        led.map(x => h('div', { class: 'gear-row' }, h('div', { class: 'gear-name' }, (x.nick || x.name), h('small', {}, f.units.find(d => d.id === x.unitId)?.support ? ' support' : ' leader')),
          h('button', { class: 'btn small ghost', onclick: () => { delete x.attachedTo; save(); draw(); } }, 'Detach'))));
    }
    function enhancementField() {
      const isChar = u.keywords.some(k => /character/i.test(k));
      const pool = dets.flatMap(d => d.enhancements.map(e => ({ ...e, det: d.name })))
        .filter(e => u.enhancements.includes(e.id) || (!u.enhancements.length && isChar));
      if (!pool.length) return '';
      return h('div', { class: 'field' }, h('label', {}, 'Enhancement'),
        h('select', {
          class: 'input', onchange: e => {
            const en = pool.find(x => x.id === e.target.value);
            au.enhancementId = en?.id || null; au.enhancementName = en?.name || null; au.enhancementCost = en ? +en.cost || 0 : 0;
            save(); draw();
          },
        }, h('option', { value: '' }, 'None'), pool.map(e => h('option', { value: e.id, selected: au.enhancementId === e.id }, `${e.name} (${e.cost} pts) · ${e.det}`))),
        au.enhancementId ? h('div', { class: 'hint', html: pool.find(x => x.id === au.enhancementId)?.desc || '' }) : null);
    }
    draw();
  }
}

function exportArmy(army) {
  const code = btoa(unescape(encodeURIComponent(JSON.stringify(army))));
  const s = sheet('Share army');
  const ta = h('textarea', { class: 'input code', readonly: true }, code);
  s.body.append(h('div', { class: 'pad' }, h('p', { class: 'muted' }, 'Copy this code and import it on another phone (Armies → Import).'), ta,
    h('button', { class: 'btn', onclick: () => { navigator.clipboard?.writeText(code); toast('Copied'); } }, 'Copy')));
}
export async function importArmy() {
  const code = await promptBox('Paste army code');
  if (!code) return;
  try {
    const a = JSON.parse(decodeURIComponent(escape(atob(code))));
    a.id = uid(); saveArmy(a); toast('Imported ' + a.name); location.hash = '#/armies/' + a.id;
  } catch { toast('That code is not valid'); }
}

// ---------------- ROUTER ----------------
async function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  try {
    if (!parts.length) return home();
    if (parts[0] === 'library') {
      if (parts[1] === 'core') return await libraryCore();
      if (parts[1] && parts[2] === 'u') return await libraryUnit(parts[1], parts[3]);
      if (parts[1]) return await libraryFaction(parts[1]);
      return await library();
    }
    if (parts[0] === 'armies') {
      if (parts[1] === 'import') return importArmy();
      if (parts[1]) return await armyEditor(parts[1]);
      await armies();
      document.querySelector('.view').append(h('div', { class: 'pad' }, h('button', { class: 'btn ghost', onclick: importArmy }, 'Import army code')));
      return;
    }
    if (parts[0] === 'play') return await playScreen({ shell, setCleanup, app });
    home();
  } catch (e) {
    console.error(e);
    const main = shell('Error', { back: '#/' });
    main.append(h('p', { class: 'pad' }, String(e.message || e)));
  }
}
window.addEventListener('hashchange', route);
loadPhotos().then(route);
