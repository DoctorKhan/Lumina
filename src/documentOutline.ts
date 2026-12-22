// The shape of the Contents pane: which sections nest in which, and which are
// showing. No DOM here; see outlinePane.ts.

export const OUTLINE_MIN_HEADINGS = 2;
/** From here on the pane shows chapters, opening only the one being read. */
export const LONG_OUTLINE_HEADINGS = 20;

export interface OutlineEntry {
    level: number;
    title: string;
}

export interface OutlineSection {
    /** Index of the enclosing section, or -1. */
    parent: number;
    depth: number;
    hasChildren: boolean;
    /** Identifies the section across edits elsewhere in the document. */
    key: string;
}

/** `open`: everything not closed by hand. `follow`: just the current branch. */
export type OutlineMode = 'open' | 'follow';

export function outlineSections(entries: readonly OutlineEntry[]): OutlineSection[] {
    const sections: OutlineSection[] = [];
    const seen = new Map<string, number>();
    const enclosing: number[] = [];
    entries.forEach(({ level, title }, index) => {
        while (enclosing.length && entries[enclosing[enclosing.length - 1]].level >= level) enclosing.pop();
        const parent = enclosing[enclosing.length - 1] ?? -1;
        if (parent !== -1) sections[parent].hasChildren = true;
        const path = `${parent === -1 ? '' : sections[parent].key}\n${title}`;
        const repeats = seen.get(path) ?? 0;
        seen.set(path, repeats + 1);
        sections.push({ parent, depth: enclosing.length, hasChildren: false, key: `${path}\n${repeats}` });
        enclosing.push(index);
    });
    return sections;
}

/**
 * True when the whole document sits under one title. Its children are the real
 * chapters, so the title itself never folds.
 */
export function hasTitleSection(sections: readonly OutlineSection[]): boolean {
    return sections.length > 1 && sections.every(({ parent }, index) => (index === 0) === (parent === -1));
}

export function openSections(
    sections: readonly OutlineSection[],
    current: number,
    mode: OutlineMode,
    byHand: ReadonlyMap<string, boolean>
): boolean[] {
    const branch = new Set<number>();
    for (let at = current; at >= 0; at = sections[at].parent) branch.add(at);
    const titled = hasTitleSection(sections);
    return sections.map(
        ({ hasChildren, key }, index) =>
            hasChildren &&
            ((titled && index === 0) || (byHand.get(key) ?? (mode === 'open' || branch.has(index))))
    );
}

/** A section shows when everything around it is open. */
export function visibleSections(sections: readonly OutlineSection[], open: readonly boolean[]): boolean[] {
    const visible: boolean[] = [];
    for (const { parent } of sections) visible.push(parent === -1 || (visible[parent] && open[parent]));
    return visible;
}

/** The section to highlight: the current one, or what it is folded into. */
export function visibleAncestor(
    sections: readonly OutlineSection[],
    visible: readonly boolean[],
    index: number
): number {
    let at = index;
    while (at >= 0 && !visible[at]) at = sections[at].parent;
    return at;
}

export interface OutlineFilter {
    matches: boolean[];
    /** Matches plus the sections they are in. */
    visible: boolean[];
}

export function filterSections(
    entries: readonly OutlineEntry[],
    sections: readonly OutlineSection[],
    query: string
): OutlineFilter {
    const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const matches = entries.map(({ title }) => {
        const text = title.toLocaleLowerCase();
        return words.every((word) => text.includes(word));
    });
    const visible = [...matches];
    for (let index = sections.length - 1; index >= 0; index -= 1) {
        const { parent } = sections[index];
        if (visible[index] && parent !== -1) visible[parent] = true;
    }
    return { matches, visible };
}

/** Last of `count` headings whose top is at or above `limit`; at least 0. */
export function headingAtOrAbove(count: number, topOf: (index: number) => number, limit: number): number {
    let low = 0;
    let high = count - 1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        if (topOf(mid) <= limit) low = mid + 1;
        else high = mid - 1;
    }
    return Math.max(0, high);
}
