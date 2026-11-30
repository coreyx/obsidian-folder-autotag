---
status: approved
---

# Defer tagging of moved notes until Obsidian finishes link updates

When a folder is dragged into a tagged folder, the `rename` handler writes tags immediately, while Obsidian is still rewriting the moved notes' relative links using metadata-cache positions recorded before the tags went in. The rewrites land early, overwrite the frontmatter's closing `---` and splice links into other links. Moved notes will instead be tagged only after they have been quiet for a short settle period.

**Related documents**
- [Business Rules](../../documentation/Business%20Rules.md)
- [Architecture](../../documentation/Architecture.md)

## User Review Required

> [!IMPORTANT]
> Behavior change: a moved note is now tagged about 1 s after the move (and after its last `metadataCache` `changed` event), not immediately. The `resolve`/`resolved` events no longer apply tags to moved notes. Newly created notes are unchanged.

> [!NOTE]
> Folder renames are unaffected: `handleFolderRenamed` only updates rules in settings and writes no note frontmatter. The only bulk tagging is the modal's Save, which is user-initiated and not tied to a move.

> [!NOTE]
> The settle delay is a fixed constant (`MOVE_SETTLE_MS = 1000`), not a setting.

## Open Questions

None at this time.

## Proposed Changes

### Auto-tag listener

#### [MODIFY] `src/app/commands/register-auto-tag-listener.ts`
- [x] **TASK-1:** Add exported constant `MOVE_SETTLE_MS = 1000` and a `settling: Map<string, number>` of path to `window.setTimeout` handle. Clear every timer on unload via `plugin.register`.
- [x] **TASK-2:** Add `scheduleSettledApply(file)`: clears any existing timer for `file.path`, then sets a new timer. When it fires, delete the map entry, re-resolve the file with `vault.getFileByPath(path)` (skip if null), read `getFileCache`, and call `applyFolderTags` only if the cache is non-null.
- [x] **TASK-3:** In the `rename` handler, replace `pending.add` + `tryApply` with `settling`-based scheduling. Moves between folders only; in-place renames stay ignored. If the file was already settling under its old path, cancel that timer and key the new path.
- [x] **TASK-4:** In the `metadataCache` `changed` handler (registered inside `onLayoutReady`), restart the timer when `settling.has(file.path)`, in addition to the existing `pending` check.
- [x] **TASK-5:** Make the `resolve` and `resolved` handlers skip paths in `settling`. Renamed paths no longer enter `pending`, so these handlers now only serve the `create` path.
- [x] **TASK-6:** Rewrite the header doc comment: moves are deferred until quiet, with the reason (Obsidian's post-move link rewrite uses stale cache offsets). Remove the now-wrong description of `resolve`/`resolved` as the rename path.

#### [MODIFY] `src/app/commands/register-auto-tag-listener.spec.ts`
- [x] **TASK-7:** Using fake timers, add specs covering:
  1. A move does not write immediately.
  2. A `changed` event restarts the timer.
  3. Exactly one write happens after the quiet period.
  4. `resolve` and `resolved` do not apply early to a settling path.
  5. An in-place rename is still ignored.
  6. A second move of the same note before settling applies once, to the new path.
  7. A deleted file at fire time causes no write.
  8. Unload clears pending timers.
- [x] **TASK-8:** Update existing rename specs that expect an immediate or `resolve`-driven apply to the new timer-driven flow.

### Documentation

#### [MODIFY] `documentation/Business Rules.md`
- [x] **TASK-9:** Add a rule: a moved note is tagged only after about 1 s of quiet following the move (timer restarted by each `metadataCache` `changed` event), so the write never races Obsidian's link updates.

#### [MODIFY] `documentation/Architecture.md`
- [x] **TASK-10:** Update the move-flow diagram and the paragraph describing the rename path (`rename` leads to settle timer, `changed` restarts it, apply on quiet). `resolve`/`resolved` serve `create` only.

#### [NEW] `documentation/history/2026-11-30.md`
- [x] **TASK-11:** Record the bug, root cause, decision (settle timer, fixed 1 s), files changed, verification results, and the open item that the drag test needs a live vault.

#### [MODIFY] `CHANGELOG.md`
- [ ] **TASK-12:** Add a fix entry only if the file uses an Unreleased section. Release tooling regenerates it from commits, so otherwise leave it alone.

## Verification Plan

### Automated Tests
Per `AGENTS.md`, tests are `.spec.ts` files next to the code (not `scratch/` scripts), run with `bun run test`. The specs in TASK-7 and TASK-8 verify items 1-8 above. Also run `bun run tsc`, `bun run lint`, `bun run build` and `bun run rules:check`. All must pass with zero warnings.

### Manual Verification
Cannot be self-verified: needs a live vault.
1. Create a folder with two notes. Each has a description, a link out of the folder, and a link to the other note. Add a third note elsewhere that links into the folder.
2. Configure a tag rule on a destination folder. Drag the folder into it.
3. Within a few seconds, confirm that every moved note has the tags, every link still points to the same note, and every frontmatter block still closes with `---`.
4. Repeat with a folder note present, and again with the plugin disabled, to compare.
5. Move a single note into the tagged folder and confirm it is tagged after about 1 s.
