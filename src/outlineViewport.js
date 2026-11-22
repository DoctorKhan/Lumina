/** Pure scroll-spy / outline pane policy (no DOM). */

import {
    activeOutlineHeadingIndex,
    shouldShowDocumentOutline
} from './documentOutline.js';
/**
 * Resolve the outline viewport line (0-indexed source).
 * Priority: preview line map → editor caret.
 */
export function resolveOutlineViewportLine({ previewLineFromMap, editorAnchorLine }) {
    if (previewLineFromMap != null && Number.isFinite(previewLineFromMap)) {
        return previewLineFromMap;
    }
    return Math.max(0, editorAnchorLine ?? 0);
}

function withDerived(state) {
    const hasContent = shouldShowDocumentOutline(state.headings);
    const shown = hasContent && state.visible;
    return { ...state, hasContent, shown };
}

export function initialOutlineState({ visible = false, headings = [] } = {}) {
    return withDerived({
        visible: Boolean(visible),
        headings,
        activeIndex: -1
    });
}

/**
 * Outline pane reducer.
 * Events: Toggle | SetVisible | HeadingsChanged | ViewportLineChanged
 */
export function outlinePaneReduce(state, event) {
    switch (event.type) {
        case 'Toggle': {
            const next = withDerived({
                ...state,
                visible: !state.visible
            });
            if (!next.shown) return { ...next, activeIndex: -1 };
            return next;
        }
        case 'SetVisible': {
            const next = withDerived({
                ...state,
                visible: Boolean(event.visible)
            });
            if (!next.shown) return { ...next, activeIndex: -1 };
            return next;
        }
        case 'HeadingsChanged': {
            const headings = event.headings || [];
            const next = withDerived({ ...state, headings });
            if (!next.shown || !headings.length) {
                return { ...next, activeIndex: -1 };
            }
            const line = event.viewportLine;
            if (line == null || !Number.isFinite(line)) {
                return { ...next, activeIndex: activeOutlineHeadingIndex(headings, 1) };
            }
            return {
                ...next,
                activeIndex: activeOutlineHeadingIndex(headings, Math.floor(line) + 1)
            };
        }
        case 'ViewportLineChanged': {
            if (!state.shown || !state.headings.length) {
                return { ...state, activeIndex: -1 };
            }
            const line = event.viewportLine;
            if (line == null || !Number.isFinite(line)) return state;
            return {
                ...state,
                activeIndex: activeOutlineHeadingIndex(
                    state.headings,
                    Math.floor(line) + 1
                )
            };
        }
        default:
            return state;
    }
}
