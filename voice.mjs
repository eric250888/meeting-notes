import {localAvailable,DeviceRecognition,audioSession,input,choose,listInputs,constraints} from './device.mjs'
import {routeSpeech,couldStartName,formatSpeech} from './analysis.mjs'
// Manual switches drain the previous recognizer. Spoken switches use finalized text in-place.
export function recorder({api,changed,committed,failed,settings,announced}){
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
  let prepared=null,rec=null,code='',meeting='',timer,renew,job=Promise.resolve(),startedAt=0
  let speaker='',phase='已停止',interim='',next='',wanted=false,claiming=false
  let restarts=[],segmentTime='',closing=false,generation=0,held=null,holdTimer
  const browserAvailable=!!Recognition&&window.isSecureContext
  const supported=localAvailable||browserAvailable
  function meter(label,volume){
    const el=document.querySelector('#inputLevel')
    if(!el)return
    el.hidden=!label
    if(el.firstElementChild.textContent!==label)el.firstElementChild.textContent=label
    el.lastElementChild.value=volume
  }
  const view=()=>({phase,speaker,interim:(held?.text||'')+interim,supported,browserAvailable,localAvailable,busy:!!(rec||claiming||code||closing),seconds:startedAt?Math.floor((Date.now()-startedAt)/1000):0})
  const update=()=>changed(view())
  const time=()=>new Date().toTimeString().slice(0,8)
  async function release(paused=false){
    if(closing)return
    closing=true
    prepared?.close().catch(()=>{})
    prepared=null
    clearTimeout(timer); clearInterval(renew)
    const key=code
    phase='正在停止';update()
    await job
    if(key) try{await api('/api/voice',{action:'stop',code:key,meeting})}catch{}
    code='';interim='';startedAt=0;closing=false
    phase=paused?'已暫停':'已停止'
    update()
  }
  function flush(){
    clearTimeout(holdTimer)
    if(!held)return
    const {text,time,send}=held
    held=null
    send(text,time)
  }
  function finish(r){
    if(rec!==r)return
    flush();clearTimeout(timer);rec=null;interim=''
    if(wanted&&code&&!document.hidden){
      restarts=restarts.filter(t=>Date.now()-t<10000)
      if(restarts.length>=4){wanted=false;failed('辨識服務反覆中止，請確認麥克風或改用手動輸入。')}
      else {
        restarts.push(Date.now())
        phase='正在連接';update()
        timer=setTimeout(listen,250)
        return
      }
    }
    release(next==='pause')
  }
  function listen(){
    if(!wanted||document.hidden||!code){wanted=false;return release()}
    let owner=speaker
    let turn=generation
    function send(text,stamp){
      const result=formatSpeech(text,settings(),owner)
      if(result.cue){
        owner=result.speaker
        if(generation===turn){
          speaker=owner
          announced(result.cue)
        }
      }
      const claim=code,mid=meeting
      for(const entry of result.lines){
        const line={...entry,time:stamp}
        job=job.then(()=>committed(line,claim,mid)).catch(err=>{
          failed('語音段落未儲存，請從下方複製後手動補登。'+err.message,line)
          if(!closing)stop()
        })
      }
    }
    let r
    try {
      const local=settings().engine!=='browser'
      const stored=new Map()
      r=local?new DeviceRecognition(input.id,value=>{
        if(rec===r&&wanted){phase=value;update()}
      },meter,prepared,settings().engine):new Recognition()
      prepared=null
      if(local)r.changeOwner=(name,version)=>r.switchSpeaker(()=>{
        if(rec!==r)return
        flush();owner=name;turn=version;segmentTime='';interim=''
        if(wanted&&r.active&&turn===generation)phase='辨識中'
        update()
      })
      rec=r
      r.lang='zh-TW';r.continuous=true;r.interimResults=true;r.maxAlternatives=1
      segmentTime=''
      r.onstart=()=>{
        if(rec!==r||!wanted||document.hidden){try{r.abort()}catch{};return}
        if(owner!==speaker){drain(false);return}
        if(!startedAt)startedAt=Date.now()
        if(local)listInputs(document.querySelector('#inputDevice'))
        phase='辨識中';update()
      }
      r.onspeechstart=()=>{if(rec===r&&!segmentTime)segmentTime=time()}
      r.onresult=e=>{
        if(rec!==r)return
        interim=''
        // Browser events can repeat all earlier final results. Persist each index
        // only once in this session. Local chunks each carry a single new result.
        for(let i=0;i<e.results.length;i++){
          const result=e.results[i],text=(result[0]?.transcript||'').trim()
          if(!local&&stored.has(i)&&!(e.results.length===1&&stored.get(i)!==text))continue
          if(!local&&result.isFinal&&text)stored.set(i,text)
          if(!text){if(result.isFinal)segmentTime='';continue}
          if(!segmentTime)segmentTime=time()

          if(result.isFinal){
            const {automatic,people,pairs}=settings()
            let source=text,stamp=segmentTime
            if(held){
              const together=held.text.replace(/[。．.!！]+$/u,'')+text
              if(automatic&&(routeSpeech(together,people,owner,pairs,settings().assist).cue||couldStartName(together,people,pairs,settings().assist))){
                clearTimeout(holdTimer);source=together;stamp=held.time;held=null
              }else flush()
            }
            if(automatic&&couldStartName(source.replace(/[。．.!！]+$/u,''),people,pairs,settings().assist)){
              held={text:source,time:stamp,send}
              holdTimer=setTimeout(()=>{flush();update()},2200)
            }else send(source,stamp)
            segmentTime=''
          } else interim+=text
        }
        update()
      }
      r.onerror=e=>{
        if(rec!==r||!wanted||e.error==='no-speech'||e.error==='aborted'&&phase==='切換中')return
        wanted=false;next='stop'
        failed(e.error==='device'?e.message:({'not-allowed':'瀏覽器未授權麥克風','audio-capture':'無法取得麥克風',network:'瀏覽器無法連上語音轉文字服務（network）。即使麥克風正常也可能發生。'+(localAvailable?'請改選「裝置端中文」並重新同意後啟動。':'請用最新版 Chrome 或 Edge 開啟，或手動輸入。'),'service-not-allowed':'語音服務未授權','language-not-supported':'不支援繁體中文辨識'})[e.error]||'辨識服務發生錯誤')
        timer=setTimeout(()=>finish(r),1500)
      }
      r.onend=()=>finish(r)
      phase='正在連接';update();r.start()
    }catch{
      wanted=false;rec=null;release();failed('無法啟動語音辨識，請改用手動輸入。')
    }
  }
  async function start(id,name){
    if(!supported||view().busy||document.hidden)return
    speaker=name;meeting=id;wanted=true;next='';claiming=true;restarts=[]
    phase='確認主持權';update()
    try{
      if(settings().engine!=='browser')prepared=audioSession()
      const result=await api('/api/voice',{meeting,action:'start',consent:true})
      code=result.code
      claiming=false
      if(!wanted||document.hidden) return release()
      startedAt=0
      renew=setInterval(async()=>{
        const key=code
        try{await api('/api/voice',{action:'renew',meeting,code:key})}
        catch{if(key===code&&!closing){failed('主持連線中斷，已停止收音。');stop('stop',true)}}
      },6000)
      listen()
    }catch(e){
      prepared?.close().catch(()=>{});prepared=null
      wanted=false;claiming=false;phase='已停止';update();failed(e.message)
    }
  }
  function drain(abort){
    const r=rec
    clearTimeout(timer)
    if(!r)return
    timer=setTimeout(()=>{
      if(r instanceof DeviceRecognition)failed('等待轉文字逾時，請核對最後一段。')
      try{r.abort()}catch{}finish(r)
    },r instanceof DeviceRecognition?8000:2400)
    try{if(abort)r.abort();else r.stop()}catch{finish(r)}
  }
  function stop(mode='stop',abort=false){
    wanted=false;next=mode
    if(closing)return
    if(rec){phase='正在停止';update();drain(abort)}
    else if(!claiming) release(mode==='pause')
  }
  function select(value){
    if(speaker===value)return
    generation++;speaker=value
    if(rec&&wanted){
      restarts=[]
      if(rec.changeOwner){
        if(rec.active)phase='切換中'
        rec.changeOwner(value,generation)
      }else{phase='切換中';drain(false)}
    }
    update()
  }
  function background(){
    if(view().busy){
      stop('stop',true)
      failed('已因頁面移至背景停止收音。請核對最後一段。')
    }
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)background()})
  window.addEventListener('pagehide',background)
  return {view,select,start,stop}
}

