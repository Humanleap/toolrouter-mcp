import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { load, readContract, testExamples } from './provider.js';

const [command, directory, skill, input] = process.argv.slice(2);
function print(value) {
  process.stdout.write(JSON.stringify(value) + '\n');
}

async function run() {
  if (!directory || !['init', 'check', 'test', 'list', 'functions', 'call', 'http', 'mcp'].includes(command)) {
    throw new Error('Usage: node src/cli.js init|check|test|list|functions|call|http|mcp <directory> [skill] [input JSON]');
  }
  if (command === 'init') {
    await mkdir(directory);
    for (const file of ['manifest.json', 'index.mjs']) {
      await copyFile(new URL('../examples/clock/' + file, import.meta.url), join(directory, file));
    }
    return print({ directory });
  }
  if (['check', 'list', 'functions'].includes(command)) {
    const { listing, actions } = await readContract(directory);
    if (command === 'check') return print({ valid: true, tool: listing.tool, skills: actions.size });
    if (command === 'list') return print(Array.from(actions.values(), ({ skill }) => ({
      name: skill.name, description: skill.description, input: skill.input, output: skill.output,
    })));
    return print(Array.from(actions.values(), ({ id, skill }) => ({
      type: 'function', name: id, description: skill.description, parameters: skill.input, strict: false,
    })));
  }
  const provider = await load(directory);
  if (command === 'test') return print(await testExamples(provider));
  if (command === 'call') return print(await provider.call(skill, JSON.parse(input ?? '{}')));
  const { serveMcp, preview } = await import('./transports.js');
  if (command === 'mcp') return serveMcp(provider);
  const server = preview(provider);
  server.listen(0, '127.0.0.1', () => print({ url: 'http://127.0.0.1:' + server.address().port }));
  server.on('error', error => { console.error(error.message); process.exitCode = 1; });
}

run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
