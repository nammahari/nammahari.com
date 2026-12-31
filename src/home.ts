import type { Home } from '../shared/types.ts';

// What the home page says until it is edited in /admin.
export const HOME: Home = {
	hello: { title: 'Hi, I’m Hari.', text: 'I like it when people and technology do some good together.', you: 'The orange dot is you. Come along.' },
	people: { title: 'It starts with people.', text: 'I’ve helped run events, big and small. Put a few curious people in a room and something always happens.' },
	idea: { title: 'Then somebody has an idea.', text: 'And I help build it. Mostly small things, free and open, so anyone can use them or take them apart.' },
	built: 'A few that got built',
	projects: [
		{ name: 'Yaarupa', text: 'A party game. You know who everyone is, except yourself.', url: 'https://yaarupa.com', image: '/img/yaarupa.jpg' },
		{ name: 'tamilnadu.tech', text: 'Tech meetups across Tamil Nadu, on one page. Made with Justin.', url: 'https://tamilnadu.tech', image: '/img/tamilnadu.jpg' },
		{ name: 'Tamil computing wiki', text: 'Tamil fonts, dictionaries and tools.', url: 'https://wiki.tamilnadu.tech', image: '/img/wiki.svg' },
		{ name: 'podu.pics', text: 'Turn a picture into a link. Made with Justin.', url: 'https://podu.pics', image: '/img/podu.jpg' },
		{ name: 'polambal', text: 'A wall for rants and advice. No login, no real name.', url: 'https://polambal.com', image: '/img/polambal.jpg' },
		{ name: 'vaazhthukal', text: 'Good words from strangers. Read one, share it, or write one.', url: 'https://vaazhthukal.com', image: '/img/vaazhthukal.jpg' },
	],
	good: { title: 'The best ones look after someone.', text: 'People, a neighbourhood, the land we live on. That’s the work I like best.' },
	turn: 'And now it’s your turn.',
	email: 'hari@mahathaan.com',
};
