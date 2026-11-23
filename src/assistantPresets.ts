// One-click prompts for the assistant panes. Each is sent as an ordinary
// message, so the editor context (file, section, selection) rides along.

export interface AssistantPreset {
    label: string;
    prompt: string;
}

export const ASSISTANT_PRESETS: readonly AssistantPreset[] = [
    {
        label: 'Improve writing',
        prompt: 'Improve the clarity, flow and tone of the selection (or the current section if nothing is selected). Preserve the meaning and the Markdown structure, and edit the file directly.'
    },
    {
        label: 'Summarize',
        prompt: 'Summarize the selection (or the whole document if nothing is selected) as concise bullet points. Reply in chat; do not edit the file.'
    },
    {
        label: 'Fix Markdown',
        prompt: 'Fix Markdown formatting problems in the selection (or the whole document if nothing is selected): list hierarchy, task lists, tables, Mermaid and LaTeX. Change nothing else, and edit the file directly.'
    },
    {
        label: 'Explain math',
        prompt: 'Explain the LaTeX/math in the selection (or the current section) in plain language, and flag notation problems. Reply in chat; do not edit the file.'
    },
    {
        label: 'Create outline',
        prompt: 'Create a clean hierarchical outline of the document. Reply in chat; do not edit the file.'
    }
];
