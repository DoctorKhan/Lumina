import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
    buildDocumentDiffPreview,
    computeLineDiffOps,
    describeConflictAction,
    summarizeLineDiffOps
} from '../src/documentDiff.js';

describe('documentDiff', () => {
    test('computeLineDiffOps detects added and removed lines', () => {
        const ops = computeLineDiffOps('alpha\nbeta', 'alpha\ngamma');
        const summary = summarizeLineDiffOps(ops);
        assert.equal(summary.removed, 1);
        assert.equal(summary.added, 1);
        assert.equal(summary.unchanged, 1);
    });

    test('buildDocumentDiffPreview marks identical content', () => {
        const preview = buildDocumentDiffPreview('hello\nworld', 'hello\nworld');
        assert.equal(preview.identical, true);
        assert.match(preview.summaryText, /match/i);
    });

    test('buildDocumentDiffPreview includes changed line preview', () => {
        const preview = buildDocumentDiffPreview(
            '# Title\n\nOld paragraph.\n',
            '# Title\n\nNew paragraph.\n'
        );
        assert.equal(preview.identical, false);
        assert.ok(preview.lines.some((line) => line.type === 'del' || line.type === 'add'));
    });

    test('describeConflictAction explains recovery vs reload', () => {
        assert.match(describeConflictAction('recovery').primaryLabel, /recovered draft/i);
        assert.match(describeConflictAction('reload').primaryLabel, /disk/i);
    });

    test('disk conflicts make keeping your edits the primary action', () => {
        const copy = describeConflictAction('disk-changed');
        assert.match(copy.primaryLabel, /keep my edits/i);
        assert.match(copy.secondaryLabel, /disk/i);
    });

    test('a small edit in a long document diffs quickly and precisely', () => {
        const lines = Array.from({ length: 20_000 }, (_, i) => `line ${i}`);
        const edited = [...lines];
        edited[10_000] = 'changed';
        const started = performance.now();
        const summary = summarizeLineDiffOps(computeLineDiffOps(lines.join('\n'), edited.join('\n')));
        assert.ok(performance.now() - started < 500, 'diff should not scan an n×m table');
        assert.deepEqual(summary, { added: 1, removed: 1, unchanged: 19_999 });
    });

    test('a huge changed region falls back to a coarse diff instead of freezing', () => {
        const oldText = Array.from({ length: 3000 }, (_, i) => `old ${i}`).join('\n');
        const newText = Array.from({ length: 3000 }, (_, i) => `new ${i}`).join('\n');
        const ops = computeLineDiffOps(oldText, newText, { maxCells: 1000 });
        assert.deepEqual(ops.map((op) => [op.type, op.lines.length]), [['del', 3000], ['add', 3000]]);
    });

    test('prefix/suffix trimming keeps the diff correct around edits', () => {
        const ops = computeLineDiffOps('a\nb\nc\nd', 'a\nx\nc\nd\ne');
        assert.deepEqual(
            ops.map((op) => [op.type, op.lines]),
            [['equal', ['a']], ['del', ['b']], ['add', ['x']], ['equal', ['c', 'd']], ['add', ['e']]]
        );
    });
});
