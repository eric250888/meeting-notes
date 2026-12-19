// Synthetic Mandarin introductions only. The same PCM is decoded by both
// real workers in an isolated browser. No microphone, user recordings or cloud API.
import {createRequire} from 'node:module'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {openStore} from './store.mjs'
import {serve} from './server.mjs'
import {formatSpeech,routeSpeech} from './analysis.mjs'
import {Converter} from './offline/cn2t.mjs'
const traditional=Converter({from:'cn',to:'tw'})
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright')
const people=['張仲賢','陳柏宇','李心怡','林以安','黃子豪','蔡雅婷','吳冠廷','王小美']
const pairs=[{heard:'阿賢',name:people[0]},{heard:'小宇',name:people[1]}]
const names=[...people,'阿賢','小宇']
const sentences=names.map(n=>n+'報告，今天我們測試系統。')
const r=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('name-synth.ps1',import.meta.url))],
  {windowsHide:true,env:{...process.env,MEETING_TEST_PHRASE:Buffer.from(JSON.stringify(sentences)).toString('base64')},maxBuffer:60000000})
if(r.status!==0)throw Error('需要 Windows 本機 zh-TW 合成語音。'+r.stderr?.toString().slice(0,400))
const inputs=r.stdout.toString().trim().split(/\r?\n/).map(raw=>{
  const b=Buffer.from(raw,'base64'),i=b.indexOf('data')+8
  assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt16LE(34),16)
  return {rate:b.readUInt32LE(24),base64:b.subarray(i,i+b.readUInt32LE(i-4)).toString('base64')}
})
const db=openStore(':memory:'),password=await db.init(true)
const {origin,server}=await serve(db,{port:0,demo:true})
let browser
try{
  browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||'chrome'})
  const p=await browser.newPage()
  p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))})
  p.on('pageerror',e=>console.log(e.message.slice(0,200)))
  await p.goto(origin)
  await p.fill('#login [name=name]','admin')
  await p.fill('#login [name=password]',password)
  await p.click('#login .primary')
  await p.waitForSelector('.reports')
  const report=[]
  for(const x of [true,false]){
    const result=await p.evaluate(async({x,inputs})=>{
      const w=x?new Worker('./offline/x-worker.mjs',{type:'module'}):new Worker('./offline/vosk-worker.js')
      const send=(action,fields={})=>w.postMessage({action,recognizerId:'1',...fields})
      function receive(done){
        return new Promise((resolve,reject)=>{
          const deadline=setTimeout(()=>reject(new Error('timeout')),30000)
          w.onerror=e=>reject(new Error(e.message||'worker error'))
          w.onmessage=({data:d})=>{
            if(!d)return
            if(d.event==='error')reject(new Error((d.reason||d.error||'recognizer error').slice(0,200)))
            if(done(d)){clearTimeout(deadline);resolve()}
          }
        })
      }
      const ready=receive(d=>d.event==='load')
      send('set',{key:'logLevel',value:-1})
      send('load',{modelUrl:'/offline/cn-022.tar.gz'})
      await ready
      const all=[]
      for(const {base64,rate:sampleRate} of inputs){
        const bytes=Uint8Array.from(atob(base64),v=>v.charCodeAt(0))
        const pcm=Float32Array.from(new Int16Array(bytes.buffer))
        let n=0,text=''
        const finished=receive(d=>{
          if(!['result','partialresult'].includes(d.event))return
          if(d.result.text)text+=d.result.text
          return --n===0
        })
        send('create',{sampleRate})
        for(let i=0;i<pcm.length;i+=512){n++;send('audioChunk',{sampleRate,data:pcm.slice(i,i+512)})}
        n++;send('remove')
        await finished
        all.push(text)
      }
      w.terminate()
      return all
    },{x,inputs})
    const rows=result.map((raw,i)=>{
      const text=traditional(raw.replace(/\s+/gu,''))
      const target=people[i%names.length%people.length]
      const strict=routeSpeech(text,people,'',pairs).speaker
      const aided=formatSpeech(text,{people,pairs}).speaker
      return {voice:1+Math.floor(i/names.length),target,text,strict,aided}
    })
    const measure=key=>({correct:rows.filter(r=>r[key]===r.target).length,wrong:rows.filter(r=>r[key]&&r[key]!==r.target).length,unknown:rows.filter(r=>!r[key]).length})
    const metrics={engine:x?'X-ASR':'Vosk',size:rows.length,strict:measure('strict'),aided:measure('aided')}
    report.push({metrics,rows})
    console.log(metrics)
    console.log(rows.filter(r=>r.voice===1).map(r=>[r.target,r.text,r.aided]))
    if(process.env.REPORT_DIR){
      mkdirSync(process.env.REPORT_DIR,{recursive:true})
      writeFileSync(join(process.env.REPORT_DIR,'names.json'),JSON.stringify(report,null,2))
    }
  }
  assert.ok(report[0].metrics.aided.correct>=report[0].metrics.strict.correct)
  assert.equal(report[0].metrics.aided.wrong,0)
}finally{await browser?.close();server.close();db.close()}

