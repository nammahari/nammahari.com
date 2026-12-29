import { slugify } from '../text.js';
import { h, wrong } from './dom.js';
import { homeEditor } from './home.js';
import { postEditor } from './post.js';

const $ = id => document.getElementById(id);
const side = $('side'), status = $('status'), actions = $('actions'), root = $('editor'), float = $('float');
let list = [], projects = [], cur = null, retry;

// Every change is kept on this device until the server has it.
const keep = {
	key: id => 'draft:' + id,
	get(id) { try { return JSON.parse(localStorage.getItem(this.key(id))); } catch { return null; } },
	set(id, v) { try { localStorage.setItem(this.key(id), JSON.stringify(v)); return true; } catch { return false; } },
	drop(id) { localStorage.removeItem(this.key(id)); },
	all: () => Object.keys(localStorage).filter(k => k.startsWith('draft:')).map(k => k.slice(6)),
};

async function api(path, opts = {}) {
	const fail = (code, message, field) => { throw Object.assign(new Error(message), { code, field }); };
	let res;
	try { res = await fetch('/admin/api' + path, { redirect: 'manual', ...opts }); } catch { fail('offline', 'No connection.'); }
	// When the session ends, Cloudflare answers with a redirect to its sign-in page.
	if (res.type === 'opaqueredirect' || res.status === 401) fail('out', 'Cloudflare signed you out.');
	const data = await res.json().catch(() => null);
	if (!res.ok || !data) fail(res.status, data?.error || 'The server had a problem.', data?.field);
	return data;
}
const send = (method, path, data) => api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

const button = (label, cls, go) => h('button', { type: 'button', className: 'pill ' + cls, onclick: go }, label);
const show = (text, ...buttons) => {
	status.replaceChildren(...[text].flat());
	actions.replaceChildren(...buttons);
};

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const parts = d => ({ ...Object.fromEntries(['hello', 'people', 'idea', 'good'].flatMap(k => Object.entries(d[k]).map(([n, v]) => [k + n, v]))), built: d.built, turn: d.turn, email: d.email });
function changes({ draft, live }) {
	const a = parts(draft), b = parts(live);
	return Object.keys(a).filter(k => a[k] !== b[k]).length + (same(draft.projects, live.projects) ? 0 : 1);
}

function bar() {
	const { doc, just } = cur, home = doc.kind === 'home', dirty = doc.live && !same(doc.draft, doc.live);
	document.title = home ? 'Home, admin' : `${doc.draft.title || 'New post'}, admin`;
	const preview = button('Preview', '', look), main = button('Publish', 'main', publish);
	if (!doc.live) return show(!doc.version ? 'New post' : cur.savedAt > Date.now() - 60000 ? 'Saved just now' : 'Saved', doc.version ? button('Delete', 'quiet', remove) : '', preview, main);
	if (dirty) {
		const n = home && changes(doc);
		return show(home ? `${n} ${n === 1 ? 'change' : 'changes'}, not live yet` : 'Saved, not live yet', button('Discard', 'quiet', discard), preview, main);
	}
	const path = home ? '/' : '/writing/' + encodeURIComponent(doc.slug);
	const view = h('a', { className: 'pill', href: path, target: '_blank' }, home ? 'View page' : 'View post');
	const undo = just && (doc.previous || !home) ? button('Undo', '', () => act('undo')) : !home && button('Unpublish', 'quiet', () => act('unpublish'));
	show(home ? 'Everything here is live' : ['Live at ', h('a', { href: path, target: '_blank' }, '/writing/' + doc.slug)], undo || '', view);
}

function trouble(e, again) {
	clearTimeout(retry);
	const safe = cur?.kept === false ? 'Copy your words before you close this page.' : 'Your words are safe on this device.';
	if (e.code === 'out') return show(`Cloudflare signed you out. ${safe}`, button('Sign in again', 'main', () => location.reload()));
	if (e.code === 409) return show('This was changed on another device.', button('Use that one', '', async () => { keep.drop(cur.doc.id); await open(cur.doc.id); }), button('Keep mine', 'main', mine));
	show(`${e.message} ${safe}`, button('Try again', '', again));
	if (e.code === 'offline') retry = setTimeout(again, 10000);
}

async function mine() {
	const me = cur;
	try {
		me.doc.version = (await api('/docs/' + me.doc.id)).version;
	} catch (e) {
		if (e.code !== 404) return trouble(e, mine);
		// It was deleted on the other device, so this copy becomes a new post.
		keep.drop(me.doc.id);
		Object.assign(me.doc, { id: crypto.randomUUID(), version: 0, live: null, slug: null });
	}
	me.dirty = true;
	save();
}

