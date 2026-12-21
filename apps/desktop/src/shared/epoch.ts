// AzureEpoch additions · 2026-12-22 · AGPL-3.0-only
import { executeGraph, type Artifact, type ModelInvoker, type RuntimeEvent } from '@agentflow/core'
import { graphDefinitionSchema, linkSourceIds, type GraphDefinition } from '@agentflow/schema'

export interface Policy {
  worker: string; reviewer: string; criteria: string; required: string
  rounds: number; calls: number; minutes: number; ticket: string
}
export const defaults: Policy = { worker:'', reviewer:'', criteria:'核对原始需求，逐条检查候选成果，给出可复查的证据。', required:'', rounds:3, calls:12, minutes:20, ticket:'' }
export type Phase = 'running'|'passed'|'paused'|'limit'|'stopped'|'failed'
export interface Entry {
  at: string; round: number; text: string; kind:'report'|'pass'|'revise'|'block'|'note'|'control'
  candidate?: string; decision?: string
}
export interface Output {
  id:string; node:string; name:string; version:number; model:string; text:string
  parents:string[]; inputs:string[]; files:string[]; at:string; round:number; run:string
}
export interface Job {
  seq?:number; id:string; title:string; config:Policy; demo:boolean; revision:number; started:number; state:Phase
  round:number; launches:number; outputs:Output[]; entries:Entry[]; status:string; tokens:number; metered:number
  lastIssue?:string; feedback?:string; resume?:boolean; evidence?:string
}
export function newJob(title:string, config:Policy, demo:boolean, revision:number):Job {
  return { id:crypto.randomUUID(), title, config:{...config}, demo, revision, started:Date.now(), state:'running',
    round:0, launches:0, outputs:[], entries:[], status:'准备执行', tokens:0, metered:0 }
}
export function ancestors(g:GraphDefinition, id:string) {
  const found = new Set([id])
  for (const item of found) {
    const n = g.nodes[item]
    if (n?.type === 'output') found.add(n.ownerAgentId)
    for (const link of g.links) if (link.targetId===item) for (const src of linkSourceIds(link)) found.add(src)
  }
  return found
}
export function plan(g:GraphDefinition, p:Policy) {
  if (!graphDefinitionSchema.safeParse(g).success || g.executionMode==='tutorial') throw Error('请选择普通、连线有效的工作流。')
  const ids=Object.keys(g.nodes)
  const before=ancestors(g,p.reviewer)
  if (g.nodes[p.reviewer]?.type!=='agent' || g.nodes[p.worker]?.type!=='agent' || p.worker===p.reviewer || !before.has(p.worker))
    throw Error('请先从实现者连到复核者，再设置回路。允许中间经过其他节点。')
  if (ids.some(id=>{const n=g.nodes[id];return n?.type==='input' && n.executionMode==='for-each'})) throw Error('反馈执行暂不支持逐项批处理。')
  if (!p.criteria.trim()) throw Error('请填写验收条款。')
  for (const [n,max] of [[p.rounds,10],[p.calls,200],[p.minutes,240]] as const)
    if (!Number.isInteger(n)||n<1||n>max) throw Error('轮数须为 1–10，启动数 1–200，时限 1–240 分钟。')
  const initial=ids.filter(id=>before.has(id)&&id!==p.reviewer)
  return { initial, retry:initial.filter(id=>ancestors(g,id).has(p.worker)), after:ids.filter(id=>!before.has(id)) }
}
export interface Verdict {candidate:string; contract:string; verdict:'pass'|'revise'|'block'; evidence:string}
export function verdict(raw:string, id:string, contract:string):Verdict|undefined {
  try {
    const v=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))
    if (v?.candidate===id && v.contract===contract && ['pass','revise','block'].includes(v.verdict)
       && typeof v.evidence==='string' && v.evidence.trim() && v.evidence!=='具体条款、可核对的事实和修改建议' && v.evidence.length<=4000) return v
  } catch { /* Invalid verdicts never release downstream work. */ }
}
export const demoPolicy:Policy = {...defaults,worker:'writer',reviewer:'check',criteria:'重建课表后，课程应为「代数」，手动学习进度应保持 72%。'}
const prompt=(content='')=>({content,customized:true,locked:false})
export const demoGraph:GraphDefinition = {version:1,name:'课表重建 · 离线实验',goal:demoPolicy.criteria,
  nodes:Object.fromEntries([['writer','实现者'],['check','复核者'],['deliver','交付记录']].map(([id,name])=>[id!,{
    type:'agent' as const, name:name!, provider:'epoch-offline', model:id!, prompts:{system:prompt(),input:prompt('按任务执行'),output:prompt()}
  }])), links:[{id:'a',type:'review',sourceId:'writer',targetId:'check'},{id:'b',type:'pass',sourceId:'check',targetId:'deliver'}] }
