import type { Home, Project } from '../../shared/types.ts';
import { field, h, icon, pickPhoto, reason, sendPhoto, words, wrong, type Editor, type Setup } from './dom.ts';

type Row = { name: HTMLElement; url: HTMLElement; about: HTMLElement; shot: HTMLButtonElement; image: string };
type PartName = 'hello' | 'people' | 'idea' | 'good';

export function homeEditor({ root, draft, change, api }: Setup<Home>): Editor<Home> {
	const at: Record<string, HTMLElement> = {}, notes: Element[] = [];
	const rows = new Map<Element, Row>();
	const edit = (path: string, tag: 'h2' | 'p', value: string, label: string, ph: string) => at[path] = field(tag, 'edit', value, label, change, ph);
	const part = (key: PartName, name: string) => [
		edit(key + '.title', 'h2', draft[key].title, name + ' heading', 'Heading'),
		edit(key + '.text', 'p', draft[key].text, name + ' text', 'A line or two'),
	];
	const list = h('ul', { className: 'projects' });

	// The rows on the page, in order. A removed one stays in the map so it can come back.
	const shown = () => [...list.children].flatMap(li => { const row = rows.get(li); return row ? [{ li, ...row }] : []; });

	function row(p: Project) {
		const li = h('li'), img = h('img', { src: p.image || '/img/dot.svg', alt: '' });
		const name = field('span', 'name', p.name, 'Project name', change, 'Name');
		const url = field('span', 'link', p.url, 'Link', change, 'https://');
		const about = field('span', 'about', p.text, 'What it is', change, 'What it is, in one line');
		const shot = h('button', { type: 'button', className: 'shot', 'aria-label': 'Change the picture', onclick: () => pickPhoto(async file => {
			shot.disabled = true;
			img.style.opacity = '.4';
			try {
				row.image = img.src = (await sendPhoto(file, api)).src;
				change();
			} catch (e) { notes.push(wrong(remove, reason(e))); }
			shot.disabled = false;
			img.style.opacity = '1';
		}) }, img);
		const row: Row = { name, url, about, shot, image: p.image };
		rows.set(li, row);
		const grip = h('button', { type: 'button', className: 'icon grip', 'aria-label': 'Move this project. Drag, or use the up and down keys.' }, icon('grip'));
		grip.addEventListener('pointerdown', e => drag(e, li, grip));
		grip.addEventListener('keydown', e => {
			const to = e.key === 'ArrowUp' ? li.previousElementSibling : e.key === 'ArrowDown' ? li.nextElementSibling : null;
			if (!to) return;
			e.preventDefault();
			swap(li, to);
			grip.focus();
			change();
		});
		const remove = h('button', { type: 'button', className: 'icon', 'aria-label': 'Remove this project', onclick: () => {
			const back = h('li', {}, h('span', { style: 'grid-column:1/-2;padding:14px' }, `${words(name) || 'Project'} removed`), h('button', { type: 'button', className: 'pill', style: 'justify-self:end', onclick: () => { back.replaceWith(li); change(); } }, 'Undo'));
			li.replaceWith(back);
			change();
			setTimeout(() => back.remove(), 8000);
		} }, icon('x'));
		li.append(grip, shot, h('div', {}, h('div', {}, name), h('div', {}, url)), about, remove);
		return { li, name };
	}

	// Swaps two neighbours and lets the one being passed slide into place.
	function swap(li: Element, other: Element) {
		const y = other.getBoundingClientRect().top;
		if (li.compareDocumentPosition(other) & 4) other.after(li);
		else other.before(li);
		const d = y - other.getBoundingClientRect().top;
		if (!matchMedia('(prefers-reduced-motion: reduce)').matches) other.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.23, 1, .32, 1)' });
	}

	function drag(e: PointerEvent, li: HTMLElement, grip: HTMLElement) {
		if (e.button) return;
		e.preventDefault();
		grip.setPointerCapture(e.pointerId);
		li.classList.add('held');
		const grab = e.clientY - li.getBoundingClientRect().top;
		let moved = false;
		const move = (m: PointerEvent) => {
			li.style.transform = '';
			const home = li.getBoundingClientRect().top;
			let y = m.clientY - grab - home;
			const next = y > 0 ? li.nextElementSibling : li.previousElementSibling;
			if (next instanceof HTMLElement && Math.abs(y) > next.offsetHeight / 2 + 4) {
				swap(li, next);
				moved = true;
				y = m.clientY - grab - li.getBoundingClientRect().top;
			}
			li.style.transform = `translateY(${y}px)`;
		};
		const end = () => {
			grip.removeEventListener('pointermove', move);
			const from = li.style.transform;
			li.style.transform = '';
			li.animate([{ transform: from }, { transform: 'none' }], { duration: 160, easing: 'ease-out' }).finished.finally(() => li.classList.remove('held'));
			if (moved) change();
		};
		grip.addEventListener('pointermove', move);
		grip.addEventListener('lostpointercapture', end, { once: true });
	}

	list.append(...draft.projects.map(p => row(p).li));
	at.projects = list;
	const add = h('button', { type: 'button', className: 'pill add', onclick: () => { const { li, name } = row({ name: '', text: '', url: '', image: '' }); list.append(li); name.focus(); change(); } }, 'Add a project');

	root.className = 'home';
	root.replaceChildren(
		...part('hello', 'First'), edit('hello.you', 'p', draft.hello.you, 'Line about the orange dot', 'A line about the orange dot'),
		...part('people', 'Second'), ...part('idea', 'Third'),
		edit('built', 'p', draft.built, 'Words above the projects', 'Words above the projects'), list, add,
		...part('good', 'Fourth'), edit('turn', 'h2', draft.turn, 'Last line', 'Last line'),
		h('p', { className: 'label' }, 'Emails from “Say hi” go to'), edit('email', 'p', draft.email, 'Email address', 'name@example.com'),
	);

	const get = (path: string) => words(at[path]);
	return {
		read: () => {
			const two = (k: PartName) => ({ title: get(k + '.title'), text: get(k + '.text') });
			return {
				hello: { ...two('hello'), you: get('hello.you') }, people: two('people'), idea: two('idea'), built: get('built'),
				projects: shown().map(r => ({ name: words(r.name), text: words(r.about), url: words(r.url), image: r.image })),
				good: two('good'), turn: get('turn'), email: get('email'),
			};
		},
		focus() {},
		close() {},
		wrong(path, message) {
			notes.splice(0).forEach(n => n.remove());
			const m = path.match(/^projects\.(\d+)\.(name|url|image)$/), row = m && shown()[Number(m[1])];
			const target = row ? { name: row.name, url: row.url, image: row.shot }[m[2] as 'name' | 'url' | 'image'] : at[path];
			notes.push(wrong(row ? row.li.lastElementChild ?? row.li : target, message));
			target.focus();
			target.scrollIntoView({ block: 'center' });
		},
		calm: () => notes.splice(0).forEach(n => n.remove()),
	};
}
