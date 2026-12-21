// Help > Keyboard Shortcuts. The menu bar itself is built in
// src-tauri/src/lib.rs (`build_app_menu`); a test checks that every shortcut
// there is listed here.

import { isMacOS } from './platform.ts';

export interface ShortcutGroup {
    title: string;
    /** [accelerator in Tauri syntax, what it does] */
    shortcuts: [string, string][];
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
    {
        title: 'File',
        shortcuts: [
            ['CmdOrCtrl+T', 'New tab'],
            ['CmdOrCtrl+N', 'New window'],
            ['CmdOrCtrl+O', 'Open'],
            ['CmdOrCtrl+S', 'Save'],
            ['CmdOrCtrl+Shift+S', 'Save as'],
            ['CmdOrCtrl+Alt+C', 'Copy path'],
            ['CmdOrCtrl+P', 'Export as PDF']
        ]
    },
    {
        title: 'Edit',
        shortcuts: [
            ['CmdOrCtrl+Z', 'Undo'],
            ['CmdOrCtrl+Shift+Z', 'Redo'],
            ['CmdOrCtrl+Shift+C', 'Copy as HTML'],
            ['CmdOrCtrl+F', 'Find'],
            ['CmdOrCtrl+Alt+F', 'Find and replace'],
            ['CmdOrCtrl+G', 'Find next'],
            ['CmdOrCtrl+Shift+G', 'Find previous']
        ]
    },
    {
        title: 'View',
        shortcuts: [
            ['CmdOrCtrl+Alt+1', 'Outline'],
            ['CmdOrCtrl+Alt+2', 'Source'],
            ['CmdOrCtrl+Alt+3', 'Files'],
            ['CmdOrCtrl+Alt+4', 'Git'],
            ['CmdOrCtrl+`', 'Terminal'],
            ['CmdOrCtrl+Alt+5', 'Assistant']
        ]
    }
];

/** `CmdOrCtrl+Alt+F` → `⌥⌘F` on macOS, `Ctrl+Alt+F` elsewhere. */
export function formatShortcut(accelerator: string, mac: boolean = isMacOS): string {
    if (!mac) return accelerator.replace('CmdOrCtrl', 'Ctrl');
    const parts = accelerator.split('+');
    const key = parts[parts.length - 1];
    return [
        parts.includes('Alt') ? '⌥' : '',
        parts.includes('Shift') ? '⇧' : '',
        parts.includes('CmdOrCtrl') ? '⌘' : '',
        key
    ].join('');
}

/** The formatted shortcut for a View-menu pane, e.g. `⌥⌘3` for Files. */
export function paneShortcut(pane: string, mac: boolean = isMacOS): string {
    const view = SHORTCUT_GROUPS.find((group) => group.title === 'View');
    const entry = view?.shortcuts.find(([, label]) => label === pane);
    return entry ? formatShortcut(entry[0], mac) : '';
}

/** Toolbar tooltip: `Show Files (⌥⌘3)`. */
export function paneToggleTitle(pane: string, shown: boolean, name: string = pane): string {
    return `${shown ? 'Hide' : 'Show'} ${name} (${paneShortcut(pane)})`;
}

let openDialog: HTMLDialogElement | null = null;

export function showKeyboardShortcuts(): void {
    if (openDialog) return;
    const dialog = document.createElement('dialog');
    openDialog = dialog;
    dialog.className = 'shortcuts-dialog';
    dialog.setAttribute('aria-label', 'Keyboard shortcuts');

    const groups = document.createElement('div');
    groups.className = 'shortcuts-groups';
    for (const group of SHORTCUT_GROUPS) {
        const section = document.createElement('section');
        const title = document.createElement('h2');
        title.textContent = group.title;
        const list = document.createElement('dl');
        for (const [accelerator, label] of group.shortcuts) {
            const row = document.createElement('div');
            const name = document.createElement('dt');
            name.textContent = label;
            const keys = document.createElement('dd');
            keys.textContent = formatShortcut(accelerator);
            row.append(name, keys);
            list.append(row);
        }
        section.append(title, list);
        groups.append(section);
    }

    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'shortcuts-done';
    done.textContent = 'Done';
    done.addEventListener('click', () => dialog.close());

    dialog.append(groups, done);
    // A click on the dialog element itself is a click on its backdrop.
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
        dialog.remove();
        openDialog = null;
    });
    document.body.append(dialog);
    dialog.showModal();
}