function change() {
	const me = cur;
	if (!me?.editor) return;
	me.dirty = true;
	me.just = false;
	me.editor.calm?.();
	me.doc.draft = { ...me.doc.draft, ...me.editor.read() };
	me.kept = keep.set(me.doc.id, { version: me.doc.version, draft: me.doc.draft });
	status.textContent = me.kept ? 'Saving' : 'Saving. This device is full, so keep this page open.';
	sidebar();
	clearTimeout(me.timer);
	me.timer = setTimeout(save, 700);
}

// Saves run one after another. Resolves to true once the server has everything.
function save() {
	const me = cur;
	clearTimeout(me.timer);
	return me.saving ??= (async () => {
		try {
			while (me.dirty) {
				me.dirty = false;
				const r = await send('PUT', '/docs/' + me.doc.id, { version: me.doc.version, draft: me.doc.draft });
				const first = !me.doc.version;
				me.doc.version = r.version;
				if (me.dirty) keep.set(me.doc.id, { version: r.version, draft: me.doc.draft });
				else keep.drop(me.doc.id);
				if (first && me.doc.kind === 'post') {
					list.unshift({ id: me.doc.id, title: me.doc.draft.title, live: 0 });
					if (me === cur) remember(me.doc.id);
				}
			}
			me.savedAt = Date.now();
			if (me === cur && !float.querySelector('.form')) bar();
			setTimeout(() => { if (me === cur && !me.dirty && !me.saving && status.textContent === 'Saved just now') status.textContent = 'Saved'; }, 60000);
			return true;
		} catch (e) {
			me.dirty = true;
			if (me === cur) trouble(e, save);
			return false;
		} finally {
			me.saving = null;
			sidebar();
		}
	})();
}

async function act(action, data = {}) {
	const me = cur;
	if (!await save()) return null;
	try {
		const doc = await send('POST', `/docs/${me.doc.id}/${action}`, { version: me.doc.version, ...data });
		if (action === 'delete') return doc;
		me.doc = doc;
		me.just = action === 'publish';
		const row = list.find(d => d.id === doc.id);
		if (row) Object.assign(row, { slug: doc.slug, title: doc.draft.title, live: doc.live ? 1 : 0 });
		if (doc.kind === 'home') projects = doc.draft.projects;
		sidebar();
		bar();
		return doc;
	} catch (e) {
		if (e.code === 422) throw e;
		trouble(e, () => act(action, data));
		return null;
	}
}

