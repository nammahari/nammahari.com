import { blocks, esc, lang } from '../shared/text.ts';
import type { Home, Part, Post, Project } from '../shared/types.ts';

// A post as a page shows it. It has no date until it is live.
export type Shown = { live: Post; published_at: string | null };
export type LivePost = { id: string; slug: string; live: Post; published_at: string };
type Page = { title: string; description?: string; here?: string; body: string; email: string; dots?: boolean };

const day = (iso: string, month: 'short' | 'long') => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month, year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(iso));
const link = (href: string, words: string, here = false) => `<a href="${href}"${here ? ' aria-current="page"' : ''}>${words}</a>`;

// Counts visits on the live site. Previews in /admin leave it out.
export const UMAMI = '<script defer src="https://cloud.umami.is/script.js" data-website-id="1bf609bc-bd78-4707-990d-e5fb30f6de28" data-domains="nammahari.com"></script>';

function page({ title, description = '', here = '', body, email, dots }: Page) {
	return `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>${esc(title)}</title>
	<meta name="description" content="${esc(description)}">
	<meta property="og:title" content="${esc(title)}">
	<meta property="og:description" content="${esc(description)}">
	<link rel="preload" href="/fonts/Geist-Medium.ttf" as="font" type="font/ttf" crossorigin>
	<link rel="alternate" type="application/rss+xml" title="Hari" href="/feed.xml">
	<link rel="icon" href="/img/dot.svg">
	<link rel="stylesheet" href="/style.css">
	<script type="module" src="/site.js"></script>
	${UMAMI}
</head>
<body>
	<a class="skip" href="#main">Skip to content</a>
	${dots ? '<canvas id="dots" aria-hidden="true"></canvas>' : ''}
	<header class="top${here ? ' inside' : ''}">
		<a class="name" href="/">nammahari</a>
		<nav aria-label="Main">
			${link('/writing', 'Writing', here === 'writing')}
			${link('/#work', 'Projects')}
			${link('#game', 'Say hi')}
		</nav>
	</header>
	<main id="main">
${body}
	</main>
	<footer class="end">
		<div class="game" id="game">
			<div class="say">
				<p class="big">Doing something good? I’d love to hear about it.</p>
				<div class="links">
					<a class="button" href="mailto:${esc(email)}">Say hi</a>
					<a href="https://github.com/nammahari">GitHub</a>
					<a href="/feed.xml">RSS</a>
				</div>
			</div>
			<p class="note" role="status">Tap the dot</p>
			<div class="word" aria-hidden="true">nammahari</div>
			<button id="ball" type="button"><span class="sr">Play: pass the ball to all nine letters. Press the keys 1 to 9 to bounce it, Escape to stop.</span></button>
		</div>
	</footer>
</body>
</html>`;
}

export function home(h: Home) {
	const step = (id: string, tag: 'h1' | 'h2', s: Part & { you?: string }, first = false) => `<section class="step${first ? ' first' : ''}">
		<div>
			<${tag}>${esc(s.title)}</${tag}>
			${s.text ? `<p class="big">${esc(s.text)}</p>` : ''}
			${s.you ? `<p class="big you">${esc(s.you)}</p>` : ''}
		</div>
		<div class="stage" id="${id}"></div>
	</section>`;
	const tile = (p: Project) => `<li><a href="${esc(p.url)}"><span class="pic"><img src="${esc(p.image)}" alt="" loading="lazy"></span><strong>${esc(p.name)}</strong><small>${esc(p.text)}</small></a></li>`;
	// The orange dot is the full stop of the last line.
	const words = h.turn.replace(/\.$/, '').split(' '), last = words.pop() ?? '';
	return page({
		title: 'Hari', description: h.hello.text, email: h.email, dots: true,
		body: `${step('hello', 'h1', h.hello, true)}
	${step('people', 'h2', h.people)}
	${step('idea', 'h2', h.idea)}
	<section class="work" id="work">
		<h2 class="big">${esc(h.built)}</h2>
		<div class="shelf" id="shelf"></div>
		<ul class="tiles">${h.projects.map(tile).join('')}</ul>
	</section>
	${step('home', 'h2', h.good)}
	<section class="turn">
		<h2>${esc(words.join(' '))} <span class="end-word">${esc(last)}<span class="stop" id="stop"></span></span></h2>
	</section>`,
	});
}

export function writing(posts: LivePost[], email: string) {
	const row = (p: LivePost) => `<li><a href="/writing/${encodeURIComponent(p.slug)}"><span${lang(p.live.title)}>${esc(p.live.title)}</span><time datetime="${p.published_at}">${day(p.published_at, 'short')}</time></a></li>`;
	return page({
		title: 'Writing, Hari', here: 'writing', email,
		body: `<div class="plain">
		<h1>Writing</h1>
		${posts.length ? `<ul class="posts">${posts.map(row).join('')}</ul>` : '<p class="big">Nothing here yet.</p>'}
	</div>`,
	});
}

export function post(p: Shown, email: string) {
	return page({
		title: p.live.title, description: p.live.summary, here: 'writing', email,
		body: `<article class="post">
		<h1${lang(p.live.title)}>${esc(p.live.title)}</h1>
		<p class="when">${p.published_at ? `<time datetime="${p.published_at}">${day(p.published_at, 'long')}</time>` : 'Not live yet'}</p>
		<div class="text">
			${blocks(p.live.blocks)}
			<p class="reply"><a href="mailto:${esc(email)}?subject=${encodeURIComponent(p.live.title)}">Reply by email</a></p>
		</div>
	</article>`,
	});
}

export const missing = (email: string) => page({
	title: 'This page isn’t here', here: 'none', email,
	body: `<div class="plain"><h1>This page isn’t here.</h1><p class="big ways"><a href="/">Go home</a><a href="/writing">Read the writing</a></p></div>`,
});

export function feed(posts: LivePost[], origin: string) {
	const item = (p: LivePost) => {
		const url = `${origin}/writing/${encodeURIComponent(p.slug)}`;
		const html = blocks(p.live.blocks).replace(/(src|href)="\//g, `$1="${origin}/`);
		return `<item><title>${esc(p.live.title)}</title><link>${url}</link><guid isPermaLink="false">${p.id}</guid><pubDate>${new Date(p.published_at).toUTCString()}</pubDate><description>${esc(html)}</description></item>`;
	};
	// Control characters are not allowed in XML, even escaped.
	return `<?xml version="1.0" encoding="utf-8"?>\n<rss version="2.0"><channel><title>Hari</title><link>${origin}/</link><description>Writing by Hari</description>${posts.map(item).join('')}</channel></rss>`.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
}

export const shut = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not allowed</title><link rel="stylesheet" href="/style.css"><main class="plain"><h1>This part is only for Hari.</h1><p class="big ways"><a href="/">Go home</a></p></main></html>`;

export const admin = `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>nammahari admin</title>
	<link rel="icon" href="/img/dot.svg">
	<link rel="stylesheet" href="/style.css">
	<link rel="stylesheet" href="/admin/admin.css">
	<script type="module" src="/admin/admin.js"></script>
</head>
<body class="admin">
	<nav class="side" id="side" aria-label="Pages and posts"></nav>
	<main class="sheet">
		<div class="bar">
			<button class="open icon" id="open" aria-label="Pages and posts" aria-expanded="false"><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
			<p id="status" role="status"></p>
			<div id="actions"></div>
		</div>
		<div id="editor"></div>
	</main>
	<div id="float"></div>
	<div class="tools" id="tools" role="toolbar" aria-label="Add to post"></div>
	<noscript>The editor needs JavaScript.</noscript>
</body>
</html>`;
