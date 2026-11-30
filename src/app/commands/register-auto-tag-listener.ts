import { TFile } from 'obsidian'
import type { FolderAutotagPlugin } from '../plugin'
import { applyFolderTags } from '../services/auto-tag.service'

/** The vault-relative path of the folder containing `path`, or '' for the vault root. */
export const getParentPath = (path: string): string => {
    const idx = path.lastIndexOf('/')
    return idx === -1 ? '' : path.slice(0, idx)
}

/**
 * How long a moved note must be quiet (no further `metadataCache` `changed`
 * event) before it is tagged. Obsidian rewrites a moved note's relative links
 * shortly after the move, using positions its cache recorded *before* any
 * tags went in; writing tags first shifts the frontmatter and those rewrites
 * then land at stale offsets, overwriting the closing `---` and splicing
 * links into each other. Waiting out the rewrite avoids the race.
 */
export const MOVE_SETTLE_MS = 1000

/**
 * Tags a note per its folder's rule the moment it's added there — either by
 * being newly created, or by being moved/dragged in from elsewhere.
 *
 * - `create` (gated behind `onLayoutReady`, so it never fires for files
 *   already in the vault at load time — see "Startup event ordering" in
 *   `spec/design.md`) marks a new markdown file pending; `metadataCache`'s
 *   `changed` event resolves it once Obsidian has indexed the file's content.
 *   `resolve`/`resolved` are a backstop for any path still pending.
 * - `rename` handles a markdown file that moved into a different folder (a
 *   plain in-place rename is ignored, so a note predating its folder's rule is
 *   never retroactively tagged). Obsidian never fires `create` for a move, and
 *   `changed` is documented to never fire for a rename itself. A moved note is
 *   deliberately NOT tagged right away: it goes into `settling` and is tagged
 *   only after `MOVE_SETTLE_MS` of quiet, the timer restarting on every
 *   `changed` event for the path (Obsidian's own link rewrite produces one).
 *   `resolve`/`resolved` ignore settling paths because they can fire before
 *   the link rewrite has finished. `processFrontMatter` reads the file fresh,
 *   so once the write comes after the rewrite nothing else is needed.
 */
export function registerAutoTagListener(plugin: FolderAutotagPlugin): void {
    const pending = new Set<string>()
    /** Moved notes awaiting a quiet period, keyed by current path. */
    const settling = new Map<string, number>()
    plugin.register(() => {
        pending.clear()
        for (const handle of settling.values()) {
            window.clearTimeout(handle)
        }
        settling.clear()
    })

    /** Applies tags if `file`'s cache is resolved, and un-marks it pending either way. */
    const tryApply = (file: TFile): void => {
        const cache = plugin.app.metadataCache.getFileCache(file)
        if (cache === null) {
            return
        }
        pending.delete(file.path)
        void applyFolderTags(
            plugin.app,
            file,
            cache,
            plugin.settings.folderTagRules,
            plugin.settings.folderIgnoreFolderNotes
        )
    }

    /** (Re)starts the quiet-period timer for a moved note at `path`. */
    const scheduleSettledApply = (path: string): void => {
        const existing = settling.get(path)
        if (existing !== undefined) {
            window.clearTimeout(existing)
        }
        const handle = window.setTimeout(() => {
            settling.delete(path)
            // Re-resolve by path: the note may have been moved again or deleted meanwhile.
            const file = plugin.app.vault.getFileByPath(path)
            if (file === null) {
                return
            }
            const cache = plugin.app.metadataCache.getFileCache(file)
            if (cache === null) {
                return
            }
            void applyFolderTags(
                plugin.app,
                file,
                cache,
                plugin.settings.folderTagRules,
                plugin.settings.folderIgnoreFolderNotes
            )
        }, MOVE_SETTLE_MS)
        settling.set(path, handle)
    }

    plugin.app.workspace.onLayoutReady(() => {
        plugin.registerEvent(
            plugin.app.vault.on('create', (file) => {
                if (file instanceof TFile && file.extension === 'md') {
                    pending.add(file.path)
                }
            })
        )
        plugin.registerEvent(
            plugin.app.metadataCache.on('changed', (file) => {
                if (settling.has(file.path)) {
                    scheduleSettledApply(file.path)
                } else if (pending.has(file.path)) {
                    tryApply(file)
                }
            })
        )
    })

    plugin.registerEvent(
        plugin.app.vault.on('rename', (file, oldPath) => {
            if (!(file instanceof TFile) || file.extension !== 'md') {
                return
            }
            // A note moved again before settling: drop the timer under its old path.
            const stale = settling.get(oldPath)
            if (stale !== undefined) {
                window.clearTimeout(stale)
                settling.delete(oldPath)
            }
            if (getParentPath(oldPath) === getParentPath(file.path) && stale === undefined) {
                return // renamed in place, not moved between folders
            }
            scheduleSettledApply(file.path)
        })
    )

    plugin.registerEvent(
        plugin.app.metadataCache.on('resolve', (file) => {
            if (pending.has(file.path) && !settling.has(file.path)) {
                tryApply(file)
            }
        })
    )
    plugin.registerEvent(
        plugin.app.metadataCache.on('resolved', () => {
            for (const path of pending) {
                const file = plugin.app.vault.getFileByPath(path)
                if (file !== null && !settling.has(path)) {
                    tryApply(file)
                }
            }
        })
    )
}
