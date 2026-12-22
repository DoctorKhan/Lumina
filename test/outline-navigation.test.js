import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const main = fs.readFileSync('src/main.js', 'utf8');

test('the outline is rebuilt from what the preview rendered, and re-aligned when layout shifts', () => {
    const render = main.match(/async function executePreviewRender\(\) \{([\s\S]*?)\n        \}/);
    assert.match(render[1], /outlinePane\.update\(\)/);
    const refresh = main.match(/function schedulePreviewLayoutRefresh\(\) \{([\s\S]*?)\n        \}/);
    assert.match(refresh[1], /outlinePane\.layoutChanged\(\)/);
});

test('jumping to a section never re-renders the preview', () => {
    for (const name of ['showInSource', 'scrollEditorToOffset']) {
        const jump = main.match(new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n        \\}`));
        assert.ok(jump, name);
        assert.doesNotMatch(jump[1], /updatePreview\(|scheduleInputPreviewRender/);
    }
});
