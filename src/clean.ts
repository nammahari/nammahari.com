import { safeLink } from '../shared/text.ts';
import type { Block, Home, HomeDoc, Post, PostDoc, Project } from '../shared/types.ts';

// Everything the editor sends is cut down to these known shapes before it is stored.

type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields => typeof v === 'object' && v !== null ? v as Fields : {};
const items = (v: unknown, max: number): unknown[] => Array.isArray(v) ? v.slice(0, max) : [];

const str = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : '';
const line = (v: unknown, max = 300) => str(v, max).replace(/\s+/g, ' ').trim();
const image = (v: unknown) => typeof v === 'string' && /^\/(img|photos)\/[\w-]+\.\w+$/.test(v) ? v : '';
const size = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v > 0 && v < 20000 ? v : 1;

function project(v: unknown): Project {
	const p = fields(v), url = str(p.url, 2000);
	return { name: line(p.name, 80), text: line(p.text, 200), url: safeLink(url) ? line(url, 500) : '', image: image(p.image) };
}

function block(v: unknown): Block | null {
	const b = fields(v);
	switch (b.type) {
		case 'p': case 'h': case 'li': case 'code':
			return { type: b.type, text: str(b.text, 20000) };
		case 'photo':
			return image(b.src) ? { type: 'photo', src: image(b.src), alt: line(b.alt), w: size(b.w), h: size(b.h) } : null;
		case 'project':
			return { type: 'project', ...project(b) };
		default:
			return null;
	}
}

export function cleanPost(v: unknown): Post {
	const d = fields(v);
	return {
		title: line(d.title, 200),
		summary: line(d.summary, 300),
		blocks: items(d.blocks, 2000).map(block).filter(b => b !== null),
	};
}

export function cleanHome(v: unknown): Home {
	const d = fields(v);
	const part = (p: unknown) => ({ title: line(fields(p).title, 120), text: line(fields(p).text) });
	return {
		hello: { ...part(d.hello), you: line(fields(d.hello).you, 120) },
		people: part(d.people),
		idea: part(d.idea),
		built: line(d.built, 120),
		projects: items(d.projects, 24).map(project),
		good: part(d.good),
		turn: line(d.turn, 120),
		email: line(d.email, 200),
	};
}

const filled = (b: Block) => b.type === 'photo' || (b.type === 'project' ? b.name || b.text.trim() : b.text.trim());

// The first thing stopping a doc from going live, or null.
export function problem(doc: Pick<PostDoc, 'kind' | 'draft'> | Pick<HomeDoc, 'kind' | 'draft'>) {
	const no = (field: string, error: string) => ({ field, error });
	if (doc.kind === 'post') {
		if (!doc.draft.title) return no('title', 'Give it a title first.');
		if (!doc.draft.blocks.some(filled)) return no('body', 'There’s nothing written yet.');
		return null;
	}
	const d = doc.draft;
	for (const k of ['hello', 'people', 'idea', 'good'] as const) if (!d[k].title) return no(k + '.title', 'This heading is empty.');
	if (!d.turn) return no('turn', 'This heading is empty.');
	if (!d.projects.length) return no('projects', 'Add at least one project.');
	for (const [i, p] of d.projects.entries()) {
		if (!p.name) return no(`projects.${i}.name`, 'This project needs a name.');
		if (!p.url) return no(`projects.${i}.url`, 'Add a link that starts with https://');
		if (!p.image) return no(`projects.${i}.image`, 'Add a picture for this project.');
	}
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return no('email', 'That email address doesn’t look right.');
	return null;
}
