const contactKinds = new Set(['contact', 'trade', 'test-drive', 'financing']);
const imageTypes = new Map([
  ['image/jpeg', [0xff, 0xd8, 0xff]],
  ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['image/webp', [0x52, 0x49, 0x46, 0x46]],
]);
const maxPhotoBytes = 2 * 1024 * 1024;
const maxRequestBytes = 3 * maxPhotoBytes + 32768;
const baseHeaders = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
const noStore = { ...baseHeaders, 'Cache-Control': 'no-store' };

class SubmissionError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: noStore });
}

function httpsUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url;
  } catch {}
  return null;
}

function dealerOrigin(env) {
  const url = httpsUrl(env.DEALER_API_ORIGIN);
  return url && url.pathname === '/' && !url.search && !url.hash ? url.origin : '';
}

function creditApplication(env) {
  return httpsUrl(env.UAC_APPLICATION_URL)?.href ?? '';
}

function owner(request, env) {
  const email = request.headers.get('oai-authenticated-user-email')?.toLowerCase();
  return Boolean(env.LEAD_INBOX_EMAIL && request.headers.get('oai-authenticated-user-id')
    && email === env.LEAD_INBOX_EMAIL.trim().toLowerCase());
}

function publicVehicle(vehicle, origin) {
  if (!vehicle || !['Listed', 'Sold'].includes(vehicle.status) || !vehicle.make || !vehicle.model
      || !/^[\w-]{1,64}$/.test(String(vehicle.id ?? ''))) return null;
  const fields = ['id', 'year', 'make', 'model', 'trim', 'color', 'title_status', 'description', 'status'];
  const entry = Object.fromEntries(fields.map((field) => [field, String(vehicle[field] ?? '').slice(0, 2500)]));
  if (Number.isSafeInteger(vehicle.mileage) && vehicle.mileage >= 0) entry.mileage = vehicle.mileage;
  if (origin && vehicle.status === 'Listed' && Number.isFinite(vehicle.price) && vehicle.price > 0) entry.price = vehicle.price;
  entry.featured = vehicle.status === 'Listed' && vehicle.featured === true;
  entry.financing_eligible = vehicle.status === 'Listed' && vehicle.financing_eligible === true;
  entry.features = Array.isArray(vehicle.features) ? vehicle.features.filter((item) => typeof item === 'string').slice(0, 20).map((item) => item.slice(0, 150)) : [];
  if (!origin) {
    entry.description_es = vehicle.description_es;
    entry.features_es = vehicle.features_es;
  }
  entry.photos = Array.isArray(vehicle.photos) ? vehicle.photos.slice(0, 32).flatMap((value) => {
    if (typeof value !== 'string') return [];
    if (!origin) return /^\/vehicle-photos\/[\w-]+\.webp$/.test(value) && ASSETS[value] ? [value] : [];
    if (!/^\/(?:api\/public\/vehicle-photos\/[\w-]+|static\/uploads)\/[\w.-]+\.(?:jpe?g|png|webp|gif)$/i.test(value)) return [];
    const url = new URL(value, origin);
    return url.origin === origin ? [url.href] : [];
  }) : [];
  return entry;
}

async function inventory(env) {
  const origin = dealerOrigin(env);
  if (!origin) return MANUAL_INVENTORY.map((vehicle) => publicVehicle(vehicle, '')).filter(Boolean);
  const response = await fetch(origin + '/api/public/vehicles', {
    headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(4500),
  }).catch(() => null);
  if (!response?.ok) throw new SubmissionError(503, 'inventory_offline');
  const data = await response.json();
  if (!Array.isArray(data.vehicles)) throw new SubmissionError(503, 'inventory_offline');
  return data.vehicles.map((vehicle) => publicVehicle(vehicle, origin)).filter(Boolean);
}

function value(form, key, max, required = true) {
  const item = form.get(key);
  const text = typeof item === 'string' ? item.trim() : '';
  if ((required && !text) || text.length > max) throw new SubmissionError(400, key);
  return text;
}

function numberValue(form, key, min, max) {
  const text = value(form, key, 12);
  const number = Number(text);
  if (!/^\d+(?:\.\d{1,2})?$/.test(text) || number < min || number > max) throw new SubmissionError(400, key);
  return number;
}

function centralDate() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date());
  const byType = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return byType.year + '-' + byType.month + '-' + byType.day;
}

