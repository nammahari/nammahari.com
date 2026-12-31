import { slugify } from '../shared/text.ts';
import type { Action, Doc, Home, ListItem } from '../shared/types.ts';
import { allowed } from './access.ts';
import { cleanHome, cleanPost, problem } from './clean.ts';
import { HOME } from './home.ts';
import * as views from './views.ts';

// A row of the docs table. The three contents are stored as JSON.
type Row = Omit<Doc, 'draft' | 'live' | 'previous'> & { draft: string; live: string | null; previous: string | null };
type LiveRow = { id: string; slug: string; live: string; published_at: string };
type Body = { version?: unknown; draft?: unknown; slug?: unknown };

const MAX_DOC = 512 * 1024, MAX_PHOTO = 10 * 1024 * 1024;
const PHOTOS: Record<string, string | undefined> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
const CSP = "default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const CSP_PUBLIC = CSP + "; script-src 'self' https://cloud.umami.is; connect-src 'self' https://gateway.umami.is";

const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const now = () => new Date().toISOString();

export default {
	async fetch(req, env) {
		let res: Response;
		try {
			res = await route(req, env);
		} catch (e) {
			console.error(JSON.stringify({ at: new URL(req.url).pathname, error: String(e), stack: e instanceof Error ? e.stack : undefined }));
			res = new Response('Something broke on our side. Please try again.', { status: 500 });
		}
		res = new Response(res.body, res);
		res.headers.set('content-security-policy', new URL(req.url).pathname.startsWith('/admin') ? CSP : CSP_PUBLIC);
		res.headers.set('x-content-type-options', 'nosniff');
		res.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
		return res;
	},
} satisfies ExportedHandler<Env>;

async function route(req: Request, env: Env) {
	const url = new URL(req.url), path = url.pathname;
	if (url.hostname.startsWith('www.')) return Response.redirect(`https://${url.hostname.slice(4)}${path}${url.search}`, 301);
	if (path === '/admin' || path.startsWith('/admin/')) return admin(req, env, path);
	if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

	if (path.startsWith('/photos/')) return photo(env, path.slice(8));
	if (path === '/feed.xml') return new Response(views.feed(await posts(env, 20), url.origin), { headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'public, max-age=600' } });

	const h = await liveHome(env);
	if (path === '/') return html(views.home(h));
	if (path === '/writing') return html(views.writing(await posts(env, 500), h.email));
	if (path.startsWith('/writing/')) {
		const p = await env.DB.prepare("SELECT id, slug, live, published_at FROM docs WHERE slug = ? AND kind = 'post' AND live IS NOT NULL AND deleted_at IS NULL").bind(decode(path.slice(9))).first<LiveRow>();
		if (p) return html(views.post(openLive(p), h.email));
	}
	return html(views.missing(h.email), 404);
}

const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return ''; } };
const parse = (s: string | null) => s === null ? null : JSON.parse(s);
const open = (r: Row): Doc => ({ ...r, draft: parse(r.draft), live: parse(r.live), previous: parse(r.previous) });
const openLive = (r: LiveRow): views.LivePost => ({ ...r, live: parse(r.live) });

async function liveHome(env: Env): Promise<Home> {
	const r = await env.DB.prepare("SELECT live FROM docs WHERE id = 'home'").first<{ live: string | null }>();
	return r?.live ? JSON.parse(r.live) : HOME;
}

async function posts(env: Env, limit: number) {
	const { results } = await env.DB.prepare("SELECT id, slug, live, published_at FROM docs WHERE kind = 'post' AND live IS NOT NULL AND deleted_at IS NULL ORDER BY published_at DESC LIMIT ?").bind(limit).all<LiveRow>();
	return results.map(openLive);
}

async function photo(env: Env, key: string) {
	const o = await env.PHOTOS.get(key);
	if (!o) return new Response('Not found', { status: 404 });
	return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType ?? 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable' } });
}

async function admin(req: Request, env: Env, path: string) {
	const api = path.startsWith('/admin/api/');
	if (!await allowed(req, env)) return api ? json({ error: 'Signed out.' }, 401) : html(views.shut, 403);

	if (!api) {
		if (path === '/admin' || path === '/admin/') return html(views.admin);
		if (path.startsWith('/admin/preview/')) return preview(env, path.slice(15));
		return env.ASSETS.fetch(req);
	}
	// The Access cookie travels with any request, so changes must come from our own page.
	if (req.method !== 'GET' && req.headers.get('origin') !== new URL(req.url).origin) return json({ error: 'Wrong origin.' }, 403);

	if (path === '/admin/api/photos' && req.method === 'POST') return upload(req, env);
	if (path === '/admin/api/docs' && req.method === 'GET') return list(env);
	const m = path.match(/^\/admin\/api\/docs\/(home|[0-9a-f-]{36})(?:\/(publish|undo|unpublish|discard|delete|restore))?$/);
	if (!m) return json({ error: 'Not found.' }, 404);
	const [, id, action] = m;
	if (req.method === 'GET' && !action) {
		const doc = await find(env, id);
		return doc ? json(doc) : json({ error: 'This post is gone.' }, 404);
	}
	if (req.method === 'PUT' && !action) return save(req, env, id);
	if (req.method === 'POST' && action) return act(req, env, id, action as Action);
	return json({ error: 'Method not allowed.' }, 405);
}

