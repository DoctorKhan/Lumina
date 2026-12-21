import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareUpdate, updateBadge } from '../src/appUpdate.ts';

function withBackend(invoke) {
    globalThis.window = { __TAURI_INTERNALS__: { invoke } };
}

test('the badge says what clicking it will do', () => {
    assert.equal(updateBadge('v1.2.3', 'preparing').label, 'Downloading v1.2.3…');
    assert.equal(updateBadge('v1.2.3', 'ready').label, 'Restart to update to v1.2.3');
    assert.equal(updateBadge('v1.2.3', 'manual').label, 'Install v1.2.3');
});

test('an update that cannot be prepared falls back to the installer', async () => {
    withBackend(async () => true);
    assert.equal(await prepareUpdate('v1.2.3'), 'ready');
    withBackend(async () => false);
    assert.equal(await prepareUpdate('v1.2.3'), 'manual');
    withBackend(async () => { throw new Error('404'); });
    assert.equal(await prepareUpdate('v1.2.3'), 'manual');
    delete globalThis.window;
});
