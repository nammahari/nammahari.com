import { createRemoteJWKSet, jwtVerify } from 'jose';

const keys = new Map();

// Cloudflare Access signs every request it lets through. Nothing is trusted without that signature.
export async function allowed(req, env) {
	if (env.LOCAL_ADMIN === 'yes' && ['localhost', '127.0.0.1'].includes(new URL(req.url).hostname)) return true;
	const token = req.headers.get('cf-access-jwt-assertion');
	if (!token || !env.ACCESS_TEAM || !env.ACCESS_AUD) return false;
	if (!keys.has(env.ACCESS_TEAM)) keys.set(env.ACCESS_TEAM, createRemoteJWKSet(new URL('/cdn-cgi/access/certs', env.ACCESS_TEAM)));
	try {
		await jwtVerify(token, keys.get(env.ACCESS_TEAM), { issuer: env.ACCESS_TEAM, audience: env.ACCESS_AUD, algorithms: ['RS256'] });
		return true;
	} catch (e) {
		console.warn(JSON.stringify({ at: 'access', error: e.code || e.message }));
		return false;
	}
}
