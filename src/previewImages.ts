import { convertFileSrc, invoke } from '@tauri-apps/api/core';

function resolveLocalImagePath(src: string, documentPath: string): string | null {
    const value = src.trim();
    if (!value || /^(?:[a-z][a-z\d+.-]*:|\/\/|\/|#)/i.test(value)) return null;
    const pathPart = value.split(/[?#]/, 1)[0];
    let decoded: string;
    try {
        decoded = decodeURIComponent(pathPart);
    } catch {
        return null;
    }
    const separator = documentPath.lastIndexOf('/');
    if (separator < 0) return null;
    const parts = documentPath.slice(0, separator).split('/').filter(Boolean);
    for (const part of decoded.split('/')) {
        if (!part || part === '.') continue;
        if (part === '..') {
            if (parts.length === 0) return null;
            parts.pop();
        } else {
            parts.push(part);
        }
    }
    return `/${parts.join('/')}`;
}

/** Shows local images, once the backend has allowed the preview to read them. */
export async function resolvePreviewImages(root: ParentNode, documentPath: string | null): Promise<void> {
    if (!documentPath) return;
    const images = new Map<HTMLImageElement, string>();
    for (const image of root.querySelectorAll<HTMLImageElement>('img[src]')) {
        const path = resolveLocalImagePath(image.getAttribute('src') ?? '', documentPath);
        if (path) images.set(image, path);
    }
    if (!images.size) return;
    const allowed = new Set(
        await invoke<string[]>('allow_preview_images', { paths: [...new Set(images.values())] })
    );
    for (const [image, path] of images) {
        if (!allowed.has(path)) continue;
        image.dataset.source = image.getAttribute('src') ?? '';
        image.dataset.file = path;
        image.src = convertFileSrc(path);
    }
}

export function fileUrl(path: string): string {
    return `file://${path.split('/').map(encodeURIComponent).join('/')}`;
}

/**
 * Only Lumina can open the addresses its preview loads images from. HTML that
 * leaves the app gets the document's own paths, or `file:` URLs where it is
 * read from another folder.
 */
export function detachPreviewImages(root: ParentNode, use: 'source' | 'file'): void {
    for (const image of root.querySelectorAll<HTMLImageElement>('img[data-file]')) {
        const { source = '', file = '' } = image.dataset;
        image.setAttribute('src', use === 'file' ? fileUrl(file) : source);
        delete image.dataset.source;
        delete image.dataset.file;
    }
}
