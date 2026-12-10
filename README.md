# ReList

Grab the six dots to drag a task list item (`- [ ]`) anywhere in the note. It works the same on desktop and on mobile.

[![Donate with PayPal](https://img.shields.io/badge/Donate-PayPal-00457C?logo=paypal)](https://www.paypal.com/donate/?hosted_button_id=NFFEPLZ8PU7RA)
[![GitHub stars](https://img.shields.io/github/stars/ofekp/obsidian-relist?style=social)](https://github.com/ofekp/obsidian-relist/stargazers)

> :coffee: ReList is free and maintained in my spare time. If it saves you some fiddling with your lists, you can [buy me a coffee](https://www.paypal.com/donate/?hosted_button_id=NFFEPLZ8PU7RA). Any amount is appreciated.
> Not in a position to donate? A :star: helps other people find the project, and that helps a lot too!

## How to use

- **Desktop:** point at a task and six dots appear to the left of its checkbox. Drag them.
- **Phone and tablet:** the six dots are always shown. Touch them and drag.

A line shows where the item will land. Let go to drop it there.

- The item moves with its sub-items.
- Every line keeps its indentation.
- Dragging near the top or bottom of the note scrolls it.
- Escape cancels a drag (desktop).
- One undo puts the item back.

If you drop an indented item where there's no list item above it to belong to, it still moves, but Obsidian may show it as plain text rather than as a checkbox.

ReList works in Live Preview and Source mode. It doesn't work in Reading view.

### Which lines get the six dots

Task lines: after any indentation, `-`, `*`, `+`, `1.` or `1)`, then a checkbox such as `[ ]`, `[x]` or `[/]`.

## Install

**From Obsidian:** Settings → Community plugins → Browse, search for **ReList**, then Install and Enable.

**Before it's in the community list**, install it with [BRAT](https://github.com/TfTHacker/obsidian42-brat):

1. Install and enable **BRAT** from the community plugins.
2. Settings → BRAT → **Add beta plugin**.
3. Enter `ofekp/obsidian-relist` and choose **Add plugin**.
4. Enable **ReList** in Settings → Community plugins.

**By hand:** download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/ofekp/obsidian-relist/releases/latest). Put them in `<vault>/.obsidian/plugins/relist/`, then enable **ReList** in Settings → Community plugins.

## Adjust the look

The handle's size and position are CSS variables, so a [CSS snippet](https://help.obsidian.md/snippets) can change them:

```css
body {
  --relist-handle-width: 16px;  /* also the area that takes the pointer */
  --relist-handle-gap: 2px;     /* space between the handle and the checkbox */
  --relist-icon-size: 14px;
}
body.is-mobile {
  --relist-handle-width: 24px;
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

[MIT](LICENSE)