async function publish() {
	const { doc, editor } = cur;
	if (doc.kind === 'home' || doc.live) {
		try { await act('publish'); } catch (e) {
			if (editor.wrong) editor.wrong(e.field, e.error || e.message);
			else show(e.message, button('Publish', 'main', publish));
		}
		return;
	}
	float.replaceChildren();
	const slug = h('input', { value: doc.slug || slugify(doc.draft.title), 'aria-label': 'Address', autocomplete: 'off', spellcheck: false });
	const first = doc.draft.blocks.find(b => b.type === 'p')?.text.replace(/\\(.)|\*+|`/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') || '';
	const summary = h('textarea', { rows: 3, maxLength: 300 }, doc.draft.summary || first.slice(0, 160));
	const go = h('button', { className: 'pill main' }, 'Publish now');
	const address = h('div', { className: 'field' }, h('span', {}, '/writing/'), slug);
	const close = () => { box.remove(); bar(); actions.querySelector('.main')?.focus(); };
	const box = h('form', { className: 'panel form', role: 'dialog', 'aria-label': 'Publish', onkeydown: e => { if (e.key === 'Escape') close(); }, onsubmit: async e => {
		e.preventDefault();
		box.querySelectorAll('.wrong').forEach(n => n.remove());
		go.disabled = true;
		if (summary.value !== doc.draft.summary) { doc.draft.summary = summary.value; cur.dirty = true; }
		try {
			if (await act('publish', { slug: slug.value })) box.remove();
		} catch (err) {
			wrong(err.field === 'slug' ? address : summary.parentElement, err.message);
		}
		go.disabled = false;
	} }, h('h2', {}, 'Ready to go?'), h('label', {}, 'Address', address), h('label', {}, 'Preview text', summary), go);
	float.append(box);
	actions.replaceChildren(button('Keep writing', '', close));
	slug.focus();
}

async function look() {
	// The tab has to open during the click, or the browser blocks it.
	const tab = window.open('', '_blank'), id = cur.doc.id;
	if (await save()) tab.location = '/admin/preview/' + id;
	else tab.close();
}

async function discard() {
	const before = cur.doc.draft, id = cur.doc.id;
	if (!await act('discard')) return;
	load(cur.doc);
	show('Changes discarded', button('Undo', '', () => {
		if (cur.doc.id !== id) return;
		load({ ...cur.doc, draft: before });
		cur.dirty = true;
		save();
	}));
}

async function remove() {
	const { id } = cur.doc, title = cur.doc.draft.title || 'Untitled';
	if (!await act('delete')) return;
	list = list.filter(d => d.id !== id);
	await open('home');
	show(`${title} deleted`, button('Undo', '', async () => {
		try {
			const d = await send('POST', `/docs/${id}/restore`, {});
			list.unshift({ id, slug: d.slug, title: d.draft.title, live: d.live ? 1 : 0 });
			open(id);
		} catch (e) { trouble(e, () => open('home')); }
	}));
}

function sidebar() {
	const now = cur?.doc;
	const saved = list.map(d => d.id === now?.id ? { ...d, title: now.draft.title } : d);
	const local = keep.all().filter(id => id !== 'home' && !list.some(d => d.id === id)).map(id => ({ id, title: keep.get(id)?.draft.title, live: 0 }));
	const item = d => h('button', { type: 'button', className: 'item', 'aria-current': d.id === now?.id ? 'page' : undefined, onclick: () => open(d.id) }, d.title || 'Untitled');
	const group = (name, items) => items.length ? [h('h2', {}, name), ...items.map(item)] : [];
	const all = [...local, ...saved], y = side.scrollTop;
	side.replaceChildren(
		h('div', { className: 'head' }, h('a', { href: '/' }, 'nammahari'), button('New post', 'paper', () => open('new'))),
		...group('Pages', [{ id: 'home', title: 'Home' }]), ...group('Drafts', all.filter(d => !d.live)), ...group('Published', all.filter(d => d.live)),
	);
	side.scrollTop = y;
}

function load(doc) {
	cur?.editor.close();
	float.replaceChildren();
	document.body.classList.toggle('writing', doc.kind === 'post');
	cur = { doc, dirty: false, savedAt: 0, just: false };
	const make = doc.kind === 'home' ? homeEditor : postEditor;
	cur.editor = make({ root, float, tools: $('tools'), draft: doc.draft, change, api, projects: () => projects });
	sidebar();
	bar();
}

async function open(id) {
	drawer(false);
	if (cur?.dirty && !await save()) return;
	const fresh = { id, kind: 'post', version: 0, draft: { title: '', summary: '', blocks: [] }, live: null };
	const mineToo = keep.get(id);
	let doc;
	try {
		doc = id === 'new' ? { ...fresh, id: crypto.randomUUID() } : await api('/docs/' + id);
	} catch (e) {
		if (!mineToo && e.code === 404) return open('home');
		if (e.code !== 404) {
			if (mineToo && !cur) load({ ...fresh, kind: id === 'home' ? 'home' : 'post', ...mineToo, id });
			return trouble(e, () => open(id));
		}
		doc = { ...fresh };
	}
	if (id === 'home') projects = doc.draft.projects;
	const server = doc.version;
	load(mineToo ? { ...doc, ...mineToo } : doc);
	scrollTo(0, 0);
	if (id !== 'new') remember(id);
	if (mineToo) {
		cur.dirty = true;
		if (server === mineToo.version) save();
		else trouble({ code: 409 });
	}
	if (id === 'new') cur.editor.focus();
}

function remember(id) {
	history.replaceState(null, '', '#' + id);
	localStorage.setItem('last', id);
}

function drawer(on) {
	document.body.classList.toggle('side-open', on);
	$('open').setAttribute('aria-expanded', on);
}

$('open').addEventListener('click', () => drawer(!document.body.classList.contains('side-open')));
addEventListener('online', () => { if (cur?.dirty) save(); });
addEventListener('keydown', e => {
	if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (cur) save(); }
});
// Keeps the phone toolbar just above the keyboard.
visualViewport?.addEventListener('resize', () => $('tools').style.setProperty('--keys', Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px'));

async function begin() {
	try {
		[list, { draft: { projects } }] = await Promise.all([api('/docs'), api('/docs/home')]);
	} catch (e) { return trouble(e, begin); }
	open(location.hash.slice(1) || localStorage.getItem('last') || 'home');
}
begin();
