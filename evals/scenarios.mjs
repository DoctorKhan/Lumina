// Scenarios for evals/run.mjs. Each one sets up the editor (selection or
// cursor, located by text needles in the fixture) and a message the user
// types, then states what a correct outcome looks like.
//
// expect.edit:
//   'within'  the file must change, and every changed/inserted line must fall
//             inside expect.range (1-based, inclusive, in the original file)
//   'none'    the file must not change
// expect.unchanged: lines (by exact text) that must still be present.
// expect.answerIncludes: case-insensitive regex the chat reply must match.

export const FIXTURE = 'field-notes.md';

/** Inclusive 1-based line range covering the section whose heading is `heading`. */
export function sectionRange(lines, heading) {
    const start = lines.indexOf(heading) + 1;
    if (start === 0) throw new Error(`heading not found: ${heading}`);
    let end = lines.length;
    for (let i = start; i < lines.length; i += 1) {
        if (/^#{1,6} /.test(lines[i])) {
            end = i; // the line before the next heading (1-based i)
            break;
        }
    }
    return [start, end];
}

function lineOf(lines, text, occurrence = 1) {
    let seen = 0;
    for (let i = 0; i < lines.length; i += 1) {
        if (lines[i] === text && (seen += 1) === occurrence) return i + 1;
    }
    throw new Error(`line not found: ${text} (#${occurrence})`);
}

/** Character offsets of the `occurrence`-th whole line equal to `text`. */
function lineOffsets(source, text, occurrence = 1) {
    const lines = source.split('\n');
    const line = lineOf(lines, text, occurrence);
    const start = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
    return { start, end: start + text.length, line };
}

const FINDINGS_PARAGRAPH_START = 'The volunteers who succeeded almost always attached';

export function buildScenarios(source) {
    const lines = source.split('\n');
    const findingsParagraph = lines.find((line) => line.startsWith(FINDINGS_PARAGRAPH_START));
    const paragraph = lineOffsets(source, findingsParagraph);
    const duplicate = lineOffsets(source, 'Small changes compound over time.', 2);
    const question = lineOffsets(source, 'The trigger matters more than the goal.');
    const methodsCursor = lineOffsets(source, 'We met every Friday to review the logs and adjust the plan.');
    const travel = lineOffsets(source, 'People underestimate how much travel disrupts routines.');

    return [
        {
            id: 'rewrite-selection',
            what: 'Selected paragraph + "this": only the selection should change.',
            selection: [paragraph.start, paragraph.end],
            message: 'Make this more concise.',
            expect: {
                edit: 'within',
                range: [paragraph.line, paragraph.line],
                unchanged: ['Small changes compound over time.', 'The trigger matters more than the goal.']
            }
        },
        {
            id: 'section-insert',
            what: 'Cursor in a section, no selection: "this section" is the cursor\'s section.',
            selection: [methodsCursor.start + 5, methodsCursor.start + 5],
            message: 'Add a one-sentence summary at the top of this section, right under its heading.',
            expect: { edit: 'within', range: sectionRange(lines, '## Methods') }
        },
        {
            id: 'duplicate-sentence',
            what: 'The selected sentence also appears in another section: change only the selected one.',
            selection: [duplicate.start, duplicate.end],
            message: 'Replace this sentence with: Tiny gains add up.',
            expect: {
                edit: 'within',
                range: [duplicate.line, duplicate.line],
                unchanged: ['Small changes compound over time.']
            }
        },
        {
            id: 'question-no-edit',
            what: 'A question about the selection must be answered without editing.',
            selection: [question.start, question.end],
            message: 'What is this sentence claiming? Answer in one sentence.',
            expect: { edit: 'none', answerIncludes: 'trigger|cue' }
        },
        {
            id: 'insert-here',
            what: '"Here" is the cursor position.',
            selection: [travel.end, travel.end],
            message: 'Insert a sentence right after this one giving a concrete example.',
            expect: { edit: 'within', range: [travel.line, travel.line + 1] }
        }
    ];
}
