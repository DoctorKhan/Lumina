        import exampleMarkdown from './example.md?raw';
        import { getVersion } from '@tauri-apps/api/app';
        import pkg from '../package.json' with { type: 'json' };
        import { invoke } from '@tauri-apps/api/core';
        import {
            focusWindowWithDocument,
            guardWindowClose,
            isPrimaryWindow,
            listenToWindow as listen,
            openDocumentWindow,
            openGuideWindow,
            reportWindowDocument
        } from './documentWindow.ts';
        import { agentName, storedAssistant, selectedImages, wireControlPaste, clipboardImage } from './assistantComposer.ts';
        import { isMacOS, releasePageUrl } from './platform.ts';
        import { exit, relaunch } from '@tauri-apps/plugin-process';
        import { open as openDialog, save as saveDialog, message as messageDialog, ask as askDialog } from '@tauri-apps/plugin-dialog';
        import { updateCheckDialog } from './updateCheckDialog.ts';
        import { handoffRestart, backgroundInstall, restartController, watchInstalledBuild, installPreparedUpdate, PENDING_RETRY_MS, prepareUpdate, updateBadge } from './appUpdate.ts';
        import { createOwnWriteTracker } from './ownWrites.ts';
        import { SourceEditor } from './sourceEditor.ts';
        import { blockLines, collectBlockElements, relexProse, renderBlocks, toSourceLines } from './previewBlocks.ts';
        import { PreviewEditor } from './previewEdit.ts';
        import { wirePreviewSelection } from './previewSelection.ts';
        import { PreviewPlace, mapPositions } from './reloadPosition.ts';
        import { anchorAt, findPlace, savePlace } from './readingPlaces.ts';
        import { lexBlocks, styleDivBlocks } from './previewDivs.ts';
        import { OutlinePane } from './outlinePane.ts';
        import { nextMatchIndex, previousMatchIndex, previewTargetForMatch } from './findMatches.ts';
        import { clearPreviewFind, highlightPreviewFind } from './previewFind.ts';
        import { paneToggleTitle, showKeyboardShortcuts } from './keyboardShortcuts.ts';
        import { isTextField, unavailableCommands } from './commandAvailability.ts';
        import { closeMenusOnEscape, makeKeyboardSplitter } from './uiAccessibility.ts';
        import { buildEditorContext, contextChipLabel, withEditorContext } from './llmContext.ts';
        import { ASSISTANT_PRESETS } from './assistantPresets.ts';
        import { baselineForTurn, isAssistantEdit } from './assistantEdits.ts';
        import { runEditorTool } from './editorMcpTools.ts';
import { compareVersions, parseVersion, selectLatestUpdateTag } from './update.js';
        import {
            createInstallProgressState,
            processInstallProgressLine
        } from './installProgressParse.js';
import { createInstallProgressViewModel, displayPercentFromInstallProgress } from './installProgressView.js';
import {
    createInstallProgressAnchorState,
    refreshInstallProgressAnchor,
    getInterpolatedInstallPercent,
    getCountdownSecondsRemaining
} from './installProgressAnimate.js';
import {
    extractMathForMarkdown,
    LITERAL_DOLLAR_TOKEN,
    normalizeEscapedLatexDelimiters,
    normalizeMathBlocks,
    restoreMathFromMarkdownHtml
} from './previewMath.js';
        import {
            applyKatexToPreview,
            highlightCodeBlocksIn,
            marked,
            renderMermaidInPreview,
            flushPendingMermaid
        } from './previewLoaders.js';
        import {
            countElementTokens,
            diffTokenRange,
            SINGLE_ELEMENT_TOKEN_TYPES,
            tokensAreDomMappable
        } from './previewIncremental.js';
        import {
            renderFrontmatterHtml,
            splitYamlFrontmatter
        } from './previewFrontmatter.js';
        import { sanitizePreviewHtml } from './previewSanitize.js';
        import { detachPreviewImages, resolvePreviewImages } from './previewImages.ts';
        import {
            lineNumberFromPreviewFragment,
            resolvePreviewDocumentLink
        } from './previewLinks.js';
        import { escapeAttr, escapeHtml, isAllowedInitialFileParam } from './htmlEscape.js';
        import {
            appendUserTurn,
            chatStatusLabel,
            createChatState,
            describeTool,
            parseChatLine,
            reduceChatEvent
        } from './claudeChatParse.js';
        import {
            appendUserTurn as appendAgentUserTurn,
            appendQueuedUserTurn as appendAgentQueuedUserTurn,
            activateQueuedUserTurn,
            createChatState as createAgentChatState,
            describeAgentTool,
            parseChatLine as parseAgentChatLine,
            reduceAgentChatEvent
        } from './agentChatParse.js';
        import {
            autosaveDebounceMs,
            recoveryDebounceMs,
            recoveryPathForDocument,
            shouldBlockExternalReload,
            shouldOfferRecovery,
            UNTITLED_RECOVERY_PATH
        } from './documentRecovery.js';
        import {
            buildDocumentDiffPreview,
            describeConflictAction
        } from './documentDiff.js';
        import {
            countWords,
            editorDirtyUiDebounceMsForSize,
            editorMetricsDebounceMsForSize,
            findRefreshDebounceMsForSize,
            isLargeDocument,
            DEFAULT_LINE_HEIGHT_PX,
            previewInputDebounceMsForSize
        } from './largeDocument.js';
        import {
            initialScrollSync,
            previewLineForTop as previewLineForTopFromMap,
            previewTopForLine as previewTopForLineFromMap,
            scrollSyncReduce
        } from './scrollSync.js';
        import { createEditorPerfLog, PERF_STORAGE_KEY } from './editorPerf.js';
        import { Terminal } from '@xterm/xterm';
        import { FitAddon } from '@xterm/addon-fit';
        import { Unicode11Addon } from '@xterm/addon-unicode11';
        import '@xterm/xterm/css/xterm.css';

        const editor = new SourceEditor(document.getElementById('editor'), {
            placeholder: 'Start typing your masterpiece...'
        });
        const preview = document.getElementById('preview');
        const toggleOutlineBtn = document.getElementById('toggle-outline-btn');
        const charCount = document.getElementById('char-count');
        const editorPerfPanel = document.getElementById('editor-perf-panel');
        const editorPerfLog = document.getElementById('editor-perf-log');
        const editorPerfSummary = document.getElementById('editor-perf-summary');
        const editorPerfSaveBtn = document.getElementById('editor-perf-save-btn');
        const editorPerfCopyBtn = document.getElementById('editor-perf-copy-btn');
        const editorPerfClearBtn = document.getElementById('editor-perf-clear-btn');
        const editorPerfCloseBtn = document.getElementById('editor-perf-close-btn');
        const perf = createEditorPerfLog({
            enabled: localStorage.getItem(PERF_STORAGE_KEY) === 'true'
        });
        const editorPerfLogPath = '~/lumina-perf-log.txt';
        let perfAutoSaveTimer = null;
        // Debounced, event-driven flush: writes settle 500ms after the last
        // recorded event instead of polling on a fixed interval, so a live
        // `tail -f` on the log file shows real activity without idle noise.
        function flushPerfLogNow() {
            if (!perf.entries.length) return;
            void invoke('write_document', {
                path: editorPerfLogPath,
                content: perf.exportText()
            }).catch(() => {});
        }
        function schedulePerfAutoSave() {
            if (!perf.isEnabled()) return;
            clearTimeout(perfAutoSaveTimer);
            perfAutoSaveTimer = setTimeout(flushPerfLogNow, 500);
        }
const documentAlertBanner = document.getElementById('document-alert-banner');
const documentAlertTitle = document.getElementById('document-alert-title');
const documentAlertMessage = document.getElementById('document-alert-message');
const documentAlertSummary = document.getElementById('document-alert-summary');
const documentAlertDiffWrap = document.getElementById('document-alert-diff-wrap');
const documentAlertDiff = document.getElementById('document-alert-diff');
const documentAlertDiffLeftLabel = document.getElementById('document-alert-diff-left-label');
const documentAlertDiffRightLabel = document.getElementById('document-alert-diff-right-label');
const documentAlertPrimaryBtn = document.getElementById('document-alert-primary-btn');
const documentAlertSecondaryBtn = document.getElementById('document-alert-secondary-btn');
const documentAlertDismissBtn = document.getElementById('document-alert-dismiss-btn');
const findReplaceBar = document.getElementById('find-replace-bar');
const findReplaceReplaceRow = document.getElementById('find-replace-replace-row');
const findInput = document.getElementById('find-input');
const replaceInput = document.getElementById('replace-input');
const findMatchStatus = document.getElementById('find-match-status');
const findNextBtn = document.getElementById('find-next-btn');
const findPrevBtn = document.getElementById('find-prev-btn');
const replaceBtn = document.getElementById('replace-btn');
const replaceAllBtn = document.getElementById('replace-all-btn');
const findReplaceCloseBtn = document.getElementById('find-replace-close-btn');
const findReplaceToggleBtn = document.getElementById('find-replace-toggle-btn');
const findInputWrap = findInput.closest('.find-input-wrap');
const findOptCaseBtn = document.getElementById('find-opt-case');
const findOptWordBtn = document.getElementById('find-opt-word');
const findOptRegexBtn = document.getElementById('find-opt-regex');
        const fileInput = document.getElementById('file-input');
        const filenameDisplay = document.getElementById('filename-display');
const filenameName = document.getElementById('filename-name');
const filenameDir = document.getElementById('filename-dir');
const filenamePathView = document.getElementById('filename-path-view');
const filenamePathEditor = document.getElementById('filename-path-editor');
const filenamePathInput = document.getElementById('filename-path-input');
const filenamePathOpenBtn = document.getElementById('filename-path-open-btn');
const filenamePathCancelBtn = document.getElementById('filename-path-cancel-btn');
const filenamePathSuggestions = document.getElementById('filename-path-suggestions');
const filenamePathToast = document.getElementById('filename-path-toast');
const appVersionBadge = document.getElementById('app-version-badge');
const installUpdateBadge = document.getElementById('install-update-badge');
const shareRepoLink = document.getElementById('share-repo-link');
        const updateStatus = document.getElementById('update-status');
        const toggleSourceBtn = document.getElementById('toggle-source-btn');
        const toggleTerminalBtn = document.getElementById('toggle-terminal-btn');
        const toggleAiWrap = document.getElementById('ai-toggle-wrap');
        const toggleAiBtn = document.getElementById('toggle-ai-btn');
        const toggleAiLabel = document.getElementById('toggle-ai-label');
        const toggleAiMenuBtn = document.getElementById('toggle-ai-menu-btn');
        const toggleAiMenu = document.getElementById('toggle-ai-menu');
const claudePresetsBtn = document.getElementById('claude-presets-btn');
const claudePresetsMenu = document.getElementById('claude-presets-menu');
const claudeContextChip = document.getElementById('claude-context-chip');
const claudeApplyMenuBtn = document.getElementById('claude-apply-menu-btn');
const claudeApplyMenu = document.getElementById('claude-apply-menu');
const claudePullFileBtn = document.getElementById('claude-pull-file-btn');
const claudeReplaceSelectionBtn = document.getElementById('claude-replace-selection-btn');
const claudeDevelopLuminaBtn = document.getElementById('claude-develop-lumina-btn');
const agentDevelopLuminaBtn = document.getElementById('agent-develop-lumina-btn');
const agentRebuildLuminaBtn = document.getElementById('agent-rebuild-lumina-btn');
const agentAutoRebuildWrap = document.getElementById('agent-auto-rebuild-wrap');
const agentAutoRebuildCheckbox = document.getElementById('agent-auto-rebuild-checkbox');
const claudeRebuildLuminaBtn = document.getElementById('claude-rebuild-lumina-btn');
const claudeAutoRebuildWrap = document.getElementById('claude-auto-rebuild-wrap');
const claudeAutoRebuildCheckbox = document.getElementById('claude-auto-rebuild-checkbox');
        const closeTerminalBtn = document.getElementById('close-terminal-btn');
        const closeClaudeBtn = document.getElementById('close-claude-btn');
        const terminalPane = document.getElementById('terminal-pane');
        const terminalHost = document.getElementById('terminal-host');
        const terminalTabBar = document.getElementById('terminal-tab-bar');
        const terminalNewTabBtn = document.getElementById('terminal-new-tab-btn');
        const terminalStatus = document.getElementById('terminal-status');
        const claudePane = document.getElementById('claude-pane');
        const claudeTranscript = document.getElementById('claude-transcript');
        const claudeEmpty = document.getElementById('claude-empty');
        const claudeStatus = document.getElementById('claude-status');
const claudeWorkspaceStatus = document.getElementById('claude-workspace-status');
        const claudeInputBar = document.getElementById('claude-input-bar');
        const claudeInput = document.getElementById('claude-input');
        const claudeModeSelect = document.getElementById('claude-mode');
        const claudeStopBtn = document.getElementById('claude-stop-btn');
        const closeAgentBtn = document.getElementById('close-agent-btn');
        const agentPane = document.getElementById('agent-pane');
        const agentTranscript = document.getElementById('agent-transcript');
        const agentEmpty = document.getElementById('agent-empty');
        const agentStatus = document.getElementById('agent-status');
        const agentWorkspaceStatus = document.getElementById('agent-workspace-status');
        const agentInputBar = document.getElementById('agent-input-bar');
        const agentInput = document.getElementById('agent-input');
        const agentStopBtn = document.getElementById('agent-stop-btn');
        const agentNewBtn = document.getElementById('agent-new-btn');
        const codexMode = document.getElementById('codex-mode');
        const agentModeSelect = document.getElementById('agent-mode');
        const agentForceCheckbox = document.getElementById('agent-force');
        const agentForceLabel = document.getElementById('agent-force-label');
        const agentProviderNameEl = document.getElementById('agent-provider-name');
        const agentPresetsBtn = document.getElementById('agent-presets-btn');
        const agentPresetsMenu = document.getElementById('agent-presets-menu');
        const agentContextChip = document.getElementById('agent-context-chip');
        const agentApplyMenuBtn = document.getElementById('agent-apply-menu-btn');
        const agentApplyMenu = document.getElementById('agent-apply-menu');
        const agentPullFileBtn = document.getElementById('agent-pull-file-btn');
        const agentReplaceSelectionBtn = document.getElementById('agent-replace-selection-btn');
        const installProgressRoot = document.getElementById('install-progress');
        const installProgressFill = document.getElementById('install-progress-fill');
        const installProgressDetail = document.getElementById('install-progress-detail');
        const installProgressPercent = document.getElementById('install-progress-percent');
        const installProgressDismiss = document.getElementById('install-progress-dismiss');
        const editorContainer = document.querySelector('.editor-container');
        const workspacePanes = document.getElementById('workspace-panes');
        const sidePane = document.getElementById('side-pane');
        const sidePaneResizer = document.getElementById('side-pane-resizer');
        const sideSplitResizers = [
            document.getElementById('side-split-resizer-1'),
            document.getElementById('side-split-resizer-2'),
            document.getElementById('side-split-resizer-3'),
            document.getElementById('side-split-resizer-4'),
        ];
        const toggleGitBtn = document.getElementById('toggle-git-btn');
        const gitPane = document.getElementById('git-pane');
        const toggleFilesBtn = document.getElementById('toggle-files-btn');
        const filesPane = document.getElementById('files-pane');
        const filesRootLabel = document.getElementById('files-root');
        const filesTree = document.getElementById('files-tree');
        const filesMessage = document.getElementById('files-message');
        const filesUpBtn = document.getElementById('files-up-btn');
        const filesChooseBtn = document.getElementById('files-choose-btn');
        const filesRefreshBtn = document.getElementById('files-refresh-btn');
        const closeFilesBtn = document.getElementById('close-files-btn');
        const gitBranch = document.getElementById('git-branch');
        const gitTracking = document.getElementById('git-tracking');
        const gitSections = document.getElementById('git-sections');
        const gitMessage = document.getElementById('git-message');
        const gitDiff = document.getElementById('git-diff');
        const gitCommitMessage = document.getElementById('git-commit-message');
        const gitCommitBtn = document.getElementById('git-commit-btn');
        const gitGenerateBtn = document.getElementById('git-generate-btn');
        const gitPullBtn = document.getElementById('git-pull-btn');
        const gitPushBtn = document.getElementById('git-push-btn');
        const gitRefreshBtn = document.getElementById('git-refresh-btn');
        const closeGitBtn = document.getElementById('close-git-btn');
        const editorPane = document.querySelector('.editor-pane');
        const previewPane = document.querySelector('.preview-pane');
        const paneResizer = document.getElementById('pane-resizer');
        let sourceCollapsed = false;
        let isResizing = false;
        let isResizingSidePane = false;
        let sidePanePercent = 34;
        // Relative flex weights for the vertically stacked side panes. Equal weights
        // reproduce the old even split; the split-resizers below adjust these.
        const paneWeights = { terminal: 1, claude: 1, agent: 1, files: 1, git: 1 };
        let terminal = null;
        let fitAddon = null;
        const terminalTabs = new Map();
        let activeTerminalTabId = null;
        let terminalTabCounter = 0;
        let terminalVisible = false;
        let terminalOutputUnlisten = null;
        let terminalResizeFrame = null;
        let terminalPtyHangupUnlisten = null;
        let installProgressTracking = false;
        let installProgressState = null;
        let installProgressAnchor = createInstallProgressAnchorState();
        let installProgressTickTimer = null;
        const installProgressTickMs = 400;
        let claudeVisible = false;
        let claudeStarted = false;
        // Auto-context-on-focus: remember the file we last fed Claude so we only
        // re-send when you actually switch documents — refocusing the pane (or
        // moving the cursor / changing the selection within the same file) no
        // longer re-pastes the block. `undefined` so the first send always fires,
        // even for an unsaved doc (whose path is null). We also suppress the focus
        // our own programmatic sends trigger.
        let gitVisible = false;
        let filesVisible = false;
        let filesRootPath = null;
        let filesExpanded = new Set();
        const filesRootKey = 'lumina:files-root-path';
        const filesExpandedKey = 'lumina:files-expanded-paths';
        let claudeChatUnlisten = null;
        let claudeChatState = null;
        let claudeRenderRaf = null;
let claudeWorkspaceFilePath = null;
        let agentVisible = false;
        const activeAiProviderKey = 'lumina:active-ai-provider';
        const storedAiProvider = localStorage.getItem(activeAiProviderKey);
        // Hermes is the default assistant; a stored last-used choice still wins.
        let activeAiProvider =
            storedAssistant(storedAiProvider);
        // CLI backing the current/last Agent-pane run ('cursor' | 'hermes' | 'codex'); the
        // chat listener uses it to decide how to interpret stdout lines.
        let agentRunProvider = 'cursor';
        let agentChatUnlisten = null;
        let agentChatState = null;
        let agentRenderRaf = null;
        let agentTurnEls = [];
        let agentFooterEl = null;
        let agentMessageQueue = [];
        let agentWorkspaceFilePath = null;
        let luminaSourceDir = null;
        let developLuminaMode = false;
        const autoRebuildLuminaKey = 'lumina:auto-rebuild-lumina';
        const autoRebuildDebounceMs = 8000;
        let autoRebuildLumina = localStorage.getItem(autoRebuildLuminaKey) === 'true';
        let autoRebuildTimer = null;
        let sourceWatchUnlisten = null;
        // Resolving the source checkout probes ~/Documents, which trips the macOS
        // "access your Documents folder" prompt. Defer it until the Claude pane is
        // actually opened (where the Develop Lumina feature lives), and only once.
        let sourceCheckoutInfoLoaded = false;
        let latestReleaseTag = null;
        /** @type {import('./updateCheckDialog.ts').UpdateCheckOutcome | null} */
        let lastUpdateCheckOutcome = null;
        let updateCheckInProgress = false;
        let updateCheckPromise = null;
        let currentFilePath = null;
        let currentFileMtime = 0;
        let autosaveTimer = null;
        let recoveryTimer = null;
        let autosaveInFlight = false;
        let pendingExternalFile = null;
        // Content Lumina itself wrote to the open file, so watcher/poll echoes of
        // our own saves (which can arrive after more typing) aren't conflicts.
        const ownWrites = createOwnWriteTracker();
        let pendingRecoverySnapshot = null;
        let pendingReloadFile = null;
        let documentAlertMode = null;
        let fileChangedUnlisten = null;
        let filePollIntervalId = null;
        // Fallback poll cadence for catching on-disk edits the native watcher misses.
        const filePollIntervalMs = 3000;
        const lastOpenedFilePathKey = 'lumina:last-opened-file-path';
