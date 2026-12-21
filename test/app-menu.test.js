import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { unavailableCommands } from "../src/commandAvailability.ts";
import { SHORTCUT_GROUPS, formatShortcut, paneShortcut } from "../src/keyboardShortcuts.ts";

const rust = fs.readFileSync("src-tauri/src/lib.rs", "utf8");
const main = fs.readFileSync("src/main.js", "utf8");
const menu = rust.slice(rust.indexOf("fn build_app_menu"), rust.indexOf("fn emit_lumina_menu_command"));

test("menu shortcuts are unique and all listed in Keyboard Shortcuts", () => {
  const inMenu = [...menu.matchAll(/Some\("(CmdOrCtrl\+[^"]+)"\)/g)].map((match) => match[1]);
  const listed = SHORTCUT_GROUPS.flatMap((group) => group.shortcuts.map(([keys]) => keys));
  assert.equal(new Set(inMenu).size, inMenu.length);
  assert.deepEqual([...inMenu].sort(), [...listed].sort());
});

test("shortcuts use each platform's notation", () => {
  assert.equal(formatShortcut("CmdOrCtrl+Shift+S", true), "⇧⌘S");
  assert.equal(formatShortcut("CmdOrCtrl+Alt+F", true), "⌥⌘F");
  assert.equal(formatShortcut("CmdOrCtrl+Alt+F", false), "Ctrl+Alt+F");
});

test("every menu command is forwarded by the backend and handled by the webview", () => {
  const ids = new Map([...rust.matchAll(/const (MENU_\w+): &str = "([^"]+)";/g)].map((m) => [m[1], m[2]]));
  const forwarded = rust.slice(rust.indexOf("fn is_lumina_menu_id"), rust.indexOf("fn shell_quote"));
  const notCommands = new Set(["MENU_WINDOW", "MENU_HELP", "MENU_NO_RECENT_FILES"]);
  for (const [name, id] of ids) {
    if (notCommands.has(name)) continue;
    assert.match(forwarded, new RegExp(`\\b${name}\\b`), `${name} is not forwarded`);
    assert.ok(main.includes(`'${id}'`), `${id} is not handled`);
  }
});

test("Lumina Help does not replace the open document", () => {
  assert.match(main, /case 'lumina_open_example_guide':\s*openExampleGuide\(\)/);
  assert.match(main, /openGuideWindow\(\)/);
  assert.match(rust, /document_windows::open_guide_window/);
});

test("⌘H is left to macOS and the app menu offers Hide", () => {
  assert.match(main, /!isMacOS && mod && event\.key\.toLowerCase\(\) === 'h'/);
  assert.match(menu, /\.hide\(\)\s*\.hide_others\(\)\s*\.show_all\(\)/);
});

test("only the first window starts with the guide; new tabs start empty", () => {
  assert.match(main, /const initialValue = isPrimaryWindow \? exampleMarkdown : ''/);
});

const everything = {
  hasPath: true, hasText: true, hasSelection: true, hasHeadings: true, canUndo: true,
  canRedo: true, canReopenLast: true, hasRecentFiles: true, hasAssistantFile: true,
};

test("commands are grayed out only while they can do nothing", () => {
  assert.deepEqual(unavailableCommands(everything), []);
  assert.deepEqual(unavailableCommands({ ...everything, hasPath: false }), ["lumina_revert", "lumina_copy_path"]);
  assert.deepEqual(unavailableCommands({ ...everything, hasSelection: false }), [
    "lumina_ai_context",
    "lumina_ai_apply_clipboard",
  ]);
  const nothing = Object.fromEntries(Object.keys(everything).map((key) => [key, false]));
  for (const id of unavailableCommands(nothing)) {
    assert.ok(rust.includes(`"${id}"`), `${id} is not a menu command`);
  }
});

test("toolbar panes follow the View menu's order", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const view = SHORTCUT_GROUPS.find((group) => group.title === "View").shortcuts.map(([, name]) => name);
  const buttons = [...html.matchAll(/id="toggle-(outline|source|files|git|terminal|ai)-btn"/g)].map((m) => m[1]);
  assert.deepEqual(buttons, view.map((name) => (name === "Assistant" ? "ai" : name.toLowerCase())));
  const inMenu = [...menu.matchAll(/MENU_TOGGLE_\w+,\s*"(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(inMenu, view);
  assert.equal(paneShortcut("Files", true), "⌥⌘3");
});

test("Reopen Last File does not load over the open document", () => {
  assert.match(main, /case 'lumina_open_last_file':\s*void reopenLastFile\(\)/);
  assert.match(main, /async function reopenLastFile\(\) \{[\s\S]*?await openDocument\(path\)/);
});