async function details(form, kind, env) {
  const needsBoth = kind === 'trade' || kind === 'test-drive';
  const phone = value(form, 'phone', 30, needsBoth);
  const email = value(form, 'email', 150, needsBoth);
  if (phone && !/^\+?[0-9().\s-]{7,29}$/.test(phone)) throw new SubmissionError(400, 'phone');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new SubmissionError(400, 'email');
  if (!phone && !email) throw new SubmissionError(400, 'contact_details');
  const payload = { name: value(form, 'name', 120), phone, email, lang: form.get('lang') === 'es' ? 'es' : 'en' };
  payload.text_consent = form.get('textConsent') === 'on';
  payload.email_consent = form.get('emailConsent') === 'on';
  if (kind === 'contact') return { ...payload, message: value(form, 'message', 2000) };
  if (kind === 'financing') {
    const monthly = value(form, 'monthly_payment', 12, false);
    const apr = value(form, 'apr', 12, false);
    if (monthly) payload.desired_monthly_payment = numberValue(form, 'monthly_payment', 0, 10000);
    if (apr) payload.desired_apr = numberValue(form, 'apr', 0, 100);
    const id = value(form, 'vehicle', 80, false);
    if (id) {
      const vehicle = (await inventory(env)).find((entry) => entry.id === id && entry.status === 'Listed' && entry.financing_eligible);
      if (!vehicle) throw new SubmissionError(409, 'vehicle_unavailable');
      payload.vehicle_id = id;
      payload.vehicle = [vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(' ');
    }
    return payload;
  }
  if (kind === 'test-drive') {
    const date = value(form, 'date', 10);
    const time = value(form, 'time', 5);
    const timestamp = Date.parse(date + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(timestamp)
        || new Date(timestamp).toISOString().slice(0, 10) !== date || date < centralDate()) throw new SubmissionError(400, 'date');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new SubmissionError(400, 'time');
    const id = value(form, 'vehicle', 80);
    const vehicle = (await inventory(env)).find((entry) => entry.id === id && entry.status === 'Listed');
    if (!vehicle) throw new SubmissionError(409, 'vehicle_unavailable');
    return { ...payload, date, time, time_zone: 'America/Chicago', vehicle_id: id,
      vehicle: [vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(' ') };
  }
  const intent = value(form, 'intent', 10);
  if (!['sell', 'trade'].includes(intent)) throw new SubmissionError(400, 'intent');
  const vin = value(form, 'vin', 17).toUpperCase();
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) throw new SubmissionError(400, 'vin');
  const year = numberValue(form, 'year', 1981, new Date().getUTCFullYear() + 2);
  const mileage = numberValue(form, 'mileage', 0, 2000000);
  if (!Number.isInteger(year) || !Number.isInteger(mileage)) throw new SubmissionError(400, 'vehicle_details');
  const title = value(form, 'title', 20);
  if (!['clean', 'rebuilt', 'salvage', 'other', 'unsure'].includes(title)) throw new SubmissionError(400, 'title');
  return { ...payload, intent, vin, year, mileage, title, make: value(form, 'make', 50),
    model: value(form, 'model', 80), condition: value(form, 'condition', 1200),
    expected_price: numberValue(form, 'price', 0, 1000000) };
}

async function readForm(request, maxBytes = maxRequestBytes) {
  if (!request.headers.get('Content-Type')?.startsWith('multipart/form-data;')) throw new SubmissionError(415, 'form');
  if (!request.body || Number(request.headers.get('Content-Length')) > maxBytes) throw new SubmissionError(413, 'size');
  const reader = request.body.getReader();
  let length = 0;
  const chunks = [];
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      length += result.value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        throw new SubmissionError(413, 'size');
      }
      chunks.push(result.value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Response(new Blob(chunks), { headers: { 'Content-Type': request.headers.get('Content-Type') } })
    .formData().catch(() => { throw new SubmissionError(400, 'form'); });
}

async function validatePhotos(form) {
  const files = form.getAll('photos').filter((item) => item instanceof File && item.size);
  if (!files.length || files.length > 3) throw new SubmissionError(400, 'photos');
  for (const file of files) {
    const signature = imageTypes.get(file.type);
    if (file.size > maxPhotoBytes || !signature) throw new SubmissionError(400, 'photos');
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (signature.some((byte, i) => bytes[i] !== byte)
        || (file.type === 'image/webp' && String.fromCharCode(...bytes.slice(8, 12)) !== 'WEBP')) {
      throw new SubmissionError(400, 'photos');
    }
  }
  return files;
}

async function rateLimit(request, env) {
  const windowNumber = Math.floor(Date.now() / 900000);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.LEAD_RATE_SECRET + ':' + windowNumber + ':' + ip));
  const client = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const limit = await env.DB.prepare(
    'INSERT INTO rate_windows (client, window, attempts) VALUES (?, ?, 1) ON CONFLICT (client, window) DO UPDATE SET attempts = attempts + 1 WHERE attempts < 8 RETURNING attempts'
  ).bind(client, windowNumber).first();
  await env.DB.prepare('DELETE FROM rate_windows WHERE window < ?').bind(windowNumber - 4).run();
  if (!limit) throw new SubmissionError(429, 'rate');
}