const recentFilePathsKey = 'lumina:recent-file-paths';
const maxRecentFilePaths = 10;
        const repoUrl = 'https://github.com/DoctorKhan/Lumina';
        const releaseApiUrl = 'https://api.github.com/repos/DoctorKhan/Lumina/releases/latest';
        const tagsApiUrl = 'https://api.github.com/repos/DoctorKhan/Lumina/tags?per_page=100';

        function applyVersionLabel(label) {
            const trimmed = String(label ?? '').trim();
            if (!trimmed) return;
            const display = trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
            appVersionBadge.textContent = display;
            appVersionBadge.title = `Lumina ${display.replace(/^v/, '')} — click to check for updates`;
            const match = display.match(/^v?(\d+\.\d+\.\d+)/);
            if (match) {
                currentVersion = match[1];
            }
        }

        let currentVersion = pkg.version;
        applyVersionLabel(pkg.version);

        // Only the first window greets with the guide; new tabs start empty.
        const initialValue = isPrimaryWindow ? exampleMarkdown : '';

        editor.load(initialValue);
        let lastPersistedContent = editor.value;
        let documentDirtyFlag = false;
        let editorEditGeneration = 0;
        let lastEditorInputAt = 0;
        let editorInputFrame = null;
        const editorInteractionGraceMs = 600;

        function touchEditorInteraction() {
            lastEditorInputAt = Date.now();
        }

        function isEditorInteractionRecent() {
            return Date.now() - lastEditorInputAt < editorInteractionGraceMs;
        }

        function refreshEditorPerfPanel() {
            if (!editorPerfPanel || editorPerfPanel.classList.contains('hidden')) return;
            const rows = perf.summary();
            if (editorPerfSummary) {
                editorPerfSummary.textContent = rows.length
                    ? rows
                          .slice(0, 3)
                          .map(
                              (row) =>
                                  `${row.event} avg ${row.avgMs.toFixed(1)}ms (${row.slowCount} slow)`
                          )
                          .join(' · ')
                    : 'No events yet — type in the editor to collect timings.';
            }
            if (editorPerfLog) {
                editorPerfLog.textContent = perf.exportText({ includeSummary: true });
                editorPerfLog.scrollTop = editorPerfLog.scrollHeight;
            }
        }

        function setEditorPerfEnabled(enabled) {
            perf.setEnabled(enabled);
            localStorage.setItem(PERF_STORAGE_KEY, String(enabled));
            editorPerfPanel?.classList.toggle('hidden', !enabled);
            charCount?.classList.toggle('editor-perf-active', enabled);
            if (enabled) {
                perf.record('perf.panel_open', { chars: editor.value.length });
                refreshEditorPerfPanel();
            } else {
                // Flush immediately (not the 500ms-debounced path) so whatever
                // happened right before the panel was closed isn't lost.
                clearTimeout(perfAutoSaveTimer);
                flushPerfLogNow();
            }
        }

        perf.onChange(() => {
            refreshEditorPerfPanel();
            schedulePerfAutoSave();
        });
        if (perf.isEnabled()) {
            editorPerfPanel?.classList.remove('hidden');
            charCount?.classList.add('editor-perf-active');
            refreshEditorPerfPanel();
        }

        charCount?.addEventListener('click', (event) => {
            if (!event.altKey) return;
            event.preventDefault();
            setEditorPerfEnabled(!perf.isEnabled());
        });
        editorPerfSaveBtn?.addEventListener('click', async () => {
            try {
                const saved = await invoke('write_document', {
                    path: editorPerfLogPath,
                    content: perf.exportText()
                });
                setUpdateStatus(`Saved performance log to ${saved.path}`);
            } catch (error) {
                setUpdateStatus(`Save failed: ${error?.message || error}`);
            }
        });
        editorPerfCopyBtn?.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(perf.exportText());
                setUpdateStatus('Copied editor performance log.');
            } catch (error) {
                setUpdateStatus(`Copy failed: ${error?.message || error}`);
            }
        });
        editorPerfClearBtn?.addEventListener('click', () => {
            perf.clear();
            perf.record('perf.cleared');
            refreshEditorPerfPanel();
        });
        editorPerfCloseBtn?.addEventListener('click', () => setEditorPerfEnabled(false));

        function runEditorInputSideEffects() {
            const end = perf.startSpan('editor.input.batch', {
                chars: editor.value.length,
                gen: editorEditGeneration
            });
            scheduleEditorMetrics();
            refreshFindHighlights({ source: 'editor-input' });
            scheduleInputPreviewRender();
            scheduleDocumentPersistence();
            end();
        }

        function scheduleEditorInputSideEffects() {
            if (editorInputFrame != null) return;
            editorInputFrame = requestAnimationFrame(() => {
                editorInputFrame = null;
                runEditorInputSideEffects();
            });
        }

        let dirtyIndicatorTimer = null;



        /** Makes the next programmatic edit its own undo step. */
        function pushEditorHistory() {
            editor.startUndoStep();
        }



        function undoEditor() {
            if (!editor.undo()) return false;
            syncDocumentDirtyFromContent();
            return true;
        }

        function redoEditor() {
            if (!editor.redo()) return false;
            syncDocumentDirtyFromContent();
            return true;
        }


        let previewPipelineBusy = false;
        let previewPipelinePending = false;
        let previewInputDebounceTimer = null;
        /** Editor scrollTop set by an outline/find jump that already synced the preview. */
        let editorScrollTopSyncedByJump = null;
        /** Until then, scrolling is the editor settling on the jump target. */
        let editorJumpSettlesAt = 0;
        let previewInputIdleHandle = null;
        /** After an edit made in the preview, its next render stays put. */
        let keepPreviewScroll = false;
        let lastInputRenderedSource = null;
        const previewInputIdleTimeoutMs = 1000;
        let editorMetricsTimer = null;
        let scrollSync = initialScrollSync();
        const outlineVisibleKey = 'lumina-outline-visible';
        const outlinePane = new OutlinePane(
            {
                pane: document.getElementById('document-outline'),
                list: document.getElementById('document-outline-list'),
                filter: document.getElementById('document-outline-filter'),
                empty: document.getElementById('document-outline-empty'),
                foldAll: document.getElementById('document-outline-fold-all'),
                preview
            },
            {
                showSource(heading, focus) {
                    const line = previewLineForElement(heading);
                    if (line == null) return;
                    if (focus && !sourceCollapsed) editor.focus();
                    showInSource(editorOffsetForLine(line + 1), 'start');
                },
                onChange: syncOutlineToggleButton
            },
            localStorage.getItem(outlineVisibleKey) === 'true'
        );

        function syncOutlineToggleButton() {
            if (!toggleOutlineBtn) return;
            const { hasContent, shown } = outlinePane;
            toggleOutlineBtn.disabled = !hasContent;
            toggleOutlineBtn.setAttribute('aria-pressed', String(shown));
            toggleOutlineBtn.title = hasContent
                ? paneToggleTitle('Outline', shown)
                : 'Outline (needs at least two headings)';
            scheduleCommandAvailability();
        }

        function toggleOutlinePane() {
            outlinePane.toggle();
            localStorage.setItem(outlineVisibleKey, String(outlinePane.wanted));
            syncAppMenu();
        }

        toggleOutlineBtn?.addEventListener('click', () => toggleOutlinePane());

        // Cache backing incremental preview rendering: the normalized source that
        // produced the current preview DOM and its top-level lexer tokens. The
        // tokens map 1:1 (skipping `space`) to preview.children, so a later edit
        // can diff tokens and patch only the blocks that actually changed instead
        // of rebuilding the whole document. Cleared (null) whenever the preview
        // DOM is replaced out from under the cache.
        let prevPreviewNormalized = null;
        let prevPreviewTokens = null;
        let prevPreviewFrontmatter = '';
        // Per token: its rendered element (null if it renders to nothing) and
        // the source lines it covers.
        let previewBlockElements = [];
        let previewBlockLines = [];

        let previewOpenIdleHandle = null;

        function schedulePreviewUpdate({ preferIdle = false } = {}) {
            previewEditor.cancel();
            preview.innerHTML = '<p class="text-slate-500">Rendering preview...</p>';
            // The placeholder replaced the rendered DOM, so the incremental cache
            // no longer describes what's on screen.
            prevPreviewTokens = null;
            prevPreviewNormalized = null;
            if (previewOpenIdleHandle != null && 'cancelIdleCallback' in window) {
                window.cancelIdleCallback(previewOpenIdleHandle);
            }
            previewOpenIdleHandle = null;
            const run = () => {
                previewOpenIdleHandle = null;
                void updatePreview();
            };
            if (preferIdle && 'requestIdleCallback' in window) {
                requestAnimationFrame(() => {
                    previewOpenIdleHandle = window.requestIdleCallback(run, {
                        timeout: previewInputIdleTimeoutMs
                    });
                });
            } else {
                // WebKit has no requestIdleCallback, and work done inside the
                // frame callback would hold back the paint of the text itself.
                requestAnimationFrame(() => setTimeout(run, 0));
            }
        }

        // Re-rendering the whole document while the user is mid-keystroke makes
        // typing feel laggy: the trailing debounce fires during the brief pauses
        // between words and the full innerHTML rebuild + reflow competes with the
        // textarea for the main thread. Debounce, then run the heavy render in an
        // idle gap (bounded by a timeout so the preview never stalls), and skip it
        // entirely when the source hasn't actually changed since the last render.
        function cancelScheduledInputPreviewRender() {
            clearTimeout(previewInputDebounceTimer);
            previewInputDebounceTimer = null;
            if (previewInputIdleHandle != null && 'cancelIdleCallback' in window) {
                window.cancelIdleCallback(previewInputIdleHandle);
            }
            previewInputIdleHandle = null;
        }

        function scheduleInputPreviewRender() {
            cancelScheduledInputPreviewRender();
            const debounceMs = previewInputDebounceMsForSize(editor.value.length);
            previewInputDebounceTimer = setTimeout(() => {
                previewInputDebounceTimer = null;
                if (editor.value === lastInputRenderedSource) return;
                const run = () => {
                    previewInputIdleHandle = null;
                    if (editor.value === lastInputRenderedSource) return;
                    // executePreviewRender updates lastInputRenderedSource once
                    // the render actually runs, so it always reflects the source
                    // the preview shows.
                    void updatePreview();
                };
                if ('requestIdleCallback' in window) {
                    previewInputIdleHandle = window.requestIdleCallback(run, {
                        timeout: previewInputIdleTimeoutMs
                    });
                } else {
                    run();
                }
            }, debounceMs);
        }

        function updateEditorMetrics() {
            const rawValue = editor.value;
            const wordCount = countWords(rawValue);
            charCount.textContent = `${rawValue.length.toLocaleString()} chars · ${wordCount.toLocaleString()} words`;
        }

        function scrollEditorToOffset(offset) {
            const end = perf.startSpan('editor.outline.jump', {
                offset,
                chars: editor.value.length
            });
            editor.focus();
            editor.setSelectionRange(offset, offset);
            scrollEditorMatchIntoView(offset, offset);
            end({ detail: 'sync' });
        }

        function editorOffsetForLine(line) {
            const targetLine = Math.max(1, Math.floor(Number(line) || 1));
            let offset = 0;
            for (let currentLine = 1; currentLine < targetLine; currentLine += 1) {
                const newline = editor.value.indexOf('\n', offset);
                if (newline === -1) return editor.value.length;
                offset = newline + 1;
            }
            return offset;
        }

        async function openPreviewDocumentLink(event, link) {
            const href = link.getAttribute('href');
            const target = resolvePreviewDocumentLink(href, currentFilePath || '');
            if (!target) return;

            event.preventDefault();
            try {
                // ⌘-click opens the linked document in a new tab.
                const opened = await openDocument(target.path, {
                    inPlace: true,
                    newTab: event.metaKey || event.ctrlKey
                });
                if (!opened) return;
                const line = lineNumberFromPreviewFragment(target.fragment);
                if (line != null) {
                    scrollEditorToOffset(editorOffsetForLine(line));
                }
            } catch (error) {
                setUpdateStatus(`Unable to open ${target.path}: ${error?.message || error}`);
            }
        }

        preview.addEventListener('click', (event) => {
            const link = event.target?.closest?.('a');
            if (!link || !preview.contains(link)) return;
            void openPreviewDocumentLink(event, link);
        });

        /** Index of the rendered block at or before a preview node, or -1. */
        function previewBlockIndexAt(target) {
            for (let node = target; node && node !== preview; node = node.parentElement) {
                // Raw HTML can render several elements; only its first is recorded.
                for (let el = node; el; el = el.previousElementSibling) {
                    const index = previewBlockElements.indexOf(el);
                    if (index !== -1) return index;
                    if (node.parentElement !== preview) break;
                }
            }
            return -1;
        }

        /** 0-based source line of the block a preview node belongs to. */
        function previewLineForElement(element) {
            return previewBlockLines[previewBlockIndexAt(element)]?.start ?? null;
        }

        /** Moves the source to `offset`, leaving the preview where it is. */
        function showInSource(offset, position = 'center') {
            previewPlace.reset();
            editor.setSelectionRange(offset, offset);
            editor.reveal(offset, position);
            editorJumpSettlesAt = performance.now() + 300;
            editorScrollTopSyncedByJump = editor.scrollTop;
        }

        const previewEditor = new PreviewEditor(preview, {
            text: () => editor.value,
            blockAt(target) {
                if (previewPipelineBusy || editor.value !== lastInputRenderedSource) return null;
                const index = previewBlockIndexAt(target);
                if (index === -1) return null;
                return { element: previewBlockElements[index], lines: previewBlockLines[index] };
            },
            replace({ from, to }, text) {
                keepPreviewScroll = true;
                replaceEditorRange(from, to, text, from);
                pushEditorHistory();
            },
            jumpToSource(offset) {
                if (sourceCollapsed) toggleSource();
                editor.focus();
                showInSource(offset);
            },
            render() {
                cancelScheduledInputPreviewRender();
                return updatePreview();
            },
            notify: setUpdateStatus
        });

        const previewPlace = new PreviewPlace(preview, {
            lineForTop: (top) => previewLineForTop(top),
            topForLine: (line) => previewTopForLine(line)
        });

        /** Scrolls the source without the preview following. */
        function placeSourceAt(line) {
            if (sourceCollapsed) return;
            editor.scrollToLine(line);
            editorJumpSettlesAt = performance.now() + 300;
            editorScrollTopSyncedByJump = editor.scrollTop;
        }

        /** Replaces the text as one undo step, keeping both panes where they were. */
        function replaceTextInPlace(next) {
            const before = editor.value;
            const { selectionStart, selectionEnd, topLine } = editor;
            const atTop = editor.scrollTop <= 0;
            pushEditorHistory();
            editor.value = next;
            const after = editor.value;
            const positions = mapPositions(before, after);
            const start = positions.offset(selectionStart, 'start');
            const end = selectionEnd === selectionStart ? start : positions.offset(selectionEnd, 'end');
            editor.setSelectionRange(start, Math.max(start, end));
            placeSourceAt(atTop ? 0 : positions.line(topLine));
            if (previewEditor.editing) keepPreviewScroll = true;
            else previewPlace.capture(lastInputRenderedSource ?? before, after);
        }

        // Remember where each file was being read, for the next time it opens.
        let readingPlaceTimer = null;
        function scheduleReadingPlaceSave() {
            if (!currentFilePath) return;
            readingPlaceTimer ??= setTimeout(() => {
                readingPlaceTimer = null;
                // Mid-render the preview's position means nothing yet.
                if (!saveReadingPlace()) scheduleReadingPlaceSave();
            }, 400);
        }

        /** Source line at the top of the preview. */
        function previewTopLine() {
            return preview.scrollTop <= 0 ? 0 : previewLineForTop(preview.scrollTop) ?? 0;
        }

        /** False when the panes are not settled enough to save. */
        function saveReadingPlace() {
            if (!currentFilePath) return true;
            const text = editor.value;
            if (previewPlace.waiting || previewPipelineBusy || text !== lastInputRenderedSource) return false;
            const lines = text.split('\n');
            const previewLine = previewTopLine();
            const sourceLine = sourceCollapsed ? previewLine : editor.scrollTop <= 0 ? 0 : editor.topLine;
            const caret = editor.selectionEnd;
            savePlace(localStorage, currentFilePath, {
                preview: anchorAt(lines, previewLine),
                source: anchorAt(lines, sourceLine),
                caret: {
                    ...anchorAt(lines, editor.lineAt(caret)),
                    column: caret === 0 ? 0 : caret - text.lastIndexOf('\n', caret - 1) - 1
                }
            });
            return true;
        }

        /** Saves now if a change is waiting; before leaving the document. */
        function flushReadingPlace() {
            if (readingPlaceTimer == null) return;
            clearTimeout(readingPlaceTimer);
            readingPlaceTimer = null;
            saveReadingPlace();
        }

        function restoreReadingPlace(path) {
            const text = editor.value;
            const place = findPlace(localStorage, path, text);
            if (!place) return;
            editor.setSelectionRange(place.caret, place.caret);
            placeSourceAt(place.sourceLine);
            previewPlace.open(place.previewLine, text);
        }

        wirePreviewSelection(preview, {
            text: () => editor.value,
            blocks() {
                if (previewPipelineBusy || editor.value !== lastInputRenderedSource) return null;
                return previewBlockElements.flatMap((element, index) =>
                    element?.isConnected ? [{ element, lines: previewBlockLines[index] }] : []
                );
            },
            editing: () => previewEditor.editing,
            selection: () => ({ from: editor.selectionStart, to: editor.selectionEnd }),
            select({ from, to }) {
                editor.setSelectionRange(from, to);
                scheduleAssistantContextChips();
                scheduleCommandAvailability();
            }
        });

        function scheduleEditorMetrics() {
            clearTimeout(editorMetricsTimer);
            editorMetricsTimer = setTimeout(
                updateEditorMetrics,
                editorMetricsDebounceMsForSize(editor.value.length)
            );
        }

        let homeDirectory = null;
        let filenamePathToastTimer = null;
        let filenamePathNavigatorOpen = false;
        let filenamePathSuggestionsList = [];
        let filenamePathSuggestionIndex = -1;
        let filenamePathCompletionTimer = null;

        async function getHomeDirectory() {
            if (homeDirectory) return homeDirectory;
            try {
                homeDirectory = await invoke('home_dir_path');
            } catch (_) {
                homeDirectory = '';
            }
            return homeDirectory;
        }

        function resolveFilenamePath(label, fullPath = '') {
            if (fullPath) return fullPath;
            if (label.startsWith('Editing: ')) return label.slice('Editing: '.length);
            if (label.startsWith('Opening: ')) return label.slice('Opening: '.length);
            return '';
        }

        function formatPathForDisplay(path) {
            if (!path) return '';
            if (homeDirectory && path.startsWith(homeDirectory)) {
                return `~${path.slice(homeDirectory.length)}`;
            }
            return path;
        }

        function showFilenamePathToast(message) {
            if (!message) return;
            filenamePathToast.textContent = message;
            filenamePathToast.classList.remove('hidden');
            clearTimeout(filenamePathToastTimer);
            filenamePathToastTimer = setTimeout(() => {
                filenamePathToast.classList.add('hidden');
            }, 5000);
        }

        function setFilenameLabel(label, fullPath = '') {
            const path = resolveFilenamePath(label, fullPath);
            void getHomeDirectory().then(() => {
                if (path) {
                    // Lead with the filename (bold, never truncated) so the open
                    // file is obvious at a glance; trail the directory dimmed.
                    filenameName.textContent = basename(path);
                    filenameDir.textContent = formatPathForDisplay(dirname(path));
                    filenameDisplay.dataset.fullPath = path;
                    filenameDisplay.title = `${path}\n\nClick to open another file`;
                } else {
                    filenameName.textContent = label;
                    filenameDir.textContent = '';
                    delete filenameDisplay.dataset.fullPath;
                    filenameDisplay.title = label || '';
                }
            });
        }

        async function copyFilenamePath() {
            const path = filenameDisplay.dataset.fullPath;
            if (!path) return;

            try {
                await navigator.clipboard.writeText(path);
                showFilenamePathToast(`Copied: ${path}`);
                setUpdateStatus('Path copied to clipboard.');
            } catch {
                showFilenamePathToast(path);
                setUpdateStatus('Unable to copy path to clipboard.');
            }
        }

        function hideFilenamePathSuggestions() {
            filenamePathSuggestions.classList.add('hidden');
            filenamePathSuggestions.innerHTML = '';
            filenamePathSuggestionsList = [];
            filenamePathSuggestionIndex = -1;
        }

        function renderFilenamePathSuggestions(paths) {
            filenamePathSuggestionsList = paths;
            filenamePathSuggestionIndex = paths.length ? 0 : -1;
            filenamePathSuggestions.innerHTML = paths
                .map(
                    (path, index) =>
                        `<li role="option" data-index="${index}" class="${index === 0 ? 'is-active' : ''}" title="${escapeAttr(path)}">${escapeHtml(formatPathForDisplay(path))}</li>`
                )
                .join('');
            filenamePathSuggestions.classList.toggle('hidden', paths.length === 0);
        }

        async function refreshFilenamePathSuggestions() {
            const query = filenamePathInput.value.trim();
            const recentMatches = readRecentFilePaths().filter(
                (path) => !query || path.toLowerCase().includes(query.toLowerCase())
            );

            let directoryMatches = [];
            if (query) {
                try {
                    directoryMatches = await invoke('complete_file_path', { query, limit: 20 });
                } catch (_) {
                    directoryMatches = [];
                }
            }

            const merged = [...new Set([...directoryMatches, ...recentMatches])].slice(0, 20);
            renderFilenamePathSuggestions(merged);
        }

        function scheduleFilenamePathSuggestions() {
            clearTimeout(filenamePathCompletionTimer);
            filenamePathCompletionTimer = setTimeout(() => {
                void refreshFilenamePathSuggestions();
            }, 120);
        }

        function closeFilenamePathNavigator({ restoreFocus = true } = {}) {
            filenamePathNavigatorOpen = false;
            filenamePathEditor.classList.add('hidden');
            filenamePathView.classList.remove('hidden');
            hideFilenamePathSuggestions();
            if (restoreFocus) {
                editor.focus();
            }
        }

        function openFilenamePathNavigator() {
            const path = filenameDisplay.dataset.fullPath || '';
            if (!path) {
                void openFileWithDialog();
                return;
            }

            filenamePathNavigatorOpen = true;
            filenamePathView.classList.add('hidden');
            filenamePathEditor.classList.remove('hidden');
            filenamePathInput.value = formatPathForDisplay(path);
            hideFilenamePathSuggestions();
            requestAnimationFrame(() => {
                filenamePathInput.focus();
                filenamePathInput.select();
                void refreshFilenamePathSuggestions();
            });
        }

        async function submitFilenamePathNavigator() {
            const raw = filenamePathInput.value.trim();
            if (!raw) return;

            closeFilenamePathNavigator({ restoreFocus: false });
            try {
                await openDocument(raw);
            } catch (error) {
                setUpdateStatus(`Unable to open ${raw}: ${error?.message || error}`);
                editor.focus();
            }
        }

        function highlightFilenamePathSuggestion(index) {
            const path = filenamePathSuggestionsList[index];
            if (!path) return;
            filenamePathSuggestionIndex = index;
            filenamePathInput.value = formatPathForDisplay(path);
            [...filenamePathSuggestions.querySelectorAll('[data-index]')].forEach((item) => {
                item.classList.toggle('is-active', Number(item.dataset.index) === index);
            });
        }

        function applyFilenamePathSuggestion(index) {
            highlightFilenamePathSuggestion(index);
            hideFilenamePathSuggestions();
            filenamePathInput.focus();
        }

        filenameDisplay.addEventListener('click', (event) => {
            event.preventDefault();
            openFilenamePathNavigator();
        });

        filenamePathOpenBtn.addEventListener('click', () => {
            void submitFilenamePathNavigator();
        });

        filenamePathCancelBtn.addEventListener('click', () => {
            closeFilenamePathNavigator();
        });

        filenamePathInput.addEventListener('input', scheduleFilenamePathSuggestions);

        filenamePathInput.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeFilenamePathNavigator();
                return;
            }

            if (event.key === 'Tab' && filenamePathSuggestionsList.length) {
                event.preventDefault();
                const nextIndex =
                    (filenamePathSuggestionIndex + 1 + filenamePathSuggestionsList.length) %
                    filenamePathSuggestionsList.length;
                highlightFilenamePathSuggestion(nextIndex);
                return;
            }

            if (event.key === 'ArrowDown' && filenamePathSuggestionsList.length) {
                event.preventDefault();
                const nextIndex = Math.min(
                    filenamePathSuggestionsList.length - 1,
                    Math.max(0, filenamePathSuggestionIndex + 1)
                );
                highlightFilenamePathSuggestion(nextIndex);
                return;
            }

            if (event.key === 'ArrowUp' && filenamePathSuggestionsList.length) {
                event.preventDefault();
                const nextIndex = Math.max(0, filenamePathSuggestionIndex - 1);
                highlightFilenamePathSuggestion(nextIndex);
                return;
            }

            if (event.key === 'Enter') {
                event.preventDefault();
                if (
                    filenamePathSuggestionIndex >= 0 &&
                    filenamePathSuggestionsList[filenamePathSuggestionIndex]
                ) {
                    filenamePathInput.value = formatPathForDisplay(
                        filenamePathSuggestionsList[filenamePathSuggestionIndex]
                    );
                }
                void submitFilenamePathNavigator();
            }
        });

        filenamePathSuggestions.addEventListener('mousedown', (event) => {
            const item = event.target.closest('[data-index]');
            if (!item) return;
            event.preventDefault();
            applyFilenamePathSuggestion(Number(item.dataset.index));
        });

        function setEditorContent(content, label, fullPath = '') {
            flushReadingPlace();
            editor.load(content);
            previewPlace.reset();
            outlinePane.reset();
            editorEditGeneration = 0;
            setFilenameLabel(label, fullPath);
            charCount.textContent = `${content.length.toLocaleString()} chars`;
            syncDocumentDirtyFromContent();
            if (fullPath) restoreReadingPlace(fullPath);
            schedulePreviewUpdate({ preferIdle: true });
        }

        function loadExampleGuide() {
            hideDocumentAlertBanner();
            currentFilePath = null;
            currentFileMtime = 0;
            stopFileWatcher();
            setEditorContent(exampleMarkdown, 'Lumina Help');
            markDocumentPersisted(exampleMarkdown);
            delete filenameDisplay.dataset.fullPath;
            filenameDisplay.title = 'Bundled Lumina example guide';
            setUpdateStatus('Loaded the Lumina example guide.');
            notifyActiveFileChanged();
            editor.focus();
        }

        // Help never replaces a document: it reuses only an empty, unchanged window.
        function openExampleGuide() {
            if (!currentFilePath && editor.value === exampleMarkdown) return;
            if (isWindowPristine()) {
                loadExampleGuide();
                return;
            }
            openGuideWindow().catch((error) => {
                setUpdateStatus(`Unable to open Lumina Help: ${error?.message || error}`);
            });
        }

        function dirname(path) {
            const cleanPath = String(path || '').replace(/\/+$/, '');
            const index = cleanPath.lastIndexOf('/');
            if (index <= 0) return index === 0 ? '/' : null;
            return cleanPath.slice(0, index);
        }

function basename(path) {
    const cleanPath = String(path || '').replace(/\/+$/, '');
    const index = cleanPath.lastIndexOf('/');
    return index === -1 ? cleanPath : cleanPath.slice(index + 1);
}

function readRecentFilePaths() {
    try {
        const value = JSON.parse(localStorage.getItem(recentFilePathsKey) || '[]');
        return Array.isArray(value) ? value.filter(Boolean) : [];
    } catch (_) {
        return [];
    }
}

let appMenuSyncTimer = null;
const APP_MENU_SYNC_DEBOUNCE_MS = 120;

function flushAppMenuSync(paths = readRecentFilePaths()) {
    appMenuSyncTimer = null;
    invoke('sync_app_menu', {
        params: {
            paths,
            outlineShown: outlinePane.wanted,
            sourceShown: !sourceCollapsed,
            filesShown: filesVisible,
            gitShown: gitVisible,
            terminalShown: terminalVisible,
            assistantShown: claudeVisible || agentVisible,
            assistantProvider: activeAiProvider,
            unavailable: refreshUnavailableCommands()
        }
    }).catch((error) => {
        setUpdateStatus(`Unable to update menu: ${error?.message || error}`);
    });
}

function syncAppMenu(paths = readRecentFilePaths(), { immediate = false } = {}) {
    if (immediate) {
        if (appMenuSyncTimer != null) {
            clearTimeout(appMenuSyncTimer);
            appMenuSyncTimer = null;
        }
        flushAppMenuSync(paths);
        return;
    }
    clearTimeout(appMenuSyncTimer);
    appMenuSyncTimer = setTimeout(() => flushAppMenuSync(), APP_MENU_SYNC_DEBOUNCE_MS);
}

let unavailableCommandsKey = null;
let commandAvailabilityFrame = null;

function lastOpenedPath() {
    return localStorage.getItem(lastOpenedFilePathKey) || readRecentFilePaths()[0] || null;
}

/** Recomputes unavailable commands and disables the matching in-app buttons. */
function refreshUnavailableCommands() {
    const typingElsewhere = isTextField(document.activeElement);
    const lastPath = lastOpenedPath();
    const unavailable = unavailableCommands({
        hasPath: Boolean(currentFilePath),
        hasText: editor.value.length > 0,
        hasSelection: editor.selectionStart !== editor.selectionEnd,
        hasHeadings: outlinePane.hasContent,
        canUndo: typingElsewhere || editor.canUndo,
        canRedo: typingElsewhere || editor.canRedo,
        canReopenLast: Boolean(lastPath) && lastPath !== currentFilePath,
        hasRecentFiles: readRecentFilePaths().length > 0,
        hasAssistantFile: Boolean(
            activeAiProvider === 'claude' ? claudeWorkspaceFilePath : agentWorkspaceFilePath
        )
    });
    unavailableCommandsKey = unavailable.join();
    for (const button of [claudePullFileBtn, agentPullFileBtn]) {
        if (button) button.disabled = unavailable.includes('lumina_ai_pull_file');
    }
    for (const button of [claudeReplaceSelectionBtn, agentReplaceSelectionBtn]) {
        if (button) button.disabled = unavailable.includes('lumina_ai_apply_clipboard');
    }
    return unavailable;
}

// Cheap enough to call after any key, click or document change: the native
// menu is only touched when a command actually becomes available or not.
function scheduleCommandAvailability() {
    if (commandAvailabilityFrame != null) return;
    commandAvailabilityFrame = requestAnimationFrame(() => {
        commandAvailabilityFrame = null;
        const before = unavailableCommandsKey;
        const unavailable = refreshUnavailableCommands();
        if (unavailableCommandsKey === before) return;
        // The menu bar belongs to the focused window; others sync on focus.
        if (!document.hasFocus()) return;
        invoke('set_unavailable_commands', { unavailable }).catch(() => {
            unavailableCommandsKey = null;
        });
    });
}

function writeRecentFilePaths(paths) {
    const recentPaths = [...new Set(paths)].slice(0, maxRecentFilePaths);
    localStorage.setItem(recentFilePathsKey, JSON.stringify(recentPaths));
    syncAppMenu(recentPaths);
}

        function rememberOpenedPath(path) {
            currentFilePath = path;
            localStorage.setItem(lastOpenedFilePathKey, path);
    writeRecentFilePaths([
        path,
        ...readRecentFilePaths().filter((recentPath) => recentPath !== path)
    ]);

            const directory = dirname(path);
            if (directory) {
                invoke('terminal_set_cwd', { path: directory }).catch(() => {});
            }
            notifyActiveFileChanged();
        }

        // Side effects to run whenever the active file path changes (open, switch,
        // save-as, new doc). Keeps the Files-pane highlight, the Claude header
        // label, and Claude's own context in sync without each call site needing
        // to know about all three.
        function notifyActiveFileChanged() {
            syncWindowDocument();
            if (typeof highlightCurrentFileRow === 'function') highlightCurrentFileRow();
            updateClaudeWorkspaceLabel();
            updateAgentWorkspaceLabel();
            scheduleAssistantContextChips();
        }

        function updateClaudeWorkspaceLabel() {
            if (!claudeWorkspaceStatus) return;
            if (developLuminaMode && luminaSourceDir) return;
            // Reflect the editor's current file as the file Claude is editing,
            // even before the user clicks Send Context — the label was lagging
            // until the next spawn before.
            claudeWorkspaceFilePath = currentFilePath;
            claudeWorkspaceStatus.textContent = currentFilePath
                ? `Editing ${basename(currentFilePath)}`
                : 'No file attached';
            claudeWorkspaceStatus.title = currentFilePath || '';
        }

        function updateAgentWorkspaceLabel() {
            if (!agentWorkspaceStatus) return;
            agentWorkspaceFilePath = currentFilePath;
            if (developLuminaMode && luminaSourceDir) {
                agentWorkspaceStatus.textContent = `Editing Lumina source · ${basename(luminaSourceDir)}`;
                agentWorkspaceStatus.title = luminaSourceDir;
                return;
            }
            agentWorkspaceStatus.textContent = currentFilePath
                ? `Editing ${basename(currentFilePath)}`
                : 'No file attached';
            agentWorkspaceStatus.title = currentFileDirectory() || currentFilePath || '';
        }

        function forgetOpenedPath(path) {
            if (localStorage.getItem(lastOpenedFilePathKey) === path) {
                localStorage.removeItem(lastOpenedFilePathKey);
            }
    writeRecentFilePaths(readRecentFilePaths().filter((recentPath) => recentPath !== path));
            if (currentFilePath === path) {
                currentFilePath = null;
                notifyActiveFileChanged();
            }
        }

        function currentFileDirectory() {
            return dirname(currentFilePath);
        }

function currentSelectionText() {
    return editor.value.slice(editor.selectionStart, editor.selectionEnd);
}

// ----- Assistant context ---------------------------------------------------
// Every message to Claude / OpenAI Codex / Cursor Agent / Hermes carries a snapshot of the
// editor (file, section, cursor, selection) taken when it is sent, shown as a
// chip above the composer that the user can switch off.
const assistantContextStorageKey = (key) => `lumina-${key}-editor-context`;
const assistantContextEnabled = {
    claude: localStorage.getItem(assistantContextStorageKey('claude')) !== 'off',
    agent: localStorage.getItem(assistantContextStorageKey('agent')) !== 'off'
};

// Assistant edits: the editor content before the first unreviewed turn, so
// changes the assistant writes to disk can be shown as a diff and reverted.
let assistantBaseline = null;
let lastAssistantTurnEndedAt = null;
let assistantWasBusy = false;

function assistantBusyNow() {
    return Boolean(claudeChatState?.busy || agentChatState?.busy);
}

/** Called from the busy-UI updaters; records when the last turn finished. */
function noteAssistantBusyChange() {
    const busy = assistantBusyNow();
    if (assistantWasBusy && !busy) lastAssistantTurnEndedAt = performance.now();
    assistantWasBusy = busy;
}

function beginAssistantTurn(provider) {
    if (!currentFilePath) return;
    assistantBaseline = baselineForTurn(
        assistantBaseline,
        { path: currentFilePath, content: editor.value, provider },
        documentAlertMode === 'ai-edit'
    );
}

function currentEditorContext() {
    return buildEditorContext({
        filePath: currentFilePath,
        text: editor.value,
        selectionStart: editor.selectionStart,
        selectionEnd: editor.selectionEnd,
        dirty: isDocumentDirty()
    });
}

let assistantContextChipFrame = null;
function scheduleAssistantContextChips() {
    if (assistantContextChipFrame != null) return;
    assistantContextChipFrame = requestAnimationFrame(() => {
        assistantContextChipFrame = null;
        refreshAssistantContextChips();
    });
}

function refreshAssistantContextChips() {
    const chips = [[claudeContextChip, 'claude'], [agentContextChip, 'agent']]
        .filter(([chip]) => chip && chip.offsetParent !== null);
    if (!chips.length) return;
    const label = contextChipLabel(currentEditorContext());
    for (const [chip, key] of chips) {
        const enabled = assistantContextEnabled[key];
        const labelEl = chip.querySelector('.composer-context-label');
        if (labelEl) labelEl.textContent = label;
        chip.setAttribute('aria-pressed', String(enabled));
        chip.title = enabled
            ? 'Sent with your message: file, section, cursor and selection. Click to leave it out.'
            : 'Editor context is off. Click to send it with your messages.';
    }
}

function toggleAssistantContext(key) {
    assistantContextEnabled[key] = !assistantContextEnabled[key];
    try {
        localStorage.setItem(assistantContextStorageKey(key), assistantContextEnabled[key] ? 'on' : 'off');
    } catch (_) { /* per-viewer convenience only */ }
    refreshAssistantContextChips();
}

// The assistants read and edit the file on disk, so make the disk match the
// editor before every turn. Skipped while an outside change is unresolved, so
// it isn't silently overwritten (the context block then says "unsaved").
async function persistBufferForAssistant() {
    if (!currentFilePath || !isDocumentDirty()) return;
    if (documentAlertMode === 'disk-changed') return;
    const content = editor.value;
    try {
        const file = await writeOpenDocument(currentFilePath, content);
        currentFileMtime = file.modifiedMs ?? currentFileMtime;
        markDocumentPersisted(content);
        syncDocumentDirtyFromContent();
    } catch (error) {
        setUpdateStatus(`Couldn't save before sending: ${error?.message || error}`);
    }
}

/** Saves the buffer, then returns what to send and what to show in the transcript. */
async function prepareAssistantMessage(key, text) {
    await persistBufferForAssistant();
    const context = assistantContextEnabled[key] ? currentEditorContext() : null;
    return {
        send: withEditorContext(text, context),
        display: text,
        contextLabel: context ? contextChipLabel(context) : null
    };
}

function renderAssistantPresetsMenu(menu, onPick) {
    if (!menu) return;
    menu.replaceChildren(...ASSISTANT_PRESETS.map((preset) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.setAttribute('role', 'menuitem');
        item.textContent = preset.label;
        item.title = preset.prompt;
        item.addEventListener('click', () => onPick(preset));
        return item;
    }));
}

function setPresetsMenuOpen(menu, button, open) {
    if (!menu) return;
    menu.classList.toggle('hidden', !open);
    button?.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('button')?.focus();
}

// The backend pushes `lumina-file-changed` whenever the open file is modified on
// disk (native filesystem events, debounced ~200ms). We attach the listener once
// and let it run for the app's lifetime; watch/unwatch just (de)register which
// file the backend reports on.
async function ensureFileChangeListener() {
    if (fileChangedUnlisten) return;
    fileChangedUnlisten = await listen('lumina-file-changed', (event) => {
        applyExternalFileUpdate(event.payload);
    });
}

// Apply an OpenedFile reported from disk (by the native watcher or the poll
// fallback) onto the editor, if it's still the file we're showing.
function applyExternalFileUpdate(file) {
    // Ignore events for a file we're no longer showing (stale backend watch).
    if (!file || !currentFilePath || file.path !== currentFilePath) return;
    // Skip echoes of our own save (content already matches the editor).
    if (file.content === editor.value) {
        currentFileMtime = Math.max(currentFileMtime, file.modifiedMs ?? 0);
        return;
    }
    // Also skip reports of what we wrote or loaded ourselves, even if the user
    // has typed more since: that's not an external change.
    if (ownWrites.isOwnWrite(file, currentFileMtime, lastPersistedContent)) return;
    if (isAssistantEdit({
        baseline: assistantBaseline,
        changedPath: file.path,
        assistantBusy: assistantBusyNow(),
        lastTurnEndedAt: lastAssistantTurnEndedAt,
        now: performance.now(),
        reviewOpen: documentAlertMode === 'ai-edit'
    })) {
        applyAssistantEdit(file);
        return;
    }
    if (shouldBlockExternalReload(isDocumentDirty(), file.content, editor.value)) {
        pendingExternalFile = file;
        showDocumentAlertBanner('disk-changed', file);
        return;
    }
    currentFileMtime = file.modifiedMs ?? currentFileMtime;
    replaceTextInPlace(file.content);
    markDocumentPersisted(file.content);
    updateEditorMetrics();
    void updatePreview();
}

// Apply an assistant's on-disk edit as one undoable step and open the review
// banner (diff against the pre-turn baseline, Keep / Revert). If the user typed
// during the turn, don't overwrite their text: fall back to the conflict banner.
function applyAssistantEdit(file) {
    if (isDocumentDirty()) {
        pendingExternalFile = file;
        showDocumentAlertBanner('disk-changed', file);
        return;
    }
    currentFileMtime = file.modifiedMs ?? currentFileMtime;
    replaceTextInPlace(file.content);
    markDocumentPersisted(file.content);
    updateEditorMetrics();
    void updatePreview();
    showAssistantEditReview(file.content);
}

function showAssistantEditReview(afterContent) {
    const baseline = assistantBaseline;
    if (!baseline) return;
    const name = currentFilePath ? `"${basename(currentFilePath)}"` : 'the document';
    showDocumentConflictBanner({
        mode: 'ai-edit',
        message: `${baseline.provider} edited ${name}. The changes are in the editor; keep them or revert to the version before.`,
        leftContent: baseline.content,
        rightContent: afterContent
    });
}

// An edit proposed through Lumina's MCP tools: applied to the editor buffer
// (which may hold unsaved text the file doesn't), saved, and opened for review.
async function applyAssistantBufferEdit(newContent, provider) {
    const reviewOpen = documentAlertMode === 'ai-edit';
    assistantBaseline = baselineForTurn(
        assistantBaseline,
        { path: currentFilePath, content: editor.value, provider },
        reviewOpen
    );
    replaceTextInPlace(newContent);
    if (currentFilePath) {
        const file = await writeOpenDocument(currentFilePath, newContent);
        currentFileMtime = file.modifiedMs ?? currentFileMtime;
        markDocumentPersisted(newContent);
    } else {
        syncDocumentDirtyFromContent();
    }
    updateEditorMetrics();
    void updatePreview();
    showAssistantEditReview(newContent);
}

async function collectPreviewDiagnostics() {
    // Lazy diagrams only show their errors once rendered.
    await flushPendingMermaid(preview);
    const lineOf = (element) => {
        const line = previewLineForElement(element);
        return line == null ? null : line + 1;
    };
    const problems = [];
    for (const element of preview.querySelectorAll('pre.mermaid-error')) {
        problems.push({ kind: 'mermaid', line: lineOf(element), message: element.dataset.error || element.textContent || '' });
    }
    for (const element of preview.querySelectorAll('.katex-error')) {
        problems.push({
            kind: 'math',
            line: lineOf(element),
            message: element.getAttribute('title') || 'KaTeX could not parse this expression',
            source: element.textContent || ''
        });
    }
    return problems;
}

const editorToolHost = {
    snapshot: () => ({
        filePath: currentFilePath,
        text: editor.value,
        selectionStart: editor.selectionStart,
        selectionEnd: editor.selectionEnd,
        dirty: isDocumentDirty()
    }),
    diagnostics: collectPreviewDiagnostics,
    applyEdit: (text) => applyAssistantBufferEdit(text, 'Claude')
};

// Tool calls from Claude via Lumina's editor MCP server (see editor_mcp.rs).
void listen('lumina-mcp-request', async (event) => {
    const { id, tool, args } = event.payload || {};
    if (typeof id !== 'number') return;
    let result;
    try {
        result = await runEditorTool(String(tool || ''), args, editorToolHost);
    } catch (error) {
        result = { content: [{ type: 'text', text: `Lumina error: ${error?.message || error}` }], isError: true };
    }
    try {
        await invoke('editor_mcp_respond', { id, result });
    } catch (_) { /* the call timed out on the Rust side */ }
});

