import type { Project } from '../../shared/types.ts';

type Kid = Node | string | null | undefined | false;
type Attrs = { style?: string; [name: `aria-${string}` | `data-${string}`]: string | boolean | undefined };
type Props<T extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[T], 'style'>> & Attrs;

export type Api = <T>(path: string, opts?: RequestInit) => Promise<T>;
// What an editor gets from the page around it, and what the page can ask of an editor.
export type Setup<Content> = { root: HTMLElement; float: HTMLElement; tools: HTMLElement; draft: Content; change: () => void; api: Api; projects: () => Project[] };
export type Editor<Content> = { read: () => Partial<Content>; focus: () => void; close: () => void; wrong?: (path: string, message: string) => void; calm?: () => void };

export function h<T extends keyof HTMLElementTagNameMap>(tag: T, props: Props<T> = {}, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[T] {
	const el = document.createElement(tag);
	for (const [k, v] of Object.entries(props)) {
		if (v === undefined || v === false) continue;
		if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
		else if (k in el) Reflect.set(el, k, v);
		else el.setAttribute(k, v === true ? '' : String(v));
	}
	el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
	return el;
}

// Feather icons, https://feathericons.com
const PATHS = {
	photo: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
	heading: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
	list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
	code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
	project: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
	grip: '<path d="M4 9h16M4 15h16"/>',
	x: '<path d="M18 6 6 18M6 6l12 12"/>',
};
export type Icon = keyof typeof PATHS;

export function icon(name: Icon) {
	const t = document.createElement('template');
	t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;
	return t.content.firstChild;
}

// A single line of text edited in place.
export function field(tag: 'h1' | 'h2' | 'p' | 'span', cls: string, value: string, label: string, change: () => void, ph = ''): HTMLElement {
	const el: HTMLElement = h(tag, { className: cls, contentEditable: 'plaintext-only', role: 'textbox', 'aria-label': label, 'data-ph': ph, spellcheck: true }, value);
	const mark = () => el.classList.toggle('empty', !el.textContent.trim());
	el.addEventListener('input', () => { mark(); change(); });
	el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) e.preventDefault(); });
	mark();
	return el;
}

export const words = (el: Element) => el.textContent.replace(/\s+/g, ' ').trim();

export function wrong(after: Element, message: string) {
	const p = h('p', { className: 'wrong', role: 'alert' }, message);
	after.after(p);
	return p;
}

// Photos are made smaller here, which also strips the location phones write into them.
export async function sendPhoto(file: File, api: Api) {
	const bmp = await createImageBitmap(file).catch(() => { throw new Error('This picture can’t be opened. Try a JPG or PNG.'); });
	let blob: Blob = file, { width: w, height: hh } = bmp;
	if (file.type !== 'image/gif') {
		const s = Math.min(1, 2000 / Math.max(w, hh));
		w = Math.round(w * s);
		hh = Math.round(hh * s);
		const c = h('canvas', { width: w, height: hh });
		c.getContext('2d')?.drawImage(bmp, 0, 0, w, hh);
		const to = (type: string) => new Promise<Blob>((done, fail) => c.toBlob(b => b ? done(b) : fail(new Error('This picture is too big for this device.')), type, .85));
		blob = await to('image/webp');
		// Safari cannot write WebP and hands back a large PNG instead.
		if (blob.type !== 'image/webp' && file.type === 'image/jpeg') blob = await to('image/jpeg');
	}
	bmp.close();
	const { src } = await api<{ src: string }>('/photos', { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
	return { src, w, h: hh };
}

export function pickPhoto(done: (file: File) => void) {
	const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', onchange: () => { const file = input.files?.[0]; if (file) done(file); } });
	input.click();
}

export const reason = (e: unknown) => e instanceof Error ? e.message : String(e);
