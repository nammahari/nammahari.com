import { slugify } from '../../shared/text.ts';
import type { Action, Doc, Home, HomeDoc, ListItem, Post, PostDoc, Project, TextBlock } from '../../shared/types.ts';
import { find } from '../find.ts';
import { h, reason, wrong, type Editor } from './dom.ts';
import { homeEditor } from './home.ts';
import { postEditor } from './post.ts';

// The doc on screen, together with the editor that fits its kind.
type Open = ({ doc: PostDoc; editor: Editor<Post> } | { doc: HomeDoc; editor: Editor<Home> }) & {
	dirty: boolean;
	just: boolean;
	savedAt: number;
	kept?: boolean;
	timer?: ReturnType<typeof setTimeout>;
	saving?: Promise<boolean> | null;
};
type Kept = { version: number; draft: Post | Home };

class Failure extends Error {
	code: number | 'offline' | 'out';
	field?: string;
	constructor(code: Failure['code'], message: string, field?: string) {
		super(message);
		this.code = code;
		this.field = field;
	}
}
const failure = (e: unknown) => e instanceof Failure ? e : new Failure(500, reason(e));

const $ = (id: string) => find('#' + id, HTMLElement);
const side = $('side'), status = $('status'), actions = $('actions'), root = $('editor'), float = $('float');
let list: ListItem[] = [], projects: Project[] = [], cur: Open | null = null, retry: ReturnType<typeof setTimeout>;

// Every change is kept on this device until the server has it.
const keep = {
	key: (id: string) => 'draft:' + id,
	get(id: string): Kept | null { try { return JSON.parse(localStorage.getItem(this.key(id)) ?? 'null'); } catch { return null; } },
	set(id: string, v: Kept) { try { localStorage.setItem(this.key(id), JSON.stringify(v)); return true; } catch { return false; } },
	drop(id: string) { localStorage.removeItem(this.key(id)); },
	all: () => Object.keys(localStorage).filter(k => k.startsWith('draft:')).map(k => k.slice(6)),
};

