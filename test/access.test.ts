import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { allowed } from '../src/access.ts';

const env = { ACCESS_TEAM: 'https://team.example.com', ACCESS_AUD: 'admin-app' };
const ours = await generateKeyPair('RS256'), theirs = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(ours.publicKey), kid: 'k', alg: 'RS256' };
globalThis.fetch = async () => Response.json({ keys: [jwk] });

const token = ({ key = ours.privateKey, iss = env.ACCESS_TEAM, aud = env.ACCESS_AUD, exp = '5m' } = {}) =>
	new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(key);
const ask = (t: string | null, e: Parameters<typeof allowed>[1] = env, url = 'https://nammahari.com/admin') => allowed(new Request(url, { headers: t ? { 'cf-access-jwt-assertion': t } : {} }), e);

test('only a token Cloudflare signed for this app opens the admin', async () => {
	assert.equal(await ask(await token()), true);
	assert.equal(await ask(null), false);
	assert.equal(await ask('a.b.c'), false);
	assert.equal(await ask(await token({ key: theirs.privateKey })), false);
	assert.equal(await ask(await token({ aud: 'another-app' })), false);
	assert.equal(await ask(await token({ iss: 'https://other.example.com' })), false);
	assert.equal(await ask(await token({ exp: '-1m' })), false);
});

test('without Access settings the admin stays shut', async () => assert.equal(await ask(await token(), {}), false));

test('the local switch works on this computer only', async () => {
	assert.equal(await ask(null, { LOCAL_ADMIN: 'yes' }, 'http://localhost:5190/admin'), true);
	assert.equal(await ask(null, { LOCAL_ADMIN: 'yes' }), false);
	assert.equal(await ask(null, {}, 'http://localhost:5190/admin'), false);
});