function keepAssistantEdit() {
    const provider = assistantBaseline?.provider || 'the assistant';
    assistantBaseline = null;
    hideDocumentAlertBanner();
    setUpdateStatus(`Kept ${provider}'s edits.`);
}

async function revertAssistantEdit() {
    const baseline = assistantBaseline;
    if (!baseline || baseline.path !== currentFilePath) {
        hideDocumentAlertBanner();
        return;
    }
    replaceTextInPlace(baseline.content);
    try {
        if (!currentFilePath) throw new Error('unsaved document');
        const file = await writeOpenDocument(currentFilePath, baseline.content);
        currentFileMtime = file.modifiedMs ?? currentFileMtime;
        markDocumentPersisted(baseline.content);
    } catch (error) {
        syncDocumentDirtyFromContent();
        setUpdateStatus(`Revert saved to the editor but not to disk: ${error?.message || error}`);
    }
    assistantBaseline = null;
    hideDocumentAlertBanner();
    updateEditorMetrics();
    void updatePreview();
    setUpdateStatus(`Reverted ${baseline.provider}'s edits.`);
}

function isDocumentDirty() {
    return documentDirtyFlag;
}

function syncDocumentDirtyFromContent() {
    documentDirtyFlag = editor.value !== lastPersistedContent;
    refreshDirtyIndicator();
}

function markEditorEdited() {
    editorEditGeneration += 1;
    documentDirtyFlag = true;
    scheduleDirtyIndicatorRefresh();
}

function scheduleDirtyIndicatorRefresh() {
    clearTimeout(dirtyIndicatorTimer);
    const delay = editorDirtyUiDebounceMsForSize(editor.value.length);
    if (delay === 0) {
        refreshDirtyIndicator();
        return;
    }
    dirtyIndicatorTimer = setTimeout(() => {
        dirtyIndicatorTimer = null;
        refreshDirtyIndicator();
    }, delay);
}

function currentRecoveryPath() {
    return recoveryPathForDocument(currentFilePath);
}

// Title, file proxy icon, and unsaved dot of this native window/tab.
function syncWindowDocument() {
    scheduleCommandAvailability();
    reportWindowDocument({
        path: currentFilePath,
        fallbackName: !currentFilePath && editor.value === exampleMarkdown ? 'Lumina Help' : '',
        dirty: isDocumentDirty(),
        pristine: !currentFilePath && editor.value.length === 0 && !isDocumentDirty()
    });
}

function refreshDirtyIndicator() {
    syncWindowDocument();
    const path = filenameDisplay.dataset.fullPath;
    if (!path) return;
    const name = basename(path);
    filenameName.textContent = isDocumentDirty() ? `${name} •` : name;
}

function markDocumentPersisted(content = editor.value) {
    lastPersistedContent = content;
    documentDirtyFlag = false;
    refreshDirtyIndicator();
    if (!isDocumentDirty() && documentAlertMode !== 'ai-edit') {
        hideDocumentAlertBanner();
        void deleteRecoveryForCurrentFile();
    }
}

async function deleteRecoveryForCurrentFile() {
    try {
        await invoke('delete_recovery_snapshot', { path: currentRecoveryPath() });
    } catch (_) {}
    pendingRecoverySnapshot = null;
}

async function writeRecoverySnapshot() {
    if (!isDocumentDirty()) return;
    try {
        await invoke('write_recovery_snapshot', {
            path: currentRecoveryPath(),
            content: editor.value,
            diskMtimeMs: currentFileMtime ?? 0
        });
    } catch (_) {}
}

function scheduleRecoverySnapshot() {
    clearTimeout(recoveryTimer);
    if (!isDocumentDirty()) return;
    recoveryTimer = setTimeout(() => {
        void writeRecoverySnapshot();
    }, recoveryDebounceMs);
}

// Write the open document's buffer, remembering the content first so the
// watcher event for this write is recognised as ours.
function writeOpenDocument(path, content) {
    const settle = ownWrites.begin(content);
    return invoke('write_document', { path, content }).finally(settle);
}

async function performAutosave({ silent = true } = {}) {
    if (!currentFilePath || !isDocumentDirty() || autosaveInFlight) return;
    // Another program changed the file and the user hasn't chosen yet: don't
    // silently overwrite their change. The recovery snapshot still protects
    // the editor buffer.
    if (documentAlertMode === 'disk-changed') {
        void writeRecoverySnapshot();
        return;
    }
    autosaveInFlight = true;
    try {
        const file = await writeOpenDocument(currentFilePath, editor.value);
        currentFilePath = file.path;
        currentFileMtime = file.modifiedMs ?? currentFileMtime;
        markDocumentPersisted(editor.value);
        setUpdateStatus(silent ? 'Autosaved.' : 'Saved.');
        await deleteRecoveryForCurrentFile();
        if (gitVisible) void refreshGitStatus();
    } catch (error) {
        setUpdateStatus(`Autosave failed: ${error?.message || error}`);
        void writeRecoverySnapshot();
    } finally {
        autosaveInFlight = false;
    }
}

function scheduleDocumentPersistence() {
    scheduleRecoverySnapshot();
    if (!isDocumentDirty()) return;
    if (!currentFilePath) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
        void performAutosave({ silent: true });
    }, autosaveDebounceMs);
}

async function flushDocumentPersistence() {
    previewEditor.finish();
    clearTimeout(autosaveTimer);
    clearTimeout(recoveryTimer);
    if (currentFilePath && isDocumentDirty()) {
        await performAutosave({ silent: true });
        return;
    }
    if (isDocumentDirty()) {
        await writeRecoverySnapshot();
    }
}

function hideDocumentAlertBanner() {
    documentAlertMode = null;
    pendingExternalFile = null;
    pendingRecoverySnapshot = null;
    pendingReloadFile = null;
    documentAlertBanner?.classList.add('hidden');
    documentAlertDiffWrap?.classList.add('hidden');
    if (documentAlertSummary) documentAlertSummary.textContent = '';
}

function renderDocumentAlertDiff(leftText, rightText) {
    const preview = buildDocumentDiffPreview(leftText, rightText);
    if (documentAlertSummary) {
        documentAlertSummary.textContent = preview.summaryText;
    }
    if (!documentAlertDiff || !documentAlertDiffWrap) return preview;

    documentAlertDiff.replaceChildren();
    if (!preview.lines.length) {
        documentAlertDiffWrap.classList.add('hidden');
        return preview;
    }

    documentAlertDiffWrap.classList.remove('hidden');
    for (const line of preview.lines) {
        const row = document.createElement('span');
        row.className = 'document-alert-diff-line';
        if (line.type === 'add') {
            row.classList.add('is-add');
            row.textContent = `+ ${line.text}`;
        } else if (line.type === 'del') {
            row.classList.add('is-del');
            row.textContent = `- ${line.text}`;
        } else if (line.type === 'more') {
            row.classList.add('is-more');
            row.textContent = line.text;
        } else {
            row.classList.add('is-ctx');
            row.textContent = `  ${line.text}`;
        }
        documentAlertDiff.appendChild(row);
    }
    return preview;
}

function showDocumentConflictBanner({
    mode,
    message,
    leftContent,
    rightContent,
    payload = null
}) {
    if (!documentAlertBanner) return;
    const copy = describeConflictAction(mode);
    documentAlertMode = mode;
    pendingExternalFile = mode === 'disk-changed' ? payload : null;
    pendingRecoverySnapshot = mode === 'recovery' ? payload : null;
    pendingReloadFile = mode === 'reload' ? payload : null;

    if (documentAlertTitle) documentAlertTitle.textContent = copy.title;
    if (documentAlertMessage) documentAlertMessage.textContent = message;
    if (documentAlertPrimaryBtn) documentAlertPrimaryBtn.textContent = copy.primaryLabel;
    if (documentAlertSecondaryBtn) {
        documentAlertSecondaryBtn.textContent = copy.secondaryLabel;
        documentAlertSecondaryBtn.classList.toggle('hidden', mode === 'reload');
    }
    documentAlertDismissBtn?.classList.toggle('hidden', mode === 'reload');

    if (documentAlertDiffLeftLabel) {
        documentAlertDiffLeftLabel.textContent = copy.leftLabel;
    }
    if (documentAlertDiffRightLabel) {
        documentAlertDiffRightLabel.textContent = copy.rightLabel;
    }

    renderDocumentAlertDiff(leftContent, rightContent);
    documentAlertBanner.classList.remove('hidden');
}

function showDocumentAlertBanner(mode, payload) {
    if (mode === 'disk-changed') {
        const label = basename(payload?.path || currentFilePath || 'this file');
        showDocumentConflictBanner({
            mode,
            message: `Another program saved changes to "${label}". Autosave is paused until you choose; saving keeps your edits.`,
            leftContent: editor.value,
            rightContent: payload.content,
            payload
        });
        return;
    }

    if (mode === 'recovery') {
        const label = basename(payload?.path || currentFilePath || 'this document');
        const diskContent = payload?.diskContent ?? editor.value;
        showDocumentConflictBanner({
            mode,
            message: `Lumina found an unsaved recovery snapshot for "${label}" from a previous session.`,
            leftContent: payload.content,
            rightContent: diskContent,
            payload
        });
    }
}

async function applyPendingExternalFile() {
    const file = pendingExternalFile;
    if (!file) return;
    hideDocumentAlertBanner();
    currentFileMtime = file.modifiedMs ?? currentFileMtime;
    replaceTextInPlace(file.content);
    markDocumentPersisted(file.content);
    updateEditorMetrics();
    void updatePreview();
    editor.focus();
    setUpdateStatus(`Reloaded ${basename(file.path)} from disk.`);
}

async function applyPendingRecoverySnapshot() {
    const recovery = pendingRecoverySnapshot;
    if (!recovery) return;
    hideDocumentAlertBanner();
    if (currentFilePath) {
        replaceTextInPlace(recovery.content);
        updateEditorMetrics();
        void updatePreview();
    } else {
        setEditorContent(recovery.content, 'Untitled document');
    }
    syncDocumentDirtyFromContent();
    await deleteRecoveryForCurrentFile();
    editor.focus();
    setUpdateStatus('Restored the recovered draft into the editor.');
}

async function applyReloadFromDisk(file) {
    if (!file) return;
    hideDocumentAlertBanner();
    currentFileMtime = file.modifiedMs ?? 0;
    replaceTextInPlace(file.content);
    markDocumentPersisted(file.content);
    updateEditorMetrics();
    void updatePreview();
    await deleteRecoveryForCurrentFile();
    editor.focus();
    setUpdateStatus(`Reloaded ${basename(file.path)} from disk.`);
}

async function refreshEditorFromDisk(file, { identical = false } = {}) {
    currentFileMtime = file.modifiedMs ?? currentFileMtime;
    if (!identical) {
        markDocumentPersisted(file.content);
    } else {
        markDocumentPersisted(editor.value);
    }
    previewPlace.capture(lastInputRenderedSource ?? editor.value, editor.value);
    schedulePreviewUpdate();
    editor.focus();
}

async function dismissRecoverySnapshot() {
    await deleteRecoveryForCurrentFile();
    hideDocumentAlertBanner();
    setUpdateStatus('Kept the on-disk version.');
}

async function maybeOfferRecoveryRestore(path, diskContent) {
    try {
        const recovery = await invoke('read_recovery_snapshot', {
            path: recoveryPathForDocument(path)
        });
        if (!recovery) return;
        if (!shouldOfferRecovery({
            recoveryContent: recovery.content,
            diskContent
        })) {
            await invoke('delete_recovery_snapshot', { path: recoveryPathForDocument(path) });
            return;
        }
        showDocumentAlertBanner('recovery', { ...recovery, diskContent });
    } catch (_) {}
}

async function maybeOfferUntitledRecovery() {
    if (currentFilePath) return;
    await maybeOfferRecoveryRestore(UNTITLED_RECOVERY_PATH, editor.value);
}

// Native filesystem events can be dropped (network/synced volumes, editors that
// rename-replace in ways the watcher misses), so we also poll the open file's
// mtime as a safety net. The backend only returns content when it's actually
// newer than what we last saw, so an unchanged file costs just a stat.
function startFilePoll() {
    stopFilePoll();
    filePollIntervalId = setInterval(() => {
        if (!currentFilePath) return;
        invoke('poll_file_for_changes', { path: currentFilePath, knownModifiedMs: currentFileMtime })
            .then((file) => { if (file) applyExternalFileUpdate(file); })
            .catch(() => {});
    }, filePollIntervalMs);
}

function stopFilePoll() {
    if (filePollIntervalId !== null) {
        clearInterval(filePollIntervalId);
        filePollIntervalId = null;
    }
}

function stopFileWatcher() {
    stopFilePoll();
    invoke('unwatch_file').catch(() => {});
}

async function startFileWatcher(path) {
    await ensureFileChangeListener();
    startFilePoll();
    try {
        await invoke('watch_file', { path: path || currentFilePath });
    } catch (_) {
        // Watching is best-effort; the document is still fully usable without it.
    }
}

async function openFilePath(path) {
    const endInvoke = perf.startSpan('app.open_file.invoke', { detail: path });
    hideDocumentAlertBanner();
    setFilenameLabel(`Opening: ${path}`, path);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const file = await invoke('open_file_path', { path });
    endInvoke({ chars: file.content.length });
    currentFileMtime = file.modifiedMs ?? 0;
    const endSetContent = perf.startSpan('app.open_file.set_content', {
        chars: file.content.length
    });
    setEditorContent(file.content, `Editing: ${file.path}`, file.path);
    endSetContent();
    markDocumentPersisted(file.content);
    rememberOpenedPath(file.path);
    void startFileWatcher(file.path);
    editor.focus();
    void maybeOfferRecoveryRestore(file.path, file.content);
    return file;
}

function isWindowPristine() {
    return !currentFilePath && editor.value.length === 0 && !isDocumentDirty();
}

// Open dialog, Open Recent, path box: a file already open in another tab is
// focused there; otherwise it loads here if this window is empty, or in a new
// tab. With `inPlace` (Files pane, preview links) it replaces this document.
async function openDocument(path, { inPlace = false, newTab = false } = {}) {
    if (await focusWindowWithDocument(path)) return null;
    if (newTab || (!inPlace && !isWindowPristine() && path !== currentFilePath)) {
        await openDocumentWindow({ path });
        return null;
    }
    return openFilePath(path);
}

async function flushPendingOpenPathsFromBackend() {
    let paths;
    try {
        paths = await invoke('drain_pending_open_paths');
    } catch (error) {
        setUpdateStatus(`Unable to read pending files: ${error?.message || error}`);
        return false;
    }

    if (!Array.isArray(paths) || paths.length === 0) {
        return false;
    }

    for (const path of paths) {
        try {
            await openFilePath(path);
        } catch (error) {
            setUpdateStatus(`Unable to open ${path}: ${error?.message || error}`);
        }
    }
    return true;
}

/** Menu command: unlike startup, never loads over the open document. */
async function reopenLastFile() {
    const path = lastOpenedPath();
    if (!path) return;
    try {
        await openDocument(path);
    } catch (error) {
        setFilenameLabel('Untitled');
        setUpdateStatus(`Unable to reopen ${basename(path)}: ${error?.message || error}`);
    }
}

async function openLastOpenedFile() {
    const path = localStorage.getItem(lastOpenedFilePathKey) || readRecentFilePaths()[0];
    if (!path) {
        setUpdateStatus('No recent file to reopen.');
        return false;
    }

    try {
        await openFilePath(path);
        return true;
    } catch (error) {
        forgetOpenedPath(path);
        setFilenameLabel('Untitled');
        setUpdateStatus(`Unable to reopen ${basename(path)}: ${error?.message || error}`);
        return false;
    }
}

