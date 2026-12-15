// Army lists, saved on this device.
const KEY = 'wh40k.armies.v1';
const PREFS = 'wh40k.prefs.v1';

export function getArmies() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
export function getArmy(id) { return getArmies().find(a => a.id === id); }
export function saveArmy(army) {
  const all = getArmies();
  const i = all.findIndex(a => a.id === army.id);
  army.updated = Date.now();
  if (i >= 0) all[i] = army; else all.push(army);
  localStorage.setItem(KEY, JSON.stringify(all));
  return army;
}
export function deleteArmy(id) {
  localStorage.setItem(KEY, JSON.stringify(getArmies().filter(a => a.id !== id)));
}
export function getPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch { return {}; }
}
export function setPrefs(p) { localStorage.setItem(PREFS, JSON.stringify({ ...getPrefs(), ...p })); }
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
