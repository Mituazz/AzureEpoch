// AzureEpoch · 2026-12-22 · AGPL-3.0-only
const { createCanvas }=require('@napi-rs/canvas'), fs=require('node:fs'),path=require('node:path')
const sizes=[16,32,48,64,128,256]
function draw(s){
 const canvas=createCanvas(s,s), c=canvas.getContext('2d')
 c.scale(s/100,s/100)
 const g=c.createLinearGradient(10,0,90,95);g.addColorStop(0,'#478dff');g.addColorStop(1,'#1542ba')
 c.fillStyle=g;c.beginPath();c.roundRect(1,1,98,98,24);c.fill()
 c.lineWidth=8;c.lineCap='round';c.lineJoin='round'
 for(const i of [0,1]){
 c.strokeStyle=i?'#9be9ff':'#ffffff'
 c.beginPath();c.moveTo(22,47);c.quadraticCurveTo(22,30,39,30);c.lineTo(75,30);c.lineTo(63,18);c.moveTo(75,30);c.lineTo(63,42);c.stroke()
 c.translate(100,100);c.rotate(Math.PI)
 }
 return canvas.toBuffer('image/png')
}
const root=path.join(__dirname,'../src/assets')
fs.writeFileSync(path.join(root,'app-icon.png'),draw(512))
const hdr=Buffer.alloc(6+16*sizes.length)
hdr.writeUInt16LE(1,2);hdr.writeUInt16LE(sizes.length,4)
let offset=hdr.length
const chunks=sizes.map((s,i)=>{
 const b=draw(s),p=6+i*16
 hdr[p]=hdr[p+1]=s%256;hdr.writeUInt16LE(1,p+4);hdr.writeUInt16LE(32,p+6)
 hdr.writeUInt32LE(b.length,p+8);hdr.writeUInt32LE(offset,p+12);offset+=b.length
 return b
})
fs.writeFileSync(path.join(root,'app-icon.ico'),Buffer.concat([hdr,...chunks]))