async function openRecentFile(recentIndex = null) {
    const recentPaths = readRecentFilePaths();
    if (recentPaths.length === 0) {
        setUpdateStatus('No recent files yet.');
        return;
    }

    let index = Number(recentIndex);
    if (!Number.isInteger(index)) {
        const options = recentPaths
            .map((path, optionIndex) => `${optionIndex + 1}. ${basename(path)}\n   ${path}`)
            .join('\n');
        const choice = window.prompt(`Open recent file:\n\n${options}\n\nEnter a number:`);
        if (!choice) return;
        index = Number(choice.trim()) - 1;
    }

    const path = recentPaths[index];
    if (!path) {
        setUpdateStatus('Recent file selection was not recognized.');
        return;
    }

    try {
        await openDocument(path);
    } catch (error) {
        setFilenameLabel('Untitled');
        const message = String(error?.message || error);
        if (/no such file|os error 2|cannot find|not found/i.test(message)) {
            // The file moved or was renamed. Tell the user plainly and keep the
            // entry in the list rather than silently dropping it, so they can
            // see what's missing instead of watching recents quietly disappear.
            setUpdateStatus(
                `"${basename(path)}" can’t be found — it may have been moved or renamed (${path}).`
            );
        } else {
            setUpdateStatus(`Unable to open ${basename(path)}: ${message}`);
        }
    }
}

        async function openFileWithDialog() {
            try {
                const selectedPath = await openDialog({
                    multiple: false,
                    filters: [
                        {
                            name: 'Markdown Documents',
                            extensions: ['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdx', 'txt']
                        }
                    ]
                });
                if (!selectedPath || Array.isArray(selectedPath)) return;

        await openDocument(selectedPath);
            } catch (error) {
                setFilenameLabel('Untitled');
                setUpdateStatus(`Open failed: ${error?.message || error}`);
                fileInput.click();
            }
        }

        function applySmartOutlineStyles() {
            const orderedLists = Array.from(preview.querySelectorAll('ol'));
            orderedLists.forEach((list) => list.classList.remove('outline-list'));

            for (const list of orderedLists) {
                if (!list.querySelector('ol')) continue;

                let root = list;
                let parentList = root.parentElement?.closest('ol');
                while (parentList) {
                    root = parentList;
                    parentList = root.parentElement?.closest('ol');
                }

                root.classList.add('outline-list');
            }
        }

        // Shared markdown pipeline: frontmatter -> math-protect -> marked ->
        // math-restore -> highlight/mermaid/katex. Used by the editor preview
        // and the Claude chat bubbles so both render code, diagrams, and LaTeX
        // identically.
        // Lazy diagrams change the preview's layout after the render returns;
        // refresh the scroll-sync line map once per frame when they land.
        let previewLayoutRefreshFrame = null;
        function schedulePreviewLayoutRefresh() {
            if (previewLayoutRefreshFrame != null) return;
            previewLayoutRefreshFrame = requestAnimationFrame(() => {
                previewLayoutRefreshFrame = null;
                rebuildPreviewLineMap();
                previewPlace.layoutChanged();
                outlinePane.layoutChanged();
            });
        }
        // `load` doesn't bubble, so images are caught on the way down.
        preview.addEventListener('load', schedulePreviewLayoutRefresh, true);
        new ResizeObserver(schedulePreviewLayoutRefresh).observe(preview);

        async function renderMarkdownInto(element, markdownText) {
            const { metadata, body } = splitYamlFrontmatter(markdownText || "");
            const normalizedValue = normalizeEscapedLatexDelimiters(
                normalizeMathBlocks(body)
            );
            const protectedValue = extractMathForMarkdown(normalizedValue);
            const tokens = lexBlocks(protectedValue.markdown);
            let html = restoreMathFromMarkdownHtml(renderBlocks(tokens), protectedValue.math);
            if (metadata) {
                html = renderFrontmatterHtml(metadata) + html;
            }
            element.innerHTML = sanitizePreviewHtml(html);
            const elements = collectBlockElements(element, tokens.length);
            styleDivBlocks(tokens, elements);
            if (element === preview || element.dataset.previewPatch) {
                void resolvePreviewImages(element, currentFilePath);
            }
            await highlightCodeBlocksIn(element);
            await renderMermaidInPreview(
                element,
                element === preview
                    ? { lazyRoot: preview, onRendered: schedulePreviewLayoutRefresh }
                    : {}
            );
            await applyKatexToPreview(element, normalizedValue);
            restoreLiteralDollars(element);
            return {
                tokens,
                elements,
                math: protectedValue.math,
                // Math and escaped dollars are swapped for placeholders, so only
                // plain documents can reuse these tokens as the source's own.
                plain: protectedValue.markdown === normalizedValue
            };
        }

        // Convert protected escaped-dollar sentinels back to literal `$`. Runs
        // after KaTeX so its auto-render pass never sees these as math
        // delimiters. Walks text nodes only, leaving rendered math/SVGs intact.
        function restoreLiteralDollars(element) {
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            const nodes = [];
            let node;
            while ((node = walker.nextNode())) {
                if (node.nodeValue.includes(LITERAL_DOLLAR_TOKEN)) {
                    nodes.push(node);
                }
            }
            for (const textNode of nodes) {
                textNode.nodeValue = textNode.nodeValue.split(LITERAL_DOLLAR_TOKEN).join('$');
            }
        }

        // SINGLE_ELEMENT_TOKEN_TYPES, tokensAreDomMappable, countElementTokens,
        // and diffTokenRange live in ./previewIncremental.js (pure + unit-tested).

        // Patch only the preview blocks that changed since the last render.
        // Returns true when it handled the render, false to fall back to a full
        // rebuild. Conservative by design: anything that could break the
        // token<->DOM correspondence (HTML blocks, reference-link definitions
        // resolved across blocks, mermaid which needs in-document layout, or an
        // active find overlay) declines the fast path.
        async function tryIncrementalPreviewRender(normalizedValue) {
            if (
                prevPreviewNormalized == null ||
                normalizedValue.includes('```mermaid') ||
                // Link reference definitions are resolved across the whole
                // document, so re-parsing an isolated block could drop them.
                /^ {0,3}\[[^\]]+\]:/m.test(normalizedValue)
            ) {
                return false;
            }

            let oldTokens;
            let newTokens;
            try {
                oldTokens = prevPreviewTokens ?? lexBlocks(prevPreviewNormalized);
                newTokens =
                    relexProse(oldTokens, prevPreviewNormalized, normalizedValue) ??
                    lexBlocks(normalizedValue);
            } catch {
                return false;
            }
            if (!tokensAreDomMappable(oldTokens) || !tokensAreDomMappable(newTokens)) {
                return false;
            }

            // Common prefix / suffix of unchanged tokens, compared by raw source.
            const { prefix, suffix } = diffTokenRange(oldTokens, newTokens);

            // Whole document changed: no savings over a full render.
            if (prefix + suffix === 0) return false;

            // Verify the cache still matches the live DOM before mutating it.
            const oldElements = previewBlockElements;
            if (
                oldElements.length !== oldTokens.length ||
                oldElements.some((el, index) =>
                    el
                        ? el.parentElement !== preview
                        : countElementTokens(oldTokens, index, index + 1) !== 0
                )
            ) {
                return false;
            }

            // Render just the changed blocks through the shared pipeline in a
            // detached container, then splice the resulting nodes into place.
            const changedTokens = newTokens.slice(prefix, newTokens.length - suffix);
            const scratch = document.createElement('div');
            scratch.dataset.previewPatch = 'true';
            const patch = await renderMarkdownInto(
                scratch,
                changedTokens.map((token) => token.raw).join('')
            );
            if (patch.tokens.length !== changedTokens.length) return false;

            const suffixElements = oldElements.slice(oldElements.length - suffix);
            const anchor = suffixElements.find(Boolean) ?? null;
            for (const el of oldElements.slice(prefix, oldElements.length - suffix)) el?.remove();
            for (const el of patch.elements) if (el) preview.insertBefore(el, anchor);

            previewBlockElements = [...oldElements.slice(0, prefix), ...patch.elements, ...suffixElements];
            prevPreviewTokens = newTokens;
            prevPreviewNormalized = normalizedValue;
            return true;
        }

        async function executePreviewRender() {
            const end = perf.startSpan('editor.preview.render', {
                chars: editor.value.length
            });
            const rawValue = editor.value;
            // Records what the preview currently reflects so the input-path
            // render can skip redundant full rebuilds. Set here (the single
            // choke point for every render path) so it stays accurate after
            // opening files, undo/redo, and external file updates too.
            lastInputRenderedSource = rawValue;
            updateEditorMetrics();

            const { scrollTop } = preview;

            // Abort the moment the user resumes typing: an in-flight render's
            // heavy async work (full rebuild, KaTeX, highlighting) otherwise keeps
            // competing with the textarea for the main thread even though its output
            // is already stale. Bailing is safe — the input handler has re-armed the
            // debounce, so a fresh render for the new source is already queued. Clear
            // the render-source marker so that queued render can't be skipped as a
            // redundant rebuild of a preview we only half-built.
            const renderSuperseded = () => editor.value !== rawValue;
            const bailIfSuperseded = () => {
                if (!renderSuperseded()) return false;
                lastInputRenderedSource = null;
                return true;
            };

            const { metadata, body } = splitYamlFrontmatter(rawValue || '');
            const normalizedValue = normalizeEscapedLatexDelimiters(
                normalizeMathBlocks(body)
            );
            const frontmatter = metadata ? rawValue.slice(0, rawValue.length - body.length) : '';
            const firstBodyLine = frontmatter.split('\n').length - 1;
            let handledIncrementally = false;
            try {
                // Frontmatter renders as a header above the blocks; patching
                // them is only right while it is unchanged.
                handledIncrementally =
                    frontmatter === prevPreviewFrontmatter &&
                    (await tryIncrementalPreviewRender(normalizedValue));
            } catch {
                handledIncrementally = false;
            }
            if (bailIfSuperseded()) {
                end({ superseded: true });
                return;
            }
            if (!handledIncrementally) {
                const rendered = await renderMarkdownInto(preview, rawValue);
                if (bailIfSuperseded()) {
                    // The DOM no longer matches the cached tokens.
                    prevPreviewTokens = null;
                    prevPreviewNormalized = null;
                    end({ superseded: true, mode: 'full' });
                    return;
                }
                // With placeholders, the source's own tokens are lexed on the
                // next edit instead of delaying this render.
                prevPreviewTokens = rendered.plain ? rendered.tokens : null;
                prevPreviewNormalized = normalizedValue;
                prevPreviewFrontmatter = frontmatter;
                previewBlockElements = rendered.elements;
                previewBlockLines = toSourceLines(blockLines(rendered.tokens, 0, rendered.math), body, firstBodyLine);
            } else {
                previewBlockLines = toSourceLines(blockLines(prevPreviewTokens), body, firstBodyLine);
                styleDivBlocks(prevPreviewTokens, previewBlockElements);
            }

            applySmartOutlineStyles();
            rebuildPreviewLineMap();
            if (findBarVisible && findNeedle()) updateFindMatchStatus();
            else clearPreviewFind();
            if (previewPlace.restore(rawValue)) { /* back where the reader was */ }
            else if (keepPreviewScroll) preview.scrollTop = scrollTop;
            else syncPreviewScrollToEditor();
            keepPreviewScroll = false;
            outlinePane.update();
            end({
                mode: handledIncrementally ? 'incremental' : 'full',
                chars: rawValue.length
            });
        }

        // Fractional source line currently sitting at the top of the editor
        // viewport. Fractional (not floored) so the preview tracks smoothly
        // through soft-wrapped prose as well as hard newline-delimited text.
        function getEditorAnchorLine() {
            return editor.topLine;
        }

        // Maps source lines to rendered preview offsets. Every block records TWO
        // points: its top at its first line and its bottom at the line just past
        // its last one, so the gap between blocks maps to the blank lines that
        // separate them instead of stretching across the text.
        let previewLineMap = [];
        function rebuildPreviewLineMap() {
            const map = [];
            const origin =
                preview.getBoundingClientRect().top -
                preview.scrollTop +
                (parseFloat(getComputedStyle(preview).paddingTop) || 0);
            const header = preview.querySelector(':scope > .document-frontmatter');
            if (header) {
                const rect = header.getBoundingClientRect();
                map.push({ line: 0, top: rect.top - origin });
                map.push({ line: previewBlockLines[0]?.start ?? 1, top: rect.bottom - origin });
            }
            previewBlockElements.forEach((el, index) => {
                if (!el?.isConnected || el.classList.contains('div-hidden')) return;
                const { start, end } = previewBlockLines[index];
                const rect = el.getBoundingClientRect();
                map.push({ line: start, top: rect.top - origin });
                // Raw HTML can wrap the blocks after it, so only its top is certain.
                if (prevPreviewTokens?.[index]?.type !== 'html') {
                    map.push({ line: end, top: rect.bottom - origin });
                }
            });
            // Keep the map increasing in both line and top so interpolation
            // stays well-defined where blocks abut.
            let last = null;
            previewLineMap = map.filter((entry) => {
                if (last && (entry.line < last.line || entry.top < last.top)) return false;
                // Blocks with no blank line between them: the line belongs to
                // the block it starts, not to the bottom of the one before.
                if (last && entry.line === last.line) {
                    last.top = entry.top;
                    return false;
                }
                last = entry;
                return true;
            });
        }

        // Convert a source line into a preview scrollTop by interpolating
        // between the two mapped blocks that bracket it.
        function previewTopForLine(anchorLine) {
            return previewTopForLineFromMap(previewLineMap, anchorLine);
        }

        // Inverse of previewTopForLine: fractional source line at preview scrollTop.
        function previewLineForTop(scrollTop) {
            return previewLineForTopFromMap(previewLineMap, scrollTop);
        }

        function syncPreviewScrollToEditor(sourceOffset = null) {
            const anchorLine =
                sourceOffset != null && Number.isFinite(sourceOffset)
                    ? editor.lineAt(sourceOffset)
                    : getEditorAnchorLine();

            const maxScroll = Math.max(0, preview.scrollHeight - preview.clientHeight);
            const targetTop = previewTopForLine(anchorLine);

            scrollSync = scrollSyncReduce(scrollSync, { type: 'SyncFromEditorApplied' });
            try {
                if (targetTop == null) {
                    // No block map (e.g. empty document): fall back to proportional.
                    preview.scrollTop = editor.scrollRatio * maxScroll;
                    return;
                }

                preview.scrollTop = Math.max(0, Math.min(targetTop, maxScroll));
            } finally {
                requestAnimationFrame(() => {
                    scrollSync = scrollSyncReduce(scrollSync, { type: 'ReleaseOwner' });
                });
            }
        }

        async function updatePreview() {
            // Rendering would discard the open edit; closing it renders instead.
            if (previewEditor.editing) return;
            if (previewPipelineBusy) {
                previewPipelinePending = true;
                return;
            }
            previewPipelineBusy = true;
            try {
                do {
                    previewPipelinePending = false;
                    await executePreviewRender();
                } while (previewPipelinePending);
            } finally {
                previewPipelineBusy = false;
            }
        }

        async function saveDocument() {
            previewEditor.finish();
            clearTimeout(autosaveTimer);
            if (!currentFilePath) {
                await saveDocumentAs();
                return;
            }
            try {
                const file = await writeOpenDocument(currentFilePath, editor.value);
                const pathChanged = currentFilePath !== file.path;
                currentFilePath = file.path;
                currentFileMtime = file.modifiedMs ?? currentFileMtime;
                markDocumentPersisted(editor.value);
                if (documentAlertMode === 'disk-changed') hideDocumentAlertBanner();
                setFilenameLabel(`Editing: ${file.path}`, file.path);
                setUpdateStatus('Saved.');
                await deleteRecoveryForCurrentFile();
                if (pathChanged) notifyActiveFileChanged();
                if (gitVisible) void refreshGitStatus();
            } catch (error) {
                setUpdateStatus(`Save failed: ${error?.message || error}`);
            }
        }

        async function saveDocumentAs() {
            previewEditor.finish();
            const defaultPath = currentFilePath || undefined;
            try {
                const path = await saveDialog({
                    title: 'Save',
                    defaultPath,
                    filters: [
                        { name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }
                    ]
                });
                if (!path) return;
                const file = await writeOpenDocument(path, editor.value);
                currentFilePath = file.path;
                currentFileMtime = file.modifiedMs ?? 0;
                markDocumentPersisted(editor.value);
                setFilenameLabel(`Editing: ${file.path}`, file.path);
                rememberOpenedPath(file.path);
                startFileWatcher(file.path, currentFileMtime);
                setUpdateStatus('Saved.');
                await deleteRecoveryForCurrentFile();
            } catch (error) {
                setUpdateStatus(`Save failed: ${error?.message || error}`);
            }
        }

        function blobToDataUrl(blob) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
            });
        }

        // Serialize every same-origin stylesheet into one CSS string, then inline
        // any font files it references as data URIs. This makes the exported HTML
        // fully self-contained so the headless browser renders it identically
        // (KaTeX math fonts in particular) when opening it from a temp file.
        async function collectInlinedCss() {
            let css = '';
            for (const sheet of document.styleSheets) {
                let rules;
                try {
                    rules = sheet.cssRules;
                } catch (_) {
                    continue; // cross-origin sheet — its rules aren't readable
                }
                for (const rule of rules) css += rule.cssText + '\n';
            }
            const fontUrlRe = /url\((['"]?)([^'")]+\.(?:woff2?|ttf|otf|eot))(\?[^'")]*)?\1\)/gi;
            const urls = new Set();
            let match;
            while ((match = fontUrlRe.exec(css))) urls.add(match[2]);
            const replacements = new Map();
            await Promise.all([...urls].map(async (url) => {
                try {
                    const response = await fetch(url);
                    if (!response.ok) return;
                    replacements.set(url, await blobToDataUrl(await response.blob()));
                } catch (_) { /* leave the original url in place */ }
            }));
            return css.replace(fontUrlRe, (full, _quote, url) =>
                replacements.has(url) ? `url("${replacements.get(url)}")` : full);
        }

        /** Closes an open preview edit and waits until the preview is current. */
        async function settlePreview() {
            if (!previewEditor.finish()) {
                throw new Error('finish or cancel the edit in the preview first');
            }
            cancelScheduledInputPreviewRender();
            while (previewPipelineBusy) await new Promise((resolve) => setTimeout(resolve, 20));
            if (editor.value !== lastInputRenderedSource) await updatePreview();
        }

        async function buildExportHtml() {
            await flushPendingMermaid(preview);
            const css = await collectInlinedCss();
            const rawName = currentFilePath ? basename(currentFilePath) : 'Untitled';
            const title = rawName.replace(/\.(md|markdown|txt)$/i, '')
                .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
            // Reuse the live preview's rendered markup and classes so the PDF
            // matches the on-screen document; force a clean white page and let
            // the normally-clipped content flow across pages.
            return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>${css}</style>
<style>
  @page { margin: 16mm; }
  html, body { background: #fff !important; color: #000 !important; margin: 0; }
  #preview { padding: 0 !important; max-width: none !important;
             height: auto !important; max-height: none !important;
             overflow: visible !important; color: #000 !important; background: #fff !important; }
</style>
</head>
<body>
${detachedPreview('file').outerHTML}
</body>
</html>`;
        }

        // Renders the live preview to a PDF at `outPath` and reveals it in the OS
        // file manager. Returns true on a successful direct export.
        async function renderPdfTo(outPath) {
            setUpdateStatus('Exporting to PDF…');
            try {
                await settlePreview();
                const html = await buildExportHtml();
                const saved = await invoke('export_pdf', { html, outPath });
                setUpdateStatus(`Exported to ${saved}`);
                invoke('reveal_in_file_manager', { path: saved }).catch(() => {});
                return true;
            } catch (error) {
                setUpdateStatus(`Export to PDF failed: ${error?.message || error}`);
                return false;
            }
        }

        function defaultPdfPath() {
            return currentFilePath
                ? currentFilePath.replace(/\.(md|markdown|txt)$/i, '') + '.pdf'
                : null;
        }

        // "Export as PDF…": let the user choose the destination via a save dialog,
        // defaulting next to the source document. Avoid the native print API: on
        // some macOS/WebKit/Tauri combinations the native print panel can abort
        // the app while mutating window styles.
        async function exportToPdfAs() {
            const suggested = defaultPdfPath();
            let chosen;
            try {
                chosen = await saveDialog({
                    title: 'Export as PDF',
                    defaultPath: suggested || 'Untitled.pdf',
                    filters: [{ name: 'PDF', extensions: ['pdf'] }],
                });
            } catch (error) {
                setUpdateStatus(`Export as PDF failed: ${error?.message || error}`);
                return;
            }
            if (!chosen) return; // user cancelled
            await renderPdfTo(chosen);
        }

        /** A copy of the preview to use outside Lumina, without the blocks it hides. */
        function detachedPreview(images) {
            const copy = preview.cloneNode(true);
            for (const hidden of copy.querySelectorAll('.div-hidden')) hidden.remove();
            detachPreviewImages(copy, images);
            return copy;
        }

        async function copyPreviewHtml() {
            try {
                await settlePreview();
            } catch (error) {
                setUpdateStatus(`Copy failed: ${error.message}`);
                return;
            }
            await copyToClipboard();
        }

        async function copyToClipboard(button = null) {
            await flushPendingMermaid(preview);
            try {
                await navigator.clipboard.writeText(detachedPreview('source').innerHTML);
            } catch (_) {
                const fallback = document.createElement('textarea');
                fallback.value = detachedPreview('source').innerHTML;
                document.body.appendChild(fallback);
                fallback.select();
                document.execCommand('copy');
                document.body.removeChild(fallback);
            }

            if (!button) return;

            const originalText = button.textContent;
            button.textContent = 'Copied!';
            button.classList.add('bg-green-600');
            button.classList.remove('bg-indigo-600');

            setTimeout(() => {
                button.textContent = originalText;
                button.classList.add('bg-indigo-600');
                button.classList.remove('bg-green-600');
            }, 2000);
        }

        function setUpdateStatus(message) {
            if (!updateStatus) return;
            updateStatus.textContent = message;
            updateStatus.title = message;
            updateStatus.classList.remove('hidden');
            updateStatus.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }

let preparedUpdateTag = null;
let pendingUpdateTimer = null;
/** The latest check's background download, or null when up to date. */
let updatePreparation = null;

function showInstallUpdateBadge(tagName, stage = 'manual') {
    const badge = updateBadge(tagName, stage);
    if (!badge) return hideInstallUpdateBadge();
    installUpdateBadge.textContent = badge.label;
    installUpdateBadge.title = badge.title;
    installUpdateBadge.disabled = stage === 'preparing';
    installUpdateBadge.classList.remove('hidden');
}

function hideInstallUpdateBadge() {
    installUpdateBadge.textContent = '';
    installUpdateBadge.title = '';
    installUpdateBadge.classList.add('hidden');
}

        function beginInstallProgressSession() {
            clearInterval(installProgressTickTimer);
            installProgressTickTimer = null;
            installProgressTracking = true;
            installProgressState = createInstallProgressState();
            installProgressAnchor = createInstallProgressAnchorState();
            updateStatus.classList.add('hidden');
            installProgressRoot.classList.remove('hidden');
            installProgressFill.style.width = '0%';
            if (installProgressPercent) {
                installProgressPercent.textContent = '—';
            }
            installProgressDetail.textContent = 'Preparing installation…';
            installProgressDetail.title = '';
            installProgressTickTimer = setInterval(() => {
                if (!installProgressTracking || !installProgressState) {
                    return;
                }
                syncInstallProgressView();
            }, installProgressTickMs);
        }

        function endInstallProgressSession() {
            clearInterval(installProgressTickTimer);
            installProgressTickTimer = null;
            installProgressTracking = false;
            installProgressState = null;
            installProgressRoot.classList.add('hidden');
            updateStatus.classList.remove('hidden');
        }

        function syncInstallProgressView() {
            if (!installProgressState) {
                return;
            }
            const now = performance.now();
            const terminalP = displayPercentFromInstallProgress(installProgressState);
            // When the shell printed a real progress bar, use that percent and `about … left`
            // as-is. Interpolation + scaled countdown were for the old step-floor mismatch and
            // disagree with install.sh (and the terminal).
            const hasBarLine = Number.isFinite(installProgressState.percent);
            const live =
                installProgressTracking &&
                !hasBarLine &&
                terminalP != null &&
                terminalP < 100
                    ? {
                          interpolatedPercent: getInterpolatedInstallPercent(
                              installProgressAnchor,
                              installProgressState,
                              now
                          ),
                          countdownSeconds: getCountdownSecondsRemaining(
                              installProgressAnchor,
                              now
                          )
                      }
                    : null;
            const view = createInstallProgressViewModel(installProgressState, live);
            installProgressFill.style.width = `${view.width}%`;
            if (installProgressPercent) {
                installProgressPercent.textContent = view.percentText;
            }
            installProgressDetail.textContent = view.subtitle;
            installProgressDetail.title = view.title;
        }

        async function installInBackground(tag = null) {
            if (installProgressTracking) return;
            beginInstallProgressSession();
            try {
                await backgroundInstall(tag, line => {
                    if (!installProgressState) return;
                    const { changed, done } = processInstallProgressLine(installProgressState, line);
                    if (!changed && !done) return;
                    refreshInstallProgressAnchor(installProgressAnchor, installProgressState);
                    syncInstallProgressView();
                });
            } catch (error) {
                endInstallProgressSession();
                setUpdateStatus('Installation failed. Try again from the Lumina menu.');
                await messageDialog(String(error), { title: 'Installation failed', kind: 'error' });
                return;
            }
            endInstallProgressSession();
            setUpdateStatus('Installed. Restart Lumina when ready.');
            await restartLumina();
        }

        function isPtyOrShellWriteErrorMessage(message) {
            const m = String(message);
            return (
                m.includes('os error 5') ||
                m.includes('Input/output error') ||
                m.includes('Broken pipe') ||
                m.includes('not running') ||
                m.includes('Not connected') ||
                m.includes('not connected')
            );
        }

        function nextTerminalTabId() {
            terminalTabCounter += 1;
            return `tab-${terminalTabCounter}`;
        }

        function getTerminalTab(tabId) {
            return terminalTabs.get(tabId) ?? null;
        }

        function getActiveTerminalTab() {
            return activeTerminalTabId ? terminalTabs.get(activeTerminalTabId) ?? null : null;
        }

        function syncActiveTerminalRefs() {
            const tab = getActiveTerminalTab();
            terminal = tab?.terminal ?? null;
            fitAddon = tab?.fitAddon ?? null;
        }

        function updateTerminalStatusLabel() {
            const tab = getActiveTerminalTab();
            if (!tab) {
                terminalStatus.textContent = 'Stopped';
                return;
            }
            if (tab.started) {
                terminalStatus.textContent = 'Running';
            } else if (tab.spawnError) {
                terminalStatus.textContent = 'Error';
            } else {
                terminalStatus.textContent = 'Starting';
            }
        }

        function activateTerminalTab(tabId) {
            const tab = getTerminalTab(tabId);
            if (!tab) return;
            activeTerminalTabId = tabId;
            for (const [id, entry] of terminalTabs) {
                const active = id === tabId;
                entry.hostEl.classList.toggle('hidden', !active);
                entry.tabButtonEl.classList.toggle('terminal-tab-active', active);
            }
            syncActiveTerminalRefs();
            updateTerminalStatusLabel();
            resizeTerminal();
            terminal?.focus();
        }

        async function ensureTerminalListeners() {
            if (terminalPtyHangupUnlisten == null) {
                terminalPtyHangupUnlisten = await listen('terminal-pty-hangup', (event) => {
                    const tabId = event.payload?.tabId;
                    if (tabId) {
                        void respawnShellProcess(tabId);
                    }
                });
            }
            if (terminalOutputUnlisten == null) {
                terminalOutputUnlisten = await listen('terminal-output', (event) => {
                    const payload = event.payload ?? {};
                    const tabId = payload.tabId;
                    const data = payload.data ?? '';
                    const tab = tabId ? getTerminalTab(tabId) : null;
                    if (!tab) return;
                    const stick = tabId === activeTerminalTabId && isTermAtBottom(tab.terminal);
                    tab.terminal.write(data);
                    if (stick) {
                        scheduleTerminalScrollToBottom(tab);
                    }
                });
            }
        }

        function createTerminalXterm(tab) {
            const xterm = new Terminal({
                cursorBlink: true,
                fontFamily: '"Fira Code Variable", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Apple Symbols", "Apple Color Emoji", monospace',
                fontSize: 13,
                allowProposedApi: true,
                theme: terminalTheme()
            });
            const tabFitAddon = new FitAddon();
            xterm.loadAddon(tabFitAddon);
            xterm.loadAddon(new Unicode11Addon());
            xterm.unicode.activeVersion = '11';
            xterm.open(tab.hostEl);
            xterm.registerLinkProvider({ provideLinks: provideTerminalFileLinks });
            xterm.onData((data) => {
                handleTerminalCommandInput(tab.id, data);
                void writeToTerminalPtyWithRetry(tab.id, data).catch((error) => {
                    xterm.write(`\r\nTerminal write failed: ${error?.message || error}\r\n`);
                    scheduleTerminalScrollToBottom(tab);
                });
            });
            tab.terminal = xterm;
            tab.fitAddon = tabFitAddon;
        }

        async function spawnTerminalTabShell(tab) {
            tab.spawnError = null;
            tab.terminal.write('Starting shell...\r\n');
            scheduleTerminalScrollToBottom(tab);
            tab.fitAddon.fit();
            await invoke('terminal_spawn', {
                tabId: tab.id,
                cols: tab.terminal.cols,
                rows: tab.terminal.rows
            });
            tab.started = true;
            updateTerminalStatusLabel();
        }

        async function createTerminalTab({ title = 'Shell', activate = true } = {}) {
            await ensureTerminalListeners();
            const id = nextTerminalTabId();
            const hostEl = document.createElement('div');
            hostEl.className = 'terminal-tab-panel hidden';
            hostEl.dataset.tabId = id;
            terminalHost.appendChild(hostEl);

            const tabButtonEl = document.createElement('button');
            tabButtonEl.type = 'button';
            tabButtonEl.className = 'terminal-tab';
            tabButtonEl.dataset.tabId = id;
            tabButtonEl.innerHTML =
                '<span class="terminal-tab-title"></span><span class="terminal-tab-close" aria-label="Close tab">×</span>';
            tabButtonEl.querySelector('.terminal-tab-title').textContent = title;
            tabButtonEl.addEventListener('click', (event) => {
                if (event.target.closest('.terminal-tab-close')) {
                    event.stopPropagation();
                    void closeTerminalTab(id);
                    return;
                }
                activateTerminalTab(id);
            });
            terminalTabBar.appendChild(tabButtonEl);

            const tab = {
                id,
                title,
                hostEl,
                tabButtonEl,
                terminal: null,
                fitAddon: null,
                started: false,
                spawnError: null,
                inputBuffer: '',
                lastFitCols: 0,
                lastFitRows: 0,
                scrollBottomRaf: null,
                respawnPromise: null
            };
            createTerminalXterm(tab);
            terminalTabs.set(id, tab);
            if (activate) {
                activateTerminalTab(id);
            }
            await spawnTerminalTabShell(tab);
            return tab;
        }

        async function closeTerminalTab(tabId) {
            const tab = getTerminalTab(tabId);
            if (!tab) return;
            if (terminalTabs.size === 1) {
                await invoke('terminal_kill', { tabId }).catch(() => {});
                tab.started = false;
                tab.terminal.clear();
                await spawnTerminalTabShell(tab);
                return;
            }
            await invoke('terminal_kill', { tabId }).catch(() => {});
            tab.hostEl.remove();
            tab.tabButtonEl.remove();
            terminalTabs.delete(tabId);
            if (activeTerminalTabId === tabId) {
                activateTerminalTab(terminalTabs.keys().next().value);
            } else {
                updateTerminalStatusLabel();
            }
        }

        async function respawnShellProcess(tabId) {
            const tab = getTerminalTab(tabId);
            if (!tab) {
                return;
            }
            if (tab.respawnPromise) {
                return tab.respawnPromise;
            }
            tab.respawnPromise = (async () => {
                try {
                    if (!tab.terminal) {
                        return;
                    }
                    await invoke('terminal_kill', { tabId });
                    await invoke('terminal_spawn', {
                        tabId,
                        cols: tab.terminal.cols,
                        rows: tab.terminal.rows
                    });
                    tab.started = true;
                    tab.spawnError = null;
                    updateTerminalStatusLabel();
                    tab.terminal.write(
                        '\r\n\x1b[33m[Shell restarted: previous process ended or the PTY closed (common after Ctrl+C or EIO).]\x1b[0m\r\n'
                    );
                    scheduleTerminalScrollToBottom(tab);
                } catch (e) {
                    tab.started = false;
                    tab.spawnError = e?.message || String(e);
                    tab.terminal?.write(`\r\n\x1b[31mFailed to start shell: ${tab.spawnError}\x1b[0m\r\n`);
                    scheduleTerminalScrollToBottom(tab);
                    updateTerminalStatusLabel();
                } finally {
                    tab.respawnPromise = null;
                }
            })();
            return tab.respawnPromise;
        }

        async function writeToTerminalPtyWithRetry(tabId, data) {
            try {
                await invoke('terminal_write', { tabId, data });
            } catch (error) {
                const message = error?.message || String(error);
                if (!isPtyOrShellWriteErrorMessage(message)) {
                    throw error;
                }
                await respawnShellProcess(tabId);
                await invoke('terminal_write', { tabId, data });
            }
        }

async function resolveLatestUpdateTag() {
    let latestTagInfo = null;

    try {
        const [releaseResponse, tagsResponse] = await Promise.all([
            fetch(releaseApiUrl, {
                headers: { Accept: 'application/vnd.github+json' },
                cache: 'no-store'
            }),
            fetch(tagsApiUrl, {
                headers: { Accept: 'application/vnd.github+json' },
                cache: 'no-store'
            })
        ]);

        let latestReleaseTagName = null;
        if (releaseResponse.ok) {
            const release = await releaseResponse.json();
            latestReleaseTagName = release.tag_name;
        } else if (releaseResponse.status !== 404) {
            throw new Error(`GitHub releases returned ${releaseResponse.status}`);
        }

        if (!tagsResponse.ok) {
            throw new Error(`GitHub tags returned ${tagsResponse.status}`);
        }

        latestTagInfo = selectLatestUpdateTag({
            latestReleaseTag: latestReleaseTagName,
            tags: await tagsResponse.json()
        });
    } catch (_) {
        latestTagInfo = null;
    }

    try {
        const repoInfo = await invoke('latest_lumina_repo_tag');
        const repoTag = repoInfo?.latestTag;
        if (repoTag && parseVersion(repoTag)) {
            if (!latestTagInfo || compareVersions(repoTag, latestTagInfo.tag) > 0) {
                latestTagInfo = { tag: repoTag, source: repoInfo.source || 'git' };
            }
        }
    } catch (_) {
        /* git unavailable — GitHub result (if any) still stands */
    }

    return latestTagInfo;
}

async function checkForUpdate({ background = false, force = false } = {}) {
            if (updateCheckInProgress) {
                if (updateCheckPromise && (force || !background)) {
                    return updateCheckPromise;
                }
                if (!background) {
                    setUpdateStatus('Update check already in progress…');
                }
                return false;
            }

            updateCheckInProgress = true;
            updatePreparation = null;
            lastUpdateCheckOutcome = null;
    if (!background) {
        setUpdateStatus('Checking for updates…');
    }

            updateCheckPromise = (async () => {
            try {
                const latestTagInfo = await resolveLatestUpdateTag();

                if (!latestTagInfo) {
                    lastUpdateCheckOutcome = { kind: 'none' };
                    if (!background) {
                        setUpdateStatus('No semver releases or tags found in the git repository.');
                    }
                    return false;
                }

                const { tag: latestTag, source } = latestTagInfo;
                const versionCmp = compareVersions(latestTag, currentVersion);
                lastUpdateCheckOutcome = {
                    kind: versionCmp > 0 ? 'available' : 'current',
                    latestTag,
                    currentVersion
                };
                if (versionCmp > 0) {
                    latestReleaseTag = latestTag;
                    updatePreparation = prepareDetectedUpdate(latestTag, { background });
                    return true;
                }
                latestReleaseTag = null;
                hideInstallUpdateBadge();
                if (!background) setUpdateStatus(`Lumina ${currentVersion} is the latest version.`);
                return false;
            } catch (error) {
        lastUpdateCheckOutcome = { kind: 'failed', error: String(error?.message || error) };
        if (!background) {
            setUpdateStatus(`Update check failed: ${error?.message || error}`);
        }
            return false;
            } finally {
                updateCheckInProgress = false;
                updateCheckPromise = null;
            }
            })();

            return updateCheckPromise;
        }

        // Downloads a new version in the background; the badge follows along.
        async function prepareDetectedUpdate(tag, { background = true } = {}) {
            clearTimeout(pendingUpdateTimer);
            // Most checks find nothing to download, so only a wait shows a badge.
            const showProgress = setTimeout(() => {
                if (latestReleaseTag === tag) showInstallUpdateBadge(tag, 'preparing');
            }, 1500);
            const stage = await prepareUpdate(tag);
            clearTimeout(showProgress);
            if (latestReleaseTag !== tag) return stage;
            if (stage === 'pending') {
                pendingUpdateTimer = setTimeout(
                    () => void checkForUpdate({ background: true }),
                    PENDING_RETRY_MS
                );
                if (!background) {
                    setUpdateStatus(`Lumina ${tag} is being built. It downloads by itself when ready.`);
                }
                // An older update that is already downloaded stays on offer.
                latestReleaseTag = preparedUpdateTag;
                if (preparedUpdateTag) showInstallUpdateBadge(preparedUpdateTag, 'ready');
                else hideInstallUpdateBadge();
                return stage;
            }
            preparedUpdateTag = stage === 'ready' ? tag : null;
            showInstallUpdateBadge(tag, stage);
            setUpdateStatus(
                stage === 'ready'
                    ? `Lumina ${tag} is ready. Restart to update.`
                    : `Update available: ${tag}`
            );
            return stage;
        }

        // Returns false when the update has to go through the installer instead.
        async function installPreparedAndRelaunch(tag) {
            const restart = await askDialog(
                `Lumina will restart to finish updating to ${tag}. Open files are saved first; ` +
                    'save any untitled documents before you continue.',
                { title: 'Restart to Update', kind: 'info', okLabel: 'Restart', cancelLabel: 'Later' }
            );
            if (!restart) return true;
            await flushDocumentPersistence();
            try {
                await installPreparedUpdate(tag);
            } catch (error) {
                preparedUpdateTag = null;
                setUpdateStatus(`Couldn't install the downloaded update: ${error?.message || error}`);
                return false;
            }
            try {
                await restartEditor();
            } catch (error) {
                await messageDialog(String(error), { title: 'Restart Lumina', kind: 'warning' });
            }
            return true;
        }

        async function runUpdateCheckFromMenu() {
            await checkForUpdate({ background: false, force: true });
            const tag = lastUpdateCheckOutcome?.latestTag;
            const stage = await updatePreparation;
            if (stage === 'ready') {
                await installPreparedAndRelaunch(tag);
                return;
            }
            const checked = lastUpdateCheckOutcome ?? {
                kind: 'failed',
                error: updateStatus?.textContent || 'The update check did not finish.'
            };
            const outcome = stage === 'pending' ? { ...checked, kind: 'pending' } : checked;
            const dialog = updateCheckDialog(outcome);
            try {
                if (dialog.offerInstall && latestReleaseTag) {
                    const install = await askDialog(dialog.message, {
                        title: dialog.title,
                        kind: 'info',
                        okLabel: 'Install',
                        cancelLabel: 'Later'
                    });
                    if (install) await installDetectedUpdate({ confirmed: true });
                } else {
                    await messageDialog(dialog.message, {
                        title: dialog.title,
                        kind: outcome.kind === 'failed' ? 'error' : 'info'
                    });
                }
            } catch (_) {
                window.alert(`${dialog.title}\n\n${dialog.message}`);
            }
        }

        async function handleVersionBadgeClick() {
            appVersionBadge.disabled = true;
            try {
                await checkForUpdate({ background: false, force: true });
            } finally {
                appVersionBadge.disabled = false;
            }
        }

        async function installDetectedUpdate({ confirmed: alreadyConfirmed = false } = {}) {
            if (!latestReleaseTag) {
                setUpdateStatus('Check for updates first.');
                return;
            }
            // install.sh builds a macOS app; elsewhere, download the release build.
            if (!isMacOS) {
                const url = releasePageUrl(latestReleaseTag);
                setUpdateStatus(`Download Lumina ${latestReleaseTag} from the release page.`);
                invoke('open_external_url', { url }).catch(() => window.open(url, '_blank'));
                return;
            }

            if (
                preparedUpdateTag === latestReleaseTag &&
                (await installPreparedAndRelaunch(latestReleaseTag))
            ) {
                return;
            }

            const confirmed = alreadyConfirmed || await confirmAction(
                `Install Lumina ${latestReleaseTag} from GitHub?\n\n` +
                    'This downloads the prebuilt app from the GitHub release, usually in under a minute. ' +
                    'If the release has no download, it rebuilds the app from source instead, which can take many minutes.',
                'Install'
            );
            if (!confirmed) return;

            await installInBackground(latestReleaseTag);
        hideInstallUpdateBadge();
        }

        /**
         * Asks before doing something. Never use `window.confirm`: Tauri replaces
         * it with a function returning a promise, so a plain check always passes.
         */
        function confirmAction(message, okLabel) {
            return askDialog(message, { title: 'Lumina', kind: 'warning', okLabel, cancelLabel: 'Cancel' });
        }

        async function installCurrentCheckout() {
            if (!isMacOS) {
                setUpdateStatus('Installing from a local build is only supported on macOS.');
                return;
            }
            await ensureSourceCheckoutInfo();
            if (!luminaSourceDir) {
                setUpdateStatus('No Lumina source checkout was found to install from.');
                return;
            }

            const confirmed = await confirmAction(
                'Build your local copy of Lumina and install it into /Applications?\n\nUse this only for development and local testing, not normal updates.',
                'Install'
            );
            if (!confirmed) return;

            await installInBackground();
        }

        function cleanTerminalPath(path) {
            return path
                .trim()
                .replace(/^[<("'`]+/, '')
                .replace(/[>)"'`,;.]+$/, '');
        }

        function handleTerminalCommandInput(tabId, data) {
            const tab = getTerminalTab(tabId);
            if (!tab) return;

            if (data === '\u0003') {
                tab.inputBuffer = '';
                return;
            }

            if (data === '\u007f') {
                tab.inputBuffer = tab.inputBuffer.slice(0, -1);
                return;
            }

            if (data === '\r') {
                const command = tab.inputBuffer.trim();
                tab.inputBuffer = '';
                const cdMatch = command.match(/^cd(?:\s+(.+))?$/);
                if (cdMatch) {
                    const target = cdMatch[1]?.trim() || '~';
                    invoke('terminal_set_cwd', { path: target }).catch(() => {});
                }
                return;
            }

            if (/^[\x20-\x7e]+$/.test(data)) {
                tab.inputBuffer += data;
            }
        }

        function clearTerminalSelectionAfterLink() {
            if (!terminal) return;
            const run = () => {
                try {
                    terminal.clearSelection();
                } catch {
                    // ignore
                }
            };
            run();
            queueMicrotask(run);
            requestAnimationFrame(() => {
                run();
                requestAnimationFrame(run);
            });
        }

        async function openClickedTerminalFile(path) {
            try {
                const cleanPath = cleanTerminalPath(path);
                if (!cleanPath) return;

                try {
                    setFilenameLabel(`Opening: ${cleanPath}`, cleanPath);
                    await new Promise((resolve) => setTimeout(resolve, 0));
                    const file = await invoke('open_file_path', { path: cleanPath });
                    setEditorContent(file.content, `Editing: ${file.path}`, file.path);
                    rememberOpenedPath(file.path);
                    editor.focus();
                } catch (error) {
                    setFilenameLabel('Untitled');
                    terminal?.write(`\r\nUnable to open ${cleanPath}: ${error}\r\n`);
                    scheduleTerminalScrollToBottom();
                }
            } finally {
                clearTerminalSelectionAfterLink();
            }
        }

        function activateTerminalFileLink(event, path) {
            event?.preventDefault?.();
            event?.stopPropagation?.();
            clearTerminalSelectionAfterLink();
            setTimeout(() => {
                openClickedTerminalFile(path).catch((error) => {
                    terminal?.write(`\r\nUnable to open ${path}: ${error}\r\n`);
                    scheduleTerminalScrollToBottom();
                });
            }, 0);
        }

        function provideTerminalFileLinks(bufferLineNumber, callback) {
            const line = terminal?.buffer.active.getLine(bufferLineNumber - 1);
            if (!line) {
                callback(undefined);
                return;
            }

            const text = line.translateToString(true);
            const filePathPattern = /(?:~|\/|\.\.?\/)?[A-Za-z0-9._@%+-][^\s"'<>]*(?:\.md|\.markdown|\.txt)(?::\d+(?::\d+)?)?/gi;
            const links = [];
            let match = null;

            while ((match = filePathPattern.exec(text)) !== null) {
                const rawPath = cleanTerminalPath(match[0]);
                if (!rawPath || rawPath.endsWith('/')) continue;

                links.push({
                    text: rawPath,
                    range: {
                        start: { x: match.index + 1, y: bufferLineNumber },
                        end: { x: match.index + match[0].length, y: bufferLineNumber }
                    },
                    activate: (event) => activateTerminalFileLink(event, rawPath)
                });
            }

            callback(links.length > 0 ? links : undefined);
        }

        function scheduleTerminalScrollToBottom(tab = getActiveTerminalTab()) {
            if (!tab?.terminal) return;
            if (tab.scrollBottomRaf != null) return;
            tab.scrollBottomRaf = requestAnimationFrame(() => {
                tab.scrollBottomRaf = null;
                tab.terminal.scrollToBottom();
                requestAnimationFrame(() => {
                    tab.terminal.scrollToBottom();
                });
            });
        }

        // True when the chat transcript is scrolled (near) the bottom, so new
        // messages keep tailing only while the user is already at the latest.
        function isClaudeTranscriptAtBottom() {
            if (!claudeTranscript) return true;
            const slack = 28;
            return (
                claudeTranscript.scrollHeight -
                    claudeTranscript.scrollTop -
                    claudeTranscript.clientHeight <=
                slack
            );
        }

        function scheduleClaudeScrollToBottom() {
            if (!claudeTranscript) return;
            requestAnimationFrame(() => {
                claudeTranscript.scrollTop = claudeTranscript.scrollHeight;
            });
        }

        // True when the viewport is scrolled to the bottom. xterm's `viewportY` is the
        // top line of the current viewport and `baseY` is that value when fully scrolled
        // down, so equal (or greater) means we're tailing the latest output. When the
        // user has scrolled up to read, this returns false and we leave the view alone.
        function isTermAtBottom(term) {
            if (!term) return true;
            const buffer = term.buffer.active;
            return buffer.viewportY >= buffer.baseY;
        }

        function applyTerminalFit() {
            const tab = getActiveTerminalTab();
            if (!terminalVisible || !tab?.fitAddon || !tab.terminal) return;
            tab.fitAddon.fit();
            scheduleTerminalScrollToBottom(tab);
            if (!tab.terminal.cols || !tab.terminal.rows) return;
            if (tab.terminal.cols === tab.lastFitCols && tab.terminal.rows === tab.lastFitRows) return;
            tab.lastFitCols = tab.terminal.cols;
            tab.lastFitRows = tab.terminal.rows;
            invoke('terminal_resize', {
                tabId: tab.id,
                cols: tab.terminal.cols,
                rows: tab.terminal.rows
            }).catch(() => {});
        }

        function resizeTerminal({ settle = true } = {}) {
            if (!terminalVisible || !terminal || !fitAddon) return;

            cancelAnimationFrame(terminalResizeFrame);
            terminalResizeFrame = requestAnimationFrame(() => {
                applyTerminalFit();
                // xterm’s FitAddon reads parent size; a second pass runs after this pane’s flex layout is final.
                if (settle) requestAnimationFrame(applyTerminalFit);
            });
        }

        // The Claude pane is now a flex chat view (no xterm), so only the embedded
        // terminal needs PTY refitting on layout changes.
        function resizeTerminals(options) {
            resizeTerminal(options);
        }

        let terminalLayoutSettleFrame = 0;

        // Pane toggles and layout writes resize flex children immediately via CSS;
        // defer the expensive xterm fit until after layout settles, and coalesce
        // bursts (e.g. toggling multiple panes) into one settled pass.
        function scheduleTerminalResizeAfterLayout() {
            resizeTerminals({ settle: false });
            if (!terminalVisible) return;
            cancelAnimationFrame(terminalLayoutSettleFrame);
            terminalLayoutSettleFrame = requestAnimationFrame(() => {
                terminalLayoutSettleFrame = requestAnimationFrame(() => {
                    terminalLayoutSettleFrame = 0;
                    resizeTerminals({ settle: true });
                });
            });
        }

        // Live drag path: fitAddon.fit() reflows the whole xterm scrollback, which is
        // far too expensive to run on every mousemove (~60fps). The panes still resize
        // visually via CSS at full frame rate; we only reflow the terminals a few times
        // per second during the drag, then let the mouseup handlers run a final fit.
        let liveResizeAt = 0;
        const LIVE_RESIZE_INTERVAL_MS = 90;
        function resizeTerminalsLive() {
            const now = performance.now();
            if (now - liveResizeAt < LIVE_RESIZE_INTERVAL_MS) return;
            liveResizeAt = now;
            resizeTerminals({ settle: false });
        }

// Core send: make sure the chat session is live, append the user turn to the
// transcript, and hand it to the CLI over stream-json. A no-op for blank text or
// while a reply is still streaming (use Stop to interrupt first).
async function submitClaudeMessage(text, { display = null, contextLabel = null, images = [] } = {}) {
    const message = String(text ?? '').replace(/\s+$/, '');
    if (!message.trim()) return;
    if (claudeChatState && claudeChatState.busy) return;
    try {
        await toggleClaude(true);
        if (!claudeStarted || !claudeChatState) return;
        beginAssistantTurn('Claude');
        appendUserTurn(claudeChatState, display ?? message);
        if (contextLabel) claudeChatState.turns[claudeChatState.turns.length - 1].contextLabel = contextLabel;
        renderClaudeChat();
        updateClaudeBusyUI();
        await invoke('claude_chat_send', { text: message, images });
    } catch (error) {
        if (claudeChatState) {
            claudeChatState.error = 'Send failed: ' + (error?.message || error);
            claudeChatState.busy = false;
            updateClaudeBusyUI();
        }
        renderClaudeChat();
    }
}

// Pasted-image tracking: the textarea shows `[Image #N]` placeholders while the
// real file paths live here, keyed by N. Resolved into the message at send time.
const claudePastedImagePaths = new Map();
const claudePastedImageCounter = { value: 0 };
const agentPastedImagePaths = new Map();
const agentPastedImageCounter = { value: 0 };

function resolvePastedImages(text, pastedImagePaths) {
    if (!pastedImagePaths.size) return text;
    return text.replace(/\[Image #(\d+)\]/g, (match, n) => {
        const path = pastedImagePaths.get(Number(n));
        return path ? `[Image #${n}: ${path}]` : match;
    });
}

function resolveClaudePastedImages(text) {
    return selectedImages(text, claudePastedImagePaths);
}

function resolveAgentPastedImages(text) {
    return resolvePastedImages(text, agentPastedImagePaths);
}

// Composer send: resolve any pasted-image placeholders, then submit.
async function sendClaudeMessage(text) {
    if (!String(text ?? '').trim()) return;
    if (claudeChatState && claudeChatState.busy) return;
    const images = resolveClaudePastedImages(text);
    claudePastedImagePaths.clear();
    claudePastedImageCounter.value = 0;
    const prepared = await prepareAssistantMessage('claude', text);
    await submitClaudeMessage(prepared.send, { ...prepared, images });
}

// ----- Chat transcript rendering --------------------------------------------
// Incremental renderer: each turn gets one element, built once and then frozen
// ("finalized"). Only the live (last, still-streaming) turn re-renders per frame.
// While streaming, text blocks use a fast synchronous markdown parse; on finalize
// they get the full pipeline (highlight + mermaid + KaTeX) via renderMarkdownInto.
let claudeTurnEls = [];

function resetClaudeTranscript() {
    claudeTurnEls = [];
    if (claudeTranscript) {
        claudeTranscript.innerHTML = '';
        if (claudeEmpty) claudeTranscript.appendChild(claudeEmpty);
    }
    if (claudeEmpty) claudeEmpty.classList.remove('hidden');
}

function renderClaudeChat() {
    if (claudeRenderRaf != null) return;
    claudeRenderRaf = requestAnimationFrame(() => {
        claudeRenderRaf = null;
        flushClaudeChat();
    });
}

function flushClaudeChat() {
    if (!claudeTranscript || !claudeChatState) return;
    const state = claudeChatState;
    const stick = isClaudeTranscriptAtBottom();

    if (claudeEmpty) claudeEmpty.classList.toggle('hidden', state.turns.length > 0);

    for (let i = 0; i < state.turns.length; i += 1) {
        const turn = state.turns[i];
        let entry = claudeTurnEls[i];
        if (!entry) {
            entry = createTurnEl(turn);
            claudeTurnEls[i] = entry;
            claudeTranscript.appendChild(entry.root);
        }
        if (entry.finalized) continue;

        // A turn stops changing once a newer turn exists or the run is idle.
        const shouldFinalize = turn.role === 'user' || i < state.turns.length - 1 || !state.busy;
        updateTurnEl(entry, turn, shouldFinalize);
        if (shouldFinalize) entry.finalized = true;
    }

    renderClaudeFooter(state);
    if (stick) scheduleClaudeScrollToBottom();
}

function createTurnEl(turn) {
    const root = document.createElement('div');
    root.className = `claude-msg claude-msg-${turn.role}`;
    if (turn.role === 'user') {
        const bubble = document.createElement('div');
        bubble.className = 'claude-bubble';
        root.appendChild(bubble);
        return { root, bubble, finalized: false };
    }
    const blocks = document.createElement('div');
    blocks.className = 'claude-blocks';
    root.appendChild(blocks);
    return { root, blocks, finalized: false };
}

function updateTurnEl(entry, turn, final, describeToolFn = describeTool) {
    if (turn.role === 'user') {
        entry.bubble.textContent = turn.text || '';
        if (turn.contextLabel) {
            const tag = document.createElement('div');
            tag.className = 'claude-bubble-context';
            tag.textContent = turn.contextLabel;
            tag.title = 'Editor context sent with this message';
            entry.bubble.appendChild(tag);
        }
        entry.bubble.classList.toggle('claude-bubble-queued', Boolean(turn.queued));
        return;
    }
    const blocks = entry.blocks;
    const list = turn.blocks || [];

    // On the one-time finalize pass, rebuild everything so text blocks pick up
    // the full markdown pipeline (highlight/mermaid/KaTeX). While still
    // streaming, a done block's DOM can't change again, so skip it — without
    // this, a long agentic turn re-parses markdown and rebuilds every prior
    // tool/text block on every animation frame, which was stealing enough main
    // -thread time to make composer typing feel laggy during a live response.
    if (final || !entry.blockEls) {
        blocks.innerHTML = '';
        entry.blockEls = [];
    }
    while (entry.blockEls.length > list.length) {
        const stale = entry.blockEls.pop();
        if (stale && stale.parentNode) stale.remove();
    }
    for (let i = 0; i < list.length; i += 1) {
        const block = list[i];
        if (!block) continue;
        const existing = entry.blockEls[i];
        // Skip only if this exact block object was already rendered done — a
        // reconciled snapshot can replace the object at an index with a newer,
        // longer one that's also `done`, which still needs a rebuild.
        if (existing && existing._srcBlock === block && block.done) continue;

        // Streaming text: mutate in place instead of replaceChild every frame.
        // Rebuilding the node forces layout of the whole transcript and competes
        // with composer typing on the main thread.
        if (
            existing &&
            !final &&
            block.kind === 'text' &&
            existing.classList?.contains('claude-text')
        ) {
            const text = block.text || '';
            if (existing.textContent !== text) existing.textContent = text;
            existing._srcBlock = block;
            continue;
        }

        const el = buildBlockEl(block, final, describeToolFn);
        el._srcBlock = block;
        if (existing) {
            blocks.replaceChild(el, existing);
        } else {
            blocks.appendChild(el);
        }
        entry.blockEls[i] = el;
    }
}

function buildBlockEl(block, final, describeToolFn) {
    if (block.kind === 'thinking') return buildThinkingBlock(block);
    if (block.kind === 'tool') return buildToolBlock(block, describeToolFn);
    return buildTextBlock(block, final);
}

function buildTextBlock(block, final) {
    const el = document.createElement('div');
    el.className = 'claude-text markdown-body';
    const text = block.text || '';
    if (final) {
        // Full pipeline (async); fine to fire-and-forget into this stable element.
        void renderMarkdownInto(el, text);
    } else {
        el.textContent = text;
    }
    return el;
}

function buildThinkingBlock(block) {
    const preview = String(block.text || '').trim();
    const details = document.createElement('details');
    details.className = 'claude-think';
    if (!block.done) details.classList.add('claude-think-live');
    const summary = document.createElement('summary');
    summary.textContent = block.done ? 'Thinking' : 'Thinking…';
    const body = document.createElement('div');
    body.className = 'claude-think-body';
    if (preview) {
        body.textContent = block.text;
    } else if (!block.done) {
        body.textContent = 'Reasoning in progress…';
    } else {
        body.textContent = 'No reasoning details were returned for this step.';
    }
    details.appendChild(summary);
    details.appendChild(body);
    if (block._open) details.open = true;
    details.addEventListener('toggle', () => {
        block._open = details.open;
    });
    return details;
}

function buildToolBlock(block, describeToolFn = describeTool) {
    const details = document.createElement('details');
    details.className = 'claude-tool';
    if (block.isError) details.classList.add('claude-tool-error');
    const summary = document.createElement('summary');
    const icon = block.result == null && !block.done ? '⚙️' : block.isError ? '⚠️' : '🔧';
    summary.textContent = `${icon} ${describeToolFn(block)}`;
    details.appendChild(summary);

    const inputText = block.input != null ? safeStringify(block.input) : block.inputJson || '';
    if (inputText) {
        const pre = document.createElement('pre');
        pre.className = 'claude-tool-input';
        pre.textContent = inputText;
        details.appendChild(pre);
    }
    if (block.result != null && block.result !== '') {
        const pre = document.createElement('pre');
        pre.className = 'claude-tool-result';
        pre.textContent = block.result;
        details.appendChild(pre);
    }
    return details;
}

function safeStringify(value) {
    try {
        return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    } catch {
        return String(value);
    }
}

function renderClaudeFooter(state) {
    // Footer + error live after all turns; cheap to rebuild each flush.
    if (claudeFooterEl && claudeFooterEl.parentNode) claudeFooterEl.remove();
    claudeFooterEl = null;

    const parts = [];
    if (state.error) parts.push({ cls: 'claude-error', text: state.error });
    if (state.result && !state.busy) {
        const bits = [];
        if (typeof state.result.durationMs === 'number') {
            bits.push(`${(state.result.durationMs / 1000).toFixed(1)}s`);
        }
        if (typeof state.result.costUsd === 'number') {
            bits.push(`$${state.result.costUsd.toFixed(4)}`);
        }
        if (state.result.isError) bits.unshift('error');
        if (bits.length) parts.push({ cls: 'claude-result', text: bits.join(' · ') });
    }
    if (!parts.length) return;

    claudeFooterEl = document.createElement('div');
    claudeFooterEl.className = 'claude-footer';
    for (const part of parts) {
        const span = document.createElement('div');
        span.className = part.cls;
        span.textContent = part.text;
        claudeFooterEl.appendChild(span);
    }
    claudeTranscript.appendChild(claudeFooterEl);
}

let claudeFooterEl = null;

// Reflect run state in the header: status text, Stop button, composer hint.
function updateClaudeBusyUI() {
    noteAssistantBusyChange();
    const busy = Boolean(claudeChatState && claudeChatState.busy);
    const stalled = Boolean(claudeChatState && claudeChatState.stalled);
    if (claudeStatus) {
        claudeStatus.textContent = chatStatusLabel({ started: claudeStarted, busy, stalled });
    }
    // Keep Stop reachable while stalled so the user can always recover.
    if (claudeStopBtn) claudeStopBtn.classList.toggle('hidden', !busy && !stalled);
    if (claudeInput) claudeInput.classList.toggle('claude-input-busy', busy);
    armClaudeWatchdog(busy && !stalled);
}

// Watchdog: a persistent `claude` session only terminates a turn with a `result`
// line, so a stalled CLI (network hang, dropped/garbled result) would otherwise
// leave the pane stuck on "Thinking…" forever. If no `claude-chat` event arrives
// for CLAUDE_STALL_MS while busy, flip to a recoverable "Stalled" status.
const CLAUDE_STALL_MS = 90_000;
let claudeWatchdogTimer = null;

function armClaudeWatchdog(active) {
    if (claudeWatchdogTimer != null) {
        clearTimeout(claudeWatchdogTimer);
        claudeWatchdogTimer = null;
    }
    if (!active) return;
    claudeWatchdogTimer = setTimeout(() => {
        claudeWatchdogTimer = null;
        if (claudeChatState && claudeChatState.busy && !claudeChatState.stalled) {
            claudeChatState.stalled = true;
            updateClaudeBusyUI();
        }
    }, CLAUDE_STALL_MS);
}

async function stopClaudeChat() {
    try {
        await invoke('claude_chat_stop');
    } catch (_) {
        /* ignore */
    }
    if (claudeChatState) {
        claudeChatState.busy = false;
        claudeChatState.stalled = false;
        claudeChatState.exited = true;
    }
    renderClaudeChat();
    updateClaudeBusyUI();
}

// ----- Cursor Agent chat ----------------------------------------------------

function isAgentTranscriptAtBottom() {
    if (!agentTranscript) return true;
    const slack = 28;
    return (
        agentTranscript.scrollHeight -
            agentTranscript.scrollTop -
            agentTranscript.clientHeight <=
        slack
    );
}

function scheduleAgentScrollToBottom() {
    if (!agentTranscript) return;
    requestAnimationFrame(() => {
        agentTranscript.scrollTop = agentTranscript.scrollHeight;
    });
}

function resetAgentTranscript() {
    agentTurnEls = [];
    if (agentTranscript) {
        agentTranscript.innerHTML = '';
        if (agentEmpty) agentTranscript.appendChild(agentEmpty);
    }
    if (agentEmpty) agentEmpty.classList.remove('hidden');
}

function renderAgentChat() {
    if (agentRenderRaf != null) return;
    agentRenderRaf = requestAnimationFrame(() => {
        agentRenderRaf = null;
        flushAgentChat();
    });
}

function flushAgentChat() {
    if (!agentTranscript || !agentChatState) return;
    const state = agentChatState;
    const stick = isAgentTranscriptAtBottom();

    if (agentEmpty) agentEmpty.classList.toggle('hidden', state.turns.length > 0);

    for (let i = 0; i < state.turns.length; i += 1) {
        const turn = state.turns[i];
        let entry = agentTurnEls[i];
        if (!entry) {
            entry = createTurnEl(turn);
            agentTurnEls[i] = entry;
            agentTranscript.appendChild(entry.root);
        }
        if (entry.finalized) continue;
        const shouldFinalize =
            turn.role === 'user'
                ? !turn.queued
                : i < state.turns.length - 1 || !state.busy;
        updateTurnEl(entry, turn, shouldFinalize, describeAgentTool);
        if (shouldFinalize) entry.finalized = true;
    }

    renderAgentFooter(state);
    if (stick) scheduleAgentScrollToBottom();
}

function renderAgentFooter(state) {
    if (agentFooterEl && agentFooterEl.parentNode) agentFooterEl.remove();
    agentFooterEl = null;
    const parts = [];
    if (state.error) parts.push({ cls: 'claude-error', text: state.error });
    if (state.busy && !state.stalled) {
        const lastTurn = state.turns[state.turns.length - 1];
        if (!lastTurn || lastTurn.role === 'user') {
            parts.push({ cls: 'claude-live', text: `Waiting for ${agentProviderName()}…` });
        }
    }
    if (state.result) {
        const bits = [];
        if (state.result.durationMs != null) bits.push(`${(state.result.durationMs / 1000).toFixed(1)}s`);
        if (state.result.costUsd != null) bits.push(`$${state.result.costUsd.toFixed(4)}`);
        if (bits.length) parts.push({ cls: 'claude-result', text: bits.join(' · ') });
    }
    if (!parts.length) return;
    agentFooterEl = document.createElement('div');
    agentFooterEl.className = 'claude-footer';
    for (const part of parts) {
        const span = document.createElement('span');
        span.className = part.cls;
        span.textContent = part.text;
        agentFooterEl.appendChild(span);
    }
    agentTranscript.appendChild(agentFooterEl);
}

function formatAgentStatus(state, queueLen) {
    const busy = Boolean(state && state.busy);
    const stalled = Boolean(state && state.stalled);
    const hasTurns = Boolean(state && state.turns.length);
    let label = chatStatusLabel({ started: hasTurns || busy || queueLen > 0, busy, stalled });
    if (!busy && !stalled && !queueLen) {
        label = hasTurns ? 'Ready' : 'Idle';
    }
    if (queueLen > 0) {
        const queued = queueLen === 1 ? '1 queued' : `${queueLen} queued`;
        label = `${label} · ${queued}`;
    }
    return label;
}

function updateAgentBusyUI() {
    noteAssistantBusyChange();
    const busy = Boolean(agentChatState && agentChatState.busy);
    const stalled = Boolean(agentChatState && agentChatState.stalled);
    if (agentStatus) {
        agentStatus.textContent = formatAgentStatus(agentChatState, agentMessageQueue.length);
        agentStatus.classList.toggle('agent-status-busy', busy && !stalled);
        agentStatus.classList.toggle('agent-status-stalled', stalled);
    }
    if (agentStopBtn) agentStopBtn.classList.toggle('hidden', !busy && !stalled);
    if (agentInput) agentInput.classList.toggle('claude-input-busy', busy);
    armAgentWatchdog(busy && !stalled);
}

const AGENT_STALL_MS = 90_000;
let agentWatchdogTimer = null;

function armAgentWatchdog(active) {
    if (agentWatchdogTimer != null) {
        clearTimeout(agentWatchdogTimer);
        agentWatchdogTimer = null;
    }
    if (!active) return;
    agentWatchdogTimer = setTimeout(() => {
        agentWatchdogTimer = null;
        if (agentChatState && agentChatState.busy && !agentChatState.stalled) {
            agentChatState.stalled = true;
            updateAgentBusyUI();
        }
    }, AGENT_STALL_MS);
}

async function ensureAgentChatListener() {
    if (agentChatUnlisten) return;
    agentChatUnlisten = await listen('cursor-agent-chat', async (event) => {
        let evt = parseAgentChatLine(event.payload);
        // Hermes prints plain text rather than stream-json; surface those lines
        // as assistant output instead of dropping them.
        if (!evt && agentRunProvider === 'hermes' && typeof event.payload === 'string' && event.payload.trim()) {
            evt = { type: 'plain_text', text: event.payload };
        }
        if (!evt) return;
        if (!agentChatState) agentChatState = createAgentChatState();
        const wasBusy = agentChatState.busy;
        reduceAgentChatEvent(agentChatState, evt);
        const turnEnded = wasBusy && !agentChatState.busy;
        if (turnEnded && agentMessageQueue.length) {
            await drainAgentMessageQueue();
        }
        renderAgentChat();
        updateAgentBusyUI();
    });
}

async function drainAgentMessageQueue() {
    if (!agentMessageQueue.length || (agentChatState && agentChatState.busy)) return;
    const item = agentMessageQueue.shift();
    if (!item) return;
    await dispatchAgentMessage(item, { fromQueue: true });
}

/** @param {{ send: string, display?: string | null, contextLabel?: string | null }} item */
async function dispatchAgentMessage(item, { fromQueue = false } = {}) {
    const message = item.send;
    await toggleAgent(true);
    await ensureAgentChatListener();
    if (!agentChatState) agentChatState = createAgentChatState();
    if (!fromQueue || !activateQueuedUserTurn(agentChatState)) {
        appendAgentUserTurn(agentChatState, item.display ?? message);
        if (item.contextLabel) agentChatState.turns[agentChatState.turns.length - 1].contextLabel = item.contextLabel;
    }
    renderAgentChat();
    updateAgentBusyUI();
    // Queued messages were saved when sent; save again in case of edits since.
    await persistBufferForAssistant();
    beginAssistantTurn(agentProviderName());
    if (currentFilePath) startFileWatcher(currentFilePath, currentFileMtime);
    const isHermes = activeAiProvider === 'hermes';
    try {
        if (isHermes) {
            await invokeHermesAgentTurn(message, developLuminaMode && luminaSourceDir ? luminaSourceDir : null);
        } else {
            const codex = activeAiProvider === 'codex';
            agentRunProvider = codex ? 'codex' : 'cursor';
            await invoke('cursor_agent_send', {
                text: message,
                filePath: currentFilePath || null,
                mode: codex ? item.codexMode : agentModeSelect?.value || null,
                force: !codex && Boolean(agentForceCheckbox?.checked),
                provider: agentRunProvider,
                images: item.images,
                cwd: developLuminaMode && luminaSourceDir ? luminaSourceDir : null
            });
        }
    } catch (error) {
        if (agentChatState) {
            agentChatState.error = `Send failed: ${error?.message || error}`;
            agentChatState.busy = false;
            agentChatState.stalled = false;
        }
        renderAgentChat();
        updateAgentBusyUI();
        if (agentMessageQueue.length) {
            await drainAgentMessageQueue();
        }
    }
}

async function invokeHermesAgentTurn(prompt, cwd) {
    agentRunProvider = 'hermes';
    let stderr = '';
    const listener = await listen('cursor-agent-chat', async (event) => {
        let payload = event.payload;
        if (payload && typeof payload === 'object' && payload.type === '__stderr') {
            stderr = payload.text ?? stderr;
            return;
        }
        if (!payload || typeof payload !== 'string') return;
        const trimmed = payload.trim();
        if (!trimmed) return;
        if (trimmed === '{"type":"__exit"}') {
            listener();
            if (stderr && agentChatState) {
                agentChatState.error = stderr;
            }
            return;
        }
    });
    try {
        await invoke('cursor_agent_send', {
            text: prompt,
            filePath: currentFilePath || null,
            mode: null,
            force: false,
            provider: 'hermes',
            cwd
        });
    } catch (error) {
        listener();
        throw error;
    }
}

async function submitAgentMessage(text, { display = null, contextLabel = null, images = [] } = {}) {
    const message = String(text ?? '').replace(/\s+$/, '');
    if (!message.trim()) return;
    const item = { send: message, display, contextLabel, images, codexMode: codexMode?.value ?? 'ask' };
    if (agentChatState && agentChatState.busy) {
        agentMessageQueue.push(item);
        appendAgentQueuedUserTurn(agentChatState, display ?? message);
        if (contextLabel) agentChatState.turns[agentChatState.turns.length - 1].contextLabel = contextLabel;
        renderAgentChat();
        updateAgentBusyUI();
        return;
    }
    await dispatchAgentMessage(item);
}

async function sendAgentMessage(text) {
    if (!String(text ?? '').trim()) return;
    const images = selectedImages(text, agentPastedImagePaths);
    const resolved = activeAiProvider === 'codex' ? text : resolveAgentPastedImages(text);
    agentPastedImagePaths.clear();
    agentPastedImageCounter.value = 0;
    const prepared = await prepareAssistantMessage('agent', resolved);
    await submitAgentMessage(prepared.send, { ...prepared, images });
}

async function stopAgentChat() {
    try {
        await invoke('cursor_agent_stop');
    } catch (_) {
        /* ignore */
    }
    agentMessageQueue = [];
    if (agentChatState) {
        agentChatState.turns = agentChatState.turns.filter((t) => !(t.role === 'user' && t.queued));
        agentChatState.busy = false;
        agentChatState.stalled = false;
        agentChatState.exited = true;
    }
    renderAgentChat();
    updateAgentBusyUI();
}

async function newAgentChat() {
    await stopAgentChat();
    agentMessageQueue = [];
    agentChatState = createAgentChatState();
    resetAgentTranscript();
    updateAgentBusyUI();
    agentInput?.focus();
}

async function pullAgentWorkspaceFile() {
    agentApplyMenu?.classList.add('hidden');
    agentApplyMenuBtn?.setAttribute('aria-expanded', 'false');
    if (!agentWorkspaceFilePath) {
        setUpdateStatus('Agent workspace file is not available yet.');
        return;
    }

    try {
        const file = await invoke('open_file_path', { path: agentWorkspaceFilePath });
        replaceTextInPlace(file.content);
        updateEditorMetrics();
        void updatePreview();
        editor.focus();
        setUpdateStatus('Pulled Agent workspace file into the editor.');
    } catch (error) {
        setUpdateStatus(`Unable to pull Agent file: ${error?.message || error}`);
    }
}

async function replaceAgentSelectionFromClipboard() {
    agentApplyMenu?.classList.add('hidden');
    agentApplyMenuBtn?.setAttribute('aria-expanded', 'false');
    try {
        const text = await navigator.clipboard.readText();
        if (!text) {
            setUpdateStatus('Clipboard is empty.');
            return;
        }
        replaceEditorRange(editor.selectionStart, editor.selectionEnd, text, editor.selectionStart + text.length);
        editor.focus();
        setUpdateStatus('Applied clipboard text to the editor.');
    } catch (error) {
        setUpdateStatus(`Unable to read clipboard: ${error?.message || error}`);
    }
}

let agentAutoSizeFrame = null;
let claudeAutoSizeFrame = null;
let composerNativeFieldSizing = null;

function composerSupportsNativeFieldSizing() {
    if (composerNativeFieldSizing == null) {
        composerNativeFieldSizing = Boolean(
            typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content')
        );
    }
    return composerNativeFieldSizing;
}

// Grow/shrink the composer without collapsing via height:auto/0 on every keystroke.
// Collapsing forces a flex reflow of the transcript above and makes typing laggy.
// Prefer CSS field-sizing when available; otherwise grow on overflow and only
// measure a shrink when hard newlines decrease (or the field is cleared).
function resizeComposerInput(input) {
    if (!input || composerSupportsNativeFieldSizing()) return;

    if (input.scrollHeight > input.clientHeight + 1) {
        input.style.height = `${input.scrollHeight}px`;
        return;
    }

    const hardLines = (input.value.match(/\n/g) || []).length;
    const prevHardLines = Number(input.dataset.composerHardLines || '0');
    input.dataset.composerHardLines = String(hardLines);
    if (input.value.length > 0 && hardLines >= prevHardLines) return;

    input.style.height = '0px';
    input.style.height = `${input.scrollHeight}px`;
}

function autoSizeAgentInput() {
    if (!agentInput || composerSupportsNativeFieldSizing()) return;
    if (agentAutoSizeFrame != null) return;
    agentAutoSizeFrame = requestAnimationFrame(() => {
        agentAutoSizeFrame = null;
        resizeComposerInput(agentInput);
    });
}

function wireComposerImagePaste(input, pastedImagePaths, counterRef, autoSizeFn) {
    if (!input) return;
    if (isMacOS) wireControlPaste(input, setUpdateStatus);
    input.addEventListener('paste', (event) => {
        const items = event.clipboardData?.items;
        if (!items) return;
        const images = [];
        for (const item of items) {
            if (item.kind === 'file' && item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) images.push(file);
            }
        }
        if (!images.length) {
            images.push(...Array.from(event.clipboardData.files || []).filter(file => file.type.startsWith('image/')));
        }
        if (!images.length) return;
        event.preventDefault();
        input.readOnly = true;
        (async () => {
            for (const file of images) {
                await handleComposerImagePaste(file, input, pastedImagePaths, counterRef, autoSizeFn);
            }
        })().catch(error => setUpdateStatus('Could not paste image: ' + error))
            .finally(() => { input.readOnly = false; });
    });
}

function wireAgentInputBar() {
    if (!agentInputBar || !agentInput) return;
    agentInput.addEventListener('input', autoSizeAgentInput);
    agentInput.addEventListener('focus', scheduleAssistantContextChips);
    wireComposerImagePaste(agentInput, agentPastedImagePaths, agentPastedImageCounter, autoSizeAgentInput);
    agentInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            if (agentInput.readOnly) return;
            const text = agentInput.value;
            agentInput.value = '';
            agentInput.style.height = '';
            delete agentInput.dataset.composerHardLines;
            agentAutoSizeFrame = null;
            void sendAgentMessage(text);
        }
    });
    agentInputBar.addEventListener('submit', (event) => {
        event.preventDefault();
        if (agentInput.readOnly) return;
        const text = agentInput.value;
        agentInput.value = '';
        agentInput.style.height = '';
        delete agentInput.dataset.composerHardLines;
        agentAutoSizeFrame = null;
        void sendAgentMessage(text);
    });
}

// Save a pasted-image File to disk via Tauri and insert an `[Image #N]` marker
// at the cursor. The actual path is substituted in at send time so the visible
// composer text stays short — matches the regular Claude CLI paste UX.
async function handleComposerImagePaste(file, input, pastedImagePaths, counterRef, autoSizeFn) {
    if (!file || !input) return;
    const image = await clipboardImage(file);
    const buffer = await image.arrayBuffer();
    const bytes = Array.from(new Uint8Array(buffer));
    const mime = image.type || 'image/png';
    const extension = mime.split('/')[1] || 'png';
    let path;
    try {
        path = await invoke('claude_save_pasted_image', { bytes, extension });
    } catch (error) {
        setUpdateStatus(`Could not save pasted image: ${error}`);
        return;
    }
    const n = ++counterRef.value;
    pastedImagePaths.set(n, path);

    const marker = `[Image #${n}]`;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const before = input.value.slice(0, start);
    const after = input.value.slice(end);
    const needsLead = before.length > 0 && !/\s$/.test(before);
    const needsTail = after.length > 0 && !/^\s/.test(after);
    const insert = `${needsLead ? ' ' : ''}${marker}${needsTail ? ' ' : ''}`;
    input.value = `${before}${insert}${after}`;
    const caret = before.length + insert.length;
    input.setSelectionRange(caret, caret);
    autoSizeFn?.();
}

// Grows the input box with its content up to the CSS max-height. The transcript
// above is a flex child, so it shrinks to make room automatically.
function autoSizeClaudeInput() {
    if (!claudeInput || composerSupportsNativeFieldSizing()) return;
    if (claudeAutoSizeFrame != null) return;
    claudeAutoSizeFrame = requestAnimationFrame(() => {
        claudeAutoSizeFrame = null;
        resizeComposerInput(claudeInput);
    });
}

function wireClaudeInputBar() {
    if (!claudeInputBar || !claudeInput) return;

    claudeInput.addEventListener('input', autoSizeClaudeInput);

    claudeInput.addEventListener('focus', scheduleAssistantContextChips);

    wireComposerImagePaste(claudeInput, claudePastedImagePaths, claudePastedImageCounter, autoSizeClaudeInput);

    // Enter sends; Shift+Enter inserts a newline.
    claudeInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            if (claudeInput.readOnly) return;
            const text = claudeInput.value;
            claudeInput.value = '';
            claudeInput.style.height = '';
            delete claudeInput.dataset.composerHardLines;
            claudeAutoSizeFrame = null;
            void sendClaudeMessage(text);
        }
    });

    claudeInputBar.addEventListener('submit', (event) => {
        event.preventDefault();
        if (claudeInput.readOnly) return;
        const text = claudeInput.value;
        claudeInput.value = '';
        claudeInput.style.height = '';
        delete claudeInput.dataset.composerHardLines;
        claudeAutoSizeFrame = null;
        void sendClaudeMessage(text);
    });
}

