import assert from 'node:assert/strict';
import test from 'node:test';
import { FORMULA, sourceRangeForRendered } from '../src/previewSelection.ts';

/** The source behind `selected`, the way the preview shows it in `rendered`. */
function pick(source, rendered, selected) {
    const squash = (text) => text.replace(/\s/g, '');
    const from = squash(rendered).indexOf(squash(selected));
    assert.notEqual(from, -1);
    const range = sourceRangeForRendered(source, squash(rendered), from, from + squash(selected).length);
    return range && source.slice(range.from, range.to);
}

test('plain and formatted text map to exactly the selected source', () => {
    assert.equal(pick('One two three.', 'One two three.', 'two'), 'two');
    assert.equal(pick('A **bold** and `code` end', 'A bold and code end', 'bold and code'), 'bold** and `code');
    assert.equal(pick('## A heading here', 'A heading here', 'heading'), 'heading');
    assert.equal(pick('It\\* is starred', 'It* is starred', '* is'), '* is');
});

test('a link address is never mistaken for the text after it', () => {
    const source = 'See [x](http://example.com/and-more) and more.';
    assert.equal(pick(source, 'See x and more.', 'and more'), 'and more');
});

test('the later of two equal phrases is the one selected', () => {
    const source = 'the *cat* saw the cat';
    const range = sourceRangeForRendered(source, 'thecatsawthecat', 12, 15);
    assert.deepEqual(range, { from: source.lastIndexOf('cat'), to: source.length });
});

test('lists, tables and code blocks', () => {
    assert.equal(pick('- one\n  - two words\n  - three\n- four', 'one two words three four', 'words three'), 'words\n  - three');
    assert.equal(pick('| A | B |\n|---|---|\n| c1 | d1 |', 'A B c1 d1', 'c1'), 'c1');
    assert.equal(pick('```js\nconst js = 1;\nrun(js);\n```', 'const js = 1; run(js);', 'run'), 'run');
});

test('formulas are selected whole, with the text around them exact', () => {
    const source = 'Let $x^2 + y$ be big and \\(z_1\\) be small.';
    const rendered = `Let ${FORMULA} be big and ${FORMULA} be small.`;
    assert.equal(pick(source, rendered, `Let ${FORMULA}`), 'Let $x^2 + y$');
    assert.equal(pick(source, rendered, 'big and'), 'big and');
    assert.equal(pick(source, rendered, `${FORMULA} be small`), '\\(z_1\\) be small');
});

test('selecting everything takes the block, markup included', () => {
    assert.equal(pick('## Title', 'Title', 'Title'), '## Title');
});

test('text that does not line up with the source gives null, not a guess', () => {
    assert.equal(sourceRangeForRendered('abc XYZ def', 'abcQQQdef', 3, 6), null);
    assert.equal(sourceRangeForRendered('abc', 'abc', 1, 1), null);
});
