// Gives every script/stylesheet URL in index.html a new ?v= so phones load the latest files after
// each update (browsers otherwise keep old copies of the JS modules for a while).
// Run before each commit:  node tools/bump-version.mjs
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const v = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
const mods = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js'));
const map = { imports: Object.fromEntries(mods.map(f => [`./js/${f}`, `./js/${f}?v=${v}`])) };
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
html = html.replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '');
html = html.replace(/href="css\/app\.css(\?v=\w+)?"/, `href="css/app.css?v=${v}"`);
html = html.replace(/<script type="module" src="js\/app\.js(\?v=\w+)?"><\/script>/,
  `<script type="importmap">${JSON.stringify(map)}</script>\n  <script type="module" src="js/app.js?v=${v}"></script>`);
html = html.replace(/<meta name="app-version" content="\w*">\n?\s*/, '');
html = html.replace('<title>', `<meta name="app-version" content="${v}">\n  <title>`);
fs.writeFileSync(path.join(ROOT, 'index.html'), html);
console.log('version', v);