async function api<T>(path: string, opts: RequestInit = {}): Promise<T> {
	const res = await fetch('/admin/api' + path, { redirect: 'manual', ...opts }).catch(() => { throw new Failure('offline', 'No connection.'); });
	// When the session ends, Cloudflare answers with a redirect to its sign-in page.
	if (res.type === 'opaqueredirect' || res.status === 401) throw new Failure('out', 'Cloudflare signed you out.');
	const data = await res.json().catch(() => null);
	if (!res.ok || !data) throw new Failure(res.status, data?.error || 'The server had a problem.', data?.field);
	return data;
}
const send = <T>(method: string, path: string, data: unknown) => api<T>(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

const button = (label: string, cls: string, go: () => void) => h('button', { type: 'button', className: 'pill ' + cls, onclick: go }, label);
const show = (text: string | (string | Node)[], ...buttons: (string | Node)[]) => {
	status.replaceChildren(...[text].flat());
	actions.replaceChildren(...buttons);
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const parts = (d: Home): Record<string, string> => ({ ...Object.fromEntries((['hello', 'people', 'idea', 'good'] as const).flatMap(k => Object.entries(d[k]).map(([n, v]) => [k + n, v]))), built: d.built, turn: d.turn, email: d.email });
function changes(draft: Home, live: Home) {
	const a = parts(draft), b = parts(live);
	return Object.keys(a).filter(k => a[k] !== b[k]).length + (same(draft.projects, live.projects) ? 0 : 1);
}

function bar() {
	if (!cur) return;
	const { doc, just } = cur, home = doc.kind === 'home', dirty = doc.live && !same(doc.draft, doc.live);
	document.title = doc.kind === 'home' ? 'Home, admin' : `${titleOf(doc.draft) || 'New post'}, admin`;
	const preview = button('Preview', '', look), main = button('Publish', 'main', publish);
	if (!doc.live) return show(!doc.version ? 'New post' : cur.savedAt > Date.now() - 60000 ? 'Saved just now' : 'Saved', doc.version ? button('Delete', 'quiet', remove) : '', preview, main);
	if (dirty) {
		const n = doc.kind === 'home' && doc.live ? changes(doc.draft, doc.live) : 0;
		return show(home ? `${n} ${n === 1 ? 'change' : 'changes'}, not live yet` : 'Saved, not live yet', button('Discard', 'quiet', discard), preview, main);
	}
	const path = home ? '/' : '/writing/' + encodeURIComponent(doc.slug ?? '');
	const view = h('a', { className: 'pill', href: path, target: '_blank' }, home ? 'View page' : 'View post');
	const undo = just && (doc.previous || !home) ? button('Undo', '', () => act('undo')) : home ? '' : button('Unpublish', 'quiet', () => act('unpublish'));
	show(home ? 'Everything here is live' : ['Live at ', h('a', { href: path, target: '_blank' }, '/writing/' + doc.slug)], undo, view);
}

function trouble(error: unknown, again: () => void) {
	const e = failure(error);
	clearTimeout(retry);
	const safe = cur?.kept === false ? 'Copy your words before you close this page.' : 'Your words are safe on this device.';
	if (e.code === 'out') return show(`Cloudflare signed you out. ${safe}`, button('Sign in again', 'main', () => location.reload()));
	if (e.code === 409) return show('This was changed on another device.', button('Use that one', '', async () => { if (cur) { keep.drop(cur.doc.id); await open(cur.doc.id); } }), button('Keep mine', 'main', mine));
	show(`${e.message} ${safe}`, button('Try again', '', again));
	if (e.code === 'offline') retry = setTimeout(again, 10000);
}

async function mine() {
	const me = cur;
	if (!me) return;
	try {
		me.doc.version = (await api<Doc>('/docs/' + me.doc.id)).version;
	} catch (e) {
		if (failure(e).code !== 404) return trouble(e, mine);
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
	Object.assign(me.doc, { draft: { ...me.doc.draft, ...me.editor.read() } });
	me.kept = keep.set(me.doc.id, { version: me.doc.version, draft: me.doc.draft });
	status.textContent = me.kept ? 'Saving' : 'Saving. This device is full, so keep this page open.';
	sidebar();
	clearTimeout(me.timer);
	me.timer = setTimeout(save, 700);
}

// Saves run one after another. Resolves to true once the server has everything.
function save(): Promise<boolean> {
	const me = cur;
	if (!me) return Promise.resolve(true);
	clearTimeout(me.timer);
	return me.saving ??= (async () => {
		try {
			while (me.dirty) {
				me.dirty = false;
				const r = await send<{ version: number }>('PUT', '/docs/' + me.doc.id, { version: me.doc.version, draft: me.doc.draft });
				const first = !me.doc.version;
				me.doc.version = r.version;
				if (me.dirty) keep.set(me.doc.id, { version: r.version, draft: me.doc.draft });
				else keep.drop(me.doc.id);
				if (first && me.doc.kind === 'post') {
					list.unshift({ id: me.doc.id, slug: null, title: me.doc.draft.title, live: 0 });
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

// Resolves to null when it did not work out and the bar already says so.
async function act(action: Action, data = {}): Promise<Doc | null> {
	const me = cur;
	if (!me || !await save()) return null;
	try {
		const doc = await send<Doc>('POST', `/docs/${me.doc.id}/${action}`, { version: me.doc.version, ...data });
		if (action === 'delete') return doc;
		Object.assign(me, { doc });
		me.just = action === 'publish';
		const row = list.find(d => d.id === doc.id);
		if (row) Object.assign(row, { slug: doc.slug, title: titleOf(doc.draft), live: doc.live ? 1 : 0 });
		if (doc.kind === 'home') projects = doc.draft.projects;
		sidebar();
		bar();
		return doc;
	} catch (e) {
		if (failure(e).code === 422) throw e;
		trouble(e, () => act(action, data));
		return null;
	}
}

async function publish() {
	if (!cur) return;
	const me = cur, { doc, editor } = me;
	if (doc.kind === 'home' || doc.live) {
		try { await act('publish'); } catch (e) {
			const { field, message } = failure(e);
			if (editor.wrong && field) editor.wrong(field, message);
			else show(message, button('Publish', 'main', publish));
		}
		return;
	}
	float.replaceChildren();
	const slug = h('input', { value: doc.slug || slugify(doc.draft.title), 'aria-label': 'Address', autocomplete: 'off', spellcheck: false });
	const first = doc.draft.blocks.find((b): b is TextBlock => b.type === 'p')?.text.replace(/\\(.)|\*+|`/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') || '';
	const summary = h('textarea', { rows: 3, maxLength: 300 }, doc.draft.summary || first.slice(0, 160));
	const about = h('label', {}, 'Preview text', summary), go = h('button', { className: 'pill main' }, 'Publish now');
	const address = h('div', { className: 'field' }, h('span', {}, '/writing/'), slug);
	const close = () => { box.remove(); bar(); actions.querySelector<HTMLElement>('.main')?.focus(); };
	const box = h('form', { className: 'panel form', role: 'dialog', 'aria-label': 'Publish', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }, onsubmit: async (e: SubmitEvent) => {
		e.preventDefault();
		box.querySelectorAll('.wrong').forEach(n => n.remove());
		go.disabled = true;
		if (summary.value !== doc.draft.summary) { doc.draft.summary = summary.value; me.dirty = true; }
		try {
			if (await act('publish', { slug: slug.value })) box.remove();
		} catch (err) {
			const { field, message } = failure(err);
			wrong(field === 'slug' ? address : about, message);
		}
		go.disabled = false;
	} }, h('h2', {}, 'Ready to go?'), h('label', {}, 'Address', address), about, go);
	float.append(box);
	actions.replaceChildren(button('Keep writing', '', close));
	slug.focus();
}

async function look() {
	if (!cur) return;
	// The tab has to open during the click, or the browser blocks it.
	const tab = window.open('', '_blank'), id = cur.doc.id;
	if (!tab) return;
	if (await save()) tab.location.href = '/admin/preview/' + id;
	else tab.close();
}

async function discard() {
	if (!cur) return;
	const before = cur.doc.draft, doc = await act('discard');
	if (!doc) return;
	load(doc);
	show('Changes discarded', button('Undo', '', () => {
		if (cur?.doc.id !== doc.id) return;
		load({ ...cur.doc, draft: before } as Doc);
		cur.dirty = true;
		save();
	}));
}

async function remove() {
	if (cur?.doc.kind !== 'post') return;
	const { id } = cur.doc, title = cur.doc.draft.title || 'Untitled';
	if (!await act('delete')) return;
	list = list.filter(d => d.id !== id);
	await open('home');
	show(`${title} deleted`, button('Undo', '', async () => {
		try {
			const d = await send<PostDoc>('POST', `/docs/${id}/restore`, {});
			list.unshift({ id, slug: d.slug, title: d.draft.title, live: d.live ? 1 : 0 });
			open(id);
		} catch (e) { trouble(e, () => open('home')); }
	}));
}

const titleOf = (d?: Post | Home) => d && 'title' in d ? d.title : '';

function sidebar() {
	const now = cur?.doc;
	const saved = list.map(d => now?.kind === 'post' && d.id === now.id ? { ...d, title: now.draft.title } : d);
	const local = keep.all().filter(id => id !== 'home' && !list.some(d => d.id === id)).map(id => ({ id, title: titleOf(keep.get(id)?.draft), live: 0 }));
	const item = (d: Pick<ListItem, 'id' | 'title'>) => h('button', { type: 'button', className: 'item', 'aria-current': d.id === now?.id ? 'page' : undefined, onclick: () => open(d.id) }, d.title || 'Untitled');
	const group = (name: string, items: Pick<ListItem, 'id' | 'title'>[]) => items.length ? [h('h2', {}, name), ...items.map(item)] : [];
	const all = [...local, ...saved], y = side.scrollTop;
	side.replaceChildren(
		h('div', { className: 'head' }, h('a', { href: '/' }, 'nammahari'), button('New post', 'paper', () => open('new'))),
		...group('Pages', [{ id: 'home', title: 'Home' }]), ...group('Drafts', all.filter(d => !d.live)), ...group('Published', all.filter(d => d.live)),
	);
	side.scrollTop = y;
}

function load(doc: Doc) {
	cur?.editor.close();
	float.replaceChildren();
	document.body.classList.toggle('writing', doc.kind === 'post');
	const around = { root, float, tools: $('tools'), change, api, projects: () => projects }, state = { dirty: false, savedAt: 0, just: false };
	cur = doc.kind === 'home'
		? { ...state, doc, editor: homeEditor({ ...around, draft: doc.draft }) }
		: { ...state, doc, editor: postEditor({ ...around, draft: doc.draft }) };
	sidebar();
	bar();
}

async function open(id: string): Promise<void> {
	drawer(false);
	if (cur?.dirty && !await save()) return;
	const fresh: PostDoc = { id, kind: 'post', slug: null, version: 0, published_at: null, draft: { title: '', summary: '', blocks: [] }, live: null, previous: null };
	const mineToo = keep.get(id);
	let doc: Doc;
	try {
		doc = id === 'new' ? { ...fresh, id: crypto.randomUUID() } : await api<Doc>('/docs/' + id);
	} catch (e) {
		const { code } = failure(e);
		if (!mineToo && code === 404) return open('home');
		if (code !== 404) {
			if (mineToo && !cur) load({ ...fresh, kind: id === 'home' ? 'home' : 'post', ...mineToo, id } as Doc);
			return trouble(e, () => open(id));
		}
		doc = { ...fresh };
	}
	if (doc.kind === 'home') projects = doc.draft.projects;
	const server = doc.version;
	load(mineToo ? { ...doc, ...mineToo } as Doc : doc);
	scrollTo(0, 0);
	if (id !== 'new') remember(id);
	if (mineToo && cur) {
		cur.dirty = true;
		if (server === mineToo.version) save();
		else trouble(new Failure(409, 'This changed somewhere else.'), mine);
	}
	if (id === 'new') cur?.editor.focus();
}

function remember(id: string) {
	history.replaceState(null, '', '#' + id);
	localStorage.setItem('last', id);
}

function drawer(on: boolean) {
	document.body.classList.toggle('side-open', on);
	$('open').setAttribute('aria-expanded', String(on));
}

$('open').addEventListener('click', () => drawer(!document.body.classList.contains('side-open')));
addEventListener('online', () => { if (cur?.dirty) save(); });
addEventListener('keydown', e => {
	if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (cur) save(); }
});
// Keeps the phone toolbar just above the keyboard.
const view = visualViewport;
view?.addEventListener('resize', () => $('tools').style.setProperty('--keys', Math.max(0, innerHeight - view.height - view.offsetTop) + 'px'));

async function begin() {
	try {
		[list, { draft: { projects } }] = await Promise.all([api<ListItem[]>('/docs'), api<HomeDoc>('/docs/home')]);
	} catch (e) { return trouble(e, begin); }
	open(location.hash.slice(1) || localStorage.getItem('last') || 'home');
}
begin();
