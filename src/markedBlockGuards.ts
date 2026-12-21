// Keeps marked fast on long documents in WebKit.
//
// Several of marked's block rules are too complex for JavaScriptCore's regex
// JIT. Its fallback interpreter doesn't stop at a failed `^` anchor: it retries
// at every later position, so each paragraph costs a scan of the whole rest of
// the document. A 640 KB file froze the window for minutes (V8 is unaffected,
// so Node benchmarks don't show it).
//
// Each guard looks only at the start of the source and skips the rule when it
// cannot match. Guards may let a non-match through, but must never reject a
// real match: marked's own rule still does the parsing.

import type { TokenizerObject } from 'marked';

/** First character after at most three spaces of indentation. */
function leadingChar(src: string): string {
    let index = 0;
    while (index < 3 && src[index] === ' ') index += 1;
    return src[index] ?? '';
}

export function mayStartHtml(src: string): boolean {
    return leadingChar(src) === '<';
}

export function mayStartBlockquote(src: string): boolean {
    return leadingChar(src) === '>';
}

export function mayStartHr(src: string): boolean {
    const char = leadingChar(src);
    return char === '-' || char === '_' || char === '*';
}

/** A table needs a delimiter row (`| --- | :-: |`) as its second line. */
export function mayStartTable(src: string): boolean {
    const firstEnd = src.indexOf('\n');
    if (firstEnd === -1) return false;
    const secondEnd = src.indexOf('\n', firstEnd + 1);
    const second = src.slice(firstEnd + 1, secondEnd === -1 ? src.length : secondEnd);
    return second.includes('-') && /^[\s|:-]+$/.test(second);
}

/** A setext heading needs a `===` or `---` line before the first blank line. */
export function mayStartSetextHeading(src: string): boolean {
    const blockEnd = src.indexOf('\n\n');
    const block = blockEnd === -1 ? src : src.slice(0, blockEnd);
    return /\n {0,3}(?:=+|-+) *(?:\n|$)/.test(block);
}

// In marked, `undefined` means "no token here" and `false` means "use the
// built-in tokenizer".
export const blockGuardTokenizer: TokenizerObject = {
    html: (src) => (mayStartHtml(src) ? false : undefined),
    blockquote: (src) => (mayStartBlockquote(src) ? false : undefined),
    hr: (src) => (mayStartHr(src) ? false : undefined),
    table: (src) => (mayStartTable(src) ? false : undefined),
    lheading: (src) => (mayStartSetextHeading(src) ? false : undefined)
};
