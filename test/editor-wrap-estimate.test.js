import assert from 'node:assert/strict';
import test from 'node:test';
import { visualRowsBeforeOffset } from '../src/editorWrapEstimate.ts';

test('short lines count one row each', () => {
    const text = 'a\nb\nc\nd';
    assert.equal(visualRowsBeforeOffset(text, text.indexOf('d'), 80), 3);
});

test('a long wrapped paragraph pushes later text down', () => {
    // 10 words of 9 chars + space = 100 chars; 20 columns fit 2 words per row.
    const paragraph = Array.from({ length: 10 }, () => 'aaaaaaaaa').join(' ');
    const text = `${paragraph}\ntarget`;
    assert.equal(visualRowsBeforeOffset(text, text.indexOf('target'), 20), 5);
});

test('an offset inside a wrapped line lands on the row of its word', () => {
    const text = 'one two three four';
    // columns 8: "one two " | "three " | "four"
    assert.equal(visualRowsBeforeOffset(text, text.indexOf('three') + 2, 8), 1);
    assert.equal(visualRowsBeforeOffset(text, text.indexOf('four'), 8), 2);
});

test('a word longer than a row breaks mid-word', () => {
    const text = `${'x'.repeat(25)}\nend`;
    assert.equal(visualRowsBeforeOffset(text, text.indexOf('end'), 10), 3);
});

test('offset zero and out-of-range offsets are safe', () => {
    assert.equal(visualRowsBeforeOffset('hello', 0, 10), 0);
    assert.equal(visualRowsBeforeOffset('a\nb', 99, 10), 1);
    assert.equal(visualRowsBeforeOffset('', 0, 10), 0);
});
