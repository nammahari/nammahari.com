import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blocks, inline, plain, slugify } from '../shared/text.ts';
import { cleanPost, problem } from '../src/clean.ts';

test('marks', () => {
	assert.equal(inline('a **b** *c* `d`'), 'a <strong>b</strong> <em>c</em> <code>d</code>');
	assert.equal(inline('***a***'), '<strong><em>a</em></strong>');
	assert.equal(inline('*a **b** c*'), '<em>a <strong>b</strong> c</em>');
	assert.equal(inline('[ok](https://a.in/x?a=1&b=2)'), '<a href="https://a.in/x?a=1&amp;b=2">ok</a>');
	assert.equal(inline('one\ntwo'), 'one<br>two');
});

test('typed symbols stay as typed', () => {
	for (const s of ['2*3*4', '**not bold**', '[x](y)', 'a \\ b', '`tick`']) assert.equal(inline(plain(s)), s);
});

test('nothing unsafe gets through', () => {
	assert.equal(inline('[x](javascript:alert)'), 'x');
	assert.equal(inline('<img src=x onerror=1>'), '&lt;img src=x onerror=1&gt;');
	assert.doesNotMatch(blocks([{ type: 'code', text: '</code><script>' }]), /<script>/);
	const p = cleanPost({ title: 1, blocks: [{ type: 'photo', src: 'https://evil/x.png' }, { type: 'script' }, null, { type: 'project', url: 'javascript:1' }] });
	assert.deepEqual(p, { title: '', summary: '', blocks: [{ type: 'project', name: '', text: '', url: '', image: '' }] });
});

test('lists are grouped', () => assert.equal(blocks([{ type: 'li', text: 'a' }, { type: 'li', text: 'b' }, { type: 'p', text: 'c' }]), '<ul><li>a</li><li>b</li></ul><p>c</p>'));

test('addresses', () => {
	assert.equal(slugify('How to start a small event!'), 'how-to-start-a-small-event');
	assert.equal(slugify('தமிழுக்கு ஏன்?'), 'தமிழுக்கு-ஏன்');
});

test('an empty post cannot go live', () => {
	assert.equal(problem({ kind: 'post', draft: cleanPost({}) })?.field, 'title');
	assert.equal(problem({ kind: 'post', draft: cleanPost({ title: 'x' }) })?.field, 'body');
});
