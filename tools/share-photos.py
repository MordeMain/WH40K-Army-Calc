"""
One-time photo transfer from this PC to your phones over your home Wi-Fi.

    python tools/share-photos.py "C:\\path\\to\\Photos" [--phones 2] [--port 8791]

What it does:
  1. Matches each photo's file name to a datasheet (e.g. "Orks/Battlewagon.jpg" -> Battlewagon).
  2. Shrinks the matches into small square JPEGs in a temporary folder.
  3. Serves them ONLY on your local network (nothing is uploaded anywhere).
  4. On each phone: open the app -> Library -> "Import photos from PC", enter the address printed
     below and tap Connect. The photos are saved on the phone.
  5. After --phones phones have finished, the server stops and the temporary folder is deleted.

Your original photos are never modified or copied anywhere else.
"""
import argparse, io, json, os, re, shutil, socket, sys, tempfile, threading, unicodedata
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit('This script needs Pillow:  python -m pip install pillow')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
SIZE = 320
APP_DEFAULT_PC = 'http://192.168.0.12:8791'   # keep in sync with DEFAULT_PC in js/photos.js
APP_ORIGINS = ['https://mordemain.github.io', 'http://localhost', 'http://127.0.0.1']
SKIP = re.compile(r'^(combat patrol|kill team|warhammer|spearhead|battlezone|battlefield|boarding)|upgrades|transfers|battleforce|starter set|getting started|\bheads\b', re.I)


