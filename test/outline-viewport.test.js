import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
    initialOutlineState,
    outlinePaneReduce,
    resolveOutlineViewportLine
} from '../src/outlineViewport.js';
import { collectDocumentHeadings } from '../src/documentOutline.js';

describe('outlineViewport', () => {
    test('resolveOutlineViewportLine prefers the preview map, then the editor', () => {
        assert.equal(
            resolveOutlineViewportLine({
                previewLineFromMap: 12.5,
                editorAnchorLine: 3
            }),
            12.5
        );
        assert.equal(
            resolveOutlineViewportLine({
                previewLineFromMap: null,
                editorAnchorLine: 7
            }),
            7
        );
        assert.equal(
            resolveOutlineViewportLine({
                previewLineFromMap: null,
                editorAnchorLine: undefined
            }),
            0
        );
    });

    test('outlinePaneReduce toggles visibility and derives shown', () => {
        const headings = collectDocumentHeadings('# A\n\n## B\n');
        let state = initialOutlineState({ visible: false, headings });
        assert.equal(state.hasContent, true);
        assert.equal(state.shown, false);

        state = outlinePaneReduce(state, { type: 'Toggle' });
        assert.equal(state.visible, true);
        assert.equal(state.shown, true);

        state = outlinePaneReduce(state, { type: 'SetVisible', visible: false });
        assert.equal(state.shown, false);
        assert.equal(state.activeIndex, -1);
    });

    test('outlinePaneReduce updates activeIndex from viewport line', () => {
        const headings = collectDocumentHeadings('# A\n\n## B\n\nbody\n\n### C\n');
        let state = initialOutlineState({ visible: true, headings });
        state = outlinePaneReduce(state, {
            type: 'ViewportLineChanged',
            viewportLine: 6 // 0-indexed → heading C at line 7
        });
        assert.equal(state.activeIndex, 2);

        state = outlinePaneReduce(state, {
            type: 'HeadingsChanged',
            headings,
            viewportLine: 0
        });
        assert.equal(state.activeIndex, 0);
    });

    test('outlinePaneReduce ignores viewport updates when pane hidden', () => {
        const headings = collectDocumentHeadings('# A\n\n## B\n');
        let state = initialOutlineState({ visible: false, headings });
        state = outlinePaneReduce(state, {
            type: 'ViewportLineChanged',
            viewportLine: 3
        });
        assert.equal(state.activeIndex, -1);
    });
});
