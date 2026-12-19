import {ordered,report,items,statuses,priorities,unknown,exportText,aliasList,aliasProposal,heardName,correctedIntro,routeSpeech,projectBranches,rosterAliases} from './analysis.mjs'
import {input,choose,listInputs,localAvailable} from './device.mjs'
import {recorder,microphoneTest} from './voice.mjs'

const $=s=>document.querySelector(s)
const $$=s=>[...document.querySelectorAll(s)]
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const paths={
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M9 22h6',
 trend:'M3 17l6-6 4 4 8-9 M15 6h6v6',
 history:'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l3 2',
 plus:'M12 5v14 M5 12h14', down:'M6 9l6 6 6-6', right:'M9 6l6 6-6 6',
 calendar:'M4 5h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1 M8 3v4 M16 3v4 M3 10h18',
 users:'M9 12a4 4 0 1 1 0-8 4 4 0 0 1 0 8 M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2 M16 4a4 4 0 0 1 0 8 M18 15q4 1 4 6',
 export:'M12 3v12 M7 10l5 5 5-5 M4 15v5h16v-5',
 check:'M4 12l5 5L20 6', chevrons:'M7 10l5-5 5 5 M7 14l5 5 5-5',
 close:'M5 5l14 14 M19 5L5 19', filter:'M3 6h5m4 0h9 M3 17h10m4 0h4 M8 4h4v4H8z M13 15h4v4h-4z',
 panel:'M4 3h16q1 0 1 2v14q0 2-1 2H4q-1 0-1-2V5q0-2 1-2 M9 4v16',
 pie:'M10 3a9 9 0 1 0 11 11H10z M14 2v8h8a9 9 0 0 0-8-8Z',
 bars:'M4 20v-7h3v7z M11 20V4h3v16z M18 20V9h3v11z',
 file:'M5 3h10l4 4v14H5z M14 3v5h5 M9 12h6 M9 16h6',
 gear:'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8 M10 2h4l1 3 3 1 2-1 2 4-2 2v2l2 2-2 4-2-1-3 1-1 3h-4l-1-3-3-1-2 1-2-4 2-2v-2L2 9l2-4 2 1 3-1z',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
 info:'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18 M12 11v5 M12 8v.1',
 edit:'M4 16L16 4a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1z M14 6l4 4',
 send:'M3 4l18 8-18 8 3-8z M6 12h15',
 stop:'M5 5h14v14H5z',pause:'M8 5v14 M16 5v14', arrow:'M4 12h16 M14 6l6 6-6 6',
 cloud:'M7 18H5a4 4 0 1 1 0-8 7 7 0 0 1 14 0 4 4 0 1 1 0 8h-2 M9 16l2 2 5-6',
 search:'M10 17a7 7 0 1 0 0-14 7 7 0 1 0 0 14 M15 15l6 6',
 flag:'M5 22V4q3-2 7 0t7 0v10q-3 2-7 0t-7 0',
 logout:'M10 4H4v16h6 M9 12h12 M16 7l5 5-5 5',
 tree:'M9 3h6v5H9z M12 8v4 M5 16v-4h14v4 M2 16h6v5H2z M16 16h6v5h-6z',
 menu:'M3 6h18 M3 12h18 M3 18h18'
}
const icon=(name,size=18)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
const logo=`<span class="logo" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><b class="brand">會議記錄</b>`
const labels={admin:'管理員',editor:'編輯者',viewer:'唯讀'}
const pages={overview:['grid','會議總覽'],live:['mic','即時逐字稿'],tree:['tree','項目樹狀圖'],person:['trend','個人進度'],history:['history','歷史會議']}
const app=$('#app'), modal=$('#modal')
let user,demo,meetings=[],revision=-1,selected='',page='overview',person='',speaker='',filter='',member='',active={},pending=false,online=true,dialogRev=-1,toastTimer,alertText='',recovery=[],drawer=false,collapsed=false,consent=false,query='',saving=0
const current=()=>meetings.find(m=>m.id===selected)
const edit=()=>user?.role!=='viewer'
const date=d=>d.replaceAll('-','/')
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
const stamp=()=>new Date().toTimeString().slice(0,8)
const when=d=>date(d)+'（'+'日一二三四五六'[new Date(d+'T12:00').getDay()]+'）'
const opt=(options,sel)=>options.map(x=>{const [k,v]=Array.isArray(x)?x:[x,x];return `<option value="${h(k)}" ${k===sel?'selected':''}>${h(v)}</option>`}).join('')
const btn=(act,label,ic='',cls='',value='')=>`<button type="button" class="btn ${cls}" data-act="${act}" data-val="${h(value)}">${ic?icon(ic):''}${label}</button>`
const action=(act,ic,label,value='')=>`<button type="button" aria-label="${h(label)}" title="${h(label)}" class="square" data-act="${act}" data-val="${h(value)}">${icon(ic)}</button>`
const avatar=(name,index=current()?.people.indexOf(name))=>`<span aria-hidden="true" class="avatar a${index>=0?index%6:6}">${h([...name][0]||'?')}</span>`
const statusBadge=s=>`<span class="tag c${statuses.indexOf(s)}"><i class="dot"></i>${s}</span>`
const priorityBadge=s=>`<span class="priority p${priorities.indexOf(s)}"><span class="signal"><i></i><i></i><i></i></span>${s}</span>`
const empty=(msg,ic='file')=>`<div class="empty">${icon(ic,29)}<span>${msg}</span></div>`
const note=(text)=>`<p class="hint">${icon('info',16)}<span>${text}</span></p>`
const errorEl='<p class="error" role="alert" hidden></p>'
const footer=(label='儲存變更')=>`${errorEl}<footer>${btn('close','取消')}<button class="btn primary">${label}</button></footer>`
function toast(text){
  const t=$('#toast');t.textContent=text;t.hidden=false
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,4000)
}
let releaseTest,engine=localAvailable?'device':'browser'
function showEngine(){
  if(!$('#engine'))return
  const local=engine!=='browser'
  $('#engine').value=engine
  $('#engineHint').textContent=local?
    (engine==='device'?'增強模式支援中英混講與標點，首次載入約 173 MB。':'輕量模式適合記憶體較少的裝置，首次載入約 47 MB。')+'音訊只在這台裝置處理，不保存原音。請等「辨識中」再說話。':
    '線上辨識使用瀏覽器預設麥克風，音訊可能傳送至瀏覽器的語音服務。本程式不保存原音。試音成功仍可能無法連線。'
  $('#consentLabel').textContent=local?'已取得全員同意，在這台裝置辨識並分享文字':'已取得全員同意，使用瀏覽器語音服務並分享文字'
  const select=$('#inputDevice')
  select.disabled=!local||voice.view().busy
  if(local)listInputs(select)
  else select.replaceChildren(new Option('瀏覽器預設麥克風',''))
}
navigator.mediaDevices?.addEventListener?.('devicechange',()=>{
  if(engine!=='browser'&&!voice.view().busy)listInputs($('#inputDevice'))
})
function endTest(){
  if(releaseTest){releaseTest();showEngine()}
  releaseTest=undefined
}
function micDialog(){
  if(!edit()||voice.view().busy||modal.open)return
  open('麥克風測試',`<section id="micTest" class="stack" data-mode="idle">
    <p>按「開始測試」後，用平常開會的音量說一句話。預設只測音量。聲音與試轉文字都留在這台裝置，不寫入會議。</p>
    <label>測試輸入裝置<select id="testDevice"><option value="">瀏覽器預設麥克風</option></select></label>
    <label class="check" ${localAvailable?'':'hidden'}><input type="checkbox" id="testWords"><span>已取得同意，同時試轉中文 <small>${engine==='light'?'裝置端輕量模式，約 47 MB':'裝置端增強模式，首次約 173 MB'}</small></span></label>
    <div class="meterPanel">
      <div class="sectionTitle"><strong class="micStatus" role="status">尚未開始</strong><small class="micClock"></small></div>
      <div class="meterBar" role="meter" aria-label="即時輸入音量" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">${'<i></i>'.repeat(32)}</div>
      <div class="meterScale"><span>安靜</span><span class="micValue">— dBFS</span><span>過強</span></div>
      <p class="micHint">測試最長 30 秒，關閉視窗或移到背景也會停止。</p>
      <small class="micSource"></small>
      <div id="trial" hidden><small>試轉結果 · 關閉即清除</small><p aria-live="polite"></p><strong id="trialSpeaker"></strong></div>
    </div>
    <p class="error micError" role="alert" hidden></p>
    <div class="testActions"><button class="btn primary" type="button" data-testmic="start">${icon('mic')}開始測試</button><button class="btn" type="button" data-testmic="stop" disabled>${icon('stop')}停止測試</button></div>
    ${note('授權後可看到更多裝置，停止測試後可切換。「裝置端中文」沿用本分頁的試音裝置，線上服務使用瀏覽器預設麥克風。')}
  </section>`)
  releaseTest=microphoneTest($('#micTest'),voiceSettings)
}
function open(title,body,wide=false){
  endTest()
  if(!modal.open)dialogRev=revision
  modal.className=wide?'wide':''
  modal.innerHTML=`<div class="modalHead"><h2 id="dialog-title">${h(title)}</h2>${action('close','close','關閉')}</div>${body}`
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
function close(){endTest();modal.close()}
modal.addEventListener('close',()=>{if(!modal.open){endTest();modal.innerHTML='';refresh()}})
modal.addEventListener('cancel',endTest)
async function api(path,data){
  let res
  try {
    res=await fetch(path,{signal:AbortSignal.timeout(12000),...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})})
  }catch{throw new Error('無法連線，請確認網路後再試。')}
  const value=await res.json()
  if(!res.ok){
    if(res.status===401&&user){
      user=null
      voice.stop('stop',true)
      if(modal.open)close()
      login('登入已逾時，請重新登入。')
    }
    throw Object.assign(new Error(value.error||'儲存失敗'),{status:res.status})
  }
  return value
}
function accept(state){
  if(state.revision<revision)return
  revision=state.revision;meetings=ordered(state.meetings)
  if(!current()) selected=meetings[0]?.id||''
  online=true;pending=false
}
function correctionContext(m,id){
  const row=m?.segments.find(s=>s.id===id)
  if(!row)return ''
  const group=row.parent||id
  return JSON.stringify([m.people,...m.segments.filter(s=>s.id===group||s.parent===group)])
}
async function change(op,data,base=dialogRev,context=''){
  saving++
  try{
    const write=version=>api('/api/change',{op,meeting:selected,revision:version,...data})
    let state
    try{state=await write(base)}
    catch(error){
      // New meetings have no existing record to overwrite. Retry only a rejected creation.
      if(error.status!==409)throw error
      if(context&&['correct','correctAlias'].includes(op)){
        // Incoming speech can advance the revision while the correction is open.
        // Only retry if the affected group and roster have not changed.
        const live=await api('/api/state')
        if(context!==correctionContext(live.meetings.find(m=>m.id===data.meeting),data.id))throw error
        state=await write(live.revision)
      }else if(op==='create'){
        const latest=await api('/api/sync')
        state=await write(latest.revision)
      }else throw error
    }
    accept(state)
    if(state.directory&&user)applyDirectory(state.directory)
    return state.id
  }finally{saving--}
}
let automatic=true,assist=true,spokenCue=null,treePerson=''
let directory={version:-1,pairs:[]}
function applyDirectory(next){
  if(next.version>=directory.version)directory=next
  showAliasCount()
  if($('#correct'))showLearning()
}
async function loadAliases(){
  const session=user
  if(!session||!edit())return
  try{
    const next=await api('/api/aliases')
    if(user===session)applyDirectory(next)
  }catch(err){
    if(err.status!==404)throw err
  }
}
function showAliasCount(){
  const label=$('#aliasCount')
  if(!label||!current())return
  const {usable,blocked}=rosterAliases(current().people,directory.pairs)
  label.classList.toggle('warn',!!blocked.length||directory.version<0)
  label.textContent=directory.version<0?'別名功能需重新啟動新版伺服器。':
    (usable.length?'本場沿用 '+usable.length+' 個共用別名。':'儲存一次，下週自動沿用。')+
    (blocked.length?' 與本場姓名重複，已暫停套用「'+blocked.map(p=>p.heard).join('、')+'」。':'')
}
function voiceSettings(){
  return {engine,automatic,assist,people:current()?.people||[],pairs:rosterAliases(current()?.people||[],directory.pairs).usable}
}
function showSpeaker(){
  for(const b of $$('.speakers button'))b.setAttribute('aria-pressed',b.dataset.val===speaker)
  const label=$('#autoState')
  if(!label)return
  label.classList.toggle('warn',!!spokenCue&&!spokenCue.name&&!spokenCue.end)
  if(!automatic)label.textContent='手動模式 · 點選下方姓名或使用快捷鍵切換報告人。'
  else if(spokenCue?.end)label.textContent='已聽到報告結束，等待下一位報上姓名。'
  else if(spokenCue?.candidates?.length)label.textContent='「'+spokenCue.heard+'」可能是 '+spokenCue.candidates.join('、')+'。先保留未標記，請點姓名接續並核對前段。'
  else if(spokenCue&&!spokenCue.name)label.textContent='「'+spokenCue.heard+'」無法唯一對應名單，後續先保留未標記。'+(spokenCue.suggestion?'可能是「'+spokenCue.suggestion+'」，請核對別名及已存段落。':'請核對名單。')
  else if(spokenCue)label.textContent='自動切換 · '+(spokenCue.method||'文字')+'比對　聽到「'+spokenCue.heard+'」，後續歸給 '+speaker+'。'
  else label.textContent=speaker?'目前為 '+speaker+'，下一位說出「姓名報告」即可換人。':'等待報告人說出「姓名報告」。未辨識出姓名前保留未標記。'
}
function onAnnouncement(cue){
  spokenCue=cue
  speaker=cue.name
  showSpeaker()
}
async function dictionaryDialog(){
  const mid=selected
  await loadAliases()
  if(!user||selected!==mid||page!=='live'||modal.open)return
  if(directory.version<0)return toast('請先重新啟動新版伺服器以儲存別名。')
  const {people,pairs}=voiceSettings()
  const {blocked}=rosterAliases(people,directory.pairs)
  open('共用報告人別名',`<form id="aliases" class="stack" data-version="${directory.version}">
    <p>在姓名旁填入常見的誤聽文字。例如「張仲賢」若常被聽成「張仲嫌」，請在張仲賢旁填入「張仲嫌」。</p>
    ${blocked.length?'<p class="notice">「'+h(blocked.map(p=>p.heard).join('、'))+'」與本場名單重複。正式姓名優先，請移除或修改重複的別名。</p>':''}
    ${people.map((p,i)=>`<label>${h(p)}<input name="a${i}" placeholder="多個別名以頓號分隔" maxlength="200" value="${h([...pairs,...blocked].filter(a=>a.name===p).map(a=>a.heard).join('、'))}"></label>`).join('')}
    ${note('儲存後，所有主持人都能沿用。只套用到名單中同名成員的後續發言，不改動既有逐字稿。清空欄位並儲存即可刪除該人的共用別名。')}
    ${footer('儲存共用別名')}</form>`)
}
function parsePaste(text,time){
  const {people,pairs}=voiceSettings()
  let name=speaker,cue=null
  const lines=[]
  for(const part of text.split(/\r?\n/).map(t=>t.trim()).filter(Boolean)){
    if(!automatic){lines.push({time,text:part,speaker:name});continue}
    const parsed=routeSpeech(part,people,name,pairs)
    name=parsed.speaker
    if(parsed.cue)cue=parsed.cue
    lines.push(...parsed.lines.map(l=>({...l,time})))
  }
  return {lines,cue}
}
const voice=recorder({
  settings:voiceSettings,announced:onAnnouncement,
  api,changed:voiceUI,
  committed:async(line,code,meeting)=>{
    await change('append',{meeting,code,lines:[line],kind:'語音',batch:crypto.randomUUID()})
    updateLive(true)
  },
  failed:(message,line)=>{
    alertText=message
    if(line)recovery.push(line)
    if(!voice.view().busy)consent=false
    voiceUI()
  }
})
function login(message=''){
  engine=localAvailable?'device':'browser'
  input.id=input.label=''
  directory={version:-1,pairs:[]};spokenCue=null;treePerson='';automatic=true;assist=true
  drawer=false;revision=-1;meetings=[];selected='';page='overview';active={};person='';speaker='';member='';filter='';query='';consent=false;recovery=[];alertText=''
  app.innerHTML=`<main class="login"><form id="login" class="card stack"><div class="identity">${logo}</div>
    <div><h1>登入工作空間</h1><p class="sub">${demo?'本機合成範例，請勿輸入真實會議資料。':'請使用管理員提供的帳號登入。'}</p></div>
    <label>帳號<input name="name" autocomplete="username" autofocus required></label>
    <label>密碼<input name="password" type="password" autocomplete="current-password" required></label>
    <p role="alert" class="error" ${message?'':'hidden'}>${h(message)}</p>
    <button class="btn primary">登入 ${icon('arrow')}</button>
    <small>${icon('lock',15)} 僅限已授權的成員存取</small>
  </form></main>`
}
async function boot(){
  const info=await api('/api/session')
  user=info.user;demo=info.demo
  if(!user)return login()
  if(info.setup){
    user=null
    app.innerHTML=`<main class="login"><form id="setup" class="card stack"><div class="identity">${logo}</div>
      <div><h1>設定管理員密碼</h1><p class="sub">已用 admin 登入。請先更換預設密碼，再建立或共用會議。</p></div>
      <label>新密碼<input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" placeholder="至少 12 字元" required></label>
      <label>再輸入一次<input name="repeat" type="password" autocomplete="new-password" required></label>
      ${errorEl}<button class="btn primary">儲存並進入工作空間</button>${btn('logout','登出','logout')}</form></main>`
    return
  }
  accept(await api('/api/state'))
  await loadAliases()
  render()
}
function shell(content){
  const nav=Object.entries(pages).map(([id,[ic,label]])=>`<button class="nav ${id===page?'chosen':''}" data-act="nav" data-val="${id}" ${id===page?'aria-current="page"':''}>${icon(ic,20)}${label}</button>`).join('')
  app.innerHTML=`<div class="layout ${collapsed?'collapsed':''} ${drawer?'drawer':''}">
    <div class="scrim" data-act="toggle"></div>
    <aside>
      <div class="identity">${logo}<span class="mobile">${action('toggle','close','關閉選單')}</span></div>
      ${edit()?btn('new','建立會議','plus','primary new'):''}
      <nav>${nav}</nav>
      <div class="recent"><div class="asideLabel">近期會議</div>
        ${meetings.slice(0,5).map(m=>`<button class="recentBtn ${selected===m.id?'now':''}" data-act="meeting" data-val="${m.id}"><i class="dot"></i><span>${h(m.title)}<small>${date(m.date)}</small></span></button>`).join('')||'<small>尚無會議</small>'}
      </div>
      <div class="sidebarBottom">
        ${demo?'<p class="demo">合成範例 · 請勿輸入真實資料</p>':''}
        <button data-act="account" class="account">${avatar(user.name.toUpperCase(),5)}<span>${h(user.name)}<small>${labels[user.role]}</small></span>${icon('gear',19)}</button>
      </div>
    </aside>
    <div class="stage">
      <header class="top"><div class="crumb">${action('toggle','panel','切換選單')}<span class="desktop">工作空間</span><span class="mobile">會議記錄</span> ${icon('right',14)} <strong>${pages[page][1]}</strong></div>
      <div class="topRight">${edit()&&page!=='live'?'<button data-act="testMic" type="button" class="micShortcut" aria-label="麥克風測試">'+icon('mic',17)+'<span>麥克風測試</span></button>':''}<span id="sync"></span>${edit()?`<span class="mobile">${action('new','plus','建立會議')}</span>`:''}</div></header>
      <main class="content">${content}</main>
    </div></div>`
  syncText()
}
function syncText(){
  if(!$('#sync'))return
  $('#sync').className=online?'':'offline'
  $('#sync').innerHTML=`<i class="dot"></i>${!online?'連線中斷':pending?'有新資料':saving?'同步中':'已同步'}`
}
function render(){
  if(!user)return
  if(page==='history')return shell(history())
  if(!current())return shell(`<div class="welcome card">${logo}<h1>開始第一場會議</h1><p>${edit()?'先建立會議與參與名單，再手動記錄或啟動語音辨識。':'請等待編輯者建立會議。'}</p>${edit()?btn('new','建立會議','plus','primary'):''}</div>`)
  if(page==='tree')return shell(workTree())
  if(page==='person')return shell(personal())
  if(page==='live'){shell(live());showEngine();updateLive(true);voiceUI();showSpeaker();showAliasCount();return}
  shell(overview())
}
function heading(m){
  return `<div class="heading">
    <div><button class="title" data-act="meetings" aria-label="切換會議，${h(m.title)}"><h1>${h(m.title)}</h1>${icon('down',21)}</button>
    <div class="meta">${icon('calendar',16)}${when(m.date)}<span></span>${icon('users',17)}${m.people.length} 位參與者</div></div>
    <div class="actions">${btn('export','匯出'+icon('down',15),'export')}${page==='overview'?btn('nav',edit()?'開始記錄':'查看逐字稿',edit()?'mic':'file','primary','live'):''}</div></div>`
}
function counts(rows){return statuses.map(s=>rows.filter(r=>r.status===s).length)}
function ring(rows){
  let offset=0
  const total=rows.length
  const nums=counts(rows)
  const arcs=nums.map((num,i)=>{
    if(!num)return ''
    const len=100*num/total,gap=len===100?0:0.75
    const arc=`<circle class="c${i}" fill="none" stroke="currentColor" stroke-width="15" cx="64" cy="64" r="54" pathLength="100" stroke-dasharray="${len-gap} ${100-len+gap}" stroke-dashoffset="${-offset}" />`
    offset+=len
    return arc
  }).join('')
  return `<div class="overviewBody"><div class="ring">
    <svg aria-hidden="true" viewBox="0 0 128 128"><circle cx="64" cy="64" r="54" stroke="#eef0f6" fill="none" stroke-width="15"/>${arcs}</svg>
    <div><b>${total}</b><span>工作項目</span></div></div>
    <div class="legend">${nums.map((n,i)=>`<button data-act="status" data-val="${statuses[i]}"><i class="dot c${i}"></i>${statuses[i]}<b>${n}</b><small>${total?Math.round(n*100/total):0}%</small></button>`).join('')}</div></div>`
}
function bar(rows,max){
  let x=0
  const nums=counts(rows)
  return `<svg class="bar" role="img" aria-label="${nums.map((v,i)=>statuses[i]+v+'項').join('，')}" viewBox="0 0 300 10" preserveAspectRatio="none"><rect width="300" height="10" fill="#eff1f7"/>${nums.map((n,i)=>{
    if(!n)return ''
    const w=n/Math.max(1,max)*300
    const tag=`<rect x="${x}" width="${w-(x+w<299.99?2:0)>0?w-(x+w<299.99?2:0):w}" height="10" fill="currentColor" class="c${i}"/>`
    x+=w;return tag
  }).join('')}</svg>`
}
function memberChart(m,rows){
  const data=m.people.map(p=>rows.filter(i=>i.speaker===p)),max=Math.max(...data.map(a=>a.length))
  return `<div class="memberChart">${m.people.map((p,i)=>`<button data-act="person" data-val="${h(p)}">${avatar(p)}<span>${h(p)}</span>${bar(data[i],max)}<b>${data[i].length}</b>${icon('right',14)}</button>`).join('')}</div>`
}
function overview(){
  const m=current(), data=report(meetings,selected), {rows}=data
  const un=m.segments.filter(s=>!s.speaker).length
  return heading(m)+`<div class="charts">
    <section class="card chart"><div class="sectionTitle"><h2>項目狀態分布</h2>${action('explain','info','判讀方式')}</div>${ring(rows)}</section>
    <section class="card chart"><div class="sectionTitle"><h2>成員工作進度</h2>${btn('nav','個人進度'+icon('right',15),'','link','person')}</div>${memberChart(m,rows)}</section>
    </div>
    ${un?`<button class="notice" data-act="nav" data-val="live">${icon('info',16)} ${un} 段逐字稿尚未標記報告人，尚未列入摘要。前往核對 ${icon('arrow',16)}</button>`:''}
    <section class="card reports">
      <div class="sectionTitle"><div class="summaryActions"><h2>報告摘要 <small class="count">${rows.length}</small></h2>${btn('nav','項目樹狀圖','tree','treeLink','tree')}</div>
      <div class="controls"><label class="select">${icon('users',16)}<select aria-label="篩選報告人" id="member">${opt([['','所有成員'],...m.people],member)}</select>${icon('down',14)}</label>
      <label class="select">${icon('filter',16)}<select aria-label="篩選項目" id="filter">${opt([['','全部項目'],'高重要度',...statuses,'新項目','持續','進展','未提及'],filter)}</select>${icon('down',14)}</label></div></div>
      <div id="rows">${table(data)}</div></section>`
}
function moveCell(r){
  const color={'卡關':2,'進展':1,'新項目':0,'持續':3}[r.movement]
  return `<span class="movement"><span class="move c${color}">${icon(['plus','trend','pause','arrow'][color],16)}${r.movement}</span><small>${r.similarity===null?'無前次配對':'相似 '+r.similarity+'%'}</small></span>`
}
function table({rows,missing,prior}){
  const visible=rows.filter(r=>(!member||member===r.speaker)&&(!filter||filter===r.status||filter===r.movement||(filter==='高重要度'&&r.priority==='高')))
  const lost=missing.filter(r=>(!member||member===r.speaker)&&(!filter||filter==='未提及'))
  const top=`<div class="record columns"><span>報告人</span><span>項目與大綱</span><span>重要度</span><span>狀態</span><span>跨週比較</span></div>`
  return (visible.length?top:'')+visible.map(r=>`<button data-act="item" data-val="${r.id}" class="record">
    <span class="who">${avatar(r.speaker)}${h(r.speaker)}</span>
    <span class="summary"><b>${h(r.title)}</b><span>${h(r.summary.startsWith(r.title+'，')?r.summary.slice(r.title.length+1):r.summary)}</span></span>
    ${priorityBadge(r.priority)}${statusBadge(r.status)}${moveCell(r)}${icon('right',16)}</button>`).join('')+
    (lost.length?`<div class="lost"><h3>本次未提及 · ${lost.length} 項</h3><p>以下項目於 ${date(prior.date)} 有記錄，本次未提及，無法判定是否完成。</p>${lost.map(r=>`<button data-act="source" data-val="${r.id}">${h(r.speaker)}　${h(r.title)} ${statusBadge(r.status)} ${icon('right',15)}</button>`).join('')}</div>`:'')+
    (!visible.length&&!lost.length?empty(rows.length?'沒有符合篩選的項目':'標記報告人並加入逐字稿後，這裡會顯示摘要。'):'')
}

