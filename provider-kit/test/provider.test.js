import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { compile } from '../src/contract.js';
import { bind, load, Refusal, testExamples } from '../src/provider.js';
import { preview } from '../src/transports.js';
import clock from '../examples/clock/manifest.json' with { type: 'json' };

const args = clock.skills[0].examples[0].input;
const expected = { date: '2026-07-01', time: '17:00:00', zone: 'Europe/London' };
const cli = (...args) => spawnSync(process.execPath, ['src/cli.js', ...args], { encoding: 'utf8', timeout: 10000 });

test('init never overwrites a provider and check runs without importing its code', async t => {
  const root = await mkdtemp(join(tmpdir(), 'provider-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'example');
  assert.equal(cli('init', dir).status, 0);
  assert.deepEqual(JSON.parse(cli('call', dir, 'convert_time', JSON.stringify(args)).stdout), expected);
  await writeFile(join(dir, 'index.mjs'), 'throw Error("should not import")');
  assert.equal(cli('init', dir).status, 1);
  assert.equal(cli('check', dir).status, 0);
  assert.equal(cli('test', dir).status, 1);
  const fn = JSON.parse(cli('functions', dir).stdout)[0];
  assert.equal(fn.name, 'demo-clock__convert_time');
  assert.deepEqual(fn.parameters, clock.skills[0].input);
});

test('catch common publishing errors before a submission', () => {
  for (const edit of [
    m => m.skills.push(m.skills[0]),
    m => m.publisher = 'other',
    m => m.skills[0].price.usd = 0.0005,
    m => m.skills[0].price.usd = 0.0015,
    m => m.skills[0].estimated_seconds = 25,
    m => m.listing.typo = true,
    m => m.skills[0].request.url = 'http://example.com/',
    m => m.skills[0].request.url = 'https://example.com/{missing}',
    m => delete m.skills[0].input.properties.utc.description,
    m => m.skills[0].examples[0].input.utc = 42,
    m => m.skills[0].examples = [m.skills[0].examples.at(-1)],
    m => m.listing.kind = 'mcp',
    m => m.skills[0].mcp_tool = 'wrong',
  ]) {
    const manifest = structuredClone(clock);
    edit(manifest);
    assert.throws(() => compile(manifest), Error, edit.toString());
  }
});

test('validate remote MCP mappings without connecting', () => {
  const manifest = structuredClone(clock);
  manifest.listing.kind = 'mcp';
  manifest.listing.mcp_url = 'https://example.com/mcp';
  delete manifest.skills[0].request;
  manifest.skills[0].mcp_tool = 'remote_clock';
  assert.equal(compile(manifest).actions.size, 1);
  manifest.auth = { type: 'query:key' };
  assert.throws(() => compile(manifest), /auth/);
});

test('time conversion respects DST, calendar rollovers and refusals', async () => {
  const p = await load('examples/clock');
  assert.deepEqual(await testExamples(p), { passed: 4 });
  assert.deepEqual(await p.call('convert_time', args), expected);
  assert.equal((await p.call('convert_time', clock.skills[0].examples[1].input)).time, '16:00:00');
  assert.equal((await p.call('convert_time', { ...args, zone: 'Asia/Tokyo' })).date, '2026-07-02');
  await assert.rejects(p.call('convert_time', { ...args, utc: '2026-02-30T00:00:00Z' }), Refusal);
  await assert.rejects(p.call('convert_time', { ...args, extra: true }), Refusal);
  await assert.rejects(p.call('constructor', {}), Refusal);
});

test('failures and undeclared output cannot masquerade as valid responses', async () => {
  const contract = compile(clock);
  assert.throws(() => bind(contract, {}), /Missing export/);
  const bad = bind(contract, { convert_time: () => ({ ...expected, extra: true }) });
  await assert.rejects(bad.call('convert_time', args), /invalid output/);
  const broken = bind(contract, { convert_time: ({ zone }) => {
    if (zone === 'Unknown/City') throw new Error('unexpected crash');
    return expected;
  } });
  await assert.rejects(testExamples(broken), /unexpected crash/);
});

test('npm example sends only a public package name and ignores unrelated response fields', async t => {
  const p = await load('examples/npm');
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({
    name: '@team/demo', version: '1.2.3', ignored: true,
  }));
  const output = await p.call('latest_version', { name: '@team/demo' });
  assert.deepEqual(output, { name: '@team/demo', version: '1.2.3', source: 'https://registry.npmjs.org/%40team%2Fdemo/latest' });
  assert.equal(request.mock.calls[0].arguments[0], output.source);
  await assert.rejects(p.call('latest_version', { name: 'not a package' }), Refusal);
  assert.equal(request.mock.callCount(), 1);
});

test('local HTTP preview returns the same result and status codes for bad inputs', async t => {
  const server = preview(await load('examples/clock'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/convert_time';
  const post = data => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  assert.deepEqual(await (await post(args)).json(), expected);
  assert.equal((await post({})).status, 422);
  assert.equal((await post({ ...args, zone: 'Unknown/City' })).status, 422);
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await fetch(url + '/missing')).status, 404);
});

test('MCP client discovers the schema, calls the tool and sees a refusal', async t => {
  const client = new Client({ name: 'provider-test', version: '1.0.0' });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ['src/cli.js', 'mcp', 'examples/clock'] }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(t => t.name), ['demo-clock__convert_time']);
  assert.deepEqual(tools[0].outputSchema, clock.skills[0].output);
  const call = input => client.callTool({ name: tools[0].name, arguments: input });
  const result = await call(args);
  assert.deepEqual(result.structuredContent, expected);
  assert.deepEqual(JSON.parse(result.content[0].text), expected);
  assert.equal((await call({})).isError, true);
});
