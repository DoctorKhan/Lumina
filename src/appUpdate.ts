// Gets updates ready in the background so installing one is just a restart.
// The work happens in src-tauri/src/app_update.rs.

import { invoke } from '@tauri-apps/api/core';

/**
 * - `preparing`: downloading in the background
 * - `ready`: downloaded and checked; installing only needs a restart
 * - `manual`: no background install; the badge runs the installer instead
 */
export type UpdateStage = 'preparing' | 'ready' | 'manual';

export interface UpdateBadge {
    label: string;
    title: string;
}

export function updateBadge(tag: string, stage: UpdateStage): UpdateBadge {
    switch (stage) {
        case 'preparing':
            return { label: `Downloading ${tag}…`, title: `Getting Lumina ${tag} ready to install` };
        case 'ready':
            return { label: `Restart to update to ${tag}`, title: `Lumina ${tag} is ready to install` };
        case 'manual':
            return { label: `Install ${tag}`, title: `Install Lumina ${tag}` };
    }
}

/** Resolves to `manual` on any failure, such as a release with no download yet. */
export async function prepareUpdate(tag: string): Promise<UpdateStage> {
    try {
        return (await invoke<boolean>('prepare_update', { tag })) ? 'ready' : 'manual';
    } catch {
        return 'manual';
    }
}

export function installPreparedUpdate(tag: string): Promise<void> {
    return invoke('install_prepared_update', { tag });
}