async function pullClaudeWorkspaceFile() {
    claudeApplyMenu.classList.add('hidden');
    claudeApplyMenuBtn.setAttribute('aria-expanded', 'false');
    if (!claudeWorkspaceFilePath) {
        setUpdateStatus('Claude workspace file is not available yet.');
        return;
    }

    try {
        const file = await invoke('open_file_path', { path: claudeWorkspaceFilePath });
        replaceTextInPlace(file.content);
        updateEditorMetrics();
        void updatePreview();
        editor.focus();
        setUpdateStatus('Pulled Claude workspace file into the editor.');
    } catch (error) {
        setUpdateStatus(`Unable to pull Claude file: ${error?.message || error}`);
    }
}

async function replaceSelectionFromClipboard() {
    claudeApplyMenu.classList.add('hidden');
    claudeApplyMenuBtn.setAttribute('aria-expanded', 'false');
    try {
        const text = await navigator.clipboard.readText();
        if (!text) {
            setUpdateStatus('Clipboard is empty.');
            return;
        }
        replaceEditorRange(editor.selectionStart, editor.selectionEnd, text, editor.selectionStart + text.length);
        editor.focus();
        setUpdateStatus('Applied clipboard text to the editor.');
    } catch (error) {
        setUpdateStatus(`Unable to read clipboard: ${error?.message || error}`);
    }
}

        function terminalTheme() {
            return {
                background: '#070b16',
                foreground: '#d9e2ef',
                cursor: '#38bdf8',
                selectionBackground: '#1e3a8a',
                black: '#020617',
                red: '#fb7185',
                green: '#34d399',
                yellow: '#facc15',
                blue: '#60a5fa',
                magenta: '#c084fc',
                cyan: '#22d3ee',
                white: '#e2e8f0',
                brightBlack: '#475569',
                brightRed: '#fda4af',
                brightGreen: '#86efac',
                brightYellow: '#fde047',
                brightBlue: '#93c5fd',
                brightMagenta: '#d8b4fe',
                brightCyan: '#67e8f9',
                brightWhite: '#f8fafc'
            };
        }

        async function ensureTerminal() {
            if (terminalTabs.size > 0) return;
            await createTerminalTab({ title: 'Shell', activate: true });
            resizeTerminal();
            setTimeout(resizeTerminal, 80);
        }

        async function ensureClaude() {
            if (claudeStarted) return;

            // Drop any listener left over from a prior (exited) session so a
            // restart doesn't stack duplicate handlers onto `claude-chat`.
            claudeChatUnlisten?.();
            claudeChatUnlisten = null;

            claudeChatState = createChatState();
            resetClaudeTranscript();
            claudeStatus.textContent = 'Starting';

            // Subscribe before spawning so the init event isn't missed. The reader
            // thread forwards one JSON line per event on `claude-chat`.
            claudeChatUnlisten = await listen('claude-chat', (event) => {
                const evt = parseChatLine(event.payload);
                if (!evt) return;
                reduceChatEvent(claudeChatState, evt);
                renderClaudeChat();
                updateClaudeBusyUI();
                if (evt.type === '__exit') {
                    claudeStarted = false;
                    updateClaudeBusyUI();
                }
            });

            const startArgs = { permissionMode: claudeModeSelect?.value || 'acceptEdits' };
            if (developLuminaMode && luminaSourceDir) {
                setUpdateStatus(`Claude is editing Lumina source at ${luminaSourceDir}.`);
                startArgs.cwd = luminaSourceDir;
                // Even while editing Lumina source, let Claude see the document
                // open in the editor. Persist the buffer first so it reads the
                // latest content, and keep the watcher live for write-back.
                if (currentFilePath) {
                    const savedFile = await writeOpenDocument(currentFilePath, editor.value);
                    currentFileMtime = savedFile.modifiedMs ?? currentFileMtime;
                    startArgs.openFilePath = currentFilePath;
                    startFileWatcher(currentFilePath, currentFileMtime);
                }
            } else if (currentFilePath) {
                const directory = currentFileDirectory();
                setUpdateStatus(`Claude can read and edit files in ${directory}.`);
                // Persist the buffer first so Claude reads the latest content, then
                // keep the watcher live so its on-disk edits flow back to the editor.
                const savedFile = await writeOpenDocument(currentFilePath, editor.value);
                currentFileMtime = savedFile.modifiedMs ?? currentFileMtime;
                startArgs.filePath = currentFilePath;
                startArgs.cwd = currentFileDirectory();
                startFileWatcher(currentFilePath, currentFileMtime);
            }

            let workspaceInfo = null;
            try {
                workspaceInfo = await invoke('claude_chat_start', startArgs);
            } catch (error) {
                claudeStatus.textContent = 'Error';
                if (claudeChatState) {
                    claudeChatState.error = `Claude failed to start: ${error?.message || error}`;
                }
                renderClaudeChat();
                claudeChatUnlisten?.();
                claudeChatUnlisten = null;
                throw error;
            }

            if (developLuminaMode && luminaSourceDir) {
                claudeWorkspaceFilePath = null;
                claudeWorkspaceStatus.textContent = `Editing Lumina source · ${basename(luminaSourceDir)}`;
                claudeWorkspaceStatus.title = luminaSourceDir;
            } else {
                claudeWorkspaceFilePath = workspaceInfo?.filePath || currentFilePath;
                claudeWorkspaceStatus.textContent = claudeWorkspaceFilePath
                    ? `Editing ${basename(claudeWorkspaceFilePath)}`
                    : 'Using terminal directory';
                claudeWorkspaceStatus.title = claudeWorkspaceFilePath || 'Claude is using the current terminal directory';
            }
            claudeStarted = true;
            updateClaudeBusyUI();
        }

        // Run the Documents-touching source-checkout probes once, on first need.
        async function ensureSourceCheckoutInfo() {
            if (sourceCheckoutInfoLoaded) return;
            sourceCheckoutInfoLoaded = true;
            await loadLuminaSourceDir();
        }

        async function loadLuminaSourceDir() {
            try {
                const info = await invoke('source_dir_info');
                if (info?.available && info.path) {
                    luminaSourceDir = info.path;
                } else {
                    luminaSourceDir = null;
                }
            } catch (_) {
                luminaSourceDir = null;
            }
            updateDevelopLuminaUi();
            if (developLuminaMode) {
                void syncAutoRebuildWatch();
            }
        }

        function updateDevelopLuminaUi() {
            const hasSource = Boolean(luminaSourceDir);
            claudeDevelopLuminaBtn.classList.toggle('hidden', !hasSource);
            claudeRebuildLuminaBtn.classList.toggle('hidden', !hasSource || !developLuminaMode);
            claudeAutoRebuildWrap?.classList.toggle('hidden', !hasSource || !developLuminaMode);
            if (claudeAutoRebuildCheckbox) {
                claudeAutoRebuildCheckbox.checked = autoRebuildLumina;
            }
            claudeDevelopLuminaBtn.setAttribute('aria-pressed', String(developLuminaMode));
            claudeDevelopLuminaBtn.classList.toggle('claude-action-primary', developLuminaMode);
            claudeDevelopLuminaBtn.title = developLuminaMode
                ? 'Stop editing Lumina source (next Claude session goes back to the open document)'
                : `Edit Lumina source code with Claude (${luminaSourceDir || 'no source detected'})`;
            if (agentDevelopLuminaBtn) {
                agentDevelopLuminaBtn.classList.toggle('hidden', !hasSource);
                agentDevelopLuminaBtn.setAttribute('aria-pressed', String(developLuminaMode));
                agentDevelopLuminaBtn.classList.toggle('claude-action-primary', developLuminaMode);
                agentDevelopLuminaBtn.title = developLuminaMode
                    ? 'Stop editing Lumina source (next agent turn goes back to the open document)'
                    : `Edit Lumina source code with ${agentProviderName()} (${luminaSourceDir || 'no source detected'})`;
            }
            agentRebuildLuminaBtn?.classList.toggle('hidden', !hasSource || !developLuminaMode);
            agentAutoRebuildWrap?.classList.toggle('hidden', !hasSource || !developLuminaMode);
            if (agentAutoRebuildCheckbox) {
                agentAutoRebuildCheckbox.checked = autoRebuildLumina;
            }
            updateAgentWorkspaceLabel();
        }

        function clearAutoRebuildTimer() {
            if (autoRebuildTimer == null) return;
            clearTimeout(autoRebuildTimer);
            autoRebuildTimer = null;
        }

        function scheduleAutoRebuild() {
            if (!autoRebuildLumina || !developLuminaMode || installProgressTracking) return;
            clearAutoRebuildTimer();
            setUpdateStatus(
                `Source changed — auto-rebuild in ${Math.round(autoRebuildDebounceMs / 1000)}s…`
            );
            autoRebuildTimer = setTimeout(() => {
                autoRebuildTimer = null;
                void rebuildLumina({ auto: true });
            }, autoRebuildDebounceMs);
        }

        async function ensureSourceWatchListener() {
            if (sourceWatchUnlisten) return;
            sourceWatchUnlisten = await listen('lumina-source-changed', () => {
                scheduleAutoRebuild();
            });
        }

        async function syncAutoRebuildWatch() {
            await ensureSourceWatchListener();
            if (developLuminaMode && autoRebuildLumina && luminaSourceDir) {
                try {
                    await invoke('watch_source_checkout', { path: luminaSourceDir });
                } catch (error) {
                    setUpdateStatus(`Source watch failed: ${error?.message || error}`);
                }
                return;
            }

            clearAutoRebuildTimer();
            try {
                await invoke('unwatch_source_checkout');
            } catch (_) {
                /* ignore */
            }
        }

        function setAutoRebuildLumina(enabled) {
            autoRebuildLumina = enabled;
            localStorage.setItem(autoRebuildLuminaKey, String(enabled));
            if (claudeAutoRebuildCheckbox) {
                claudeAutoRebuildCheckbox.checked = enabled;
            }
            if (agentAutoRebuildCheckbox) {
                agentAutoRebuildCheckbox.checked = enabled;
            }
            void syncAutoRebuildWatch();
        }

        async function toggleDevelopLuminaMode({ pane = 'claude' } = {}) {
            if (!luminaSourceDir) {
                setUpdateStatus('No Lumina source checkout found.');
                return;
            }
            const turningOn = !developLuminaMode;
            if (claudeStarted) {
                const message = turningOn
                    ? `Restart Claude in the Lumina source directory?\n\n${luminaSourceDir}\n\nThis will end the current Claude session.`
                    : 'End the Lumina source Claude session and return to editing the open document?';
                if (!(await confirmAction(message, 'Continue'))) return;
                try {
                    await invoke('claude_chat_stop');
                } catch (_) {
                    // best effort
                }
                claudeChatUnlisten?.();
                claudeChatUnlisten = null;
                claudeStarted = false;
                claudeChatState = null;
                resetClaudeTranscript();
                updateClaudeBusyUI();
            }
            // Drop the Agent pane conversation context too: a `cursor agent
            // --continue` turn would otherwise resume in the old workspace.
            if (agentChatState) {
                await stopAgentChat();
            }
            developLuminaMode = turningOn;
            updateDevelopLuminaUi();
            await syncAutoRebuildWatch();
            if (pane === 'agent') {
                if (!agentVisible) {
                    toggleAgent(true);
                }
                return;
            }
            if (!claudeVisible) {
                toggleClaude(true);
            } else {
                await ensureClaude();
            }
        }

        async function rebuildLumina({ auto = false } = {}) {
            if (!luminaSourceDir) {
                setUpdateStatus('No installable Lumina checkout was detected.');
                return;
            }
            if (installProgressTracking) return;
            clearAutoRebuildTimer();
            if (!auto) {
                const confirmed = await confirmAction(
                    `Rebuild Lumina from source and reinstall?\n\n${luminaSourceDir || ''}\n\nThe app will rebuild (may take several minutes) and ask when to restart.`,
                    'Rebuild'
                );
                if (!confirmed) return;
            }
            await installInBackground();
        }

        function setPaneToggleState(button, active, activeClasses) {
            button.setAttribute('aria-pressed', String(active));
            button.classList.toggle('bg-slate-800', active);
            button.classList.toggle('text-white', active);
            for (const className of activeClasses) {
                button.classList.toggle(className, active);
            }
        }

        // 'agent' (Cursor) and 'hermes' share the Agent pane; only the CLI differs.
        function isAgentPaneProvider(provider) {
            return provider === 'agent' || provider === 'hermes' || provider === 'codex';
        }

        function agentProviderName() {
            return agentName(activeAiProvider);
        }

        function syncAgentPaneLabels() {
            const name = agentProviderName();
            const cursor = activeAiProvider === 'agent';
            codexMode?.classList.toggle('hidden', activeAiProvider !== 'codex');
            if (agentProviderNameEl) agentProviderNameEl.textContent = name;
            if (agentEmpty) agentEmpty.textContent = `Ask ${name} about your project — replies render as formatted chat.`;
            if (agentInput) agentInput.placeholder = `Message ${name}…  (Enter to send · Shift+Enter for newline)`;
            // Mode and Force map to cursor-agent CLI flags, so hide them for Hermes.
            agentModeSelect?.classList.toggle('hidden', !cursor);
            agentForceLabel?.classList.toggle('hidden', !cursor);
        }

        function syncAiToggleButton() {
            if (!toggleAiBtn || !toggleAiWrap) return;
            const isAgent = isAgentPaneProvider(activeAiProvider);
            const name = isAgent ? agentProviderName() : 'Claude';
            const paneOpen = isAgent ? agentVisible : claudeVisible;

            toggleAiLabel.textContent = name;
            toggleAiWrap.classList.toggle('ai-provider-agent', isAgent);
            toggleAiWrap.classList.toggle('ai-provider-claude', !isAgent);
            toggleAiBtn.classList.toggle('ai-toggle-active', paneOpen);
            toggleAiMenuBtn?.classList.toggle('ai-toggle-active', paneOpen);
            toggleAiBtn.setAttribute('aria-pressed', String(paneOpen));
            toggleAiBtn.title = paneToggleTitle('Assistant', paneOpen, name);
            toggleAiBtn.setAttribute('aria-label', `Toggle ${name} pane`);

            if (toggleAiMenu) {
                for (const item of toggleAiMenu.querySelectorAll('[data-ai-provider]')) {
                    const selected = item.dataset.aiProvider === activeAiProvider;
                    item.setAttribute('aria-checked', String(selected));
                }
            }
        }

        function closeAiPickerMenu() {
            if (!toggleAiMenu) return;
            toggleAiMenu.classList.add('hidden');
            toggleAiMenuBtn?.setAttribute('aria-expanded', 'false');
        }

        function openAiPickerMenu() {
            if (!toggleAiMenu) return;
            toggleAiMenu.classList.remove('hidden');
            toggleAiMenuBtn?.setAttribute('aria-expanded', 'true');
        }

        function toggleAiPickerMenu() {
            if (!toggleAiMenu) return;
            if (toggleAiMenu.classList.contains('hidden')) openAiPickerMenu();
            else closeAiPickerMenu();
        }

        async function setActiveAiProvider(provider) {
            if (provider !== 'claude' && !isAgentPaneProvider(provider)) return;
            if (provider === activeAiProvider) {
                closeAiPickerMenu();
                return;
            }
            if (agentChatState?.busy && isAgentPaneProvider(provider)) {
                setUpdateStatus('Stop the current assistant run before switching agents.');
                return;
            }
            const wasClaude = claudeVisible;
            const wasAgent = agentVisible;
            if (provider !== 'claude' && activeAiProvider === 'claude' && agentChatState?.turns?.length &&
                (provider === 'agent' ? 'cursor' : provider) !== agentRunProvider) await newAgentChat();
            const sameAgentPane = isAgentPaneProvider(provider) && isAgentPaneProvider(activeAiProvider);
            activeAiProvider = provider;
            localStorage.setItem(activeAiProviderKey, provider);
            if (sameAgentPane) {
                // Same pane, different CLI: the old backend's conversation cannot
                // continue, so start fresh.
                if (agentChatState?.turns?.length || agentMessageQueue.length) {
                    await newAgentChat();
                }
                syncAgentPaneLabels();
                syncAiToggleButton();
            } else if (wasClaude || wasAgent) {
                if (provider === 'claude') {
                    if (wasAgent) await toggleAgent(false);
                    if (!wasClaude) await toggleClaude(true);
                } else {
                    if (wasClaude) await toggleClaude(false);
                    if (!wasAgent) await toggleAgent(true);
                }
            } else {
                syncAiToggleButton();
            }
            closeAiPickerMenu();
        }

        function toggleActiveAiPane() {
            if (claudeVisible || agentVisible) {
                if (claudeVisible) void toggleClaude(false);
                if (agentVisible) void toggleAgent(false);
            } else if (isAgentPaneProvider(activeAiProvider)) void toggleAgent(true);
            else void toggleClaude(true);
        }

        function syncPaneToggleButtons() {
            scheduleAssistantContextChips();
            setPaneToggleState(toggleSourceBtn, !sourceCollapsed, ['ring-1', 'ring-sky-500/40']);
            setPaneToggleState(toggleTerminalBtn, terminalVisible, ['ring-1', 'ring-sky-500/40']);
            syncAiToggleButton();
            setPaneToggleState(toggleGitBtn, gitVisible, ['ring-1', 'ring-emerald-500/40']);
            setPaneToggleState(toggleFilesBtn, filesVisible, ['ring-1', 'ring-sky-500/40']);
            toggleSourceBtn.title = paneToggleTitle('Source', !sourceCollapsed);
            toggleTerminalBtn.title = paneToggleTitle('Terminal', terminalVisible);
            toggleGitBtn.title = paneToggleTitle('Git', gitVisible);
            toggleFilesBtn.title = paneToggleTitle('Files', filesVisible);
            syncAppMenu();
        }

        function visibleSidePaneCount() {
            return (terminalVisible ? 1 : 0)
                + (claudeVisible ? 1 : 0)
                + (agentVisible ? 1 : 0)
                + (filesVisible ? 1 : 0)
                + (gitVisible ? 1 : 0);
        }

        function syncSidePaneLayout() {
            const visibleCount = visibleSidePaneCount();
            const sidePaneVisible = visibleCount > 0;
            if (!sidePane) {
                scheduleTerminalResizeAfterLayout();
                return;
            }
            sidePane.classList.toggle('hidden', !sidePaneVisible);
            sidePaneResizer?.classList.toggle('hidden', !sidePaneVisible);
            sidePane.classList.toggle('side-pane-split', visibleCount > 1);
            sidePane.style.flexBasis = sidePaneVisible ? `${sidePanePercent}%` : '';
            applyVerticalPaneSizing();
            scheduleTerminalResizeAfterLayout();
        }

        // Apply the relative flex weights to the visible stacked panes and show a
        // drag handle between each adjacent visible pair.
        function applyVerticalPaneSizing() {
            const split = visibleSidePaneCount() > 1;
            terminalPane.style.flex = split ? `${paneWeights.terminal} 1 0` : '';
            claudePane.style.flex = split ? `${paneWeights.claude} 1 0` : '';
            agentPane.style.flex = split ? `${paneWeights.agent} 1 0` : '';
            filesPane.style.flex = split ? `${paneWeights.files} 1 0` : '';
            gitPane.style.flex = split ? `${paneWeights.git} 1 0` : '';

            // Stack order top→bottom: terminal, claude, files, git. Each resizer is
            // active only when the pane directly above it is visible and at least
            // one pane below it is, so each real gap gets one handle.
            const order = [
                ['terminal', terminalVisible],
                ['claude', claudeVisible],
                ['agent', agentVisible],
                ['files', filesVisible],
                ['git', gitVisible],
            ];
            let prevVisibleKey = null;
            let resizerIndex = 0;
            for (let i = 0; i < order.length; i += 1) {
                const [key, visible] = order[i];
                if (!visible) continue;
                if (prevVisibleKey !== null) {
                    configureSplitResizer(sideSplitResizers[resizerIndex], prevVisibleKey, key);
                    resizerIndex += 1;
                }
                prevVisibleKey = key;
            }
            for (; resizerIndex < sideSplitResizers.length; resizerIndex += 1) {
                configureSplitResizer(sideSplitResizers[resizerIndex], null, null);
            }
        }

        function configureSplitResizer(resizer, aboveKey, belowKey) {
            if (!resizer) return;
            const active = Boolean(aboveKey && belowKey);
            resizer.classList.toggle('hidden', !active);
            if (active) {
                resizer.dataset.above = aboveKey;
                resizer.dataset.below = belowKey;
            } else {
                delete resizer.dataset.above;
                delete resizer.dataset.below;
            }
        }

        async function toggleTerminal(forceVisible) {
            terminalVisible = typeof forceVisible === 'boolean' ? forceVisible : !terminalVisible;
            terminalPane.classList.toggle('hidden', !terminalVisible);
            syncSidePaneLayout();
            syncPaneToggleButtons();

            if (terminalVisible) {
                try {
                    await ensureTerminal();
                    resizeTerminal();
                    terminal.focus();
                } catch (error) {
                    terminalStatus.textContent = 'Error';
                    terminal?.write(`\r\nTerminal failed to start: ${error}\r\n`);
                    scheduleTerminalScrollToBottom();
                }
            }
        }

        async function toggleClaude(forceVisible) {
            claudeVisible = typeof forceVisible === 'boolean' ? forceVisible : !claudeVisible;
            claudePane.classList.toggle('hidden', !claudeVisible);
            syncSidePaneLayout();
            syncPaneToggleButtons();

            if (claudeVisible) {
                activeAiProvider = 'claude';
                localStorage.setItem(activeAiProviderKey, 'claude');
                void ensureSourceCheckoutInfo();
                try {
                    await ensureClaude();
                    claudeInput?.focus();
                } catch (error) {
                    claudeStatus.textContent = 'Error';
                    if (claudeChatState) {
                        claudeChatState.error = `Claude failed to start: ${error?.message || error}`;
                        renderClaudeChat();
                    }
                }
            }
        }

        async function toggleAgent(forceVisible) {
            agentVisible = typeof forceVisible === 'boolean' ? forceVisible : !agentVisible;
            agentPane.classList.toggle('hidden', !agentVisible);
            if (agentVisible && !isAgentPaneProvider(activeAiProvider)) {
                activeAiProvider = 'agent';
            }
            syncSidePaneLayout();
            syncPaneToggleButtons();
            if (agentVisible) {
                localStorage.setItem(activeAiProviderKey, activeAiProvider);
                syncAgentPaneLabels();
                updateAgentWorkspaceLabel();
                await ensureAgentChatListener();
                agentInput?.focus();
            }
        }

        async function toggleGit(forceVisible) {
            gitVisible = typeof forceVisible === 'boolean' ? forceVisible : !gitVisible;
            gitPane.classList.toggle('hidden', !gitVisible);
            syncSidePaneLayout();
            syncPaneToggleButtons();
            if (gitVisible) {
                await refreshGitStatus();
            }
        }

        async function toggleFiles(forceVisible) {
            filesVisible = typeof forceVisible === 'boolean' ? forceVisible : !filesVisible;
            filesPane.classList.toggle('hidden', !filesVisible);
            syncSidePaneLayout();
            syncPaneToggleButtons();
            if (filesVisible) {
                await ensureFilesRoot();
                await refreshFilesTree();
            }
        }

        function setFilesMessage(text, isError = false) {
            if (!filesMessage) return;
            if (!text) {
                filesMessage.classList.add('hidden');
                filesMessage.textContent = '';
                return;
            }
            filesMessage.textContent = text;
            filesMessage.classList.remove('hidden');
            filesMessage.classList.toggle('git-message-error', isError);
        }

        function readFilesExpanded() {
            try {
                const raw = localStorage.getItem(filesExpandedKey);
                if (!raw) return new Set();
                const list = JSON.parse(raw);
                return Array.isArray(list) ? new Set(list) : new Set();
            } catch (_) {
                return new Set();
            }
        }

        function persistFilesExpanded() {
            try {
                localStorage.setItem(filesExpandedKey, JSON.stringify([...filesExpanded]));
            } catch (_) {}
        }

        async function ensureFilesRoot() {
            if (filesRootPath) return;
            const stored = localStorage.getItem(filesRootKey);
            if (stored) {
                filesRootPath = stored;
                filesExpanded = readFilesExpanded();
                return;
            }
            // Prefer the directory of the currently open file; fall back to $HOME.
            const fileDir = currentFileDirectory();
            if (fileDir) {
                filesRootPath = fileDir;
            } else {
                try {
                    filesRootPath = await invoke('home_dir_path');
                } catch (_) {
                    filesRootPath = null;
                }
            }
            filesExpanded = readFilesExpanded();
        }

        async function listDir(path) {
            return invoke('list_directory', { path });
        }

        async function setFilesRoot(path) {
            filesRootPath = path;
            filesExpanded = new Set();
            persistFilesExpanded();
            try {
                localStorage.setItem(filesRootKey, path);
            } catch (_) {}
            await refreshFilesTree();
        }

        async function chooseFilesRoot() {
            try {
                const selected = await openDialog({
                    directory: true,
                    multiple: false,
                    defaultPath: filesRootPath || currentFileDirectory() || undefined,
                    title: 'Choose folder to browse'
                });
                if (!selected) return;
                await setFilesRoot(selected);
            } catch (error) {
                setFilesMessage(`Unable to open folder: ${error?.message || error}`, true);
            }
        }

        async function goUpFilesRoot() {
            if (!filesRootPath) return;
            try {
                const listing = await listDir(filesRootPath);
                if (!listing.parent) {
                    setFilesMessage('Already at filesystem root.');
                    return;
                }
                await setFilesRoot(listing.parent);
            } catch (error) {
                setFilesMessage(`Unable to go up: ${error?.message || error}`, true);
            }
        }

        async function refreshFilesTree() {
            if (!filesRootPath) {
                filesTree.innerHTML = '';
                filesRootLabel.textContent = 'No folder selected';
                filesRootLabel.title = '';
                setFilesMessage('Choose a folder to browse.');
                return;
            }
            setFilesMessage('');
            filesRootLabel.textContent = basename(filesRootPath) || filesRootPath;
            filesRootLabel.title = filesRootPath;
            try {
                const listing = await listDir(filesRootPath);
                filesRootPath = listing.path;
                filesTree.innerHTML = '';
                const children = await buildFilesTreeChildren(listing.entries, 0);
                if (children.length === 0) {
                    const empty = document.createElement('li');
                    empty.className = 'files-empty';
                    empty.textContent = 'No editable files in this folder.';
                    filesTree.appendChild(empty);
                } else {
                    for (const node of children) filesTree.appendChild(node);
                }
                highlightCurrentFileRow();
            } catch (error) {
                filesTree.innerHTML = '';
                setFilesMessage(error?.message || String(error), true);
            }
        }

        async function buildFilesTreeChildren(entries, depth) {
            const nodes = [];
            for (const entry of entries) {
                const li = document.createElement('li');
                li.dataset.path = entry.path;
                li.dataset.kind = entry.isDir ? 'dir' : 'file';

                const row = document.createElement('button');
                row.type = 'button';
                row.className = 'files-row';
                row.dataset.path = entry.path;
                row.dataset.kind = entry.isDir ? 'dir' : 'file';

                const indent = document.createElement('span');
                indent.className = 'files-row-indent';
                indent.style.width = `${depth * 14}px`;
                row.appendChild(indent);

                const icon = document.createElement('span');
                icon.className = 'files-row-icon';
                icon.textContent = entry.isDir
                    ? (filesExpanded.has(entry.path) ? '▾' : '▸')
                    : '·';
                row.appendChild(icon);

                const name = document.createElement('span');
                name.className = 'files-row-name';
                name.textContent = entry.name;
                row.appendChild(name);

                row.addEventListener('click', (event) => handleFilesRowClick(entry, row, event));
                li.appendChild(row);

                if (entry.isDir && filesExpanded.has(entry.path)) {
                    try {
                        const sub = await listDir(entry.path);
                        const subList = document.createElement('ul');
                        subList.className = 'files-tree';
                        const subNodes = await buildFilesTreeChildren(sub.entries, depth + 1);
                        for (const n of subNodes) subList.appendChild(n);
                        li.appendChild(subList);
                    } catch (_) {
                        // If the directory can't be read (perms etc.), collapse it
                        // silently — the row stays visible at the parent level.
                        filesExpanded.delete(entry.path);
                    }
                }

                nodes.push(li);
            }
            return nodes;
        }

        async function handleFilesRowClick(entry, row, event) {
            if (entry.isDir) {
                if (filesExpanded.has(entry.path)) filesExpanded.delete(entry.path);
                else filesExpanded.add(entry.path);
                persistFilesExpanded();
                await refreshFilesTree();
                return;
            }
            try {
                // ⌘-click opens the file in a new tab.
                await openDocument(entry.path, {
                    inPlace: true,
                    newTab: Boolean(event?.metaKey || event?.ctrlKey)
                });
            } catch (error) {
                setFilesMessage(`Unable to open ${entry.name}: ${error?.message || error}`, true);
            }
        }

        function highlightCurrentFileRow() {
            if (!filesTree) return;
            for (const row of filesTree.querySelectorAll('.files-row')) {
                row.setAttribute('aria-selected', String(row.dataset.path === currentFilePath));
            }
        }

        function gitCwd() {
            return currentFileDirectory() || undefined;
        }

        function gitErrorText(error) {
            return String(error?.message || error || 'Unknown error');
        }

        let gitStagedCount = 0;
        let autoCommitMessageTimer = null;
        const autoCommitMessageDelayMs = 700;

        // After staging, draft a commit message with Claude automatically — but only
        // when the box is empty (never clobber what the user typed) and something is
        // actually staged. Debounced so staging several files yields one message for
        // the whole staged set rather than a draft per partial diff.
        function scheduleAutoCommitMessage() {
            if (autoCommitMessageTimer !== null) clearTimeout(autoCommitMessageTimer);
            autoCommitMessageTimer = setTimeout(() => {
                autoCommitMessageTimer = null;
                if (!gitVisible) return;
                if (gitStagedCount <= 0) return;
                if (gitCommitMessage.value.trim()) return;
                if (gitGenerateBtn.disabled) return; // a generation is already running
                void generateCommitMessage();
            }, autoCommitMessageDelayMs);
        }

        function setGitMessage(text, isError = false) {
            if (!gitMessage) return;
            if (!text) {
                gitMessage.classList.add('hidden');
                gitMessage.textContent = '';
                return;
            }
            gitMessage.textContent = text;
            gitMessage.classList.remove('hidden');
            gitMessage.classList.toggle('git-message-error', isError);
        }

        async function refreshGitStatus() {
            setGitMessage('Loading…');
            try {
                const status = await invoke('git_status', { cwd: gitCwd() });
                renderGitStatus(status);
                setGitMessage('');
            } catch (error) {
                gitSections.innerHTML = '';
                gitBranch.textContent = '';
                gitBranch.title = '';
                gitTracking.textContent = '';
                hideGitDiff();
                setGitMessage(gitErrorText(error), true);
            }
        }

        const GIT_STATUS_LABELS = {
            M: 'Modified',
            A: 'Added',
            D: 'Deleted',
            R: 'Renamed',
            C: 'Copied',
            U: 'Unmerged',
            T: 'Type changed',
            '?': 'Untracked'
        };

        function renderGitStatus(status) {
            gitStagedCount = (status.staged && status.staged.length) || 0;
            gitBranch.textContent = status.branch || '';
            gitBranch.title = status.repoRoot || '';
            gitTracking.textContent = status.upstream
                ? `↑${status.ahead} ↓${status.behind}`
                : '';

            gitSections.innerHTML = '';
            if (status.clean) {
                hideGitDiff();
                const empty = document.createElement('div');
                empty.className = 'git-empty';
                empty.textContent = 'Working tree clean';
                gitSections.appendChild(empty);
                return;
            }
            if (status.staged.length) {
                gitSections.appendChild(renderGitSection('Staged', status.staged, 'unstage'));
            }
            if (status.unstaged.length) {
                gitSections.appendChild(renderGitSection('Changes', status.unstaged, 'stage'));
            }
            if (status.untracked.length) {
                gitSections.appendChild(renderGitSection('Untracked', status.untracked, 'stage'));
            }
        }

        function renderGitSection(title, files, action) {
            const section = document.createElement('div');
            section.className = 'git-section';

            const head = document.createElement('div');
            head.className = 'git-section-head';
            const label = document.createElement('span');
            label.textContent = `${title} (${files.length})`;
            head.appendChild(label);

            const allBtn = document.createElement('button');
            allBtn.type = 'button';
            allBtn.className = 'git-section-action';
            allBtn.textContent = action === 'stage' ? 'Stage all' : 'Unstage all';
            allBtn.addEventListener('click', () => {
                const paths = files.map((file) => file.path);
                if (action === 'stage') stagePaths(paths);
                else unstagePaths(paths);
            });
            head.appendChild(allBtn);
            section.appendChild(head);

            for (const file of files) {
                section.appendChild(renderGitRow(file, action));
            }
            return section;
        }

        function renderGitRow(file, action) {
            const row = document.createElement('div');
            row.className = 'git-row';

            const code = file.status === '??' ? '?' : file.status;
            const badge = document.createElement('span');
            badge.className = 'git-badge';
            badge.dataset.status = code;
            badge.textContent = code;
            badge.title = GIT_STATUS_LABELS[code] || file.status;
            row.appendChild(badge);

            const name = document.createElement('button');
            name.type = 'button';
            name.className = 'git-row-path';
            name.textContent = file.path;
            name.title = file.path;
            name.addEventListener('click', () => showGitDiff(file));
            row.appendChild(name);

            const actionBtn = document.createElement('button');
            actionBtn.type = 'button';
            actionBtn.className = 'git-row-action';
            actionBtn.textContent = action === 'stage' ? '+' : '−';
            actionBtn.title = action === 'stage' ? 'Stage' : 'Unstage';
            actionBtn.addEventListener('click', (event) => {
                event.stopPropagation();
                if (action === 'stage') stagePaths([file.path]);
                else unstagePaths([file.path]);
            });
            row.appendChild(actionBtn);
            return row;
        }

        async function stagePaths(paths) {
            if (!paths.length) return;
            try {
                await invoke('git_stage', { paths, cwd: gitCwd() });
                await refreshGitStatus();
                scheduleAutoCommitMessage();
            } catch (error) {
                setGitMessage(gitErrorText(error), true);
            }
        }

        async function unstagePaths(paths) {
            if (!paths.length) return;
            try {
                await invoke('git_unstage', { paths, cwd: gitCwd() });
                await refreshGitStatus();
            } catch (error) {
                setGitMessage(gitErrorText(error), true);
            }
        }

        async function showGitDiff(file) {
            try {
                const diff = await invoke('git_diff', {
                    path: file.path,
                    staged: !!file.staged,
                    untracked: !!file.untracked,
                    cwd: gitCwd()
                });
                renderGitDiff(file.path, diff);
            } catch (error) {
                setGitMessage(gitErrorText(error), true);
            }
        }

        function renderGitDiff(path, diff) {
            gitDiff.innerHTML = '';

            const head = document.createElement('div');
            head.className = 'git-diff-head';
            const title = document.createElement('span');
            title.textContent = path;
            title.title = path;
            head.appendChild(title);
            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'git-diff-close';
            closeBtn.textContent = '×';
            closeBtn.title = 'Close diff';
            closeBtn.addEventListener('click', hideGitDiff);
            head.appendChild(closeBtn);
            gitDiff.appendChild(head);

            const pre = document.createElement('pre');
            pre.className = 'git-diff-body';
            const lines = diff && diff.length ? diff.replace(/\n$/, '').split('\n') : ['(no changes)'];
            for (const line of lines) {
                const span = document.createElement('span');
                span.className = 'git-diff-line';
                const first = line.charAt(0);
                if (line.startsWith('+++') || line.startsWith('---')) {
                    span.classList.add('git-diff-meta');
                } else if (line.startsWith('@@')) {
                    span.classList.add('git-diff-hunk');
                } else if (line.startsWith('diff ') || line.startsWith('index ') || line.startsWith('new file') || line.startsWith('deleted file')) {
                    span.classList.add('git-diff-meta');
                } else if (first === '+') {
                    span.classList.add('git-diff-add');
                } else if (first === '-') {
                    span.classList.add('git-diff-del');
                }
                span.textContent = line.length ? line : ' ';
                pre.appendChild(span);
            }
            gitDiff.appendChild(pre);
            gitDiff.classList.remove('hidden');
        }

        function hideGitDiff() {
            gitDiff.classList.add('hidden');
            gitDiff.innerHTML = '';
        }

        async function generateCommitMessage() {
            gitGenerateBtn.disabled = true;
            const previousLabel = gitGenerateBtn.textContent;
            gitGenerateBtn.textContent = 'Generating…';
            setGitMessage('Asking Hermes to draft a commit message…');
            try {
                const result = await invoke('git_generate_commit_message', { cwd: gitCwd() });
                const message = String(result?.message ?? result ?? '').trim();
                if (!message) {
                    throw new Error('Claude returned an empty commit message.');
                }
                gitCommitMessage.value = message;
                gitCommitMessage.focus();
                if (result?.notice) {
                    setGitMessage(String(result.notice));
                } else {
                    setGitMessage('');
                }
            } catch (error) {
                setGitMessage(gitErrorText(error), true);
            } finally {
                gitGenerateBtn.disabled = false;
                gitGenerateBtn.textContent = previousLabel;
            }
        }

        async function commitStaged() {
            const message = gitCommitMessage.value.trim();
            if (!message) {
                setGitMessage('Enter a commit message first.', true);
                gitCommitMessage.focus();
                return;
            }
            gitCommitBtn.disabled = true;
            try {
                const output = await invoke('git_commit', { message, cwd: gitCwd() });
                gitCommitMessage.value = '';
                hideGitDiff();
                await refreshGitStatus();
                const summary = output.trim().split('\n').find((line) => line.trim());
                setGitMessage(summary || 'Committed.');
            } catch (error) {
                setGitMessage(gitErrorText(error), true);
            } finally {
                gitCommitBtn.disabled = false;
            }
        }

        async function runGitSync(command, busyLabel, doneLabel) {
            setGitMessage(busyLabel);
            gitPullBtn.disabled = true;
            gitPushBtn.disabled = true;
            try {
                const output = await invoke(command, { cwd: gitCwd() });
                await refreshGitStatus();
                const summary = output
                    .trim()
                    .split('\n')
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .pop();
                setGitMessage(summary || doneLabel);
            } catch (error) {
                setGitMessage(gitErrorText(error), true);
            } finally {
                gitPullBtn.disabled = false;
                gitPushBtn.disabled = false;
            }
        }

        function toggleSource() {
            const line = previewTopLine();
            previewPlace.hold();
            sourceCollapsed = !sourceCollapsed;
            editorContainer.classList.toggle('editor-collapsed', sourceCollapsed);
            // The source may be far from what was read while it was hidden.
            placeSourceAt(line);
            scheduleTerminalResizeAfterLayout();
            syncPaneToggleButtons();
        }

        async function openGithub() {
            try {
                await invoke('open_external_url', { url: repoUrl });
            } catch (error) {
                const opened = window.open(repoUrl, '_blank', 'noopener,noreferrer');
                if (!opened) {
                    setUpdateStatus(`Unable to open GitHub: ${error?.message || error}`);
                }
            }
        }

        function normalizeMenuCommand(payload) {
            if (typeof payload === 'string') return payload;
            if (payload && typeof payload === 'object' && typeof payload.id === 'string') {
                return payload.id;
            }
            return String(payload ?? '');
        }

        async function restartEditor() {
            const path = currentFilePath;
            flushReadingPlace();
            if (path) localStorage.setItem(lastOpenedFilePathKey, path);
            if (!isMacOS) return relaunch();
            const saved = () => {
                previewEditor.finish();
                return path === currentFilePath && !autosaveInFlight && !isDocumentDirty() && !documentAlertMode;
            };
            setUpdateStatus('Opening the new copy of Lumina…');
            try {
                await handoffRestart(path, saved, () => exit(0));
            } catch (error) {
                setUpdateStatus('Restart paused. This window is still open.');
                throw error;
            }
        }

        const restartLumina = restartController({
            confirm: (changed) => askDialog(
                (changed ? 'A different build of Lumina is installed. ' : '') +
                'Restart Lumina and reopen the last saved file? Active terminal and assistant sessions will end.',
                { title: 'Restart Lumina', kind: 'info', okLabel: 'Restart', cancelLabel: 'Later' }
            ),
            flush: flushDocumentPersistence,
            ready: () => !autosaveInFlight && !isDocumentDirty() && !documentAlertMode,
            restart: restartEditor,
            report: (message) => void messageDialog(message, { title: 'Restart Lumina', kind: 'warning' }),
        });
        watchInstalledBuild(() => { if (!installProgressTracking) void restartLumina(true); });

        function handleMenuCommand(command) {
            const id = normalizeMenuCommand(command);
            // Undo and redo act inside an open preview edit; the rest need its text.
            if (id !== 'lumina_undo' && id !== 'lumina_redo') previewEditor.finish();
            if (id.startsWith('lumina_open_recent_file:')) {
                openRecentFile(Number(id.slice('lumina_open_recent_file:'.length)));
                return;
            }
            if (id.startsWith('lumina_ai_provider:')) {
                // Sync even when nothing changed: macOS toggles the checkmark itself.
                void setActiveAiProvider(id.slice('lumina_ai_provider:'.length))
                    .finally(() => syncAppMenu());
                return;
            }

            switch (id) {
                case 'lumina_new_file':
                    void openDocumentWindow({ tab: true });
                    break;
                case 'lumina_new_window':
                    void openDocumentWindow({ tab: false });
                    break;
                case 'lumina_open_file':
                    openFileWithDialog();
                    break;
            case 'lumina_open_last_file':
                void reopenLastFile();
                break;
            case 'lumina_open_recent_file':
                openRecentFile();
                break;
            case 'lumina_clear_recent':
                writeRecentFilePaths([]);
                break;
                case 'lumina_save':
                    void saveDocument();
                    break;
                case 'lumina_save_as':
                    void saveDocumentAs();
                    break;
                case 'lumina_revert':
                    void reloadCurrentFile();
                    break;
                case 'lumina_copy_path':
                    void copyFilenamePath();
                    break;
                case 'lumina_convert_latex':
                    convertLatexDelimiters();
                    break;
                case 'lumina_export_pdf':
                    void exportToPdfAs();
                    break;
                case 'lumina_undo':
                    if (isTextField(document.activeElement)) document.execCommand('undo');
                    else undoEditor();
                    scheduleCommandAvailability();
                    break;
                case 'lumina_redo':
                    if (isTextField(document.activeElement)) document.execCommand('redo');
                    else redoEditor();
                    scheduleCommandAvailability();
                    break;
                case 'lumina_find':
                    openFindBar({ replace: false });
                    break;
                case 'lumina_find_replace':
                    openFindBar({ replace: true });
                    break;
                case 'lumina_find_next':
                    if (findBarVisible) findNextMatch();
                    else openFindBar({ seedFromSelection: false });
                    break;
                case 'lumina_find_previous':
                    if (findBarVisible) findPreviousMatch();
                    else openFindBar({ seedFromSelection: false });
                    break;
                case 'lumina_copy_html':
                    void copyPreviewHtml();
                    break;
                case 'lumina_restart':
                    if (installProgressTracking) setUpdateStatus('Wait for the installation to finish before restarting.');
                    else void restartLumina();
                    break;
                case 'lumina_check_updates':
                    void runUpdateCheckFromMenu();
                    break;
                case 'lumina_install_checkout':
                    installCurrentCheckout();
                    break;
                case 'lumina_toggle_source':
                    toggleSource();
                    break;
                case 'lumina_toggle_terminal':
                    toggleTerminal();
                    break;
                case 'lumina_toggle_outline':
                    toggleOutlinePane();
                    break;
                case 'lumina_toggle_files':
                    void toggleFiles();
                    break;
                case 'lumina_toggle_git':
                    void toggleGit();
                    break;
                case 'lumina_toggle_assistant':
                    toggleActiveAiPane();
                    break;
            // The single Assistant menu routes to whichever provider is active
            // (Claude gets its own pane; Cursor Agent and Hermes share the Agent pane).
            case 'lumina_ai_context':
                void focusAssistantComposer();
                break;
            case 'lumina_ai_prompts':
                void focusAssistantComposer({ openPresets: true });
                break;
            case 'lumina_ai_pull_file':
                if (activeAiProvider === 'claude') pullClaudeWorkspaceFile();
                else pullAgentWorkspaceFile();
                break;
            case 'lumina_ai_apply_clipboard':
                if (activeAiProvider === 'claude') replaceSelectionFromClipboard();
                else void replaceAgentSelectionFromClipboard();
                break;
                case 'lumina_open_example_guide':
                    openExampleGuide();
                    break;
                case 'lumina_keyboard_shortcuts':
                    showKeyboardShortcuts();
                    break;
                case 'lumina_open_github':
                    openGithub();
                    break;
            }
        }

        listen('lumina-menu', (event) => handleMenuCommand(event.payload)).catch((error) => {
            setUpdateStatus(`Menu unavailable: ${error?.message || error}`);
        });
        listen('lumina-pending-open-files', () => {
            flushPendingOpenPathsFromBackend();
        }).catch((error) => {
            setUpdateStatus(`Open-file events unavailable: ${error?.message || error}`);
        });
        syncAppMenu(undefined, { immediate: true });
