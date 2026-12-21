// AzureEpoch additions · 2026-12-22 · AGPL-3.0-only
import { DatabaseSync } from 'node:sqlite'
import { update,type Ledger,type EpochAPI } from '../shared/epoch-ledger'
import type { Job } from '../shared/epoch'
export function openEpoch(file:string){
  const db=new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=3500;
    CREATE TABLE IF NOT EXISTS epoch(project TEXT,flow TEXT,id TEXT,seq INTEGER,body TEXT,PRIMARY KEY(project,flow,id));
    CREATE TABLE IF NOT EXISTS accounts(project TEXT PRIMARY KEY,body TEXT);
    CREATE TABLE IF NOT EXISTS notes(project TEXT,flow TEXT,id TEXT PRIMARY KEY,body TEXT);
    CREATE TABLE IF NOT EXISTS policies(project TEXT,flow TEXT,body TEXT,PRIMARY KEY(project,flow));`)
  function atomic<T>(fn:()=>T){
    db.exec('BEGIN IMMEDIATE')
    try {const r=fn();db.exec('COMMIT');return r} catch(e){db.exec('ROLLBACK');throw e}
  }
  const read=(project:string):Ledger=>JSON.parse(String(db.prepare('SELECT body FROM accounts WHERE project=?').get(project)?.body??'{"cap":0,"items":[]}'))
  function write(project:string,ledger:Ledger){
    db.prepare('INSERT OR REPLACE INTO accounts VALUES(?,?)').run(project,JSON.stringify(ledger));return ledger
  }
  const api:EpochAPI={
    async note(project,flow,n) {
      if(!n.text.trim()||!n.from.trim()||!n.to.trim())throw Error('请填写双方和内容。')
      db.prepare('INSERT INTO notes VALUES(?,?,?,?)').run(project,flow,n.id,JSON.stringify(n))
    },
    async getPolicy(project,flow){
      return JSON.parse(String(db.prepare('SELECT body FROM policies WHERE project=? AND flow=?').get(project,flow)?.body??'null'))??undefined
    },
    async load(project,flow) {
      const jobs=db.prepare('SELECT body,seq FROM epoch WHERE project=? AND flow=? ORDER BY rowid DESC').all(project,flow)
        .map(row=>({...JSON.parse(String(row.body)),seq:Number(row.seq)}) as Job)
      const policy=JSON.parse(String(db.prepare('SELECT body FROM policies WHERE project=? AND flow=?').get(project,flow)?.body??'null'))
      const notes=db.prepare('SELECT body FROM notes WHERE project=? AND flow=? ORDER BY rowid DESC').all(project,flow).map(r=>JSON.parse(String(r.body)))
      return {jobs,notes,policy,ledger:read(project)}
    },
    async policy(project,flow,p) {
      if(!p) db.prepare('DELETE FROM policies WHERE project=? AND flow=?').run(project,flow)
      else db.prepare('INSERT OR REPLACE INTO policies VALUES(?,?,?)').run(project,flow,JSON.stringify(p))
    },
    async account(project,a) {return atomic(()=>write(project,update(read(project),a)))},
    async save(project,flow,j,seq) {
      return atomic(()=>{
        const row=db.prepare('SELECT seq,body FROM epoch WHERE project=? AND flow=? AND id=?').get(project,flow,j.id)
        if((row?.seq??0)!==seq)throw Error('执行记录已更新，已阻止重复提交。请重新打开工作台。')
        const prior:Job|undefined=row?JSON.parse(String(row.body)):undefined
        if(prior && (prior.state!=='running'&&!(prior.state==='paused'&&prior.resume) || prior.launches>j.launches || prior.round>j.round || JSON.stringify(prior.config)!==JSON.stringify(j.config)))
          throw Error('此记录不能覆盖。')
        if(!j.demo && j.config.ticket && (!prior||prior.state==='paused')){
          const ledger=read(project), t=ledger.items.find(x=>x.id===j.config.ticket)
          if(t?.state!=='approved'||(t.job&&t.job!==j.id))throw Error('请选择未占用的已批准资源。')
          t.job=j.id; write(project,ledger)
        }
        db.prepare('INSERT INTO epoch VALUES(?,?,?,?,?) ON CONFLICT(project,flow,id) DO UPDATE SET seq=excluded.seq,body=excluded.body')
          .run(project,flow,j.id,seq+1,JSON.stringify(j))
        return seq+1
      })
    }
  }
  return {api,close:()=>db.close()}
}

