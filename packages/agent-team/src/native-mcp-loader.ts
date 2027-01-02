/**
 * Thin build-and-type boundary re-exporting DeepSeek Harness's native
 * `McpToolLoader` and `publicToolName` from `@deepseek-ai/dsh-mcp-client`.
 *
 * Dev/test runners (Vitest, tsx) resolve these subpath imports directly;
 * `scripts/build-native-mcp-loader.mjs` replaces the emitted
 * `lib/native-mcp-loader.js` with a tree-shaken plain-Node ESM bundle so
 * runtime delivery needs neither tsx nor `@deepseek-ai/dsh-mcp-client`.
 */
import { McpToolLoader } from '@deepseek-ai/dsh-mcp-client/src/tool-loading.ts'

export { McpToolLoader }
export { LOADER_RAW_NAME as MCP_LOADER_RAW_NAME } from '@deepseek-ai/dsh-mcp-client/src/tool-loading.ts'
export { publicToolName } from '@deepseek-ai/dsh-mcp-client/src/tools.ts'
export type McpToolRegistrar = ConstructorParameters<typeof McpToolLoader>[3]
