import { test } from 'node:test';
import assert from 'node:assert/strict';
import { marked } from 'marked';
import { blockLines, toSourceLines } from '../src/previewBlocks.ts';
import {
    blockSourceRange, editableBlock, editedSource, rebaseRange, sourceOffsetForRendered
} from '../src/previewEdit.ts';
import { splitYamlFrontmatter } from '../src/previewFrontmatter.js';
import {
    extractMathForMarkdown, normalizeEscapedLatexDelimiters, normalizeMathBlocks
} from '../src/previewMath.js';

// The source of every block, found the way the app does it.
function blockSources(source) {
    const { metadata, body } = splitYamlFrontmatter(source);
    const { markdown, math } = extractMathForMarkdown(normalizeEscapedLatexDelimiters(normalizeMathBlocks(body)));
    const tokens = marked.lexer(markdown);
    const firstLine = metadata ? source.slice(0, source.length - body.length).split('\n').length - 1 : 0;
    return toSourceLines(blockLines(tokens, 0, math), body, firstLine)
        .filter((_, index) => tokens[index].type !== 'space')
        .map((lines) => {
            const { from, to } = blockSourceRange(source, lines);
            return source.slice(from, to);
        });
}

test('each block maps to exactly its own source', () => {
    const blocks = [
        '# Title', 'Plain text\nthat wraps.', '\\[ x^2 \\]', 'After one-line math.', '\\[\nx\n+ y\n\\]',
        'With \\(a_1\\) inline and \\$5.', '[\n\\frac{1}{2}\n]', '$$\na\n$$', '- one\n- two',
        '```js\nlet a;\n```', 'Setext\n===', 'Last one.'
    ];
    for (const head of ['', '---\ntitle: T\n---\n', '---\ntitle: T\n---\n\n']) {
        for (const tail of ['', '\n', '\n\n\n']) {
            assert.deepEqual(blockSources(head + blocks.join('\n\n') + tail), blocks);
        }
    }
    assert.deepEqual(blockSources('# A\ntext\n- item'), ['# A', 'text', '- item']);
});

test('only paragraphs and headings are editable, and headings keep their markers', () => {
    assert.equal(editableBlock('Some **bold** text').content, 'Some **bold** text');
    assert.deepEqual(editableBlock('## Title ##'), { kind: 'heading', prefix: '## ', content: 'Title', suffix: ' ##' });
    assert.deepEqual(editableBlock('Title\n---'), { kind: 'heading', prefix: '', content: 'Title', suffix: '\n---' });
    for (const text of ['- item', '```\ncode\n```', '| a |\n| - |\n| b |', '> quote', '<div>x</div>', '---', 'a\n\nb', '']) {
        assert.equal(editableBlock(text), null, text);
    }
});

test('an edit is written back with everything else intact', () => {
    const heading = editableBlock('## Old ##');
    assert.equal(editedSource(heading, 'New'), '## New ##');
    assert.equal(editedSource(heading, 'New\npasted'), '## New pasted ##');
    assert.equal(editedSource(heading, ' '), '');
    const paragraph = editableBlock('one\ntwo  ');
    assert.equal(editedSource(paragraph, 'one\ntwo  '), 'one\ntwo  ');
    assert.equal(editedSource(paragraph, 'one\nthree\n'), 'one\nthree');
});

test('changes elsewhere move the block; changes to it are a conflict', () => {
    const before = 'first\n\nblock\n\nlast';
    const range = { from: 7, to: 12 };
    const rebased = (after) => {
        const next = rebaseRange(before, after, range);
        return next && after.slice(next.from, next.to);
    };
    assert.equal(rebased(before), 'block');
    assert.equal(rebased('first, longer\n\nblock\n\nlast'), 'block');
    assert.equal(rebased('first\n\nblock\n\nnew last'), 'block');
    for (const after of ['first\n\nblocks\n\nlast', 'first\n\nmy block\n\nlast', 'first\n\nlast', 'other', '']) {
        assert.equal(rebased(after), null, after);
    }
});

test('a click in rendered text lands on the same place in the source', () => {
    const at = (rendered, word, source) => {
        const offset = sourceOffsetForRendered(rendered, rendered.indexOf(word), source);
        return offset === null ? null : source.slice(offset);
    };
    assert.equal(at('plain text', 'text', 'plain text'), 'text');
    assert.equal(at('some bold text', 'text', 'some **bold** text'), '** text');
    assert.equal(at('one\ntwo\n', 'two', '- one\n- two'), '- two');
    assert.equal(at('rendered ∑ sum', 'sum', 'no such symbol'), null);
});
