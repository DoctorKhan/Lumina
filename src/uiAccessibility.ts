// Keyboard access for custom controls that were mouse-only: pane resizers
// (ARIA window splitters) and popup menus (Escape to close).

export interface SplitterOptions {
    /** Accessible name, e.g. "Resize editor and preview". */
    label: string;
    /** Current size of the controlled pane, in percent. */
    get(): number;
    /** Apply a new size in percent (already clamped). */
    set(percent: number): void;
    min: number;
    max: number;
    /** Size restored by Home / double-click. */
    defaultValue: number;
    /** Percent per arrow press (Shift multiplies by 5). */
    step?: number;
    /**
     * True when the controlled pane sits to the right of the splitter, so
     * ArrowLeft grows it (e.g. the side pane).
     */
    controlsRightPane?: boolean;
    /** Called after any keyboard / double-click change (e.g. refit terminals). */
    onChange?(): void;
}

export function clampPercent(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/** Next size for a splitter key press, or null when the key isn't handled. */
export function splitterKeyTarget(
    key: string,
    shiftKey: boolean,
    current: number,
    { min, max, defaultValue, step = 2, controlsRightPane = false }: Omit<SplitterOptions, 'label' | 'get' | 'set'>
): number | null {
    const delta = step * (shiftKey ? 5 : 1);
    const grow = controlsRightPane ? 'ArrowLeft' : 'ArrowRight';
    const shrink = controlsRightPane ? 'ArrowRight' : 'ArrowLeft';
    switch (key) {
        case grow:
            return clampPercent(current + delta, min, max);
        case shrink:
            return clampPercent(current - delta, min, max);
        case 'Home':
            return clampPercent(defaultValue, min, max);
        case 'End':
            return max;
        default:
            return null;
    }
}

/** Make a drag handle a focusable ARIA splitter with arrow-key resizing. */
export function makeKeyboardSplitter(element: HTMLElement | null, options: SplitterOptions): void {
    if (!element) return;
    element.removeAttribute('aria-hidden');
    element.setAttribute('role', 'separator');
    element.setAttribute('aria-orientation', 'vertical');
    element.setAttribute('aria-label', options.label);
    element.setAttribute('aria-valuemin', String(options.min));
    element.setAttribute('aria-valuemax', String(options.max));
    element.tabIndex = 0;
    if (!element.title) element.title = `${options.label} (arrow keys; double-click to reset)`;

    const apply = (percent: number) => {
        options.set(percent);
        element.setAttribute('aria-valuenow', String(Math.round(percent)));
        options.onChange?.();
    };
    element.addEventListener('focus', () => {
        element.setAttribute('aria-valuenow', String(Math.round(options.get())));
    });
    element.addEventListener('keydown', (event) => {
        const next = splitterKeyTarget(event.key, event.shiftKey, options.get(), options);
        if (next == null) return;
        event.preventDefault();
        apply(next);
    });
    element.addEventListener('dblclick', () => apply(clampPercent(options.defaultValue, options.min, options.max)));
}

export interface PopupMenu {
    menu: HTMLElement | null;
    button: HTMLElement | null;
    close(): void;
}

/** Escape closes whichever popup menu is open and returns focus to its button. */
export function closeMenusOnEscape(menus: PopupMenu[]): void {
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        for (const { menu, button, close } of menus) {
            if (!menu || menu.classList.contains('hidden')) continue;
            event.preventDefault();
            event.stopPropagation();
            close();
            button?.focus();
            return;
        }
    }, true);
}
