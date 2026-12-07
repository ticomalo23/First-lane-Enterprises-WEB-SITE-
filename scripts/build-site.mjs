import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';

const root = new URL('../', import.meta.url);
const cloudflare = process.argv.includes('--cloudflare');
const output = new URL(cloudflare ? '.cloudflare/' : 'dist/server/', root);
const publicAssets = new URL('assets/', output);
if (cloudflare && process.env.WRANGLER_CI_OVERRIDE_NAME) {
  const config = JSON.parse(await readFile(new URL('wrangler.jsonc', root), 'utf8'));
  if (config.routes?.some((route) => route.custom_domain)
      && process.env.WRANGLER_CI_OVERRIDE_NAME !== config.name) {
    throw new Error(`The custom domain must be deployed from the "${config.name}" Worker.`);
  }
}
if (cloudflare) await rm(publicAssets, { force: true, recursive: true });
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp',
};
const assets = {};
for (const directory of ['', 'vehicle-photos/']) {
  for (const entry of await readdir(new URL('dist/' + directory, root), { withFileTypes: true })) {
    const type = mime[extname(entry.name)];
    if (!entry.isFile() || !type || (directory && type !== 'image/webp')) continue;
    const path = directory + entry.name;
    const content = await readFile(new URL('dist/' + path, root));
    if (cloudflare && path !== 'credit-application-example.html') {
      await mkdir(new URL(directory || './', publicAssets), { recursive: true });
      await writeFile(new URL(path, publicAssets), content);
      assets['/' + path] = { type };
      continue;
    }
    const binary = type.startsWith('image/');
    assets['/' + path] = { type, binary, body: content.toString(binary ? 'base64' : 'utf8') };
  }
}
const manualInventory = JSON.parse(await readFile(new URL('data/manual-inventory.json', root), 'utf8'));
for (const vehicle of manualInventory) {
  if (!vehicle.photos.length || vehicle.photos.some((path) => assets[path]?.type !== 'image/webp')) {
    throw new Error('Missing inventory photo for ' + vehicle.id);
  }
}
await mkdir(output, { recursive: true });
const worker = await readFile(new URL('worker/index.js', root), 'utf8');
await writeFile(new URL(cloudflare ? 'index.mjs' : 'index.js', output), 'const ASSETS = ' + JSON.stringify(assets)
  + ';\nconst MANUAL_INVENTORY = ' + JSON.stringify(manualInventory) + ';\n' + worker);
