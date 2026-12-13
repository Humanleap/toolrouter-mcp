import { createServer } from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { Refusal } from './provider.js';

function message(error) {
  return error instanceof Refusal ? error.message : 'Provider failed';
}

export async function serveMcp(provider) {
  const server = new Server({ name: provider.listing.tool, version: '0.1.0' }, { capabilities: { tools: {} } });
  const names = new Map(Array.from(provider.actions, ([name, entry]) => [entry.id, name]));
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: provider.tools }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    try {
      const data = await provider.call(names.get(params.name), params.arguments ?? {});
      return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: message(error) }] };
    }
  });
  await server.connect(new StdioServerTransport());
}

// Local preview of the POST endpoint. Never use the manifest as a network destination.
export function preview(provider) {
  const routes = new Map();
  for (const [name, { skill }] of provider.actions) {
    const request = skill.request;
    if (request?.method !== 'POST' || /[{}?]/.test(request.url)) {
      throw new Error('HTTP preview requires fixed POST URLs with no query or template');
    }
    const path = new URL(request.url).pathname;
    if (routes.has(path)) throw new Error('Duplicate POST path ' + path);
    routes.set(path, name);
  }
  return createServer(async (req, res) => {
    function send(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    }
    if (req.headers.origin || req.headers.host !== '127.0.0.1:' + req.socket.localPort) return send(403, { error: 'Local CLI only' });
    if (!routes.has(req.url)) return send(404, { error: 'Unknown route' });
    if (req.method !== 'POST') return send(405, { error: 'Expected POST' });
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return send(415, { error: 'Expected JSON' });
    let input;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024 * 1024) return send(413, { error: 'Body too large' });
        chunks.push(chunk);
      }
      input = JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      return send(400, { error: 'Invalid JSON' });
    }
    try {
      send(200, await provider.call(routes.get(req.url), input));
    } catch (error) {
      send(error instanceof Refusal ? 422 : 500, { error: message(error) });
    }
  });
}
