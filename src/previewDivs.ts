// Pandoc fenced divs: `::: {.print-only}` … `:::`.
//
// Each fence line becomes a token of its own that renders nothing, and the text
// in between stays ordinary top-level blocks. So headings inside a div still
// reach the outline, paragraphs can still be edited in the preview, and source
// lines stay exact. What a div means is then applied to its blocks as classes.

import { Lexer, marked, type Token } from 'marked';

export interface DivFence {
    type: 'div-fence';
    raw: string;
    /** Class names it opens with; null for a closing fence. */
    opens: string[] | null;
    /** Shown in place of a callout's opening fence; otherwise empty. */
    label: string;
}

const HIDDEN = 'audio-only';
const CENTERED = 'center';
const CALLOUTS = new Set(['note', 'tip', 'info', 'important', 'warning', 'caution', 'danger']);

export function isDivFence(token: { type: string }): token is DivFence {
    return token.type === 'div-fence';
}

/** Reads one line; null when it isn't a fence. */
export function parseDivFence(line: string): DivFence | null {
    if (!/^ {0,3}:::/.test(line)) return null;
    const rest = line.trim().replace(/^:+/, '').trim();
    if (!rest) return { type: 'div-fence', raw: line, opens: null, label: '' };
    const match = /^(?:\{([^}]*)\}|([A-Za-z][\w-]*))(.*)$/.exec(rest);
    // Text after `{…}` means this isn't a fence to Pandoc either.
    if (!match || (match[1] !== undefined && /[^:\s]/.test(match[3]))) return null;
    const opens =
        match[1] === undefined
            ? [match[2]]
            : [...match[1].matchAll(/(?:^|\s)\.([\w-]+)/g)].map(([, name]) => name);
    const callout = opens.find((name) => CALLOUTS.has(name.toLowerCase()));
    const title = match[3].replace(/:+\s*$/, '').trim().replace(/^\[(.*)\]$/, '$1');
    const label = callout ? title || callout[0].toUpperCase() + callout.slice(1) : '';
    return { type: 'div-fence', raw: line, opens, label };
}

/** `marked.lexer`, with fence lines outside code blocks as tokens of their own. */
export function lexBlocks(markdown: string): Token[] {
    if (!/^ {0,3}:::/m.test(markdown)) return marked.lexer(markdown);

    // One lexer for all the pieces, so link definitions work across them.
    const lexer = new Lexer(marked.defaults);
    const tokens: Token[] = [];
    let piece = '';
    const flush = (): void => {
        if (piece) tokens.push(...lexer.blockTokens(piece, []));
        piece = '';
    };
    let code = '';
    for (const line of markdown.replace(/\r\n?/g, '\n').split(/(?<=\n)/)) {
        const marker = /^ {0,3}(`{3,}|~{3,})(.*)/.exec(line);
        if (code) {
            if (marker && marker[1][0] === code[0] && marker[1].length >= code.length && !marker[2].trim()) code = '';
        } else if (marker) {
            code = marker[1];
        } else {
            const fence = parseDivFence(line);
            if (fence) {
                flush();
                tokens.push(fence as unknown as Token);
                continue;
            }
        }
        piece += line;
    }
    flush();
    for (const { src, tokens: inline } of lexer.inlineQueue) lexer.inlineTokens(src, inline);
    lexer.inlineQueue = [];
    return tokens;
}

export interface BlockStyle {
    hidden: boolean;
    centered: boolean;
}

/**
 * How the divs around each block affect it. A div counts only once it is
 * closed, so typing an opening fence doesn't hide the rest of the document.
 */
export function blockStyles(tokens: readonly Token[]): BlockStyle[] {
    const styles = tokens.map(() => ({ hidden: false, centered: false }));
    const open: { names: string[]; from: number }[] = [];
    tokens.forEach((token, index) => {
        if (!isDivFence(token)) return;
        const { opens } = token;
        if (opens) {
            open.push({ names: opens, from: index });
            return;
        }
        const div = open.pop();
        if (!div) return;
        for (let at = div.from; at <= index; at += 1) {
            if (div.names.includes(HIDDEN)) styles[at].hidden = true;
            if (div.names.includes(CENTERED)) styles[at].centered = true;
        }
    });
    return styles;
}

/** Applied after every render: editing a fence restyles blocks that didn't change. */
export function styleDivBlocks(tokens: readonly Token[], elements: readonly (HTMLElement | null)[]): void {
    blockStyles(tokens).forEach(({ hidden, centered }, index) => {
        elements[index]?.classList.toggle('div-hidden', hidden);
        elements[index]?.classList.toggle('div-center', centered);
    });
}
