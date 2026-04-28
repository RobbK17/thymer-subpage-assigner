# Bulk Sub-page Assigner

**Version:** 1.0.0

A [Thymer](https://thymer.com) app plugin that opens a native panel for bulk-assigning sub-pages to a parent note. Pick a parent, search/filter the candidate children in the same collection, check what you want, and Apply.

Uses Thymer's built-in sub-page hierarchy (`record.setSubPageOf(parentGuid)` and `record.getSubPageOf()`), so changes round-trip with the rest of the app.

## Files

- `plugin.json` — plugin manifest (name, icon, sidebar/command-palette/status-bar visibility).
- `plugin.js` — single-class implementation (`class Plugin extends AppPlugin`).

## Features

- **Workspace-wide entry points** — sidebar item, command palette entry, and status bar item all open the same panel.
- **Native panel UI** — registered via `registerCustomPanelType` and opened with `createPanel` + `navigateToCustomType`, matching the pattern used in `thymer-tagrename`.
- **Parent picker** — type-to-search across every collection that has Sub-pages enabled. The suggestions list is portaled to `document.body` (`position: fixed`) so it can't be clipped by the panel chrome.
- **Children list** — filterable checkbox table of candidates in the parent's collection only (sub-pages are within-collection by design).
- **Status hints per row**:
  - already a child of the chosen parent
  - already a child of a different note (warning color)
  - "assign parent" with a small "go" icon when checked and not yet a child
  - "unassign parent" with a triangle when checked and already a child
- **Apply** — on click:
  - For checked rows already under the chosen parent → `setSubPageOf(null)` (unassign).
  - For checked rows not under the chosen parent → `setSubPageOf(parentGuid)` (assign / reparent).
  - Unchecked rows are never touched.
- **Keyboard** — `Cmd/Ctrl+Enter` triggers Apply when enabled. Arrow keys + Enter pick a parent from the suggestions list.

## Install

### From the in-app Edit Code dialog

1. Open Thymer's plugin Edit Code dialog.
2. Paste the contents of `plugin.js` (the `class Plugin extends AppPlugin { ... }` block).
3. Save and reload.

### As an SDK plugin (hot-reload dev loop)

1. Place `plugin.json` and `plugin.js` in your plugin folder.
2. Uncomment the `export` line at the top of `plugin.js` if your build needs it (see the comment block at the top of the file).
3. Run your usual SDK dev/build flow.

## Usage

1. Click **Assign sub-pages** in the sidebar (or run **Assign sub-pages…** from the command palette).
2. **Pick a parent** — type to filter all notes from every Sub-pages-enabled collection. Use arrow keys + Enter or click a suggestion.
3. **Check children** — only checked rows are touched on Apply.
   - To assign or reparent a note, check it.
   - To unassign a note that is already a child of this parent, check it (the row label changes to "unassign parent").
4. Click **Apply**. Errors (cycles, sub-pages disabled, etc.) are reported in the status line and logged to the console.

## Notes

- Sub-pages are within-collection only. Notes from other collections aren't shown as candidates.
- Rejected `setSubPageOf` calls (e.g. would create a cycle) are reported in the status line as "Done with errors" with details in the console.
- Closing the panel before Apply discards all pending checks — nothing is changed until Apply runs.

## Configuration

`plugin.json` controls where the entry points appear:

- `show_sidebar_items: true`
- `show_cmdpal_items: true`
- `show_statusbar_items: true`

Set any of these to `false` to hide that surface.
