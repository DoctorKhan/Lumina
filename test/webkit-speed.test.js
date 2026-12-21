// Lumina runs in WebKit, whose regex engine can be hundreds of times slower
// than Node's on the same Markdown. This lexes a book-sized document in
// macOS's own JavaScriptCore so a freeze there fails a test here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc';

test('a 600 KB document lexes quickly in WebKit', { skip: !existsSync(JSC) && 'needs macOS' }, () => {
    const require = createRequire(createRequire(import.meta.url).resolve('vite'));
    const { buildSync } = require('esbuild');
    const dir = mkdtempSync(path.join(tmpdir(), 'lumina-speed-'));
    try {
        const outfile = path.join(dir, 'lexer.js');
        buildSync({
            stdin: {
                resolveDir: path.resolve('src'),
                contents: `
                    import { marked } from 'marked';
                    import { blockGuardTokenizer } from './markedBlockGuards.ts';
                    marked.use({ tokenizer: blockGuardTokenizer });
                    // Curly quotes make the text 16-bit, as in real prose.
                    const book = '\u201cIt was a long sentence,\u201d she said. '.repeat(4).trim().concat('\\n\\n').repeat(3800);
                    const start = Date.now();
                    marked.lexer(book);
                    print(JSON.stringify({ chars: book.length, ms: Date.now() - start }));`
            },
            bundle: true,
            format: 'iife',
            outfile
        });
        const { chars, ms } = JSON.parse(execFileSync(JSC, [outfile], { timeout: 30_000 }).toString());
        assert.ok(chars > 500_000);
        // ~0.3 s normally; about a minute without the guards.
        assert.ok(ms < 3000, `lexing took ${ms} ms`);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
