// Which menu commands can't do anything right now. The native menu grays them
// out (`apply_unavailable` in src-tauri/src/lib.rs) and matching in-app buttons
// are disabled, so a command never fails with only a status message.

export interface CommandContext {
    /** The document is a file on disk. */
    hasPath: boolean;
    hasText: boolean;
    hasSelection: boolean;
    hasHeadings: boolean;
    canUndo: boolean;
    canRedo: boolean;
    /** Another file was open last, so there is something to reopen. */
    canReopenLast: boolean;
    hasRecentFiles: boolean;
    /** The selected assistant has a file to load back. */
    hasAssistantFile: boolean;
}

type Rule = [command: string, available: (context: CommandContext) => boolean];

const RULES: Rule[] = [
    ['lumina_open_last_file', (c) => c.canReopenLast],
    ['lumina_clear_recent', (c) => c.hasRecentFiles],
    ['lumina_revert', (c) => c.hasPath],
    ['lumina_copy_path', (c) => c.hasPath],
    ['lumina_export_pdf', (c) => c.hasText],
    ['lumina_undo', (c) => c.canUndo],
    ['lumina_redo', (c) => c.canRedo],
    ['lumina_copy_html', (c) => c.hasText],
    ['lumina_convert_latex', (c) => c.hasText],
    ['lumina_toggle_outline', (c) => c.hasHeadings],
    ['lumina_ai_context', (c) => c.hasSelection],
    ['lumina_ai_pull_file', (c) => c.hasAssistantFile],
    ['lumina_ai_apply_clipboard', (c) => c.hasSelection]
];

export function unavailableCommands(context: CommandContext): string[] {
    return RULES.filter(([, available]) => !available(context)).map(([command]) => command);
}

/** True while typing somewhere other than the document, such as a chat box. */
export function isTextField(element: Element | null): element is HTMLInputElement | HTMLTextAreaElement {
    return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
}
