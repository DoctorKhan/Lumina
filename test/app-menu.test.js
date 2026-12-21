import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { SHORTCUT_GROUPS, formatShortcut } from "../src/keyboardShortcuts.ts";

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
