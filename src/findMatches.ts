// Which find match to go to next, and where a source match sits in the preview.

import { blockIndexForLine, type BlockLines } from './previewBlocks.ts';
import type { TextMatch } from './sourceEditor.ts';

/** Next match after the selection, or -1. A caret before a match goes to that match. */
export function nextMatchIndex(matches: readonly TextMatch[], start: number, end: number): number {
    return matches.findIndex(
        (match) => match.start > start || (match.start === start && match.end !== end)
    );
}

/** Closest match that starts before the selection, or -1. */
export function previousMatchIndex(matches: readonly TextMatch[], start: number): number {
    return matches.findLastIndex((match) => match.start < start);
}

export interface PreviewTarget {
    block: number;
    /** Which match within the block, counting from 0. */
    ordinal: number;
}

export function previewTargetForMatch(
    matches: readonly TextMatch[],
    current: number,
    lines: readonly BlockLines[],
    lineAt: (offset: number) => number
): PreviewTarget | null {
    const match = matches[current];
    if (!match) return null;
    const block = blockIndexForLine(lines, lineAt(match.start));
    if (block < 0) return null;
    let ordinal = 0;
    while (current - ordinal > 0 && lineAt(matches[current - ordinal - 1].start) >= lines[block].start) {
        ordinal += 1;
    }
    return { block, ordinal };
}
