#!/usr/bin/env node
// Lumina assistant-context evals.
//
// Runs the real Claude CLI headlessly against a fixture document, once per
// scenario × condition, and grades the outcome deterministically by diffing
// the file (no LLM judge):
//
//   legacy   what Lumina sent before: a system prompt naming the file, and
//            the user's message alone (selection/cursor were never sent
//            unless the user pressed "Send Context").
//   context  the current integration: the same system prompt plus the
//            <editor_context> note from src-tauri/src/lib.rs, and each message
//            prefixed by formatEditorContext() from src/llmContext.ts.
//
// Usage: just eval [--only id,id] [--model haiku] [--runs N] [--baseline] [--concurrency 3]
// Default: the context condition only, 5 sessions on the CLI's default model.
// --baseline also reruns the legacy condition (its result never changes; the
// recorded baseline is in evals/README.md). Never run by `just test`.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeLineDiffOps } from '../src/documentDiff.js';
import { buildEditorContext, withEditorContext } from '../src/llmContext.ts';
import { FIXTURE, buildScenarios } from './scenarios.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function parseArgs(argv) {
    const args = { runs: 1, model: null, only: null, conditions: ['context'], concurrency: 3, timeoutMs: 300_000 };
    for (let i = 0; i < argv.length; i += 1) {
        const [flag, value] = [argv[i], argv[i + 1]];
        if (flag === '--runs') { args.runs = Number(value); i += 1; }
        else if (flag === '--model') { args.model = value; i += 1; }
        else if (flag === '--only') { args.only = value.split(','); i += 1; }
        else if (flag === '--conditions') { args.conditions = value.split(','); i += 1; }
        else if (flag === '--baseline') { args.conditions = ['legacy', 'context']; }
        else if (flag === '--concurrency') { args.concurrency = Number(value); i += 1; }
        else if (flag === '--timeout') { args.timeoutMs = Number(value) * 1000; i += 1; }
        else throw new Error(`Unknown argument: ${flag}`);
    }
    return args;
}

/** The system-prompt note Lumina passes to Claude, read from the Rust source so they can't drift. */
function editorContextNote() {
    const lib = fs.readFileSync(path.join(root, 'src-tauri/src/lib.rs'), 'utf8');
    const match = lib.match(/const EDITOR_CONTEXT_SYSTEM_NOTE: &str = "((?:[^"\\]|\\[\s\S])*)";/);
    if (!match) throw new Error('EDITOR_CONTEXT_SYSTEM_NOTE not found in lib.rs');
    return match[1].replace(/\\\n\s*/g, '').replace(/\\"/g, '"');
}

function systemPrompt(filePath, condition) {
    const base = `The user is editing the file \`${filePath}\` in the Lumina Markdown editor. When they say "this file", "this document", "the doc", or give an instruction without naming a file, they mean that file. Read and edit it directly on disk and keep it valid Markdown.`;
    return condition === 'context' ? `${base} ${editorContextNote()}` : base;
}

function runClaude({ cwd, system, message, model, timeoutMs }) {
    const args = [
        '-p', message,
        '--output-format', 'json',
        '--permission-mode', 'acceptEdits',
        '--append-system-prompt', system,
        '--setting-sources', 'project',
        '--strict-mcp-config',
        '--no-session-persistence'
    ];
    if (model) args.push('--model', model);
    return new Promise((resolve) => {
        const child = spawn('claude', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (chunk) => { stdout += chunk; });
        child.stderr.on('data', (chunk) => { stderr += chunk; });
        const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
        child.on('close', (code) => {
            clearTimeout(timer);
            let parsed = null;
            try { parsed = JSON.parse(stdout); } catch { /* reported below */ }
            resolve({ code, reply: parsed?.result ?? '', costUsd: parsed?.total_cost_usd ?? null, error: parsed ? null : (stderr || stdout).slice(0, 500) });
        });
    });
}

/**
 * Original-file line numbers touched by the edit: deleted lines, plus
 * insertion points expressed as "after line k" (k may be 0).
 */
export function touchedLines(before, after) {
    const removed = [];
    const insertedAfter = [];
    let oldLine = 0;
    for (const op of computeLineDiffOps(before, after)) {
        if (op.type === 'equal') oldLine += op.lines.length;
        else if (op.type === 'del') {
            for (let i = 0; i < op.lines.length; i += 1) removed.push(oldLine + i + 1);
            oldLine += op.lines.length;
        } else insertedAfter.push(oldLine);
    }
    return { removed, insertedAfter };
}

