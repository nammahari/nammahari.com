-- A doc is a post, or the home page. `draft` is what the editor holds, `live` is what visitors see,
-- `previous` is what was live before the last publish, so publishing can be undone.
CREATE TABLE docs (
	id TEXT PRIMARY KEY,
	kind TEXT NOT NULL DEFAULT 'post',
	slug TEXT UNIQUE,
	draft TEXT NOT NULL,
	live TEXT,
	previous TEXT,
	version INTEGER NOT NULL DEFAULT 1,
	published_at TEXT,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);
CREATE INDEX docs_published ON docs (kind, published_at);
