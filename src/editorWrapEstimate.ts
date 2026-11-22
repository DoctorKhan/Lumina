// Cheap estimate of where a text offset sits in a soft-wrapping monospace
// textarea, for documents too large to clone into a DOM measure element.
// Counting only newlines badly underestimates prose, where one paragraph is a
// single long line wrapped across many visual rows.

/**
 * Visual rows a line of `length` characters occupies when wrapped greedily at
 * word boundaries to `columns` (CSS `pre-wrap` + `overflow-wrap: break-word`).
 * Trailing spaces hang at the line end and never force a wrap.
 */
function rowsForLine(text: string, start: number, end: number, columns: number): number {
    if (end - start <= columns) return 1;
    let rows = 1;
    let col = 0;
    let i = start;
    while (i < end) {
        let wordEnd = i;
        while (wordEnd < end && text[wordEnd] !== ' ' && text[wordEnd] !== '\t') wordEnd += 1;
        let spaceEnd = wordEnd;
        while (spaceEnd < end && (text[spaceEnd] === ' ' || text[spaceEnd] === '\t')) spaceEnd += 1;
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

/** Number of visual rows above the row containing `offset`. */
export function visualRowsBeforeOffset(text: string, offset: number, columns: number): number {
    const target = Math.max(0, Math.min(offset, text.length));
    const cols = Math.max(1, Math.floor(columns));
    let rows = 0;
    let lineStart = 0;
    while (lineStart <= target) {
        let lineEnd = text.indexOf('\n', lineStart);
        if (lineEnd === -1) lineEnd = text.length;
        if (target <= lineEnd) {
            // Wrap the line up to the end of the word holding `target`: the
            // last row of that prefix is the row the word lands on.
            let wordEnd = target;
            while (wordEnd < lineEnd && text[wordEnd] !== ' ' && text[wordEnd] !== '\t') wordEnd += 1;
            return rows + rowsForLine(text, lineStart, Math.max(wordEnd, lineStart), cols) - 1;
        }
        rows += rowsForLine(text, lineStart, lineEnd, cols);
        lineStart = lineEnd + 1;
    }
    return rows;
}
