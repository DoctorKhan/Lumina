import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    filterSections, hasTitleSection, headingAtOrAbove, openSections, outlineSections, visibleAncestor, visibleSections
} from '../src/documentOutline.ts';

const entries = (text) => text.trim().split('\n').map((line) => {
    const [, marks, title] = /^\s*(#+) (.*)$/.exec(line);
    return { level: marks.length, title };
});
const BOOK = entries(`
    # Book
    ## One
    ### One A
    ### One B
    ## Two
    ### Two A
    #### Deep`);
const sections = outlineSections(BOOK);
const showing = (current, mode, byHand = new Map()) => {
    const visible = visibleSections(sections, openSections(sections, current, mode, byHand));
    return BOOK.filter((_, index) => visible[index]).map(({ title }) => title);
};

test('sections nest by level, even when levels are skipped or start deep', () => {
    assert.deepEqual(sections.map(({ parent }) => parent), [-1, 0, 1, 1, 0, 4, 5]);
    const odd = outlineSections(entries('### A\n##### B\n## C\n### D'));
    assert.deepEqual(odd.map(({ parent, depth }) => [parent, depth]), [[-1, 0], [0, 1], [-1, 0], [2, 1]]);
    assert.equal(hasTitleSection(sections), true);
    assert.equal(hasTitleSection(odd), false);
});

test('a long outline shows the chapters and opens the one being read', () => {
    assert.deepEqual(showing(0, 'follow'), ['Book', 'One', 'Two']);
    assert.deepEqual(showing(3, 'follow'), ['Book', 'One', 'One A', 'One B', 'Two']);
    assert.deepEqual(showing(5, 'follow'), ['Book', 'One', 'Two', 'Two A', 'Deep']);
    assert.equal(showing(0, 'open').length, BOOK.length);
});

test('folding by hand wins, and the highlight moves to the folded section', () => {
    const byHand = new Map([[sections[1].key, false], [sections[4].key, true]]);
    assert.deepEqual(showing(3, 'follow', byHand), ['Book', 'One', 'Two', 'Two A']);
    const visible = visibleSections(sections, openSections(sections, 3, 'follow', byHand));
    assert.equal(visibleAncestor(sections, visible, 3), 1);
    assert.equal(visibleAncestor(sections, visible, -1), -1);
});

test('sections with the same title fold separately', () => {
    const keys = outlineSections(entries('# A\n## Notes\n## Notes\n# B\n## Notes')).map(({ key }) => key);
    assert.equal(new Set(keys).size, 5);
});

test('filtering keeps the sections around each match', () => {
    const { matches, visible } = filterSections(BOOK, sections, 'TWO a');
    assert.deepEqual(BOOK.filter((_, i) => visible[i]).map(({ title }) => title), ['Book', 'Two', 'Two A']);
    assert.equal(matches.indexOf(true), 5);
    assert.ok(!filterSections(BOOK, sections, 'zzz').visible.includes(true));
});

test('the current heading is the last one at or above the reading line', () => {
    const tops = [-500, -10, 40, 300];
    const at = (limit) => headingAtOrAbove(tops.length, (index) => tops[index], limit);
    assert.deepEqual([at(-900), at(-10), at(48), at(999)], [0, 1, 2, 3]);
});
