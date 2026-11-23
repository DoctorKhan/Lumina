import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { ASSISTANT_EDIT_GRACE_MS, baselineForTurn, isAssistantEdit } from '../src/assistantEdits.ts';

const baseline = { path: '/w/book.md', content: 'before', provider: 'Claude' };
const input = (over = {}) => ({
    baseline,
    changedPath: '/w/book.md',
    assistantBusy: false,
    lastTurnEndedAt: null,
    now: 10_000,
    reviewOpen: false,
    ...over
});

test('changes during a turn are attributed to the assistant', () => {
    assert.equal(isAssistantEdit(input({ assistantBusy: true })), true);
});

test('late watcher events within the grace period still count', () => {
    assert.equal(isAssistantEdit(input({ lastTurnEndedAt: 10_000 - ASSISTANT_EDIT_GRACE_MS })), true);
    assert.equal(isAssistantEdit(input({ lastTurnEndedAt: 10_000 - ASSISTANT_EDIT_GRACE_MS - 1 })), false);
});

test('an open review keeps collecting edits; other files and no baseline do not', () => {
    assert.equal(isAssistantEdit(input({ reviewOpen: true })), true);
    assert.equal(isAssistantEdit(input({ assistantBusy: true, changedPath: '/w/other.md' })), false);
    assert.equal(isAssistantEdit(input({ assistantBusy: true, baseline: null })), false);
    assert.equal(isAssistantEdit(input()), false);
});

test('unreviewed edits accumulate against the original baseline', () => {
    const next = { path: '/w/book.md', content: 'after first turn', provider: 'Claude' };
    assert.equal(baselineForTurn(baseline, next, true), baseline);
    assert.equal(baselineForTurn(baseline, next, false), next);
    assert.equal(baselineForTurn(baseline, { ...next, path: '/w/other.md' }, true).path, '/w/other.md');
    assert.equal(baselineForTurn(null, next, true), next);
});

test('main.js routes assistant edits to the review banner before the generic one', () => {
    const main = fs.readFileSync('src/main.js', 'utf8');
    const routing = main.indexOf('if (isAssistantEdit({');
    assert.ok(routing > 0);
    assert.ok(routing < main.indexOf('if (shouldBlockExternalReload(', routing));
    assert.match(main, /function applyAssistantEdit\(file\) \{[\s\S]*?pushEditorHistory\(\);/);
    assert.match(main, /mode: 'ai-edit'/);
});
