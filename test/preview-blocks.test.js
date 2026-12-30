import { test } from 'node:test';
import assert from 'node:assert/strict';
import { marked } from 'marked';
import { blockIndexForLine, blockLines, relexProse, renderBlocks } from '../src/previewBlocks.ts';
import { nextMatchIndex, previewTargetForMatch, previousMatchIndex } from '../src/findMatches.ts';
import { replacedSpan } from '../src/textDiff.ts';

const BOOK = [
    '<!-- source: 01.md -->', '# Chapter 1', 'Anna met *Robin* there.\nRobin smiled.', '---',
    '<!-- source: 02.md -->', '# Chapter 2', 'Robin left.', '- one\n- two', '```\n# code\n```',
    '| a | b |\n| - | - |\n| 1 | 2 |', '> quote', 'The end.'
].join('\n\n');

test('rendering block by block gives the same HTML as marked.parse', () => {
    const html = renderBlocks(marked.lexer(BOOK));
    assert.equal(html.replace(/ data-lumina-block="\d+"/g, ''), marked.parse(BOOK));
});

test('each block maps to its own source lines, past comments that render nothing', () => {
    const tokens = marked.lexer(BOOK);
    const lines = blockLines(tokens);
    const source = BOOK.split('\n');
    for (const [text, type] of [['# Chapter 2', 'heading'], ['Robin left.', 'paragraph'], ['The end.', 'paragraph'], ['Robin smiled.', 'paragraph']]) {
        const line = source.indexOf(text);
        const token = tokens[blockIndexForLine(lines, line)];
        assert.equal(token.type, type);
        assert.ok(token.raw.includes(text), `${text} -> ${token.raw}`);
    }
});

test('math placeholders count the lines of the math they stand for', () => {
    const tokens = marked.lexer('LUMINAMATHPLACEHOLDER0X\n\nafter');
    assert.equal(blockLines(tokens, 0, ['$$\na\nb\n$$']).at(-1).start, 5);
});

test('re-lexing around an edit matches lexing the whole document', () => {
    const inserts = ['x', '\n', '\n\n', '# ', '- ', '```', '    ', '---', '===', '<div>', '> ', '|', '<!--'];
    const prose = Array.from({ length: 8 }, (_, i) => `Paragraph ${i}\nwraps here.`).join('\n\n');
    let fast = 0;
    for (const source of [BOOK, prose, `- item\n\n${prose}`, `${prose}\n\n- item`]) {
        const tokens = marked.lexer(source);
        for (let at = 0; at <= source.length; at += 1) {
            const edits = inserts.map((text) => source.slice(0, at) + text + source.slice(at));
            edits.push(source.slice(0, at) + source.slice(at + 1), source.slice(0, at) + source.slice(at + 9));
            for (const after of edits) {
                const relexed = relexProse(tokens, source, after);
                if (!relexed) continue;
                fast += 1;
                assert.deepEqual(
                    relexed.map(({ type, raw }) => [type, raw]),
                    marked.lexer(after).map(({ type, raw }) => [type, raw]),
                    JSON.stringify(after)
                );
            }
        }
    }
    assert.ok(fast > 1000, `the fast path should handle most prose edits (${fast})`);
});

test('next and previous match step from the selection without skipping', () => {
    const matches = [{ start: 5, end: 8 }, { start: 10, end: 13 }, { start: 20, end: 23 }];
    assert.equal(nextMatchIndex(matches, 0, 0), 0);
    assert.equal(nextMatchIndex(matches, 5, 5), 0);
    assert.equal(nextMatchIndex(matches, 5, 8), 1);
    assert.equal(nextMatchIndex(matches, 20, 23), -1);
    assert.equal(previousMatchIndex(matches, 10), 0);
    assert.equal(previousMatchIndex(matches, 5), -1);
});

test('a source match resolves to its block and position within it', () => {
    const lines = blockLines(marked.lexer(BOOK));
    const lineAt = (offset) => BOOK.slice(0, offset).split('\n').length - 1;
    const matches = [...BOOK.matchAll(/Robin/g)].map((m) => ({ start: m.index, end: m.index + 5 }));
    const targets = matches.map((_, index) => previewTargetForMatch(matches, index, lines, lineAt));
    assert.deepEqual(targets.map((target) => target.ordinal), [0, 1, 0]);
    assert.equal(targets[0].block, targets[1].block);
    assert.notEqual(targets[1].block, targets[2].block);
});

test('replacedSpan finds the smallest change', () => {
    assert.equal(replacedSpan('same', 'same'), null);
    assert.deepEqual(replacedSpan('aaa', 'aaaa'), { from: 3, to: 3, insert: 'a' });
    assert.deepEqual(replacedSpan('one two', 'one 2'), { from: 4, to: 7, insert: '2' });
});

test('Pandoc print directives render without shifting or rewriting source blocks', () => {
    const source = ['\\thispagestyle{plain}', '\\begin{center}\n\\large\\bfseries Abstract\n\\end{center}',
        'Two people', '\\Needspace{8\\baselineskip}', '\\newpage',
        '\\linespread{1.0}\\selectfont\n\\setlength{\\leftskip}{1.5em}\n\\noindent\\hspace*{-1.5em}Anderson, *Journal*'].join('\n\n');
    const tokens = marked.lexer(source);
    const html = renderBlocks(tokens);
    assert.match(html, /<h2 [^>]*class="print-center">Abstract<\/h2>/);
    assert.match(html, /Anderson, <em>Journal<\/em>/);
    assert.doesNotMatch(html, /\\/);
    assert.equal(tokens.map(t => t.raw).join(''), source);
    assert.equal(blockLines(tokens)[tokens.findIndex(t => t.raw === 'Two people')].start, 6);
});

test('print commands stay literal inside examples and incomplete environments', () => {
    const source = ['~~~tex\n\\newpage\n~~~', '\\begin{center}\nDraft', 'Example: \\newpage'].join('\n\n');
    const html = renderBlocks(marked.lexer(source));
    assert.equal(html.replace(/ data-lumina-block="\d+"/g, ''), marked.parse(source));
});

test('inline TeX identifiers use code styling only in prose', () => {
    const html = renderBlocks(marked.lexer('The \\texttt{GapContrast} checks & ' + '`\\texttt{literal}`'));
    assert.match(html, /<code>GapContrast<\/code> checks &amp; <code>\\texttt\{literal\}<\/code>/);
});
