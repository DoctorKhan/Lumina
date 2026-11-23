import assert from 'node:assert/strict';
import test from 'node:test';
import {
    buildEditorContext,
    contextChipLabel,
    formatEditorContext,
    sectionTrail,
    withEditorContext
} from '../src/llmContext.ts';

const doc = [
    '# Book',            // 1
    '',                  // 2
    '## Chapter 1',      // 3
    'Intro paragraph.',  // 4
    '```sh',             // 5
    '# not a heading',   // 6
    '```',               // 7
    '### Scene',         // 8
    'First line.',       // 9
    'Second line.',      // 10
    '## Chapter 2',      // 11
    'Later text.'        // 12
].join('\n');

const offsetOf = (needle) => doc.indexOf(needle);

test('section trail follows heading levels and skips fenced code', () => {
    assert.deepEqual(sectionTrail(doc, offsetOf('First line.')), ['Book', 'Chapter 1', 'Scene']);
    assert.deepEqual(sectionTrail(doc, offsetOf('# not a heading') + 3), ['Book', 'Chapter 1']);
    assert.deepEqual(sectionTrail(doc, offsetOf('Later text.')), ['Book', 'Chapter 2']);
    assert.deepEqual(sectionTrail(doc, 0), []);
});

test('selection reports a 1-based inclusive line range', () => {
    const start = offsetOf('First line.');
    const end = offsetOf('Second line.') + 'Second line.'.length;
    const ctx = buildEditorContext({ filePath: '/w/book.md', text: doc, selectionStart: start, selectionEnd: end });
    assert.deepEqual(ctx.selection, { startLine: 9, endLine: 10, text: 'First line.\nSecond line.' });
    assert.equal(ctx.cursorLine, 10);
    assert.equal(ctx.lineCount, 12);
    assert.equal(contextChipLabel(ctx), 'book.md · lines 9–10');
});

test('a selection ending just after a newline does not claim the next line', () => {
    const start = offsetOf('First line.');
    const end = offsetOf('Second line.');
    const ctx = buildEditorContext({ filePath: '/w/book.md', text: doc, selectionStart: start, selectionEnd: end });
    assert.equal(ctx.selection.startLine, 9);
    assert.equal(ctx.selection.endLine, 9);
    assert.equal(contextChipLabel(ctx), 'book.md · line 9');
});

test('no selection gives the cursor line and column', () => {
    const at = offsetOf('Later text.') + 5;
    const ctx = buildEditorContext({ filePath: null, text: doc, selectionStart: at, selectionEnd: at, dirty: true });
    assert.equal(ctx.selection, null);
    assert.equal(ctx.cursorLine, 12);
    assert.equal(ctx.cursorColumn, 6);
    assert.equal(contextChipLabel(ctx), 'Unsaved document · line 12');
    const block = formatEditorContext(ctx);
    assert.match(block, /file: \(unsaved document; not on disk\)/);
    assert.match(block, /selection: none/);
    assert.match(block, /unsaved changes/);
});

test('the formatted block is self-describing and fences the selection safely', () => {
    const text = 'before\n```js\ncode\n```\nafter';
    const ctx = buildEditorContext({ filePath: '/w/a.md', text, selectionStart: 0, selectionEnd: text.length });
    const block = formatEditorContext(ctx);
    assert.match(block, /^<editor_context>\n/);
    assert.match(block, /\n<\/editor_context>$/);
    assert.match(block, /selection: lines 1–5\n````markdown\n/);
    assert.ok(block.includes('```js\ncode\n```'));
});

test('long selections are elided in the middle with a pointer to the lines', () => {
    const text = 'x'.repeat(5000);
    const ctx = buildEditorContext({ filePath: '/w/a.md', text, selectionStart: 0, selectionEnd: text.length });
    const block = formatEditorContext(ctx, { maxSelectionChars: 1000 });
    assert.match(block, /\(middle omitted\)/);
    assert.match(block, /4,000 characters omitted; read line 1 from the file/);
    assert.ok(block.length < 2000);
});

test('withEditorContext prepends the block, or passes the message through', () => {
    const ctx = buildEditorContext({ filePath: '/w/a.md', text: 'hi', selectionStart: 0, selectionEnd: 0 });
    assert.equal(withEditorContext('fix this', null), 'fix this');
    assert.match(withEditorContext('fix this', ctx), /<\/editor_context>\n\nfix this$/);
});
