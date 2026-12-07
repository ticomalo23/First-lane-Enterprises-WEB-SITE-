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
  assert.equal(vehicles.length, 13);
  const photos = vehicles.flatMap((vehicle) => vehicle.photos);
  assert.equal(photos.length, 63);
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
