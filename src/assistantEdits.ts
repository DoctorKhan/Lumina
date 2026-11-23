// Attributing on-disk changes to the AI assistants, so their edits can be
// reviewed (diff, Keep / Revert) instead of arriving as an anonymous
// "file changed on disk".

export interface AssistantBaseline {
    /** File the assistant was working on. */
    path: string;
    /** Editor content when the first unreviewed turn started. */
    content: string;
    /** Display name, e.g. "Claude" or "Cursor Agent". */
    provider: string;
}

/**
 * Watcher events lag the write by ~200ms and the CLI may report the turn done
 * first, so a change shortly after a turn ends still belongs to it.
 */
export const ASSISTANT_EDIT_GRACE_MS = 5_000;

export interface AttributionInput {
    baseline: AssistantBaseline | null;
    changedPath: string;
    assistantBusy: boolean;
    /** performance.now() when the last assistant turn ended, or null. */
    lastTurnEndedAt: number | null;
    now: number;
    /** True while an assistant-edit review is already showing. */
    reviewOpen: boolean;
}

/** Should an on-disk change to `changedPath` be treated as an assistant edit? */
export function isAssistantEdit({
    baseline,
    changedPath,
    assistantBusy,
    lastTurnEndedAt,
    now,
    reviewOpen
}: AttributionInput): boolean {
    if (!baseline || baseline.path !== changedPath) return false;
    if (assistantBusy || reviewOpen) return true;
    return lastTurnEndedAt != null && now - lastTurnEndedAt <= ASSISTANT_EDIT_GRACE_MS;
}

/**
 * Baseline for a turn that is starting. Unreviewed edits accumulate: while a
 * review is open for the same file, keep the original "before" so the diff
 * covers every change since the user last accepted.
 */
export function baselineForTurn(
    current: AssistantBaseline | null,
    next: AssistantBaseline,
    reviewOpen: boolean
): AssistantBaseline {
    if (current && reviewOpen && current.path === next.path) return current;
    return next;
}
