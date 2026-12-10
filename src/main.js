'use strict';

// ReList: drag task list items (- [ ]) by a six-dot handle, on desktop and
// mobile alike. Obsidian loads the built main.js and uses its export as the
// plugin class.

const { Plugin, PluginSettingTab, Setting } = require('obsidian');
const { reListExtension, cancelActiveDrag } = require('./drag-extension');

const DEFAULT_SETTINGS = {
  // false: only "- [ ]", "- [x]" and "- [/]" get the six dots.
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
        + 'When off, only tasks written as - [ ], - [x] or - [/] get them.')
      .addToggle((toggle) => toggle
        .setValue(this.plugin.settings.everyListItem)
        .onChange((value) => this.plugin.setEveryListItem(value)));
  }
}

module.exports = ReListPlugin;
