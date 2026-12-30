// Ties rendered preview elements to the source blocks they came from.
//
// Each top-level block is rendered with its token index as an attribute, so an
// element's source lines are known exactly. Pairing tokens with preview
// children by counting drifts as soon as one renders to nothing (an HTML
// comment) or to several elements.

import { marked, type Token } from 'marked';
import { escapeHtml } from './htmlEscape.js';
import { isDivFence, lexBlocks } from './previewDivs.ts';
import { normalizeMathBlocks } from './previewMath.js';
import { replacedSpan } from './textDiff.ts';

const BLOCK_ATTRIBUTE = 'data-lumina-block';
const MATH_PLACEHOLDER = /LUMINAMATHPLACEHOLDER(\d+)X/g;

/** Half-open range of 0-based source lines, without trailing blank lines. */
export interface BlockLines {
    start: number;
    end: number;
}

// Interpret only a small set of Pandoc print directives at paragraph boundaries.
// Keep the original tokens intact for editing, incremental diffs and line mapping.
function printParagraph(text: string): string | null {
    if (!text.startsWith('\\')) return null;
    const center = /^\\begin\{center\}\s*([\s\S]+?)\s*\\end\{center\}$/.exec(text);
    if (center) {
        const content = center[1].replace(/^\\large\s*/, '');
        const bold = /^\\bfseries\s+/.test(content);
        const tag = bold ? 'h2' : 'p';
        const title = content.replace(/^\\bfseries\s+/, '');
        return `<${tag} class="print-center">${marked.parseInline(title)}</${tag}>\n`;
    }
    const lines = text.split('\n');
    let first = 0;
    for (const line of lines) {
        if (!/^\\(?:thispagestyle\{\w+\}|pagestyle\{\w+\}|newpage|clearpage|vfill|begingroup|endgroup|small|Needspace\{[\d.]+\\baselineskip\}|linespread\{[\d.]+\}\\selectfont|setlength\{\\(?:parskip|parindent|leftskip)\}\{-?[\d.]+(?:pt|em)\})$/.test(line.trim())) break;
        first++;
    }
    const rest = lines.slice(first).join('\n');
    if (!rest) return '';
    if (/^\\noindent\\rule\{[\d.]+\\linewidth\}\{[\d.]+pt\}$/.test(rest)) return '<hr>\n';
    const prose = rest.replace(/^\\noindent(?:\\hspace\*?\{-?[\d.]+em\})?\s*/, '');
    if (!first && prose === rest) return null;
    return '<p>' + marked.parseInline(prose) + '</p>\n';
}

function renderBlock(token: Token): string {
    if (token.type === 'paragraph') {
        const html = printParagraph(token.text);
        if (html !== null) return html;
        if (token.text.includes('\\texttt{')) {
            // Only prose text tokens, never code spans, links or raw HTML.
            const tokens = token.tokens.map((part: Token) => {
                if (part.type !== 'text' || part.tokens || part.escaped) return part;
                const text = escapeHtml(part.text).replace(/\\texttt\{([\w.:-]+)\}/g, '<code>$1</code>');
                return { ...part, text, escaped: true };
            });
            return marked.parser([{ ...token, tokens }]);
        }
    }
    if (!isDivFence(token)) return marked.parser([token]);
    return token.label ? `<p class="div-label">${escapeHtml(token.label)}</p>\n` : '';
}

export function renderBlocks(tokens: readonly Token[]): string {
    return tokens
        .map((token, index) =>
            renderBlock(token)
                .replace(/^\s*<[a-z][a-z0-9]*(?=[\s/>])/i, (tag) => `${tag} ${BLOCK_ATTRIBUTE}="${index}"`)
        )
        .join('');
}

/** The element for each token; null for tokens that render to nothing. */
export function collectBlockElements(root: ParentNode, tokenCount: number): (HTMLElement | null)[] {
    const elements = new Array<HTMLElement | null>(tokenCount).fill(null);
    for (const element of root.querySelectorAll<HTMLElement>(`[${BLOCK_ATTRIBUTE}]`)) {
        const index = Number(element.getAttribute(BLOCK_ATTRIBUTE));
        if (index in elements) elements[index] ??= element;
        element.removeAttribute(BLOCK_ATTRIBUTE);
    }
    return elements;
}

function countNewlines(text: string): number {
    let count = 0;
    for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) count += 1;
    return count;
}

