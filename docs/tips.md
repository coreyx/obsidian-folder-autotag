---
title: Tips & best practices
nav_order: 90
---

# Tips and Best Practices

## Common Use Cases

- **Tag a whole area of your vault** — put a rule on a top-level folder; subfolders inherit it, so
  nothing else needs configuring.
- **Layer tags** — give a subfolder its own rule. Its notes get their own tags plus every ancestor
  folder's tags.
- **Keep index notes untagged** — enable **Ignore folder notes** so a note like `Games.md` inside
  `Games` doesn't receive the folder's tags.

## Troubleshooting

### A moved note isn't tagged yet

Notes moved or dragged into a folder are tagged about a second after the move, once Obsidian has
finished updating links. Wait a moment and check again.

### Old notes in a folder weren't tagged

A rule applies to notes already in the folder only at the moment you select **Save**. Notes that were
in a folder before its rule existed are not tagged later by a reload or a plain rename. Reopen the
rule and select **Save** to tag them.

### I removed a tag from a rule but notes still have it

The plugin only ever adds tags. Editing a rule never removes a tag that was already applied; remove
it from the notes yourself.

### A note already has the tag but got it again

It shouldn't. Tags are checked against the note's frontmatter and inline `#tags`, so a tag present in
either place isn't added a second time.
