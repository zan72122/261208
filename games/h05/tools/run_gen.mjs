// Usage: node run_gen.mjs <script-in-page.js> <outdir>
// The page script must define async function main() returning {filename: dataURL, ...} (and optional "__json": object)
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [,, scriptPath, outDir] = process.argv;
const browser = await chromium.launch({ args: ['--disable-web-security'] });
const page = await browser.newPage();
page.on('console', m => console.log('[page]', m.text()));
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('file://' + path.join(here, 'gen.html'));
await page.addScriptTag({ content: fs.readFileSync(scriptPath, 'utf8') });
const t0 = Date.now();
const res = await page.evaluate(async () => await main());
console.log('rendered in', Date.now() - t0, 'ms');
fs.mkdirSync(outDir, { recursive: true });
for (const [k, v] of Object.entries(res)) {
  if (k === '__json') { for (const [jk, jv] of Object.entries(v)) { fs.mkdirSync(path.dirname(path.join(outDir, jk)), { recursive: true }); fs.writeFileSync(path.join(outDir, jk), JSON.stringify(jv)); if (jk.endsWith('hamsters.json')) fs.writeFileSync(path.join(outDir, jk.replace('hamsters.json', 'hamsters_meta.js')), 'window.HAM_META = ' + JSON.stringify(jv) + ';\n'); } continue; }
  fs.mkdirSync(path.dirname(path.join(outDir, k)), { recursive: true });
  const b64 = v.split(',')[1];
  fs.writeFileSync(path.join(outDir, k), Buffer.from(b64, 'base64'));
  console.log('wrote', k);
}
await browser.close();
