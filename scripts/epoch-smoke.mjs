// AzureEpoch · 2026-12-22. Append to a temporary copy of the bundled Electron entry for a local UI check.
import { writeFileSync as aeWrite, appendFileSync as aeAppend } from 'node:fs'
const aeOut=process.env.AE_OUT+'/'
const aeLog=s=>aeAppend(aeOut+'smoke.txt',s+'\n')
aeWrite(aeOut+'smoke.txt','starting\n')
const aeNap=ms=>new Promise(r=>setTimeout(r,ms))
app.whenReady().then(async()=>{
  let w
  for(let i=0;i<130&&!w;i++){await aeNap(100);w=BrowserWindow.getAllWindows()[0]}
  if(!w)throw Error('No window')
  w.webContents.setBackgroundThrottling(false)
  const run=js=>w.webContents.executeJavaScript(js)
  const mockCalls=[]
  ipcMain.removeHandler('agentflow:llm:invoke')
  ipcMain.handle('agentflow:llm:invoke',(_,q)=>{
    const prompt=q.messages.map(x=>x.content).join('\n')
    const v=prompt.match(/\{"candidate":.*"evidence":.*?\}/)
    mockCalls.push(v?'review':'implementation')
    const content=v?JSON.stringify({...JSON.parse(v[0]),verdict:mockCalls.length===2?'revise':'pass',evidence:'fix progress'}):prompt.includes('fix progress')?'progress:72':'progress:0'
    const name=v?'verdict.json':'solution.txt'
    const files=q.outputDirectory?[{name,relativePath:name,mimeType:'text/plain',mode:'text',content,size:content.length}]:undefined
    return {content:v?'verdict written':content,providerId:q.providerId,model:q.model,files}
  })
  const shot=async name=>{await aeNap(530);w.webContents.invalidate();await aeNap(150);aeWrite(aeOut+name+'.png',(await w.webContents.capturePage(undefined,{stayHidden:true})).resize({width:1100}).toPNG())}
  for(let i=0;i<60;i++){
    await aeNap(160)
    if(await run("!!document.querySelector('.ae-trigger')").catch(()=>false))break
  }
  await run("if(!document.querySelector('dialog.ae'))document.querySelector('.ae-trigger')?.click()")
  await aeNap(400)
  aeLog(await run("document.body.innerText.slice(-660)"))
  await shot('home')
  await run("document.querySelector('[data-ae=demo]').click()")
  for(let i=0;i<65;i++){
    await aeNap(160)
    if(await run("document.querySelector('[data-ae=state]')?.textContent==='已验收'"))break
  }
  await shot('result')
  aeLog(await run("document.querySelector('dialog.ae')?.innerText.slice(-650)"))
  if(!await run("document.querySelector('[data-ae=state]')?.textContent==='已验收'"))throw Error('Demo failed')
  await run("document.querySelectorAll('.ae nav button')[1].click()")
  await aeNap(160)
  await run("Array.from(document.querySelectorAll('.ae-list button')).find(b=>b.innerText.includes('实现者')&&b.innerText.includes('v2')).click()")
  await shot('archive')
  if(!await run("document.querySelectorAll('.ae-compare pre').length===2"))throw Error('Compare failed')
  await run("document.querySelectorAll('.ae nav button')[3].click()")
  await shot('budget')
  await run("document.querySelector('.ae-x').click()")
  await shot('editor')
  await run("document.querySelector('.ae-trigger').click()")
  await aeNap(400)
  if(!await run("document.querySelector('[data-ae=state]')?.textContent==='已验收'"))throw Error('Reload failed')
  await run("document.querySelector('[data-ae=run]').click()")
  await aeNap(320)
  aeLog(await run("document.querySelector('[data-ae=run]').outerHTML.slice(0,130)+' '+document.querySelector('[data-ae=run]').textContent"))
  await run("document.querySelector('[data-ae=run]').click()")
  for(let i=0;i<24;i++){
    await aeNap(160)
    if(mockCalls.length===4&&await run("document.querySelector('[data-ae=state]')?.textContent==='已验收'"))break
  }
  aeLog(await run("document.querySelector('.ae').innerText.slice(0,355)"))
  aeLog('IPC mock '+JSON.stringify(mockCalls))
  aeLog(await run("document.querySelector('.ae').innerText.slice(-560)"))
  if(mockCalls.length!==4||!await run("document.querySelector('[data-ae=state]')?.textContent==='已验收'"))throw Error('Desktop feedback failed')
  await run("document.querySelector('.ae-x').click()")
  await aeNap(500)
  await shot('canvas1');await shot('canvas')
  if(!await run("document.body.innerText.includes('退回 · 最多')"))throw Error('Return edge missing')
  aeLog('PASS')
  app.exit(0)
}).catch(e=>{aeLog(String(e));app.exit(1)})
