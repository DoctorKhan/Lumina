// Text selected in the preview, as the Markdown it was rendered from.
//
// The selection becomes the source editor's own selection, so everything that
// reads that (the assistants' context, their editor tools, the Assistant menu)
// works the same whichever pane the user selected in.

import { marked, type Token } from 'marked';
import type { BlockLines } from './previewBlocks.ts';
import { blockSourceRange, type SourceRange } from './previewEdit.ts';
import { extractMathForMarkdown } from './previewMath.js';

/** Stands for one formula, whose rendered text looks nothing like its source. */
export const FORMULA = '\uE000';
const HIGHLIGHT = 'preview-selection';

interface VisibleChar {
    char: string;
    from: number;
    to: number;
}

/** Replaces each formula with as many FORMULA characters, keeping offsets. */
function maskMath(source: string): string {
    const delimited = source.replace(/```[\s\S]*?(?:```|$)|\\\[[\s\S]*?\\\]|\\\(.*?\\\)/g, (found) =>
        found.startsWith('`') ? found : FORMULA.repeat(found.length)
    );
    let masked = delimited;
    let at = 0;
    for (const formula of extractMathForMarkdown(delimited).math as string[]) {
        const from = masked.indexOf(formula, at);
        if (from === -1) break;
        at = from + formula.length;
        masked = masked.slice(0, from) + FORMULA.repeat(formula.length) + masked.slice(at);
    }
    return masked;
}

