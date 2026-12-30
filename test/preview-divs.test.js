import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marked } from 'marked';
import { blockLines, relexProse, renderBlocks } from '../src/previewBlocks.ts';
import { blockStyles, isDivFence, lexBlocks, parseDivFence } from '../src/previewDivs.ts';
import { fileUrl } from '../src/previewImages.ts';

const DOC = [
    'Before.', '', '::: {.print-only}', '### A Wheel', '', 'Printed.', '', '![wheel](a.svg)', ':::', '',
    '::: {.audio-only}', 'Spoken.', '- one', ':::', '', '| a |', '| - |', '| b |', ':::', '', '> quote', '::: {.center}',
    'Middle [link].', ':::', '', '```', '::: {.audio-only}', '```', '', '[link]: http://x.y', 'After.'
].join('\n');

test('fences never render, and nothing else is lost', () => {
    const tokens = lexBlocks(DOC);
    assert.equal(tokens.map(({ raw }) => raw).join(''), DOC);
    const html = renderBlocks(tokens);
    assert.equal(html.match(/:::/g).length, 1, 'only the one in the code block');
    for (const text of ['A Wheel</h3>', 'Printed.', '<img', '<td>b</td>', 'href="http://x.y"', 'After.']) {
        assert.ok(html.includes(text), text);
    }
});

test('blocks inside a div keep their own source lines', () => {
    const tokens = lexBlocks(DOC);
    const lines = blockLines(tokens);
    const source = DOC.split('\n');
    for (const type of ['heading', 'code']) {
        const index = tokens.findIndex((token) => token.type === type);
        assert.equal(source.slice(lines[index].start, lines[index].end).join('\n'), tokens[index].raw.trim());
    }
});

test('audio and print markers written as comments never show', () => {
    const doc = '| a |\n| - |\n| b |\n\n<!-- audio:\nSpoken.\n\nSpoken *again*.\n-->\n\n<!-- print -->\nPrinted.\n<!-- /print -->\n\nAfter.';
    const tokens = lexBlocks(doc);
    assert.equal(tokens.map(({ raw }) => raw).join(''), doc);
    const shown = renderBlocks(tokens).replace(/<!--[\s\S]*?-->/g, '');
    assert.ok(!/Spoken|audio:|--&gt;/.test(shown));
    for (const text of ['<td>b</td>', 'Printed.', 'After.']) assert.ok(shown.includes(text), text);
});

test('audio-only blocks are hidden, print-only ones are not', () => {
    const tokens = lexBlocks(DOC);
    const styles = blockStyles(tokens);
    const hidden = tokens.filter((token, i) => styles[i].hidden && !isDivFence(token) && token.type !== 'space');
    assert.deepEqual(hidden.map(({ type }) => type), ['paragraph', 'list']);
    assert.equal(styles[tokens.findIndex(({ raw }) => raw.startsWith('Middle'))].centered, true);
});

test('an unclosed div hides nothing, and nested divs close inside out', () => {
    assert.ok(blockStyles(lexBlocks('::: {.audio-only}\na\n\nb')).every(({ hidden }) => !hidden));
    const tokens = lexBlocks('::: {.audio-only}\na\n\n::: {.center}\nb\n:::\nc\n:::\nd');
    const styles = blockStyles(tokens);
    const of = (text) => styles[tokens.findIndex(({ raw }) => raw.trim() === text)];
    assert.deepEqual(['a', 'b', 'c', 'd'].map((t) => of(t).hidden), [true, true, true, false]);
});

test('fence forms: attributes, bare names, callout titles, and near misses', () => {
    assert.deepEqual(parseDivFence('::: {.a #id .b key="v"} :::').opens, ['a', 'b']);
    assert.deepEqual([parseDivFence(':::note').label, parseDivFence(':::tip[Try this]').label], ['Note', 'Try this']);
    assert.equal(parseDivFence('::::').opens, null);
    for (const line of [':: {.a}', '::: {.a} text', 'x :::', '    :::']) assert.equal(parseDivFence(line), null, line);
    assert.match(renderBlocks(lexBlocks(':::warning <b>\nx\n:::')), /class="div-label"[^>]*>&lt;b&gt;</);
});

test('typing a fence into prose forces a full re-lex', () => {
    const before = 'one\n\ntwo\n\nthree\n\nfour';
    assert.equal(relexProse(marked.lexer(before), before, before.replace('two', 'two\n:::')), null);
});

test('exported image paths survive spaces and symbols', () => {
    assert.equal(fileUrl('/a b/c#1.svg'), 'file:///a%20b/c%231.svg');
});