export function demoCheck(text:string) {
  try {const data=JSON.parse(text); if (data.course==='代数'&&data.progress===72) return ''} catch {}
  return '回归检查失败。重建前进度 72%，重建后未保留。请只更新课表，沿用手动进度。'
}
const now=()=>new Date().toISOString()
function body(a:Artifact) {
  return [a.content,...(a.files??[]).filter(f=>f.mode==='text'&&f.content&&f.content!==a.content).map(f=>'--- '+f.name+' ---\n'+f.content)].join('\n\n')
}
export interface Hooks {
  invoke: ModelInvoker; save:(state:Job)=>Promise<void>; emit?:(e:RuntimeEvent)=>Promise<void>
  signal:AbortSignal; artifacts?:Artifact[]; note?:string; revision:number
}
export async function runEpoch(graph:GraphDefinition, job:Job, h:Hooks) {
  const j=structuredClone(job), p=j.config, paths=plan(graph,p)
  if (j.revision!==h.revision) throw Error('画布修订已变化，请新开一次运行。')
  if (j.round && !(j.state==='paused' && j.resume && h.note?.trim())) throw Error('需要可恢复的暂停记录和补充说明。')
  const deadline=j.started+p.minutes*60000
  const timeout=new AbortController()
  const timer=setTimeout(()=>timeout.abort(),Math.max(0,deadline-Date.now()))
  const signal=AbortSignal.any([timeout.signal,h.signal])
  const latest=new Map<string,Artifact>()
  const versions:Record<string,number>={}
  for(const a of h.artifacts??[]) versions[a.nodeId]=Math.max(versions[a.nodeId]??0,a.version)
  for(const a of j.outputs) {
    const original=h.artifacts?.find(x=>x.id===a.id)
    if(!original && a.files.length) {clearTimeout(timer);throw Error('工作区缺少上次运行的文件，请核对后重新运行。')}
    latest.set(a.node,original??{id:a.id,nodeId:a.node,version:a.version,content:a.text,runId:a.run,createdAt:a.at,parentArtifacts:a.parents,sourceInputs:a.inputs})
    versions[a.node]=Math.max(versions[a.node]??0,a.version)
  }
  function report(text:string,kind:Entry['kind']='report',candidate?:string,decision?:string) {
    j.entries.push({at:now(),round:j.round,kind,text,candidate,decision}); j.status=text
  }
  const save=()=>h.save(structuredClone(j))
  async function finish(state:Phase,text:string,resume=false){
    j.state=state; j.resume=resume && j.round<p.rounds;report(text,'control');await save();return j
  }
  function guard(){
    if(Date.now()>=deadline) timeout.abort()
    signal.throwIfAborted()
  }
  function count(ids:string[]) {return ids.filter(id=>graph.nodes[id]?.type==='agent').length}
  async function stage(g:GraphDefinition,ids:string[],demoVerdict?:Verdict) {
    guard()
    if(!ids.length) return
    const launches=count(ids)
    j.launches+=launches
    report('启动 '+ids.map(id=>graph.nodes[id]!.name).join('、'))
    await save()
    guard()
    const result=await executeGraph(g,{nodeIds:ids,resumeArtifacts:[...latest.values()],delayMs:j.demo?150:0,signal,
      artifactVersions:Object.fromEntries(ids.map(id=>[id,(versions[id]??0)+1])),
      modelInvoker:async(req,delta,sig)=>{
        if(j.demo) {
          if(req.providerId!=='epoch-offline') throw Error('演示只能使用离线节点')
          const content=req.model==='writer'?JSON.stringify({course:'代数',progress:JSON.stringify(req.messages).includes('请只更新课表')?72:0}):
            req.model==='check'?JSON.stringify(demoVerdict):'两项检查均已通过。课表更新为代数，手动进度保持 72%。'
          return {providerId:req.providerId,model:req.model,content}
        }
        const result=await h.invoke(req,delta,sig)
        guard()
        if(result.usage?.inputTokens!=null && result.usage?.outputTokens!=null) {
          j.tokens+=result.usage.inputTokens+result.usage.outputTokens; j.metered++
        }
        return result
      },
      onEvent:async e=>{
        if(e.type==='artifact.created'){
          const a=e.artifact,n=g.nodes[a.nodeId]!
          const prev=latest.get(a.nodeId)
          if(a.nodeId===p.worker && prev) a.parentArtifacts=[...new Set([...a.parentArtifacts,prev.id,...(j.evidence?[j.evidence]:[])])]
          latest.set(a.nodeId,a);versions[a.nodeId]=a.version
          j.outputs.push({id:a.id,node:a.nodeId,name:n.name,version:a.version,model:n.type==='agent'?n.provider+' / '+n.model:n.type,
            text:n.type==='agent'?body(a):a.content,parents:a.parentArtifacts,inputs:a.sourceInputs,files:a.files?.map(f=>f.name)??[],at:a.createdAt,round:j.round,run:a.runId})
          report(n.name+'  已归档 v'+a.version,'report',a.id)
        }
        if(!j.demo) await h.emit?.(e)
      }
    })
    await save();guard()
    if(result.status!=='completed') throw Error(result.blocked?'附件不受支持，已停止。请核对 '+result.blocked.nodeName:'执行中断')
  }
  try {
    guard()
    if(h.note?.trim()) {j.feedback=(j.feedback??'')+'\n人工补充：'+h.note.trim();report(h.note.trim(),'note')}
    j.state='running'; j.resume=false
    while(j.round<p.rounds){
      guard()
      const nodes=j.round?paths.retry:paths.initial
      if(j.launches+count(nodes)+1>p.calls) return await finish('limit','启动额度不足以完成下一轮，已停止。')
      j.round++
      const g=structuredClone(graph),worker=g.nodes[p.worker]!,reviewer=g.nodes[p.reviewer]!
      if(worker.type!=='agent'||reviewer.type!=='agent') throw Error('角色不存在')
      const previous=latest.get(p.worker)
      worker.prompts.input.content+='\n验收条款：'+p.criteria+(p.required?'\n必须包含原文：'+p.required:'')
      if(previous) worker.prompts.input.content+='\n以下是上一轮候选和复核意见，作为修改依据，保持原验收目标。\n'+JSON.stringify({candidate:previous.id,text:body(previous).slice(0,24000),feedback:j.feedback})
      await stage(g,nodes)
      const candidate=latest.get(p.worker)!
      const contract=j.id+'-r'+j.revision
      const fail=j.demo?demoCheck(candidate.content):p.required&&!body(candidate).includes(p.required)?'候选正文缺少指定文本：'+p.required:''
      const spec={candidate:candidate.id,contract,verdict:'pass | revise | block',evidence:'具体条款、可核对的事实和修改建议'}
      reviewer.prompts.output.content+='\n本轮仅输出一个 JSON 对象，不加说明。verdict 必须选一个英文值，缺证据用 block。原样返回 candidate 与 contract。格式：'+JSON.stringify(spec)+'\n验收条款：'+p.criteria+(p.required?'\n正文必须包含：'+p.required:'')+'\n本次复核的候选为 '+worker.name+'，版本 '+candidate.version+'。'
      const cliOutput=Object.values(g.nodes).find(n=>n.type==='output' && n.ownerAgentId===p.reviewer)
      if(cliOutput?.type==='output') {
        cliOutput.extractText=true
        cliOutput.note='把本次判决 JSON 原样写入 verdict.json，并在最终回复中原样复述。'
        reviewer.prompts.output.content+='\n请将同一 JSON 保存为指定输出目录中的 verdict.json。'
      }
      if(!g.links.some(l=>l.targetId===p.reviewer && linkSourceIds(l).includes(p.worker)))
        reviewer.prompts.input.content+='\n待验收候选正文：\n'+candidate.content
      await stage(g,[p.reviewer],{candidate:candidate.id,contract,verdict:fail?'revise':'pass',evidence:fail||'已核对课表为代数，保存前后的进度均为 72%。'})
      const review=latest.get(p.reviewer)!
      const file=review.files?.find(f=>f.relativePath==='verdict.json')
      const v=verdict(file?.content??review.content,candidate.id,contract)
      j.evidence=review.id
      if(!v) {
        j.feedback='复核者没有给出绑定当前版本且有证据的判决。'
        report(j.feedback,'block',candidate.id,review.id)
        return await finish('paused','判决无效或过期，等待人工核对。',true)
      }
      const kind=fail&&v.verdict==='pass'?'revise':v.verdict
      const reason=fail||v.evidence
      report(reason,kind,candidate.id,review.id)
      if(kind==='pass') {
        if(j.launches+count(paths.after)>p.calls) return await finish('limit','验收通过，剩余额度不足，未执行后续节点。')
        await save();await stage(g,paths.after);guard()
        return await finish('passed','验收通过，已完成本次工作流。')
      }
      j.feedback=reason
      if(kind==='block')return await finish('paused','复核请求协助，等待补充材料。',true)
      if(previous && body(previous)===body(candidate) && j.lastIssue===reason)return await finish('paused','候选正文与问题重复，已暂停自动返工。',true)
      j.lastIssue=reason
      if(j.round>=p.rounds)return await finish('limit','已达轮数上限，候选未通过。')
      report('退回 '+worker.name+' · 等待第 '+(j.round+1)+' 轮','control')
      await save()
    }
    return await finish('limit','已达轮数上限。')
  } catch(e) {
    if(signal.aborted)return finish(timeout.signal.aborted?'limit':'stopped', timeout.signal.aborted?'超过总时限，已停止。':'用户已停止执行。')
    return finish('failed',e instanceof Error?e.message:String(e))
  } finally {clearTimeout(timer)}
}

