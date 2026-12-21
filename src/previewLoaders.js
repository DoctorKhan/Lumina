/**
 * Preview stack: `marked` is loaded eagerly (small, must match the marked v9+ token renderer API).
 * Mermaid, KaTeX, and highlight.js stay lazy so they only load when needed.
 */
import { marked, Renderer } from 'marked';
import { blockGuardTokenizer } from './markedBlockGuards.ts';
import { mayNeedKatex } from './previewMathHeuristic.js';
import { sanitizePreviewHtml } from './previewSanitize.js';

const renderer = new Renderer();
// Marked v18+ passes a single token: { text, lang, escaped, ... }
renderer.code = (token) => {
    const code = token.text;
    const language = (token.lang || '').trim().toLowerCase();
    if (language === 'mermaid') {
        return `<pre class="mermaid">${code}</pre>`;
    }
    const escapedCode = code
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;');
    const className = language ? `language-${language}` : '';
    return `<pre><code class="${className}">${escapedCode}</code></pre>`;
};

marked.setOptions({
    breaks: false,
    gfm: true
});
marked.use({ renderer, tokenizer: blockGuardTokenizer });

export { marked, mayNeedKatex };

let hljsModulePromise = null;

function ensureHljs() {
    if (!hljsModulePromise) {
        hljsModulePromise = import('highlight.js').then((m) => m.default);
    }
    return hljsModulePromise;
}

export async function highlightCodeBlocksIn(preview) {
    const blocks = preview.querySelectorAll('pre code:not(.language-mermaid)');
    if (blocks.length === 0) {
        return;
    }
    const hljs = await ensureHljs();
    blocks.forEach((block) => {
        hljs.highlightElement(block);
    });
}

let katexCssPromise = null;

function ensureKatexRender() {
    if (!katexCssPromise) {
        katexCssPromise = (async () => {
            await import('katex/dist/katex.min.css');
            const { default: renderMathInElement } = await import('katex/contrib/auto-render');
            return renderMathInElement;
        })();
    }
    return katexCssPromise;
}

export async function applyKatexToPreview(preview, normalizedSource) {
    if (!mayNeedKatex(normalizedSource)) {
        return;
    }
    const renderMathInElement = await ensureKatexRender();
    renderMathInElement(preview, {
        delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false },
            { left: '\\[', right: '\\]', display: true }
        ],
        throwOnError: false,
        // GitHub's markdown parser applies CommonMark backslash escaping before
        // passing math to KaTeX: \\X → \X for ASCII punctuation. Mirror that here
        // so documents with \\_  render the same as they do on GitHub.
        preProcess: (math) => math.replace(/\\\\([!"#$%&'()*+,\-./:;<=>?@[\]^_`{|}~])/g, '\\$1')
    });
}

let mermaidApi = null;

const MERMAID_INIT = {
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    // Mermaid 11 reads htmlLabels from the top level; `flowchart.htmlLabels`
    // alone is ignored, so node labels were emitted as <foreignObject> HTML,
    // which sanitizePreviewHtml strips -> empty node boxes. Keep both so labels
    // render as plain SVG <text>.
    htmlLabels: false,
    flowchart: {
        curve: 'basis',
        htmlLabels: false,
        padding: 24,
        nodeSpacing: 56,
        rankSpacing: 64
    },
    themeVariables: {
        fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
        primaryColor: '#eef2ff',
        primaryTextColor: '#1e293b',
        primaryBorderColor: '#6366f1',
        lineColor: '#64748b',
        secondaryColor: '#e0f2fe',
        tertiaryColor: '#f8fafc',
        clusterBkg: '#f8fafc',
        clusterBorder: '#cbd5e1',
        edgeLabelBackground: '#ffffff'
    }
};

async function ensureMermaid() {
    if (!mermaidApi) {
        mermaidApi = (await import('mermaid')).default;
        mermaidApi.initialize(MERMAID_INIT);
    }
    // Mermaid sizes each node box by measuring its label text. If the Inter
    // font hasn't actually loaded yet, it measures with a fallback font and the
    // wider Inter glyphs later overflow the boxes (text gets clipped). Awaiting
    // fonts.ready is not enough: it resolves immediately when Inter was never
    // requested. Explicitly request the weights Mermaid uses, then wait.
    if (document.fonts?.load) {
        await Promise.all([
            document.fonts.load('400 16px "Inter Variable"'),
            document.fonts.load('600 16px "Inter Variable"'),
            document.fonts.load('700 16px "Inter Variable"')
        ]).catch(() => {});
    }
    if (document.fonts?.ready) {
        await document.fonts.ready;
    }
    return mermaidApi;
}

// Mermaid renders share global state, so run them one at a time.
let mermaidQueue = Promise.resolve();

function renderMermaidBlock(block) {
    mermaidQueue = mermaidQueue.then(async () => {
        // The preview may have been re-rendered since this block was queued.
        if (!block.isConnected || !block.matches('pre.mermaid')) return;
        const api = await ensureMermaid();
        if (!block.isConnected) return;
        const source = block.textContent || '';
        const id = `mermaid-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        try {
            const { svg } = await api.render(id, source);
            const wrapper = document.createElement('div');
            wrapper.className = 'mermaid';
            wrapper.innerHTML = sanitizePreviewHtml(svg);
            block.replaceWith(wrapper);
        } catch (error) {
            const fallback = document.createElement('pre');
            // `mermaid-error` + data-error let editor diagnostics find it.
            fallback.className = 'mermaid-error bg-rose-50 text-rose-700 p-3 rounded';
            fallback.dataset.error = error?.message || String(error);
            fallback.textContent = `Mermaid render error:\n${error?.message || String(error)}`;
            block.replaceWith(fallback);
        }
    });
    return mermaidQueue;
}

/** Per-container IntersectionObserver for diagrams not rendered yet. */
const lazyMermaidObservers = new WeakMap();

/**
 * Render Mermaid diagrams in `preview`. With `lazyRoot` (the scrolling
 * element), diagrams render when they come within about a screen of view,
 * the way browsers lazy-load images, so long documents don't render every
 * diagram up front. `onRendered` runs after each lazy diagram lands, since
 * the layout changed. Without `lazyRoot`, everything renders now.
 */
export async function renderMermaidInPreview(preview, { lazyRoot = null, onRendered = null } = {}) {
    lazyMermaidObservers.get(preview)?.disconnect();
    lazyMermaidObservers.delete(preview);
    const blocks = [...preview.querySelectorAll('pre.mermaid')];
    if (blocks.length === 0) {
        return;
    }
    if (!lazyRoot || typeof IntersectionObserver === 'undefined') {
        for (const block of blocks) await renderMermaidBlock(block);
        return;
    }
    const observer = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                observer.unobserve(entry.target);
                void renderMermaidBlock(entry.target).then(() => onRendered?.());
            }
        },
        { root: lazyRoot, rootMargin: '100% 0px' }
    );
    lazyMermaidObservers.set(preview, observer);
    blocks.forEach((block) => observer.observe(block));
}

/** Render any diagrams still waiting to scroll into view (before export/copy). */
export async function flushPendingMermaid(preview) {
    lazyMermaidObservers.get(preview)?.disconnect();
    lazyMermaidObservers.delete(preview);
    for (const block of preview.querySelectorAll('pre.mermaid')) {
        await renderMermaidBlock(block);
    }
}