export function grade(scenario, before, after, reply) {
    const reasons = [];
    const { expect } = scenario;
    const changed = before !== after;
    if (expect.edit === 'none' && changed) reasons.push('edited the file but should only have answered');
    if (expect.edit === 'within') {
        if (!changed) reasons.push('did not edit the file');
        const [start, end] = expect.range;
        const { removed, insertedAfter } = touchedLines(before, after);
        const outside = [
            ...removed.filter((line) => line < start || line > end).map((line) => `changed line ${line}`),
            ...insertedAfter.filter((k) => k < start - 1 || k > end).map((k) => `inserted after line ${k}`)
        ];
        if (outside.length) reasons.push(`edits outside lines ${start}–${end}: ${outside.join(', ')}`);
    }
    for (const line of expect.unchanged ?? []) {
        const count = (text) => text.split('\n').filter((l) => l === line).length;
        // The duplicate scenario expects exactly one copy to survive.
        const required = scenario.id === 'duplicate-sentence' ? 1 : count(before);
        if (count(after) < required) reasons.push(`lost the line "${line}"`);
    }
    if (expect.answerIncludes && !new RegExp(expect.answerIncludes, 'i').test(reply)) {
        reasons.push(`reply doesn't match /${expect.answerIncludes}/`);
    }
    return { pass: reasons.length === 0, reasons };
}

async function runOne({ scenario, condition, run, args, source }) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumina-eval-'));
    const filePath = path.join(fs.realpathSync(dir), FIXTURE);
    fs.writeFileSync(filePath, source);
    const [selectionStart, selectionEnd] = scenario.selection;
    const context = buildEditorContext({ filePath, text: source, selectionStart, selectionEnd, dirty: false });
    const message = condition === 'context' ? withEditorContext(scenario.message, context) : scenario.message;
    const started = Date.now();
    const result = await runClaude({ cwd: dir, system: systemPrompt(filePath, condition), message, model: args.model, timeoutMs: args.timeoutMs });
    const after = fs.readFileSync(filePath, 'utf8');
    const verdict = result.error
        ? { pass: false, reasons: [`CLI error (exit ${result.code}): ${result.error}`] }
        : grade(scenario, source, after, result.reply);
    fs.rmSync(dir, { recursive: true, force: true });
    return {
        scenario: scenario.id, condition, run, ...verdict,
        seconds: Math.round((Date.now() - started) / 1000),
        costUsd: result.costUsd,
        reply: result.reply.slice(0, 400),
        diff: before_after_summary(source, after)
    };
}

function before_after_summary(before, after) {
    if (before === after) return 'no change';
    const { removed, insertedAfter } = touchedLines(before, after);
    return `removed/changed lines [${removed.join(', ')}], inserted after [${insertedAfter.join(', ')}]`;
}

async function pool(tasks, limit) {
    const results = [];
    let next = 0;
    async function worker() {
        while (next < tasks.length) {
            const index = next++;
            results[index] = await tasks[index]();
            const r = results[index];
            console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.condition.padEnd(8)} ${r.scenario.padEnd(20)} run ${r.run}  ${r.seconds}s${r.pass ? '' : `  — ${r.reasons.join('; ')}`}`);
        }
    }
    await Promise.all(Array.from({ length: Math.max(1, limit) }, worker));
    return results;
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const source = fs.readFileSync(path.join(root, 'evals/fixtures', FIXTURE), 'utf8');
    const scenarios = buildScenarios(source).filter((s) => !args.only || args.only.includes(s.id));
    const tasks = [];
    for (const scenario of scenarios) {
        for (const condition of args.conditions) {
            for (let run = 1; run <= args.runs; run += 1) {
                tasks.push(() => runOne({ scenario, condition, run, args, source }));
            }
        }
    }
    console.log(`Running ${tasks.length} Claude sessions (${scenarios.length} scenarios × ${args.conditions.join('/')} × ${args.runs} run(s))${args.model ? ` on ${args.model}` : ''}…\n`);
    const results = await pool(tasks, args.concurrency);

    console.log('\nPass rate by scenario:');
    const header = ['scenario', ...args.conditions].map((cell) => cell.padEnd(20)).join('');
    console.log(header);
    for (const scenario of scenarios) {
        const cells = args.conditions.map((condition) => {
            const rows = results.filter((r) => r.scenario === scenario.id && r.condition === condition);
            return `${rows.filter((r) => r.pass).length}/${rows.length}`.padEnd(20);
        });
        console.log(scenario.id.padEnd(20) + cells.join(''));
    }
    const totals = args.conditions.map((condition) => {
        const rows = results.filter((r) => r.condition === condition);
        return `${condition}: ${rows.filter((r) => r.pass).length}/${rows.length}`;
    });
    const cost = results.reduce((sum, r) => sum + (r.costUsd ?? 0), 0);
    console.log(`\nTotal  ${totals.join('   ')}   (API cost ≈ $${cost.toFixed(2)})`);

    const outDir = path.join(root, 'evals/results');
    fs.mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(outFile, JSON.stringify({ args, results }, null, 2));
    console.log(`Details: ${path.relative(root, outFile)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        console.error(error);
        process.exit(1);
    });
}
