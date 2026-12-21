// AzureEpoch 0.1.0 · 2026-12-22 · AGPL-3.0-only
// Run from the repository root after stage:release on Windows x64.
const fs=require('node:fs'),path=require('node:path'),pe=require('resedit')
const runtime=path.resolve(process.argv[2] || 'node_modules/electron/dist')
const dest=path.resolve(process.argv[3] || 'dist/AzureEpoch')
if(!fs.existsSync(path.join(runtime,'electron.exe')) || !fs.existsSync('apps/desktop/release/app/out/main/index.js')) throw Error('Build and stage before packaging.')
if(fs.existsSync(dest)) throw Error('Choose a new output directory.')
const icon=pe.Data.IconFile.from(fs.readFileSync('apps/desktop/src/assets/app-icon.ico'))
const exe=pe.NtExecutable.from(fs.readFileSync(path.join(runtime,'electron.exe')))
const res=pe.NtExecutableResource.from(exe)
pe.Resource.IconGroupEntry.replaceIconsForResource(res.entries,1,1033,icon.icons.map(i=>i.data))
const vi=pe.Resource.VersionInfo.fromEntries(res.entries)[0]
vi.setFileVersion(0,1,0,0,1033)
vi.setProductVersion(0,1,0,0,1033)
vi.setStringValues({lang:1033,codepage:1200},{ProductName:'AzureEpoch',FileDescription:'AzureEpoch',InternalName:'AzureEpoch',OriginalFilename:'AzureEpoch.exe',CompanyName:'AzureEpoch contributors'})
vi.outputToResourceEntries(res.entries)
res.outputResource(exe)
fs.cpSync(runtime,dest,{recursive:true,filter:f=>!['electron.exe','default_app.asar','resources'].includes(path.basename(f))})
fs.writeFileSync(path.join(dest,'AzureEpoch.exe'),Buffer.from(exe.generate()))
fs.cpSync('apps/desktop/release/app',path.join(dest,'resources/app'),{recursive:true})
for(const file of ['AZUREEPOCH.md','NOTICE','THIRD_PARTY_NOTICES.md'])fs.copyFileSync(file,path.join(dest,file))
fs.copyFileSync('LICENSE',path.join(dest,'LICENSE-AGPL.txt'))
console.log(dest)