async function find(env: Env, id: string): Promise<Doc | null> {
	const r = await env.DB.prepare('SELECT * FROM docs WHERE id = ? AND deleted_at IS NULL').bind(id).first<Row>();
	if (r) return open(r);
	return id === 'home' ? { id, kind: 'home', slug: null, version: 0, published_at: null, draft: HOME, live: HOME, previous: null } : null;
}

async function list(env: Env) {
	const { results } = await env.DB.prepare("SELECT id, slug, json_extract(draft, '$.title') AS title, live IS NOT NULL AS live FROM docs WHERE kind = 'post' AND deleted_at IS NULL ORDER BY COALESCE(published_at, updated_at) DESC").all<ListItem>();
	return json(results);
}

async function preview(env: Env, id: string) {
	const doc = await find(env, id);
	if (!doc) return html(views.missing(HOME.email), 404);
	const page = doc.kind === 'home' ? views.home(doc.draft) : views.post({ ...doc, live: doc.draft }, (await liveHome(env)).email);
	return html(page.replace(views.UMAMI, ''));
}

// Returns the parsed body, or null when it is too big or not JSON.
async function body(req: Request): Promise<Body | null> {
	if (Number(req.headers.get('content-length') ?? Infinity) > MAX_DOC) return null;
	try { return await req.json(); } catch { return null; }
}

async function save(req: Request, env: Env, id: string) {
	const b = await body(req);
	if (!b || typeof b.version !== 'number' || !Number.isInteger(b.version)) return json({ error: 'This is too long to save as one post.' }, 413);
	const isHome = id === 'home', draft = JSON.stringify(isHome ? cleanHome(b.draft) : cleanPost(b.draft));
	const r = b.version === 0
		? await env.DB.prepare('INSERT INTO docs (id, kind, draft, live, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').bind(id, isHome ? 'home' : 'post', draft, isHome ? JSON.stringify(HOME) : null, now()).run()
		: await env.DB.prepare('UPDATE docs SET draft = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND deleted_at IS NULL').bind(draft, now(), id, b.version).run();
	return r.meta.changes ? json({ version: b.version + 1 }) : json({ error: 'This changed somewhere else.' }, 409);
}

async function act(req: Request, env: Env, id: string, action: Action) {
	const b = await body(req);
	if (!b) return json({ error: 'Bad request.' }, 400);
	if (action === 'restore') {
		await env.DB.prepare('UPDATE docs SET deleted_at = NULL WHERE id = ?').bind(id).run();
		return json(await find(env, id));
	}
	const doc = await find(env, id);
	if (!doc?.version) return json({ error: 'This post is gone.' }, 404);
	if (doc.version !== b.version) return json({ error: 'This changed somewhere else.' }, 409);
	if (id === 'home' && ['unpublish', 'delete'].includes(action)) return json({ error: 'The home page always stays.' }, 400);
	if (action === 'publish') return publish(env, doc, b);
	if (action === 'discard' && !doc.live) return json({ error: 'Nothing is live to go back to.' }, 400);

	const sql = {
		undo: 'live = previous, previous = NULL, published_at = CASE WHEN previous IS NULL THEN NULL ELSE published_at END',
		unpublish: 'live = NULL, previous = NULL, published_at = NULL',
		discard: 'draft = live',
		delete: `deleted_at = '${now()}'`,
	}[action];
	const r = await env.DB.prepare(`UPDATE docs SET ${sql}, version = version + 1 WHERE id = ? AND version = ?`).bind(id, doc.version).run();
	if (!r.meta.changes) return json({ error: 'This changed somewhere else.' }, 409);
	return json(action === 'delete' ? {} : await find(env, id));
}

async function publish(env: Env, doc: Doc, b: Body) {
	const wrong = problem(doc);
	if (wrong) return json(wrong, 422);
	let slug = doc.slug;
	// The address is fixed once a post is live, so links to it keep working.
	if (doc.kind === 'post' && !doc.live) {
		slug = slugify(String(b.slug ?? ''));
		if (!slug) return json({ field: 'slug', error: 'Add an address, like small-event.' }, 422);
		const other = await env.DB.prepare('SELECT 1 FROM docs WHERE slug = ? AND id != ?').bind(slug, doc.id).first();
		if (other) return json({ field: 'slug', error: 'Another post already uses this address.' }, 422);
	}
	const r = await env.DB.prepare('UPDATE docs SET previous = live, live = draft, slug = ?, published_at = COALESCE(published_at, ?), version = version + 1 WHERE id = ? AND version = ?').bind(slug, now(), doc.id, doc.version).run();
	if (!r.meta.changes) return json({ error: 'This changed somewhere else.' }, 409);
	return json(await find(env, doc.id));
}

async function upload(req: Request, env: Env) {
	const type = req.headers.get('content-type') ?? '', ext = PHOTOS[type], length = Number(req.headers.get('content-length'));
	if (!ext) return json({ error: 'Use a JPG, PNG, WebP or GIF.' }, 415);
	if (!length || length > MAX_PHOTO) return json({ error: 'That photo is over 10 MB.' }, 413);
	const key = `${crypto.randomUUID()}.${ext}`;
	await env.PHOTOS.put(key, req.body, { httpMetadata: { contentType: type } });
	return json({ src: `/photos/${key}` });
}
