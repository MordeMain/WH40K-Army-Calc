// Your own unit photos (e.g. pictures of your painted models), one per datasheet, stored on this phone.
import { h, toast, confirmBox, initials } from './ui.js';

const KEY = 'wh40k.photos.v1';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export const getPhoto = id => (id ? read()[id] || null : null);
export function setPhoto(id, dataUrl) {
  const all = read();
  if (dataUrl) all[id] = dataUrl; else delete all[id];
  try { localStorage.setItem(KEY, JSON.stringify(all)); return true; }
  catch { toast('Phone storage is full — remove some photos first'); return false; }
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
