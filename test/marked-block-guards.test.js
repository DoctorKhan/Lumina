import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Marked } from 'marked';
import { blockGuardTokenizer } from '../src/markedBlockGuards.ts';

const plain = new Marked({ gfm: true });
const guarded = new Marked({ gfm: true }, { tokenizer: blockGuardTokenizer });

function assertSame(source) {
    // JSON drops the lexer's `links` property, so compare rendered HTML too.
    assert.equal(
        JSON.stringify(guarded.lexer(source)),
        JSON.stringify(plain.lexer(source)),
        JSON.stringify(source)
    );
    assert.equal(guarded.parse(source), plain.parse(source), JSON.stringify(source));
}

test('guards do not change how any block parses', () => {
    const blocks = [
        'plain text', 'two\nlines', 'Title\n===', 'Title\n   ---  ', 'a\nb\n-', 'a\n \n---',
        '---', '   ***', '    ***', '_ _ _', '- item\n- item', '- a\n\n  > quoted\n\n  b\n  ---',
        '> quote\nlazy', '   > quote', '    > code', '>', '> a\n> ===', '> | a |\n> | - |\n> | b |',
        '<div>\nx\n</div>', '   <!-- c -->', '    <div>', '<script>\n\nx\n</script>', '<b>x</b>',
        '| a | b |\n| --- | :-: |\n| 1 | 2 |', 'a | b\n- | -\n1 | 2', '  a\n   :-', 'a\n|-|',
        '# h', '```\n---\n```', '[r]: http://x.test', '\ttab\n---', 'a\r\n===', ''
    ];
    for (const a of blocks) {
        assertSame(a);
        for (const b of blocks) {
            assertSame(`${a}\n${b}`);
            assertSame(`${a}\n\n${b}\n`);
        }
    }
});

test('guards parse the bundled guide identically', () => {
    assertSame(readFileSync(new URL('../src/example.md', import.meta.url), 'utf8'));
});

test('the preview uses the guards', () => {
    const loaders = readFileSync(new URL('../src/previewLoaders.js', import.meta.url), 'utf8');
    assert.match(loaders, /marked\.use\(\{[^}]*tokenizer: blockGuardTokenizer/);
});