function history(){
  return `<div class="heading"><h1>歷史會議</h1>${edit()?btn('new','建立會議','plus','primary'):''}</div><section class="card stack">
  <label class="field">依名稱或日期搜尋<input type="search" id="search" value="${h(query)}" placeholder="會議名稱或 YYYY-MM-DD"></label>
  <div id="historyList">${historyList()}</div></section>`
}
function historyList(){
  return meetings.filter(m=>(m.title+m.date).includes(query)).map(m=>`<button class="historyRow" data-act="meeting" data-val="${m.id}">${icon('calendar',22)}
  <span><b>${h(m.title)}</b><small>${when(m.date)}　·　${m.people.length} 人　·　${m.segments.length} 段逐字稿</small></span>${icon('right')}</button>`).join('')||empty('找不到會議')
}
function transcriptPanel(m,name,r=null){
  const own=m.segments.filter(s=>s.speaker===name)
  const focus=new Set((r?.sources||[]).map(s=>s.id))
  return `<section class="personTranscript">
    <div class="sectionTitle"><h3>${h(name)} 的本場逐字稿 <small>${own.length} 段</small></h3>
    ${r?`<div class="textSwitch">${btn('scope','全部','','','all')}${btn('scope','僅本項','','','item')}</div>`:''}</div>
    <div class="quotes" tabindex="0" aria-label="${h(name)} 的本場逐字稿">${own.map(s=>`<article class="quote ${focus.has(s.id)?'focusText':''}">
      <div><time>${s.time}</time>${focus.has(s.id)?'<strong>本項依據</strong>':''}<small>${s.kind}${s.corrected?' · 已修正':''}</small></div>
      <p>${h(s.text)}</p>${evidenceText(s)}</article>`).join('')||empty('這位成員在本場沒有已歸屬的段落。')}</div>
    </section>`
}
function setScope(scope){
  const panel=$('.personTranscript')
  if(!panel)return
  for(const button of panel.querySelectorAll('[data-act=scope]'))button.setAttribute('aria-pressed',button.dataset.val===scope)
  for(const row of panel.querySelectorAll('.quote'))row.hidden=scope==='item'&&!row.classList.contains('focusText')
  const box=panel.querySelector('.quotes'), first=box.querySelector('.focusText')
  box.scrollTop=0
  if(first)box.scrollTop=Math.max(0,first.getBoundingClientRect().top-box.getBoundingClientRect().top-9)
}
function fullTranscript(value){
  const [id,index]=value.split('/')
  const m=meetings.find(m=>m.id===id),name=m.people[+index]
  if(!name)return
  open('個人逐字稿',`<div class="stack"><div class="who">${avatar(name,+index)}${h(m.title)} · ${date(m.date)}</div>${transcriptPanel(m,name)}</div>`,true)
}
function transcriptLink(m,name){
  const index=m.people.indexOf(name)
  if(index<0||!m.segments.some(s=>s.speaker===name))return ''
  return btn('transcript','個人逐字稿','file','link',m.id+'/'+index)
}
function workTree(){
  const m=current(),dates=new Map(meetings.map(x=>[x.id,date(x.date)]))
  const groups=projectBranches(meetings,selected)
  if(!groups.some(g=>g.name===treePerson))treePerson=''
  const shown=groups.filter(g=>!treePerson||g.name===treePerson)
  function branch({row,history}){
    const entries=history.map(({row:r,meetingId},j)=>`<button class="leaf" data-act="past" data-val="${meetingId}/${r.id}">
      <span class="leafDate"><i class="dot c${statuses.indexOf(r.status)}"></i>${dates.get(meetingId)}${j===0?'<small>本次</small>':''}</span>
      <span class="leafMove">${r.movement}${icon('right',13)}</span>
      <span class="leafInfo">${h(r.summary)}</span></button>`)
    return `<li class="branch"><div class="workNode">
      <button class="nodeTitle" data-act="item" data-val="${row.id}"><span>${h(row.title)}</span>${icon('right',17)}</button>
      <div class="nodeMeta">${statusBadge(row.status)}${priorityBadge(row.priority)}<small>${history.length} 次報告</small></div>
      <div class="leaves">${entries.slice(0,3).join('')}${entries.length>3?`<details><summary>更早的 ${entries.length-3} 次</summary>${entries.slice(3).join('')}</details>`:''}</div></div></li>`
  }
  return `<div class="heading treeHeading"><div><h1>項目樹狀圖</h1>
    <button class="treeMeeting" data-act="meetings">${h(m.title)} · ${date(m.date)}${icon('down',16)}</button></div>
    <div class="actions"><label class="select">${icon('users',16)}<select id="treePerson" aria-label="選擇報告人">${opt([['','所有成員'],...groups.map(g=>g.name)],treePerson)}</select>${icon('down',14)}</label>
    ${btn('nav','會議總覽','grid','','overview')}</div></div>
    <div class="treeIntro">${icon('tree',18)} 依報告人和工作項目展開。點日期查看當時的大綱與逐字稿。</div>
    <div class="forest">${shown.map(({name,work,missing})=>`<section class="card treeGroup">
      <div class="treeHead"><div class="who">${avatar(name)}<h2>${h(name)}</h2><small class="count">${work.length} 項</small></div>${transcriptLink(m,name)}</div>
      ${work.length?`<ul class="branches">${work.map(branch).join('')}</ul>`:'<p class="sub">本次沒有已歸屬的工作項目。</p>'}
      ${missing.length?`<div class="treeMissing"><small>本次未提及 · 狀態未知</small>${missing.map(r=>btn('past',h(r.title)+icon('right',14),'','',r.meetingId+'/'+r.id)).join('')}</div>`:''}
    </section>`).join('')}</div>`
}