async function submit(request, env) {
  if (!env.DB || !env.BUCKET || !env.LEAD_INBOX_EMAIL || !env.LEAD_RATE_SECRET) throw new SubmissionError(503, 'unavailable');
  if (request.headers.get('Origin') !== new URL(request.url).origin) throw new SubmissionError(403, 'origin');
  await rateLimit(request, env);
  const form = await readForm(request);
  if (form.get('companyWebsite')) throw new SubmissionError(400, 'form');
  const kind = form.get('kind');
  if (!contactKinds.has(kind)) throw new SubmissionError(400, 'kind');
  const payload = await details(form, kind, env);
  const files = kind === 'trade' ? await validatePhotos(form) : [];
  const id = crypto.randomUUID();
  const stored = [];
  try {
    for (const [index, image] of files.entries()) {
      const key = id + '/' + (index + 1);
      await env.BUCKET.put(key, await image.arrayBuffer(), { httpMetadata: { contentType: image.type } });
      stored.push(key);
    }
    payload.photo_count = stored.length;
    await env.DB.prepare('INSERT INTO leads (id, kind, created_at, payload) VALUES (?, ?, ?, ?)')
      .bind(id, kind, new Date().toISOString(), JSON.stringify(payload)).run();
  } catch (error) {
    if (stored.length) await env.BUCKET.delete(stored).catch(() => {});
    throw error;
  }
  return json({ id }, 201);
}

async function submitCreditTest(request, env) {
  if (!owner(request, env)) return json({ error: 'not_found' }, 404);
  if (!env.DB) throw new SubmissionError(503, 'unavailable');
  if (request.headers.get('Origin') !== new URL(request.url).origin) throw new SubmissionError(403, 'origin');
  const form = await readForm(request, 4096);
  const role = value(form, 'example-role', 10);
  if (!['individual', 'cosigner', 'joint'].includes(role)) throw new SubmissionError(400, 'role');

  const allowed = new Set(['example-role', 'primary_housing', 'primary_income', 'primary_debts',
    'monthly_payment', 'apr', 'primary_review']);
  if (role !== 'individual') {
    for (const field of ['second_housing', 'second_income', 'second_debts', 'second_review']) allowed.add(field);
  }
  if ([...form.entries()].some(([key, field]) => !allowed.has(key)
      || typeof field !== 'string' || form.getAll(key).length !== 1)) {
    throw new SubmissionError(400, 'form');
  }

  const sampleApplicant = (prefix, name) => {
    if (form.get(prefix + '_review') !== 'yes') throw new SubmissionError(400, 'review');
    return {
      fictional_name: name,
      monthly_housing: numberValue(form, prefix + '_housing', 0, 50000),
      gross_monthly_income: numberValue(form, prefix + '_income', 0, 50000),
      other_monthly_debts: numberValue(form, prefix + '_debts', 0, 50000),
      test_review_confirmed: true,
    };
  };
  const payload = {
    test_only: true, application_type: role, photo_count: 0,
    primary: sampleApplicant('primary', 'Jordan Example'),
    desired_monthly_payment: numberValue(form, 'monthly_payment', 0, 10000),
    desired_apr: numberValue(form, 'apr', 0, 100),
  };
  if (role !== 'individual') payload.second = sampleApplicant('second', 'Taylor Example');
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO leads (id, kind, created_at, payload) VALUES (?, ?, ?, ?)')
    .bind(id, 'credit_application_test', new Date().toISOString(), JSON.stringify(payload)).run();
  return json({ id }, 201);
}

function escape(value) {
  return String(value).replace(/[&<>"']/g, (symbol) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[symbol]
  ));
}

