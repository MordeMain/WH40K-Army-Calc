// Game-room sync. Uses Firebase Realtime Database when configured,
// otherwise a same-browser fallback (two tabs) for testing.
import { firebaseConfig } from './firebase-config.js';

export const online = !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.databaseURL);
const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';
let dbPromise = null;

function firebase() {
  if (!dbPromise) dbPromise = (async () => {
    const app = await import(FB + 'firebase-app.js');
    const db = await import(FB + 'firebase-database.js');
    const a = app.initializeApp(firebaseConfig);
    return { db: db.getDatabase(a), api: db };
  })();
  return dbPromise;
}

// ---- local fallback --------------------------------------------------------------
const LKEY = code => 'wh40k.room.' + code;
const chan = 'BroadcastChannel' in window ? new BroadcastChannel('wh40k-rooms') : null;
function setPath(obj, path, val) {
  const parts = path.split('/').filter(Boolean);
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]] = (o[parts[i]] && typeof o[parts[i]] === 'object') ? o[parts[i]] : {};
  if (val === null) delete o[parts[parts.length - 1]]; else o[parts[parts.length - 1]] = val;
}
function localRoom(code) {
  const read = () => { try { return JSON.parse(localStorage.getItem(LKEY(code))); } catch { return null; } };
  const subs = new Set();
  const fire = () => { const s = read(); subs.forEach(cb => cb(s)); };
  const onStorage = e => { if (e.key === LKEY(code)) fire(); };
  const onMsg = e => { if (e.data === code) fire(); };
  window.addEventListener('storage', onStorage);
  chan?.addEventListener('message', onMsg);
  return {
    code,
    async get() { return read(); },
    async set(val) { localStorage.setItem(LKEY(code), JSON.stringify(val)); chan?.postMessage(code); fire(); },
    async update(paths) {
      const s = read() || {};
      for (const [p, v] of Object.entries(paths)) setPath(s, p, v);
      localStorage.setItem(LKEY(code), JSON.stringify(s)); chan?.postMessage(code); fire();
    },
    subscribe(cb) { subs.add(cb); cb(read()); return () => subs.delete(cb); },
    close() { window.removeEventListener('storage', onStorage); chan?.removeEventListener('message', onMsg); subs.clear(); },
  };
}

// ---- firebase room --------------------------------------------------------------------
async function fbRoom(code) {
  const { db, api } = await firebase();
  const r = api.ref(db, 'rooms/' + code);
  let unsub = null;
  return {
    code,
    async get() { return (await api.get(r)).val(); },
    async set(val) { await api.set(r, val); },
    async update(paths) { await api.update(r, paths); },
    subscribe(cb) { unsub = api.onValue(r, snap => cb(snap.val())); return () => unsub && unsub(); },
    close() { unsub && unsub(); },
  };
}

export const openRoom = code => (online ? fbRoom(code) : localRoom(code));

export function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join('');
}
