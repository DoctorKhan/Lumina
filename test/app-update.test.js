import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handoffRestart, restartController, PENDING_LIMIT_MS, prepareUpdate, updateBadge } from '../src/appUpdate.ts';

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

test('an external install prompts once and Later leaves the menu available', async () => {
    let changed = false;
    const calls = [];
    withBackend(async () => [changed, true]);
    const run = restartController({
        confirm: async () => { calls.push('ask'); return calls.length > 1; },
        flush: async () => calls.push('flush'),
        ready: () => true,
        restart: async () => calls.push('restart'),
        report: message => calls.push(message),
    });
    await run(true);
    assert.deepEqual(calls, []);
    changed = true;
    await Promise.all([run(true), run(true)]);
    await run(true);
    assert.deepEqual(calls, ['ask']);
    await run();
    assert.deepEqual(calls, ['ask', 'ask', 'flush', 'restart']);
});

test('a dirty document, failed save or extra window prevents restart', async () => {
    for (const reason of ['dirty', 'save', 'other', 'opened']) {
        let checks = 0;
        const reports = [];
        let restarted = false;
        withBackend(async () => [true, reason !== 'other' && !(reason === 'opened' && ++checks === 2)]);
        await restartController({
            confirm: async () => true,
            flush: async () => { if (reason === 'save') throw Error('save failed'); },
            ready: () => reason !== 'dirty',
            restart: async () => { restarted = true; },
            report: message => reports.push(message),
        })();
        assert.equal(restarted, false);
        assert.equal(reports.length, 1);
    }
});

test('macOS restart waits for the replacement and never exits on failed handoff', async () => {
    for (const outcome of ['ready', 'failed', 'edited', 'tab']) {
        const events = [];
        let clean = true;
        withBackend(async (cmd, args) => {
            events.push(cmd);
            if (cmd === 'launch_replacement') {
                assert.equal(args.document, '/tmp/Current paper.md');
                if (outcome === 'failed') throw new Error('failed to launch');
                clean = outcome !== 'edited';
            }
            if (cmd === 'restart_state') return [true, outcome !== 'tab'];
        });
        const run = handoffRestart('/tmp/Current paper.md', () => clean, async () => events.push('quit'));
        if (outcome === 'ready') {
            await run;
            assert.deepEqual(events, ['launch_replacement', 'restart_state', 'quit']);
        } else {
            await assert.rejects(run);
            assert.ok(!events.includes('quit'));
        }
    }
});