function personal(){
  const names=[...new Set(meetings.flatMap(m=>m.people))]
  if(!names.includes(person))person=current().people[0]
  const data=meetings.map(m=>{
    const {rows,missing}=report(meetings,m.id)
    return {m,rows:rows.filter(r=>r.speaker===person),missing:missing.filter(r=>r.speaker===person)}
  }).filter(d=>d.m.people.includes(person)||d.missing.length)
  const max=Math.max(...data.map(d=>d.rows.length))
  return `<div class="heading"><div><h1>個人進度</h1><p class="sub">依會議日期追蹤同一人的工作項目</p></div>
  <label class="select personSelect">${avatar(person)}<select aria-label="選擇成員" id="person">${opt(names,person)}</select>${icon('down')}</label></div>
  <section class="card stack"><div class="sectionTitle"><h2>${h(person)} 的歷週狀態</h2>${action('explain','info','比較方式')}</div>
  <div class="keys">${statuses.map((s,i)=>`<span><i class="dot c${i}"></i>${s}</span>`).join('')}</div>
  ${data.map(d=>`<a class="week" href="#w-${d.m.id}">${date(d.m.date)} ${bar(d.rows,max)} <small>${counts(d.rows)[1]} / ${d.rows.length} 完成</small></a>`).join('')}
  </section><h2 class="timelineTitle">報告時間線</h2>
  <div class="timeline">${data.map(({m,rows,missing})=>`<section id="w-${m.id}" class="card timelineCard">
  <div class="sectionTitle timelineTop"><h3>${date(m.date)}　${h(m.title)}</h3><div class="timeLinks">${transcriptLink(m,person)}${btn('memberTree','項目樹','tree','link',m.id)}${btn('meeting','總覽'+icon('right',14),'','link',m.id)}</div></div>
  ${rows.map(r=>`<button data-act="past" data-val="${m.id}/${r.id}" class="timeRow"><span class="summary"><b>${h(r.title)}</b><span>${h(r.summary)}</span><small>${h(r.basis)} · ${r.sources[0].time}</small></span>${statusBadge(r.status)}${moveCell(r)}${icon('right',16)}</button>`).join('')||'<p class="sub">無已歸屬的報告</p>'}
  ${missing.map(r=>`<button class="absence" data-act="past" data-val="${r.meetingId}/${r.id}">未提及 · ${h(r.title)}（前次${r.status}，本次狀態未知）</button>`).join('')}
  </section>`).join('')}</div>`
}
function live(){
  const m=current(), supported=voice.view().supported
  if(!m.people.includes(speaker))speaker=''
  return heading(m)+`<div class="recordingBar" hidden><span></span>${btn('stopNow','停止收音','stop')}</div><section class="card studio stack">
    <div class="sectionTitle"><h2>${icon('mic',21)} 即時逐字稿</h2><span id="phase" role="status"></span></div>
    ${edit()?`<div class="studioInfo">
      ${supported?`<div class="inputs">
        <label>語音轉文字<select id="engine">
          <option value="device" ${engine==='device'?'selected':''} ${voice.view().localAvailable?'':'disabled'}>裝置端中文${voice.view().localAvailable?'（增強，推薦）':'（不支援）'}</option>
          <option value="light" ${engine==='light'?'selected':''} ${voice.view().localAvailable?'':'disabled'}>裝置端中文（輕量）</option>
          <option value="browser" ${engine==='browser'?'selected':''} ${voice.view().browserAvailable?'':'disabled'}>瀏覽器語音服務${voice.view().browserAvailable?'（線上）':'（不支援）'}</option>
        </select></label>
        <label>收音裝置<select id="inputDevice"><option value="">瀏覽器預設麥克風</option></select></label>
      </div>
      <p id="engineHint"></p>
      <p>依逐字稿切換報告人，不辨識聲紋。請先告知全員用途、分享對象與保存方式。</p>
      <label class="check"><input type="checkbox" id="consent" ${consent?'checked':''}><span id="consentLabel"></span></label>`:'<p>此環境不支援語音辨識。請使用支援的瀏覽器與 HTTPS，或在下方手動輸入／貼上。</p>'}
    </div>
    <section class="speakerMode">
      <div class="sectionTitle"><label class="check"><input type="checkbox" id="automatic" ${automatic?'checked':''}>自動辨識報告人</label>${btn('aliases','設定別名','gear','link')}</div>
      <label class="check assist"><input type="checkbox" id="assist" ${assist?'checked':''} ${automatic?'':'disabled'}><span>優先比對本場姓名與別名的讀音</span></label>
      <p class="sub">請在開頭說「${h(m.people[0])}報告，……」或「我是${h(m.people[0])}，……」。換人時先停頓。讀音只用於語音開場，同音多人會留待確認。說「報告完畢」可結束歸屬。</p>
      <div id="autoState" role="status"></div><small id="aliasCount"></small>
    </section>
    <div class="sectionTitle speaking"><h3>目前報告人</h3><small>可隨時按姓名或 Alt + 0–9 手動切換</small></div>
    <div class="speakers">${['',...m.people].map((p,i)=>`<button class="btn" data-act="speaker" data-val="${h(p)}" aria-pressed="${speaker===p}">${avatar(p)}${h(p||unknown)}${i<10?`<kbd>${i}</kbd>`:''}</button>`).join('')}</div>
    <div class="actions recordBtns">${btn('testMic','麥克風測試','mic','testButton')}${supported?`${btn('start','啟動麥克風','mic','primary')}${btn('pause','暫停','pause')}${btn('stop','停止','stop')}`:''}</div>
    <div id="inputLevel" hidden><span></span><meter min="0" max="100" value="0" aria-label="正式收音音量"></meter></div>
    <div id="liveError" role="alert" hidden></div><div id="interim" aria-live="polite" hidden></div>
    <form id="manual"><label for="text">手動輸入或貼上 <small>每行一段，建議每項工作各寫一行</small></label>
    <textarea rows="3" id="text" name="text" required maxlength="60000" placeholder="例如　訂單查詢，正在整合物流狀態。"></textarea>
    <label class="check" id="textConsent"><input type="checkbox" required>已取得全員同意，將文字記錄分享給此空間成員</label>
    <div class="manualFoot"><label>時間<input name="time" aria-label="段落時間" type="time" step="1"></label><small>留空使用現在時間</small><button class="btn primary">${icon('plus')}加入逐字稿</button></div>${errorEl}</form>`:
    '<p class="sub">唯讀模式 · 可查看其他成員已儲存的段落。</p>'}
    </section>
    <section class="card transcript"><div class="sectionTitle"><h2>逐字稿 <small class="count" id="segCount"></small></h2>${btn('nav','查看總覽'+icon('right',15),'','link','overview')}</div>
    <div id="segments"></div></section>`
}
function voiceUI(){
  if(!$('#phase'))return
  const {busy,phase,seconds,interim,supported}=voice.view()
  const remote=active[selected]
  $('.recordingBar').hidden=!busy
  $('.recordingBar span').textContent=phase+' · '+(speaker||unknown)+' · '+String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')
  const on=busy||remote
  $('#phase').className=on?'broadcast':''
  $('#phase').innerHTML=`<i class="dot"></i>${busy?phase+' · '+String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'):remote?h(remote)+' 主持連線中':phase}`
  if(!edit())return
  $('[data-act="testMic"]').disabled=busy
  if(supported){
    const start=$('[data-act="start"]')
    start.disabled=!consent||busy||!!remote||!online
    start.innerHTML=icon('mic')+(phase==='已暫停'?'繼續辨識':'啟動麥克風')
    $('[data-act="pause"]').disabled=!busy||phase==='正在停止'
    $('[data-act="stop"]').disabled=!(busy||phase==='已暫停')||phase==='正在停止'
    $('#engine').disabled=busy
    $('#inputDevice').disabled=busy||engine==='browser'
    $('#consent').disabled=busy
    $('#consent').checked=consent
  }
  $('#interim').hidden=!interim
  $('#interim').textContent='暫時辨識（尚未儲存）　'+interim
  $('#textConsent').hidden=consent
  $('#textConsent input').required=!consent
  const e=$('#liveError')
  e.hidden=!alertText&&!recovery.length
  const content=`${h(alertText)}${recovery.map(l=>`<p>${l.time} ${h(l.speaker||unknown)}　${h(l.text)}</p>`).join('')}`
  if(e.innerHTML!==content)e.innerHTML=content
}
function evidenceText(s){
  const method=s.method&&s.method!=='名單'?'<span class="voiceMethod">'+h(s.method)+'</span>':''
  return method+(s.sourceText?'<details class="rawSpeech"><summary>辨識原文</summary><p>'+h(s.sourceText)+'</p></details>':'')
}
function updateLive(scroll=false){
  if(!$('#segments')||!current())return
  const m=current(),box=$('#segments'),y=box.scrollTop
  $('#segCount').textContent=m.segments.length+' 段'
  box.innerHTML=m.segments.map(s=>`<article class="segment"><time>${s.time}</time>
  <div><b>${h(s.speaker||unknown)}</b><small>${s.kind}${s.corrected?' · 已修正':''}${s.parent?' · 已合併':''}</small><p>${h(s.text)}</p>${evidenceText(s)}</div>
  ${edit()?action('correct','edit','修正 '+s.time+' 的逐字稿',s.id):''}</article>`).join('')||empty('等待第一段發言或手動輸入','mic')
  box.scrollTop=scroll?box.scrollHeight:y
}
function createMeeting(){
  const names=current()?.people||[]
  open('建立會議',`<form id="create" class="stack">
    <label>會議名稱<input name="title" placeholder="例　產品開發週會" maxlength="80" required autofocus></label>
    <label>會議日期<input name="date" type="date" value="${today()}" required></label>
    <label>參與名單<textarea name="people" rows="4" required placeholder="以頓號、逗號或換行分隔">${h(names.join('、'))}</textarea></label>
    ${note('跨週以完全相同的姓名比對。請為同名者加上固定代號。名單不會建立帳號或寄送邀請。')}
    ${footer('建立並前往記錄')}</form>`)
}
function showLearning(){
  const form=$('#correct')
  if(!form)return
  const toggle=$('#saveAlias'),field=$('#aliasInput'),label=$('#learnHint'),m=current()
  const name=form.elements.speaker.value
  const segment=m.segments.find(s=>s.id===form.dataset.id)
  const {error,known,heard}=aliasProposal(field.value,name,m.people,directory.pairs)
  toggle.disabled=!name||directory.version<0
  if(toggle.disabled)toggle.checked=false
  field.disabled=!toggle.checked
  $('#learnFields').hidden=field.disabled
  label.classList.toggle('warn',toggle.checked&&!!error)
  if(directory.version<0)label.textContent='共用別名暫時無法使用。'
  else if(!name)label.textContent='先選報告人，就能把誤聽的名字存成別名。'
  else if(!toggle.checked)label.textContent=field.value?'開場聽到「'+field.value+'」。勾選後可核對或修改。':'沒有找到開場姓名。若知道誤聽的名字，可勾選後填入。'
  else if(error)label.textContent=error+' 可取消勾選，只修正這一段。'
  else {
    const rename=segment&&form.elements.text.value===segment.text&&correctedIntro(segment,heard,name,m.people,directory.pairs)!==segment.text
    label.textContent=(known?'這已是「'+name+'」的別名，不會重複加入。':'之後聽到「'+heard+'報告」，會歸給「'+name+'」。所有主持人共用，往後會議沿用。')+
      (rename?' 本段開場會改為正確姓名，並保留辨識原文。':'')
  }
  const submit=form.querySelector('footer .primary')
  submit.textContent=toggle.checked&&!known?'儲存修正與別名':'儲存變更'
  submit.disabled=!!form.dataset.saving||toggle.checked&&!!error
}
function correct(id){
  const m=current(),s=m.segments.find(a=>a.id===id)
  const initial=heardName(s,m.people,voiceSettings().pairs)
  const choices=items(m).filter(x=>x.speaker===s.speaker&&x.id!==id)
  const child=m.segments.some(x=>x.parent===id)
  open('修正逐字稿',`<form class="stack" id="correct" data-id="${id}">
  <div class="two"><label>報告人<select name="speaker">${opt([['',unknown],...m.people],s.speaker)}</select></label>
  <label>時間<input type="time" step="1" name="time" value="${s.time}" required></label></div>
  <div class="learnAlias">
    <label class="check"><input type="checkbox" id="saveAlias">同時儲存為共用別名</label>
    <div id="learnFields" hidden><label>辨識到的名字<input id="aliasInput" type="text" autocomplete="off" maxlength="30" value="${h(initial)}" placeholder="只輸入名字，例如張仲嫌" aria-describedby="learnHint"></label></div>
    <p id="learnHint" role="status"></p>
  </div>
  <label>逐字稿<textarea name="text" rows="4" maxlength="3000" required>${h(s.text)}</textarea></label>
  <label class="check"><input type="checkbox" name="split">依換行拆成多項工作，沿用同一時間與報告人</label>
  ${note('修改原文、拆分或更改歸屬會拆開相關段落，並重新產生該項摘要。手動修訂將被清除。')}
  ${footer()}</form>
  ${s.parent||child||choices.length?`<form id="group" data-id="${id}" class="stack groupForm">
    <h3>整理同一項工作的多段發言</h3>
    ${s.parent||child?'<input type="hidden" name="target" value="">':`<label>併入這一項<select name="target">${opt(choices.map(x=>[x.id,x.sources[0].time+' '+x.title]))}</select></label>`}
    <small>保留各段原文，重新產生相關摘要。請先儲存上方修改再進行合併或拆分。</small>
    ${errorEl}<button class="btn">${s.parent||child?'拆開段落':'合併為同一項'}</button>
  </form>`:''}`,true)
  $('#correct').originalGroup=correctionContext(m,id)
  showLearning()
}
function evidence(r){
  return `<div class="evidence">${r.sources.map(s=>`<p><time>${s.time}</time>${h(s.text)}</p>${evidenceText(s)}`).join('')}</div>`
}
function itemDialog(id,mid=selected){
  const m=meetings.find(v=>v.id===mid),{rows,earlier}=report(meetings,mid)
  const r=rows.find(x=>x.id===id)
  if(!r)return toast('資料已更動，請重新核對。')
  const can=edit()
  const options=[['auto','自動配對前次會議'],['new','指定為新項目'],...earlier.filter(x=>x.speaker===r.speaker).map(x=>[x.id,date(x.date)+' · '+x.title])]
  open('核對報告項目',`<form id="item" class="stack" data-id="${r.id}" data-meeting="${mid}">
    <div class="who">${avatar(r.speaker,m.people.indexOf(r.speaker))}${h(r.speaker)} <small>${date(m.date)} · ${r.edited?'已人工修訂':'規則建議，請核對'}</small></div>
    ${transcriptPanel(m,r.speaker,r)}
    <fieldset ${can?'':'disabled'} class="stack">
    <label>工作項目<input name="title" value="${h(r.title)}" maxlength="60" required></label>
    <label>大綱（1–2 行，最多 120 字）<textarea name="summary" rows="2" maxlength="120" required>${h(r.summary)}</textarea></label>
    <div class="two"><label>重要度<select name="priority">${opt(priorities,r.priority)}</select></label>
    <label>工作狀態<select name="status">${opt(statuses,r.status)}</select></label></div>
    <label>重要度理由<input name="reason" value="${h(r.reason)}" maxlength="140" required></label>
    ${can?`<label class="check" id="confirmDone" ${r.status==='完成'?'':'hidden'}><input name="confirm" type="checkbox">已核對原文有明確完成證據</label>`:''}
    <div class="divider"></div>
    <div><div class="sectionTitle"><h3>跨週比較</h3>${moveCell(r)}</div>
    <p class="sub">${h(r.pairReason)} · ${h(r.basis)}</p>
    ${r.previous?`<h3>${date(r.previous.date)}　${h(r.previous.title)}　${statusBadge(r.previous.status)}</h3>${evidence(r.previous)}`:''}</div>
    <label>配對來源<select name="match">${opt(options,r.match||'auto')}</select></label>
    <label>修正推進判讀<select name="change">${opt(['自動','持續','進展'],r.change||'自動')}</select></label>
    <label>推進依據<input name="note" maxlength="120" value="${h(r.note)}" placeholder="手動指定持續或進展時必填"></label>
    </fieldset>
    ${note('儲存後重新比對。未配對時顯示新項目，工作狀態為卡關時優先顯示卡關。相似度只比較原文，不代表推進程度。')}
    ${can?footer():'<footer>'+btn('close','關閉')+'</footer>'}</form>
    ${r.edited&&can?btn('resetItem','還原為原文建議','','link',id):''}`,true)
  setScope('all')
}

