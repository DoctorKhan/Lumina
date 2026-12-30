// Editor context for the AI assistants (Claude, Cursor Agent, Hermes).
//
// Every user message is sent with a compact, structured snapshot of the editor
// taken at the moment of sending: which file, where the cursor is, which
// section it's in, and the selected text with its line range. Stable
// instructions live in the system prompt; this block carries only what
// changes from turn to turn, so "this", "here" or "the selection" resolve to
// what the user is actually looking at.

export interface EditorSnapshot {
    /** Absolute path of the open file, or null for an unsaved document. */
    filePath: string | null;
    text: string;
    selectionStart: number;
    selectionEnd: number;
    /** True when the buffer has edits that are not on disk yet. */
    dirty?: boolean;
}

export interface EditorSelection {
    /** 1-based, inclusive. */
    startLine: number;
    endLine: number;
    text: string;
}

export interface EditorContext {
    filePath: string | null;
    /** 1-based cursor position (the selection end when text is selected). */
    cursorLine: number;
    cursorColumn: number;
    lineCount: number;
    /** Heading trail from the top level down to the cursor's section. */
    section: string[];
    selection: EditorSelection | null;
    dirty: boolean;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const ATX_HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;

function lineNumberAt(text: string, offset: number): number {
    let line = 1;
    for (let i = 0; i < offset; i += 1) {
        if (text.charCodeAt(i) === 10) line += 1;
    }
    return line;
}

/**
 * Heading trail above `offset`, ignoring `#` lines inside fenced code blocks
 * (a shell comment in a code sample is not a section).
 */
export function sectionTrail(text: string, offset: number): string[] {
    const trail: { level: number; title: string }[] = [];
    let fence: string | null = null;
    let lineStart = 0;
    while (lineStart < offset && lineStart <= text.length) {
        let lineEnd = text.indexOf('\n', lineStart);
        if (lineEnd === -1) lineEnd = text.length;
        const line = text.slice(lineStart, lineEnd);
        const fenceMatch = FENCE.exec(line);
        if (fence) {
            if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length) {
                fence = null;
            }
        } else if (fenceMatch) {
            fence = fenceMatch[1];
        } else {
            const heading = ATX_HEADING.exec(line);
            if (heading) {
                const level = heading[1].length;
                while (trail.length && trail[trail.length - 1].level >= level) trail.pop();
                trail.push({ level, title: heading[2].trim() });
            }
        }
        lineStart = lineEnd + 1;
    }
    return trail.map((entry) => entry.title);
}

export function buildEditorContext(snapshot: EditorSnapshot): EditorContext {
    const { text } = snapshot;
    const start = Math.max(0, Math.min(snapshot.selectionStart, text.length));
    const end = Math.max(start, Math.min(snapshot.selectionEnd, text.length));
    const cursorLine = lineNumberAt(text, end);
    const lineStart = text.lastIndexOf('\n', end - 1) + 1;
    let selection: EditorSelection | null = null;
    if (end > start) {
        const startLine = lineNumberAt(text, start);
        // A selection ending right after a newline doesn't include the next line.
        const endLine = text[end - 1] === '\n' ? Math.max(startLine, cursorLine - 1) : cursorLine;
        selection = { startLine, endLine, text: text.slice(start, end) };
    }
    return {
        filePath: snapshot.filePath,
        cursorLine,
        cursorColumn: end - lineStart + 1,
        lineCount: text.length ? lineNumberAt(text, text.length) : 1,
        section: sectionTrail(text, start),
        selection,
        dirty: Boolean(snapshot.dirty)
    };
}

function basename(path: string): string {
    const parts = path.split('/');
    return parts[parts.length - 1] || path;
}

function lineRange(startLine: number, endLine: number): string {
    return startLine === endLine ? `line ${startLine}` : `lines ${startLine}–${endLine}`;
}

/** Short label for the composer chip and the sent message, e.g. "book.md · lines 210–224". */
export function contextChipLabel(context: EditorContext): string {
    const name = context.filePath ? basename(context.filePath) : 'Unsaved document';
    const where = context.selection
        ? lineRange(context.selection.startLine, context.selection.endLine)
        : `line ${context.cursorLine}`;
    return `${name} · ${where}`;
}

export interface FormatOptions {
    /** Longer selections are elided in the middle; the model can read the lines from disk. */
    maxSelectionChars?: number;
}

function fenceFor(text: string): string {
    let longest = 2;
    for (const match of text.matchAll(/`{3,}/g)) longest = Math.max(longest, match[0].length);
    return '`'.repeat(longest + 1);
}

/** The block prepended to the user's message. */
export function formatEditorContext(context: EditorContext, { maxSelectionChars = 12_000 }: FormatOptions = {}): string {
    const lines = [
        '<editor_context>',
        'Snapshot of the Lumina editor when the user sent the message below. Words like "this", "here" or "the selection" refer to it.',
        ...(context.filePath
            ? ['If the message asks for a change, make it in that file on disk rather than only replying with new text; with a selection, change only the selected text. Lumina reloads the file and shows the user a diff.']
            : []),
        `file: ${context.filePath ?? '(unsaved document; not on disk)'}`
    ];
    if (context.section.length) lines.push(`section: ${context.section.join(' › ')}`);
    lines.push(`cursor: line ${context.cursorLine}, column ${context.cursorColumn} of ${context.lineCount} lines`);
    if (context.dirty) lines.push('note: the editor has unsaved changes that are not on disk yet');
    if (context.selection) {
        const { startLine, endLine } = context.selection;
        let { text } = context.selection;
        let note = '';
        if (text.length > maxSelectionChars) {
            const half = Math.floor(maxSelectionChars / 2);
            text = `${text.slice(0, half)}\n[… ${(text.length - maxSelectionChars).toLocaleString('en-US')} characters omitted; read ${lineRange(startLine, endLine)} from the file …]\n${text.slice(-half)}`;
            note = ' (middle omitted)';
        }
        const fence = fenceFor(text);
        lines.push(`selection: ${lineRange(startLine, endLine)}${note}`, `${fence}markdown`, text, fence);
    } else {
        lines.push('selection: none');
    }
    lines.push('</editor_context>');
    return lines.join('\n');
}

/** The full message sent to the model: context block, then what the user typed. */
export function withEditorContext(message: string, context: EditorContext | null, options?: FormatOptions): string {
    if (!context) return message;
    return `${formatEditorContext(context, options)}\n\n${message}`;
}
