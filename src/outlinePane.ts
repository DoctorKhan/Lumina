// The Contents pane: a collapsible tree of the headings the preview rendered.
//
// Working from rendered headings, not from a search of the source for `#`,
// means the list is exactly what's on the page and a click can go to the
// element itself instead of estimating where its line ended up.

import {
    LONG_OUTLINE_HEADINGS,
    OUTLINE_MIN_HEADINGS,
    filterSections,
    hasTitleSection,
    headingAtOrAbove,
    openSections,
    outlineSections,
    visibleAncestor,
    visibleSections,
    type OutlineEntry,
    type OutlineMode,
    type OutlineSection
} from './documentOutline.ts';

/** A heading this far below the top of the preview already counts as current. */
const READING_MARGIN_PX = 48;

export interface OutlineElements {
    pane: HTMLElement;
    list: HTMLElement;
    filter: HTMLInputElement;
    empty: HTMLElement;
    foldAll: HTMLButtonElement;
    preview: HTMLElement;
}

export interface OutlineHost {
    /** Shows a heading's place in the source; `focus` when the user may type next. */
    showSource(heading: HTMLElement, focus: boolean): void;
    /** The pane was shown or hidden, or the document gained or lost an outline. */
    onChange(): void;
}

interface Heading extends OutlineEntry {
    element: HTMLElement;
}

