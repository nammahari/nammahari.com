import { safeLink } from '../public/text.js';

// Everything the editor sends is cut down to these known shapes before it is stored.

const str = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
const line = (v, max = 300) => str(v, max).replace(/\s+/g, ' ').trim();
const image = v => typeof v === 'string' && /^\/(img|photos)\/[\w-]+\.\w+$/.test(v) ? v : '';
const size = v => Number.isInteger(v) && v > 0 && v < 20000 ? v : 1;
const project = p => ({ name: line(p?.name, 80), text: line(p?.text, 200), url: safeLink(p?.url ?? '') ? line(p.url, 500) : '', image: image(p?.image) });

function block(b) {
	if (['p', 'h', 'li', 'code'].includes(b?.type)) return { type: b.type, text: str(b.text, 20000) };
	if (b?.type === 'photo' && image(b.src)) return { type: 'photo', src: b.src, alt: line(b.alt), w: size(b.w), h: size(b.h) };
	if (b?.type === 'project') return { type: 'project', ...project(b) };
	return null;
}

export const cleanPost = d => ({
	title: line(d?.title, 200),
	summary: line(d?.summary, 300),
	blocks: (Array.isArray(d?.blocks) ? d.blocks : []).slice(0, 2000).map(block).filter(Boolean),
});

export function cleanHome(d) {
	const part = p => ({ title: line(p?.title, 120), text: line(p?.text) });
	return {
		hello: { ...part(d?.hello), you: line(d?.hello?.you, 120) },
		people: part(d?.people),
		idea: part(d?.idea),
		built: line(d?.built, 120),
		projects: (Array.isArray(d?.projects) ? d.projects : []).slice(0, 24).map(project),
		good: part(d?.good),
		turn: line(d?.turn, 120),
		email: line(d?.email, 200),
	};
}

// The first thing stopping a doc from going live, or null.
export function problem(kind, d) {
	const no = (field, error) => ({ field, error });
	if (kind === 'post') {
		if (!d.title) return no('title', 'Give it a title first.');
		if (!d.blocks.some(b => b.text?.trim() || b.src || b.name)) return no('body', 'There’s nothing written yet.');
		return null;
	}
	for (const k of ['hello', 'people', 'idea', 'good']) if (!d[k].title) return no(k + '.title', 'This heading is empty.');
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
