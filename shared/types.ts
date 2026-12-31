// The shapes the server stores and the editor edits.

export type Project = { name: string; text: string; url: string; image: string };

export type TextBlock = { type: 'p' | 'h' | 'li' | 'code'; text: string };
export type PhotoBlock = { type: 'photo'; src: string; alt: string; w: number; h: number };
export type ProjectBlock = { type: 'project' } & Project;
export type Block = TextBlock | PhotoBlock | ProjectBlock;

export type Post = { title: string; summary: string; blocks: Block[] };

export type Part = { title: string; text: string };
export type Home = {
	hello: Part & { you: string };
	people: Part;
	idea: Part;
	built: string;
	projects: Project[];
	good: Part;
	turn: string;
	email: string;
};

// `live` is what visitors see, `previous` is what the last publish replaced.
type Saved<Kind, Content> = {
	id: string;
	kind: Kind;
	slug: string | null;
	version: number;
	published_at: string | null;
	draft: Content;
	live: Content | null;
	previous: Content | null;
};
export type PostDoc = Saved<'post', Post>;
export type HomeDoc = Saved<'home', Home>;
export type Doc = PostDoc | HomeDoc;

export type ListItem = { id: string; slug: string | null; title: string; live: number };
export type Action = 'publish' | 'undo' | 'unpublish' | 'discard' | 'delete' | 'restore';
