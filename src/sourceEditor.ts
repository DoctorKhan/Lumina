// The Markdown source pane: CodeMirror 6 behind the small, textarea-like
// interface the rest of the app uses.
//
// A <textarea> relays out the text before the caret on every keystroke in
// WebKit once a long document has been rewritten through `.value` (~400 ms per
// key near the end of a 640 KB book). CodeMirror only lays out what is on
// screen, and knows the exact position of every line for jumps and scroll sync.

import { history, isolateHistory, redo, redoDepth, standardKeymap, undo, undoDepth } from '@codemirror/commands';
import {
    Annotation,
    EditorState,
    Prec,
    StateEffect,
    StateField,
    type Extension,
    type Range as DecorationRange
} from '@codemirror/state';
import {
    Decoration,
    EditorView,
    drawSelection,
    keymap,
    placeholder,
    type DecorationSet
} from '@codemirror/view';
import { replacedSpan } from './textDiff.ts';

export interface TextMatch {
    start: number;
    end: number;
}

type Listener = (event: Event) => void;

/** Marks changes made by the app; like a textarea, those fire no `input`. */
const programmatic = Annotation.define<boolean>();

const setFindMatches = StateEffect.define<{ matches: readonly TextMatch[]; current: number }>();
const matchMark = Decoration.mark({ class: 'cm-find-match' });
const currentMark = Decoration.mark({ class: 'cm-find-match cm-find-current' });

const findMatches = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(decorations, transaction) {
        let next = decorations.map(transaction.changes);
        for (const effect of transaction.effects) {
            if (!effect.is(setFindMatches)) continue;
            const { matches, current } = effect.value;
            const length = transaction.newDoc.length;
            const ranges: DecorationRange<Decoration>[] = [];
            matches.forEach(({ start, end }, index) => {
                if (start < end && end <= length) {
                    ranges.push((index === current ? currentMark : matchMark).range(start, end));
                }
            });
            next = Decoration.set(ranges);
        }
        return next;
    },
    provide: (field) => EditorView.decorations.from(field)
});

export class SourceEditor {
    private readonly view: EditorView;
    private readonly extensions: Extension;
    private readonly listeners = new Map<string, Listener[]>();
    private cachedDoc: EditorState['doc'] | null = null;
    private cachedText = '';

    constructor(host: HTMLElement, options: { placeholder?: string } = {}) {
        this.extensions = [
            // Runs before CodeMirror's own keys, so list handling can claim
            // Enter and Tab by calling preventDefault().
            Prec.highest(
                EditorView.domEventHandlers({
                    keydown: (event) => {
                        this.emit('keydown', event);
                        return event.defaultPrevented;
                    }
                })
            ),
            history(),
            drawSelection(),
            keymap.of(standardKeymap),
            EditorView.lineWrapping,
            EditorView.contentAttributes.of({
                'aria-label': 'Markdown source',
                spellcheck: 'false',
                autocorrect: 'off',
                autocapitalize: 'off'
            }),
            placeholder(options.placeholder ?? ''),
            findMatches,
            EditorView.updateListener.of((update) => {
                if (update.transactions.some((tr) => tr.annotation(programmatic))) return;
                if (update.docChanged) this.emit('input', new Event('input'));
                else if (update.selectionSet && !update.state.selection.main.empty) {
                    this.emit('select', new Event('select'));
                }
            })
        ];
        this.view = new EditorView({
            state: EditorState.create({ extensions: this.extensions }),
            parent: host
        });
    }

    private emit(type: string, event: Event): void {
        for (const listener of this.listeners.get(type) ?? []) {
            if (event.defaultPrevented) return;
            listener(event);
        }
    }

    get value(): string {
        const { doc } = this.view.state;
        if (doc !== this.cachedDoc) {
            this.cachedText = doc.toString();
            this.cachedDoc = doc;
        }
        return this.cachedText;
    }

    /** Replaces the text, touching only the span that differs. */
    set value(next: string) {
        const span = replacedSpan(this.value, next.replace(/\r\n?/g, '\n'));
        if (!span) return;
        this.view.dispatch({ changes: span, annotations: programmatic.of(true) });
    }

