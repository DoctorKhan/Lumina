import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import fs from 'node:fs';

/**
 * Outline → editor/preview navigation. The preview always holds the whole
 * document, so a jump scrolls the editor and syncs the preview immediately,
 * with no re-render or anchor locking in between.
 */
describe('outline navigation regressions', () => {
    test('outline jump scrolls the editor and syncs the preview directly', () => {
        const main = fs.readFileSync('src/main.js', 'utf8');
        const jump = main.match(/function scrollEditorToOffset\(offset\) \{([\s\S]*?)\n        \}/);
        assert.ok(jump, 'scrollEditorToOffset must exist');
        assert.match(jump[1], /scrollEditorMatchIntoView\(offset, offset\)/);
        assert.doesNotMatch(jump[1], /updatePreview\(/);
        assert.doesNotMatch(main, /previewScrollAnchorLocked/);
    });
});
