// The published DSH MCP client excludes its test fixtures. Keep discovery and
// execution on the real stdio transport without depending on a sibling checkout.
import { createInterface } from 'node:readline'

const tools = ['add', 'admin.reset', 'echo', 'ping', 'status', 'version'].map(name => ({
  name,
  description: 'Local fixture for ' + name,
  inputSchema: name === 'add'
    ? { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } }, required: ['a', 'b'] }
    : { type: 'object', properties: {} },
}))

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line)
  if (id == null) continue
  const response = { jsonrpc: '2.0', id }
  if (method === 'initialize') {
    response.result = {
      protocolVersion: params.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'team-local-fixture', version: '1.0.0' },
    }
  } else if (method === 'tools/list') {
    response.result = { tools }
  } else if (method === 'tools/call' && tools.some(tool => tool.name === params.name)) {
    const text = params.name === 'add' ? String(params.arguments.a + params.arguments.b) : params.name
    response.result = { content: [{ type: 'text', text }] }
  } else {
    response.error = { code: -32601, message: 'Unknown method or tool' }
  }
  process.stdout.write(JSON.stringify(response) + '\n')
}
