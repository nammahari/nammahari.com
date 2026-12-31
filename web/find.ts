// Finds a part of the page that has to be there, and checks it is the kind of element we expect.
export function find<T extends Element>(selector: string, kind: new () => T, within: ParentNode = document): T {
	const el = within.querySelector(selector);
	if (!(el instanceof kind)) throw new Error(`The page has no ${selector}.`);
	return el;
}
