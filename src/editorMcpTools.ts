// Tool implementations behind Lumina's editor MCP server
// (src-tauri/src/editor_mcp.rs forwards each call here as a
// `lumina-mcp-request` event). Pure apart from the host, so they're testable.

import { buildEditorContext, type EditorSnapshot } from './llmContext.ts';

export interface PreviewDiagnostic {
    kind: 'mermaid' | 'math';
    /** 1-based source line of the block, when known. */
    line: number | null;
    message: string;
    source?: string;
}

export interface EditorToolHost {
    snapshot(): EditorSnapshot;
    diagnostics(): Promise<PreviewDiagnostic[]>;
    /** Replace the whole buffer with `text` as a reviewable assistant edit. */
    applyEdit(text: string): Promise<void>;
}

export interface ToolResult {
    content: { type: 'text'; text: string }[];
    isError?: boolean;
}

/** Above this, read_document asks for a line range instead. */
export const READ_DOCUMENT_MAX_CHARS = 200_000;

const ok = (text: string): ToolResult => ({ content: [{ type: 'text', text }] });
const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });

function lineAt(text: string, offset: number): number {
    let line = 1;
    for (let i = 0; i < offset; i += 1) if (text.charCodeAt(i) === 10) line += 1;
    return line;
}

function countOccurrences(text: string, needle: string): { count: number; first: number } {
    let count = 0;
    let first = -1;
    let from = 0;
    for (;;) {
        const index = text.indexOf(needle, from);
        if (index === -1) break;
        if (first === -1) first = index;
        count += 1;
        from = index + 1;
    }
    return { count, first };
}

function positiveInt(value: unknown): number | null {
    return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : null;
}

export async function runEditorTool(name: string, args: Record<string, unknown> | null | undefined, host: EditorToolHost): Promise<ToolResult> {
    const input = args ?? {};
    switch (name) {
        case 'get_editor_state': {
            const ctx = buildEditorContext(host.snapshot());
            return ok(JSON.stringify({
                file: ctx.filePath,
                cursor: { line: ctx.cursorLine, column: ctx.cursorColumn },
                section: ctx.section,
                selection: ctx.selection
                    ? { start_line: ctx.selection.startLine, end_line: ctx.selection.endLine, text: ctx.selection.text }
                    : null,
                line_count: ctx.lineCount,
                unsaved_changes: ctx.dirty
            }, null, 2));
        }
        case 'read_document': {
            const { text } = host.snapshot();
            const lines = text.split('\n');
            const start = positiveInt(input.start_line) ?? 1;
            const end = Math.min(positiveInt(input.end_line) ?? lines.length, lines.length);
            if (start > lines.length) return fail(`start_line ${start} is past the end of the document (${lines.length} lines).`);
            if (end < start) return fail('end_line must be at least start_line.');
            const slice = lines.slice(start - 1, end).join('\n');
            if (slice.length > READ_DOCUMENT_MAX_CHARS) {
                return fail(`That range is ${slice.length.toLocaleString('en-US')} characters; request a smaller start_line/end_line range (the document has ${lines.length} lines).`);
            }
            const whole = start === 1 && end === lines.length;
            return ok(`${whole ? `Whole document, ${lines.length} lines` : `Lines ${start}–${end} of ${lines.length}`}:\n${slice}`);
        }
        case 'get_preview_diagnostics': {
            const problems = await host.diagnostics();
            if (!problems.length) return ok('No preview problems found: Mermaid diagrams and math render cleanly.');
            return ok(JSON.stringify(problems, null, 2));
        }
        case 'propose_edit': {
            const oldText = input.old_text;
            const newText = input.new_text;
            if (typeof oldText !== 'string' || typeof newText !== 'string') {
                return fail('old_text and new_text must both be strings.');
            }
            if (oldText === newText) return fail('new_text is identical to old_text; nothing to change.');
            const { text } = host.snapshot();
            if (!oldText) {
                if (text.length) return fail('old_text is empty; it must quote the exact text to replace.');
                await host.applyEdit(newText);
                return ok('Inserted the text into the empty document. The user can keep or revert it.');
            }
            const { count, first } = countOccurrences(text, oldText);
            if (count === 0) {
                return fail('old_text was not found in the editor. The user may have changed the text; call read_document for the current version and quote it exactly.');
            }
            if (count > 1) {
                return fail(`old_text occurs ${count} times. Include more surrounding text so it matches exactly once.`);
            }
            const updated = text.slice(0, first) + newText + text.slice(first + oldText.length);
            await host.applyEdit(updated);
            const startLine = lineAt(updated, first);
            const endLine = lineAt(updated, first + newText.length);
            const where = startLine === endLine ? `line ${startLine}` : `lines ${startLine}–${endLine}`;
            return ok(`Applied at ${where} and saved. The user sees a diff and can keep or revert it.`);
        }
        default:
            return fail(`Unknown tool: ${name}`);
    }
}
