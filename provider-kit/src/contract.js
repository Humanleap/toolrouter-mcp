import Ajv from 'ajv';
import { z } from 'zod';

const slug = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'Use kebab-case');
const action = z.string().regex(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/, 'Use snake_case');
const label = z.string().min(3).max(50);
const description = z.string().min(20);
const https = z.url().refine(value => {
  const url = new URL(value);
  return url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash;
}, 'Use HTTPS on the default port without credentials or fragments');
const objectSchema = z.looseObject({
  type: z.literal('object'),
  properties: z.record(z.string(), z.record(z.string(), z.unknown())),
  additionalProperties: z.literal(false),
});
const manifest = z.strictObject({
  publisher: slug.min(3).max(40),
  listing: z.strictObject({
    tool: slug,
    role: z.enum(['provider', 'maker']),
    kind: z.enum(['endpoint', 'mcp']),
    mcp_url: https.optional(),
    display_name: label,
    description: description.max(1000),
    categories: z.array(z.enum(['data', 'search', 'marketing', 'development', 'communication',
      'analytics', 'productivity', 'ai', 'finance', 'security', 'infrastructure'])).min(1),
    homepage: https.optional(),
    terms_url: https.optional(),
    support_url: https.optional(),
    handles: z.enum(['none', 'personal-data', 'files']).optional(),
  }),
  auth: z.strictObject({ type: z.string().regex(/^(bearer|header:[A-Za-z0-9-]+|query:[A-Za-z0-9_]+)$/) }).optional(),
  skills: z.array(z.strictObject({
    name: action,
    display_name: z.string().min(3).max(60),
    description: description.max(300),
    request: z.strictObject({ method: z.enum(['GET', 'POST']), url: https }).optional(),
    mcp_tool: z.string().min(1).max(100).optional(),
    input: objectSchema,
    output: objectSchema,
    price: z.strictObject({ usd: z.number().min(0.001).multipleOf(0.001) }),
    estimated_seconds: z.number().positive().lt(25),
    probe_safe: z.boolean().optional(),
    examples: z.array(z.strictObject({
      input: z.record(z.string(), z.unknown()), expect: z.literal('refused').optional(),
    })).min(1).max(10),
  })).min(1).max(20),
});

// This portable subset is deliberately stricter than hosted publishing.
export function compile(raw) {
  const parsed = manifest.safeParse(raw);
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map(i => i.path.join('.') + ': ' + i.message).join('\n'));
  }
  const { publisher, listing, skills, auth } = parsed.data;
  const mcp = listing.kind === 'mcp';
  if (!listing.tool.startsWith(publisher + '-')) throw new Error('listing.tool must start with ' + publisher + '-');
  if (mcp !== Boolean(listing.mcp_url)) throw new Error('Only MCP listings require listing.mcp_url');
  if (mcp && auth?.type.startsWith('query:')) throw new Error('MCP requires bearer or header auth when authenticated');

  const ajv = new Ajv({ ownProperties: true, addUsedSchema: false });
  const actions = new Map();
  for (const skill of skills) {
    const { name, request, mcp_tool, examples } = skill;
    const fail = message => { throw new Error(name + ': ' + message); };
    if (actions.has(name)) fail('Duplicate skill');
    if (mcp !== Boolean(mcp_tool) || mcp === Boolean(request)) fail('Use mcp_tool for MCP or request for an endpoint');
    const id = listing.tool + '__' + name;
    if (id.length > 64) fail('Combined tool and skill name exceeds 64 characters');
    for (const [key, property] of Object.entries(skill.input.properties)) {
      if (typeof property.description !== 'string' || !property.description.trim() || property.description.length > 150) {
        fail(key + ' needs a description of 1–150 characters');
      }
    }
    if (request) {
      const url = new URL(request.url);
      if (/[{}]/.test(url.host + url.search)) fail('Only paths may contain parameters');
      for (const [, key] of request.url.matchAll(/\{(\w+)\}/g)) {
        if (!Object.hasOwn(skill.input.properties, key)) fail('Undeclared path parameter ' + key);
      }
    }
    const input = ajv.compile(skill.input);
    const output = ajv.compile(skill.output);
    if (!examples.some(e => !e.expect)) fail('Provide a successful example');
    for (const [i, example] of examples.entries()) {
      if (!example.expect && !input(example.input)) fail('Example ' + (i + 1) + ' ' + ajv.errorsText(input.errors));
    }
    actions.set(name, { id, skill, input, output });
  }
  return { listing, actions };
}
