// Run with plain Node after npm run build. Only the test driver has dev dependencies.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { createScope } from '@deepseek-ai/dsh-scope'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import { executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry, ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import { estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'

const dir = mkdtempSync(join(tmpdir(), 'team-packed-'))
const ctx = new Context()
try {
  const [{filename}] = JSON.parse(execFileSync('npm', ['pack','--ignore-scripts','--json','--pack-destination',dir]))
  execFileSync('tar', ['-xzf',join(dir,filename),'-C',dir])
  symlinkSync(resolve('node_modules'),join(dir,'node_modules'),'dir')
  const load = name => import(pathToFileURL(join(dir,'package/packages/agent-team/lib', name+'.js')))
  const {MemberMcpLoaderController} = await load('member-mcp-loader')
  const {MemberToolPolicy,AGENT_TEAM_TOOL_NAMES} = await load('member-tool-policy')
  const {publicToolName} = await load('native-mcp-loader')
  new MemorySessionDataService(ctx)
  new SessionProjectionRegistry(ctx)
  await ctx.plugin(SystemPrompt,{})
  new ToolRuntime(ctx)
  ctx.tools.setRoot(new NativeToolRegistry())
  const key = {}
  const preset = createScope(ctx,key)
  preset.ctx.tools.setRoot(new NativeToolRegistry())
  let calls = 0
  const tool = name => ({name, description: 'x'.repeat(3150),
    parameters:{type:'object',properties:{}},
    output:{schema:{type:'string'},render:(_,value)=>[{type:'text',text:value}]},
    execute:async()=>{ calls++; return name }})
  for (const n of [...AGENT_TEAM_TOOL_NAMES,'read','bash','skill']) preset.ctx.tools.register(tool(n))
  const serverName = 'demo'
  const raw = Array.from({length:160},(_,i)=>'tool_'+String(i).padStart(3,'0'))
  const pub = n => publicToolName(serverName,n)
  const remove = raw.map(n=>ctx.tools.register(tool(pub(n))))
  const agent = id => { const a = {id}; a.ctx = createScope(ctx,a,{parent:key}).ctx; return a }
  const a=agent('A'), b=agent('B'), o=agent('ordinary')
  const controller = new MemberMcpLoaderController(ctx)
  const assigned = raw.slice(0,159).map(rawName=>({serviceId:'svc',grantId:'grant:'+rawName,rawName,serverName,publicName:pub(rawName)}))
  const policy = new MemberToolPolicy({
    ctx, liveMemberContext:id=>id==='A'?a.ctx:b.ctx,
    shouldDeclareTool:(id,def)=>controller.shouldDeclareTool(id,def),
    syncMemberTurn:(id,c,r)=>controller.syncMemberTurn(id,c,{assigned:id==='A'?assigned:[],knownServers:new Set([serverName]),allGrantedNames:new Set(r.scopedNames)})
  })
  for (const who of [a,b]) policy.applyMemberToolPolicy(who.ctx,{memberId:who.id,state:'enabled'},false,{legacyShared:[],scoped:who===a?assigned.map(x=>x.publicName):[]})
  const snapshot=async who=>{
    const step=ToolStep.capture(ctx.tools,who)
    const assembly=await who.ctx.get('systemPrompt').assemble({scope:who,toolStep:step})
    const tools=assembly.tools.filter(t=>t.name.startsWith('mcp__'))
    return {step,names:tools.map(t=>t.name),tokens:estimateToolsTokens({config:{provider:'test',model:'test'},tools}),
      catalogChars:assembly.sections.find(s=>s.name==='mcp:demo:tools')?.text?.length??0}
  }
  let callId=0
  const call=(step,name,args={})=>executeModelToolFixture(ctx,{toolStep:step,agent:a,name:pub(name),arguments:args,callId:'call-'+ ++callId,signal:AbortSignal.timeout(5000)})
  const first=await snapshot(a), unassigned=await snapshot(b), ordinary=await snapshot(o)
  assert.deepEqual(first.names,[pub('load_tools')])
  assert.equal(ordinary.names.length,160)
  assert.equal(unassigned.names.length,0)
  assert.equal(unassigned.catalogChars,0)
  const start=performance.now()
  assert.equal((await call(first.step,'load_tools',{tools:raw.slice(0,2)})).isError,false)
  assert.equal((await call(first.step,raw[0])).isError,true)
  const next=await snapshot(a)
  assert.equal(next.names.length,3)
  assert.equal((await call(next.step,raw[0])).isError,false)
  const elapsed=performance.now()-start
  assert.deepEqual((await snapshot(o)).names,ordinary.names)
  remove[0]()
  assert.equal((await call(next.step,raw[0])).isError,true)
  ctx.tools.register(tool(pub(raw[0])))
  assert.equal((await call(next.step,raw[0])).isError,true)
  assert(!(await snapshot(a)).names.includes(pub(raw[0])))
  assert.equal(calls,1)
  const compact=({names,tokens,catalogChars})=>({definitions:names.length,tokens,catalogChars})
  console.log({ordinary:compact(ordinary),first:compact(first),next:compact(next),unassigned:compact(unassigned),elapsedMs:elapsed,calls})
} finally {
  await ctx.fiber.dispose()
  rmSync(dir,{recursive:true,force:true})
}