/** The characters of a block's source that its rendering shows, without spaces. */
function visibleChars(source: string): VisibleChar[] {
    const text = maskMath(source);
    const chars: VisibleChar[] = [];
    let cursor = 0;

    const show = (shown: string): void => {
        // Line by line: nested lists and quotes lose their indentation in tokens.
        for (const line of shown.split('\n')) {
            const content = line.trim();
            if (!content) continue;
            const start = text.indexOf(content, cursor);
            if (start === -1) continue;
            cursor = start + content.length;
            for (let at = start; at < cursor; at += 1) {
                const char = text[at];
                if (/\s/.test(char)) continue;
                const last = chars.at(-1);
                if (char === FORMULA && last?.char === FORMULA && last.to === at) last.to = at + 1;
                else chars.push({ char, from: at, to: at + 1 });
            }
        }
    };

    const visit = (token: Token): void => {
        const start = text.indexOf(token.raw, cursor);
        if (start !== -1) cursor = start;
        if (token.type === 'table') {
            for (const cell of [...token.header, ...token.rows.flat()]) cell.tokens.forEach(visit);
        } else if (token.type === 'list') {
            token.items.forEach(visit);
        } else if ('tokens' in token && token.tokens?.length) {
            token.tokens.forEach(visit);
        } else if (['text', 'escape', 'code', 'codespan'].includes(token.type)) {
            if (token.type === 'code' && start !== -1 && /^ {0,3}[`~]{3}/.test(token.raw)) {
                cursor = start + token.raw.indexOf('\n') + 1;
            }
            show((token as { text: string }).text);
        }
        // Skip what follows the visible part, such as a link's address.
        if (start !== -1) cursor = Math.max(cursor, start + token.raw.length);
    };
    marked.lexer(text).forEach(visit);
    return chars;
}

/**
 * Where `from`..`to` of a block's rendered text sits in its source. Both the
 * rendered text and the offsets leave out whitespace. Null when the source
 * can't be matched there with certainty.
 */
export function sourceRangeForRendered(
    source: string,
    rendered: string,
    from: number,
    to: number
): SourceRange | null {
    if (from >= to) return null;
    if (from === 0 && to >= rendered.length) return { from: 0, to: source.length };
    const chars = visibleChars(source);
    const shortest = Math.min(chars.length, rendered.length);
    let prefix = 0;
    while (prefix < shortest && chars[prefix].char === rendered[prefix]) prefix += 1;
    let suffix = 0;
    while (
        suffix < shortest - prefix &&
        chars[chars.length - 1 - suffix].char === rendered[rendered.length - 1 - suffix]
    ) suffix += 1;

    const charAt = (index: number): VisibleChar | null => {
        if (index < prefix) return chars[index];
        if (index >= rendered.length - suffix) return chars[index - rendered.length + chars.length];
        return null;
    };
    const first = from === 0 ? { from: 0 } : charAt(from);
    const last = to >= rendered.length ? { to: source.length } : charAt(to - 1);
    return first && last && first.from < last.to ? { from: first.from, to: last.to } : null;
}

/** An element's text without whitespace, each formula as one character. */
function renderedText(root: Node): string {
    let text = '';
    const visit = (node: Node): void => {
        if (node instanceof Text) text += node.data.replace(/\s/g, '');
        else if (node instanceof Element && node.matches('.katex')) text += FORMULA;
        else if (!(node instanceof Element && node.matches('script, style, svg'))) node.childNodes.forEach(visit);
    };
    visit(root);
    return text;
}

/** `range` with any formula it cuts through included whole. */
function withWholeFormulas(range: Range): Range {
    const whole = range.cloneRange();
    const formulaAt = (node: Node): Element | null =>
        (node instanceof Element ? node : node.parentElement)?.closest('.katex') ?? null;
    const first = formulaAt(range.startContainer);
    const last = formulaAt(range.endContainer);
    if (first) whole.setStartBefore(first);
    if (last) whole.setEndAfter(last);
    return whole;
}

export interface SelectableBlock {
    element: HTMLElement;
    lines: BlockLines;
}

/** The source of the rendered text in `selected`; whole blocks where unsure. */
export function sourceRangeForSelection(
    selected: Range,
    blocks: readonly SelectableBlock[],
    source: string
): SourceRange | null {
    const range = withWholeFormulas(selected);
    const touched = blocks
        .filter(({ element }) => range.intersectsNode(element))
        // Raw HTML can wrap the blocks after it; those are more exact.
        .filter(({ element }, index, all) => !all[index + 1] || !element.contains(all[index + 1].element));

    let result: SourceRange | null = null;
    for (const [index, { element, lines }] of touched.entries()) {
        // Only the blocks at the ends can be partly selected.
        const atEdge = index === 0 || index >= touched.length - 2;
        const block = blockSourceRange(source, lines);
        let found = block;
        if (atEdge) {
            const inside = document.createRange();
            inside.selectNodeContents(element);
            const before = inside.cloneRange();
            if (range.compareBoundaryPoints(Range.START_TO_START, inside) > 0) {
                inside.setStart(range.startContainer, range.startOffset);
            }
            if (range.compareBoundaryPoints(Range.END_TO_END, inside) < 0) {
                inside.setEnd(range.endContainer, range.endOffset);
            }
            const text = renderedText(inside.cloneContents());
            // A triple click also reaches the start of the next block.
            if (!text) continue;
            before.setEnd(inside.startContainer, inside.startOffset);
            const from = renderedText(before.cloneContents()).length;
            const part = sourceRangeForRendered(
                source.slice(block.from, block.to),
                renderedText(element),
                from,
                from + text.length
            );
            if (part) found = { from: block.from + part.from, to: block.from + part.to };
        }
        result = result
            ? { from: Math.min(result.from, found.from), to: Math.max(result.to, found.to) }
            : found;
    }
    return result;
}

export interface PreviewSelectionHost {
    text(): string;
    /** Rendered blocks in order; null while the preview is out of date. */
    blocks(): SelectableBlock[] | null;
    /** An edit field is open in the preview. */
    editing(): boolean;
    selection(): SourceRange;
    select(range: SourceRange): void;
}

function paint(range: Range | null): void {
    if (typeof Highlight === 'undefined' || !CSS.highlights) return;
    if (range) CSS.highlights.set(HIGHLIGHT, new Highlight(range));
    else CSS.highlights.delete(HIGHLIGHT);
}

/** Keeps the source selection in step with text selected in the preview. */
export function wirePreviewSelection(preview: HTMLElement, host: PreviewSelectionHost): void {
    let frame: number | null = null;
    /** The source selection made here, until the user makes another one. */
    let made: SourceRange | null = null;

    const clear = (): void => {
        paint(null);
        const now = host.selection();
        if (made && now.from === made.from && now.to === made.to) host.select({ from: now.from, to: now.from });
        made = null;
    };

    const sync = (): void => {
        frame = null;
        const selection = document.getSelection();
        if (!selection?.rangeCount || selection.isCollapsed || host.editing()) return;
        const range = selection.getRangeAt(0);
        if (!preview.contains(range.startContainer)) return;
        const blocks = host.blocks();
        const found = blocks && sourceRangeForSelection(range, blocks, host.text());
        // Never leave an earlier selection standing for this one.
        if (!found || found.from === found.to) {
            clear();
            return;
        }
        host.select(found);
        made = found;
        // Clicking into the chat box drops the browser's own highlight.
        paint(range.cloneRange());
    };

    document.addEventListener('selectionchange', () => {
        const selection = document.getSelection();
        // A selection made elsewhere in the document replaces this one.
        if (made) {
            const now = host.selection();
            if (now.from !== made.from || now.to !== made.to) {
                made = null;
                paint(null);
            }
        }
        if (selection && !selection.isCollapsed) frame ??= requestAnimationFrame(sync);
    });
    // A plain click deselects. Not from `selectionchange`: moving to the chat
    // box or re-rendering the preview collapses the selection too.
    preview.addEventListener('click', () => {
        if (document.getSelection()?.isCollapsed) clear();
    });
    preview.addEventListener('dblclick', () => {
        if (host.editing()) clear();
    });
}
