// AzureEpoch additions · 2026-12-22 · AGPL-3.0-only
import type { Job,Policy } from './epoch'
export type Ticket={id:string;who:string;use:string;cost:number;time:number;state:'pending'|'approved'|'rejected'|'settled'|'released';job?:string;actual?:number;updated?:number}
export type Ledger={cap:number;items:Ticket[]}
export type Action={type:'cap';amount:number}|{type:'request';who:string;use:string;amount:number}|{type:'approve'|'reject'|'release'|'settle';id:string;amount?:number}
export type Memo={id:string;at:number;kind:'汇报'|'求助'|'答复';from:string;to:string;text:string}
export type Board={notes:Memo[];jobs:Job[];policy?:Policy;ledger:Ledger}
export function total(b:Ledger){
  const held=b.items.reduce((v,x)=>v+(x.state==='approved'?x.cost:0),0)
  const spent=b.items.reduce((v,x)=>v+(x.actual??0),0)
  return {held,spent,available:b.cap-held-spent}
}
export function money(n:number){if(!Number.isSafeInteger(n)||n<0||n>100000000000)throw Error('金额需精确到分，范围为 0 到 10 亿元。');return n}
export function update(b:Ledger,a:Action):Ledger {
  b=structuredClone(b)
  if(a.type==='cap'){
    b.cap=money(a.amount)
    if(total(b).available<0)throw Error('上限不能低于已用和已预留总额。')
  } else if(a.type==='request'){
    if(!a.who.trim()||!a.use.trim()||!money(a.amount))throw Error('请填写申请人、用途和正金额。')
    b.items.unshift({id:crypto.randomUUID(),who:a.who.trim(),use:a.use.trim(),cost:a.amount,time:Date.now(),state:'pending'})
  } else {
    const t=b.items.find(x=>x.id===a.id)
    if(!t) throw Error('申请不存在。')
    if(t.state==='pending'&&a.type==='approve'){
      if(t.cost>total(b).available)throw Error('项目可用预算不足。')
      t.state='approved'
    } else if(t.state==='pending'&&a.type==='reject') t.state='rejected'
    else if(t.state==='approved'&&a.type==='release')t.state='released'
    else if(t.state==='approved'&&a.type==='settle'){
      if(money(a.amount!)>t.cost)throw Error('实耗超过预留，请核对金额并另记差额。')
      t.actual=a.amount; t.state='settled'
    } else throw Error('申请状态已变化，请刷新。')
    t.updated=Date.now()
  }
  return b
}
export type EpochAPI = {
  note:(project:string,flow:string,n:Memo)=>Promise<void>
  getPolicy:(project:string,flow:string)=>Promise<Policy|undefined>
  load:(project:string,flow:string)=>Promise<Board>
  save:(project:string,flow:string,job:Job,seq:number)=>Promise<number>
  policy:(project:string,flow:string,p?:Policy)=>Promise<void>
  account:(project:string,action:Action)=>Promise<Ledger>
}

