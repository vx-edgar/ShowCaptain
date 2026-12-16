'use strict';
// A tiny Companion module (API 1.x) used only by test/companion.js. Writes every action it runs to the file named in its config.
const fs = require('fs');
const { InstanceBase, runEntrypoint, InstanceStatus } = require('@companion-module/base');

class TestInstance extends InstanceBase {
  async init(config) {
    this.config = config;
    this.updateStatus(config.out ? InstanceStatus.Ok : InstanceStatus.BadConfig, config.out ? null : 'Set the output file');
    this.setActionDefinitions({
      say: {
        name: 'Say', options: [{ type: 'textinput', id: 'text', label: 'Text', default: 'hi' }, { type: 'number', id: 'n', label: 'Number', default: 1, min: 0, max: 9 }],
        callback: async (ev) => {
          if (ev.options.text === 'fail') throw new Error('boom');
          fs.appendFileSync(this.config.out, JSON.stringify({ label: this.config.label, ...ev.options }) + '\n');
        }
      }
    });
    this.setPresetDefinitions({
      hello: { type: 'button', category: 'Greetings', name: 'Say hello', style: { text: 'Hello', size: 'auto', color: 0xffffff, bgcolor: 0 }, steps: [{ down: [{ actionId: 'say', options: { text: 'hello', n: 2 }, delay: 100 }], up: [] }], feedbacks: [] }
      , timed: { type: 'button', category: 'Greetings', name: 'Say later', style: { text: 'Later', size: 'auto', color: 0xffffff, bgcolor: 0 }, steps: [{ down: [], up: [], 500: { actions: [{ actionId: 'say', options: { text: 'late', n: 1 } }] } }], feedbacks: [] },
      empty: { type: 'button', category: 'Greetings', name: 'Does nothing on press', style: { text: 'x', size: 'auto', color: 0xffffff, bgcolor: 0 }, steps: [{ down: [], up: [{ actionId: 'say', options: { text: 'up', n: 1 } }] }], feedbacks: [] }
    });
  }
  getConfigFields() { return [{ type: 'textinput', id: 'out', label: 'Output file', width: 12, default: '' }, { type: 'textinput', id: 'label', label: 'Tag', width: 6, default: 'one' }]; }
  async configUpdated(config) { this.config = config; this.updateStatus(config.out ? InstanceStatus.Ok : InstanceStatus.BadConfig); }
  async destroy() {}
}
runEntrypoint(TestInstance, []);
