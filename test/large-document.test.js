import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
    countNewlines,
    countWords,
    editorHistoryDebounceMsForSize,
    editorHistoryLimitForSize,
    editorMetricsDebounceMsForSize,
    findRefreshDebounceMsForSize,
    isLargeDocument,
    outlineRefreshDebounceMsForSize,
    previewInputDebounceMsForSize,
    shouldUseHeavyFindHighlights,
    EDITOR_METRICS_DEBOUNCE_MS,
    EDITOR_METRICS_DEBOUNCE_MS_LARGE,
    FIND_REFRESH_DEBOUNCE_MS,
    FIND_REFRESH_DEBOUNCE_MS_LARGE,
    LARGE_DOCUMENT_CHAR_THRESHOLD,
    OUTLINE_REFRESH_DEBOUNCE_MS,
    OUTLINE_REFRESH_DEBOUNCE_MS_LARGE
} from '../src/largeDocument.js';

describe('largeDocument', () => {
    test('isLargeDocument uses the char threshold', () => {
        assert.equal(isLargeDocument(LARGE_DOCUMENT_CHAR_THRESHOLD - 1), false);
        assert.equal(isLargeDocument(LARGE_DOCUMENT_CHAR_THRESHOLD), true);
    });

    test('preview debounce scales up for large documents', () => {
        assert.equal(previewInputDebounceMsForSize(1000), 500);
        assert.ok(previewInputDebounceMsForSize(LARGE_DOCUMENT_CHAR_THRESHOLD * 2) > 500);
    });

    test('undo history limit shrinks for large documents', () => {
        assert.equal(editorHistoryLimitForSize(1000), 200);
        assert.equal(editorHistoryLimitForSize(LARGE_DOCUMENT_CHAR_THRESHOLD), 30);
    });

    test('typing debounce scales up for large documents', () => {
        assert.equal(editorHistoryDebounceMsForSize(1000), 250);
        assert.ok(editorHistoryDebounceMsForSize(LARGE_DOCUMENT_CHAR_THRESHOLD * 2) >= 900);
    });

    test('editor metrics are always debounced', () => {
        assert.equal(editorMetricsDebounceMsForSize(1000), EDITOR_METRICS_DEBOUNCE_MS);
        assert.equal(
            editorMetricsDebounceMsForSize(LARGE_DOCUMENT_CHAR_THRESHOLD),
            EDITOR_METRICS_DEBOUNCE_MS_LARGE
        );
    });

    test('countWords is whitespace-aware without allocating word arrays', () => {
        assert.equal(countWords(''), 0);
        assert.equal(countWords('   \n\t'), 0);
        assert.equal(countWords('one'), 1);
        assert.equal(countWords('one two  three'), 3);
        assert.equal(countWords('alpha\nbeta\tgamma'), 3);
    });

    test('outline refresh debounce scales for large documents', () => {
        assert.equal(outlineRefreshDebounceMsForSize(1000), OUTLINE_REFRESH_DEBOUNCE_MS);
        assert.equal(
            outlineRefreshDebounceMsForSize(LARGE_DOCUMENT_CHAR_THRESHOLD),
            OUTLINE_REFRESH_DEBOUNCE_MS_LARGE
        );
    });

    test('find refresh debounce scales for large documents', () => {
        assert.equal(findRefreshDebounceMsForSize(1000), FIND_REFRESH_DEBOUNCE_MS);
        assert.equal(
            findRefreshDebounceMsForSize(LARGE_DOCUMENT_CHAR_THRESHOLD),
            FIND_REFRESH_DEBOUNCE_MS_LARGE
        );
    });

    test('heavy find highlights are skipped on large documents', () => {
        assert.equal(shouldUseHeavyFindHighlights(1000), true);
        assert.equal(shouldUseHeavyFindHighlights(LARGE_DOCUMENT_CHAR_THRESHOLD), false);
    });

});
