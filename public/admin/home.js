import { field, h, icon, pickPhoto, sendPhoto, words, wrong } from './dom.js';

export function homeEditor({ root, draft, change, api }) {
	const at = {}, notes = [];
	const edit = (path, tag, value, label, ph) => at[path] = field(tag, 'edit', value, label, change, ph);
	const part = (key, name) => [
		edit(key + '.title', 'h2', draft[key].title, name + ' heading', 'Heading'),
		edit(key + '.text', 'p', draft[key].text, name + ' text', 'A line or two'),
	];
	const list = h('ul', { className: 'projects' });

	function row(p) {
		const li = h('li'), img = h('img', { src: p.image || '/img/dot.svg', alt: '' });
		li.image = p.image;
		li.name = field('span', 'name', p.name, 'Project name', change, 'Name');
		li.url = field('span', 'link', p.url, 'Link', change, 'https://');
		li.about = field('span', 'about', p.text, 'What it is', change, 'What it is, in one line');
		li.shot = h('button', { type: 'button', className: 'shot', 'aria-label': 'Change the picture', onclick: () => pickPhoto(async file => {
			li.shot.disabled = true;
			img.style.opacity = .4;
			try {
				li.image = img.src = (await sendPhoto(file, api)).src;
				change();
			} catch (e) { notes.push(wrong(li.lastElementChild, e.message)); }
			li.shot.disabled = false;
			img.style.opacity = 1;
		}) }, img);
		const grip = h('button', { type: 'button', className: 'icon grip', 'aria-label': 'Move this project. Drag, or use the up and down keys.' }, icon('grip'));
		grip.addEventListener('pointerdown', e => drag(e, li, grip));
		grip.addEventListener('keydown', e => {
			const to = { ArrowUp: li.previousElementSibling, ArrowDown: li.nextElementSibling }[e.key];
			if (!to) return;
			e.preventDefault();
			swap(li, to);
			grip.focus();
			change();
		});
		const remove = h('button', { type: 'button', className: 'icon', 'aria-label': 'Remove this project', onclick: () => {
			const next = li.nextElementSibling, back = h('li', {}, h('span', { style: 'grid-column:1/-2;padding:14px' }, `${words(li.name) || 'Project'} removed`), h('button', { type: 'button', className: 'pill', style: 'justify-self:end', onclick: () => { back.replaceWith(li); change(); } }, 'Undo'));
			li.replaceWith(back);
			change();
			setTimeout(() => back.remove(), 8000);
		} }, icon('x'));
		li.append(grip, li.shot, h('div', {}, h('div', {}, li.name), h('div', {}, li.url)), li.about, remove);
		return li;
	}

	// Swaps two neighbours and lets the one being passed slide into place.
	function swap(li, other) {
		const y = other.getBoundingClientRect().top;
		if (li.compareDocumentPosition(other) & 4) other.after(li);
		else other.before(li);
		const d = y - other.getBoundingClientRect().top;
		if (!matchMedia('(prefers-reduced-motion: reduce)').matches) other.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.23, 1, .32, 1)' });
	}

	function drag(e, li, grip) {
		if (e.button) return;
		e.preventDefault();
		grip.setPointerCapture(e.pointerId);
		li.classList.add('held');
		const grab = e.clientY - li.getBoundingClientRect().top;
		let moved = false;
		const move = m => {
			li.style.transform = '';
			const home = li.getBoundingClientRect().top;
			let y = m.clientY - grab - home;
			const next = y > 0 ? li.nextElementSibling : li.previousElementSibling;
			if (next && Math.abs(y) > next.offsetHeight / 2 + 4) {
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

	list.append(...draft.projects.map(row));
	at.projects = list;
	const add = h('button', { type: 'button', className: 'pill add', onclick: () => { const li = row({ name: '', text: '', url: '', image: '' }); list.append(li); li.name.focus(); change(); } }, 'Add a project');

	root.className = 'home';
	root.replaceChildren(
		...part('hello', 'First'), edit('hello.you', 'p', draft.hello.you, 'Line about the orange dot', 'A line about the orange dot'),
		...part('people', 'Second'), ...part('idea', 'Third'),
		edit('built', 'p', draft.built, 'Words above the projects', 'Words above the projects'), list, add,
		...part('good', 'Fourth'), edit('turn', 'h2', draft.turn, 'Last line', 'Last line'),
		h('p', { className: 'label' }, 'Emails from “Say hi” go to'), edit('email', 'p', draft.email, 'Email address', 'name@example.com'),
	);

	const get = path => words(at[path]);
	return {
		read: () => {
			const two = k => ({ title: get(k + '.title'), text: get(k + '.text') });
			return {
				hello: { ...two('hello'), you: get('hello.you') }, people: two('people'), idea: two('idea'), built: get('built'),
				projects: [...list.children].filter(li => li.about).map(li => ({ name: words(li.name), text: words(li.about), url: words(li.url), image: li.image || '' })),
				good: two('good'), turn: get('turn'), email: get('email'),
			};
		},
		focus() {},
		close() {},
		wrong(path, message) {
			notes.splice(0).forEach(n => n.remove());
			const m = path.match(/^projects\.(\d+)\.(\w+)$/), li = m && [...list.children].filter(l => l.about)[m[1]];
			const target = li ? { name: li.name, url: li.url, image: li.shot }[m[2]] : at[path];
			notes.push(wrong(li ? li.lastElementChild : target, message));
			target.focus();
			target.scrollIntoView({ block: 'center' });
		},
		calm: () => notes.splice(0).forEach(n => n.remove()),
	};
}
