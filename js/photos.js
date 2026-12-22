// Unit photos, one per datasheet, stored only on this phone (IndexedDB, room for hundreds).
// Photos come from "Add photo" on a unit, or a one-time import from your PC (tools/share-photos.py).
import { h, toast, confirmBox, initials, sheet } from './ui.js';
import { getPrefs, setPrefs } from './store.js';

const OLD_KEY = 'wh40k.photos.v1';
const cache = new Map();   // datasheet id -> data URL
const own = new Set();     // ids whose photo was picked on this phone (an import never replaces these)
let dbp = null;
const db = () => dbp || (dbp = new Promise((res, rej) => {
  const r = indexedDB.open('wh40k-photos', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('photos');
  // iPhones drop the connection when the app sleeps for long: open it again next time
  r.onsuccess = () => { r.result.onclose = () => { dbp = null; }; r.result.onversionchange = () => { r.result.close(); dbp = null; }; res(r.result); };
  r.onerror = () => { dbp = null; rej(r.error); };
}));
const run = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('photos', mode); fn(t.objectStore('photos')); t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); }); };
const tx = (mode, fn) => run(mode, fn).catch(() => { dbp = null; return run(mode, fn); });   // once more on a fresh connection
/** Ask the browser never to clear this app's storage by itself. */
const keepStorage = () => { try { navigator.storage?.persist?.().catch(() => {}); } catch { /* not supported */ } };

/** Load every stored photo into memory; call once before the first screen is drawn. */
export async function loadPhotos() {
  try {
    await tx('readonly', st => { const r = st.openCursor(); r.onsuccess = () => { const c = r.result; if (!c) return; cache.set(c.key, c.value.data); if (c.value.own) own.add(c.key); c.continue(); }; });
    const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');   // photos saved by the earlier version
    if (cache.size) keepStorage();
    if (old) { for (const [id, d] of Object.entries(old)) if (!cache.has(id)) setPhoto(id, d); localStorage.removeItem(OLD_KEY); }
  } catch (e) { console.warn('Photos unavailable', e); }
}
export const getPhoto = id => (id ? cache.get(id) || null : null);
export const photoCount = () => cache.size;
export function setPhoto(id, dataUrl, { fromPC = false } = {}) {
  if (dataUrl) { cache.set(id, dataUrl); if (!fromPC) own.add(id); } else { cache.delete(id); own.delete(id); }
  tx('readwrite', st => (dataUrl ? st.put({ data: dataUrl, own: !fromPC }, id) : st.delete(id))).catch(() => toast('Could not save the photo — phone storage may be full'));
  return true;
}

// Default address printed by tools/share-photos.py on the home PC; editable if the PC's address changes.
const DEFAULT_PC = 'http://192.168.0.12:8791';
const FULL = 100;   // more than anyone adds by hand: the download has been done
/**
 * True while this phone has the photos (the Download button then stays away). It looks at the photos
 * really stored, so it is right after closing and reopening the app, and also if the phone cleared them.
 */
export const photosDownloaded = () => cache.size - own.size >= FULL || (!!getPrefs().photosImported && cache.size > 0);

/** Save downloaded photos in one go; resolves once they are really written. Returns [saved, kept]. */
async function saveMany(items) {
  const list = items.flatMap(it => it.ids.map(id => [id, it.data])), fresh = list.filter(([id]) => !own.has(id));
  await tx('readwrite', st => { for (const [id, data] of fresh) st.put({ data, own: false }, id); });
  for (const [id, data] of fresh) cache.set(id, data);
  return [fresh.length, list.length - fresh.length];
}

/**
 * One-tap download from tools/share-photos.py running on the PC (same Wi-Fi).
 * Must be called straight from a tap: the browser only allows the transfer tab to open then.
 */
