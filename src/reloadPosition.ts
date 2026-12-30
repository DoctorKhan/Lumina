// Keeps the reader's place when the document's text is replaced from outside:
// a change on disk, an assistant's edit, a revert. Positions follow the text
// they were at. Text that was rewritten maps to the line most like it, and
// text that was deleted to the spot it was deleted from.

import { computeLineDiffOps } from './documentDiff.js';
import { replacedSpan } from './textDiff.ts';

export interface PositionMap {
    /** A 0-based line, possibly fractional, in the new text. */
    line(line: number): number;
    /** An offset in the new text; `edge` says which end of a selection it is. */
    offset(offset: number, edge?: 'start' | 'end'): number;
}

interface DiffOp {
    type: 'equal' | 'add' | 'del';
    lines: string[];
}

/** A run of old lines and the new lines that took their place. */
interface Hunk {
    oldStart: number;
    oldCount: number;
    newStart: number;
    newCount: number;
    equal: boolean;
}

/** Share of words two lines must have in common to count as the same line. */
const SIMILAR = 0.5;

function hunksOf(before: string, after: string): Hunk[] {
    const hunks: Hunk[] = [];
    let oldStart = 0;
    let newStart = 0;
    for (const { type, lines } of computeLineDiffOps(before, after) as DiffOp[]) {
        const equal = type === 'equal';
        let hunk = hunks.at(-1);
        if (!hunk || equal || hunk.equal) {
            hunk = { oldStart, oldCount: 0, newStart, newCount: 0, equal };
            hunks.push(hunk);
        }
        if (type !== 'add') {
            hunk.oldCount += lines.length;
            oldStart += lines.length;
        }
        if (type !== 'del') {
            hunk.newCount += lines.length;
            newStart += lines.length;
        }
    }
    return hunks;
}

const wordsOf = (line: string): string[] => line.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

function similarity(words: readonly string[], line: string): number {
    const others = wordsOf(line);
    if (!words.length || !others.length) return 0;
    const left = new Map<string, number>();
    for (const word of others) left.set(word, (left.get(word) ?? 0) + 1);
    let shared = 0;
    for (const word of words) {
        const count = left.get(word) ?? 0;
        if (!count) continue;
        shared += 1;
        left.set(word, count - 1);
    }
    return (2 * shared) / (words.length + others.length);
}

export function mapPositions(before: string, after: string): PositionMap {
    if (before === after) return { line: (line) => line, offset: (offset) => offset };
    const oldLines = before.split('\n');
    const newLines = after.split('\n');
    const hunks = hunksOf(before, after);

    /** The new line for an old one, and whether it is the same or similar text. */
    const find = (line: number, edge: 'start' | 'end'): { line: number; matched: boolean } => {
        const hunk = hunks.find(({ oldStart, oldCount }) => line >= oldStart && line < oldStart + oldCount);
        if (!hunk) return { line: newLines.length - 1, matched: false };
        const index = line - hunk.oldStart;
        if (hunk.equal) return { line: hunk.newStart + index, matched: true };

        const text = oldLines[line];
        const share = hunk.newCount / hunk.oldCount;
        const near = edge === 'start' ? Math.floor(index * share) : Math.ceil((index + 1) * share) - 1;
        const expected = hunk.newStart + Math.max(0, Math.min(near, hunk.newCount - 1));
        const words = wordsOf(text);
        let best = -1;
        let bestScore = 0;
        for (let at = hunk.newStart; at < hunk.newStart + hunk.newCount; at += 1) {
            const score = newLines[at] === text && words.length ? 2 : similarity(words, newLines[at]);
            const closer = score === bestScore && Math.abs(at - expected) < Math.abs(best - expected);
            if (score >= SIMILAR && (score > bestScore || closer)) {
                best = at;
                bestScore = score;
            }
        }
        if (bestScore < 2 && words.length > 1) {
            // Moved elsewhere, if exactly one line there reads the same.
            const moved = newLines.indexOf(text);
            if (moved !== -1 && newLines.indexOf(text, moved + 1) === -1) return { line: moved, matched: true };
        }
        if (best !== -1) return { line: best, matched: true };
        return { line: Math.min(expected, newLines.length - 1), matched: false };
    };

    return {
        line(line) {
            const whole = Math.max(0, Math.min(Math.floor(line), oldLines.length - 1));
            const found = find(whole, 'start');
            // How far into a line only means something for that same line.
            return found.line + (found.matched ? Math.max(0, Math.min(line - whole, 1)) : 0);
        },
        offset(offset, edge = 'start') {
            const at = Math.max(0, Math.min(offset, before.length));
            const lineStart = at === 0 ? 0 : before.lastIndexOf('\n', at - 1) + 1;
            let line = 0;
            for (let i = before.indexOf('\n'); i !== -1 && i < at; i = before.indexOf('\n', i + 1)) line += 1;
            const target = find(line, edge).line;
            let column = at - lineStart;
            const span = replacedSpan(oldLines[line], newLines[target]);
            if (span && column > span.from) {
                const end = span.from + span.insert.length;
                if (column >= span.to) column += end - span.to;
                else column = edge === 'end' ? end : span.from;
            }
            let start = 0;
            for (let i = 0; i < target; i += 1) start += newLines[i].length + 1;
            return start + column;
        }
    };
}

