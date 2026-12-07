import worker from '../.cloudflare/index.mjs';
import { accessVerifier } from '../portable/access.mjs';
import { d1PhotoStore } from './photos.mjs';

let staffAccess;
function verifyStaff(token, env) {
  if (!token || !env.CF_ACCESS_TEAM_DOMAIN || !env.CF_ACCESS_AUDIENCE || !env.LEAD_INBOX_EMAIL) return null;
  const settings = [env.CF_ACCESS_TEAM_DOMAIN, env.CF_ACCESS_AUDIENCE, env.LEAD_INBOX_EMAIL.trim()];
  const key = JSON.stringify(settings);
  try {
    if (staffAccess?.key !== key) {
      const [teamDomain, audience, ownerEmail] = settings;
      staffAccess = { key, verify: accessVerifier({ teamDomain, audience, ownerEmail }) };
    }
    return staffAccess.verify(token);
  } catch {
    return null;
  }
}

export function createCloudflareWorker(verify = verifyStaff) {
  return {
    async fetch(request, env) {
      const { pathname } = new URL(request.url);
      const headers = new Headers(request.headers);
      headers.delete('oai-authenticated-user-id');
      headers.delete('oai-authenticated-user-email');

      // The existing Worker receives staff identity only from a verified token.
      if (pathname === '/staff' || pathname.startsWith('/staff/')) {
        const staff = await verify(request.headers.get('Cf-Access-Jwt-Assertion'), env);
        if (!staff) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
        headers.set('oai-authenticated-user-id', staff.id);
        headers.set('oai-authenticated-user-email', staff.email);
      }
      headers.delete('Cf-Access-Jwt-Assertion');
      const workerEnv = env.DB ? { ...env, BUCKET: d1PhotoStore(env.DB) } : env;
      return worker.fetch(new Request(request, { headers }), workerEnv);
    },
  };
}

export default createCloudflareWorker();
