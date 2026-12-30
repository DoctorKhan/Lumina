# Lumina Roadmap

Agents: read this before starting work. When a task touches an item here, follow
its rules; when you finish a step, tick it and add a one-line note with the date.

## 1. Move the frontend to TypeScript, incrementally (active)

**Why.** Most of Lumina is untyped JavaScript, and `src/main.js` alone is ~7,500
lines. That is where agent-made edits break things silently. Type errors give an
agent precise, fast feedback before anything runs, the same advantage Rust's
compiler already gives the backend. Rust is not the bottleneck (incremental
compile ~6s); the frontend is where most iteration happens.

**Non-goals.** No big-bang rewrite. No language switch (Go, Elixir, etc.). No
moving UI logic into Rust; keep Rust for work that needs speed or OS access
(file watching, PTY, very large document parsing).

**Steps**
- [ ] Add `typescript` as a dev dependency, a `tsconfig.json` (`allowJs`,
      `noEmit`, `strict` for `.ts` files, `checkJs: false` so existing JS is not
      flagged), a `pnpm typecheck` script, and a `just typecheck` recipe.
      Vite already compiles `.ts` with no extra config.
- [ ] Run `typecheck` in `just test` and in CI so type errors block like test failures.
- [x] `node --test` can import `.ts` modules directly (Node 22.22 strips types
      natively; verified 2026-11-04). Use erasable-only TS syntax (no `enum`,
      no `namespace`, no parameter properties) so this keeps working.
- [ ] Convert the small pure modules first (`previewMath`, `previewLinks`,
      `previewIncremental`, `htmlEscape`, `documentDiff`, `installProgressParse`, …).
- [ ] Split `main.js` into typed modules by feature (preview pipeline, file I/O,
      terminal, Claude chat, update/install), one feature per change, tests green
      after each.
- [ ] Type the Tauri `invoke` boundary: one typed wrapper per Rust command, so
      frontend/backend contract drift is a type error.
- [ ] Once most code is `.ts`, turn on `checkJs` for what remains, then retire it.

**Rules while this is in progress**
- New frontend modules are written in TypeScript (`.ts`).
- When you substantially change a JS module, convert it to `.ts` in the same change
  if it is small; otherwise leave it and note it here.
- Don't add new features to `main.js`; put them in a new typed module and import it.
- Don't use `any` to silence errors; use `unknown` and narrow, or a precise type.

## 2. Known issues

- [x] Preview can't show images next to the document (`![](diagram.png)`):
      document-relative image paths now use Tauri's asset protocol through
      `convertFileSrc`, and the CSP allows asset-protocol images (2026-12-15).

## Done

- 2026-12-30: Reloads keep your place (`src/reloadPosition.ts`). Disk changes,
  assistant edits and reverts go through `replaceTextInPlace`: caret, selection
  and both panes' scroll follow the text they were at, or the most similar line.
  Each file's place is also saved (`src/readingPlaces.ts`) and restored when it
  opens again, found by its surrounding text if the file changed meanwhile.
  Don't use `editor.load` or `setEditorContent` for the document already open.

- 2026-12-30: Text selected in the preview is the assistant's selection too
  (`src/previewSelection.ts`). It is mapped to its exact Markdown and made the
  source editor's selection, so chips, context and editor tools need no second
  path. Where rendered text can't be matched with certainty, the whole block is
  selected. The context block also tells every assistant to edit the file on disk.

- 2026-12-21: Confirmations use `confirmAction`. `window.confirm` returns a promise
  under Tauri, so every "are you sure" used to pass, including closing an unsaved
  untitled document. Install from Local Build now finds the checkout by itself.

- 2026-12-21: Pandoc fenced divs (`src/previewDivs.ts`): `:::` lines are tokens
  of their own, `.audio-only` is hidden, `.center` centers, callouts get a label.
  Lex documents with `lexBlocks`, not `marked.lexer`. Local images now really
  load: the asset protocol is on with an empty scope, and `allow_preview_images`
  admits only the image files a document uses.

