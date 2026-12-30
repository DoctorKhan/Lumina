import assert from 'node:assert/strict';
import test from 'node:test';
import { mapPositions } from '../src/reloadPosition.ts';

const lines = (...items) => items.join('\n');
const doc = lines('# Title', '', 'Alpha paragraph here.', '', 'Beta paragraph there.', '', 'Gamma closes it all.');

test('lines added or removed above move the place along with its text', () => {
    const longer = lines('# Title', '', 'New one.', '', 'New two.', '', ...doc.split('\n').slice(2));
    assert.equal(mapPositions(doc, longer).line(4.6), 8.6);
    assert.ok(Math.abs(mapPositions(longer, doc).line(8.6) - 4.6) < 1e-9);
    assert.equal(mapPositions(doc, doc).line(4.6), 4.6);
});

test('separate changes above and below do not disturb the text between', () => {
    const after = doc.replace('# Title', '# Title\n\nIntro.').replace('Gamma closes', 'Delta ends');
    const at = doc.indexOf('paragraph there');
    assert.equal(mapPositions(doc, after).offset(at), after.indexOf('paragraph there'));
});

test('a rewritten line maps to the line most like it', () => {
    const after = doc.replace('Beta paragraph there.', 'Something else entirely.\n\nThe beta paragraph is there now.');
    assert.equal(mapPositions(doc, after).line(4), 6);
});

test('a moved line is followed, a deleted one stays near where it was', () => {
    const moved = lines('# Title', '', 'Beta paragraph there.', '', 'Gamma closes it all.', '', 'Alpha paragraph here.');
    assert.equal(mapPositions(doc, moved).line(2), 6);
    const deleted = lines('# Title', '', 'Alpha paragraph here.', '', 'Gamma closes it all.');
    const line = mapPositions(doc, deleted).line(4);
    assert.ok(line >= 3 && line <= 4, String(line));
});

test('a selection the assistant rewrote covers the new wording', () => {
    const after = doc.replace('Beta paragraph', 'Second, much longer paragraph');
    const from = doc.indexOf('Beta');
    const map = mapPositions(doc, after);
    const picked = after.slice(map.offset(from, 'start'), map.offset(from + 'Beta paragraph'.length, 'end'));
    assert.equal(picked, 'Second, much longer paragraph');
});

test('positions stay inside the document, even an emptied one', () => {
    for (const after of ['', 'x', doc + '\nmore']) {
        const map = mapPositions(doc, after);
        for (const offset of [0, 9, doc.length, doc.length + 50]) {
            const mapped = map.offset(offset, 'end');
            assert.ok(mapped >= 0 && mapped <= after.length, `${offset} -> ${mapped}`);
        }
        assert.ok(map.line(6.5) <= after.split('\n').length);
    }
});

test('a long, heavily changed document maps quickly', () => {
    const before = Array.from({ length: 8000 }, (_, i) => `Line number ${i} of the book`).join('\n');
    const after = before.replace(/book/g, 'novel');
    const start = performance.now();
    assert.equal(mapPositions(before, after).line(4000), 4000);
    assert.ok(performance.now() - start < 1000);
});
