import assert from 'node:assert/strict';
import test from 'node:test';
import { anchorAt, findPlace, locateAnchor, savePlace } from '../src/readingPlaces.ts';

function memoryStore() {
    const items = new Map();
    return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
}
const book = Array.from({ length: 60 }, (_, i) => (i % 2 ? '' : `Paragraph number ${i} here.`));
const placeAt = (lines, line, column = 0) => ({
    preview: anchorAt(lines, line),
    source: anchorAt(lines, line),
    caret: { ...anchorAt(lines, line), column }
});

test('an unchanged file opens exactly where it was', () => {
    const store = memoryStore();
    savePlace(store, '/a.md', placeAt(book, 20.4, 5));
    const text = book.join('\n');
    const found = findPlace(store, '/a.md', text);
    assert.equal(found.previewLine, 20.4);
    assert.equal(found.sourceLine, 20.4);
    assert.equal(found.caret, text.indexOf('Paragraph number 20') + 5);
    assert.equal(findPlace(store, '/b.md', text), null);
});

test('a file changed while closed is found by its text', () => {
    const anchor = anchorAt(book, 20.4);
    assert.equal(locateAnchor(['New intro line.', '', ...book], anchor), 22.4);
    const reworded = ['New intro line.', '', ...book];
    reworded[22] = 'Completely rewritten.';
    assert.equal(locateAnchor(reworded, anchor), 22);
    assert.equal(locateAnchor(['Only this.'], anchor), 0);
});

test('of several equal lines the nearest one wins', () => {
    const lines = ['same old words', 'a b', 'same old words', 'c d', 'same old words'];
    assert.equal(locateAnchor(lines, anchorAt(lines, 2)), 2);
});

test('damaged or full storage never breaks opening a file', () => {
    const bad = { getItem: () => '{oops', setItem: () => { throw new Error('quota'); } };
    assert.equal(findPlace(bad, '/a.md', 'text'), null);
    assert.doesNotThrow(() => savePlace(bad, '/a.md', placeAt(book, 2)));
});

test('only the most recent files are kept', () => {
    const store = memoryStore();
    for (let i = 0; i < 205; i += 1) savePlace(store, `/${i}.md`, placeAt(book, 2));
    assert.equal(findPlace(store, '/0.md', book.join('\n')), null);
    assert.ok(findPlace(store, '/204.md', book.join('\n')));
});
