import { label } from './epoch-labels'
// AzureEpoch · 2026-12-22 · AGPL-3.0-only
import { useEffect, useRef, useState } from 'react'
import { Archive, ArrowLeft, ArrowRight, Check, CircleDot, ClipboardList, CornerDownLeft, Database, Download, FileText, MessagesSquare, Play, Repeat2, Square, Wallet, X } from 'lucide-react'
import type { Artifact, ModelInvoker, RuntimeEvent } from '@agentflow/core'
import type { GraphDefinition } from '@agentflow/schema'
import { ancestors, defaults, demoGraph, demoPolicy, newJob, plan, runEpoch, type Job, type Policy } from '../../shared/epoch'
import { total, type Action, type Board, type Memo, type Ledger } from '../../shared/epoch-ledger'
import './epoch.css'

const tabs=['反馈流程','成果库','协作记录','资源预算']
const icons=[Repeat2,Archive,MessagesSquare,Wallet]
const status={passed:'已验收',paused:'待协助',running:'运行中',stopped:'已停止',limit:'达到上限',failed:'执行失败'}
const kind={pass:'通过',revise:'退回',block:'阻塞',note:'补充',control:'调度',report:'汇报'}
const when=(time:number|string)=>new Date(time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
const yuan=(v:number)=>'¥'+(v/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
function cents(s:string){return /^\d+(\.\d{1,2})?$/.test(s.trim())?Math.round(Number(s)*100):NaN}
const err=(e:unknown)=>String(e instanceof Error?e.message:e).replace(/^Error invoking remote method .*?: Error: /,'')
export type Launch={worker?:string;reviewer?:string}
interface Props {
  project:string; projectName:string; flow:string; revision:number; graph:GraphDefinition; skip:number
  draft:Launch; artifacts:Artifact[]; close:()=>void; setPolicy:(p?:Policy)=>void; busy:(c:AbortController|null)=>void
  emit:(e:RuntimeEvent)=>Promise<void>; invoke:ModelInvoker; readOnly:boolean
}
function exportData(value:unknown) {
  const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'})
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='AzureEpoch-'+Date.now()+'.json'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000)
}
export function EpochStudio(props:Props) {
  const {project,flow,revision,graph:g,artifacts,draft}=props
  const dialog=useRef<HTMLDialogElement>(null)
  const controller=useRef<AbortController|null>(null)
  const [confirm,ask]=useState(false)
  const content=useRef<HTMLDivElement>(null)
  const [tab,change]=useState(0),[board,setBoard]=useState<Board>(),[p,set]=useState(defaults)
  const [error,fail]=useState(''),[busy,spin]=useState(false),[active,select]=useState(''),[note,write]=useState('')
  const [chosen,pick]=useState(''),[query,find]=useState(''),[notice,show]=useState('')
  const agents=Object.entries(g.nodes).filter(([,n])=>n.type==='agent')
  const targets=(id:string)=>agents.filter(([to])=>id!==to&&ancestors(g,to).has(id))
  const job=board?.jobs.find(j=>j.id===active)??board?.jobs[0]
  const gate=board?.policy
  const patch=(v:Partial<Policy>)=>{ask(false);set(old=>({...old,...v}));show('');fail('')}
  const go=(i:number)=>{change(i);fail('');show('')}
  useEffect(()=>{if(content.current) content.current.scrollTop=0},[tab,error])
  async function refresh(){
    const b=await window.epoch.load(project,flow);setBoard(b);return b
  }
  useEffect(()=>{
    const d=dialog.current!
    d.showModal()
    let alive=true
    void window.epoch.load(project,flow).then(b=>{
      if(!alive)return
      setBoard(b)
      const first=agents.find(([id])=>targets(id).length)?.[0]??''
      const config={...defaults,worker:first,reviewer:targets(first)[0]?.[0]??'',...b.policy,...draft}
      set(config)
    }).catch(e=>fail(err(e)))
    return ()=>{alive=false;d.close();controller.current?.abort()}
  },[])
  async function policy(save:boolean) {
    if(save)plan(g,p)
    await window.epoch.policy(project,flow,save?p:undefined)
    props.setPolicy(save?p:undefined)
    await refresh()
    show(save?'反馈边已保存，画布上的「运行」会打开此工作台。':'反馈边已移除，恢复普通执行。')
  }
  async function launch(demo:boolean, prior?:Job) {
    if(controller.current||!board)return
    ask(false);const c=new AbortController();controller.current=c;spin(true);fail('');show('')
    try {
      const graph=demo?demoGraph:g
      const config=prior?.config??(demo?demoPolicy:p)
      plan(graph,config)
      if(!demo&&props.readOnly)throw Error('请切换到可编辑的普通工作流。')
      if(!demo&&!prior)await policy(true)
      if(content.current)content.current.scrollTop=0
      props.busy(c)
      const j=prior??newJob(graph.name,config,demo,revision)
      let seq=j.seq??0
      select(j.id);show('');pick('')
      await runEpoch(graph,j,{invoke:props.invoke,emit:props.emit,signal:c.signal,revision,note:prior?note:'',artifacts:demo?[]:artifacts,
        save:async value=>{
          seq=await window.epoch.save(project,flow,value,seq)
          value.seq=seq
          setBoard(b=>b?{...b,jobs:[value,...b.jobs.filter(x=>x.id!==value.id)]}:b)
        }})
      write('');await refresh()
    }catch(e){fail(err(e))}
    finally{controller.current=null;spin(false);props.busy(null)}
  }
  const all=(board?.jobs??[]).flatMap(j=>j.outputs.map(o=>({j,o})).reverse())
  const filtered=all.filter(({j,o})=>[o.name,o.text,o.model,o.id,j.title,...o.files].join(' ').toLowerCase().includes(query.toLowerCase()))
  const cur=filtered.find(x=>x.o.id===chosen)??filtered[0]
  const prev=cur?.j.outputs.find(o=>o.node===cur.o.node && o.version===cur.o.version-1)
  function inspect(id:string){pick(id);find('');go(1)}
  function switchJob(id:string){select(id);write('')}
  const ready=agents.some(([id])=>targets(id).length)&&!props.readOnly
  const dismiss=()=>{if(!controller.current)props.close()}
  const tick=board?.ledger.items.filter(t=>t.state==='approved'&&!t.job)??[]
  return <dialog className="ae" ref={dialog} onCancel={e=>{e.preventDefault();dismiss()}} onKeyDown={e=>e.stopPropagation()}>
    <header><div className="ae-word"><span className="ae-logo"><Repeat2 size={21}/></span><strong>{label("AzureEpoch")}</strong></div>
      <nav>{tabs.map((t,i)=>{const Icon=icons[i]!;return <button className={tab===i?'current':''} key={t} onClick={()=>go(i)}><Icon size={16}/>{label(t)}</button>})}</nav>
      <button className="ae-x" disabled={busy} onClick={dismiss} title={label("返回画布")}><X size={19}/></button></header>
    <div ref={content} className="ae-body">
      <div className="ae-breadcrumb"><span><Database size={14}/> {props.projectName}　/　{g.name}　{label("·　修订")} {revision}</span>
      {busy?<button className="warn" onClick={()=>controller.current?.abort()}><Square size={13}/>{label("停止运行")}</button>:<button onClick={dismiss}><ArrowLeft size={14}/>{label("返回画布")}</button>}</div>
      {error&&<p role="alert" className="ae-warning">{error}</p>}{notice&&<p className="ae-good">{notice}</p>}
      {!board&&!error&&<p>{label("正在读取本地记录…")}</p>}
      {board&&tab===0&&<>
      <section className="ae-banner"><div><div className="ae-kicker">{label("OFFLINE LAB　 /　01")}</div><h2>{label("重建课表，学习进度还在吗？")}</h2>
        <p>{label("故意让第一版丢失进度，观察复核者如何退回、复测和归档。仅使用本地样例。")}</p></div>
        <button disabled={busy} onClick={()=>void launch(true)} data-ae="demo"><Play size={15}/>{label("运行离线示例")}</button></section>
      <div className="ae-grid">
        <section><h3><Repeat2 size={18}/>{label("反馈边")} <small>{label(gate?'已配置':'当前画布')}</small></h3>
        {ready?<><fieldset disabled={busy}>
          <div className="ae-route">
            <label>{label("实现者")}<select value={p.worker} onChange={e=>patch({worker:e.target.value,reviewer:targets(e.target.value)[0]?.[0]??''})}>
              <option value="">{label("选择节点")}</option>{agents.map(([id,n])=><option key={id} value={id} disabled={!targets(id).length}>{n.name}</option>)}</select></label>
            <ArrowRight size={18}/><label>{label("复核者")}<select value={p.reviewer} onChange={e=>patch({reviewer:e.target.value})}>
              <option value="">{label("选择节点")}</option>{targets(p.worker).map(([id,n])=><option key={id} value={id}>{n.name}</option>)}</select></label>
          </div><div className="ae-return"><CornerDownLeft size={14}/> {label("复核未通过时，将证据退回实现者")}</div>
          <label>{label("验收条款")}<textarea rows={3} maxLength={6000} value={p.criteria} onChange={e=>patch({criteria:e.target.value})}/></label>
          <label>{label("候选正文必须包含的文本（可选）")}<input placeholder={label("精确匹配，优先于模型意见")} value={p.required} onChange={e=>patch({required:e.target.value})}/></label>
          <div className="ae-row">{([['rounds','最多轮数',10],['calls','启动上限',200],['minutes','总时限 / 分',240]] as const).map(([key,caption,max])=><label key={key}>{label(caption)}<input type="number" min={1} max={max} value={p[key]||''} onChange={e=>patch({[key]:Number(e.target.value)})}/></label>)}</div>
          <label>{label("资源预约")}<select value={p.ticket} onChange={e=>patch({ticket:e.target.value})}><option value="">{label("无需预约 · 使用现有模型")}</option>{p.ticket&&!tick.some(t=>t.id===p.ticket)&&<option value={p.ticket}>{label("预约不可用，请重新选择")}</option>}{tick.map(t=><option value={t.id} key={t.id}>{t.use} · {yuan(t.cost)}</option>)}</select></label>
          <p>{agents.map(([,n])=>n.type==='agent'?n.name+' · '+n.provider:'').join('　/　')}</p>
          {confirm&&<p className="ae-warning">{label("将使用已配置的真实模型运行。请确认工作目录和费用。")}<button onClick={()=>ask(false)}>{label("取消")}</button></p>}
          <p>{label("本次涉及")} {agents.length} {label("个可达 Agent，跳过")} {props.skip} {label("个未连接节点。调用画布已配置的模型，可能产生费用。预约仅供内部记账。")}</p>
          <div className="ae-row"><button onClick={()=>void policy(true).catch(e=>fail(err(e)))}>{label("保存反馈边")}</button><button className="primary" data-ae="run" onClick={()=>confirm?void launch(false):ask(true)}><Play size={14}/>{label(confirm?"确认真实运行":"启动反馈流程")}</button></div>
        </fieldset></>:<div className="ae-empty"><div className="ae-scheme"><FileText/><ArrowRight/><span>{label("实现者")}</span><ArrowRight/><span>{label("复核者")}</span></div>
          <h4>{label("从画布接入你的 Agent")}</h4><p>{label("添加一份输入和两个模型节点，依次连线。再从复核者拖回实现者，或回到这里选择退回目标。")}</p>
          <button disabled={busy} onClick={dismiss}>{label("打开画布")} <ArrowRight size={15}/></button></div>}
        {gate&&!props.readOnly&&<button disabled={busy} className="link" onClick={()=>void policy(false).catch(e=>fail(err(e)))}>{label("移除反馈边")}</button>}
        </section>
        <section><h3><ClipboardList size={18}/>{label("运行记录")} <small>{board.jobs.length} {label("次")}</small></h3>
          {!job?<div className="ae-empty"><CircleDot size={26}/><h4>{label("等待第一次执行")}</h4><p>{label("先运行上方离线示例，查看每轮产生的版本、判决和证据。")}</p></div>:<>
          <select aria-label={label("历史运行")} disabled={busy} value={job.id} onChange={e=>switchJob(e.target.value)}>{board.jobs.map(j=><option key={j.id} value={j.id}>{when(j.started)} · {j.title} · {j.id.slice(0,5)}</option>)}</select>
          <div className="ae-stats"><b className={'ae-'+job.state} data-ae="state">{job.state==='running'&&!busy?'中断待核对':label(status[job.state])}</b><span>{label("第")} {job.round} / {job.config.rounds} {label("轮")}</span><span>{label("启动")} {job.launches} / {job.config.calls}</span></div>
          <p>{job.demo?'模拟调用 · 不联网':job.metered?'已报告 '+job.tokens+' tokens，覆盖 '+job.metered+' 次调用':'用量未报告'}　·　{job.outputs.length} {label("份成果")}</p>
          {job.state==='running'&&!busy&&<p className="ae-warning">{label("上次退出时仍在执行。请核对外部状态，系统不会自动重发。")}</p>}
          <div className="ae-events">{[...job.entries].reverse().map((v,i)=><div key={i} className={'ae-'+v.kind}><div><b>{label("R")}{v.round}　{label(kind[v.kind])}</b><time>{when(v.at)}</time></div>
            {v.candidate?<button className="link" onClick={()=>inspect(v.candidate!)}>{v.text}</button>:<span>{v.text}</span>}</div>)}</div>
          {!busy&&job.state==='paused'&&job.resume&&job.revision===revision&&!props.readOnly&&<><textarea placeholder={label("补充资料，按原额度进入下一轮")} value={note} onChange={e=>write(e.target.value)}/><button className="primary" disabled={!note.trim()} onClick={()=>void launch(job.demo,job)}>{label("补充并继续")}</button></>}
          <div className="ae-row"><button onClick={()=>{if(job.outputs.length)inspect(job.outputs.at(-1)!.id);else go(1)}}>{label("查看成果")}</button><button onClick={()=>exportData(job)}><Download size={14}/>{label("导出记录")}</button></div></>}
        </section>
      </div></>}
      {board&&tab===1&&<><div className="ae-row"><input type="search" value={query} onChange={e=>find(e.target.value)} placeholder={label("搜索当前工作流的正文、文件、模型或编号")}/><button disabled={!filtered.length} onClick={()=>exportData(filtered.map(x=>x.o))}><Download size={15}/>{label("导出")} {filtered.length} {label("份")}</button></div>
        <div className="ae-grid archive"><section className="ae-list">{!filtered.length&&<p>{label("没有匹配的反馈流程成果。")}</p>}{filtered.map(({j,o})=><button key={o.id} className={cur?.o.id===o.id?'selected':''} onClick={()=>pick(o.id)} onDoubleClick={()=>pick(o.id)}><strong>{o.name}　v{o.version} <small>{j.demo?'离线':'R'+o.round}</small></strong><span>{when(o.at)} · {o.text.slice(0,65)}</span></button>)}</section>
          <section>{cur?<><h3>{cur.o.name} · v{cur.o.version}<small>{cur.o.model}</small></h3><p>{cur.j.config.criteria}</p>
            {cur.j.entries.filter(v=>v.decision&&v.candidate===cur.o.id).map(v=><p key={v.at} className={'ae-'+v.kind}>{label(kind[v.kind])}　{v.text}</p>)}
            <div className="ae-compare">{prev&&<div><b>{label("上一版 v")}{prev.version}</b><pre>{prev.text}</pre></div>}<div><b>{label("当前版本 v")}{cur.o.version}</b><pre>{cur.o.text||'仅文件输出'}</pre></div></div>
            <p>{label("编号")}　{cur.o.id}</p>{cur.o.files.length>0&&<p>{label("文件")}　{cur.o.files.join('、')}{label("（在原项目查看）")}</p>}
            {cur.o.parents.map(id=><button key={id} className="link" onClick={()=>inspect(id)}>{label("上游")}　{id}</button>)}
            <div className="ae-row"><button onClick={()=>{switchJob(cur.j.id);go(0)}}>{label("返回本次运行")}</button><button onClick={()=>exportData(cur.o)}>{label("导出 JSON")}</button></div></>:<p>{label("点击左侧版本，查看证据与上游依赖。")}</p>}</section></div></>}
      {board&&tab===2&&<Notes notes={board.notes} submit={async n=>{await window.epoch.note(project,flow,n);await refresh()}} fail={fail}/>}
      {board&&tab===3&&<Budget ledger={board.ledger} locked={busy} submit={async a=>{await window.epoch.account(project,a);await refresh()}} fail={fail}/>}
    </div>
    <footer><span>{label("AzureEpoch　0.1.0　·　基于 AgentFlow　0.2.0")}</span><span>{label("本地 SQLite　 /　AGPL-3.0-only")}</span></footer>
  </dialog>
}


function Notes({notes,submit,fail}:{notes:Memo[];submit:(n:Memo)=>Promise<void>;fail:(v:string)=>void}){
  const [from,author]=useState('我'),[to,target]=useState('全组'),[text,edit]=useState(''),[type,choose]=useState<Memo['kind']>('汇报')
  return <div className="ae-grid"><section><h3>{label("新增协作记录")}</h3><p>{label("任意成员之间都可以登记消息。仅写入本地，不会唤醒模型或改变依赖。")}</p>
    <label>{label("类型")}<select value={type} onChange={e=>choose(e.target.value as Memo['kind'])}><option value="汇报">{label("汇报")}</option><option value="求助">{label("求助")}</option><option value="答复">{label("答复")}</option></select></label>
    <div className="ae-row"><label>{label("来自")}<input value={from} onChange={e=>author(e.target.value)}/></label><label>{label("接收方")}<input value={to} onChange={e=>target(e.target.value)}/></label></div>
    <textarea rows={6} value={text} onChange={e=>edit(e.target.value)} placeholder={label("进展、遇到的问题或需要的材料")}/>
    <button className="primary" disabled={!text.trim()} onClick={()=>{fail('');void submit({id:crypto.randomUUID(),at:Date.now(),kind:type,from,to,text}).then(()=>edit('')).catch(e=>fail(err(e)))}}>{label("登记")}{type}</button></section>
    <section><h3>{label("协作记录")} <small>{notes.length} {label("条")}</small></h3>{!notes.length&&<p>{label("等待第一条记录。")}</p>}{notes.map(n=><article key={n.id}><strong>{n.kind}　{n.from} → {n.to}</strong><p>{n.text}</p><time>{when(n.at)}</time> <button className="link" onClick={()=>{choose('答复');target(n.from);author(n.to==='全组'?'我':n.to)}}>{label("答复")}</button></article>)}</section></div>
}
const ticketStatus={pending:'待审',approved:'已预留',rejected:'已拒绝',released:'已释放',settled:'已结算'}
function Budget({ledger:b,locked,submit,fail}:{ledger:Ledger;locked:boolean;submit:(a:Action)=>Promise<void>;fail:(v:string)=>void}){
  const [cap,setCap]=useState(String(b.cap/100)),[amount,setAmount]=useState(''),[who,setWho]=useState('我'),[use,purpose]=useState('')
  const [actual,setActual]=useState<Record<string,string>>({})
  const sums=total(b)
  function send(a:Action){fail('');void submit(a).then(()=>{if(a.type==='request'){purpose('');setAmount('')}}).catch(e=>fail(err(e)))}
  return <><div className="ae-metrics">{Object.entries({'项目总额':b.cap,'当前可用':sums.available,'已预留':sums.held,'已结算':sums.spent}).map(([k,v])=><section key={k}><p>{label(k)}</p><strong>{yuan(v)}</strong></section>)}</div>
    <div className="ae-grid"><section><h3>{label("项目预算")}</h3><p>{label("手工记录人民币金额。批准后预留额度，可绑定一次反馈任务。不会付费、租机或限制外部模型实际扣款。")}</p>
    <fieldset disabled={locked}><div className="ae-row"><input aria-label={label("预算上限")} inputMode="decimal" value={cap} onChange={e=>setCap(e.target.value)}/><button data-ae="cap" onClick={()=>send({type:'cap',amount:cents(cap)})}>{label("设置总额")}</button></div>
    <h4>{label("提交资源申请")}</h4><div className="ae-row"><label>{label("申请人")}<input value={who} onChange={e=>setWho(e.target.value)}/></label><label>{label("预计金额 / 元")}<input value={amount} placeholder="0.00" onChange={e=>setAmount(e.target.value)}/></label></div>
    <label>{label("资源规格和用途")}<textarea rows={3} value={use} onChange={e=>purpose(e.target.value)} placeholder={label("例如：1 张 GPU × 2 小时，回归实验")}/></label>
    <button className="primary" data-ae="request" onClick={()=>send({type:'request',who,use,amount:cents(amount)})}>{label("提交申请")}</button></fieldset></section>
    <section><h3>{label("审批与结算")} <small>{b.items.length} {label("笔")}</small></h3>{!b.items.length&&<p>{label("尚无申请。仅在需要额外资源时登记。")}</p>}
    <fieldset disabled={locked}>{b.items.map(t=><article key={t.id}><strong>{label(ticketStatus[t.state])}　{yuan(t.actual??t.cost)}　·　{t.who}</strong><p>{t.use}</p><time>{when(t.time)}　{t.job?'任务 '+t.job.slice(0,5):''}</time>
      {t.state==='pending'&&<div className="ae-row"><button onClick={()=>send({type:'reject',id:t.id})}>{label("拒绝")}</button><button className="primary" data-ae="approve" onClick={()=>send({type:'approve',id:t.id})}><Check size={14}/>{label("批准预留")}</button></div>}
      {t.state==='approved'&&<div className="ae-row"><button onClick={()=>send({type:'release',id:t.id})}>{label("释放")}</button><input aria-label={label("实际金额")} value={actual[t.id]??''} placeholder={label("实耗 / 元")} onChange={e=>setActual({...actual,[t.id]:e.target.value})}/><button onClick={()=>send({type:'settle',id:t.id,amount:cents(actual[t.id]??'')})}>{label("结算")}</button></div>}
    </article>)}</fieldset></section></div></>
}