    /** Loads a different document: caret and scroll at the top, no undo history. */
    load(text: string): void {
        this.view.setState(EditorState.create({ doc: text, extensions: this.extensions }));
        this.view.scrollDOM.scrollTop = 0;
    }

    get selectionStart(): number {
        return this.view.state.selection.main.from;
    }

    get selectionEnd(): number {
        return this.view.state.selection.main.to;
    }

    setSelectionRange(start: number, end: number): void {
        const { length } = this.view.state.doc;
        const clamp = (offset: number): number => Math.max(0, Math.min(offset, length));
        this.view.dispatch({
            selection: { anchor: clamp(start), head: clamp(end) },
            annotations: programmatic.of(true)
        });
    }

    get hasFocus(): boolean {
        return this.view.hasFocus;
    }

    focus(): void {
        this.view.focus();
    }

    undo(): boolean {
        return undo(this.view);
    }

    redo(): boolean {
        return redo(this.view);
    }

    get canUndo(): boolean {
        return undoDepth(this.view.state) > 0;
    }

    get canRedo(): boolean {
        return redoDepth(this.view.state) > 0;
    }

    /** Makes the next change its own undo step. */
    startUndoStep(): void {
        this.view.dispatch({ annotations: [isolateHistory.of('full'), programmatic.of(true)] });
    }

    get scrollTop(): number {
        return this.view.scrollDOM.scrollTop;
    }

    set scrollTop(top: number) {
        this.view.scrollDOM.scrollTop = top;
    }

    /** How far through the document the view is scrolled, from 0 to 1. */
    get scrollRatio(): number {
        const { scrollTop, scrollHeight, clientHeight } = this.view.scrollDOM;
        return scrollHeight > clientHeight ? scrollTop / (scrollHeight - clientHeight) : 0;
    }

    /** 0-based source line at the top of the view; fractional within a wrapped line. */
    get topLine(): number {
        const height = Math.max(0, this.view.scrollDOM.scrollTop - this.view.documentPadding.top);
        const block = this.view.lineBlockAtHeight(height);
        const line = this.view.state.doc.lineAt(block.from).number - 1;
        const fraction = block.height > 0 ? (height - block.top) / block.height : 0;
        return line + Math.max(0, Math.min(fraction, 1));
    }

    /** Puts a 0-based, possibly fractional, line at the top of the view. */
    scrollToLine(line: number): void {
        if (line <= 0) {
            this.view.scrollDOM.scrollTop = 0;
            return;
        }
        const { doc } = this.view.state;
        const whole = Math.min(Math.floor(line), doc.lines - 1);
        const { from } = doc.line(whole + 1);
        this.view.dispatch({ effects: EditorView.scrollIntoView(from, { y: 'start', yMargin: 0 }) });
        // Reading coordinates applies the pending scroll now, not next frame.
        this.view.coordsAtPos(from);
        const within = Math.min(line - whole, 1) * this.view.lineBlockAt(from).height;
        if (within > 0) this.view.scrollDOM.scrollTop += within;
    }

    /** 0-based source line containing `offset`. */
    lineAt(offset: number): number {
        const { doc } = this.view.state;
        return doc.lineAt(Math.max(0, Math.min(offset, doc.length))).number - 1;
    }

    /** Scrolls so that `offset` sits in the middle, or near the top, of the view. */
    reveal(offset: number, y: 'center' | 'start' = 'center'): void {
        const position = Math.max(0, Math.min(offset, this.view.state.doc.length));
        this.view.dispatch({ effects: EditorView.scrollIntoView(position, { y, yMargin: 24 }) });
        // Reading coordinates applies the pending scroll now, not next frame.
        this.view.coordsAtPos(position);
    }

    showFindMatches(matches: readonly TextMatch[], current: number): void {
        this.view.dispatch({
            effects: setFindMatches.of({ matches, current }),
            annotations: programmatic.of(true)
        });
    }

    addEventListener(type: string, listener: Listener, options?: AddEventListenerOptions): void {
        if (type === 'input' || type === 'select' || type === 'keydown') {
            this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
        } else if (type === 'scroll') {
            this.view.scrollDOM.addEventListener(type, listener, options);
        } else {
            this.view.contentDOM.addEventListener(type, listener, options);
        }
    }
}
