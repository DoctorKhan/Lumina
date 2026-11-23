import assert from 'node:assert/strict';
import test from 'node:test';
import { hardLineRowStarts } from '../src/editorWrapEstimate.ts';

test('short lines take one row each', () => {
    assert.deepEqual(hardLineRowStarts('a\nb\nc', 80), [0, 1, 2]);
});

test('a long wrapped paragraph pushes later lines down', () => {
    // 10 words of 9 chars + space; 20 columns fit 2 words per row → 5 rows.
    const paragraph = Array.from({ length: 10 }, () => 'aaaaaaaaa').join(' ');
    assert.deepEqual(hardLineRowStarts(`${paragraph}\nnext\nlast`, 20), [0, 5, 6]);
});

test('words wrap whole, with trailing spaces hanging', () => {
    // columns 8: "one two " | "three " | "four"
    assert.deepEqual(hardLineRowStarts('one two three four\nx', 8), [0, 3]);
});

test('a line may wrap after a hyphen or dash', () => {
    // columns 10: "aaaa well-" | "kn more" → 2 rows. Treating "well-kn" as one
    // unbreakable word would give "aaaa " | "well-kn " | "more" → 3 rows.
    assert.deepEqual(hardLineRowStarts('aaaa well-kn more\nx', 10), [0, 2]);
    assert.deepEqual(hardLineRowStarts('aaaa well\u2014kn more\nx', 10), [0, 2]);
});

test('a word longer than a row breaks mid-word', () => {
    assert.deepEqual(hardLineRowStarts(`${'x'.repeat(25)}\nend`, 10), [0, 3]);
});

test('empty text and empty lines', () => {
    assert.deepEqual(hardLineRowStarts('', 10), [0]);
    assert.deepEqual(hardLineRowStarts('\n\n', 10), [0, 1, 2]);
});
