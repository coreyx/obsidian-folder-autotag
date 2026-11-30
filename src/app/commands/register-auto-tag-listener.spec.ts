import { describe, expect, mock, test } from 'bun:test'
import { TFile } from 'obsidian'
import { getParentPath, MOVE_SETTLE_MS } from './register-auto-tag-listener'

describe('getParentPath', () => {
    test('returns the folder path for a nested file', () => {
        expect(getParentPath('Projects/Work/note.md')).toBe('Projects/Work')
    })

    test('returns an empty string for a vault-root file', () => {
        expect(getParentPath('note.md')).toBe('')
    })

    test('returns the immediate parent for a one-level-deep file', () => {
        expect(getParentPath('Projects/note.md')).toBe('Projects')
    })
})

/**
 * Behavioural specs for the move-settle flow. A fake plugin captures the
 * registered event handlers, and `window` timers are replaced by a manual
 * queue so time only advances when a test says so.
 */
describe('registerAutoTagListener (moves)', () => {
    type Handler = (...args: unknown[]) => void
    interface Harness {
        fire: (event: string, ...args: unknown[]) => void
        advance: (ms: number) => void
        unload: () => void
        files: Map<string, TFile>
        applied: string[]
        moveFile: (oldPath: string, newPath: string) => TFile
    }

    const makeFile = (path: string): TFile => {
        const file = new TFile() as TFile & { path: string; extension: string }
        file.path = path
        file.extension = path.endsWith('.md') ? 'md' : 'png'
        return file
    }

    const setup = async (): Promise<Harness> => {
        const applied: string[] = []
        void mock.module('../services/auto-tag.service', () => ({
            applyFolderTags: (_app: unknown, file: TFile): Promise<void> => {
                applied.push(file.path)
                return Promise.resolve()
            }
        }))
        const { registerAutoTagListener } = await import('./register-auto-tag-listener')

        const handlers = new Map<string, Handler[]>()
        const on = (event: string, cb: Handler): string => {
            handlers.set(event, [...(handlers.get(event) ?? []), cb])
            return event
        }
        const files = new Map<string, TFile>()
        const unloaders: (() => void)[] = []

        let now = 0
        let nextId = 1
        const timers = new Map<number, { at: number; cb: () => void }>()
        const fakeWindow = {
            setTimeout: (cb: () => void, ms: number): number => {
                const id = nextId++
                timers.set(id, { at: now + ms, cb })
                return id
            },
            clearTimeout: (id: number): void => {
                timers.delete(id)
            }
        }
        ;(globalThis as { window?: unknown }).window = fakeWindow

        const plugin = {
            app: {
                workspace: { onLayoutReady: (cb: () => void) => cb() },
                vault: { on, getFileByPath: (p: string) => files.get(p) ?? null },
                metadataCache: { on, getFileCache: () => ({}) },
                fileManager: {}
            },
            settings: { folderTagRules: {}, folderIgnoreFolderNotes: {} },
            register: (fn: () => void) => unloaders.push(fn),
            registerEvent: () => undefined
        }
        registerAutoTagListener(plugin as never)

        return {
            fire: (event, ...args) => {
                for (const cb of handlers.get(event) ?? []) {
                    cb(...args)
                }
            },
            advance: (ms) => {
                now += ms
                for (const [id, t] of [...timers]) {
                    if (t.at <= now) {
                        timers.delete(id)
                        t.cb()
                    }
                }
            },
            unload: () => unloaders.forEach((fn) => fn()),
            files,
            applied,
            moveFile: (oldPath, newPath) => {
                files.delete(oldPath)
                const file = makeFile(newPath)
                files.set(newPath, file)
                return file
            }
        }
    }

    test('a move does not write immediately, only after the settle period', async () => {
        const h = await setup()
        const file = h.moveFile('A/n.md', 'B/n.md')
        h.fire('rename', file, 'A/n.md')
        expect(h.applied).toEqual([])
        h.advance(MOVE_SETTLE_MS - 1)
        expect(h.applied).toEqual([])
        h.advance(1)
        expect(h.applied).toEqual(['B/n.md'])
    })

    test('a changed event restarts the timer', async () => {
        const h = await setup()
        const file = h.moveFile('A/n.md', 'B/n.md')
        h.fire('rename', file, 'A/n.md')
        h.advance(MOVE_SETTLE_MS - 100)
        h.fire('changed', file)
        h.advance(MOVE_SETTLE_MS - 100)
        expect(h.applied).toEqual([])
        h.advance(100)
        expect(h.applied).toEqual(['B/n.md'])
    })

    test('writes exactly once even with repeated events', async () => {
        const h = await setup()
        const file = h.moveFile('A/n.md', 'B/n.md')
        h.fire('rename', file, 'A/n.md')
        h.fire('changed', file)
        h.advance(MOVE_SETTLE_MS * 3)
        expect(h.applied).toEqual(['B/n.md'])
    })

    test('resolve and resolved do not apply early to a settling path', async () => {
        const h = await setup()
        const file = h.moveFile('A/n.md', 'B/n.md')
        h.fire('rename', file, 'A/n.md')
        h.fire('resolve', file)
        h.fire('resolved')
        expect(h.applied).toEqual([])
    })

    test('an in-place rename is ignored', async () => {
        const h = await setup()
        const file = h.moveFile('A/n.md', 'A/m.md')
        h.fire('rename', file, 'A/n.md')
        h.advance(MOVE_SETTLE_MS * 2)
        expect(h.applied).toEqual([])
    })

    test('a non-markdown move is ignored', async () => {
        const h = await setup()
        const file = h.moveFile('A/n.png', 'B/n.png')
        h.fire('rename', file, 'A/n.png')
        h.advance(MOVE_SETTLE_MS * 2)
        expect(h.applied).toEqual([])
    })

    test('a second move before settling applies once, to the new path', async () => {
        const h = await setup()
        const first = h.moveFile('A/n.md', 'B/n.md')
        h.fire('rename', first, 'A/n.md')
        const second = h.moveFile('B/n.md', 'C/n.md')
        h.fire('rename', second, 'B/n.md')
        h.advance(MOVE_SETTLE_MS)
        expect(h.applied).toEqual(['C/n.md'])
    })

    test('a file deleted before the timer fires causes no write', async () => {
        const h = await setup()
        const file = h.moveFile('A/n.md', 'B/n.md')
        h.fire('rename', file, 'A/n.md')
        h.files.delete('B/n.md')
        h.advance(MOVE_SETTLE_MS)
        expect(h.applied).toEqual([])
    })

    test('unload clears pending timers', async () => {
        const h = await setup()
        const file = h.moveFile('A/n.md', 'B/n.md')
        h.fire('rename', file, 'A/n.md')
        h.unload()
        h.advance(MOVE_SETTLE_MS * 2)
        expect(h.applied).toEqual([])
    })
})
