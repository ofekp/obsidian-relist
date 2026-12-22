# ReList

**🖥️ Desktop and 📱 mobile: grab the six dots to drag a task anywhere in your Obsidian note.**

[![Obsidian plugin](https://img.shields.io/badge/Obsidian_plugin-7C3AED?logo=obsidian&logoColor=white)](https://obsidian.md)
![Windows](https://img.shields.io/badge/Windows-0078D4?logo=data:image/svg%2bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZmlsbD0id2hpdGUiIGQ9Ik0wIDBoMTF2MTFIMHpNMTMgMGgxMXYxMUgxM3pNMCAxM2gxMXYxMUgwek0xMyAxM2gxMXYxMUgxM3oiLz48L3N2Zz4=)
![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-FCC624?logo=linux&logoColor=black)
![Android](https://img.shields.io/badge/Android-3DDC84?logo=android&logoColor=white)
![iOS](https://img.shields.io/badge/iOS-000000?logo=apple&logoColor=white)

One plugin, the same on every device. Works with tasks such as `- [ ]`, `* [x]` and `1. [/]`, and with any list item if you turn that on.

![Dragging tasks in a list by their six dots, and sideways to indent them](docs/demo-1.2.gif)

[![Donate with PayPal](https://img.shields.io/badge/Donate-PayPal-00457C?logo=paypal)](https://www.paypal.com/donate/?hosted_button_id=NFFEPLZ8PU7RA)
[![GitHub stars](https://img.shields.io/github/stars/ofekp/obsidian-relist?style=social)](https://github.com/ofekp/obsidian-relist/stargazers)

> :coffee: ReList is free and maintained in my spare time. If it saves you some fiddling with your lists, you can [buy me a coffee](https://www.paypal.com/donate/?hosted_button_id=NFFEPLZ8PU7RA). Any amount is appreciated.
> Not in a position to donate? A :star: helps other people find the project, and that helps a lot too!

## What's new in 1.2

- **Drag sideways to indent.** While dragging, move right to indent the item one level or left to outdent it. The drop line shifts to show the new indentation before you let go. On by default.
- **Show the item while dragging.** A faint copy of the item follows the pointer or your finger. Off by default; turn it on in Settings → ReList.

## How to use

- **Desktop:** point at a task and six dots appear to the left of its checkbox. Drag them.
- **Phone and tablet:** the six dots are always shown. Touch them and drag.

A line shows where the item will land. Let go to drop it there.

- The item moves with its sub-items.
- Every line keeps its indentation, unless you drag sideways.
- Drag right as you go to indent the item one level, or left to outdent it. The drop line moves right or left to show the new indentation before you let go. Drag sideways without moving up or down to indent the item where it is.
- An item can be indented only under a list item above it. Where there is none, such as at the top of a list, dragging right does nothing.
- Dragging near the top or bottom of the note scrolls it.
- Escape cancels a drag (desktop).
- One undo puts the item back.

If you drop an indented item where there's no list item above it to belong to, it still moves, but Obsidian may show it as plain text rather than as a checkbox.

ReList works in Live Preview and Source mode. It doesn't work in Reading view.

### Which lines get the six dots

Tasks that are open, done or in progress: `[ ]`, `[x]` or `[/]`, after a bullet (`-`, `*`, `+`) or a number (`1.`, `1)`), at any indentation. For example `- [ ]`, `* [x]` or `1. [/]`.

To drag other list items too, turn on **Every list item** in Settings → ReList. Then every bulleted and numbered list item gets the six dots, with or without a checkbox, whatever is in the box.

### Settings

| Setting | Default | What it does |
|---|---|---|
| Every list item | Off | Six dots on every list item, not only tasks. |
| Drag sideways to indent | On | Dragging right or left indents or outdents the item one level. |
| Show the item while dragging | Off | A faint copy of the item follows the pointer or your finger. |

## Install

In Obsidian, open Settings → Community plugins → Browse, search for **ReList**, then choose Install and Enable.

## Adjust the look

The handle's size and position are CSS variables, so a [CSS snippet](https://help.obsidian.md/snippets) can change them:

```css
body {
  --relist-handle-width: 16px;  /* also the area that takes the pointer */
  --relist-handle-gap: 9px;     /* space between the handle and the checkbox, where the fold arrow sits */
  --relist-icon-size: 14px;
  --relist-handle-offset-y: 2px; /* moves the dots down */
}
body.is-mobile {
  --relist-handle-width: 20px;
  --relist-handle-gap: 3px;
  --relist-icon-size: 16px;
}
```

## Develop

```sh
npm install
npm test
npm run build   # writes main.js
```

Copy `main.js`, `manifest.json` and `styles.css` into a test vault's `.obsidian/plugins/relist/`, then reload the plugin.

| Path | What it is |
|---|---|
| `src/main.js` | The plugin class. Adds the editor extension. |
| `src/drag-extension.js` | The CodeMirror 6 extension: the handles, the drag, the drop line. |
| `src/list-lines.js` | Text logic with no Obsidian in it: which lines are tasks, what a drag moves, and the edit that moves it. |
| `tests/` | Jest tests for `list-lines.js`. |

### Release

```sh
npm version 1.0.1   # updates package.json, manifest.json and versions.json, commits, and tags 1.0.1
git push --follow-tags
```

The tag starts a GitHub Actions run that tests, builds and publishes the release.

## Support the project

Found a bug, or a case where dragging does the wrong thing? [Open an issue](https://github.com/ofekp/obsidian-relist/issues). You're also welcome to send a PR, [donate](https://www.paypal.com/donate/?hosted_button_id=NFFEPLZ8PU7RA), or give the project a :star:.

## License

ReList is free for personal and non-commercial use, under the [PolyForm Noncommercial License 1.0.0](LICENSE).

- **You may:** use it for yourself, for study or hobbies, or at a non-profit organization such as a charity, school or government body. You may also change it and share it for those purposes.
- **You may not:** use it commercially, for example for work at a for-profit company, or sell it or include it in something that is sold.
- **When you share it or something based on it:** include the license and this notice:

> Required Notice: Copyright (c) 2026 Ofek Pearl (https://github.com/ofekp/obsidian-relist)
