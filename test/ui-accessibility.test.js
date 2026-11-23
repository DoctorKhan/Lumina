import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { clampPercent, splitterKeyTarget } from '../src/uiAccessibility.ts';

const opts = { min: 20, max: 80, defaultValue: 50, step: 2 };

test('arrow keys resize the left pane; Shift takes bigger steps', () => {
    assert.equal(splitterKeyTarget('ArrowRight', false, 50, opts), 52);
    assert.equal(splitterKeyTarget('ArrowLeft', false, 50, opts), 48);
    assert.equal(splitterKeyTarget('ArrowRight', true, 50, opts), 60);
});

test('a splitter controlling the right pane grows it with ArrowLeft', () => {
    const right = { ...opts, controlsRightPane: true };
    assert.equal(splitterKeyTarget('ArrowLeft', false, 50, right), 52);
    assert.equal(splitterKeyTarget('ArrowRight', false, 50, right), 48);
});

test('Home resets, End maximises, sizes stay clamped, other keys ignored', () => {
    assert.equal(splitterKeyTarget('Home', false, 70, opts), 50);
    assert.equal(splitterKeyTarget('End', false, 30, opts), 80);
    assert.equal(splitterKeyTarget('ArrowRight', true, 79, opts), 80);
    assert.equal(splitterKeyTarget('ArrowLeft', true, 21, opts), 20);
    assert.equal(splitterKeyTarget('a', false, 50, opts), null);
    assert.equal(clampPercent(5, 20, 80), 20);
});

test('fonts are bundled, not fetched from Google (the CSP blocks that)', () => {
    const css = fs.readFileSync('src/styles.css', 'utf8');
    const conf = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8'));
    assert.doesNotMatch(css, /fonts\.googleapis\.com/);
    assert.match(css, /@import '@fontsource-variable\/inter/);
    assert.match(css, /@import '@fontsource-variable\/fira-code/);
    assert.match(conf.app.security.csp, /font-src 'self'/);
    assert.match(css, /:focus-visible/);
    assert.match(css, /prefers-reduced-motion/);
});
