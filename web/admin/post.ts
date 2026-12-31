import { blocks, esc, plain, safeLink } from '../../shared/text.ts';
import type { Block, PhotoBlock, Post, ProjectBlock, TextBlock } from '../../shared/types.ts';
import { find } from '../find.ts';
import { field, h, icon, pickPhoto, reason, sendPhoto, words, type Editor, type Icon, type Setup } from './dom.ts';

type Kind = 'photo' | 'heading' | 'list' | 'code' | 'project';
type Figure = PhotoBlock | ProjectBlock;
type Choice = { label: string; go: () => void; icon?: Icon };
type Menu = { box: HTMLElement; at: number; items: Choice[]; typed: boolean };

const KINDS: Record<Kind, string> = { photo: 'Photo', heading: 'Heading', list: 'List', code: 'Code', project: 'Project card' };
const TOOLS: Kind[] = ['heading', 'photo', 'list', 'code', 'project'];
const run = (cmd: string, value?: string) => document.execCommand(cmd, false, value);
const isElement = (n: Node): n is HTMLElement => n.nodeType === 1;
const isText = (n: Node): n is Text => n.nodeType === 3;
const inField = (e: Event): e is Event & { target: HTMLInputElement } => e.target instanceof HTMLInputElement;

export function postEditor({ root, float, tools, draft, change, api, projects }: Setup<Post>): Editor<Post> {
	const title = field('h1', 'title', draft.title, 'Title', change, 'Title');
	const body = h('div', { id: 'body', className: 'text', contentEditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Post', spellcheck: true });
	let menu: Menu | null = null;

	const held = (fig: HTMLElement): Figure | null => fig.dataset.block ? JSON.parse(fig.dataset.block) : null;

	// Figures (photos and project cards) sit in the text as one piece that can't be typed into.
	function figure(b: Figure, extra?: string) {
		const fig = h('figure', { contentEditable: 'false' });
		fig.dataset.block = JSON.stringify(b);
		const remove = h('button', { type: 'button', className: 'pill quiet', onclick: () => { fig.remove(); tidy(); change(); } }, 'Remove');
		if (b.type === 'project') {
			const t = document.createElement('template');
			t.innerHTML = blocks([b]).replace('<a ', '<div ').replace('</a>', '</div>');
			fig.append(t.content, h('div', { className: 'row' }, h('span', { style: 'flex:1' }), remove));
		} else {
			const alt = h('input', { value: b.alt || '', placeholder: 'Say what’s in the photo, for people who can’t see it', 'aria-label': 'What’s in the photo', oninput: () => { fig.dataset.block = JSON.stringify({ ...held(fig), alt: alt.value }); } });
			fig.append(h('img', { src: extra || b.src, alt: '' }), h('div', { className: 'row' }, alt, remove));
		}
		return fig;
	}

	function fill(list: Block[]) {
		body.replaceChildren();
		let text: TextBlock[] = [];
		const flush = () => { body.insertAdjacentHTML('beforeend', blocks(text)); text = []; };
		for (const b of list) {
			if (b.type !== 'photo' && b.type !== 'project') { text.push(b); continue; }
			flush();
			body.append(figure(b));
		}
		flush();
		tidy();
	}

	// There is always a line to type on, also after a photo at the end.
	function tidy() {
		if (!body.lastElementChild || body.lastElementChild.tagName === 'FIGURE') body.append(h('p', {}, h('br')));
		for (const ul of body.querySelectorAll('p > ul, p > ol')) ul.parentElement?.replaceWith(ul);
		body.classList.toggle('empty', body.children.length === 1 && body.firstElementChild?.tagName === 'P' && !body.textContent);
	}

	function read() {
		const out: Block[] = [];
		let loose = '';
		const mark = (s: string, m: string) => s.trim() ? m + s + m : s;
		const text = (nodes: Iterable<Node>): string => [...nodes].map(n => {
			if (isText(n)) return plain(n.data.replace(/\u00a0/g, ' ').replace(/\n/g, ' '));
			switch (n.nodeName) {
				case 'BR': return '\n';
				case 'B': case 'STRONG': return mark(text(n.childNodes), '**');
				case 'I': case 'EM': return mark(text(n.childNodes), '*');
				case 'CODE': return mark(text(n.childNodes), '`');
				case 'A': {
					const href = isElement(n) && n.getAttribute('href') || '', label = text(n.childNodes);
					return safeLink(href) ? `[${label}](${href.replace(/[\s()]/g, encodeURIComponent)})` : label;
				}
				default: return text(n.childNodes);
			}
		}).join('').replaceAll('****', '');
		const add = (type: TextBlock['type'], s: string) => { if (s.trim()) out.push({ type, text: s.replace(/\n+$/, '') }); };
		const flush = () => { add('p', loose); loose = ''; };
		const walk = (node: Node) => {
			for (const n of node.childNodes) {
				if (isText(n)) { loose += plain(n.data); continue; }
				if (!isElement(n) || !/^(P|DIV|H[1-6]|PRE|UL|OL|LI|FIGURE|BLOCKQUOTE|SECTION|ARTICLE)$/.test(n.nodeName)) { loose += text([n]); continue; }
				flush();
				if (n.nodeName === 'FIGURE') { const b = held(n); if (b && !n.classList.contains('busy')) out.push(b); }
				else if (/^H/.test(n.nodeName)) add('h', text(n.childNodes));
				else if (n.nodeName === 'PRE') {
					const copy = n.cloneNode(true) as HTMLElement;
					copy.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
					add('code', copy.textContent ?? '');
				} else if (n.nodeName === 'LI' && !n.querySelector('ul, ol, p, div')) add('li', text(n.childNodes));
				else walk(n);
				flush();
			}
		};
		walk(body);
		flush();
		return { title: words(title), blocks: out };
	}

	function here(): HTMLElement | null {
		const s = getSelection();
		if (!s?.rangeCount || !body.contains(s.anchorNode)) return null;
		let n: Node | null = s.anchorNode;
		while (n && n !== body && n.parentNode !== body && n.nodeName !== 'LI') n = n.parentNode;
		return n && n !== body && isElement(n) ? n : null;
	}

	function caret(node: Node, end = false) {
		body.focus();
		const r = document.createRange();
		r.selectNodeContents(node);
		r.collapse(!end);
		const s = getSelection();
		s?.removeAllRanges();
		s?.addRange(r);
	}

	function clear(block: Element) {
		getSelection()?.selectAllChildren(block);
		run('delete');
	}

	function make(kind: Kind) {
		if (!here()) caret(body.lastElementChild ?? body, true);
		const block = here(), is = block?.closest('ul') ? 'list' : block?.nodeName === 'H2' ? 'heading' : block?.nodeName === 'PRE' ? 'code' : null;
		if (kind === 'heading') run('formatBlock', is === kind ? 'p' : 'h2');
		else if (kind === 'code') run('formatBlock', is === kind ? 'p' : 'pre');
		else if (kind === 'list') {
			run('insertUnorderedList');
			const li = here(), ul = li?.closest('ul');
			if (li && ul && ul.parentElement !== body) { ul.parentElement?.replaceWith(ul); caret(li, true); }
		} else if (kind === 'photo') return pickPhoto(file => photo(file, block));
		else if (kind === 'project') return choose(block, projects().map(p => ({ label: p.name, go: () => place(figure({ type: 'project', ...p }), block) })));
		tidy();
		change();
	}

	function place(fig: HTMLElement, block: HTMLElement | null) {
		const at = block?.isConnected ? block.closest('#body > *') : body.lastElementChild;
		if (at) at.after(fig);
		else body.append(fig);
		if (at && !at.textContent.trim() && at.tagName !== 'FIGURE') at.remove();
		if (!fig.nextElementSibling) fig.after(h('p', {}, h('br')));
		tidy();
		caret(fig.nextElementSibling ?? body);
		change();
	}

	async function photo(file: File, block: HTMLElement | null) {
		const local = URL.createObjectURL(file), fig = figure({ type: 'photo', src: '', alt: '', w: 1, h: 1 }, local);
		const note = h('span', { role: 'status' }, 'Adding the photo');
		fig.classList.add('busy');
		fig.append(note);
		place(fig, block);
		const send = async () => {
			note.replaceChildren('Adding the photo');
			try {
				const p = await sendPhoto(file, api);
				fig.dataset.block = JSON.stringify({ ...held(fig), ...p });
				fig.classList.remove('busy');
				note.remove();
				find('img', HTMLImageElement, fig).src = p.src;
				URL.revokeObjectURL(local);
				change();
			} catch (e) {
				note.replaceChildren(reason(e) + ' ', h('button', { type: 'button', className: 'pill', onclick: send }, 'Try again'));
			}
		};
		send();
	}

	function choose(block: HTMLElement | null, items: Choice[], typed = false) {
		shut();
		if (!items.length || !block) return;
		const box = h('div', { className: 'panel', role: 'listbox', 'aria-label': 'Add to post' });
		menu = { box, at: 0, items, typed };
		items.forEach(({ label, go, icon: name }, i) => box.append(h('button', {
			type: 'button', className: 'pick', role: 'option',
			onpointerdown: e => e.preventDefault(), onpointermove: () => point(i), onclick: () => { shut(); go(); },
		}, name && icon(name), label)));
		float.append(box);
		const r = block.getBoundingClientRect(), up = r.bottom + box.offsetHeight + 16 > innerHeight && r.top > box.offsetHeight;
		box.style.left = Math.min(r.left, innerWidth - box.offsetWidth - 16) + 'px';
		box.style.top = scrollY + (up ? r.top - box.offsetHeight - 8 : r.bottom + 8) + 'px';
		point(0);
	}

	function point(i: number) {
		if (!menu) return;
		const { box, items } = menu;
		menu.at = (i + items.length) % items.length;
		const { at } = menu;
		[...box.children].forEach((b, n) => b.setAttribute('aria-selected', String(n === at)));
		box.children[at].scrollIntoView({ block: 'nearest' });
	}

	function shut() {
		menu?.box.remove();
		menu = null;
	}

	function slash() {
		const block = here(), m = block?.textContent.match(/^\/(\p{L}*)$/u);
		if (!block || !m) { if (menu?.typed) shut(); return; }
		const kinds = (Object.keys(KINDS) as Kind[]).filter(k => KINDS[k].toLowerCase().startsWith(m[1].toLowerCase()));
		choose(block, kinds.map(kind => ({ label: KINDS[kind], go: () => { clear(block); make(kind); }, icon: kind })), true);
	}

	function shortcuts() {
		const block = here();
		if (block?.nodeName !== 'P') return;
		const typed: Record<string, Kind | undefined> = { '# ': 'heading', '- ': 'list', '* ': 'list', '```': 'code' };
		const kind = typed[block.textContent.replace(/\u00a0/g, ' ')];
		if (kind) { clear(block); make(kind); }
	}

	function link() {
		const s = getSelection();
		if (!s || s.isCollapsed || !body.contains(s.anchorNode)) return;
		const range = s.getRangeAt(0), r = range.getBoundingClientRect();
		const input = h('input', { type: 'text', inputMode: 'url', placeholder: 'https://', 'aria-label': 'Link' });
		const box = h('form', { className: 'panel', onsubmit: (e: SubmitEvent) => {
			e.preventDefault();
			const v = input.value.trim(), url = safeLink(v) ? v : v && 'https://' + v;
			box.remove();
			body.focus();
			s.removeAllRanges();
			s.addRange(range);
			run(url ? 'createLink' : 'unlink', url);
			change();
		}, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Escape') { box.remove(); body.focus(); } } }, h('div', { className: 'field', style: 'margin:0' }, input));
		box.style.left = Math.min(r.left, innerWidth - 316) + 'px';
		box.style.top = scrollY + r.bottom + 8 + 'px';
		float.append(box);
		input.focus();
		input.addEventListener('blur', () => setTimeout(() => box.remove(), 100));
	}

	body.addEventListener('keydown', e => {
		if (e.isComposing) return;
		if (inField(e)) {
			const next = e.target.closest('figure')?.nextElementSibling;
			if (e.key === 'Enter' && next) { e.preventDefault(); caret(next); }
			return;
		}
		if (menu) {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); return point(menu.at + (e.key === 'ArrowDown' ? 1 : -1)); }
			if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); const { go } = menu.items[menu.at]; shut(); return go(); }
			if (e.key === 'Escape') { e.preventDefault(); return shut(); }
		}
		if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); return link(); }
		const block = here();
		if (e.key === 'Enter' && !e.shiftKey && block?.nodeName === 'PRE') {
			e.preventDefault();
			// An empty last line leaves the code.
			if (/\n\n?$/.test(block.innerText) && atEnd(block)) {
				run('delete');
				const p = h('p', {}, h('br'));
				block.after(p);
				caret(p);
			} else run('insertLineBreak');
			change();
		} else if (e.key === 'Backspace' && block && !block.textContent && /^(H2|PRE)$/.test(block.nodeName)) {
			e.preventDefault();
			run('formatBlock', 'p');
		}
	});
	const atEnd = (block: Node) => {
		const s = getSelection()?.getRangeAt(0), r = document.createRange();
		r.selectNodeContents(block);
		if (s) r.setStart(s.endContainer, s.endOffset);
		return !r.toString().trim();
	};
	body.addEventListener('input', e => {
		if (!(e as InputEvent).isComposing && e.target === body) { slash(); shortcuts(); }
		tidy();
		change();
	});
	body.addEventListener('paste', e => {
		if (inField(e) || !e.clipboardData) return;
		e.preventDefault();
		const file = [...e.clipboardData.files].find(f => f.type.startsWith('image/'));
		if (file) {
			photo(file, here());
			return;
		}
		const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').trim();
		if (/^https?:\/\/\S+$/.test(text) && !getSelection()?.isCollapsed) run('createLink', text);
		else if (here()?.nodeName === 'PRE') run('insertHTML', esc(text));
		else run('insertText', text.replace(/\n\s*\n/g, '\n'));
	});
	body.addEventListener('drop', e => {
		const file = [...e.dataTransfer?.files ?? []].find(f => f.type.startsWith('image/'));
		if (file) { e.preventDefault(); photo(file, (e.target as Element).closest<HTMLElement>('#body > *')); }
	});
	body.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
	body.addEventListener('blur', () => setTimeout(shut, 150));
	title.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) caret(body.firstElementChild ?? body); });

	run('defaultParagraphSeparator', 'p');
	run('styleWithCSS', 'false');
	tools.replaceChildren(...TOOLS.map(kind => h('button', {
		type: 'button', className: 'icon', 'aria-label': KINDS[kind],
		onpointerdown: e => e.preventDefault(), onclick: () => make(kind),
	}, icon(kind))));
	fill(draft.blocks);
	root.className = '';
	root.replaceChildren(title, body);
	return { read, focus: () => title.focus(), close: shut };
}
