// Editing in the preview: double-click a paragraph or heading to edit its
// Markdown in place; double-click anything else to jump to it in the source.
//
// The edit is always of source text, never of rendered HTML, so nothing the
// user didn't touch gets rewritten. It is written back through the source
// editor, which keeps undo, autosave and the assistants working as usual.

import { marked } from 'marked';
import type { BlockLines } from './previewBlocks.ts';
import { extractMathForMarkdown, normalizeEscapedLatexDelimiters, normalizeMathBlocks } from './previewMath.js';
import { replacedSpan } from './textDiff.ts';

export interface SourceRange {
    from: number;
    to: number;
}

export interface EditableBlock {
    kind: 'paragraph' | 'heading';
    /** Source kept out of the edit: `## ` before a heading, its underline after. */
    prefix: string;
    content: string;
    suffix: string;
}

/** The text of a block's lines, without the last newline. */
export function blockSourceRange(source: string, { start, end }: BlockLines): SourceRange {
    let from = 0;
    for (let line = 0; line < start; line += 1) {
        const newline = source.indexOf('\n', from);
        if (newline === -1) return { from: source.length, to: source.length };
        from = newline + 1;
    }
    let to = from - 1;
    for (let line = start; line < end; line += 1) {
        const newline = source.indexOf('\n', to + 1);
        to = newline === -1 ? source.length : newline;
    }
    return { from, to: Math.max(from, to) };
}