async function inbox(request, env, path, url) {
  if (!owner(request, env) || !env.DB) return new Response('Not found', { status: 404, headers: noStore });
  const imagePath = /^\/staff\/photos\/([\da-f-]{36})\/([1-3])$/.exec(path);
  if (imagePath && env.BUCKET) {
    const [, id, index] = imagePath;
    const row = await env.DB.prepare('SELECT payload FROM leads WHERE id = ?').bind(id).first();
    if (row && Number(index) <= JSON.parse(row.payload).photo_count) {
      const photo = await env.BUCKET.get(id + '/' + index);
      if (photo) {
        const type = photo.httpMetadata?.contentType;
        const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type];
        return new Response(photo.body, { headers: { ...noStore, 'Content-Type': type || 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="vehicle-photo-' + index + '.' + (extension || 'bin') + '"' } });
      }
    }
    return new Response('Not found', { status: 404, headers: noStore });
  }
  if (path !== '/staff/leads') return new Response('Not found', { status: 404, headers: noStore });
  const page = /^[0-9]{1,5}$/.test(url.searchParams.get('page') ?? '') ? Number(url.searchParams.get('page')) : 0;
  const { results } = await env.DB.prepare('SELECT id, kind, created_at, payload FROM leads ORDER BY created_at DESC, id DESC LIMIT 26 OFFSET ?').bind(page * 25).all();
  const entries = results.slice(0, 25).map((lead) => {
    const data = JSON.parse(lead.payload);
    const pics = Array.from({ length: data.photo_count }, (_, i) =>
      '<li><a href="/staff/photos/' + escape(lead.id) + '/' + (i + 1) + '">Download photo ' + (i + 1) + '</a></li>').join('');
    return '<article><h2>' + escape(lead.kind) + '</h2><p>' + escape(lead.created_at) + ' · ' + escape(lead.id)
      + '</p><pre>' + escape(JSON.stringify(data, null, 2)) + '</pre><ul>' + pics + '</ul></article>';
  }).join('');
  const navigation = (page ? '<a href="?page=' + (page - 1) + '">Newer</a> ' : '')
    + (results.length > 25 ? '<a href="?page=' + (page + 1) + '">Older</a>' : '');
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>First Lane · Leads</title><style>body{max-width:44rem;margin:2rem auto;padding:0 1rem;font:1rem system-ui}article{border-top:1px solid #aaa}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><h1>First Lane lead inbox</h1>'
    + (entries || '<p>No requests on this page.</p>') + '<nav>' + navigation + '</nav></html>',
  { headers: { ...noStore, 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (request.method === 'GET' && path === '/api/config') {
        return json({ inventory: Boolean(dealerOrigin(env) || MANUAL_INVENTORY.length), application: creditApplication(env),
          creditExample: owner(request, env),
          leads: Boolean(env.DB && env.BUCKET && env.LEAD_INBOX_EMAIL && env.LEAD_RATE_SECRET) });
      }
      if (request.method === 'GET' && path === '/api/inventory') return json({ vehicles: await inventory(env) });
      if (request.method === 'POST' && path === '/api/leads') return await submit(request, env);
      if (request.method === 'POST' && path === '/staff/credit-application-test') return await submitCreditTest(request, env);
      if (path === '/staff/credit-application-example' && ['GET', 'HEAD'].includes(request.method)) {
        if (!owner(request, env)) return new Response('Not found', { status: 404, headers: noStore });
        const example = ASSETS['/credit-application-example.html'];
        return new Response(request.method === 'HEAD' ? null : example.body, { headers: {
          ...noStore,
          'Content-Type': example.type,
          'X-Robots-Tag': 'noindex, nofollow',
          'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
        } });
      }
      if (path === '/credit-application-example.html') return new Response('Not found', { status: 404, headers: noStore });
      if (request.method === 'GET' && path.startsWith('/staff/')) return await inbox(request, env, path, url);
      const assetPath = path === '/' ? '/index.html' : path === '/credit-application' ? '/credit-application.html' : path;
      const asset = ASSETS[assetPath];
      if (!asset || !['GET', 'HEAD'].includes(request.method)) return new Response('Not found', { status: 404 });
      if (env.STATIC_ASSETS) {
        return await env.STATIC_ASSETS.fetch(new Request(new URL(assetPath, url), request));
      }
      return new Response(request.method === 'HEAD' ? null : asset.binary ? Uint8Array.from(atob(asset.body), (letter) => letter.charCodeAt(0)) : asset.body,
        { headers: { ...baseHeaders, 'Content-Type': asset.type, 'Cache-Control': 'public, max-age=300' } });
    } catch (error) {
      if (error instanceof SubmissionError) return json({ error: error.code }, error.status);
      return json({ error: 'unavailable' }, 503);
    }
  }
};
