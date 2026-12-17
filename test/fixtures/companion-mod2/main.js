// Fake Companion module for module API 2.x (test/companion2.js): exports its instance class, the host wraps it.
import fs from 'node:fs';
import { InstanceBase, InstanceStatus } from '@companion-module/base';

export default class Mod extends InstanceBase {
  async init(config) { this.config = config; this.defs(); this.status(); }
  async configUpdated(config) { this.config = config; this.status(); }
  async destroy() {}
  status() { this.updateStatus(this.config.out ? InstanceStatus.Ok : InstanceStatus.BadConfig); }
  getConfigFields() {
    return [{ type: 'textinput', id: 'out', label: 'Out file', default: '' }, { type: 'textinput', id: 'label', label: 'Label', default: 'one' }];
  }
  defs() {
    this.setActionDefinitions({
      say: { name: 'Say', options: [{ type: 'textinput', id: 'text', label: 'Text', default: 'hi' }, { type: 'number', id: 'n', label: 'N', default: 1, min: 0, max: 10 }],
        callback: async (a) => { if (a.options.text === 'fail') throw new Error('boom'); fs.appendFileSync(this.config.out, JSON.stringify({ label: this.config.label, text: a.options.text, n: a.options.n }) + '\n'); } }
    });
    const p = (name, down) => ({ type: 'simple', name, style: { text: name, size: 'auto', color: 0xffffff, bgcolor: 0 }, feedbacks: [], steps: [{ down, up: [] }] });
    this.setPresetDefinitions(
      [{ id: 'g', name: 'Greetings', definitions: [{ id: 'sub', type: 'simple', name: 'Two', presets: ['two'] }, 'hello'] }],
      { hello: p('Hello', [{ actionId: 'say', options: { text: { isExpression: false, value: 'hello' }, n: 2 }, delay: 100 }, { actionId: 'internal:x', options: {} }]),
        two: p('Two', [{ actionId: 'say', options: { text: 'a', n: 1 } }, { actionId: 'say', options: { text: 'b', n: 1 }, delay: 300 }]) });
  }
}
export const UpgradeScripts = [];
