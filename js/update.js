// Which version this phone runs, and the UPDATE button (home page and game menu).
import { toast } from './ui.js';

export const APP_VERSION = document.querySelector('meta[name="app-version"]')?.content || 'dev';

/** The version on the website right now (never an old copy kept by the browser). */
export async function latestVersion() {
  const html = await fetch('index.html?check=' + Date.now(), { cache: 'no-store' }).then(r => r.text());
  return (/name="app-version" content="(\w+)"/.exec(html) || [])[1];
}
/** Reload the app at that version. Armies, photos and a running game stay. */
export const reloadTo = v => { location.href = location.pathname + '?u=' + v + location.hash; };

export async function updateNow() {
  toast('Checking for updates…');
  try {
    const latest = await latestVersion();
    if (latest && latest !== APP_VERSION) return reloadTo(latest);
    toast(`You have the newest version (${APP_VERSION})`, 3000);
  } catch { toast('No connection: could not check for updates', 3000); }
}
