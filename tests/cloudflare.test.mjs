import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import { createCloudflareWorker } from '../cloudflare/index.mjs';

const site = 'https://firstlane.example';
const worker = createCloudflareWorker(async (token) => token === 'synthetic-verified-token'
  ? { id: 'owner-test', email: 'owner@example.test' } : null);
const env = {
  LEAD_INBOX_EMAIL: 'owner@example.test',
  STATIC_ASSETS: {
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const asset = new URL('../.cloudflare/assets/' + pathname.slice(1), import.meta.url);
      return new Response(request.method === 'HEAD' ? null : await readFile(asset));
    },
  },
};
const get = (path, init) => worker.fetch(new Request(site + path, init), env);

test('the Cloudflare build preserves public pages and all local vehicle photos', async () => {
  assert.equal((await get('/')).status, 200);
  assert.equal((await get('/credit-application')).status, 200);
  const { vehicles } = await (await get('/api/inventory')).json();
  assert.equal(vehicles.length, 15);
  const lexus = vehicles.find((vehicle) => vehicle.id === 'manual-2011-lexus-is-250');
  assert.equal(lexus.price, 5800);
  assert.equal(lexus.title_status, 'Rebuilt');
  const accord = vehicles.find((vehicle) => vehicle.id === 'manual-2018-honda-accord-ex');
  assert.equal(accord.price, undefined);
  assert.equal(accord.photos.length, 17);
  assert.equal(vehicles.find((vehicle) => vehicle.id === 'manual-2023-toyota-corolla-le').photos.length, 19);
  assert.equal(vehicles.find((vehicle) => vehicle.id === 'manual-2017-honda-cr-v-touring').photos.length, 12);
  const photos = vehicles.flatMap((vehicle) => vehicle.photos);
  assert.equal(new Set(photos).size, photos.length);
  for (const path of photos) assert.equal((await get(path)).status, 200);
});

test('the private credit preview is absent from static assets and requires Access identity', async () => {
  const coordinates = new URL('../.cloudflare/assets/credit-application-example.html', import.meta.url);
  await assert.rejects(stat(coordinates), { code: 'ENOENT' });
  assert.equal((await get('/credit-application-example.html')).status, 404);
  assert.equal((await get('/staff/credit-application-example')).status, 404);
  const denied = await get('/staff/credit-application-example', {
    headers: { 'oai-authenticated-user-email': 'owner@example.test', 'oai-authenticated-user-id': 'owner-test' },
  });
  assert.equal(denied.status, 404);
  const response = await get('/staff/credit-application-example', {
    headers: { 'Cf-Access-Jwt-Assertion': 'synthetic-verified-token' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('Cloudflare stores a 2 MiB trade photo in two D1 rows and reads it intact', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { d1PhotoStore } = await import('../cloudflare/photos.mjs');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(await readFile(new URL('../drizzle/0001_trade_photo_parts.sql', import.meta.url), 'utf8'));
    const d1 = {
      prepare(sql) {
        const statement = db.prepare(sql);
        return { bind(...params) {
          const args = params.map((param) => param instanceof ArrayBuffer ? new Uint8Array(param) : param);
          return { run: () => statement.run(...args), all: async () => ({ results: statement.all(...args) }) };
        } };
      },
      async batch(statements) {
        db.exec('BEGIN');
        try {
          for (const statement of statements) statement.run();
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      },
    };
    const store = d1PhotoStore(d1);
    const key = '61c29965-2bee-4cd8-bb9b-34eeec8a1111/1';
    const photo = new Uint8Array(2 * 1024 * 1024);
    photo[0] = 123;
    photo[photo.length - 1] = 231;
    await store.put(key, photo.buffer, { httpMetadata: { contentType: 'image/png' } });
    assert.equal(db.prepare('SELECT COUNT(*) as count FROM trade_photo_parts').get().count, 2);
    const restored = await store.get(key);
    assert.equal(restored.httpMetadata.contentType, 'image/png');
    assert.deepEqual(new Uint8Array(await restored.body.arrayBuffer()), photo);
    await store.delete([key]);
    assert.equal(await store.get(key), null);
  } finally {
    db.close();
  }
});
