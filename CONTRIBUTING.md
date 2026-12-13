# Contribute to ToolRouter

A good first contribution is a small tool another developer can run from a clean checkout. A test that reproduces a confusing error is just as useful. Use [issues](https://github.com/Humanleap/toolrouter-mcp/issues) to discuss changes that affect the manifest or multiple clients.

## Add a provider example

1. Fork and clone this repository. From `provider-kit`, run `npm ci --ignore-scripts` with Node 22+ and `node src/cli.js init examples/your-tool`.
2. Follow the [provider guide](provider-kit/README.md). Keep input narrow and return only declared fields. Choose a concrete job and include an expected answer and a refused input. Prefer a local example. For a network call, explain what data leaves the machine and mock the response in CI.
3. Add a test in `provider-kit/test`. Run `npm test` in `provider-kit`. Verify your example with `node src/cli.js test examples/your-tool` only when its calls are safe.
4. Open a pull request with the user task, reproduction command, expected result, data sent and any costs. Provide a source link for upstream behaviour. Include only code and sample data you can share under the project's MIT license.

Keep keys, account details, customer data and private logs out of contributions. A maintainer reviews the implementation, compatibility, network behaviour and tests before merging. Joining the [hosted marketplace](https://toolrouter.com/publish) is independent of contributing.

## Other useful changes

- Add a test for a real client reporting an ambiguous error. Include its version.
- Add a deterministic example for another recurring task, such as comparing two JSON exports.
- Improve a refusal message without exposing the original payload.

The repository root contains the hosted MCP client's source. Run `npm ci --ignore-scripts` and `npm run build` there for client changes. The kit has its own lockfile and tests. See [SECURITY.md](SECURITY.md) for private reports.
