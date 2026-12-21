import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PENDING_LIMIT_MS, prepareUpdate, updateBadge } from '../src/appUpdate.ts';

function withBackend(invoke) {
    globalThis.window = { __TAURI_INTERNALS__: { invoke } };
}

test('the badge says what clicking it will do', () => {
    assert.equal(updateBadge('v1.2.3', 'preparing').label, 'Downloading v1.2.3…');
    assert.equal(updateBadge('v1.2.3', 'ready').label, 'Restart to update to v1.2.3');
    assert.equal(updateBadge('v1.2.3', 'pending'), null);
    assert.equal(updateBadge('v1.2.3', 'manual').label, 'Install v1.2.3');
});

test('an update that cannot be prepared falls back to the installer', async () => {
    withBackend(async () => 'ready');
    assert.equal(await prepareUpdate('v1.2.3'), 'ready');
    withBackend(async () => 'manual');
    assert.equal(await prepareUpdate('v1.2.3'), 'manual');
    withBackend(async () => { throw new Error('offline'); });
    assert.equal(await prepareUpdate('v1.2.3'), 'manual');
    delete globalThis.window;
});

test('a release still being built is waited for, not installed from source', async () => {
    withBackend(async () => 'pending');
    assert.equal(await prepareUpdate('v2.0.0', 0), 'pending');
    assert.equal(await prepareUpdate('v2.0.0', PENDING_LIMIT_MS - 1), 'pending');
    // The build evidently failed: offer the installer after all.
    assert.equal(await prepareUpdate('v2.0.0', PENDING_LIMIT_MS), 'manual');
    withBackend(async () => 'ready');
    assert.equal(await prepareUpdate('v2.0.0', PENDING_LIMIT_MS), 'ready');
    delete globalThis.window;
});
