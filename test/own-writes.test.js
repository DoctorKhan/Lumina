import assert from 'node:assert/strict';
import test from 'node:test';
import { createOwnWriteTracker } from '../src/ownWrites.ts';

test('a late echo of the last save is ours even after more typing', () => {
    const tracker = createOwnWriteTracker();
    // Saved "draft" at mtime 1000; the editor now holds "draft + more".
    assert.equal(tracker.isOwnWrite({ content: 'draft', modifiedMs: 1000 }, 1000, 'draft'), true);
});

test('a save still in flight is ours before its mtime is known', () => {
    const tracker = createOwnWriteTracker();
    const settle = tracker.begin('draft');
    assert.equal(tracker.isOwnWrite({ content: 'draft', modifiedMs: 2000 }, 1000, 'older'), true);
    settle();
    assert.equal(tracker.isOwnWrite({ content: 'draft', modifiedMs: 2000 }, 1000, 'older'), false);
});

test('a stale report no newer than the known mtime is ignored', () => {
    const tracker = createOwnWriteTracker();
    assert.equal(tracker.isOwnWrite({ content: 'v1', modifiedMs: 900 }, 1000, 'v2'), true);
});

test('a newer external edit is not ours', () => {
    const tracker = createOwnWriteTracker();
    assert.equal(tracker.isOwnWrite({ content: 'theirs', modifiedMs: 3000 }, 1000, 'mine'), false);
});

test('a newer external revert to earlier content is not ours', () => {
    const tracker = createOwnWriteTracker();
    tracker.begin('v1')();
    assert.equal(tracker.isOwnWrite({ content: 'v1', modifiedMs: 3000 }, 2000, 'v2'), false);
});

test('unknown mtimes fall back to content checks only', () => {
    const tracker = createOwnWriteTracker();
    assert.equal(tracker.isOwnWrite({ content: 'theirs', modifiedMs: null }, 1000, 'mine'), false);
    assert.equal(tracker.isOwnWrite({ content: 'theirs', modifiedMs: 500 }, 0, 'mine'), false);
});
