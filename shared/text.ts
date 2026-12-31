// Post text, shared by the site and the editor.
// Inline marks are stored as **bold**, *italic*, `code` and [words](link). A backslash keeps the next character plain.

import type { Block } from './types.ts';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string | number) => String(s).replace(/[&<>"']/g, c => ENTITIES[c]);
export const plain = (s: string) => s.replace(/([\\*`[\]])/g, '\\$1');
export const safeLink = (u: string) => /^(https?:\/\/|mailto:|\/(?!\/))/i.test(u);
export const lang = (s: string) => /[\u0B80-\u0BFF]/.test(s) ? ' lang="ta"' : '';

const MARK = /\\([\\*`[\]])|`((?:\\.|[^`\\])+)`|\*\*((?:\\.|[^\\])+?)\*\*(?!\*)|\*((?:\\.|\*\*(?:\\.|[^*\\])+\*\*|[^*\\])+)\*|\[((?:\\.|[^\]\\])+)\]\(([^)\s]+)\)|\n/g;

export function inline(s: string): string {
	let out = '', at = 0;
	for (const m of s.matchAll(MARK)) {
		out += esc(s.slice(at, m.index));
		at = m.index + m[0].length;
		if (m[1]) out += esc(m[1]);
		else if (m[2]) out += `<code>${inline(m[2])}</code>`;
		else if (m[3]) out += `<strong>${inline(m[3])}</strong>`;
		else if (m[4]) out += `<em>${inline(m[4])}</em>`;
		else if (m[5]) out += safeLink(m[6]) ? `<a href="${esc(m[6])}">${inline(m[5])}</a>` : inline(m[5]);
		else out += '<br>';
	}
	return out + esc(s.slice(at));
}

export function blocks(list: Block[]) {
	let out = '', open = false;
	for (const b of list) {
		if (open && b.type !== 'li') [out, open] = [out + '</ul>', false];
		if (b.type === 'li') {
			if (!open) [out, open] = [out + '<ul>', true];
			out += `<li>${inline(b.text)}</li>`;
		} else if (b.type === 'h') out += `<h2>${inline(b.text)}</h2>`;
		else if (b.type === 'code') out += `<pre><code>${esc(b.text)}</code></pre>`;
		else if (b.type === 'photo') out += `<figure><img src="${esc(b.src)}" alt="${esc(b.alt)}" width="${b.w}" height="${b.h}" loading="lazy"></figure>`;
		else if (b.type === 'project') out += `<a class="card" href="${esc(b.url)}"><img src="${esc(b.image)}" alt=""><span><strong>${esc(b.name)}</strong><small>${esc(b.text)}</small></span></a>`;
		else out += `<p${lang(b.text)}>${inline(b.text)}</p>`;
	}
	return out + (open ? '</ul>' : '');
}

export const slugify = (s: string) => s.toLowerCase().normalize('NFC').replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80);