/** `math` holds the source behind each math placeholder in the tokens. */
export function blockLines(
    tokens: readonly Token[],
    firstLine = 0,
    math: readonly string[] = []
): BlockLines[] {
    let line = firstLine;
    return tokens.map(({ raw }) => {
        const source = math.length
            ? raw.replace(MATH_PLACEHOLDER, (_, index) => math[Number(index)] ?? '')
            : raw;
        // A paragraph's raw text can stop short of its newline, which then opens
        // the blank token after it; that token must not claim the same line.
        const content = source.trimStart();
        const start = line + countNewlines(source.slice(0, source.length - content.length));
        line += countNewlines(source);
        return { start, end: content ? start + countNewlines(content.trimEnd()) + 1 : start };
    });
}

/**
 * Turns block lines of the text the preview renders into lines of the document.
 * They differ because the preview expands each `\[x\]` to three lines, which
 * would put everything after a formula two more lines out. `body` is the
 * document without its frontmatter, starting on line `firstLine`.
 */
export function toSourceLines(blocks: readonly BlockLines[], body: string, firstLine = 0): BlockLines[] {
    // Line for line the same as the body; only the next step adds lines.
    const text: string = body.includes('\\[') ? normalizeMathBlocks(body) : '';
    let line = 0;
    let scanned = 0;
    const formulas = [...text.matchAll(/\\\[\s*([\s\S]*?)\s*\\\]/g)].map((match) => {
        line += countNewlines(text.slice(scanned, match.index));
        scanned = match.index;
        return { first: line, last: line + countNewlines(match[0]), rendered: countNewlines(match[1].trim()) + 2 };
    });

    // Blocks come in order, so the formulas before each one only grow.
    let next = 0;
    let added = 0;
    const lineOf = (rendered: number, edge: 'first' | 'last'): number => {
        for (; next < formulas.length; next += 1) {
            const { first, last, rendered: height } = formulas[next];
            if (rendered < first + added) break;
            if (rendered <= first + added + height) return edge === 'first' ? first : last;
            added += height - (last - first);
        }
        return rendered - added;
    };
    return blocks.map(({ start, end }) => {
        const first = lineOf(start, 'first');
        const last = end > start ? lineOf(end - 1, 'last') + 1 : first;
        return { start: firstLine + first, end: firstLine + last };
    });
}

/** Index of the block containing `line`, else the closest one before it. */
export function blockIndexForLine(lines: readonly BlockLines[], line: number): number {
    let low = 0;
    let high = lines.length - 1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        if (lines[mid].start <= line) low = mid + 1;
        else high = mid - 1;
    }
    return high;
}

// Blocks a blank line always ends, whatever comes before or after them.
const PROSE = new Set(['paragraph', 'heading', 'hr', 'space']);

/**
 * Tokens for `after`, re-lexing only around the edit when it is plain prose
 * surrounded by prose. Null when the whole document has to be lexed: an edit
 * near a list, fence, table or HTML can change how later text parses.
 */
export function relexProse(tokens: readonly Token[], before: string, after: string): Token[] | null {
    const span = replacedSpan(before, after);
    if (!span) return [...tokens];

    const starts: number[] = [];
    let offset = 0;
    for (const token of tokens) {
        starts.push(offset);
        offset += token.raw.length;
    }
    if (offset !== before.length) return null;

    // Widen the edit to blank-line boundaries, one block further each way.
    let first = 0;
    while (first + 1 < tokens.length && starts[first + 1] < span.from) first += 1;
    let spaces = 0;
    while (first > 0 && spaces < 2) {
        first -= 1;
        if (tokens[first].type === 'space') spaces += 1;
    }
    let last = first;
    while (last < tokens.length && starts[last] <= span.to) last += 1;
    spaces = 0;
    while (last < tokens.length && spaces < 2) {
        if (tokens[last].type === 'space') spaces += 1;
        last += 1;
    }

    const isProse = (token: Token): boolean => PROSE.has(token.type);
    if (!tokens.slice(first, last).every(isProse)) return null;
    const from = starts[first];
    const to = last < tokens.length ? starts[last] : before.length;
    const relexed = lexBlocks(after.slice(from, to + after.length - before.length));
    if (!relexed.every(isProse)) return null;
    // The edit must leave the blank lines at both edges alone.
    if (first > 0 && relexed[0]?.raw !== tokens[first].raw) return null;
    if (last < tokens.length && relexed.at(-1)?.raw !== tokens[last - 1].raw) return null;
    return [...tokens.slice(0, first), ...relexed, ...tokens.slice(last)];
}
