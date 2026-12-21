// Find highlights in the preview, painted with the CSS Custom Highlight API so
// the rendered DOM is never modified. Without that API (WebKit before 17.2)
// find still scrolls to the match; it just isn't coloured.

const MATCH = 'preview-find-match';
const CURRENT = 'preview-find-current';
const MAX_HIGHLIGHTS = 5000;
const SKIPPED = 'script, style, svg, .katex';

/** Matches in an element's text, including ones that span inline formatting. */
function matchRanges(element: Element, regex: RegExp, limit: number): Range[] {
    const nodes: { node: Text; start: number }[] = [];
    let text = '';
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement?.closest(SKIPPED)) continue;
        nodes.push({ node: node as Text, start: text.length });
        text += node.nodeValue ?? '';
    }

    const ranges: Range[] = [];
    let index = 0;
    for (const match of text.matchAll(regex)) {
        if (ranges.length >= limit) break;
        if (!match[0]) continue;
        const end = match.index + match[0].length;
        while (index + 1 < nodes.length && nodes[index + 1].start <= match.index) index += 1;
        let endIndex = index;
        while (endIndex + 1 < nodes.length && nodes[endIndex + 1].start < end) endIndex += 1;
        const range = document.createRange();
        range.setStart(nodes[index].node, match.index - nodes[index].start);
        range.setEnd(nodes[endIndex].node, end - nodes[endIndex].start);
        ranges.push(range);
    }
    return ranges;
}

function paint(name: string, ranges: Range[]): void {
    if (typeof Highlight === 'undefined' || !CSS.highlights) return;
    if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
    else CSS.highlights.delete(name);
}

export function clearPreviewFind(): void {
    paint(MATCH, []);
    paint(CURRENT, []);
}

/** Highlights every match and returns the current one, if the preview shows it. */
export function highlightPreviewFind(
    elements: readonly (HTMLElement | null)[],
    regex: RegExp,
    target: { block: number; ordinal: number } | null
): Range | null {
    const all: Range[] = [];
    let current: Range | null = null;
    elements.forEach((element, index) => {
        if (!element) return;
        const isTarget = index === target?.block;
        if (!isTarget && all.length >= MAX_HIGHLIGHTS) return;
        const ranges = matchRanges(element, regex, isTarget ? Infinity : MAX_HIGHLIGHTS - all.length);
        if (isTarget && ranges.length) {
            // The source can hold matches the preview hides, such as in a link's URL.
            current = ranges.splice(Math.min(target.ordinal, ranges.length - 1), 1)[0];
        }
        all.push(...ranges);
    });
    paint(MATCH, all);
    paint(CURRENT, current ? [current] : []);
    return current;
}
