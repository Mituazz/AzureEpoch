// AzureEpoch · 2026-12-22 · AGPL-3.0-only
import { it,expect } from 'vitest'
import { demoGraph,demoPolicy,newJob,plan,runEpoch,verdict,type Job,type Policy } from './epoch'
import { openEpoch } from '../main/epoch-store'
import { total } from './epoch-ledger'
import type { GraphDefinition,AgentNodeDefinition } from '@agentflow/schema'
import type { ModelInvoker } from '@agentflow/core'
const hooks=()=>({signal:new AbortController().signal,revision:1,save:async(_:Job)=>{}})
const fresh=(custom:Partial<Policy>={})=>newJob('test',{...demoPolicy,...custom},false,1)
function fake(choices:string[],calls:string[]=[],check?:(m:string,text:string)=>void):ModelInvoker {
  return async req=>{
    const text=req.messages.map(m=>m.content).join('\n')
    check?.(req.model,text)
    calls.push(req.model)
    let content='candidate'
    if(req.model==='check'){
      const template=JSON.parse(text.match(/\{"candidate":.*"evidence":.*?\}/)![0])
      const verdict=choices.shift()
      content=verdict==='invalid'?'maybe':JSON.stringify({...template,verdict,evidence:'progress',...verdict==='stale'?{candidate:'old',verdict:'pass'}:{}})
    }
    return {content,providerId:req.providerId,model:req.model,usage:{inputTokens:11,outputTokens:2}}
  }
}
it('runs the offline regression through the real AgentFlow scheduler',async()=>{
  const j=await runEpoch(demoGraph,{...fresh(),demo:true},{...hooks(),invoke:async()=>{throw Error('offline')}})
  expect(j.state).toBe('passed')
  expect(j.outputs.map(a=>a.node)).toEqual(['writer','check','writer','check','deliver'])
  expect(j.outputs[2]!.parents).toContain(j.outputs[1]!.id)
  expect(j.outputs[2]!.text).toContain('72')
})
it('passes on the first try and never repeats an approved task',async()=>{
  const j=await runEpoch(demoGraph,fresh(),{...hooks(),invoke:fake(['pass'])})
  expect([j.state,j.launches,j.tokens]).toEqual(['passed',3,39])
  await expect(runEpoch(demoGraph,j,{...hooks(),invoke:fake([]),note:'replay'})).rejects.toThrow()
})
it.each(['stale','invalid','block'])('holds delivery for %s and resumes with a human note',async(v)=>{
  const calls:string[]=[]
  const held=await runEpoch(demoGraph,fresh(),{...hooks(),invoke:fake([v],calls)})
  expect(held.state).toBe('paused');expect(calls).toEqual(['writer','check'])
  const done=await runEpoch(demoGraph,held,{...hooks(),note:'keep state',invoke:fake(['pass'],calls,(m,text)=>{if(m==='writer')expect(text).toContain('keep state')})})
  expect([done.state,done.round,done.launches]).toEqual(['passed',2,5])
})
it('keeps the independent review branch and withholds all post-review work',async()=>{
  const g:GraphDefinition=structuredClone(demoGraph)
  g.nodes.parallel={...(g.nodes.writer as AgentNodeDefinition),model:'parallel'}
  g.links[0]={type:'merge',sourceIds:['writer','parallel'],targetId:'check',id:'merged'}
  const calls:string[]=[]
  const j=await runEpoch(g,fresh(),{...hooks(),invoke:fake(['revise','pass'],calls)})
  expect(j.state).toBe('passed')
  expect(calls.filter(m=>m==='parallel')).toHaveLength(1)
  expect(calls.filter(m=>m==='writer')).toHaveLength(2)
  expect(calls.at(-1)).toBe('deliver')
})
it('text constraint overrides approval and repeated failure pauses',async()=>{
  const j=await runEpoch(demoGraph,fresh({required:'must be present'}),{...hooks(),invoke:fake(['pass','pass'])})
  expect(j.state).toBe('paused');expect(j.status).toContain('重复')
  expect(j.outputs.some(o=>o.node==='deliver')).toBe(false)
})
it('checks remaining call budget before starting a whole round',async()=>{
  const j=await runEpoch(demoGraph,fresh({calls:3}),{...hooks(),invoke:fake(['revise'])})
  expect([j.launches,j.state]).toEqual([2,'limit'])
})
it('stops on a round limit and never counts rejection as approval',async()=>{
  const j=await runEpoch(demoGraph,fresh({rounds:1}),{...hooks(),invoke:fake(['revise'])})
  expect([j.launches,j.state]).toEqual([2,'limit'])
})
it('handles stop, deadline and disconnected roles',async()=>{
  const h={...hooks(),invoke:fake([])}
  expect((await runEpoch(demoGraph,fresh(),{...h,signal:AbortSignal.abort()})).state).toBe('stopped')
  expect((await runEpoch(demoGraph,{...fresh(),started:0},h)).state).toBe('limit')
  expect(()=>plan(demoGraph,{...demoPolicy,worker:'deliver'})).toThrow()
  expect(verdict('{"verdict":"pass","candidate":"x","contract":"expired","evidence":"ok"}','x','now')).toBeUndefined()
})
it('prevents overbooking, double settlement and double use of an approval',async()=>{
  const {api,close}=openEpoch(':memory:')
  try {
    await api.account('p',{type:'cap',amount:100})
    const request={type:'request' as const,who:'dev',use:'GPU',amount:70}
    await api.account('p',request)
    const b=await api.account('p',request)
    const outcomes=await Promise.allSettled(b.items.map(t=>api.account('p',{type:'approve',id:t.id})))
    expect(outcomes.filter(x=>x.status==='fulfilled')).toHaveLength(1)
    const id=b.items[0]!.id
    const j=fresh({ticket:id})
    expect(await api.save('p','g',j,0)).toBe(1)
    await expect(api.save('p','g',j,0)).rejects.toThrow()
    await expect(api.save('p','g',fresh({ticket:id}),0)).rejects.toThrow()
    const settled=await api.account('p',{type:'settle',id,amount:53})
    expect(total(settled)).toEqual({available:47,held:0,spent:53})
    await expect(api.account('p',{type:'release',id})).rejects.toThrow()
    expect((await api.load('other','g')).jobs).toHaveLength(0)
  }finally{close()}
})