function headingTitle(element: HTMLElement): string {
    let source: Element = element;
    if (element.querySelector('.katex-mathml')) {
        // KaTeX renders each formula twice, once for screen readers.
        source = element.cloneNode(true) as Element;
        for (const copy of source.querySelectorAll('.katex-mathml')) copy.remove();
    }
    return (source.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function renderedHeadings(preview: HTMLElement): Heading[] {
    return [...preview.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')]
        .filter((element) => !element.closest('.document-frontmatter, .div-hidden, blockquote, li'))
        .map((element) => ({ level: Number(element.tagName[1]), title: headingTitle(element), element }))
        .filter(({ title }) => title);
}

export class OutlinePane {
    private readonly ui: OutlineElements;
    private readonly host: OutlineHost;
    private shownByUser: boolean;
    private headings: Heading[] = [];
    private sections: OutlineSection[] = [];
    private rows: HTMLElement[] = [];
    private open: boolean[] = [];
    private visible: boolean[] = [];
    private matches: boolean[] | null = null;
    private current = -1;
    /** The heading jumped to, held in place until the user scrolls or types. */
    private target = -1;
    private byHand = new Map<string, boolean>();
    private chosenMode: OutlineMode | null = null;

    constructor(ui: OutlineElements, host: OutlineHost, shown: boolean) {
        this.ui = ui;
        this.host = host;
        this.shownByUser = shown;

        ui.list.addEventListener('click', (event) => this.onClick(event));
        ui.list.addEventListener('keydown', (event) => this.onKey(event));
        ui.foldAll.addEventListener('click', () => this.toggleAll());
        ui.filter.addEventListener('input', () => this.refresh());
        ui.filter.addEventListener('keydown', (event) => this.onFilterKey(event));
        const release = (): void => {
            this.target = -1;
        };
        for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) {
            window.addEventListener(type, release, { capture: true, passive: true });
        }
    }

    /** What the user chose, whether or not this document has an outline. */
    get wanted(): boolean {
        return this.shownByUser;
    }

    get hasContent(): boolean {
        return this.headings.length >= OUTLINE_MIN_HEADINGS;
    }

    get shown(): boolean {
        return this.shownByUser && this.hasContent;
    }

    toggle(shown = !this.shownByUser): void {
        this.shownByUser = shown;
        this.track();
        this.refresh();
        this.host.onChange();
    }

    /** Forgets folding and filtering; for when another document is loaded. */
    reset(): void {
        this.byHand.clear();
        this.chosenMode = null;
        this.ui.filter.value = '';
        this.target = -1;
    }

    /** Call after each render of the preview. */
    update(): void {
        const before = this.headings;
        this.headings = renderedHeadings(this.ui.preview);
        const same =
            before.length === this.headings.length &&
            before.every(({ level, title }, i) => level === this.headings[i].level && title === this.headings[i].title);
        if (!same) {
            const focused = this.rows.indexOf(document.activeElement as HTMLElement);
            this.target = -1;
            this.sections = outlineSections(this.headings);
            this.buildRows();
            this.current = -1;
            this.track();
            this.refresh();
            if (focused !== -1) this.rows[Math.min(focused, this.rows.length - 1)]?.focus();
            this.host.onChange();
        }
        this.layoutChanged();
    }

    /** Call when the preview's content moved, as when a diagram is drawn. */
    layoutChanged(): void {
        if (this.target !== -1) this.scrollToTarget();
        this.track();
    }

    /** Finds the section being read. Call as the preview scrolls. */
    track(): void {
        if (!this.shown) return;
        const { preview } = this.ui;
        let next = this.target;
        if (next === -1) {
            const atEnd =
                preview.scrollTop > 0 &&
                preview.scrollTop + preview.clientHeight >= preview.scrollHeight - 2;
            next = atEnd
                ? this.headings.length - 1
                : headingAtOrAbove(this.headings.length, (i) => this.offsetFromTop(i), READING_MARGIN_PX);
        }
        if (next === this.current) return;
        this.current = next;
        this.refresh();
    }

    private offsetFromTop(index: number): number {
        const { preview } = this.ui;
        const padding = parseFloat(getComputedStyle(preview).paddingTop) || 0;
        return (
            this.headings[index].element.getBoundingClientRect().top -
            preview.getBoundingClientRect().top -
            padding
        );
    }

    private scrollToTarget(): void {
        this.ui.preview.scrollTop += this.offsetFromTop(this.target);
    }

    private jump(index: number, focusSource: boolean): void {
        const { element } = this.headings[index];
        // Another document is on its way in; this list is about to change.
        if (!element.isConnected) return;
        const row = this.rows[index];
        const top = row.getBoundingClientRect().top;
        this.host.showSource(element, focusSource);
        this.target = index;
        this.scrollToTarget();
        this.current = index;
        // Going to a section shows what's in it, even if it was folded by hand.
        const { key } = this.sections[index];
        if (this.byHand.get(key) === false) this.byHand.delete(key);
        this.refresh();
        // Folding the section left behind must not move the row just clicked.
        this.ui.list.scrollTop += row.getBoundingClientRect().top - top;
        row.scrollIntoView({ block: 'nearest' });
    }

    private get mode(): OutlineMode {
        return this.chosenMode ?? (this.headings.length >= LONG_OUTLINE_HEADINGS ? 'follow' : 'open');
    }

    private canFold(index: number): boolean {
        return this.sections[index].hasChildren && !(index === 0 && hasTitleSection(this.sections));
    }

    private setOpen(index: number, open: boolean): void {
        if (!this.canFold(index)) return;
        this.byHand.set(this.sections[index].key, open);
        this.refresh({ reveal: false });
    }

    private get anyFolded(): boolean {
        return this.sections.some((_, index) => this.canFold(index) && !this.open[index]);
    }

    private toggleAll(): void {
        this.chosenMode = this.anyFolded ? 'open' : 'follow';
        this.byHand.clear();
        this.refresh();
    }

    private buildRows(): void {
        this.rows = this.headings.map(({ title }, index) => {
            const { depth } = this.sections[index];
            const row = document.createElement('li');
            row.className = 'document-outline-item';
            row.setAttribute('role', 'treeitem');
            row.setAttribute('aria-level', String(depth + 1));
            row.dataset.depth = String(depth);
            row.style.setProperty('--outline-depth', String(Math.min(depth, 5)));
            row.title = title;
            const fold = document.createElement('span');
            fold.className = 'document-outline-fold';
            fold.setAttribute('aria-hidden', 'true');
            fold.classList.toggle('can-fold', this.canFold(index));
            const label = document.createElement('span');
            label.className = 'document-outline-title';
            label.textContent = title;
            row.append(fold, label);
            return row;
        });
        this.ui.list.replaceChildren(...this.rows);
    }

    private refresh({ reveal = true } = {}): void {
        const { pane, filter, empty, foldAll } = this.ui;
        pane.classList.toggle('hidden', !this.shown);
        if (!this.shown) return;

        const long = this.headings.length >= LONG_OUTLINE_HEADINGS;
        filter.hidden = !long;
        if (!long) filter.value = '';
        const query = filter.value.trim();

        this.open = openSections(this.sections, this.current, this.mode, this.byHand);
        if (query) {
            const found = filterSections(this.headings, this.sections, query);
            this.visible = found.visible;
            this.matches = found.matches;
        } else {
            this.visible = visibleSections(this.sections, this.open);
            this.matches = null;
        }
        empty.hidden = !query || this.visible.includes(true);

        const active = visibleAncestor(this.sections, this.visible, this.current);
        const focused = this.rows.indexOf(document.activeElement as HTMLElement);
        const tabStop = focused !== -1 && this.visible[focused] ? focused : Math.max(active, this.visible.indexOf(true));
        this.rows.forEach((row, index) => {
            row.hidden = !this.visible[index];
            row.tabIndex = index === tabStop ? 0 : -1;
            row.classList.toggle('is-active', index === active);
            row.classList.toggle('is-context', this.matches !== null && !this.matches[index]);
            if (index === active) row.setAttribute('aria-current', 'location');
            else row.removeAttribute('aria-current');
            if (this.canFold(index)) row.setAttribute('aria-expanded', String(query ? true : this.open[index]));
        });
        if (focused !== -1 && !this.visible[focused]) this.rows[tabStop]?.focus();

        const folded = this.anyFolded;
        const label = folded ? 'Expand all sections' : 'Collapse sections';
        foldAll.hidden = Boolean(query) || !this.sections.some((_, index) => this.canFold(index));
        foldAll.title = label;
        foldAll.setAttribute('aria-label', label);
        foldAll.classList.toggle('will-expand', folded);
        if (reveal && active !== -1) this.rows[active].scrollIntoView({ block: 'nearest' });
    }

    private onClick(event: MouseEvent): void {
        const { target } = event;
        if (!(target instanceof Element)) return;
        const index = this.rows.indexOf(target.closest('.document-outline-item') as HTMLElement);
        if (index === -1) return;
        if (target.closest('.can-fold') && !this.matches) this.setOpen(index, !this.open[index]);
        else this.jump(index, true);
    }

    private focusVisible(from: number, step: 1 | -1): void {
        for (let index = from; index >= 0 && index < this.rows.length; index += step) {
            if (!this.visible[index]) continue;
            for (const row of this.rows) row.tabIndex = -1;
            this.rows[index].tabIndex = 0;
            this.rows[index].focus();
            return;
        }
        if (step === -1 && !this.ui.filter.hidden) this.ui.filter.focus();
    }

    private onKey(event: KeyboardEvent): void {
        const index = this.rows.indexOf(document.activeElement as HTMLElement);
        if (index === -1 || event.metaKey || event.ctrlKey || event.altKey) return;
        const isOpen = this.matches !== null || this.open[index];
        const { parent, hasChildren } = this.sections[index];
        switch (event.key) {
            case 'ArrowDown':
                this.focusVisible(index + 1, 1);
                break;
            case 'ArrowUp':
                this.focusVisible(index - 1, -1);
                break;
            case 'Home':
                this.focusVisible(0, 1);
                break;
            case 'End':
                this.focusVisible(this.rows.length - 1, -1);
                break;
            case 'ArrowRight':
                if (hasChildren && !isOpen) this.setOpen(index, true);
                else if (hasChildren) this.focusVisible(index + 1, 1);
                break;
            case 'ArrowLeft':
                if (isOpen && this.canFold(index) && !this.matches) this.setOpen(index, false);
                else if (parent !== -1) this.focusVisible(parent, -1);
                break;
            case 'Enter':
            case ' ':
                this.jump(index, false);
                break;
            default:
                return;
        }
        event.preventDefault();
    }

    private onFilterKey(event: KeyboardEvent): void {
        if (event.isComposing) return;
        if (event.key === 'Escape' && this.ui.filter.value) {
            event.stopPropagation();
            this.ui.filter.value = '';
            this.refresh();
        } else if (event.key === 'ArrowDown') {
            this.focusVisible(0, 1);
        } else if (event.key === 'Enter') {
            const first = this.matches?.indexOf(true) ?? -1;
            if (first !== -1) this.jump(first, false);
        } else {
            return;
        }
        event.preventDefault();
    }
}