def norm(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower().replace('&', ' and ')
    s = re.sub(r"['`]", '', s)
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


# Chapter / legion folders that use another faction's datasheets.
FOLDER_FACTION = {**{c: 'space marines' for c in ['black templars', 'blood angels', 'dark angels', 'deathwatch', 'imperial fists',
                    'iron hands', 'raven guard', 'salamanders', 'space wolves', 'ultramarines', 'white scars']},
                  'iron warriors': 'chaos space marines', 'red corsairs': 'chaos space marines',
                  'titanicus traitoris': 'adeptus titanicus'}
STOP = {'the', 'of', 'and', 'with', 'in', 'on', 'a', 'squad', 'unit', 'pattern'}


def load_datasheets():
    idx = json.load(open(os.path.join(DATA, 'index.json'), encoding='utf8'))
    by_name, faction_of, by_faction = {}, {}, {}
    for f in idx['factions']:
        d = json.load(open(os.path.join(DATA, 'f', f['id'] + '.json'), encoding='utf8'))
        for u in d['units']:
            by_name.setdefault(norm(u['name']), []).append(u['id'])
            faction_of[u['id']] = norm(f['name'])
            by_faction.setdefault(norm(f['name']), []).append((u['id'], norm(u['name'])))
    return by_name, faction_of, [norm(f['name']) for f in idx['factions']], by_faction


def words(s):
    return {re.sub(r's$', '', w) for w in s.split() if w not in STOP}


def fuzzy(cands, folder, by_faction):
    """Unique datasheet in the folder's faction whose name words contain (or are contained in) the file's words."""
    pool = by_faction.get(FOLDER_FACTION.get(norm(folder), norm(folder)), [])
    for c in cands:
        w = words(c)
        if not w:
            continue
        hits = [uid for uid, n in pool if (w <= words(n) or (words(n) <= w and len(words(n)) >= 2))]
        if len(hits) == 1:
            return hits
    return []


def candidates(base, folder, faction_names):
    """Possible datasheet names for one file name, most specific first."""
    out = []
    def add(s):
        s = norm(s)
        if s and s not in out:
            out.append(s)
            for v in (re.sub(r'^the ', '', s), re.sub(r's$', '', s), s + 's', re.sub(r'^(sister|master|lord) ', '', s)):
                if v and v not in out:
                    out.append(v)
    names = [base]
    for pre in [folder] + faction_names + ['primaris', 'legio custodes', 'chaos']:
        stripped = re.sub(r'^' + re.escape(pre) + r'\s+', '', norm(base))
        if stripped != norm(base):
            names.append(stripped)
    for n in names:
        add(n)
        add(re.split(r',|\s[-\u2013\u2014]\s|\s-\s', n)[0])        # "Celestine, the Living Saint" -> "Celestine"
    return out


def match(photos_dir):
    by_name, faction_of, faction_names, by_faction = load_datasheets()
    found, skipped, unmatched = {}, [], []
    for folder in sorted(os.listdir(photos_dir)):
        fdir = os.path.join(photos_dir, folder)
        if not os.path.isdir(fdir):
            continue
        for fn in sorted(os.listdir(fdir)):
            if not fn.lower().endswith(('.jpg', '.jpeg', '.png', '.webp')):
                continue
            base = os.path.splitext(fn)[0]
            if SKIP.search(base) or folder.lower() == 'terrain':
                skipped.append(f'{folder}/{fn}')
                continue
            # kits with two units: "Venomcrawler and Obliterators", "Lord of Contagion and Blightlord Terminators"
            parts = [base] + [p for p in re.split(r'\s+and\s+|\s*&\s*|,\s*', base) if p] if re.search(r'\band\b|&|,', base) else [base]
            ids = []
            for part in parts:
                cands = candidates(part, folder, faction_names)
                hit = next((by_name[c] for c in cands if c in by_name), None) or fuzzy(cands, folder, by_faction)
                ids += hit
                if ids and part is base:
                    break
            if not ids:
                unmatched.append(f'{folder}/{fn}')
                continue
            path = os.path.join(fdir, fn)
            for i in dict.fromkeys(ids):
                # prefer a photo from the folder named after that datasheet's faction
                if i not in found or norm(folder) == faction_of[i]:
                    found[i] = path
    return found, skipped, unmatched


def make_thumbs(found, out_dir):
    files, by_path = [], {}
    for uid, path in found.items():
        if path not in by_path:
            name = f'{len(by_path)}.jpg'
            try:
                with Image.open(path) as im:
                    im = ImageOps.exif_transpose(im).convert('RGB')
                    im.thumbnail((SIZE, SIZE), Image.LANCZOS)
                    canvas = Image.new('RGB', (SIZE, SIZE), 'white')
                    canvas.paste(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
                    canvas.save(os.path.join(out_dir, name), 'JPEG', quality=78, optimize=True)
            except Exception as e:
                print('  could not read', path, e)
                continue
            by_path[path] = {'f': name, 'ids': []}
            files.append(by_path[path])
        by_path[path]['ids'].append(uid)
    return files


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('192.168.0.1', 80))
        return s.getsockname()[0]
    except OSError:
        return socket.gethostbyname(socket.gethostname())
    finally:
        s.close()


SHARE_PAGE = r"""<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Photo transfer</title><style>body{font:16px -apple-system,Segoe UI,sans-serif;background:#1f3236;color:#fff;display:flex;flex-direction:column;
align-items:center;justify-content:center;min-height:90vh;text-align:center;padding:20px}#n{font-size:40px;font-weight:700}p{font-size:17px;line-height:1.5}.bar{width:80%;height:10px;background:#3c5559;border-radius:6px;overflow:hidden;margin:16px}
.bar span{display:block;height:100%;width:0;background:#c99a1e}</style></head><body><div id="t">Connecting…</div><div class="bar"><span id="p"></span></div><b id="n"></b>
<script>
const ALLOWED = __ORIGINS__;
const q = new URLSearchParams(location.search);
const target = q.get('origin') || '';
const ok = ALLOWED.some(a => target === a || target.startsWith(a + ':'));
const T = document.getElementById('t'), P = document.getElementById('p'), N = document.getElementById('n');
function blobToData(b){return new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(b);});}
(async () => {
  const app = window.opener || (window.parent !== window ? window.parent : null);
  if (!app || !ok) {
    P.parentNode.style.display = 'none';
    T.innerHTML = '<p>Tap the button to save the photo file, then in the app tap <b>Download photos</b> → <b>Import photo file</b> and pick <b>wh40k-photos.json</b> (Files → Downloads).</p>'
      + '<a href="wh40k-photos.json" download="wh40k-photos.json" style="display:inline-block;margin-top:14px;background:#e1652c;color:#140803;padding:14px 22px;font-weight:700;text-decoration:none;letter-spacing:.1em">DOWNLOAD PHOTO FILE</a>';
    return;
  }
  const list = await fetch('manifest.json').then(r => r.json());
  T.textContent = 'Sending photos to the app…';
  let sent = 0;
  for (let i = 0; i < list.length; i += 20) {
    const batch = await Promise.all(list.slice(i, i + 20).map(async x => ({ ids: x.ids, data: await blobToData(await fetch('img/' + x.f).then(r => r.blob())) })));
    app.postMessage({ type: 'wh40k-photos', items: batch }, target);
    sent += batch.length; P.style.width = (100 * sent / list.length) + '%'; N.textContent = sent + ' / ' + list.length;
  }
  app.postMessage({ type: 'wh40k-photos-done', count: sent }, target);
  window.addEventListener('message', async e => {
    if (e.origin !== target || e.data?.type !== 'wh40k-photos-saved') return;
    await fetch('done', { method: 'POST' });
    T.textContent = e.data.saved + ' photos saved on this phone. You can close this tab.';
    setTimeout(() => window.close(), 1500);
  });
})();
</script></body></html>"""


def main():
    ap = argparse.ArgumentParser(description='Send your unit photos from this PC to your phones over Wi-Fi, once.')
    ap.add_argument('photos', help='folder with one sub-folder per faction')
    ap.add_argument('--phones', type=int, default=2, help='stop after this many phones have imported (default 2)')
    ap.add_argument('--port', type=int, default=8791)
    ap.add_argument('--list', action='store_true', help='only show which files match, then exit')
    a = ap.parse_args()

    found, skipped, unmatched = match(a.photos)
    print(f'Matched {len(set(found.values()))} photos to {len(found)} datasheets. '
          f'Skipped {len(skipped)} (combat patrols, kill teams, upgrades, terrain). Not matched: {len(unmatched)}.')
    if unmatched:
        print('Not matched (rename them to the datasheet name to include them):')
        for u in unmatched:
            print('   ', u)
    if a.list:
        return

    tmp = tempfile.mkdtemp(prefix='wh40k-photos-')
    print('Shrinking photos…')
    files = make_thumbs(found, tmp)
    manifest = json.dumps(files).encode()
    # one-file bundle for phones that can't link the transfer tab back to the app (iPhone, home-screen apps)
    import base64
    bundle = json.dumps({'type': 'wh40k-photos', 'v': 1, 'items': [
        {'ids': f['ids'], 'data': 'data:image/jpeg;base64,' + base64.b64encode(open(os.path.join(tmp, f['f']), 'rb').read()).decode()} for f in files]}).encode()
    page = SHARE_PAGE.replace('__ORIGINS__', json.dumps(APP_ORIGINS)).encode()
    done = {'n': 0}

    class H(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def send(self, code, body, ctype):
            self.send_response(code)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            p = self.path.split('?')[0]
            if p in ('/', '/share.html'):
                return self.send(200, page, 'text/html; charset=utf-8')
            if p == '/manifest.json':
                return self.send(200, manifest, 'application/json')
            if p == '/wh40k-photos.json':
                self.send_response(200)
                self.send_header('Content-Type', 'application/octet-stream')
                self.send_header('Content-Disposition', 'attachment; filename="wh40k-photos.json"')
                self.send_header('Content-Length', str(len(bundle)))
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                self.wfile.write(bundle)
                done['n'] += 1
                print(f'Photo file downloaded ({done["n"]} of {a.phones}).')
                if done['n'] >= a.phones:
                    threading.Thread(target=lambda: (__import__('time').sleep(3), srv.shutdown()), daemon=True).start()
                return
            m = re.fullmatch(r'/img/(\d+\.jpg)', p)
            if m and os.path.exists(os.path.join(tmp, m.group(1))):
                with open(os.path.join(tmp, m.group(1)), 'rb') as fh:
                    return self.send(200, fh.read(), 'image/jpeg')
            self.send(404, b'not found', 'text/plain')

        def do_POST(self):
            if self.path == '/done':
                done['n'] += 1
                print(f'Phone {done["n"]} of {a.phones} finished.')
                self.send(200, b'ok', 'text/plain')
                if done['n'] >= a.phones:
                    threading.Thread(target=srv.shutdown, daemon=True).start()
            else:
                self.send(404, b'', 'text/plain')

    srv = ThreadingHTTPServer(('0.0.0.0', a.port), H)
    addr = f'http://{lan_ip()}:{a.port}'
    print('\nReady. On each phone (same Wi-Fi as this PC):')
    print('  WH40K Army Calc -> Download photos (home screen)')
    print(f'  Address: {addr}')
    if addr != APP_DEFAULT_PC:
        print(f'  NOTE: this PC\'s address changed (the app expects {APP_DEFAULT_PC}). If the phone can\'t connect,')
        print(f'        type {addr} into the address box the app shows, then tap Try again.')
    print(f'  iPhone: if the transfer tab stays blank, open {addr} in Safari, tap DOWNLOAD PHOTO FILE,')
    print('  then in the app: Download photos -> Import photo file -> pick wh40k-photos.json from Files.')
    print(f'\nThe server stops by itself after {a.phones} phone(s). Press Ctrl+C to stop early.')
    print('If Windows asks, allow Python on Private networks.')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
        shutil.rmtree(tmp, ignore_errors=True)
        print('Stopped. Temporary files deleted.')


if __name__ == '__main__':
    main()
