import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { READ_DOCUMENT_MAX_CHARS, runEditorTool } from '../src/editorMcpTools.ts';

function host(text, { selectionStart = 0, selectionEnd = 0, diagnostics = [] } = {}) {
    const state = { text, applied: [] };
    return {
        state,
        snapshot: () => ({ filePath: '/w/book.md', text: state.text, selectionStart, selectionEnd, dirty: true }),
        diagnostics: async () => diagnostics,
        applyEdit: async (next) => {
            state.applied.push(next);
            state.text = next;
        }
    };
}

const doc = '# Title\n\nAlpha line.\nBeta line.\nAlpha line.\n';

test('get_editor_state reports selection lines and unsaved changes', async () => {
    const start = doc.indexOf('Beta');
    const h = host(doc, { selectionStart: start, selectionEnd: start + 'Beta line.'.length });
    const result = await runEditorTool('get_editor_state', {}, h);
    const state = JSON.parse(result.content[0].text);
    assert.equal(state.file, '/w/book.md');
    assert.deepEqual(state.selection, { start_line: 4, end_line: 4, text: 'Beta line.' });
    assert.deepEqual(state.section, ['Title']);
    assert.equal(state.unsaved_changes, true);
});

test('read_document returns the buffer, optionally a line range', async () => {
    const h = host(doc);
    assert.match((await runEditorTool('read_document', {}, h)).content[0].text, /^Whole document, 6 lines:\n# Title/);
    const range = await runEditorTool('read_document', { start_line: 3, end_line: 4 }, h);
    assert.equal(range.content[0].text, 'Lines 3–4 of 6:\nAlpha line.\nBeta line.');
    assert.equal((await runEditorTool('read_document', { start_line: 99 }, h)).isError, true);
    assert.equal((await runEditorTool('read_document', { start_line: 4, end_line: 2 }, h)).isError, true);
    const big = host('x'.repeat(READ_DOCUMENT_MAX_CHARS + 1));
    assert.match((await runEditorTool('read_document', {}, big)).content[0].text, /smaller start_line\/end_line range/);
});

test('propose_edit replaces exactly one occurrence and reports where', async () => {
    const h = host(doc);
    const result = await runEditorTool('propose_edit', { old_text: 'Beta line.', new_text: 'Beta, revised.\nAnd more.' }, h);
    assert.equal(result.isError, undefined);
    assert.match(result.content[0].text, /lines 4–5/);
    assert.equal(h.state.text, '# Title\n\nAlpha line.\nBeta, revised.\nAnd more.\nAlpha line.\n');
});

test('propose_edit refuses ambiguous, missing, no-op and malformed edits', async () => {
    const h = host(doc);
    assert.match((await runEditorTool('propose_edit', { old_text: 'Alpha line.', new_text: 'x' }, h)).content[0].text, /occurs 2 times/);
    assert.match((await runEditorTool('propose_edit', { old_text: 'Gamma', new_text: 'x' }, h)).content[0].text, /not found.*read_document/);
    assert.equal((await runEditorTool('propose_edit', { old_text: 'Beta', new_text: 'Beta' }, h)).isError, true);
    assert.equal((await runEditorTool('propose_edit', { old_text: 1, new_text: 'x' }, h)).isError, true);
    assert.equal((await runEditorTool('propose_edit', { old_text: '', new_text: 'x' }, h)).isError, true);
    assert.equal(h.state.applied.length, 0);
    const empty = host('');
    assert.equal((await runEditorTool('propose_edit', { old_text: '', new_text: '# New' }, empty)).isError, undefined);
    assert.equal(empty.state.text, '# New');
});

test('diagnostics and unknown tools', async () => {
    assert.match((await runEditorTool('get_preview_diagnostics', {}, host(doc))).content[0].text, /No preview problems/);
    const problems = [{ kind: 'math', line: 3, message: 'Undefined control sequence', source: '\\foo' }];
    const result = await runEditorTool('get_preview_diagnostics', {}, host(doc, { diagnostics: problems }));
    assert.deepEqual(JSON.parse(result.content[0].text), problems);
    assert.equal((await runEditorTool('rm', {}, host(doc))).isError, true);
});

test('tool names match between the Rust server and the webview', () => {
    const rust = fs.readFileSync('src-tauri/src/editor_mcp.rs', 'utf8');
    const ts = fs.readFileSync('src/editorMcpTools.ts', 'utf8');
    for (const name of ['get_editor_state', 'read_document', 'get_preview_diagnostics', 'propose_edit']) {
        assert.match(rust, new RegExp(`"name": "${name}"`));
        assert.match(ts, new RegExp(`case '${name}'`));
    }
    const lib = fs.readFileSync('src-tauri/src/lib.rs', 'utf8');
    assert.match(lib, /--mcp-config/);
    assert.match(lib, /--allowedTools/);
});