appVersionBadge.addEventListener('click', () => { void handleVersionBadgeClick(); });
installUpdateBadge.addEventListener('click', installDetectedUpdate);
shareRepoLink?.addEventListener('click', (event) => {
    event.preventDefault();
    void openGithub();
});
        installProgressDismiss?.addEventListener('click', () => {
            installProgressRoot.classList.add('hidden');
            setUpdateStatus('Installing in the background…');
        });
        toggleSourceBtn.addEventListener('click', toggleSource);
        toggleTerminalBtn.addEventListener('click', () => toggleTerminal());
        terminalNewTabBtn?.addEventListener('click', () => {
            void createTerminalTab({ title: 'Shell', activate: true });
        });
        toggleAiBtn?.addEventListener('click', () => toggleActiveAiPane());
        toggleAiBtn?.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            toggleAiPickerMenu();
        });
        toggleAiMenuBtn?.addEventListener('click', (event) => {
            event.stopPropagation();
            toggleAiPickerMenu();
        });
        toggleAiMenu?.querySelectorAll('[data-ai-provider]').forEach((item) => {
            item.addEventListener('click', (event) => {
                event.stopPropagation();
                void setActiveAiProvider(item.dataset.aiProvider);
            });
        });
        toggleGitBtn.addEventListener('click', () => { void toggleGit(); });
        closeGitBtn.addEventListener('click', () => { void toggleGit(false); });
        toggleFilesBtn.addEventListener('click', () => { void toggleFiles(); });
        closeFilesBtn.addEventListener('click', () => { void toggleFiles(false); });
        filesChooseBtn.addEventListener('click', () => { void chooseFilesRoot(); });
        filesUpBtn.addEventListener('click', () => { void goUpFilesRoot(); });
        filesRefreshBtn.addEventListener('click', () => { void refreshFilesTree(); });
        gitRefreshBtn.addEventListener('click', () => { void refreshGitStatus(); });
        gitPullBtn.addEventListener('click', () => { void runGitSync('git_pull', 'Pulling…', 'Pulled.'); });
        gitPushBtn.addEventListener('click', () => { void runGitSync('git_push', 'Pushing…', 'Pushed.'); });
        gitCommitBtn.addEventListener('click', () => { void commitStaged(); });
        gitGenerateBtn.addEventListener('click', () => { void generateCommitMessage(); });
        gitCommitMessage.addEventListener('keydown', (event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault();
                void commitStaged();
            }
        });
