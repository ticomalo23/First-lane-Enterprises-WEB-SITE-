import { createRemoteJWKSet, jwtVerify } from 'jose';

export function accessVerifier({ teamDomain, audience, ownerEmail, keys }) {
  const issuer = new URL(teamDomain);
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer.origin)
      || issuer.href !== issuer.origin + '/' || !audience || !ownerEmail) {
    throw new Error('Set the Cloudflare Access team domain, application audience and owner email');
  }
  const jwks = keys ?? createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer), { timeoutDuration: 4000 });
  return async (token) => {
    if (typeof token !== 'string' || token.length > 8192) return null;
    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer: issuer.origin,
        audience,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'sub', 'email'],
      });
      const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
      return typeof payload.sub === 'string' && payload.sub && email === ownerEmail.toLowerCase()
        ? { id: payload.sub, email } : null;
    } catch {
      return null;
    }
  };
}
