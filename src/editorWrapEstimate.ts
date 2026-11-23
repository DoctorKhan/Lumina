// Cheap estimate of where a text offset sits in a soft-wrapping monospace
// textarea, for documents too large to clone into a DOM measure element.
// Counting only newlines badly underestimates prose, where one paragraph is a
// single long line wrapped across many visual rows.

/**
 * Visual rows a line of `length` characters occupies when wrapped greedily at
 * word boundaries to `columns` (CSS `pre-wrap` + `overflow-wrap: break-word`).
 * Trailing spaces hang at the line end and never force a wrap.
 */
const isSpace = (ch: string | undefined): boolean => ch === ' ' || ch === '\t';
// Browsers may also wrap right after a hyphen or dash ("well-|known").
const isBreakAfter = (ch: string | undefined): boolean => ch === '-' || ch === '\u2013' || ch === '\u2014';

function rowsForLine(text: string, start: number, end: number, columns: number): number {
    if (end - start <= columns) return 1;
    let rows = 1;
    let col = 0;
    let i = start;
    while (i < end) {
        let wordEnd = i;
        while (wordEnd < end && !isSpace(text[wordEnd])) {
            wordEnd += 1;
            if (isBreakAfter(text[wordEnd - 1])) break;
        }
        let spaceEnd = wordEnd;
        while (spaceEnd < end && isSpace(text[spaceEnd])) spaceEnd += 1;
        let wordLength = wordEnd - i;
        if (col > 0 && col + wordLength > columns) {
            rows += 1;
            col = 0;
        }
        // A word longer than a whole row breaks mid-word.
        while (wordLength > columns) {
            rows += 1;
            wordLength -= columns;
        }
        col += wordLength + (spaceEnd - wordEnd);
        // Hanging spaces don't push the next word down by themselves.
        if (col > columns) col = columns;
        i = spaceEnd;
    }
    return rows;
}

/**
 * Visual row at which each hard line starts (index = 0-based source line).
 * One O(n) pass, for scroll-sync maps on documents too large to measure.
 */
export function hardLineRowStarts(text: string, columns: number): number[] {
    const cols = Math.max(1, Math.floor(columns));
    const starts: number[] = [];
    let row = 0;
    let lineStart = 0;
    for (;;) {
        starts.push(row);
        let lineEnd = text.indexOf('\n', lineStart);
        if (lineEnd === -1) break;
        row += rowsForLine(text, lineStart, lineEnd, cols);
        lineStart = lineEnd + 1;
    }
    return starts;
}