function account(){
  open('帳號設定',`<div class="stack">
    <div class="sectionTitle"><span class="who">${avatar(user.name,5)}${h(user.name)} · ${labels[user.role]}</span>${btn('logout','登出','logout')}</div>
    ${user.role==='admin'?btn('manage','管理成員與角色','users'):''}
    <div class="divider"></div>
    <form id="password" class="stack"><h3>更改密碼</h3>
    <label>目前密碼<input type="password" name="current" autocomplete="current-password" required></label>
    <label>新密碼<input type="password" name="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>
    ${footer('更新密碼')}</form></div>`)
}
async function manage(){
  const {users}=await api('/api/users')
  open('管理成員',`<div class="stack">
    ${note('所有成員都可以閱讀並匯出此空間的全部會議。編輯者可主持及修改，管理員另可管理帳號。')}
    ${users.map(u=>`<div class="sectionTitle"><span>${h(u.name)} · ${labels[u.role]}${u.disabled?'（已停用）':''}</span>${u.name==='admin'||u.name===user.name?'':btn('user','編輯','edit','',u.name)}</div>`).join('')}
    ${btn('user','新增帳號','plus','primary')}</div>`)
}
async function userForm(name){
  const u=name?(await api('/api/users')).users.find(u=>u.name===name):null
  open(u?'編輯帳號':'新增帳號',`<form class="stack" id="user">
    <label>帳號<input name="name" maxlength="40" required ${u?'readonly':''} value="${h(name)}" placeholder="英文、數字或 . _ -"></label>
    <label>密碼${u?'（留空保留原密碼）':''}<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" ${u?'':'required'} placeholder="至少 12 字元"></label>
    <label>角色<select name="role">${opt(Object.entries(labels),u?.role||'viewer')}</select></label>
    ${u?`<label class="check"><input name="disabled" type="checkbox" ${u.disabled?'checked':''}>停用帳號</label>`:''}
    ${note('儲存既有帳號將登出該成員的所有裝置。請透過可信管道私下交付密碼。')}
    ${footer(u?'儲存變更':'建立帳號')}</form>`)
}
function canLeave(){
  if(voice.view().busy){toast('請先停止麥克風再切換頁面。');return false}
  if(recovery.length&&!confirm('有語音段落未儲存，請先複製。確定離開？'))return false
  if(saving){toast('請等待儲存完成。');return false}
  if($('#text')?.value.trim()&&!confirm('手動輸入尚未加入逐字稿，確定捨棄？'))return false
  return true
}
function go(dest,id){
  if(!canLeave())return
  if(modal.open)close()
  if(page==='live') {consent=false;voice.stop();active={}}
  if(id) {selected=id;speaker='';spokenCue=null;alertText='';recovery=[]}
  if(dest==='tree')treePerson=page==='person'?person:member
  page=dest;drawer=false;filter='';member=''
  render();window.scrollTo(0,0);refresh()
}
function selectSpeaker(value){
  speaker=value
  voice.select(value)
  spokenCue=null;showSpeaker()
}
function download(type){
  const m=current()
  const blob=new Blob(['\ufeff',exportText(meetings,selected,type)],{type:'text/plain;charset=utf-8'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=m.date+'_'+m.title.replace(/[\\/:*?"<>|]/g,'_')+'_'+(type==='transcript'?'逐字稿':'會議紀要')+'.txt'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  close()
}
async function act(key,val){
  switch(key){
    case 'toggle':
      if(matchMedia('(max-width: 900px)').matches)drawer=!drawer
      else collapsed=!collapsed
      $('.layout').classList.toggle('drawer',drawer)
      $('.layout').classList.toggle('collapsed',collapsed)
      break
    case 'close':close();break
    case 'new':if(canLeave())createMeeting();break
    case 'nav':go(val);break
    case 'meeting':go('overview',val);break
    case 'treeMeeting':go('tree',val);break
    case 'memberTree':go('tree',val);break
    case 'scope':setScope(val);break
    case 'transcript':fullTranscript(val);break
    case 'aliases':await dictionaryDialog();break
    case 'testMic':micDialog();break
    case 'meetings':open('切換會議',`<div class="stack">${meetings.map(m=>btn(page==='tree'?'treeMeeting':'meeting',date(m.date)+'　'+h(m.title),'calendar',selected===m.id?'activeBtn':'',m.id)).join('')}</div>`);break
    case 'person':person=val;go('person');break
    case 'account':if(!voice.view().busy)account();else toast('請先停止麥克風。');break
    case 'logout':if(canLeave()){await api('/api/logout',{});user=null;close();login()}break
    case 'manage':await manage();break
    case 'user':await userForm(val);break
    case 'status':
      filter=filter===val?'':val;$('#filter').value=filter
      $('#rows').innerHTML=table(report(meetings,selected));$('.reports').scrollIntoView({behavior:'smooth'});break
    case 'explain':
      open('判讀方式',`<div class="stack explain">
      <h3>工作項目與狀態</h3><p>每個已標記段落預設為一項，可在逐字稿合併。大綱摘錄原文，長文會截短。明示完成才建議完成，其他依卡關或進行中用語判讀，沒有證據則待確認。</p>
      <h3>重要度</h3><p>期限、受阻或影響他人會提高重要度。待決策建議中等。點選項目可見命中的原文和修改欄位。</p>
      <h3>跨週比較</h3><p>依日期與建立順序比較前一場會議。同一姓名的標題以相鄰兩字組合的 Dice 相似度達 60% 為候選，分數高者先一對一配對。可手動改配更早的項目。</p>
      <p>畫面百分比比較兩次原文的字組重疊。進展另看明示里程碑、進度數字或狀態改變。未提及不代表完成。長條表示項目數，並非績效分數。</p></div>`);break
    case 'item':itemDialog(val);break
    case 'past':{const [m,id]=val.split('/');itemDialog(id,m);break}
    case 'source':itemDialog(val,report(meetings,selected).prior.id);break
    case 'resetItem':
      if(confirm('移除這一項的人工修訂並重新判讀？')){
        await change('edit',{meeting:$('#item').dataset.meeting,id:val,reset:true});close();render()
      }break
    case 'speaker':selectSpeaker(val);break
    case 'start':
      if(consent&&!releaseTest){alertText='';await voice.start(selected,speaker);refresh()}break
    case 'pause':voice.stop('pause');break
    case 'stopNow':case 'stop':consent=false;voice.stop();break
    case 'correct':correct(val);break
    case 'export':
      open('匯出會議',`<div class="stack"><p class="sub">${h(current().title)} · ${date(current().date)}</p>
      ${btn('download','逐字稿（TXT）','file','','transcript')}
      ${btn('download','會議紀要（TXT）','export','','minutes')}
      ${note('僅含已儲存的內容。匯出檔包含原文，不受登入保護，請妥善保管。')}</div>`);break
    case 'download':download(val);break
  }
}
document.addEventListener('click',ev=>{
  const target=ev.target.closest('[data-act]')
  if(target&&!target.disabled)act(target.dataset.act,target.dataset.val||'').catch(e=>toast(e.message))
})
document.addEventListener('keydown',ev=>{
  if(ev.key==='Escape'&&drawer)act('toggle')
  if(page==='live'&&edit()&&!modal.open&&ev.altKey&&/^[0-9]$/.test(ev.key)){
    const name=['',...current().people][+ev.key]
    if(name!==undefined){ev.preventDefault();selectSpeaker(name)}
  }
})
window.addEventListener('beforeunload',ev=>{
  if(voice.view().busy||saving||recovery.length||$('#text')?.value.trim()){ev.preventDefault();ev.returnValue=true}
})
document.addEventListener('change',({target:t})=>{
  if(t.id==='engine'&&!voice.view().busy){
    engine=t.value;consent=false;alertText='';showEngine();voiceUI()
  }
  if(t.id==='inputDevice'&&!voice.view().busy&&engine!=='browser')choose(t)
  if(t.id==='consent'){consent=t.checked;voiceUI()}
  if(t.form?.id==='correct'&&(t.name==='speaker'||t.id==='saveAlias'))showLearning()
  if(t.id==='treePerson'){treePerson=t.value;render()}
  if(t.id==='automatic'){automatic=t.checked;$('#assist').disabled=!automatic;spokenCue=null;showSpeaker()}
  if(t.id==='assist'){assist=t.checked;spokenCue=null;showSpeaker()}
  if(t.id==='person'){person=t.value;render()}
  if(t.id==='filter'||t.id==='member'){
    filter=$('#filter').value;member=$('#member').value
    $('#rows').innerHTML=table(report(meetings,selected))
  }
  if(t.name==='status'&&$('#confirmDone'))$('#confirmDone').hidden=t.value!=='完成'
})
document.addEventListener('input',({target:t})=>{
  if(t.form?.id==='correct'&&(t.id==='aliasInput'||t.name==='text'))showLearning()
  if(t.id==='search'){query=t.value;$('#historyList').innerHTML=historyList()}
})
document.addEventListener('submit',async ev=>{
  ev.preventDefault()
  const form=ev.target, data=Object.fromEntries(new FormData(form)),error=form.querySelector('.error')
  if(form.dataset.saving)return
  form.dataset.saving='yes'
  if(error)error.hidden=true
  const send=ev.submitter
  if(send)send.disabled=true
  try{
    switch(form.id){
      case 'login':await api('/api/login',data);await boot();break
      case 'setup':
        if(data.repeat!==data.password)throw new Error('兩次密碼不同，請重新確認。')
        await api('/api/password',{current:'admin',password:data.password})
        await boot()
        break
      case 'password':await api('/api/password',data);close();toast('密碼已更新');break
      case 'user':
        await api('/api/users',{...data,create:!form.elements.namedItem('name').readOnly,disabled:data.disabled==='on'});await manage();break
      case 'create':{
        const id=await change('create',{...data,people:data.people.split(/[、,，\n；;]+/).map(s=>s.trim()).filter(Boolean)})
        if($('#text'))$('#text').value=''
        go('live',id);break
      }
      case 'aliases':{
        const people=current().people
        const pairs=people.flatMap((name,i)=>data['a'+i].split(/[、,，;；]+/).map(s=>s.trim()).filter(Boolean).map(heard=>({name,heard})))
        const next=await api('/api/aliases',{meeting:selected,version:Number(form.dataset.version),pairs:aliasList(people,pairs)})
        if(!user)return
        applyDirectory(next)
        if(form.isConnected)close()
        toast('共用別名已儲存，下次開會將自動沿用');break
      }
      case 'manual':{
        const time=data.time.length===5?data.time+':00':data.time||stamp()
        const {lines,cue}=parsePaste(data.text,time)
        if(lines.some(s=>s.text.length>3000))throw new Error('每段限 3000 字，請分行。')
        if(!lines.length)throw new Error('請輸入逐字稿')
        const signature=JSON.stringify([data.text,data.time,speaker,automatic,voiceSettings().pairs])
        if(form.dataset.signature!==signature){form.dataset.signature=signature;form.dataset.batch=crypto.randomUUID()}
        await change('append',{lines,batch:form.dataset.batch,kind:'手動'})
        if($('#text').value===data.text){$('#text').value='';form.elements.namedItem('time').value=''}
        delete form.dataset.signature
        if(cue&&!voice.view().busy){voice.select(cue.name);onAnnouncement(cue)}
        updateLive(true);toast('已加入 '+lines.length+' 段逐字稿');break
      }
      case 'group':case 'correct':case 'item':{
        const alias=form.id==='correct'&&$('#saveAlias').checked?$('#aliasInput').value.trim():''
        const op=alias?'correctAlias':form.id==='item'?'edit':form.id
        if(form.id==='correct'&&$('#saveAlias').checked&&!alias)throw new Error('請填寫辨識到的名字，或取消儲存別名。')
        await change(op,{...data,alias,id:form.dataset.id,meeting:form.dataset.meeting||selected,confirm:data.confirm==='on',split:data.split==='on'},dialogRev,form.originalGroup)
        close()
        if(page==='live')updateLive()
        else render()
        toast(alias?'已修正逐字稿，「'+alias+'」已是「'+data.speaker+'」的共用別名。':'變更已儲存');break
      }
    }
  }catch(e){
    if(error){error.hidden=false;error.textContent=e.message;error.scrollIntoView({block:'nearest'})}
    else toast(e.message)
  }finally{delete form.dataset.saving;if(send)send.disabled=false;if(form.id==='correct'&&form.isConnected)showLearning()}
})
let syncing=false
async function refresh(){
  if(!user||syncing)return
  syncing=true
  try{
    const status=await api('/api/sync')
    if(!user)return
    active=status.active;online=true
    if(edit()&&status.aliasVersion>directory.version)await loadAliases()
    if(status.revision>revision){
      if(modal.open||saving||$('#search')===document.activeElement&&$('#search'))pending=true
      else {
        const state=await api('/api/state')
        if(!user)return
        if(modal.open||saving)pending=true
        else{
          accept(state)
          if(page==='live'&&$('#segments'))updateLive()
          else render()
        }
      }
    }
  }catch{online=false}
  finally{syncing=false;syncText();voiceUI()}
}
setInterval(refresh,3000)
setInterval(()=>{if(voice.view().busy)voiceUI()},1000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
boot().catch(e=>login(e.message))

