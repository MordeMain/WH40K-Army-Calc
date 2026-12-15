// Loads the Wahapedia-derived JSON and caches it in memory.
const cache = new Map();
let indexPromise = null;

export function loadIndex() {
  if (!indexPromise) indexPromise = fetch('data/index.json', { cache: 'no-cache' }).then(r => r.json());
  return indexPromise;
}

export function loadFaction(id) {
  if (!cache.has(id)) cache.set(id, fetch(`data/f/${id}.json`, { cache: 'no-cache' }).then(r => {
    if (!r.ok) throw new Error('Faction data missing: ' + id);
    return r.json();
  }));
  return cache.get(id);
}

export async function findUnit(factionId, unitId) {
  const f = await loadFaction(factionId);
  return f.units.find(u => u.id === unitId);
}

export async function factionStratagems(factionId, detachmentIds = []) {
  const f = await loadFaction(factionId);
  const out = [];
  for (const d of f.detachments) if (detachmentIds.includes(d.id)) out.push(...d.stratagems.map(s => ({ ...s, detachment: d.name })));
  return out;
}
