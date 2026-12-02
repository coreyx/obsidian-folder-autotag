# Walkthrough: Defer tagging of moved notes

Moved notes are now tagged only after a 1 s quiet period instead of immediately. This stops the plugin's tag write from racing Obsidian's own link rewrite, which was corrupting notes when a folder was dragged into a tagged folder.

## What Was Implemented

### 1. Auto-tag listener
- **`src/app/commands/register-auto-tag-listener.ts`**: `rename` into a different folder now starts a per-path timer (`MOVE_SETTLE_MS` = 1000) held in a `settling` map. Each `metadataCache` `changed` event for that path restarts it. When it fires, the file is re-resolved by path (skipped if deleted) and `applyFolderTags` runs only if its cache is available. `resolve`/`resolved` skip settling paths. Unload clears every timer. A second move before settling cancels the old path's timer.
- **`register-auto-tag-listener.spec.ts`**: 9 new specs with a manual timer queue (no real waiting).

### 2. Documentation
- `documentation/Business Rules.md`, `documentation/Architecture.md`, `documentation/history/2026-11-30.md`, plus `README.md` and `docs/usage.md` (moved notes are tagged about a second after the move).

## Verification & Test Results

### Automated Tests
Under bun 1.4.0 (the project's pinned version):
- Move does not write immediately, writes after the settle period: **Passed**
- `changed` event restarts the timer; exactly one write: **Passed**
- `resolve`/`resolved` do not apply early to a settling path: **Passed**
- In-place and non-markdown renames ignored: **Passed**
- Second move before settling applies once, to the new path: **Passed**
- Deleted file at fire time: no write: **Passed**
- Unload clears timers: **Passed**
- `bun run tsc`, `bun run lint` (0 warnings), `bun run rules:check`: **Passed**. `bun run test`: 119 pass, 0 fail.

### Regression Testing
The full existing suite ran as part of the 119 tests. Under bun 1.3.14, 12 `scripts/build.spec.ts` tests fail with or without this change; 1.4.0 is required.

`bun run build` initially **failed** with `ENOENT src\assets`, unrelated to this change. Fixed separately by making `copyAssets` skip a missing directory (`7a51dc8`). CI also failed the dependency audit on newer advisories; fixed by upgrading overrides (`4a88d73`).

## Manual Verification
Done on release 0.1.0 installed through BRAT: a folder of three notes (a folder note and two notes linking each other and out of the folder) plus an inbound note was dragged into a nested folder with a tag rule. All notes got their tags with frontmatter closed, outgoing links were rewritten correctly, inbound links pointed to the new location, and nothing else changed. Installed `main.js` and `styles.css` matched the release assets byte for byte.

## Follow-ups
- The 1 s delay is a fixed constant, not a setting.
- If the cache is still null when the timer fires, the note is skipped without a retry.
- `bun run release` could not execute `scripts/release.sh` on Windows (fixed separately in `package.json`).