- 2026-12-21: Contents pane rebuilt (`src/outlinePane.ts` for the DOM,
  `src/documentOutline.ts` for the tree). It lists the headings the preview
  rendered and jumps to those elements, holding them in place while diagrams and
  images load. `toSourceLines` corrects block lines after `\[…\]` formulas, which
  also fixes scroll sync and find. 20+ headings: chapters fold and follow reading.

- 2026-12-21: Editing in the preview (`src/previewEdit.ts`). Double-click edits a
  paragraph's or heading's Markdown in place; other blocks jump to the source.
  Edits are source text written through `replaceEditorRange`, never HTML turned
  back into Markdown. The preview doesn't render while an edit is open, and an
  edit whose text changed elsewhere is refused, not merged. Lists could come next.

- 2026-12-21: Commands that can do nothing are grayed out: rules in
  `src/commandAvailability.ts`, applied to the native menu by `apply_unavailable`.
  Toolbar panes follow the View menu's order and names, and the assistant button
  shows its name. Reopen Last File no longer loads over the open document.

- 2026-12-21: Menu bar follows the macOS standard layout (`build_app_menu` in
  `src-tauri/src/lib.rs`): Hide/Services, a Find submenu, every pane under View,
  the assistant picker under Assistant. Help opens in its own tab, new tabs start
  empty, and Help > Keyboard Shortcuts (`src/keyboardShortcuts.ts`) must list
  every menu shortcut (`test/app-menu.test.js`).

- 2026-12-21: Background updates on macOS. A new release is downloaded and checked
  in the background (`src-tauri/src/app_update.rs`, `src/appUpdate.ts`); the badge
  then says "Restart to update". A release whose download is still being built is
  `pending`: nothing is offered and the app looks again every 2 minutes. Only if
  the download never appears (1 hour) does it fall back to `install.sh`.

- 2026-12-21: Large documents. The source pane is CodeMirror behind
  `src/sourceEditor.ts` (replaces the textarea, its measuring mirrors and the
  snapshot undo stack). `src/markedBlockGuards.ts` stops WebKit rescanning the
  whole document per paragraph; `test/webkit-speed.test.js` guards it, since Node
  doesn't show the problem. `src/previewBlocks.ts` maps preview elements to exact
  source lines and re-lexes only the edited prose. Find drives both panes at any
  size (`src/findMatches.ts`, `src/previewFind.ts`). CSS `content-visibility` was
  left out: relayout is ~13 ms, and it would make scroll-sync positions estimates.

- 2026-11-23: Assistant integration. Every message carries an `<editor_context>`
  snapshot (`src/llmContext.ts`, chip above each composer), the buffer is saved
  before each turn, assistant edits open a diff review with Keep / Revert
  (`src/assistantEdits.ts`), and Claude gets Lumina's editor as an MCP server
  (`src-tauri/src/editor_mcp.rs` + `src/editorMcpTools.ts`: editor state,
  unsaved text, preview diagnostics, reviewable edits). `just eval` runs the real
  Claude CLI against fixture scenarios (`evals/`): legacy 0/5 vs context 15/15.

- 2026-11-21: Preview renders the whole document (windowed preview removed);
  Mermaid diagrams render lazily as they scroll into view.

- 2026-11-20: Native document tabs. Each document is its own window grouped into
  macOS tabs (`src-tauri/src/document_windows.rs`); terminals, assistants, and
  file watchers are per window (`WindowSession`), and events are sent with
  `emit_to` to one window (`listenToWindow` in `src/documentWindow.ts`). Header
  slimmed to one toolbar plus a bottom status bar. First new TS modules:
  `documentWindow.ts`, `documentTitle.ts` (not typechecked until step 1 lands).

- 2026-11-04: Mermaid node labels rendered blank (top-level `htmlLabels: false` fix
  in `src/previewLoaders.js`).
- 2026-11-04: Build/release simplified: `just install` (~20s incremental), pnpm
  build approvals in `pnpm-workspace.yaml`, release no longer regenerates the whole
  `Cargo.lock` or stages unrelated files.