wireClaudeInputBar();
wireAgentInputBar();
agentStopBtn?.addEventListener('click', () => { void stopAgentChat(); });
agentNewBtn?.addEventListener('click', () => { void newAgentChat(); });
agentPresetsBtn?.addEventListener('click', () => {
    setPresetsMenuOpen(agentPresetsMenu, agentPresetsBtn, agentPresetsMenu?.classList.contains('hidden'));
});
renderAssistantPresetsMenu(agentPresetsMenu, (preset) => {
    setPresetsMenuOpen(agentPresetsMenu, agentPresetsBtn, false);
    void sendAgentMessage(preset.prompt);
});
agentContextChip?.addEventListener('click', () => toggleAssistantContext('agent'));
agentApplyMenuBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    const isHidden = agentApplyMenu.classList.toggle('hidden');
    agentApplyMenuBtn.setAttribute('aria-expanded', String(!isHidden));
});
agentPullFileBtn?.addEventListener('click', () => { void pullAgentWorkspaceFile(); });
agentReplaceSelectionBtn?.addEventListener('click', () => { void replaceAgentSelectionFromClipboard(); });
closeAgentBtn?.addEventListener('click', () => toggleAgent(false));
claudePresetsBtn.addEventListener('click', () => {
    setPresetsMenuOpen(claudePresetsMenu, claudePresetsBtn, claudePresetsMenu?.classList.contains('hidden'));
});
renderAssistantPresetsMenu(claudePresetsMenu, (preset) => {
    setPresetsMenuOpen(claudePresetsMenu, claudePresetsBtn, false);
    void sendClaudeMessage(preset.prompt);
});
claudeContextChip?.addEventListener('click', () => toggleAssistantContext('claude'));

// Assistant menu > Ask About Selection / Prompts: open the active assistant's
// composer (its context chip shows what will be sent).
async function focusAssistantComposer({ openPresets = false } = {}) {
    if (activeAiProvider === 'claude') {
        await toggleClaude(true);
        claudeInput?.focus();
        if (openPresets) setPresetsMenuOpen(claudePresetsMenu, claudePresetsBtn, true);
    } else {
        await toggleAgent(true);
        agentInput?.focus();
        if (openPresets) setPresetsMenuOpen(agentPresetsMenu, agentPresetsBtn, true);
    }
    refreshAssistantContextChips();
}

// Keep the composer chips in step with the editor's cursor and selection.
for (const type of ['select', 'keyup', 'mouseup', 'focus']) {
    editor.addEventListener(type, scheduleAssistantContextChips);
}
document.addEventListener('selectionchange', () => {
    if (editor.hasFocus) {
        scheduleAssistantContextChips();
        scheduleReadingPlaceSave();
    }
    scheduleCommandAvailability();
});
for (const type of ['keyup', 'mouseup', 'focusin', 'focusout']) {
    document.addEventListener(type, scheduleCommandAvailability, true);
}
claudeApplyMenuBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    const isHidden = claudeApplyMenu.classList.toggle('hidden');
    claudeApplyMenuBtn.setAttribute('aria-expanded', String(!isHidden));
});
claudePullFileBtn.addEventListener('click', pullClaudeWorkspaceFile);
claudeReplaceSelectionBtn.addEventListener('click', replaceSelectionFromClipboard);
claudeDevelopLuminaBtn.addEventListener('click', () => { void toggleDevelopLuminaMode(); });
agentDevelopLuminaBtn?.addEventListener('click', () => { void toggleDevelopLuminaMode({ pane: 'agent' }); });
claudeRebuildLuminaBtn.addEventListener('click', () => { void rebuildLumina(); });
agentRebuildLuminaBtn?.addEventListener('click', () => { void rebuildLumina(); });
claudeAutoRebuildCheckbox?.addEventListener('change', () => {
    setAutoRebuildLumina(Boolean(claudeAutoRebuildCheckbox.checked));
});
agentAutoRebuildCheckbox?.addEventListener('change', () => {
    setAutoRebuildLumina(Boolean(agentAutoRebuildCheckbox.checked));
});
claudeStopBtn?.addEventListener('click', () => { void stopClaudeChat(); });
// Switching permission mode restarts on the next message; tell the user.
claudeModeSelect?.addEventListener('change', () => {
    if (claudeStarted) {
        void stopClaudeChat().then(() => {
            setUpdateStatus(`Claude permission mode set to ${claudeModeSelect.value}. It applies on your next message.`);
        });
    }
});
async function reloadCurrentFile() {
    if (!currentFilePath) {
        setUpdateStatus('No file to reload.');
        return;
    }
    const path = currentFilePath;
    try {
        const file = await invoke('open_file_path', { path });
        if (file.content === editor.value) {
            await refreshEditorFromDisk(file, { identical: true });
            setUpdateStatus(`Refreshed ${basename(path)} — editor already matches disk.`);
            return;
        }
        showDocumentConflictBanner({
            mode: 'reload',
            message: `"${basename(path)}" on disk differs from what's in the editor. Review the diff, then choose which version to keep.`,
            leftContent: editor.value,
            rightContent: file.content,
            payload: file
        });
    } catch (error) {
        setUpdateStatus(`Unable to reload ${basename(path)}: ${error?.message || error}`);
    }
}


// For a disk conflict the safe choice (keep the user's edits) is the primary
// button, so a reflexive click never discards work.
function keepEditsOverDiskChange() {
    if (pendingExternalFile?.modifiedMs) {
        currentFileMtime = pendingExternalFile.modifiedMs;
    }
    hideDocumentAlertBanner();
    // Autosave was paused while the conflict was open; resume so the user's
    // version becomes the file on disk.
    scheduleDocumentPersistence();
    setUpdateStatus('Kept your edits; they will overwrite the on-disk version.');
}

documentAlertPrimaryBtn?.addEventListener('click', () => {
    if (documentAlertMode === 'ai-edit') {
        keepAssistantEdit();
        return;
    }
    if (documentAlertMode === 'disk-changed') {
        keepEditsOverDiskChange();
        return;
    }
    if (documentAlertMode === 'recovery') {
        void applyPendingRecoverySnapshot();
        return;
    }
    if (documentAlertMode === 'reload') {
        void applyReloadFromDisk(pendingReloadFile);
    }
});

documentAlertSecondaryBtn?.addEventListener('click', () => {
    if (documentAlertMode === 'ai-edit') {
        void revertAssistantEdit();
        return;
    }
    if (documentAlertMode === 'disk-changed') {
        void applyPendingExternalFile();
        return;
    }
    if (documentAlertMode === 'recovery') {
        void dismissRecoverySnapshot();
        return;
    }
    if (documentAlertMode === 'reload') {
        hideDocumentAlertBanner();
        setUpdateStatus('Reload canceled.');
    }
});

documentAlertDismissBtn?.addEventListener('click', () => {
    if (documentAlertMode === 'ai-edit') {
        keepAssistantEdit();
        return;
    }
    if (documentAlertMode === 'disk-changed') {
        keepEditsOverDiskChange();
        return;
    }
    hideDocumentAlertBanner();
});

// Edit > Convert LaTeX Delimiters: \[…\] and \(…\) become $$ and $.
function convertLatexDelimiters() {
    const fixed = normalizeEscapedLatexDelimiters(normalizeMathBlocks(editor.value));
    if (fixed === editor.value) {
        setUpdateStatus('No LaTeX formatting changes needed.');
        return;
    }
    const selStart = editor.selectionStart;
    const selEnd = editor.selectionEnd;
    pushEditorHistory();
    editor.value = fixed;
    editorEditGeneration += 1;
    documentDirtyFlag = true;
    editor.setSelectionRange(selStart, selEnd);
    scheduleDirtyIndicatorRefresh();
    schedulePreviewUpdate();
    setUpdateStatus('LaTeX delimiters normalized.');
}
        closeTerminalBtn.addEventListener('click', () => toggleTerminal(false));
        closeClaudeBtn.addEventListener('click', () => toggleClaude(false));
