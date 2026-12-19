// Only a device preference lives in this tab. No audio, hardware IDs or labels go to the server.
export const input={id:'',label:''}
export const localAvailable=!!(window.isSecureContext&&navigator.mediaDevices?.getUserMedia&&
  window.AudioContext&&window.AudioWorkletNode&&window.WebAssembly&&window.Worker)
// Unlock Web Audio during the click. This creates no microphone track.
export function audioSession(){
  const ctx=new AudioContext()
  ctx.resume().catch(()=>{})
  return ctx
}
export function constraints(id){
  return {audio:id?{deviceId:{exact:id}}:true,video:false}
}
export function choose(select){
  input.id=select.value
  input.label=input.id?select.selectedOptions[0].textContent:''
}
export async function listInputs(select){
  if(!select||document.hidden)return
  const token=Symbol()
  select.scan=token
  let list=[]
  try{list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default')}catch{}
  if(!select.isConnected||select.scan!==token)return
  select.replaceChildren(new Option('瀏覽器預設麥克風',''))
  list.forEach((d,i)=>select.add(new Option(d.label||'麥克風 '+(i+1),d.deviceId)))
  if(input.id&&!list.some(d=>d.deviceId===input.id))select.add(new Option('請確認連接 · '+input.label,input.id))
  select.value=input.id
}
const tracksOff=stream=>stream?.getTracks().forEach(t=>t.stop())
const modelFailure='中文模型載入失敗。請確認已啟動新版會議伺服器、offline 資料夾完整，且瀏覽器允許網站儲存空間。可改選「裝置端中文（輕量）」或手動輸入。'
const errors={
  NotAllowedError:'未取得麥克風權限，請在瀏覽器及系統設定中允許麥克風。',
  NotFoundError:'找不到麥克風，請確認連接後重新選擇。',
  OverconstrainedError:'所選麥克風無法使用，請重新選擇或改用預設麥克風。',
  NotReadableError:'無法讀取麥克風，請確認是否有其他程式獨佔裝置。'
}
// The recognizer runs in a dedicated worker. Each chunk and each remove command
// produces exactly one ordered response. Manual switches drain the old
// recognizer before changing attribution, without closing the microphone.
export class DeviceRecognition {
  pending=[]
  serial=0
  id=''
  closed=false
  draining=false
  constructor(id,phase,meter,ctx,engine='device'){
    this.enhanced=engine==='device'
    this.ctx=ctx
    this.device=id
    this.phase=phase
    this.meter=meter
  }
  async start(){
    try{
      this.phase(this.enhanced?'載入增強模型':'載入輕量模型')
      this.timeout=setTimeout(()=>this.fail(modelFailure),180000)
      const ready=new Promise((resolve,reject)=>{
        const w=this.worker=this.enhanced?new Worker('./offline/x-worker.mjs',{type:'module'}):new Worker('./offline/vosk-worker.js')
        w.onerror=()=>this.fail(this.active?'裝置端辨識中斷，請核對最後一段並重新啟動。':modelFailure)
        w.onmessage=({data})=>{
          if(this.closed||!data)return
          if(data.event==='error')return this.fail(this.active?'裝置端無法辨識，請核對最後一段或改用手動輸入。':modelFailure)
          if(data.event==='load')return data.result?resolve():reject(new Error('load'))
          if(data.event==='result'||data.event==='partialresult')this.receive(data)
        }
        if(!this.enhanced)w.postMessage({action:'set',key:'logLevel',value:-1})
        w.postMessage(this.enhanced?{action:'load'}:{action:'load',modelUrl:'/offline/cn-022.tar.gz'})
      })
      const [cc]=await Promise.all([import('./offline/cn2t.mjs'),ready])
      if(this.closed)return
      this.convert=cc.Converter({from:'cn',to:'tw'})
      clearTimeout(this.timeout)
      this.phase('準備麥克風')
      this.timeout=setTimeout(()=>this.fail('麥克風啟動逾時，請檢查授權並重新啟動。'),30000)
      // Use the browser's native rate so capture also works on systems that
      // cannot join audio nodes at different sample rates. The model resamples.
      this.ctx??=audioSession()
      const ctx=this.ctx
      await Promise.all([ctx.resume(),ctx.audioWorklet.addModule('./capture.mjs')])
      if(this.closed||document.hidden)return this.abort()
      const stream=await navigator.mediaDevices.getUserMedia(constraints(this.device))
      if(this.closed||document.hidden){tracksOff(stream);return this.abort()}
      this.stream=stream
      const track=stream.getAudioTracks()[0]
      if(!track||track.readyState!=='live')return this.fail(errors.NotFoundError)
      track.addEventListener('ended',()=>this.fail('麥克風已中斷。請檢查連接並重新選擇裝置，核對最後一段。'),{once:true})
      this.source=ctx.createMediaStreamSource(stream)
      const node=this.node=new AudioWorkletNode(ctx,'meeting-input',{channelCount:1,channelCountMode:'explicit'})
      node.onprocessorerror=()=>this.fail('裝置音訊處理中斷，請重新啟動。')
      this.create()
      this.active=true
      this.lastInput=Date.now()
      this.watch=setInterval(()=>{
        if(Date.now()-this.lastInput>5000)this.fail('收音中斷，請檢查麥克風及瀏覽器權限後重新啟動。')
      },1000)
      node.port.onmessage=({data})=>{
        if(!this.active||this.closed||this.draining||document.hidden)return
        this.lastInput=Date.now()
        if(this.pending.length>=160)return this.fail('此裝置辨識速度跟不上收音，已停止。請核對最後一段或改用手動輸入。')
        let sum=0
        for(const v of data)sum+=v*v
        const rms=Math.sqrt(sum/data.length)/32768
        const db=20*Math.log10(Math.max(rms,1e-5))
        this.meter(track.label||'預設麥克風',Math.max(0,Math.min(100,Math.round(100+db*100/60))),db)
        this.pending.push(null)
        this.worker.postMessage({action:'audioChunk',recognizerId:this.id,sampleRate:ctx.sampleRate,data},[data.buffer])
      }
      this.source.connect(node).connect(ctx.destination)
      clearTimeout(this.timeout)
      this.onstart()
    }catch(e){
      if(!this.closed)this.fail(errors[e.name]||(this.convert?'無法啟動裝置音訊。請用最新版 Chrome 或 Edge 開啟本機網址或 HTTPS，確認麥克風已授權。':modelFailure))
    }
  }
  create(){
    this.id=String(++this.serial)
    this.worker.postMessage({action:'create',recognizerId:this.id,sampleRate:this.ctx.sampleRate})
  }
  receive({event,result}){
    const after=this.pending.shift()
    const final=event==='result'
    const raw=(final?result.text:result.partial)||''
    const text=raw.trim().replace(/(\p{Script=Han})\s+(?=\p{Script=Han})/gu,'$1')
    if(final||this.previous!==text){
      this.previous=final?'':text
      const transcript=text?this.convert(text):''
      this.onresult({resultIndex:0,results:[Object.assign([{transcript}],{isFinal:final})]})
    }
    after?.()
  }
  finishSegment(after){
    this.pending.push(after)
    this.worker.postMessage({action:'remove',recognizerId:this.id})
  }
  switchSpeaker(done){
    if(!this.active||this.draining||this.closed)return done()
    this.finishSegment(done)
    this.create()
  }
  releaseInput(){
    this.active=false
    clearTimeout(this.timeout)
    clearInterval(this.watch)
    tracksOff(this.stream)
    this.stream=null
    this.source?.disconnect()
    this.node?.port.close()
    this.node?.disconnect()
    if(this.ctx&&this.ctx.state!=='closed')this.ctx.close().catch(()=>{})
    this.ctx=null
    this.meter('',0)
  }
  stop(){
    if(this.closed||this.draining)return
    if(!this.active)return this.abort()
    this.draining=true
    this.releaseInput()
    this.finishSegment(()=>this.abort())
  }
  fail(message){
    if(this.closed)return
    this.onerror({error:'device',message})
    this.abort()
  }
  abort(){
    if(this.closed)return
    this.closed=true
    this.releaseInput()
    this.worker?.terminate()
    this.pending=[]
    this.onend()
  }
}

