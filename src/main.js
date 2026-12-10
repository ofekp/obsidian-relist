'use strict';

// ReList: drag task list items (- [ ]) by a six-dot handle, on desktop and
// mobile alike. Obsidian loads the built main.js and uses its export as the
// plugin class.

const { Plugin } = require('obsidian');
const { reListExtension, cancelActiveDrag } = require('./drag-extension');

class ReListPlugin extends Plugin {
  onload() {
    this.registerEditorExtension(reListExtension());
  }

  onunload() {
    cancelActiveDrag();
  }
}

module.exports = ReListPlugin;
