import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile } from './contract.js';

export async function readContract(directory) {
  return compile(JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8')));
}

export class Refusal extends Error {}

export function bind(contract, handlers) {
  const { listing, actions } = contract;
  const tools = [];
  for (const [name, { id, skill }] of actions) {
    if (!Object.hasOwn(handlers, name) || typeof handlers[name] !== 'function') {
      throw new Error('Missing export ' + name + ' in index.mjs');
    }
    tools.push({ name: id, description: skill.description, inputSchema: skill.input, outputSchema: skill.output });
  }

  async function call(name, args) {
    const entry = actions.get(name);
    if (!entry) throw new Refusal('Unknown skill');
    if (!entry.input(args)) {
      const error = entry.input.errors[0];
      throw new Refusal((error.instancePath || 'input') + ' ' + error.message);
    }
    const result = await handlers[name](args);
    if (result === null) throw new Refusal('Provider refused input');
    // Check the actual JSON delivered to clients, including any toJSON conversions.
    const json = JSON.stringify(result);
    if (!json || Buffer.byteLength(json) > 1024 * 1024) throw new Error('Expected JSON up to 1 MiB');
    const data = JSON.parse(json);
    if (!entry.output(data)) throw new Error(name + ' returned invalid output');
    return data;
  }
  return { listing, actions, tools, call };
}

export async function load(directory) {
  const contract = await readContract(directory);
  const handlers = await import(pathToFileURL(resolve(directory, 'index.mjs')).href);
  return bind(contract, handlers);
}

export async function testExamples(provider) {
  let passed = 0;
  for (const [name, { skill }] of provider.actions) {
    for (const [index, example] of skill.examples.entries()) {
      try {
        await provider.call(name, structuredClone(example.input));
        if (example.expect) throw new Error('Expected refusal');
      } catch (error) {
        if (!example.expect || !(error instanceof Refusal)) {
          throw new Error(name + ' example ' + (index + 1) + ': ' + error.message);
        }
      }
      passed++;
    }
  }
  return { passed };
}