export function downloadPhotos(onDone) {
  const s = sheet('Download unit photos');
  const addr = h('input', { class: 'input', value: getPrefs().photoPC || DEFAULT_PC, inputmode: 'url', autocapitalize: 'off', autocorrect: 'off' });
  const status = h('p', { class: 'dl-status' });
  const bar = h('span');
  const retry = h('div', { class: 'dl-retry', style: { display: 'none' } },
    h('p', { class: 'muted' }, 'Make sure share-photos.py is running on the PC and this phone is on the same Wi-Fi. Check the address it printed:'),
    h('div', { class: 'field' }, h('label', {}, 'PC address'), addr),
    h('button', { class: 'btn big', onclick: () => connect() }, 'Try again'));
  let saved = 0, skipped = 0, from = '', timer = null, heard = false, writing = Promise.resolve(), failed = false;
  const fail = msg => { status.textContent = msg; retry.style.display = ''; };
  const onMsg = async e => {
    if (e.origin !== from) return;
    heard = true; clearTimeout(timer);
    if (e.data?.type === 'wh40k-photos') {
      const items = e.data.items;
      writing = writing.then(() => saveMany(items)).then(([n, k]) => {
        saved += n; skipped += k;
        status.textContent = `Downloading… ${saved} photos`;
        bar.style.width = Math.min(95, saved / 9) + '%';
      }).catch(() => { failed = true; });
    } else if (e.data?.type === 'wh40k-photos-done') {
      window.removeEventListener('message', onMsg);
      await writing;   // only say "done" once every photo is really on the phone
      if (failed) return fail('The phone could not save the photos: its storage may be full. Free some space and try again.');
      e.source.postMessage({ type: 'wh40k-photos-saved', saved }, from);
      keepStorage();
      bar.style.width = '100%';
      status.textContent = `Done: ${saved} unit photos saved on this phone${skipped ? ` (${skipped} kept your own photo)` : ''}.`;
      setPrefs({ photosImported: true });
      toast(`${saved} photos downloaded`);
      onDone && onDone();
      setTimeout(() => s.close(), 1800);
    }
  };
  function connect() {
    let a = addr.value.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(a)) a = 'http://' + a;
    try { from = new URL(a).origin; } catch { return fail('That address does not look right.'); }
    setPrefs({ photoPC: a });
    retry.style.display = 'none'; heard = false; saved = 0; skipped = 0; failed = false; bar.style.width = '0';
    window.removeEventListener('message', onMsg);
    window.addEventListener('message', onMsg);
    const w = window.open(`${a}/share.html?origin=${encodeURIComponent(location.origin)}`, 'wh40k-photos');
    if (!w) return fail('Your browser blocked the download tab. Allow pop-ups for this site, then try again.');
    status.textContent = `Connecting to your PC at ${a}… a tab opens; come back here when it says the photos are saved.`;
    clearTimeout(timer);
    timer = setTimeout(() => { if (!heard) fail(`Couldn't reach your PC at ${a}. Its address may have changed — check what the script on the PC prints and type it below.`); }, 20000);
  }
  // iPhone fallback: a photo file saved from the PC page (Files app), no tab link needed
  const fileBtn = h('button', { class: 'btn ghost big', style: { marginTop: '10px' }, onclick: () => importFile() }, '⇪ Import photo file');
  function importFile() {
    const input = h('input', { type: 'file', accept: '.json,application/json,application/octet-stream', style: { display: 'none' } });
    input.addEventListener('change', async () => {
      const file = input.files?.[0]; input.remove();
      if (!file) return;
      status.textContent = 'Reading the photo file…';
      try {
        const data = JSON.parse(await file.text());
        if (data.type !== 'wh40k-photos' || !Array.isArray(data.items)) throw new Error('bad file');
        let n = 0, kept = 0;
        try { [n, kept] = await saveMany(data.items); keepStorage(); } catch { status.textContent = 'The phone could not save the photos: its storage may be full.'; return; }
        bar.style.width = '100%';
        status.textContent = `Done: ${n} unit photos saved on this phone${kept ? ` (${kept} kept your own photo)` : ''}.`;
        setPrefs({ photosImported: true }); toast(`${n} photos imported`); onDone && onDone();
        setTimeout(() => s.close(), 1800);
      } catch { status.textContent = "That isn't the WH40K photo file (wh40k-photos.json)."; }
    });
    document.body.append(input);
    input.click();
  }
  const standalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  s.body.append(h('div', { class: 'pad' }, status, h('div', { class: 'dl-bar' }, bar), retry, fileBtn,
    h('p', { class: 'muted small-note' }, `iPhone: if the transfer tab stays white, open ${getPrefs().photoPC || DEFAULT_PC} in Safari, tap Download photo file, then tap Import photo file here and pick wh40k-photos.json from Files → Downloads.`)));
  if (standalone) {   // opened from the Home Screen: the transfer tab can't report back here, use the file
    status.textContent = 'Opened from the Home Screen: get the photo file from your PC in Safari, then tap Import photo file.';
    retry.style.display = '';
  } else connect();
}

/** Content for a round/square badge: the photo if there is one, otherwise the initials. */
export const avatar = (name, photo) => (photo ? h('img', { src: photo, alt: '' }) : initials(name));

/** Let the user pick or take a picture; returns a small square JPEG data URL. */
export function pickPhoto() {
  return new Promise(resolve => {
    const input = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return resolve(null);
      try { resolve(await shrink(file, 320)); } catch { toast('Could not read that image'); resolve(null); }
    });
    document.body.append(input);
    input.click();
  });
}

export async function shrink(file, size) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.8);
  } finally { URL.revokeObjectURL(url); }
}

/** Photo preview with Add/Change/Remove buttons for one datasheet. */
export function photoField(unitId, name, onChange) {
  const box = h('div', { class: 'photo-field' });
  const draw = () => {
    const p = getPhoto(unitId);
    box.replaceChildren(
      h('div', { class: 'photo-big' }, avatar(name, p)),
      h('div', { class: 'photo-btns' },
        h('button', { class: 'btn small', type: 'button', onclick: async () => { const d = await pickPhoto(); if (d && setPhoto(unitId, d)) { draw(); onChange && onChange(); } } }, p ? 'Change photo' : '+ Add photo'),
        p ? h('button', { class: 'btn small ghost', type: 'button', onclick: async () => { if (await confirmBox(`Remove the photo for ${name}?`, 'Remove')) { setPhoto(unitId, null); draw(); onChange && onChange(); } } }, 'Remove') : null,
        h('small', { class: 'muted' }, 'Used for every ' + name + ' on this phone.')));
  };
  draw();
  return box;
}