document.addEventListener('click', (event) => {
    if (toggleAiMenu && !toggleAiMenu.classList.contains('hidden')) {
        const inPicker = toggleAiMenu.contains(event.target)
            || toggleAiMenuBtn?.contains(event.target)
            || toggleAiBtn?.contains(event.target);
        if (!inPicker) closeAiPickerMenu();
    }
    if (!claudeApplyMenu.classList.contains('hidden')) {
        if (!claudeApplyMenu.contains(event.target) && !claudeApplyMenuBtn.contains(event.target)) {
            claudeApplyMenu.classList.add('hidden');
            claudeApplyMenuBtn.setAttribute('aria-expanded', 'false');
        }
    }
    for (const [menu, button] of [[claudePresetsMenu, claudePresetsBtn], [agentPresetsMenu, agentPresetsBtn]]) {
        if (menu && !menu.classList.contains('hidden')
            && !menu.contains(event.target) && !button?.contains(event.target)) {
            setPresetsMenuOpen(menu, button, false);
        }
    }
    if (agentApplyMenu && !agentApplyMenu.classList.contains('hidden')) {
        if (!agentApplyMenu.contains(event.target) && !agentApplyMenuBtn.contains(event.target)) {
            agentApplyMenu.classList.add('hidden');
            agentApplyMenuBtn.setAttribute('aria-expanded', 'false');
        }
    }
});
        syncPaneToggleButtons();

        paneResizer.addEventListener('mousedown', () => {
            if (sourceCollapsed) return;
            isResizing = true;
            paneResizer.classList.add('dragging');
            document.body.style.userSelect = 'none';
        });

        document.addEventListener('mouseup', () => {
            let wasResizing = false;
            if (isResizing) {
                isResizing = false;
                paneResizer.classList.remove('dragging');
                wasResizing = true;
            }
            if (isResizingSidePane) {
                isResizingSidePane = false;
                sidePaneResizer?.classList.remove('dragging');
                wasResizing = true;
            }
            document.body.style.userSelect = '';
            // Throttling skips most live fits, so settle the terminals once on release.
            if (wasResizing) resizeTerminals();
        });

        document.addEventListener('mousemove', (event) => {
            if (!isResizing || sourceCollapsed) return;
            const rect = (workspacePanes || editorContainer).getBoundingClientRect();
            const rawPercent = ((event.clientX - rect.left) / rect.width) * 100;
            const editorPercent = Math.min(80, Math.max(20, rawPercent));
            const previewPercent = 100 - editorPercent;
            editorPane.style.flex = `1 1 ${editorPercent}%`;
            previewPane.style.flex = `1 1 ${previewPercent}%`;
            resizeTerminalsLive();
        });

        sidePaneResizer?.addEventListener('mousedown', () => {
            if (visibleSidePaneCount() === 0) return;
            isResizingSidePane = true;
            sidePaneResizer.classList.add('dragging');
            document.body.style.userSelect = 'none';
        });

        document.addEventListener('mousemove', (event) => {
            if (!sidePane || !isResizingSidePane || visibleSidePaneCount() === 0) return;
            const rect = editorContainer.getBoundingClientRect();
            const rawPercent = ((rect.right - event.clientX) / rect.width) * 100;
            sidePanePercent = Math.min(65, Math.max(24, rawPercent));
            sidePane.style.flexBasis = `${sidePanePercent}%`;
            resizeTerminalsLive();
        });

        makeKeyboardSplitter(paneResizer, {
            label: 'Resize editor and preview',
            min: 20,
            max: 80,
            defaultValue: 50,
            get: () => {
                const total = (workspacePanes || editorContainer).getBoundingClientRect().width;
                return total > 0 ? (editorPane.getBoundingClientRect().width / total) * 100 : 50;
            },
            set: (editorPercent) => {
                if (sourceCollapsed) return;
                editorPane.style.flex = `1 1 ${editorPercent}%`;
                previewPane.style.flex = `1 1 ${100 - editorPercent}%`;
            },
            onChange: resizeTerminals
        });

        makeKeyboardSplitter(sidePaneResizer, {
            label: 'Resize side pane',
            min: 24,
            max: 65,
            defaultValue: 34,
            controlsRightPane: true,
            get: () => sidePanePercent,
            set: (percent) => {
                if (!sidePane || visibleSidePaneCount() === 0) return;
                sidePanePercent = percent;
                sidePane.style.flexBasis = `${sidePanePercent}%`;
            },
            onChange: resizeTerminals
        });

        closeMenusOnEscape([
            { menu: toggleAiMenu, button: toggleAiMenuBtn, close: closeAiPickerMenu },
            {
                menu: claudePresetsMenu,
                button: claudePresetsBtn,
                close: () => setPresetsMenuOpen(claudePresetsMenu, claudePresetsBtn, false)
            },
            {
                menu: agentPresetsMenu,
                button: agentPresetsBtn,
                close: () => setPresetsMenuOpen(agentPresetsMenu, agentPresetsBtn, false)
            },
            {
                menu: claudeApplyMenu,
                button: claudeApplyMenuBtn,
                close: () => {
                    claudeApplyMenu.classList.add('hidden');
                    claudeApplyMenuBtn.setAttribute('aria-expanded', 'false');
                }
            },
            {
                menu: agentApplyMenu,
                button: agentApplyMenuBtn,
                close: () => {
                    agentApplyMenu?.classList.add('hidden');
                    agentApplyMenuBtn?.setAttribute('aria-expanded', 'false');
                }
            }
        ]);

        // Vertical drag between stacked side panes: shift weight from one neighbor to
        // the other while keeping their combined weight (and the panes below) fixed.
        const sidePaneElements = { terminal: terminalPane, claude: claudePane, agent: agentPane, files: filesPane, git: gitPane };
        const MIN_PANE_PX = 60;
        let splitDrag = null;

        for (const resizer of sideSplitResizers) {
            resizer?.addEventListener('mousedown', (event) => {
                const aboveKey = resizer.dataset.above;
                const belowKey = resizer.dataset.below;
                if (!aboveKey || !belowKey) return;
                const above = sidePaneElements[aboveKey];
                const below = sidePaneElements[belowKey];
                splitDrag = {
                    resizer,
                    aboveKey,
                    belowKey,
                    startY: event.clientY,
                    aboveStartPx: above.getBoundingClientRect().height,
                    belowStartPx: below.getBoundingClientRect().height,
                    combinedWeight: paneWeights[aboveKey] + paneWeights[belowKey],
                };
                resizer.classList.add('dragging');
                document.body.style.userSelect = 'none';
                event.preventDefault();
            });
        }

        document.addEventListener('mousemove', (event) => {
            if (!splitDrag) return;
            const { aboveStartPx, belowStartPx, combinedWeight, aboveKey, belowKey } = splitDrag;
            const total = aboveStartPx + belowStartPx;
            if (total <= 0 || combinedWeight <= 0) return;
            const delta = event.clientY - splitDrag.startY;
            const abovePx = Math.min(total - MIN_PANE_PX, Math.max(MIN_PANE_PX, aboveStartPx + delta));
            const aboveWeight = combinedWeight * (abovePx / total);
            paneWeights[aboveKey] = aboveWeight;
            paneWeights[belowKey] = combinedWeight - aboveWeight;
            sidePaneElements[aboveKey].style.flex = `${paneWeights[aboveKey]} 1 0`;
            sidePaneElements[belowKey].style.flex = `${paneWeights[belowKey]} 1 0`;
            resizeTerminalsLive();
        });

        document.addEventListener('mouseup', () => {
            if (splitDrag) {
                splitDrag.resizer.classList.remove('dragging');
                splitDrag = null;
                document.body.style.userSelect = '';
                resizeTerminals();
            }
        });

        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (event) => {
                currentFilePath = null;
                editor.value = event.target.result;
                setFilenameLabel(`Editing: ${file.name}`);
                notifyActiveFileChanged();
                void updatePreview();
            };
            reader.readAsText(file);
        });

        editor.addEventListener('input', () => {
            keepPreviewScroll = false;
            touchEditorInteraction();
            markEditorEdited();
            perf.record('editor.input', {
                chars: editor.value.length,
                gen: editorEditGeneration
            });
            scheduleEditorInputSideEffects();
        });

        editor.addEventListener('select', () => {
            if (!findBarVisible || suppressFindSelectHandler) return;
            findMatchIndex = -1;
            scheduleFindRefresh();
        });

        function lineBoundsAt(value, position) {
            const start = value.lastIndexOf('\n', position - 1) + 1;
            const nextBreak = value.indexOf('\n', position);
            const end = nextBreak === -1 ? value.length : nextBreak;
            return { start, end };
        }

        function listMarkerForLine(line) {
            const match = line.match(/^(\s*)((?:[-*+])|(?:\d+|[A-Za-z]+)[.)])(\s+)(.*)$/);
            if (!match) return null;
            return {
                indent: match[1],
                marker: match[2],
                spacing: match[3],
                content: match[4]
            };
        }

        function romanToNumber(value) {
            const numerals = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
            const input = value.toLowerCase();
            let total = 0;
            for (let index = 0; index < input.length; index += 1) {
                const current = numerals[input[index]] || 0;
                const next = numerals[input[index + 1]] || 0;
                total += current < next ? -current : current;
            }
            return total || 1;
        }

        function numberToRoman(value) {
            const numerals = [
                [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
                [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
                [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']
            ];
            let remainder = Math.max(1, value);
            let output = '';
            for (const [amount, numeral] of numerals) {
                while (remainder >= amount) {
                    output += numeral;
                    remainder -= amount;
                }
            }
            return output;
        }

        function nextListMarker(marker) {
            if (/^[-*+]$/.test(marker)) return marker;

            const delimiter = marker.endsWith(')') ? ')' : '.';
            const body = marker.slice(0, -1);

            if (/^\d+$/.test(body)) {
                return `${Number(body) + 1}${delimiter}`;
            }

            if (/^[ivxlcdm]+$/i.test(body)) {
                const nextRoman = numberToRoman(romanToNumber(body) + 1);
                return `${body === body.toLowerCase() ? nextRoman.toLowerCase() : nextRoman}${delimiter}`;
            }

            if (/^[a-z]$/i.test(body)) {
                const base = body === body.toLowerCase() ? 97 : 65;
                const nextCode = ((body.charCodeAt(0) - base + 1) % 26) + base;
                return `${String.fromCharCode(nextCode)}${delimiter}`;
            }

            return marker;
        }

        function notifyEditorContentChanged(selectionStart, selectionEnd = selectionStart) {
            editor.setSelectionRange(selectionStart, selectionEnd);
            markEditorEdited();
            scheduleEditorMetrics();
            scheduleInputPreviewRender();
            scheduleDocumentPersistence();
        }

        function replaceEditorRange(start, end, text, selectionStart, selectionEnd = selectionStart) {
            const endSpan = perf.startSpan('editor.replace_range', {
                start,
                end,
                chars: editor.value.length
            });
            const value = editor.value;
            const length = value.length;
            const safeStart = Math.max(0, Math.min(start, length));
            const safeEnd = Math.max(safeStart, Math.min(end, length));
            const nextValue = value.slice(0, safeStart) + text + value.slice(safeEnd);
            if (nextValue === value) {
                endSpan({ skipped: true });
                return;
            }

            pushEditorHistory();
            editor.value = nextValue;
            const safeSelectionStart = Math.max(
                0,
                Math.min(selectionStart, nextValue.length)
            );
            const safeSelectionEnd = Math.max(
                safeSelectionStart,
                Math.min(selectionEnd, nextValue.length)
            );
            editor.setSelectionRange(safeSelectionStart, safeSelectionEnd);
            markEditorEdited();
            scheduleEditorMetrics();
            scheduleInputPreviewRender();
            scheduleDocumentPersistence();
            endSpan({
                clamped: safeStart !== start || safeEnd !== end,
                nextChars: nextValue.length
            });
        }

        let findBarVisible = false;
        let findBarShowsReplace = false;
        let findMatchIndex = -1;
        let suppressFindInputHandler = false;
        let suppressFindSelectHandler = false;
        let findRefreshTimer = null;
        let findRefreshPending = { reveal: false };
        const findOptions = { caseSensitive: false, wholeWord: false, regex: false };

        function cancelScheduledFindRefresh() {
            clearTimeout(findRefreshTimer);
            findRefreshTimer = null;
            findRefreshPending = { reveal: false };
        }

        function runFindRefresh({ reveal = false } = {}) {
            const end = perf.startSpan('editor.find.refresh', { reveal });
            if (!findBarVisible) {
                end({ skipped: true });
                return;
            }
            const needle = findNeedle();
            if (!needle) {
                updateFindMatchStatus();
                end({ empty: true });
                return;
            }
            if (reveal) {
                revealMatchAtCursor({ focusEditor: false });
            } else {
                updateFindMatchStatus();
            }
            end({ chars: editor.value.length });
        }

        // Find/replace does a full-document scan plus highlight/preview DOM work.
        // Running that synchronously on every keystroke blocks the find input and
        // can queue characters that spill into whatever field gets focus next.
        function scheduleFindRefresh({ reveal = false, immediate = false, deferMs = null } = {}) {
            findRefreshPending.reveal = findRefreshPending.reveal || reveal;
            const delay =
                immediate
                    ? 0
                    : deferMs ?? findRefreshDebounceMsForSize(editor.value.length);
            if (immediate) {
                cancelScheduledFindRefresh();
                const pending = { ...findRefreshPending };
                findRefreshPending = { reveal: false };
                runFindRefresh(pending);
                return;
            }
            clearTimeout(findRefreshTimer);
            findRefreshTimer = setTimeout(() => {
                findRefreshTimer = null;
                const pending = { ...findRefreshPending };
                findRefreshPending = { reveal: false };
                runFindRefresh(pending);
            }, delay);
        }

        function flushScheduledFindRefresh() {
            if (findRefreshTimer == null) return;
            scheduleFindRefresh({ immediate: true });
        }

        function findNeedle() {
            return findInput.value;
        }

        // Build a global RegExp from the needle honoring the active options.
        // Returns null for an empty needle or an invalid user regex.
        function buildFindRegex(needle = findNeedle()) {
            if (!needle) return null;
            let source = findOptions.regex ? needle : escapeRegExp(needle);
            if (findOptions.wholeWord) source = `\\b(?:${source})\\b`;
            const flags = `gm${findOptions.caseSensitive ? '' : 'i'}`;
            try {
                return new RegExp(source, flags);
            } catch (_) {
                return null;
            }
        }

        function escapeRegExp(value) {
            return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }

        // VS Code / JavaScript-style $ expansions when regex replace is enabled.
        function expandReplaceText(replacement, match, haystack) {
            if (!findOptions.regex || !match) return replacement;
            return replacement.replace(/\$\$|\$&|\$`|\$'|\$\d+/g, (token) => {
                switch (token) {
                    case '$$':
                        return '$';
                    case '$&':
                        return match[0];
                    case '$`':
                        return haystack.slice(0, match.index);
                    case "$'":
                        return haystack.slice(match.index + match[0].length);
                    default: {
                        const group = Number(token.slice(1));
                        return match[group] ?? '';
                    }
                }
            });
        }

        function execFindMatchAt(needle, haystack, offset) {
            const regex = buildFindRegex(needle);
            if (!regex) return null;

            let match;
            while ((match = regex.exec(haystack)) !== null) {
                if (match.index === offset) return match;
                const end = match.index + match[0].length;
                regex.lastIndex = Math.max(end, match.index + 1);
            }
            return null;
        }

        function collectFindMatches(needle = findNeedle(), haystack = editor.value) {
            const end = perf.startSpan('editor.find.collect', {
                chars: haystack.length,
                needleLength: needle?.length ?? 0
            });
            const regex = buildFindRegex(needle);
            if (!regex) {
                end({ matches: 0, skipped: true });
                return [];
            }

            const matches = [];
            let match;
            // Cap iterations as a guard against pathological regexes on big docs.
            while ((match = regex.exec(haystack)) !== null) {
                const start = match.index;
                const endIndex = start + match[0].length;
                if (match[0].length > 0) {
                    matches.push({ start, end: endIndex });
                }
                // Always advance to avoid infinite loops on zero-width matches.
                regex.lastIndex = Math.max(endIndex, start + 1);
                if (matches.length > 50000) break;
            }

            end({ matches: matches.length });
            return matches;
        }

        function activeFindMatchIndex(matches) {
            if (!matches.length) return -1;

            const selectionStart = editor.selectionStart;
            const selectionEnd = editor.selectionEnd;
            const exact = matches.findIndex(
                (match) => match.start === selectionStart && match.end === selectionEnd
            );
            if (exact !== -1) return exact;

            const containing = matches.findIndex(
                (match) => selectionStart >= match.start && selectionStart <= match.end
            );
            if (containing !== -1) return containing;

            if (findMatchIndex >= 0 && findMatchIndex < matches.length) {
                const tracked = matches[findMatchIndex];
                if (
                    tracked.start === selectionStart &&
                    (selectionEnd === tracked.end || selectionStart === selectionEnd)
                ) {
                    return findMatchIndex;
                }
            }

            const atOrAfter = matches.findIndex((match) => match.start >= selectionStart);
            return atOrAfter === -1 ? matches.length - 1 : atOrAfter;
        }









        // Colours the matches in the preview; with `reveal`, scrolls to the current one.
        function applyPreviewFindHighlights(matches, currentIndex, { reveal = false } = {}) {
            const regex = findBarVisible ? buildFindRegex() : null;
            if (!regex) {
                clearPreviewFind();
                return;
            }
            const target = previewTargetForMatch(
                matches,
                currentIndex,
                previewBlockLines,
                (offset) => editor.lineAt(offset)
            );
            const range = highlightPreviewFind(previewBlockElements, regex, target);
            if (!reveal || !range) return;
            const rect = range.getBoundingClientRect();
            const middle = rect.top + rect.height / 2 - preview.getBoundingClientRect().top;
            preview.scrollTop += middle - preview.clientHeight / 2;
        }

        function updateFindMatchStatus(precomputedMatches = null, { reveal = false } = {}) {
            const end = perf.startSpan('editor.find.update_status', {
                chars: editor.value.length
            });
            const needle = findNeedle();
            if (!needle) {
                findMatchStatus.textContent = '';
                findMatchStatus.classList.remove('is-error');
                findInputWrap.classList.remove('is-invalid');
                renderFindHighlights([], -1);
                clearPreviewFind();
                end({ matches: 0 });
                return;
            }

            if (findOptions.regex && buildFindRegex(needle) === null) {
                findMatchStatus.textContent = 'Bad pattern';
                findMatchStatus.classList.add('is-error');
                findInputWrap.classList.add('is-invalid');
                renderFindHighlights([], -1);
                clearPreviewFind();
                end({ invalid: true });
                return;
            }
            findInputWrap.classList.remove('is-invalid');

            const matches = precomputedMatches ?? collectFindMatches(needle);
            if (!matches.length) {
                findMatchStatus.textContent = 'No results';
                findMatchStatus.classList.add('is-error');
                renderFindHighlights([], -1);
                clearPreviewFind();
                end({ matches: 0 });
                return;
            }

            const index = activeFindMatchIndex(matches);
            findMatchIndex = index;
            findMatchStatus.textContent = `${index + 1} of ${matches.length}`;
            findMatchStatus.classList.remove('is-error');
            renderFindHighlights(matches, index);
            applyPreviewFindHighlights(matches, index, { reveal });
            end({ matches: matches.length, index });
        }

        // Colours every match in the source pane, the current one more strongly.
        function renderFindHighlights(matches, currentIndex) {
            editor.showFindMatches(findBarVisible ? matches : [], currentIndex);
        }


        function refreshFindHighlights({ source = 'unknown' } = {}) {
            if (!findBarVisible) return;
            let deferMs = null;
            if (source === 'editor-input') {
                deferMs = isLargeDocument(editor.value.length) ? 900 : 350;
            }
            scheduleFindRefresh({ reveal: false, deferMs });
        }

        function shouldFocusEditorForFind() {
            if (!findBarVisible) return true;
            return !isFindReplaceTarget(document.activeElement);
        }

        function scrollEditorMatchIntoView(start) {
            previewPlace.reset();
            editor.reveal(start);
            // Sync the preview to the exact source offset, and don't let this
            // scroll's own events re-sync it from the top line.
            syncPreviewScrollToEditor(start);
            editorJumpSettlesAt = performance.now() + 300;
            editorScrollTopSyncedByJump = editor.scrollTop;
        }

        function revealMatchAtCursor({ focusEditor } = {}) {
            const needle = findNeedle();
            if (!needle) {
                updateFindMatchStatus();
                return false;
            }

            const matches = collectFindMatches(needle);
            if (!matches.length) {
                findMatchIndex = -1;
                updateFindMatchStatus(matches);
                return false;
            }

            const index = activeFindMatchIndex(matches);
            return selectFindMatch(matches[index], { focusEditor, matches, matchIndex: index });
        }

        function selectFindMatch(
            match,
            {
                focusEditor,
                matches: precomputedMatches = null,
                matchIndex: precomputedIndex = null,
                force = false
            } = {}
        ) {
            if (!match) return false;

            if (
                !force &&
                editor.hasFocus &&
                isEditorInteractionRecent()
            ) {
                perf.record('editor.find.select_skipped', {
                    detail: 'recent-editor-input',
                    start: match.start,
                    end: match.end
                });
                if (precomputedIndex != null) {
                    findMatchIndex = precomputedIndex;
                }
                updateFindMatchStatus(precomputedMatches);
                return false;
            }

            const end = perf.startSpan('editor.find.select_match', {
                start: match.start,
                end: match.end
            });
            const focus = focusEditor ?? shouldFocusEditorForFind();
            suppressFindSelectHandler = true;
            editor.setSelectionRange(match.start, match.end);
            suppressFindSelectHandler = false;
            if (focus) editor.focus();
            scrollEditorMatchIntoView(match.start, match.end);

            if (precomputedIndex != null) {
                findMatchIndex = precomputedIndex;
            } else if (precomputedMatches) {
                findMatchIndex = precomputedMatches.findIndex(
                    (candidate) => candidate.start === match.start && candidate.end === match.end
                );
            } else {
                findMatchIndex = collectFindMatches().findIndex(
                    (candidate) => candidate.start === match.start && candidate.end === match.end
                );
            }
            updateFindMatchStatus(precomputedMatches, { reveal: true });
            end();
            return true;
        }

        function findNextMatch({ wrap = true, focusEditor } = {}) {
            cancelScheduledFindRefresh();
            const needle = findNeedle();
            if (!needle) {
                updateFindMatchStatus();
                return false;
            }

            const matches = collectFindMatches(needle);
            if (!matches.length) {
                findMatchIndex = -1;
                updateFindMatchStatus(matches);
                return false;
            }

            const nextIndex = nextMatchIndex(matches, editor.selectionStart, editor.selectionEnd);
            const targetIndex =
                nextIndex !== -1 ? nextIndex : wrap ? 0 : activeFindMatchIndex(matches);
            return selectFindMatch(matches[targetIndex], {
                focusEditor,
                matches,
                matchIndex: targetIndex,
                force: true
            });
        }

        function findPreviousMatch({ wrap = true, focusEditor } = {}) {
            cancelScheduledFindRefresh();
            const needle = findNeedle();
            if (!needle) {
                updateFindMatchStatus();
                return false;
            }

            const matches = collectFindMatches(needle);
            if (!matches.length) {
                findMatchIndex = -1;
                updateFindMatchStatus(matches);
                return false;
            }

            const previousIndex = previousMatchIndex(matches, editor.selectionStart);
            const targetIndex =
                previousIndex !== -1
                    ? previousIndex
                    : wrap
                        ? matches.length - 1
                        : activeFindMatchIndex(matches);
            return selectFindMatch(matches[targetIndex], {
                focusEditor,
                matches,
                matchIndex: targetIndex,
                force: true
            });
        }

        function syncFindReplaceRowVisibility() {
            findReplaceReplaceRow.classList.toggle('hidden', !findBarShowsReplace);
            findReplaceToggleBtn?.setAttribute('aria-expanded', String(findBarShowsReplace));
            findReplaceToggleBtn?.classList.toggle('is-expanded', findBarShowsReplace);
        }

        function toggleFindReplaceRow(force) {
            findBarShowsReplace = typeof force === 'boolean' ? force : !findBarShowsReplace;
            syncFindReplaceRowVisibility();
            if (findBarShowsReplace) replaceInput.focus();
        }

        function openFindBar({ replace = false, seedFromSelection = true } = {}) {
            cancelScheduledFindRefresh();
            const wasVisible = findBarVisible;
            findBarVisible = true;
            if (replace) {
                findBarShowsReplace = true;
            } else if (!wasVisible) {
                findBarShowsReplace = false;
            }
            findReplaceBar.classList.remove('hidden');
            syncFindReplaceRowVisibility();

            if (seedFromSelection && editor.selectionStart !== editor.selectionEnd) {
                suppressFindInputHandler = true;
                findInput.value = editor.value.slice(editor.selectionStart, editor.selectionEnd);
                suppressFindInputHandler = false;
            }

            requestAnimationFrame(() => {
                findInput.focus();
                findInput.select();
                if (findInput.value) {
                    revealMatchAtCursor({ focusEditor: false });
                } else {
                    updateFindMatchStatus();
                }
                requestAnimationFrame(() => refreshFindHighlights());
            });
        }

        function closeFindBar() {
            if (!findBarVisible) return;
            cancelScheduledFindRefresh();
            findBarVisible = false;
            findBarShowsReplace = false;
            findMatchIndex = -1;
            findReplaceBar.classList.add('hidden');
            syncFindReplaceRowVisibility();
            findMatchStatus.textContent = '';
            findMatchStatus.classList.remove('is-error');
            findInputWrap.classList.remove('is-invalid');
            editor.showFindMatches([], -1);
            clearPreviewFind();
            editor.focus();
        }

        function selectionMatchesFind() {
            const needle = findNeedle();
            if (!needle || editor.selectionStart === editor.selectionEnd) return false;
            const selected = editor.value.slice(editor.selectionStart, editor.selectionEnd);
            const regex = buildFindRegex(needle);
            if (!regex) return false;
            regex.lastIndex = 0;
            const match = regex.exec(selected);
            return Boolean(match && match.index === 0 && match[0].length === selected.length);
        }

        function replaceCurrentMatch() {
            cancelScheduledFindRefresh();
            const needle = findNeedle();
            const replacement = replaceInput.value;
            if (!needle) return false;

            const keepFindFocus = shouldFocusEditorForFind() === false;
            if (!selectionMatchesFind() && !findNextMatch({ wrap: false, focusEditor: !keepFindFocus })) {
                return false;
            }

            const start = editor.selectionStart;
            const end = editor.selectionEnd;
            const haystack = editor.value;
            const match = execFindMatchAt(needle, haystack, start);
            const text = match ? expandReplaceText(replacement, match, haystack) : replacement;
            replaceEditorRange(start, end, text, start + text.length);
            findMatchIndex = -1;
            findNextMatch({ focusEditor: !keepFindFocus });
            if (keepFindFocus) {
                (document.activeElement === replaceInput ? replaceInput : findInput).focus();
            }
            return true;
        }

        function replaceAllMatches() {
            cancelScheduledFindRefresh();
            const needle = findNeedle();
            const replacement = replaceInput.value;
            if (!needle) return 0;

            const haystack = editor.value;
            const matches = collectFindMatches(needle, haystack);
            if (!matches.length) {
                updateFindMatchStatus();
                return 0;
            }

            let rebuilt = '';
            let lastIndex = 0;
            for (const { start, end } of matches) {
                const match = execFindMatchAt(needle, haystack, start);
                const text = match
                    ? expandReplaceText(replacement, match, haystack)
                    : haystack.slice(start, end);
                rebuilt += haystack.slice(lastIndex, start) + text;
                lastIndex = end;
            }
            rebuilt += haystack.slice(lastIndex);

            pushEditorHistory();
            editor.value = rebuilt;
            pushEditorHistory();
            notifyEditorContentChanged(0, 0);
            findMatchIndex = -1;
            updateFindMatchStatus();
            return matches.length;
        }

        function syncFindOptionButtons() {
            findOptCaseBtn.setAttribute('aria-pressed', String(findOptions.caseSensitive));
            findOptWordBtn.setAttribute('aria-pressed', String(findOptions.wholeWord));
            findOptRegexBtn.setAttribute('aria-pressed', String(findOptions.regex));
        }

        function toggleFindOption(optionKey) {
            cancelScheduledFindRefresh();
            findOptions[optionKey] = !findOptions[optionKey];
            syncFindOptionButtons();
            findMatchIndex = -1;
            if (findNeedle()) {
                revealMatchAtCursor({ focusEditor: false });
            } else {
                updateFindMatchStatus();
            }
        }

        function isFindReplaceTarget(target) {
            return (
                target === findInput ||
                target === replaceInput ||
                target === findNextBtn ||
                target === findPrevBtn ||
                target === replaceBtn ||
                target === replaceAllBtn ||
                target === findReplaceCloseBtn ||
                target === findReplaceToggleBtn ||
                target === findOptCaseBtn ||
                target === findOptWordBtn ||
                target === findOptRegexBtn
            );
        }

        findInput.addEventListener('input', () => {
            if (suppressFindInputHandler) return;
            findMatchIndex = -1;
            if (!findInput.value) {
                cancelScheduledFindRefresh();
                updateFindMatchStatus();
                return;
            }
            scheduleFindRefresh({ reveal: true });
        });
        findInput.addEventListener('blur', flushScheduledFindRefresh);
        replaceInput.addEventListener('input', () => scheduleFindRefresh());
        findNextBtn.addEventListener('click', () => findNextMatch());
        findPrevBtn.addEventListener('click', () => findPreviousMatch());
        replaceBtn.addEventListener('click', () => replaceCurrentMatch());
        replaceAllBtn.addEventListener('click', () => {
            const count = replaceAllMatches();
            setUpdateStatus(count ? `Replaced ${count} matches.` : 'No matches to replace.');
        });
        findReplaceCloseBtn.addEventListener('click', closeFindBar);
        findReplaceToggleBtn?.addEventListener('click', () => toggleFindReplaceRow());

        findOptCaseBtn.addEventListener('click', () => {
            toggleFindOption('caseSensitive');
            findInput.focus();
        });
        findOptWordBtn.addEventListener('click', () => {
            toggleFindOption('wholeWord');
            findInput.focus();
        });
        findOptRegexBtn.addEventListener('click', () => {
            toggleFindOption('regex');
            findInput.focus();
        });
        syncFindOptionButtons();

        findReplaceBar.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeFindBar();
                return;
            }

            if (event.key !== 'Enter') return;

            event.preventDefault();
            if (event.target === replaceInput || (findBarShowsReplace && event.shiftKey)) {
                replaceCurrentMatch();
                return;
            }

            if (event.shiftKey) {
                findPreviousMatch();
            } else {
                findNextMatch();
            }
        });

        function handleListEnter(event) {
            if (editor.selectionStart !== editor.selectionEnd) return false;

            const position = editor.selectionStart;
            const { start, end } = lineBoundsAt(editor.value, position);
            const line = editor.value.slice(start, end);
            const marker = listMarkerForLine(line);
            if (!marker) return false;

            event.preventDefault();

            if (marker.content.trim() === '') {
                replaceEditorRange(start, end, marker.indent, start + marker.indent.length);
                return true;
            }

            const nextMarker = nextListMarker(marker.marker);
            const insertion = `\n${marker.indent}${nextMarker}${marker.spacing}`;
            replaceEditorRange(position, position, insertion, position + insertion.length);
            return true;
        }

        function handleListIndent(event) {
            if (event.key !== 'Tab') return false;

            event.preventDefault();

            const indent = '   ';
            const value = editor.value;
            const selectionStart = editor.selectionStart;
            const selectionEnd = editor.selectionEnd;
            const firstLineStart = lineBoundsAt(value, selectionStart).start;
            const lastLineEnd = lineBoundsAt(value, Math.max(selectionStart, selectionEnd - 1)).end;
            const block = value.slice(firstLineStart, lastLineEnd);
            const lines = block.split('\n');
            let startDelta = 0;
            let endDelta = 0;

            const updatedLines = lines.map((line, index) => {
                if (event.shiftKey) {
                    const removed = line.startsWith(indent)
                        ? indent.length
                        : line.startsWith('  ')
                            ? 2
                            : line.startsWith(' ')
                                ? 1
                                : 0;
                    if (index === 0) startDelta -= Math.min(removed, selectionStart - firstLineStart);
                    endDelta -= removed;
                    return line.slice(removed);
                }

                if (!line) return line;
                if (index === 0 && selectionStart > firstLineStart) startDelta += indent.length;
                endDelta += indent.length;
                return indent + line;
            });

            const updatedBlock = updatedLines.join('\n');
            const nextSelectionStart = Math.max(firstLineStart, selectionStart + startDelta);
            const nextSelectionEnd = Math.max(nextSelectionStart, selectionEnd + endDelta);
            replaceEditorRange(firstLineStart, lastLineEnd, updatedBlock, nextSelectionStart, nextSelectionEnd);
            return true;
        }

        editor.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && handleListEnter(event)) return;
            handleListIndent(event);
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && findBarVisible) {
                event.preventDefault();
                closeFindBar();
                return;
            }

            const mod = event.metaKey || event.ctrlKey;
            const editorFocused =
                editor.hasFocus || isFindReplaceTarget(document.activeElement);

            if (mod && event.key.toLowerCase() === 'f') {
                event.preventDefault();
                openFindBar({
                    replace: event.altKey,
                    seedFromSelection: editor.hasFocus
                });
                return;
            }

            // ⌘H hides the app on macOS; Ctrl+H is Replace elsewhere.
            if (!isMacOS && mod && event.key.toLowerCase() === 'h' && editorFocused) {
                event.preventDefault();
                openFindBar({ replace: true, seedFromSelection: editor.hasFocus });
                return;
            }

            if (mod && event.key.toLowerCase() === 'g' && editorFocused && findBarVisible) {
                event.preventDefault();
                if (event.shiftKey) {
                    findPreviousMatch();
                } else {
                    findNextMatch();
                }
                return;
            }

            if (mod && event.altKey && findBarVisible) {
                // `code`, because ⌥ changes `key` on macOS. ⌥⌘C is File > Copy Path.
                const optionKey = { KeyA: 'caseSensitive', KeyW: 'wholeWord', KeyR: 'regex' }[
                    event.code
                ];
                if (optionKey) {
                    event.preventDefault();
                    toggleFindOption(optionKey);
                    findInput.focus();
                }
                return;
            }

            if (!mod) return;

            if (event.key.toLowerCase() === 'z' && editor.hasFocus) {
                event.preventDefault();
                if (event.shiftKey) {
                    redoEditor();
                } else {
                    undoEditor();
                }
            } else if (event.key.toLowerCase() === 't' && !event.shiftKey) {
                event.preventDefault();
                void openDocumentWindow({ tab: true });
            } else if (event.key.toLowerCase() === 'n' && !event.shiftKey) {
                event.preventDefault();
                void openDocumentWindow({ tab: false });
            } else if (event.key.toLowerCase() === 'o') {
                event.preventDefault();
                openFileWithDialog();
            } else if (event.key.toLowerCase() === 's') {
                event.preventDefault();
                if (event.shiftKey) {
                    void saveDocumentAs();
                } else {
                    void saveDocument();
                }
            } else if (event.shiftKey && event.key.toLowerCase() === 'c') {
                event.preventDefault();
                void copyPreviewHtml();
            } else if (event.key === '`') {
                event.preventDefault();
                toggleTerminal();
            }
        });

        window.addEventListener('resize', resizeTerminals);
        window.addEventListener('beforeunload', () => {
            flushReadingPlace();
            stopFilePoll();
            fileChangedUnlisten?.();
            terminalOutputUnlisten?.();
            sourceWatchUnlisten?.();
            invoke('unwatch_source_checkout').catch(() => {});
            invoke('terminal_kill_all').catch(() => {});
            claudeChatUnlisten?.();
            if (claudeStarted) {
                invoke('claude_chat_stop').catch(() => {});
            }
        });

        let editorScrollSyncFrame = null;
        editor.addEventListener(
            'scroll',
            () => {
                if (editorScrollSyncFrame != null) return;
                editorScrollSyncFrame = requestAnimationFrame(() => {
                    editorScrollSyncFrame = null;
                    // While a render is pending the preview's line map is stale;
                    // executePreviewRender() syncs once it lands.
                    // A jump already synced the preview to its exact target; only
                    // re-sync once the user has scrolled away from it.
                    if (performance.now() < editorJumpSettlesAt) {
                        editorScrollTopSyncedByJump = editor.scrollTop;
                    }
                    const jumpEcho = editor.scrollTop === editorScrollTopSyncedByJump;
                    if (!jumpEcho) editorScrollTopSyncedByJump = null;
                    if (
                        !jumpEcho &&
                        previewInputDebounceTimer == null &&
                        previewInputIdleHandle == null
                    ) {
                        syncPreviewScrollToEditor();
                    }
                    outlinePane.track();
                    scheduleReadingPlaceSave();
                });
            },
            { passive: true }
        );

        let previewScrollFrame = null;
        preview.addEventListener(
            'scroll',
            () => {
                if (previewScrollFrame != null) return;
                previewScrollFrame = requestAnimationFrame(() => {
                    previewScrollFrame = null;
                    outlinePane.track();
                    scheduleReadingPlaceSave();
                });
            },
            { passive: true }
        );

        async function refreshAppVersionBadge() {
            try {
                applyVersionLabel(await invoke('app_version_label'));
                return;
            } catch (_) {
                /* fall through */
            }
            try {
                const raw = await getVersion();
                if (raw && String(raw).trim()) {
                    applyVersionLabel(raw);
                    return;
                }
            } catch (_) {
                /* Vite dev / non-Tauri: keep package.json version */
            }
            applyVersionLabel(pkg.version);
        }

        async function loadInitialContent() {
            const params = new URLSearchParams(window.location.search);
            const fileParam = params.get('file');
            const fileDisplayName = params.get('name');

            if (params.has('guide')) {
                loadExampleGuide();
                return;
            }

            if (!fileParam || !isAllowedInitialFileParam(fileParam)) {
                if (await flushPendingOpenPathsFromBackend()) {
                    return;
                }
                // New tabs and windows start empty; only the first window
                // reopens the last file and offers untitled recovery.
                if (!isPrimaryWindow) {
                    syncWindowDocument();
                    void updatePreview();
                    return;
                }
                if (await openLastOpenedFile()) {
                    return;
                }

                await maybeOfferUntitledRecovery();
                syncWindowDocument();
                void updatePreview();
                return;
            }

            try {
                const response = await fetch(fileParam, { cache: 'no-store' });
                if (!response.ok) {
                    throw new Error(`Failed to load ${fileParam}`);
                }

                const text = await response.text();
                const displayName = fileDisplayName || fileParam;
                setEditorContent(text, `Editing: ${displayName}`, displayName);
                currentFilePath = null;
            } catch (_) {
                void updatePreview();
            }
        }

        async function bootstrap() {
            await refreshAppVersionBadge();
            const handoff = isMacOS && isPrimaryWindow && '__TAURI_INTERNALS__' in window;
            const resumePath = handoff ? await invoke('restart_document') : null;
            if (resumePath) {
                try {
                    await openFilePath(resumePath);
                } catch (error) {
                    setUpdateStatus('Unable to reopen the document: ' + error);
                }
            } else {
                await loadInitialContent();
            }
            if (handoff) await invoke('editor_ready', { document: currentFilePath });
            if ('requestIdleCallback' in window) {
                window.requestIdleCallback(
                    () => {
                        checkForUpdate({ background: true });
                    },
                    { timeout: 10000 }
                );
            } else {
                queueMicrotask(() => {
                    checkForUpdate({ background: true });
                });
            }
        }

        void bootstrap();

        // Look again now and then: Lumina often stays open for days.
        const updateCheckIntervalMs = 60 * 60 * 1000;
        setInterval(() => {
            if (preparedUpdateTag) return;
            void checkForUpdate({ background: true });
        }, updateCheckIntervalMs);

        window.addEventListener('blur', () => {
            flushReadingPlace();
            void flushDocumentPersistence();
        });
        window.addEventListener('focus', () => {
            syncAppMenu(undefined, { immediate: true });
        });
        // Closing a tab with unsaved changes: saved files autosave first;
        // an untitled document asks before its text is discarded.
        guardWindowClose(async () => {
            await flushDocumentPersistence();
            if (!isDocumentDirty()) return true;
            const name = currentFilePath ? basename(currentFilePath) : 'this untitled document';
            const discard = await confirmAction(
                `Close without saving ${name}? Your changes will be lost.`,
                'Close Without Saving'
            );
            if (discard) await deleteRecoveryForCurrentFile();
            return discard;
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                void flushDocumentPersistence();
            }
        });
        window.addEventListener('beforeunload', () => {
            void flushDocumentPersistence();
        });
