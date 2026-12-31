// One set of dots that rearranges itself as the page scrolls.
// Dot 0 is the orange one, the visitor. It follows the pointer at first and ends the page as the ball in the footer game.

import { find } from './find.ts';
import type { Game } from './game.ts';

type Point = [x: number, y: number];
type Dot = [x: number, y: number, r: number];
type Box = { x: number; y: number; w: number; h: number };
type Span = { left: number; right: number };
// One stop on the way down: where the dots stand and how they behave there.
type Step = {
	at: number;
	leave?: number;
	b: Box;
	pts: Point[];
	live?: 'drift' | 'aim' | 'hop' | 'stand';
	r: number;
	lead: number;
	stop?: Point;
};

const COUNT = 190;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

let seed = 7;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;

// Figures are lists of COUNT points in a 1x1 box.

function scattered() {
	const pts: Point[] = [];
	while (pts.length < COUNT) {
		let best: Point = [0, 0], far = -1;
		for (let k = 0; k < 12; k++) {
			const p: Point = [random(), random()];
			const d = Math.min(9, ...pts.map(q => Math.hypot(p[0] - q[0], p[1] - q[1])));
			if (d > far) [far, best] = [d, p];
		}
		pts.push(best);
	}
	return pts;
}

function crowd(): Point[] {
	return Array.from({ length: COUNT }, (_, i) => {
		const r = .49 * Math.sqrt((i + .5) / COUNT), a = i * 2.399963;
		return [.5 + r * Math.cos(a), .5 + r * Math.sin(a)];
	});
}

// Fills a shape with a grid just fine enough to use every dot.
function filled(inside: (x: number, y: number) => boolean) {
	let lo = .02, hi = .12, best: Point[] = [];
	for (let k = 0; k < 30; k++) {
		const g = (lo + hi) / 2, pts: Point[] = [];
		for (let y = g / 2; y < 1; y += g)
			for (let x = g / 2; x < 1; x += g)
				if (inside(x, y)) pts.push([x, y]);
		if (pts.length >= COUNT) [lo, best] = [g, pts];
		else hi = g;
	}
	return best.slice(0, COUNT);
}

const ARROW = [[.2, .02], [.2, .86], [.4, .67], [.53, .98], [.67, .92], [.54, .62], [.82, .62]];

function inArrow(x: number, y: number) {
	let hit = false;
	for (let i = 0, j = ARROW.length - 1; i < ARROW.length; j = i++) {
		const [xi, yi] = ARROW[i], [xj, yj] = ARROW[j];
		if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
	}
	return hit;
}

// A house with the visitor at the door.
const HOUSE = [
	'        ##',
	'       ####  ##',
	'      ###### ##',
	'     ##########',
	'    ###########',
	'   ############',
	'  ##############',
	' ################',
	'##################',
	'  ##############',
	'  ##  ######  ##',
	'  ##  ######  ##',
	'  ##############',
	'  #####    #####',
	'  #####    #####',
	'  #####    #####',
	'  #####    #####',
];

function house(): Point[] {
	const pts = HOUSE.flatMap((row, y) => [...row].flatMap((c, x): Point[] => c === '#' ? [[(x + .5) / 18, (y + 1) / 18]] : []));
	// The few dots left over share a place.
	return [[.5, .92], ...Array.from({ length: COUNT - 1 }, (_, i) => pts[i % pts.length])];
}

// Moves the point nearest to (x, y) to the front, so it becomes the orange dot.
function lead(pts: Point[], x: number, y: number) {
	const d = (p: Point) => Math.hypot(p[0] - x, p[1] - y);
	const i = pts.reduce((b, p, j) => d(p) < d(pts[b]) ? j : b, 0);
	return [pts[i], ...pts.slice(0, i), ...pts.slice(i + 1)];
}

// Reorders a figure so each dot has a short way to go from the one before.
function follow(prev: Point[], next: Point[]) {
	const left = next.slice(1), out = [next[0]];
	for (let i = 1; i < COUNT; i++) {
		let b = 0, bd = 9;
		left.forEach((p, j) => {
			const d = Math.hypot(p[0] - prev[i][0], p[1] - prev[i][1]);
			if (d < bd) [b, bd] = [j, d];
		});
		out.push(left.splice(b, 1)[0]);
	}
	return out;
}