/** Null unless the source is exactly one paragraph or heading. */
export function editableBlock(text: string): EditableBlock | null {
    const normalized: string = normalizeEscapedLatexDelimiters(normalizeMathBlocks(text));
    const markdown: string = extractMathForMarkdown(normalized).markdown;
    const tokens = marked.lexer(markdown).filter((token) => token.type !== 'space');
    if (tokens.length !== 1) return null;
    if (tokens[0].type === 'paragraph') {
        return { kind: 'paragraph', prefix: '', content: text, suffix: '' };
    }
    if (tokens[0].type !== 'heading') return null;
    const heading =
        /^( {0,3}#{1,6}(?:[ \t]+|$))(.*?)((?:[ \t]+#+)?[ \t]*)$/.exec(text) ??
        /^()([\s\S]*?)([ \t]*\n {0,3}(?:=+|-+)[ \t]*)$/.exec(text);
    if (!heading) return null;
    return { kind: 'heading', prefix: heading[1], content: heading[2], suffix: heading[3] };
}

/** The block's new source. Empty when all of its text was deleted. */
export function editedSource(block: EditableBlock, content: string): string {
    if (content === block.content) return block.prefix + content + block.suffix;
    let next = content.replace(/^(?:[ \t]*\n)+/, '').trimEnd();
    if (!next.trim()) return '';
    if (block.kind === 'heading') next = next.trim().replace(/\s*\n\s*/g, ' ');
    return block.prefix + next + block.suffix;
}

/**
 * The same block after the document changed elsewhere. Null when the change
 * reaches the block itself, so writing to it could overwrite something.
 */
export function rebaseRange(before: string, after: string, range: SourceRange): SourceRange | null {
    const span = replacedSpan(before, after);
    if (!span || span.from > range.to) return range;
    if (span.to >= range.from) return null;
    const shift = after.length - before.length;
    return { from: range.from + shift, to: range.to + shift };
}

/**
 * The offset in a block's source that shows up at `offset` in its rendered
 * text, found by skipping the markup in between. Null when the two don't line
 * up, as with rendered math and diagrams.
 */
export function sourceOffsetForRendered(rendered: string, offset: number, source: string): number | null {
    let at = 0;
    for (const char of rendered.slice(0, offset)) {
        if (/\s/.test(char)) continue;
        const found = source.indexOf(char, at);
        if (found === -1) return null;
        at = found + char.length;
    }
    // Land after the space that was clicked past, not before it.
    if (/\s/.test(rendered[offset - 1] ?? '') && /\s/.test(source[at] ?? '')) at += 1;
    return at;
}

export interface PreviewBlock {
    element: HTMLElement;
    lines: BlockLines;
}

export interface PreviewEditHost {
    text(): string;
    /** The block at a preview node; null while the preview is out of date. */
    blockAt(target: Element): PreviewBlock | null;
    replace(range: SourceRange, text: string): void;
    jumpToSource(offset: number): void;
    /** Renders now; resolves once the preview shows the current text. */
    render(): Promise<void>;
    notify(message: string): void;
}

interface Session {
    block: EditableBlock;
    range: SourceRange;
    /** The document when the edit began. */
    original: string;
    element: HTMLElement;
    field: HTMLTextAreaElement;
    note: HTMLElement | null;
}

const CONFLICT =
    'This text was changed elsewhere while you were editing, so your version was not saved. Copy it if you need it, then press Esc.';

/** Characters of `element` text before the click; null outside its text. */
function clickedTextOffset(element: HTMLElement, event: MouseEvent): number | null {
    const caret = document.caretRangeFromPoint?.(event.clientX, event.clientY);
    if (!caret || !element.contains(caret.startContainer)) return null;
    const before = document.createRange();
    before.setStart(element, 0);
    before.setEnd(caret.startContainer, caret.startOffset);
    return before.toString().length;
}

export class PreviewEditor {
    private readonly preview: HTMLElement;
    private readonly host: PreviewEditHost;
    private session: Session | null = null;

    constructor(preview: HTMLElement, host: PreviewEditHost) {
        this.preview = preview;
        this.host = host;
        preview.addEventListener('dblclick', (event) => this.onDoubleClick(event));
    }

    /** While true the preview must not re-render: it holds unsaved text. */
    get editing(): boolean {
        return this.session !== null;
    }

    /** Writes an open edit to the document. False if it had to be refused. */
    finish(): boolean {
        const { session } = this;
        if (!session) return true;
        const { block, field, original } = session;
        if (field.value === block.content) {
            this.cancel();
            return true;
        }
        const current = this.host.text();
        const range = rebaseRange(original, current, session.range);
        if (!range) {
            this.showConflict(session);
            return false;
        }
        const text = editedSource(block, field.value);
        // A deleted block takes the blank lines after it along.
        if (!text) while (current[range.to] === '\n') range.to += 1;
        this.session = null;
        field.readOnly = true;
        this.host.replace(range, text);
        // Keep showing the edit until the new rendering is in place.
        void this.host.render().finally(() => this.close(session));
        return true;
    }

    /** Drops an open edit and shows the block as it was. */
    cancel(): void {
        const { session } = this;
        if (!session) return;
        this.session = null;
        this.close(session);
        if (this.host.text() !== session.original) void this.host.render();
    }

    private close({ element, field, note }: Session): void {
        field.remove();
        note?.remove();
        element.classList.remove('preview-edit-hidden');
    }

    private showConflict(session: Session): void {
        if (!session.note) {
            session.note = document.createElement('p');
            session.note.className = 'preview-edit-note';
            session.note.setAttribute('role', 'alert');
            session.note.textContent = CONFLICT;
            session.field.after(session.note);
            session.field.classList.add('has-conflict');
        }
        this.host.notify('Preview edit not saved: that text changed elsewhere.');
    }

    private onDoubleClick(event: MouseEvent): void {
        const { target } = event;
        if (!(target instanceof Element) || event.button !== 0) return;
        if (target === this.preview || target.closest('a, button, input, textarea, summary')) return;
        if (!this.finish()) return;
        if (target.closest('.document-frontmatter')) {
            this.host.jumpToSource(0);
            return;
        }

        const found = this.host.blockAt(target);
        if (!found) return;
        const { element, lines } = found;
        const original = this.host.text();
        const range = blockSourceRange(original, lines);
        const source = original.slice(range.from, range.to);
        const clicked = clickedTextOffset(element, event);
        const caretIn = (text: string): number | null =>
            clicked === null ? null : sourceOffsetForRendered(element.textContent ?? '', clicked, text);

        const block = /^(?:P|H[1-6])$/.test(element.tagName) ? editableBlock(source) : null;
        event.preventDefault();
        if (block) this.open(block, range, original, element, caretIn(block.content));
        else this.host.jumpToSource(range.from + (caretIn(source) ?? 0));
    }

    private open(
        block: EditableBlock,
        range: SourceRange,
        original: string,
        element: HTMLElement,
        caret: number | null
    ): void {
        const field = document.createElement('textarea');
        field.className = 'preview-edit-field';
        field.rows = 1;
        field.value = block.content;
        field.setAttribute('aria-label', `Edit ${block.kind}`);
        const style = getComputedStyle(element);
        for (const property of [
            'font-family', 'font-size', 'font-style', 'font-weight', 'letter-spacing',
            'line-height', 'text-align', 'color', 'margin-top', 'margin-bottom'
        ]) {
            field.style.setProperty(property, style.getPropertyValue(property));
        }

        this.session = { block, range, original, element, field, note: null };
        element.classList.add('preview-edit-hidden');
        element.after(field);

        const fit = (): void => {
            const { scrollTop } = this.preview;
            field.style.height = 'auto';
            field.style.height = `${field.scrollHeight}px`;
            this.preview.scrollTop = scrollTop;
        };
        fit();
        field.focus({ preventScroll: true });
        const position = caret ?? field.value.length;
        field.setSelectionRange(position, position);

        field.addEventListener('input', fit);
        field.addEventListener('blur', () => {
            if (this.session?.field === field) this.finish();
        });
        field.addEventListener('keydown', (event) => {
            if (event.isComposing || event.keyCode === 229) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                this.cancel();
            } else if (event.key === 'Enter' && (!event.shiftKey || block.kind === 'heading')) {
                event.preventDefault();
                this.finish();
            }
        });
    }
}
