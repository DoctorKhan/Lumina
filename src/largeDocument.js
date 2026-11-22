/** Thresholds and helpers for keeping very large markdown files responsive. */

export const LARGE_DOCUMENT_CHAR_THRESHOLD = 80_000;
export const PREVIEW_INPUT_DEBOUNCE_MS = 500;
export const PREVIEW_INPUT_DEBOUNCE_MS_LARGE = 1800;
/** Always debounce char/word metrics — full scans must not run on every keystroke. */
export const EDITOR_METRICS_DEBOUNCE_MS = 200;
export const EDITOR_METRICS_DEBOUNCE_MS_LARGE = 400;
export const EDITOR_HISTORY_DEBOUNCE_MS = 250;
export const EDITOR_HISTORY_DEBOUNCE_MS_LARGE = 900;
export const EDITOR_DIRTY_UI_DEBOUNCE_MS_LARGE = 200;
export const OUTLINE_REFRESH_DEBOUNCE_MS = 250;
export const OUTLINE_REFRESH_DEBOUNCE_MS_LARGE = 800;
export const EDITOR_HISTORY_LIMIT_LARGE = 30;
export const EDITOR_HISTORY_LIMIT_DEFAULT = 200;
/** Find status/highlight refresh while typing in the find field. */
export const FIND_REFRESH_DEBOUNCE_MS = 80;
export const FIND_REFRESH_DEBOUNCE_MS_LARGE = 280;
/**
 * Full-document find highlight mirrors (editor overlay + preview marks) clone or
 * rewrite the whole document as DOM/HTML. Skip them past this size and keep the
 * match counter + selection-based navigation instead.
 */
export const FIND_HEAVY_HIGHLIGHT_CHAR_THRESHOLD = LARGE_DOCUMENT_CHAR_THRESHOLD;
/** Fallback editor line height when the computed style can't be parsed. */
export const DEFAULT_LINE_HEIGHT_PX = 26;

export function isLargeDocument(charCount) {
    return charCount >= LARGE_DOCUMENT_CHAR_THRESHOLD;
}

export function editorMetricsDebounceMsForSize(charCount) {
    return isLargeDocument(charCount)
        ? EDITOR_METRICS_DEBOUNCE_MS_LARGE
        : EDITOR_METRICS_DEBOUNCE_MS;
}

/** O(n) word count without allocating a per-word array. */
export function countWords(text) {
    if (!text) return 0;
    let count = 0;
    let inWord = false;
    for (let i = 0; i < text.length; i += 1) {
        const code = text.charCodeAt(i);
        const isSpace =
            code === 32 ||
            code === 9 ||
            code === 10 ||
            code === 13 ||
            code === 12 ||
            code === 160;
        if (isSpace) {
            inWord = false;
        } else if (!inWord) {
            inWord = true;
            count += 1;
        }
    }
    return count;
}

export function previewInputDebounceMsForSize(charCount) {
    if (!isLargeDocument(charCount)) return PREVIEW_INPUT_DEBOUNCE_MS;
    const excess = charCount - LARGE_DOCUMENT_CHAR_THRESHOLD;
    const scale = Math.min(1, excess / LARGE_DOCUMENT_CHAR_THRESHOLD);
    return Math.round(
        PREVIEW_INPUT_DEBOUNCE_MS +
            scale * (PREVIEW_INPUT_DEBOUNCE_MS_LARGE - PREVIEW_INPUT_DEBOUNCE_MS)
    );
}

export function editorHistoryLimitForSize(charCount) {
    return isLargeDocument(charCount) ? EDITOR_HISTORY_LIMIT_LARGE : EDITOR_HISTORY_LIMIT_DEFAULT;
}

export function editorHistoryDebounceMsForSize(charCount) {
    return isLargeDocument(charCount) ? EDITOR_HISTORY_DEBOUNCE_MS_LARGE : EDITOR_HISTORY_DEBOUNCE_MS;
}

export function editorDirtyUiDebounceMsForSize(charCount) {
    return isLargeDocument(charCount) ? EDITOR_DIRTY_UI_DEBOUNCE_MS_LARGE : 0;
}

export function outlineRefreshDebounceMsForSize(charCount) {
    return isLargeDocument(charCount)
        ? OUTLINE_REFRESH_DEBOUNCE_MS_LARGE
        : OUTLINE_REFRESH_DEBOUNCE_MS;
}

export function findRefreshDebounceMsForSize(charCount) {
    return isLargeDocument(charCount)
        ? FIND_REFRESH_DEBOUNCE_MS_LARGE
        : FIND_REFRESH_DEBOUNCE_MS;
}

/** True when full-document find highlight DOM work is cheap enough to run live. */
export function shouldUseHeavyFindHighlights(charCount) {
    return charCount < FIND_HEAVY_HIGHLIGHT_CHAR_THRESHOLD;
}

export function countNewlines(text) {
    let count = 0;
    for (let i = 0; i < text.length; i += 1) {
        if (text[i] === '\n') count += 1;
    }
    return count;
}
