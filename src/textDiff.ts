/** The single span that turns one text into another. Pure. */
export interface ReplacedSpan {
    from: number;
    to: number;
    insert: string;
}

/** Null when the texts are equal. */
export function replacedSpan(before: string, after: string): ReplacedSpan | null {
    if (before === after) return null;
    const shorter = Math.min(before.length, after.length);
    let prefix = 0;
    while (prefix < shorter && before.charCodeAt(prefix) === after.charCodeAt(prefix)) prefix += 1;
    let suffix = 0;
    while (
        suffix < shorter - prefix &&
        before.charCodeAt(before.length - 1 - suffix) === after.charCodeAt(after.length - 1 - suffix)
    ) {
        suffix += 1;
    }
    return {
        from: prefix,
        to: before.length - suffix,
        insert: after.slice(prefix, after.length - suffix)
    };
}
