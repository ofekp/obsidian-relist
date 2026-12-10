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
};

class ReListPlugin extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());

    // Obsidian keeps this array; changing its contents and calling
    // updateOptions() reconfigures every open editor.
    this.editorExtension = [reListExtension(this.settings.everyListItem)];
    this.registerEditorExtension(this.editorExtension);

    this.addSettingTab(new ReListSettingTab(this.app, this));
  }

  onunload() {
    cancelActiveDrag();
  }

  async setEveryListItem(value) {
    this.settings.everyListItem = value;
    await this.saveData(this.settings);
    this.editorExtension.length = 0;
    this.editorExtension.push(reListExtension(value));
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
        .onChange((value) => this.plugin.setEveryListItem(value)));

    new Setting(containerEl)
      .setName('Support ReList')
      .setDesc('ReList is free. If it helps you, you can buy me a coffee. Any amount is appreciated.')
      .addButton((button) => button
        .setButtonText('Donate')
        .onClick(() => window.open(DONATE_URL)));
  }
}

module.exports = ReListPlugin;
