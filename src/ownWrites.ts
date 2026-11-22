// Tells Lumina's own saves apart from real external edits. The file watcher and
// the mtime poll both report every write to the open file, including ours, and
// can report it after the user has typed more. Comparing against the editor
// buffer then looks like a conflict, so we compare against what we wrote.

export interface DiskSnapshot {
    content: string;
    modifiedMs?: number | null;
}

export interface OwnWriteTracker {
    /** Mark `content` as being written; call the returned function when the write settles. */
    begin(content: string): () => void;
    /**
     * True when `disk` is nothing new: the content we last saved or loaded, a
     * save of ours still in flight, or a modification time no newer than the
     * one we already know about (a late echo of an earlier save).
     */
    isOwnWrite(disk: DiskSnapshot, knownModifiedMs: number, persistedContent: string): boolean;
}

export function createOwnWriteTracker(): OwnWriteTracker {
    const inFlight: string[] = [];
    return {
        begin(content) {
            inFlight.push(content);
            let done = false;
            return () => {
                if (done) return;
                done = true;
                const index = inFlight.indexOf(content);
                if (index !== -1) inFlight.splice(index, 1);
            };
        },
        isOwnWrite(disk, knownModifiedMs, persistedContent) {
            if (disk.content === persistedContent) return true;
            if (inFlight.includes(disk.content)) return true;
            const mtime = disk.modifiedMs ?? 0;
            return knownModifiedMs > 0 && mtime > 0 && mtime <= knownModifiedMs;
        }
    };
}
