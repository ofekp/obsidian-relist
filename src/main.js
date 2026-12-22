'use strict';

// ReList: drag task list items (- [ ]) by a six-dot handle, on desktop and
// mobile alike. Obsidian loads the built main.js and uses its export as the
// plugin class.

const { Plugin, PluginSettingTab, Setting } = require('obsidian');
const { reListExtension, cancelActiveDrag } = require('./drag-extension');

const DONATE_URL = 'https://www.paypal.com/donate/?hosted_button_id=NFFEPLZ8PU7RA';

const DEFAULT_SETTINGS = {
  // false: only tasks ([ ], [x], [/]) get the six dots.
  everyListItem: false,
  // true: a faint copy of the dragged item follows the pointer.
  dragGhost: false,
  // true: dragging right or left indents or outdents the item one level.
  dragToIndent: true,
};

class ReListPlugin extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());

    // Obsidian keeps this array; changing its contents and calling
    // updateOptions() reconfigures every open editor.
    this.editorExtension = [reListExtension(this.settings)];
    this.registerEditorExtension(this.editorExtension);

    this.addSettingTab(new ReListSettingTab(this.app, this));
  }

  onunload() {
    cancelActiveDrag();
  }

  async setSetting(key, value) {
    this.settings[key] = value;
    await this.saveData(this.settings);
    this.editorExtension.length = 0;
    this.editorExtension.push(reListExtension(Object.assign({}, this.settings)));
    this.app.workspace.updateOptions();
  }
}

class ReListSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName('Every list item')
      .setDesc('Show the six dots on every bulleted and numbered list item, with or without a checkbox. '
        + 'When off, only open, done and in-progress tasks get them: [ ], [x] and [/].')
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.everyListItem)
        .onChange((value) => this.plugin.setSetting('everyListItem', value)));

    new Setting(containerEl)
      .setName('Drag sideways to indent')
      .setDesc('While dragging, move right to indent the item one level or left to outdent it. '
        + 'The drop line moves to show the new indentation before you let go. '
        + 'An item can only be indented under a list item above it.')
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.dragToIndent)
        .onChange((value) => this.plugin.setSetting('dragToIndent', value)));

    new Setting(containerEl)
      .setName('Show the item while dragging')
      .setDesc('A faint copy of the item you drag follows the pointer or your finger.')
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.dragGhost)
        .onChange((value) => this.plugin.setSetting('dragGhost', value)));

    new Setting(containerEl)
      .setName('Support ReList')
      .setDesc('ReList is free. If it helps you, you can buy me a coffee. Any amount is appreciated.')
      .addButton((button) => button
        .setButtonText('Donate')
        .onClick(() => window.open(DONATE_URL)));
  }
}

module.exports = ReListPlugin;
