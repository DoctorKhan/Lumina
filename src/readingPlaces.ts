// Where the reader was in each file, kept between openings and restarts.
//
// A place is a line number plus the text around it, because the file may have
// changed while it was closed: the text is looked for first, the number is
// only the fallback.

const KEY = 'lumina-reading-places';
const MAX_FILES = 200;
const MAX_TEXT = 160;
const REACH = 6;

export interface LineAnchor {
    /** 0-based, with how far into the line as the fraction. */
    line: number;
    /** Lines at and around it, by distance from it. */
    near: [distance: number, text: string][];
}

export interface ReadingPlace {
    preview: LineAnchor;
    source: LineAnchor;
    caret: LineAnchor & { column: number };
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const wordCount = (text: string): number => text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

export function anchorAt(lines: readonly string[], line: number): LineAnchor {
    const at = Math.floor(line);
    const near: LineAnchor['near'] = [];
    for (let away = 0; away <= REACH && near.length < 5; away += 1) {
        for (const distance of away ? [-away, away] : [0]) {
            const text = lines[at + distance]?.slice(0, MAX_TEXT);
            // Blank lines, fences and rules are everywhere; they locate nothing.
            if (text && wordCount(text) >= 2) near.push([distance, text]);
        }
    }
    return { line, near };
}

/** The anchor's line in the file as it is now. */
export function locateAnchor(lines: readonly string[], { line, near }: LineAnchor): number {
    const at = Math.floor(line);
    for (const [distance, text] of near) {
        let best = -1;
        lines.forEach((candidate, index) => {
            if (candidate.slice(0, MAX_TEXT) !== text) return;
            if (best === -1 || Math.abs(index - distance - at) < Math.abs(best - distance - at)) best = index;
        });
        if (best === -1) continue;
        const found = Math.max(0, Math.min(best - distance, lines.length - 1));
        // How far into the line only means something if it is still that line.
        return distance === 0 ? found + (line - at) : found;
    }
    return Math.max(0, Math.min(line, lines.length - 1));
}

function readAll(store: Store): [path: string, place: ReadingPlace][] {
    try {
        const saved: unknown = JSON.parse(store.getItem(KEY) ?? '[]');
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

/** Remembers a file's place, forgetting the files read longest ago. */
export function savePlace(store: Store, path: string, place: ReadingPlace): void {
    const others = readAll(store).filter(([saved]) => saved !== path);
    try {
        store.setItem(KEY, JSON.stringify([[path, place], ...others].slice(0, MAX_FILES)));
    } catch {
        // Storage is full or unavailable; the file just opens at the top.
    }
}

export interface LocatedPlace {
    previewLine: number;
    sourceLine: number;
    caret: number;
}

/** Where a file's saved place is in `text`; null when it has none. */
export function findPlace(store: Store, path: string, text: string): LocatedPlace | null {
    const place = readAll(store).find(([saved]) => saved === path)?.[1];
    if (!place?.preview?.near || !place.source?.near || !place.caret?.near) return null;
    const lines = text.split('\n');
    const caretLine = Math.floor(locateAnchor(lines, place.caret));
    let caret = Math.min(place.caret.column || 0, lines[caretLine].length);
    for (let line = 0; line < caretLine; line += 1) caret += lines[line].length + 1;
    return {
        // The top stays the top, whatever was added there.
        previewLine: place.preview.line <= 0 ? 0 : locateAnchor(lines, place.preview),
        sourceLine: place.source.line <= 0 ? 0 : locateAnchor(lines, place.source),
        caret
    };
}
