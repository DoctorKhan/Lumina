import { convertFileSrc } from '@tauri-apps/api/core';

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

export function resolvePreviewImageSrc(src: string, documentPath: string): string | null {
    const path = resolveLocalImagePath(src, documentPath);
    return path ? convertFileSrc(path) : null;
}

export function resolvePreviewImages(root: ParentNode, documentPath: string | null): void {
    if (!documentPath) return;
    for (const image of root.querySelectorAll('img[src]')) {
        const src = image.getAttribute('src');
        if (!src) continue;
        const resolved = resolvePreviewImageSrc(src, documentPath);
        if (resolved) image.setAttribute('src', resolved);
    }
}
