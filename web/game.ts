// Footer game. The dot of the i is a ball. Pass it to every letter once.

import { find } from './find.ts';

type Point = { x: number; y: number };
type Flight = { from: Point; to: Point; start: number; ms: number; high: number; done?: () => void };
export type Game = ReturnType<typeof startGame>;

const EARLY = 260, LATE = 200;

export function startGame(root: HTMLElement) {
	const word = find('.word', HTMLElement, root), note = find('.note', HTMLElement, root), ball = find('#ball', HTMLElement, root);
	const still = matchMedia('(prefers-reduced-motion: reduce)');
	const LAST = 8;
	let spots: Point[] = [], base = 0, r = 28;
	let mode: 'idle' | 'play' | 'end' = 'idle', left: number[] = [], round = 0, target = -1, caught = false, flight: Flight | null = null, arrived = false, pos: Point = { x: 0, y: 0 };

	const letters = [...'nammaharı'].map(ch => {
		const s = document.createElement('span');
		s.textContent = ch;
		return s;
	});
	word.replaceChildren(...letters);

	function fit() {
		const css = getComputedStyle(root), room = root.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
		word.style.fontSize = '100px';
		const range = document.createRange();
		range.selectNodeContents(word);
		const size = 100 * room / range.getBoundingClientRect().width;
		word.style.fontSize = size + 'px';
		word.style.marginBottom = -size * .045 + 'px';

		const o = root.getBoundingClientRect(), wr = word.getBoundingClientRect();
		base = wr.top - o.top + size * .795;
		r = ball.offsetWidth / 2;
		// Letter boxes include the tight letter spacing, so the middle sits a little left.
		spots = letters.map(l => ({ x: wr.left - o.left + l.offsetLeft - word.offsetLeft + (l.offsetWidth + size * .065) / 2, y: base - size * .53 - r }));
		spots[LAST].y -= r * .8;
		note.style.top = spots[LAST].y - r - Math.max(38, size * .16) + 'px';
		if (mode === 'idle') put(spots[LAST]);
	}

	function put(p: Point) {
		pos = { x: p.x, y: p.y };
		ball.style.transform = `translate(${p.x - r}px, ${p.y - r}px)`;
	}

	const say = (t: string) => { note.textContent = t; };
	const buzz = (ms: number | number[]) => { if (navigator.vibrate) navigator.vibrate(ms); };

	function pop(i: number, high = 1) {
		if (still.matches) return;
		letters[i].animate([
			{ transform: 'translateY(0)' },
			{ transform: `translateY(${-.14 * high}em)`, offset: .32, easing: 'ease-in' },
			{ transform: 'translateY(0)' },
		], { duration: 380, easing: 'cubic-bezier(.23, 1, .32, 1)' });
	}

	function fly(to: Point, ms: number, high: number, done?: () => void) {
		flight = { from: pos, to, start: performance.now(), ms, high, done };
	}

	function turn(i: number) {
		letters[i].classList.remove('duck');
		letters[i].classList.add('done');
		pop(i);
		buzz(8);
		left = left.filter(n => n !== i);
		if (!left.length) return win();
		const learning = !round && left.length === 8;
		say(learning ? 'Tap the letter it’s falling to' : `${9 - left.length} of 9 had a turn`);
		// Avoid the letter next door, so there is time to see where the ball is going.
		const far = left.filter(n => Math.abs(n - i) > 1), pick = far.length ? far : left;
		target = pick[Math.floor(Math.random() * pick.length)];
		letters[target].classList.add('duck');
		caught = false;
		const quick = Math.max(.7, 1 - round * .1);
		fly(spots[target], learning ? 1900 : (1150 - (9 - left.length) * 45) * quick, 1);
	}

	function start() {
		letters.forEach(l => l.classList.remove('done', 'duck'));
		left = letters.map((_, i) => i);
		mode = 'play';
		turn(LAST);
	}

	function win() {
		mode = 'end';
		round++;
		say('Everyone got a turn');
		letters.forEach((_, i) => setTimeout(() => pop(i, 1.4), 200 + i * 60));
		buzz([10, 60, 10]);
		fly(spots[LAST], 900, 1.1, rest);
	}

	function miss() {
		mode = 'end';
		letters.forEach(l => l.classList.remove('done', 'duck'));
		say('Oops. Tap the dot to go again');
		fly({ x: pos.x, y: base - r }, 160, 0, () => fly({ x: spots[LAST].x, y: base - r }, 420, 0, () => fly(spots[LAST], 380, .25, rest)));
	}

	function rest() {
		mode = 'idle';
		flight = null;
		put(spots[LAST]);
	}

	function stop() {
		if (mode === 'idle') return;
		letters.forEach(l => l.classList.remove('done', 'duck'));
		say('Tap the dot');
		rest();
	}

	function tap(i: number) {
		if (mode !== 'play' || !flight) return;
		const off = performance.now() - flight.start - flight.ms;
		if (i === target && off > -EARLY) {
			// An early tap counts, but the ball still has to land first.
			if (off < 0) caught = true;
			else turn(i);
			return;
		}
		pop(i, .5);
	}

	function frame(now: number) {
		requestAnimationFrame(frame);
		if (!flight) return;
		const f = flight, t = Math.max(0, (now - f.start) / f.ms);
		if (still.matches) put(f.to);
		else {
			const lift = Math.min(root.clientHeight * .34, base * .42) * f.high;
			const k = f.done ? Math.min(t, 1) : t;
			put({ x: f.from.x + (f.to.x - f.from.x) * Math.min(k, 1), y: f.from.y + (f.to.y - f.from.y) * Math.min(k, 1) - 4 * lift * k * (1 - k) });
		}
		if (t < 1) return;
		if (f.done) { flight = null; f.done(); }
		else if (caught) turn(target);
		else if (now - f.start - f.ms > LATE) miss();
	}

	ball.addEventListener('click', e => {
		e.stopPropagation();
		if (mode === 'idle') start();
	});
	root.addEventListener('pointerdown', e => {
		if (mode !== 'play' || (e.target as Element).closest('a')) return;
		const x = e.clientX - root.getBoundingClientRect().left;
		tap(spots.reduce((b, s, i) => Math.abs(s.x - x) < Math.abs(spots[b].x - x) ? i : b, 0));
	});
	addEventListener('keydown', e => {
		if (mode !== 'play') return;
		if (e.key === 'Escape') stop();
		else if (e.key >= '1' && e.key <= '9') tap(Number(e.key) - 1);
	});
	new IntersectionObserver(([e]) => { if (!e.isIntersecting) stop(); }).observe(word);
	new ResizeObserver(fit).observe(root);
	document.fonts.ready.then(fit);
	fit();
	requestAnimationFrame(frame);

	return {
		home() {
			const o = root.getBoundingClientRect();
			return { x: o.left + spots[LAST].x, y: o.top + spots[LAST].y, r };
		},
		// The dot that travels down the page hands over to the ball here.
		arrive(on: boolean) {
			if (on === arrived) return;
			arrived = on;
			ball.classList.toggle('away', !on);
			if (on && mode === 'idle' && !still.matches) {
				pop(LAST, .3);
				mode = 'end';
				fly(spots[LAST], 420, .12, rest);
			}
		},
	};
}