// Local-only check. Optional transcription uses the same device engine and
// never calls the meeting API, even for a final transcript.
export function microphoneTest(panel,settings){
  const media=navigator.mediaDevices
  const Audio=window.AudioContext||window.webkitAudioContext
  const select=panel.querySelector('select'),start=panel.querySelector('[data-testmic=start]'),stop=panel.querySelector('[data-testmic=stop]')
  const dots=[...panel.querySelectorAll('.meterBar i')]
  const title=panel.querySelector('.micStatus'),reading=panel.querySelector('.micValue'),level=panel.querySelector('.meterBar')
  const hint=panel.querySelector('.micHint'),device=panel.querySelector('.micSource'),timer=panel.querySelector('.micClock')
  const warning=panel.querySelector('.micError')
  const trialSpeaker=panel.querySelector('#trialSpeaker')
  const words=panel.querySelector('#testWords'),trial=panel.querySelector('#trial'),output=trial.querySelector('p')
  let run=null,disposed=false
  const supported=window.isSecureContext&&!!(media?.getUserMedia&&Audio)
  const valid=state=>!disposed&&panel.isConnected&&run===state&&!document.hidden
  const tracksOff=stream=>stream?.getTracks().forEach(t=>t.stop())
  function paint(db){
    const value=Math.round(Math.max(0,Math.min(100,(db+60)*100/60)))
    const text=db<=-60?'低於 −60 dBFS':Math.round(db)+' dBFS'
    reading.textContent=db===-Infinity?'— dBFS':text
    level.setAttribute('aria-valuenow',value)
    level.setAttribute('aria-valuetext',db===-Infinity?'無訊號':text)
    dots.forEach((el,i)=>el.classList.toggle('lit',i<Math.round(dots.length*value/100)))
  }
  function message(status,text,kind='idle'){
    if(title.textContent!==status)title.textContent=status
    if(panel.dataset.mode!==kind)panel.dataset.mode=kind
    if(hint.textContent!==text)hint.textContent=text
  }
  function controls(){
    start.disabled=!supported||!!run
    stop.disabled=!run
    select.disabled=!supported||!!run
    words.disabled=!localAvailable||!!run
  }
  function finish(reason='stop'){
    const state=run
    if(!state)return
    run=null
    state.asr?.abort()
    clearInterval(state.tick)
    clearTimeout(state.deadline)
    tracksOff(state.stream)
    state.source?.disconnect()
    state.analyser?.disconnect()
    if(state.ctx&&state.ctx.state!=='closed')state.ctx.close().catch(()=>{})
    paint(-Infinity)
    timer.textContent=''
    controls()
    if(reason==='background')message('已停止','頁面已移至背景，回來後可重新測試。')
    else if(reason==='unplugged')message('裝置已中斷','請檢查麥克風的連接，重新選擇輸入裝置。','warn')
    else if(reason==='timeout')message('等待授權逾時','請檢查瀏覽器的麥克風權限後再試。','warn')
    else if(state.asr&&state.began)message('已停止',output.textContent?'請核對試轉文字。若姓名反覆聽錯，可在即時逐字稿設定別名。':'未辨識到文字，請靠近麥克風再試一次。')
    else if(!state.stream)message('已取消','測試沒有啟動。')
    else message('已停止',state.clip?'曾偵測到過強訊號，請降低輸入音量或遠離麥克風。':
      state.signal?'已測到聲音。測試已結束，麥克風已釋放。':'未測到明顯聲音，請檢查靜音鍵、裝置和系統音量。')
  }
  const devices=()=>{if(!disposed&&supported)listInputs(select)}
  select.onchange=()=>choose(select)
  function showDevice(track,id){
    device.textContent='收音裝置 · '+(track.label||'預設麥克風')
    const actual=track.getSettings?.().deviceId
    if(!id&&actual&&actual!=='default'){input.id=actual;input.label=track.label||'試音裝置'}
    devices()
  }
  function stopTest(){
    if(!run?.asr?.active)return finish()
    const state=run
    stop.disabled=true
    clearTimeout(state.deadline)
    state.deadline=setTimeout(()=>{if(run===state)finish()},8000)
    state.asr.stop()
  }
  function tryWords(state,id){
    let saved='',problem=''
    const asr=state.asr=new DeviceRecognition(id,
      status=>message(status,status.startsWith('載入')?'準備完成後才會開啟麥克風。':'請允許使用麥克風。','request'),
      (label,value,db)=>{if(label&&valid(state))paint(db)},audioSession(),settings().engine)
    asr.onstart=()=>{
      if(!valid(state))return asr.abort()
      state.began=true
      showDevice(asr.stream.getAudioTracks()[0],id)
      message('試轉中','請說「姓名報告，今天測試麥克風」，然後稍微停頓。','listen')
      const since=performance.now()
      const clock=()=>{timer.textContent='剩餘 '+Math.max(0,30-Math.floor((performance.now()-since)/1000))+' 秒'}
      clock()
      state.tick=setInterval(clock,500)
      state.deadline=setTimeout(()=>{if(run===state)stopTest()},30000)
    }
    asr.onresult=({results:[result]})=>{
      if(!valid(state))return
      const text=result[0].transcript
      if(result.isFinal&&text){
        const parsed=formatSpeech(text,{...settings(),automatic:true})
        saved+=(saved?'　':'')+parsed.lines.map(l=>l.text).join('')
        if(parsed.cue&&!parsed.cue.end){
          const m=parsed.cue
          trialSpeaker.textContent='聽到「'+m.heard+'」'+(m.name?' → '+m.name+'（'+(m.method||'名單')+'）':' · 未標記，請核對姓名或設定別名')
        }
      }
      output.textContent=saved+(result.isFinal?'':(saved?'　':'')+text)
      if(output.textContent.trim())message('已辨識到文字','請核對姓名和內容。暫時結果可能隨發言變動。','ok')
    }
    asr.onerror=e=>{problem=e.message}
    asr.onend=()=>{
      if(state!==run)return
      finish()
      if(problem){
        message('試轉失敗','可先取消勾選，只測試音量。','warn')
        warning.textContent=problem;warning.hidden=false
      }
    }
    asr.start()
  }
  async function begin(){
    if(disposed||run||!supported||document.hidden)return
    const state={clip:false,signal:false}
    run=state
    controls()
    warning.hidden=true
    device.textContent=''
    const id=input.id
    trial.hidden=!words.checked||!localAvailable
    trialSpeaker.textContent=settings().people.length?'依本場名單和已儲存的別名比對。':'建立會議後可一併測試姓名。'
    output.textContent=''
    if(!trial.hidden){
      try{tryWords(state,id)}catch{finish();message('試轉失敗','無法啟動裝置音訊，請檢查瀏覽器支援。','warn')}
      return
    }
    message('等待授權','請在瀏覽器提示中允許使用麥克風。','request')
    state.deadline=setTimeout(()=>{if(run===state)finish('timeout')},30000)
    try{
      const ctx=state.ctx=new Audio()
      const resume=ctx.resume().catch(()=>{})
      const stream=await media.getUserMedia(constraints(id))
      if(!valid(state)){tracksOff(stream);if(run===state)finish('background');return}
      state.stream=stream
      const track=stream.getAudioTracks()[0]
      if(!track||track.readyState!=='live'){finish('unplugged');return}
      track.addEventListener('ended',()=>{if(run===state)finish('unplugged')},{once:true})
      await resume
      if(!valid(state)){if(run===state)finish('background');return}
      if(ctx.state!=='running')throw new Error('audio context')
      const analyser=state.analyser=ctx.createAnalyser()
      // Cover at least one polling interval, including brief syllables.
      analyser.fftSize=ctx.sampleRate>64000?8192:4096
      state.source=ctx.createMediaStreamSource(stream)
      state.source.connect(analyser)
      const buf=new Float32Array(analyser.fftSize)
      const since=performance.now()
      showDevice(track,id)
      clearTimeout(state.deadline)
      state.deadline=setTimeout(()=>{if(run===state)finish()},30000)
      let peakUntil=0,lastLoud=0,display=-100
      function sample(){
        if(!valid(state)){if(run===state)finish('background');return}
        if(track.readyState!=='live'){finish('unplugged');return}
        analyser.getFloatTimeDomainData(buf)
        let sum=0,peak=0
        for(const v of buf){sum+=v*v;peak=Math.max(peak,Math.abs(v))}
        const now=performance.now()
        const db=10*Math.log10(Math.max(1e-10,sum/buf.length))
        display=Math.max(db,display-4)
        if(peak>=0.985){peakUntil=now+800;state.clip=true}
        if(db>=-45){lastLoud=now+700;state.signal=true}
        paint(display)
        timer.textContent='剩餘 '+Math.max(0,30-Math.floor((now-since)/1000))+' 秒'
        if(track.muted||!track.enabled)message('輸入中斷','麥克風可能已被靜音，請檢查輸入裝置。','warn')
        else if(now<peakUntil)message('音量過高','請降低輸入音量或遠離麥克風，避免失真。','warn')
        else if(now<lastLoud)message('已收到聲音','請用平常開會的音量說話，觀察音量條是否隨之變化。','ok')
        else if(now-since<2200)message('正在測試','請試著說一句話，例如「一、二、三，麥克風測試」。','listen')
        else message('音量偏低','請試著靠近麥克風。若音量條始終不動，請確認裝置或靜音鍵。','warn')
      }
      sample()
      if(run===state)state.tick=setInterval(sample,Math.min(50,Math.floor(800*buf.length/ctx.sampleRate)))
    }catch(e){
      if(run!==state)return
      finish()
      message('無法測試','排除問題後可再次開始測試。','warn')
      const messages={NotAllowedError:'無法取得麥克風權限。請在網址列的網站設定及系統隱私設定允許麥克風。',
        NotFoundError:'找不到麥克風。請連接輸入裝置後再試。',NotReadableError:'無法讀取麥克風。請確認裝置沒有被其他程式獨佔。',
        OverconstrainedError:'所選的麥克風已無法使用。請改用其他輸入裝置。',SecurityError:'瀏覽器封鎖了麥克風，請檢查網站權限。'}
      warning.textContent=messages[e.name]||'麥克風或音訊分析啟動失敗。請檢查瀏覽器和系統設定。'
      warning.hidden=false
      devices()
    }
  }
  const background=()=>{if(document.hidden)finish('background')}
  const hide=()=>finish('background')
  start.onclick=begin
  stop.onclick=stopTest
  controls()
  if(!supported){
    message('無法測試','請透過本機網址或 HTTPS，使用支援麥克風與 Web Audio 的瀏覽器。','warn')
  }else devices()
  document.addEventListener('visibilitychange',background)
  window.addEventListener('pagehide',hide)
  media?.addEventListener?.('devicechange',devices)
  return ()=>{
    disposed=true
    output.textContent=''
    finish()
    document.removeEventListener('visibilitychange',background)
    window.removeEventListener('pagehide',hide)
    media?.removeEventListener?.('devicechange',devices)
  }
}

