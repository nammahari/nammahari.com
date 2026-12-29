import { blocks, esc, plain, safeLink } from '../text.js';
import { field, h, icon, pickPhoto, sendPhoto, words } from './dom.js';

const KINDS = [['photo', 'Photo'], ['heading', 'Heading'], ['list', 'List'], ['code', 'Code'], ['project', 'Project card']];
const run = (cmd, value) => document.execCommand(cmd, false, value);

export function postEditor({ root, float, tools, draft, change, api, projects }) {
	const title = field('h1', 'title', draft.title, 'Title', change, 'Title');
	const body = h('div', { id: 'body', className: 'text', contentEditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Post', spellcheck: true });
	let menu = null;

	// Figures (photos and project cards) sit in the text as one piece that can't be typed into.
	function figure(b, extra) {
		const fig = h('figure', { contentEditable: 'false' });
		fig.dataset.block = JSON.stringify(b);
		const remove = h('button', { type: 'button', className: 'pill quiet', onclick: () => { fig.remove(); tidy(); change(); } }, 'Remove');
		if (b.type === 'project') {
			const t = document.createElement('template');
			t.innerHTML = blocks([b]).replace('<a ', '<div ').replace('</a>', '</div>');
			fig.append(t.content, h('div', { className: 'row' }, h('span', { style: 'flex:1' }), remove));
		} else {
			const alt = h('input', { value: b.alt || '', placeholder: 'Say what’s in the photo, for people who can’t see it', 'aria-label': 'What’s in the photo', oninput: () => { fig.dataset.block = JSON.stringify({ ...JSON.parse(fig.dataset.block), alt: alt.value }); } });
			fig.append(h('img', { src: extra || b.src, alt: '' }), h('div', { className: 'row' }, alt, remove));
		}
		return fig;
	}

	function fill(list) {
		body.replaceChildren();
		let text = [];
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
		for (const ul of body.querySelectorAll('p > ul, p > ol')) ul.parentElement.replaceWith(ul);
		body.classList.toggle('empty', body.children.length === 1 && body.firstElementChild.tagName === 'P' && !body.textContent);
	}

	function read() {
		const out = [];
		let loose = '';
		const mark = (s, m) => s.trim() ? m + s + m : s;
		const text = node => [...node.childNodes].map(n => {
			if (n.nodeType === 3) return plain(n.data.replace(/\u00a0/g, ' ').replace(/\n/g, ' '));
			switch (n.nodeName) {
				case 'BR': return '\n';
				case 'B': case 'STRONG': return mark(text(n), '**');
				case 'I': case 'EM': return mark(text(n), '*');
				case 'CODE': return mark(text(n), '`');
				case 'A': return safeLink(n.getAttribute('href') || '') ? `[${text(n)}](${n.getAttribute('href').replace(/[\s()]/g, encodeURIComponent)})` : text(n);
				default: return text(n);
			}
		}).join('').replaceAll('****', '');
		const add = (type, s) => { if (s.trim()) out.push({ type, text: s.replace(/\n+$/, '') }); };
		const flush = () => { add('p', loose); loose = ''; };
		const walk = node => {
			for (const n of node.childNodes) {
				if (n.nodeType === 3) { loose += plain(n.data); continue; }
				if (!/^(P|DIV|H[1-6]|PRE|UL|OL|LI|FIGURE|BLOCKQUOTE|SECTION|ARTICLE)$/.test(n.nodeName)) { loose += text({ childNodes: [n] }); continue; }
				flush();
				if (n.nodeName === 'FIGURE') { if (n.dataset.block && !n.classList.contains('busy')) out.push(JSON.parse(n.dataset.block)); }
				else if (/^H/.test(n.nodeName)) add('h', text(n));
				else if (n.nodeName === 'PRE') {
					const copy = n.cloneNode(true);
					copy.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
					add('code', copy.textContent);
				} else if (n.nodeName === 'LI' && !n.querySelector('ul, ol, p, div')) add('li', text(n));
				else walk(n);
				flush();
			}
		};
		walk(body);
		flush();
		return { title: words(title), blocks: out };
	}

	function here() {
		const s = getSelection();
		if (!s.rangeCount || !body.contains(s.anchorNode)) return null;
		let n = s.anchorNode;
		while (n !== body && n.parentNode !== body && n.nodeName !== 'LI') n = n.parentNode;
		return n === body || n.nodeType !== 1 ? null : n;
	}

	function caret(node, end) {
		body.focus();
		const r = document.createRange();
		r.selectNodeContents(node);
		r.collapse(!end);
		getSelection().removeAllRanges();
		getSelection().addRange(r);
	}

	function clear(block) {
		getSelection().selectAllChildren(block);
		run('delete');
	}

	function make(kind) {
		if (!here()) caret(body.lastElementChild, true);
		const block = here(), is = block?.closest('ul') ? 'list' : { H2: 'heading', PRE: 'code' }[block?.nodeName];
		if (kind === 'heading') run('formatBlock', is === kind ? 'p' : 'h2');
		else if (kind === 'code') run('formatBlock', is === kind ? 'p' : 'pre');
		else if (kind === 'list') {
			run('insertUnorderedList');
			const li = here(), ul = li?.closest('ul');
			if (ul && ul.parentElement !== body) { ul.parentElement.replaceWith(ul); caret(li, true); }
		} else if (kind === 'photo') return pickPhoto(file => photo(file, block));
		else if (kind === 'project') return choose(block, projects().map(p => [p.name, () => place(figure({ type: 'project', ...p }), block)]));
		tidy();
		change();
	}

	function place(fig, block) {
		const at = block?.isConnected ? block.closest('#body > *') : body.lastElementChild;
		at.after(fig);
		if (!at.textContent.trim() && at.tagName !== 'FIGURE') at.remove();
		if (!fig.nextElementSibling) fig.after(h('p', {}, h('br')));
		tidy();
		caret(fig.nextElementSibling);
		change();
	}

	async function photo(file, block) {
		const local = URL.createObjectURL(file), fig = figure({ type: 'photo', alt: '' }, local), row = fig.querySelector('.row');
		const note = h('span', { role: 'status' }, 'Adding the photo');
		fig.classList.add('busy');
		row.after(note);
		place(fig, block);
		const send = async () => {
			note.replaceChildren('Adding the photo');
			try {
				const p = await sendPhoto(file, api);
				fig.dataset.block = JSON.stringify({ ...JSON.parse(fig.dataset.block), ...p });
				fig.classList.remove('busy');
				note.remove();
				fig.querySelector('img').src = p.src;
				URL.revokeObjectURL(local);
				change();
			} catch (e) {
				note.replaceChildren(e.message + ' ', h('button', { type: 'button', className: 'pill', onclick: send }, 'Try again'));
			}
		};
		send();
	}

	function choose(block, items, typed) {
		shut();
		if (!items.length) return;
		const box = h('div', { className: 'panel', role: 'listbox', 'aria-label': 'Add to post' });
		menu = { box, at: 0, items, typed };
		items.forEach(([label, go, name], i) => box.append(h('button', {
			type: 'button', className: 'pick', role: 'option',
			onpointerdown: e => e.preventDefault(), onpointermove: () => point(i), onclick: () => { shut(); go(); },
		}, name && icon(name), label)));
		float.append(box);
		const r = block.getBoundingClientRect(), up = r.bottom + box.offsetHeight + 16 > innerHeight && r.top > box.offsetHeight;
		box.style.left = Math.min(r.left, innerWidth - box.offsetWidth - 16) + 'px';
		box.style.top = scrollY + (up ? r.top - box.offsetHeight - 8 : r.bottom + 8) + 'px';
		point(0);
	}

	function point(i) {
		menu.at = (i + menu.items.length) % menu.items.length;
		[...menu.box.children].forEach((b, n) => b.setAttribute('aria-selected', n === menu.at));
		menu.box.children[menu.at].scrollIntoView({ block: 'nearest' });
	}

	function shut() {
		menu?.box.remove();
		menu = null;
	}

	function slash() {
		const block = here(), m = block && block.textContent.match(/^\/(\p{L}*)$/u);
		if (!m) { if (menu?.typed) shut(); return; }
		const items = KINDS.filter(([, label]) => label.toLowerCase().startsWith(m[1].toLowerCase()));
		choose(block, items.map(([kind, label]) => [label, () => { clear(block); make(kind); }, kind]), true);
	}

	function shortcuts() {
		const block = here();
		if (block?.nodeName !== 'P') return;
		const kind = { '# ': 'heading', '- ': 'list', '* ': 'list', '```': 'code' }[block.textContent.replace(/\u00a0/g, ' ')];
		if (kind) { clear(block); make(kind); }
	}

	function link() {
		const s = getSelection();
		if (s.isCollapsed || !body.contains(s.anchorNode)) return;
		const range = s.getRangeAt(0), r = range.getBoundingClientRect();
		const input = h('input', { type: 'text', inputMode: 'url', placeholder: 'https://', 'aria-label': 'Link' });
		const box = h('form', { className: 'panel', onsubmit: e => {
			e.preventDefault();
			const v = input.value.trim(), url = safeLink(v) ? v : v && 'https://' + v;
			box.remove();
			body.focus();
			s.removeAllRanges();
			s.addRange(range);
			run(url ? 'createLink' : 'unlink', url);
			change();
		}, onkeydown: e => { if (e.key === 'Escape') { box.remove(); body.focus(); } } }, h('div', { className: 'field', style: 'margin:0' }, input));
		box.style.left = Math.min(r.left, innerWidth - 316) + 'px';
		box.style.top = scrollY + r.bottom + 8 + 'px';
		float.append(box);
		input.focus();
		input.addEventListener('blur', () => setTimeout(() => box.remove(), 100));
	}

	body.addEventListener('keydown', e => {
		if (e.isComposing) return;
		if (e.target.tagName === 'INPUT') {
			if (e.key === 'Enter') { e.preventDefault(); caret(e.target.closest('figure').nextElementSibling); }
			return;
		}
		if (menu) {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); return point(menu.at + (e.key === 'ArrowDown' ? 1 : -1)); }
			if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); const go = menu.items[menu.at][1]; shut(); return go(); }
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
	const atEnd = block => {
		const s = getSelection().getRangeAt(0), r = document.createRange();
		r.selectNodeContents(block);
		r.setStart(s.endContainer, s.endOffset);
		return !r.toString().trim();
	};
	body.addEventListener('input', e => {
		if (!e.isComposing && e.target === body) { slash(); shortcuts(); }
		tidy();
		change();
	});
	body.addEventListener('paste', e => {
		if (e.target.tagName === 'INPUT') return;
		e.preventDefault();
		const file = [...e.clipboardData.files].find(f => f.type.startsWith('image/'));
		if (file) return photo(file, here());
		const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').trim();
		if (/^https?:\/\/\S+$/.test(text) && !getSelection().isCollapsed) run('createLink', text);
		else if (here()?.nodeName === 'PRE') run('insertHTML', esc(text));
		else run('insertText', text.replace(/\n\s*\n/g, '\n'));
	});
	body.addEventListener('drop', e => {
		const file = [...e.dataTransfer.files].find(f => f.type.startsWith('image/'));
		if (file) { e.preventDefault(); photo(file, e.target.closest('#body > *')); }
	});
	body.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
	body.addEventListener('blur', () => setTimeout(shut, 150));
	title.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) caret(body.firstElementChild); });

	run('defaultParagraphSeparator', 'p');
	run('styleWithCSS', false);
	tools.replaceChildren(...['heading', 'photo', 'list', 'code', 'project'].map(kind => h('button', {
		type: 'button', className: 'icon', 'aria-label': KINDS.find(k => k[0] === kind)[1],
		onpointerdown: e => e.preventDefault(), onclick: () => make(kind),
	}, icon(kind))));
	fill(draft.blocks);
	root.className = '';
	root.replaceChildren(title, body);
	return { read, focus: () => title.focus(), close: shut };
}
