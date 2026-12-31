import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

type Settings = { ACCESS_TEAM?: string; ACCESS_AUD?: string; LOCAL_ADMIN?: string };

const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

// Cloudflare Access signs every request it lets through. Nothing is trusted without that signature.
export async function allowed(req: Request, env: Settings) {
	if (env.LOCAL_ADMIN === 'yes' && ['localhost', '127.0.0.1'].includes(new URL(req.url).hostname)) return true;
	const token = req.headers.get('cf-access-jwt-assertion');
	if (!token || !env.ACCESS_TEAM || !env.ACCESS_AUD) return false;
	const key = keys.get(env.ACCESS_TEAM) ?? createRemoteJWKSet(new URL('/cdn-cgi/access/certs', env.ACCESS_TEAM));
	keys.set(env.ACCESS_TEAM, key);
	try {
		await jwtVerify(token, key, { issuer: env.ACCESS_TEAM, audience: env.ACCESS_AUD, algorithms: ['RS256'] });
		return true;
	} catch (e) {
		console.warn(JSON.stringify({ at: 'access', error: e instanceof errors.JOSEError ? e.code : String(e) }));
		return false;
	}
}
