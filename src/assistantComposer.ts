import { invoke } from '@tauri-apps/api/core';

export function selectedImages(text: string, cache: ReadonlyMap<number, string>): string[] {
    const paths = new Set<string>();
    for (const match of text.matchAll(/\[Image #(\d+)\]/g)) {
        const path = cache.get(Number(match[1]));
        if (path) paths.add(path);
    }
    return [...paths];
}

export function controlPaste(e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'key'>): boolean {
    return e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'v';
}

// Keep Command-V native. On macOS route Control-V through the same WKWebView
// responder action, preserving both clipboard files and ordinary text.
export function wireControlPaste(input: HTMLTextAreaElement, report: (message: string) => void): void {
    input.addEventListener('keydown', event => {
        if (!controlPaste(event) || event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) void invoke('composer_paste').catch(error => report(String(error)));
    });
}

export function storedAssistant(value: string | null): string {
    return value === 'agent' || value === 'claude' || value === 'codex' ? value : 'hermes';
}

export function agentName(provider: string): string {
    return provider === 'codex' ? 'OpenAI Codex' : provider === 'hermes' ? 'Hermes' : 'Cursor Agent';
}

// Screenshots can arrive as TIFF or very large PNGs. Keep small supported
// images byte-for-byte; convert other decodable clipboard images locally.
export async function clipboardImage(file: File): Promise<Blob> {
    const limit = 5 * 1024 * 1024;
    if (file.size <= limit && /^image\/(png|jpeg|gif|webp)$/.test(file.type)) return file;
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 3000 / Math.max(img.naturalWidth, img.naturalHeight));
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Unable to convert pasted image.');
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.94, 0.8, 0.65]) {
            const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', quality));
            if (blob && blob.size <= limit) return blob;
        }
        throw new Error('Screenshot too large. Try a smaller selection.');
    } finally {
        URL.revokeObjectURL(url);
    }
}
