# Zen Tab Unloader

A [Sine](https://github.com/CosmoCreeper/Sine) mod for Zen Browser that adds
keyboard shortcuts for unloading tabs. Unloaded tabs stay in the tab bar (same
position, title, favicon and URL) and reload normally when you select them.

| Default shortcut | Action |
| --- | --- |
| `Alt+Shift+U` | Unload the current tab. Switches to the previously active loaded tab first. When no loaded tab is left, goes to Zen's blank empty state. |
| `Alt+Shift+O` | Unload every loaded tab except the active one. |

Both shortcuts are configurable in the mod's settings.

## Install

Requires Zen Browser with Sine, and Sine's unofficial-JS setting turned on
(`sine.allow-unsafe-js` in `about:config`). Without it the script never loads.

**From this repo:** in Zen, open Sine's settings, paste `arkeveud/zen-tab-unloader` into the install box, then
restart Zen. 
If it rejects that, use the full URL:
`https://github.com/arkeveud/zen-tab-unloader`

**Manually:**

1. `about:support` -> **Open Folder** next to *Profile Folder*.
2. Create `chrome/sine-mods/zen-tab-unloader/` and copy `theme.json`,
   `preferences.json` and `zen-tab-unloader.uc.js` into it.
3. Register the mod in `chrome/sine-mods/mods.json` by adding the contents of
   `theme.json` as an entry keyed `"zen-tab-unloader"`, plus
   `"enabled": true` and `"no-updates": true`. Keep any existing entries.
4. `about:support` -> **Clear startup cache**, then restart Zen.

## How it works

The mod calls `gBrowser.discardBrowser(tab, options)`, the primitive behind
Firefox's native "Unload Tab".

- `discardBrowser` refuses the selected tab, so the single-tab shortcut selects
  another tab first.
- Already-unloaded tabs are skipped, and an unloaded tab is never chosen as the
  tab to switch to, so repeated presses never wake a tab you just unloaded.
- Tabs are never force-discarded, so a tab with an open dialog is left alone.
- Zen's placeholder tabs and tabs in a split view are skipped.
- Pinned and essential tabs are treated like any other tab.

## Settings

Settings -> Sine -> Zen Tab Unloader, or `about:config` under
`mod.zen-tab-unloader.*`.

Shortcut syntax is modifiers joined by `+`, then one key, for example
`Alt+Shift+U` or `Accel+Shift+Comma`. Modifiers: `Accel` (Ctrl on
Windows/Linux, Cmd on macOS), `Ctrl`, `Alt`/`Option`, `Shift`, `Meta`/`Cmd`.
Keys: `A`-`Z`, `0`-`9`, `F1`-`F24`, `Space`, `Enter`, `Comma`, `Period`,
`Slash`, `Backslash`, `Semicolon`, `Quote`, `Minus`, `Equal`, `BracketLeft`,
`BracketRight`, `Backquote`, arrows, `Home`, `End`. Letters and digits match the
physical key, so keyboard layout doesn't matter. A shortcut needs at least one
of Ctrl, Alt, Meta or Accel.

Avoid `Ctrl+Alt+<letter>` on Windows layouts that use AltGr.

Other options: limit "unload all others" to the current Space, skip tabs that
are playing sound, fade unloaded tabs, and a debug log in the Browser Console
(`Ctrl+Shift+J`).

## Known limitations

- Shortcuts use their own key listener, not Zen's shortcut manager, so they
  don't appear under Zen's Keyboard Shortcuts page. If one clashes with a Zen
  shortcut, change it in the mod's settings.
- Some Zen-specific details (placeholder tab attributes, Space ids, the blank
  state) rely on Zen's internal code, which can change between releases. If
  something breaks after a Zen update, open an issue with the debug log.

## License

MIT
