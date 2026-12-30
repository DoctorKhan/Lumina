// Gets updates ready in the background so installing one is just a restart.
// The work happens in src-tauri/src/app_update.rs.

import { Channel, invoke } from '@tauri-apps/api/core';

/**
 * - `pending`: released, but its download is still being built; ask again soon
 * - `preparing`: downloading in the background
 * - `ready`: downloaded and checked; installing only needs a restart
 * - `manual`: no background install; the badge runs the installer instead
 */
export type UpdateStage = 'pending' | 'preparing' | 'ready' | 'manual';

export interface UpdateBadge {
    label: string;
    title: string;
}

/** Null when there is nothing to act on yet. */
export function updateBadge(tag: string, stage: UpdateStage): UpdateBadge | null {
    switch (stage) {
        case 'pending':
            return null;
        case 'preparing':
            return { label: `Downloading ${tag}…`, title: `Getting Lumina ${tag} ready to install` };
        case 'ready':
            return { label: `Restart to update to ${tag}`, title: `Lumina ${tag} is ready to install` };
        case 'manual':
            return { label: `Install ${tag}`, title: `Install Lumina ${tag}` };
    }
}

/** How soon to look again for a download that is still being built. */
export const PENDING_RETRY_MS = 2 * 60 * 1000;

/** Builds take ~10 minutes. After this long, assume the build failed. */
export const PENDING_LIMIT_MS = 60 * 60 * 1000;

const pendingSince = new Map<string, number>();

/** Resolves to `manual` if the update can't be prepared at all. */
export async function prepareUpdate(tag: string, now: number = Date.now()): Promise<UpdateStage> {
    let stage: UpdateStage;
    try {
        stage = await invoke<UpdateStage>('prepare_update', { tag });
    } catch {
        return 'manual';
    }
    if (stage !== 'pending') {
        pendingSince.delete(tag);
        return stage;
    }
    const since = pendingSince.get(tag) ?? now;
    pendingSince.set(tag, since);
    return now - since < PENDING_LIMIT_MS ? 'pending' : 'manual';
}

export function installPreparedUpdate(tag: string): Promise<void> {
    return invoke('install_prepared_update', { tag });
}

// A local build can replace the bundle without changing its release version.
interface RestartHooks {
    confirm: (changed: boolean) => Promise<boolean>;
    flush: () => Promise<void>;
    ready: () => boolean;
    restart: () => Promise<void>;
    report: (message: string) => void;
}

export function restartController(hooks: RestartHooks) {
    let busy = false;
    let dismissed = false;
    return async (automatic = false): Promise<void> => {
        if (busy || (automatic && dismissed)) return;
        busy = true;
        try {
            const [changed, single] = await invoke<[boolean, boolean]>('restart_state');
            if (automatic && (!changed || !single)) return;
            if (!single) {
                hooks.report('Save and close other Lumina tabs and windows before restarting.');
                return;
            }
            if (changed) dismissed = true;
            if (!await hooks.confirm(changed)) return;
            await hooks.flush();
            const [, stillSingle] = await invoke<[boolean, boolean]>('restart_state');
            if (!stillSingle || !hooks.ready()) {
                hooks.report('Restart paused. Finish saving, resolve any file alerts and close other tabs first.');
                return;
            }
            await hooks.restart();
        } catch (error) {
            hooks.report('Could not restart Lumina: ' + String(error));
        } finally {
            busy = false;
        }
    };
}

export function watchInstalledBuild(check: () => void): void {
    if (!('__TAURI_INTERNALS__' in window)) return;
    const poll = () => { if (document.hasFocus()) check(); };
    window.addEventListener('focus', poll);
    window.setInterval(poll, 15000);
}

// Native process completion is authoritative. Hiding the progress card must
// never detach the log listener or cancel completion handling.
export async function backgroundInstall(tag: string | null, onLine: (line: string) => void): Promise<void> {
    const progress = new Channel<string>();
    progress.onmessage = onLine;
    await invoke('run_installer', { tag, progress });
}

export async function handoffRestart(
    document: string | null,
    saved: () => boolean,
    quit: () => Promise<void>
): Promise<void> {
    if (!saved()) throw new Error('Save your changes before restarting.');
    await invoke('launch_replacement', { document });
    const [, single] = await invoke<[boolean, boolean]>('restart_state');
    if (!single || !saved()) {
        throw new Error('This window changed while restarting. Both copies have been left open.');
    }
    await quit();
}
