import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { grade, touchedLines } from '../evals/run.mjs';
import { FIXTURE, buildScenarios, sectionRange } from '../evals/scenarios.mjs';

const source = fs.readFileSync(`evals/fixtures/${FIXTURE}`, 'utf8');
const scenarios = Object.fromEntries(buildScenarios(source).map((s) => [s.id, s]));
const lines = source.split('\n');

test('touchedLines reports changed lines and insertion points', () => {
    // A replaced line: removed, with the new text inserted next to it.
    const replaced = touchedLines('a\nb\nc', 'a\nB\nc');
    assert.deepEqual(replaced.removed, [2]);
    assert.equal(replaced.insertedAfter.length, 1);
    assert.ok([1, 2].includes(replaced.insertedAfter[0]));
    assert.deepEqual(touchedLines('a\nb', 'a\nnew\nb'), { removed: [], insertedAfter: [1] });
});

test('scenario ranges point at the intended lines', () => {
    assert.deepEqual(sectionRange(lines, '## Methods'), [9, 14]);
    assert.equal(lines[scenarios['duplicate-sentence'].expect.range[0] - 1], 'Small changes compound over time.');
    assert.equal(scenarios['duplicate-sentence'].expect.range[0], 18);
});

test('grade: edits inside the range pass, outside fail', () => {
    const s = scenarios['duplicate-sentence'];
    const good = source.replace(/(Small changes compound over time\.)([\s\S]*?)Small changes compound over time\./, '$1$2Tiny gains add up.');
    assert.equal(grade(s, source, good, '').pass, true);
    const wrong = source.replace('Small changes compound over time.', 'Tiny gains add up.');
    const verdict = grade(s, source, wrong, '');
    assert.equal(verdict.pass, false);
    assert.match(verdict.reasons.join(), /outside lines 18–18/);
});

test('grade: questions must not edit, and the reply must answer', () => {
    const s = scenarios['question-no-edit'];
    assert.equal(grade(s, source, source, 'It claims the trigger matters more.').pass, true);
    assert.equal(grade(s, source, source, 'Not sure.').pass, false);
    assert.equal(grade(s, source, `${source}x`, 'trigger').pass, false);
});

test('grade: section insert right under the heading passes', () => {
    const s = scenarios['section-insert'];
    const after = source.replace('## Methods\n', '## Methods\n\nWe tracked one habit per person.\n');
    assert.equal(grade(s, source, after, '').pass, true);
    assert.equal(grade(s, source, source, '').pass, false);
});
