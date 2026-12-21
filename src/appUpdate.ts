// Gets updates ready in the background so installing one is just a restart.
// The work happens in src-tauri/src/app_update.rs.

import { invoke } from '@tauri-apps/api/core';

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