export interface PreviewPlaceHost {
    /** Source line shown at a preview scrollTop; null before the first render. */
    lineForTop(scrollTop: number): number | null;
    topForLine(line: number): number | null;
}

/** The line at the top of the preview, held across a reload. */
export class PreviewPlace {
    private readonly preview: HTMLElement;
    private readonly host: PreviewPlaceHost;
    /** Waiting for the render of `text`. */
    private pending: { line: number; text: string } | null = null;
    /** Kept in place while diagrams and images load, until something scrolls. */
    private held: { line: number; top: number } | null = null;

    constructor(preview: HTMLElement, host: PreviewPlaceHost) {
        this.preview = preview;
        this.host = host;
    }

    /** Call before the text changes; `rendered` is what the preview shows. */
    capture(rendered: string, next: string): void {
        // Several edits can land before one render: carry the same place on.
        const from = this.pending ?? { line: this.currentLine(), text: rendered };
        this.pending = { line: from.line <= 0 ? 0 : mapPositions(from.text, next).line(from.line), text: next };
        this.held = null;
    }

    /** Holds the current place through a change of layout, such as a new width. */
    hold(): void {
        if (!this.pending) this.held = { line: this.currentLine(), top: this.preview.scrollTop };
    }

    /** Shows `line` once `text` is rendered; for a document being opened. */
    open(line: number, text: string): void {
        this.pending = { line, text };
        this.held = null;
    }

    /** True until the render that puts the preview in place. */
    get waiting(): boolean {
        return this.pending !== null;
    }

    /** Call after a render of `text`. False when there is no place to restore. */
    restore(text: string): boolean {
        const { pending } = this;
        this.pending = null;
        this.held = null;
        if (!pending) return false;
        this.scrollTo(pending.line <= 0 ? 0 : mapPositions(pending.text, text).line(pending.line));
        return true;
    }

    /** Call when the preview's layout changed without a render. */
    layoutChanged(): void {
        if (!this.held) return;
        if (Math.abs(this.preview.scrollTop - this.held.top) > 1) this.held = null;
        else this.scrollTo(this.held.line);
    }

    /** Forgets the place; for a jump, or when another document is loaded. */
    reset(): void {
        this.pending = null;
        this.held = null;
    }

    private currentLine(): number {
        const { scrollTop } = this.preview;
        return scrollTop <= 0 ? 0 : this.host.lineForTop(scrollTop) ?? 0;
    }

    private scrollTo(line: number): void {
        this.preview.scrollTop = line <= 0 ? 0 : this.host.topForLine(line) ?? 0;
        this.held = { line, top: this.preview.scrollTop };
    }
}