const hello = lead(scattered(), .35, .6);
const people = follow(hello, lead(crowd(), .62, .36));
const idea = follow(people, lead(filled(inArrow), .2, .02));
const shelf: Point[] = [];
idea.map((p, i) => ({ x: p[0], i })).sort((a, b) => a.x - b.x).forEach(({ i }, n) => { shelf[i] = [n / (COUNT - 1), .5]; });
const home = follow(idea, house());
const late = Array.from({ length: COUNT }, (_, i) => i ? random() : 0);

function pen(canvas: HTMLCanvasElement) {
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('This browser cannot draw the dots.');
	return ctx;
}

export function startDots(canvas: HTMLCanvasElement, game: Game) {
	const ctx = pen(canvas);
	const still = matchMedia('(prefers-reduced-motion: reduce)');
	const dark = matchMedia('(prefers-color-scheme: dark)');
	const noHover = matchMedia('(hover: none)');
	const el = (id: string) => find('#' + id, HTMLElement);
	const push = Array.from({ length: COUNT }, () => [0, 0, 0, 0]);
	const mouse = { x: -1e4, y: -1e4, on: false }, you = [0, 0];
	let steps: Step[] = [], ink = '', accent = '', w = 0, h = 0, turnArrow = 0, hovered: Span | null = null, touched: Span | null = null, footTop = 0;

	const box = (node: Element): Box => {
		const r = node.getBoundingClientRect();
		return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height };
	};

	function measure() {
		const css = getComputedStyle(document.documentElement);
		ink = css.getPropertyValue('--ink').trim();
		accent = css.getPropertyValue('--accent').trim();
		const ratio = Math.min(devicePixelRatio || 1, 2);
		w = canvas.clientWidth;
		h = canvas.clientHeight;
		canvas.width = w * ratio;
		canvas.height = h * ratio;
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

		const figure = (id: string, pts: Point[], live: Step['live']): Step => {
			const b = box(el(id)), r = b.w * .0155;
			return { at: b.y + b.h / 2, b, pts, live, r, lead: r * 1.9 };
		};
		const work = box(el('work')), s = box(el('shelf')), t = box(el('stop')), f = box(el('game')), ball = game.home();
		footTop = f.y;
		// A narrow row has no room for every dot side by side, so they share places.
		const share = Math.ceil(COUNT * 3.6 / s.w), gap = 1 / Math.round((COUNT - 1) / share);
		const row = shelf.map((p): Point => [Math.round(p[0] / gap) * gap, .5]);
		steps = [
			figure('hello', hello, 'drift'),
			figure('people', people, 'drift'),
			figure('idea', idea, 'aim'),
			// A tall section would push the shelf off the top before its turn.
			{ at: Math.min(work.y + work.h / 2, s.y + h * .25), b: s, pts: row, live: 'hop', r: s.w * gap * .3, lead: Math.max(5, s.w * .0065) },
			figure('home', home, 'stand'),
			// Everyone else drops away and the orange dot ends the sentence.
			{ at: t.y, b: { x: 0, y: f.y, w, h: 0 }, pts: shelf, r: 0, stop: [t.x + t.w / 2, t.y + t.h / 2], lead: t.w / 2 },
			{ at: document.documentElement.scrollHeight - h / 2, b: { x: 0, y: f.y, w, h: 0 }, pts: shelf, r: 0, stop: [ball.x, ball.y + scrollY], lead: ball.r },
		];
		// The row waits for a tall list of projects to be read before it leaves.
		steps[3].leave = Math.max(steps[3].at, steps[4].at - h * .8);
		// A tall screen can reach the bottom before the sentence is centred.
		steps[5].at = Math.min(steps[5].at, steps[6].at - 200);
	}

	function place(step: Step, i: number, now: number): Dot {
		if (step.stop) {
			if (!i) return [...step.stop, step.lead];
			const p = step.pts[i];
			return [step.b.x + p[0] * step.b.w, step.b.y, 0];
		}
		const { b, pts, live } = step, pad = live === 'hop' && i ? step.r : step.lead;
		let x = b.x + pad + pts[i][0] * (b.w - 2 * pad), y = b.y + pad + pts[i][1] * (b.h - 2 * pad);
		if (still.matches) return [x, y, i ? step.r : step.lead];
		const beat = now / 1000 + i * 1.7;
		if (live === 'drift') {
			x += Math.sin(beat) * step.r * .55;
			y += Math.cos(beat * .8) * step.r * .55;
		} else if (live === 'aim') {
			const cx = b.x + b.w / 2, cy = b.y + b.h / 2, c = Math.cos(turnArrow), s = Math.sin(turnArrow);
			[x, y] = [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
		} else if (live === 'hop' && hovered && x > hovered.left && x < hovered.right) {
			y -= Math.abs(Math.sin(now / 160 + (x - hovered.left) * .035)) * 12;
		}
		return [x, y, i ? step.r : step.lead];
	}

	// The arrow figure points at the visitor's pointer.
	function aim() {
		const { b } = steps[2], cx = b.x + b.w / 2, cy = b.y + b.h / 2 - scrollY;
		const rest = Math.atan2(.02 - .5, .2 - .5);
		let to = mouse.on ? Math.atan2(mouse.y - cy, mouse.x - cx) - rest : 0;
		to = turnArrow + Math.atan2(Math.sin(to - turnArrow), Math.cos(to - turnArrow));
		turnArrow += (to - turnArrow) * .08;
	}

	// Without a pointer to hover, scrolling past the shelf rolls the orange dot along it.
	function roll(c: number) {
		if (!noHover.matches) return;
		const [before, s, after] = steps.slice(2, 5), wide = s.b.w / 4;
		const from = s.at - (s.at - before.at) * .3, to = s.at + (after.at - s.at) * .3;
		const left = s.b.x + clamp((c - from) / (to - from)) * (s.b.w - wide);
		hovered = touched || { left, right: left + wide };
	}

	function shove(i: number, x: number, y: number) {
		const p = push[i], dx = x + p[0] - mouse.x, dy = y + p[1] - scrollY - mouse.y, d = Math.hypot(dx, dy) || 1;
		// A finger hides more than a pointer does, so it reaches further.
		const reach = noHover.matches ? 90 : Math.min(120, w * .1);
		if (mouse.on && d < reach) {
			const f = (1 - d / reach) * 3.2;
			p[2] += dx / d * f;
			p[3] += dy / d * f;
		}
		p[2] = (p[2] - p[0] * .06) * .84;
		p[3] = (p[3] - p[1] * .06) * .84;
		p[0] += p[2];
		p[1] += p[3];
	}

	// While the dots are loose, the orange one comes to the pointer. On the shelf it rolls to the project being looked at.
	function come(step: Step, x: number, y: number, much: number) {
		const { b } = step, mx = mouse.x, my = mouse.y + scrollY, m = 40;
		const near = mouse.on && mx > b.x - m && mx < b.x + b.w + m && my > b.y - m && my < b.y + b.h + m;
		let to = near ? [(mx - x) * much, (my - y) * much] : [0, 0];
		if (step.live === 'hop') to = [hovered ? (hovered.left + hovered.right) / 2 - x : 0, 0];
		you[0] += (to[0] - you[0]) * .12;
		you[1] += (to[1] - you[1]) * .12;
	}

	const disc = (x: number, y: number, r: number) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); };

	function drawStill() {
		for (const s of steps.slice(0, 6)) {
			ctx.fillStyle = ink;
			ctx.beginPath();
			for (let i = 1; i < COUNT; i++) { const [x, y, r] = place(s, i, 0); disc(x, y - scrollY, r); }
			ctx.fill();
			const [x, y, r] = place(s, 0, 0);
			ctx.fillStyle = accent;
			ctx.beginPath();
			disc(x, y - scrollY, r);
			ctx.fill();
		}
		game.arrive(true);
	}

	function draw(now: number) {
		requestAnimationFrame(draw);
		ctx.clearRect(0, 0, w, h);
		if (still.matches) return drawStill();

		const c = scrollY + h / 2;
		let k = 0;
		while (k < steps.length - 2 && c > steps[k + 1].at) k++;
		const a = steps[k], b = steps[k + 1];
		// Hold each figure for a while before and after its turn.
		const from = a.leave ?? a.at, t = clamp(((c - from) / (b.at - from) - .16) / .68);
		aim();
		roll(c);

		let first: Dot = [0, 0, 0], ended = false;
		ctx.fillStyle = ink;
		ctx.beginPath();
		for (let i = COUNT - 1; i >= 0; i--) {
			// The house is built from the ground up. Everything else moves in loose order.
			const wait = b.live === 'stand' && i ? 1 - b.pts[i][1] : late[i];
			const p = smooth(clamp(t * 1.5 - wait * .5));
			let x, y, r;
			if (p === 0) [x, y, r] = place(a, i, now);
			else if (p === 1) [x, y, r] = place(b, i, now);
			else {
				const from = place(a, i, now), to = place(b, i, now);
				// The last drop falls like a ball, everything else glides.
				const fall = a.stop && !i ? p * p : p;
				x = mix(from[0], to[0], p);
				y = mix(from[1], to[1], fall);
				r = mix(from[2], to[2], p);
			}
			if (!b.stop || k < 5) {
				if (i) {
					shove(i, x, y);
					x += push[i][0];
					y += push[i][1];
				} else {
					come(p < .5 ? a : b, x, y, (a.live === 'drift' ? 1 - p : 0) + (b.live === 'drift' ? p : 0));
					x += you[0];
					y += you[1];
				}
			}
			if (i) { if (r > .2) disc(x, y - scrollY, r); }
			else {
				first = [x, y, r];
				ended = p === 1;
			}
		}
		ctx.fill();

		const landed = k === 5 && ended;
		game.arrive(landed);
		if (landed) return;
		ctx.fillStyle = first[1] > footTop ? '#121211' : accent;
		ctx.beginPath();
		disc(first[0], first[1] - scrollY, first[2]);
		ctx.fill();
	}

	addEventListener('pointermove', e => { if (e.pointerType === 'mouse') Object.assign(mouse, { x: e.clientX, y: e.clientY, on: true }); });
	document.documentElement.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') mouse.on = false; });
	// Touch events keep coming while the page scrolls, pointer events do not.
	let leave: ReturnType<typeof setTimeout>;
	const finger = (e: TouchEvent) => {
		if ((e.target as Element).closest('#game')) return;
		const { clientX, clientY } = e.touches[0];
		Object.assign(mouse, { x: clientX, y: clientY, on: true });
		clearTimeout(leave);
	};
	const lift = () => {
		clearTimeout(leave);
		leave = setTimeout(() => { mouse.on = false; }, 1800);
	};
	addEventListener('touchstart', finger, { passive: true });
	addEventListener('touchmove', finger, { passive: true });
	addEventListener('touchend', lift);
	addEventListener('touchcancel', lift);
	// A tap or click sends a ripple through the dots.
	addEventListener('pointerdown', e => {
		if ((e.target as Element).closest('a, button, #game')) return;
		const c = scrollY + h / 2, s = steps.slice(0, 5).reduce((m, x) => Math.abs(x.at - c) < Math.abs(m.at - c) ? x : m);
		for (let i = 0; i < COUNT; i++) {
			const [x, y] = place(s, i, performance.now()), dx = x - e.clientX, dy = y - scrollY - e.clientY, d = Math.hypot(dx, dy) || 1;
			const f = 22 * Math.exp(-d / 160);
			push[i][2] += dx / d * f;
			push[i][3] += dy / d * f;
		}
	});
	for (const tile of document.querySelectorAll('.tiles a')) {
		const on = () => { hovered = touched = tile.getBoundingClientRect(); }, off = () => { hovered = touched = null; };
		tile.addEventListener('pointerenter', on);
		tile.addEventListener('pointerleave', off);
		tile.addEventListener('focus', on);
		tile.addEventListener('blur', off);
	}

	new ResizeObserver(measure).observe(document.body);
	addEventListener('resize', measure);
	dark.addEventListener('change', measure);
	measure();
	requestAnimationFrame(draw);
}
