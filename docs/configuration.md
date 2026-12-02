---
title: Configuration
nav_order: 3
---

# Configuration

Folder Autotag is configured per folder, not in the main settings pane. See [Usage](usage) for how
to set, edit and remove a folder's rule.

## Per-folder options

Right-click a folder and select **Set Auto-Tag** to open the dialog.

| Option              | Type                     | Default  | Description                                                                                                                |
| ------------------- | ------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------- |
| Tags                | comma- or line-separated | none     | Tags added to every note in the folder and its subfolders. A leading `#` is optional. Clearing the field removes the rule. |
| Ignore folder notes | checkbox                 | disabled | Skip notes whose name (without the extension) matches the folder's name, e.g. `Games.md` inside `Games`.                   |

## Plugin settings

**Settings → Folder Autotag** has an **Enabled** toggle that turns the plugin's features on or off.

## Where rules are stored

Rules are saved in the plugin's `data.json` inside your vault's `.obsidian/plugins/` folder, keyed by
folder path. They follow a folder when you rename or move it, and are dropped when you delete it.
