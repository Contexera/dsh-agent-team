import type { Context } from '@deepseek-ai/cordis'
import { createScope, type ScopeKey } from '@deepseek-ai/dsh-scope'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'

const views = new WeakMap<Context, NativeToolRegistry>()

/** The Host's PTC entry hides the individual registrations even before a Member exists. */
export function teamRegistrations(ctx: Context): NativeToolRegistry {
  let view = views.get(ctx)
  if (view === undefined) {
    view = new NativeToolRegistry()
    const tools = createScope(ctx, {}).ctx.get('tools')
    if (tools === undefined) throw new Error('Team tool registry is unavailable')
    tools.setRoot(view)
    views.set(ctx, view)
  }
  return view
}

export function presetDefinitions(ctx: Context, scope: ScopeKey): ReadonlyMap<string, ToolDefinition> {
  const view = teamRegistrations(ctx)
  return new Map(view.getAll(scope)
    .filter(tool => tool !== view.get(tool.name))
    .map(tool => [tool.name, tool]))
}
