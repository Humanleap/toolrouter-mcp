# ToolRouter provider kit

Write a handler once. Its manifest describes the inputs, output and examples an agent needs. The local runner checks both sides of every call. Use it independently under [MIT](../LICENSE), or take the manifest to [ToolRouter](https://toolrouter.com/publish) when you want hosted distribution.

Run these commands inside `provider-kit` with Node 22+ after `npm ci --ignore-scripts`. This is a source release. The separate `toolrouter-mcp` npm client connects to the hosted catalog.

## Try two working providers

| Provider | Try it | What leaves your machine |
| --- | --- | --- |
| [Meeting clock](examples/clock) | `npm run demo` | Nothing. Uses your runtime's time zone data. |
| [Package releases](examples/npm) | `node src/cli.js call examples/npm latest_version '{"name":"toolrouter-mcp"}'` | The public package name goes to npm. No package is installed. |

The second example returns the version tagged `latest` and a source URL. A useful prompt for a release check is **“Look up the latest tags for zod and @modelcontextprotocol/sdk. Compare them with package.json and show the source for each difference. Leave the files alone.”** Avoid private package names. The latest tag can differ from the highest version number.

## Create a provider

```sh
node src/cli.js init my-clock
node src/cli.js check my-clock
node src/cli.js test my-clock
node src/cli.js list my-clock
node src/cli.js call my-clock convert_time '{"utc":"2026-07-01T16:00:00Z","zone":"Asia/Tokyo"}'
```

The result is `{"date":"2026-07-02","time":"01:00:00","zone":"Asia/Tokyo"}`. The generated directory contains two files.

1. Edit [manifest.json](examples/clock/manifest.json). Change the publisher slug, prefixed tool name, skill name, descriptions and JSON Schemas. Describe each input, declare the allowed output fields and set `additionalProperties` to `false` at the top level. Include successful examples and an input your handler should refuse.
2. Edit [index.mjs](examples/clock/index.mjs). Export a function named after each skill. It receives the validated input. Return a JSON object on success, `null` for a refused input, or throw on failure. An unexpected exception fails the test even for a refusal case.
3. Run `check` and `test` again. Only run providers and schemas you trust. The runner executes ordinary JavaScript with your permissions. Tests call every example, including those for tools with side effects. Use fixtures or a test account.

The manifest price and example.com URLs are sample hosted metadata. The kit sends no usage data to ToolRouter, charges nothing and never calls the manifest URL. A handler can still use a third-party service with its own fees. Keep secrets outside both files and use the provider's own credential configuration.

## Connect an agent

Run one provider directory per stdio server. For Codex or Claude Code, pick one of these commands from the kit directory.

```sh
codex mcp add meeting-clock -- node "$PWD/src/cli.js" mcp "$PWD/my-clock"
claude mcp add meeting-clock -- node "$PWD/src/cli.js" mcp "$PWD/my-clock"
```

For another stdio client, set the command to `node` and pass the absolute path to `src/cli.js`, then `mcp`, then the absolute path to the provider directory. Keep handler logs on stderr. The MCP tool name is `<tool>__<skill>`. For example, use `demo-clock__convert_time` with the unmodified starter. The CLI uses the short skill name.

For a client using function calling, `node src/cli.js functions my-clock` emits function definitions in the Responses API format. Your application supplies the definitions to the model, maps each returned name to a known skill and executes it. Exporting definitions makes no model calls.

## Preview an HTTP endpoint

```sh
node src/cli.js http my-clock
```

In another terminal use the printed loopback URL in place of `PORT`.

```sh
curl -sS http://127.0.0.1:PORT/convert_time \
  -H 'Content-Type: application/json' \
  -d '{"utc":"2026-07-01T16:00:00Z","zone":"Europe/London"}'
```

The preview supports fixed, distinct POST paths and JSON up to 1 MiB. A refused input returns 422. A provider failure returns 500. Stop it with Ctrl+C. Keep it on loopback. It has no authentication or billing.

## Already have an API or remote MCP server?

Use `check`, `list` and `functions` on a directory containing only your manifest. These commands do not import a handler or connect to an upstream server. To run a local implementation, supply `index.mjs`. The kit does not proxy an existing server.

The portable subset covers endpoint and MCP listings, object schemas supported by Ajv in draft-07 mode, and combined tool names up to 64 characters. For a remote MCP mapping, use `listing.kind` of `mcp`, set `listing.mcp_url` and replace each skill's `request` with `mcp_tool`. For chained tools, backing an existing tool or importing OpenAPI, use the [hosted publisher guide](https://toolrouter.com/publish.md).

## Optional hosted distribution

Deploy the handler behind your own production HTTPS service. Apply authentication, timeouts, rate and cost limits appropriate to the service. Replace the example URL and price. Review the [publisher requirements](https://toolrouter.com/docs/provider-requirements), including domain proof and when it is safe to run probes. Only mark repeatable read-only calls as probe-safe.

The publisher accepts the terms, verifies the domain, configures any upstream key separately and submits through [Publish](https://toolrouter.com/publish). Local checks cannot verify ownership, availability, name conflicts, upstream terms or listing approval. Contributing a pull request creates no hosted listing or payout entitlement.
