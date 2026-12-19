// Pure functions shared by the UI and the API. No network or model calls.
import {matchReading,punctuate} from './speech.mjs'
export const statuses = ['進行中','完成','卡關','待確認']
export const priorities = ['高','中','低']
export const unknown = '未標記'
export const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const truncate = (s,n) => [...s].length>n ? [...s].slice(0,n-1).join('')+'…' : s
export function similarity(a,b) {
  const grams = s => {
    const chars = [...normalize(s)]
    return new Set(chars.length<2?chars:chars.slice(1).map((v,i)=>chars[i]+v))
  }
  const x=grams(a), y=grams(b)
  return Math.round(200*[...x].filter(k=>y.has(k)).length/((x.size+y.size)||1))
}
function excerpt(text) {
  if ([...text].length<=86) return text
  // Keep original order. Prefer a later complete sentence with a decision or milestone.
  const parts=(text.match(/[^。！？!?；\n]+[。！？!?；]?/gu)||[]).map(s=>s.trim()).filter(Boolean)
  const focus=parts.slice(1).find(s=>/卡關|受阻|期限|截止|待決策|影響|核准|進度|已完成|待確認|週.前/.test(s))
  if(!focus)return truncate(text,86)
  return truncate(parts[0],38)+'\n'+truncate(focus,47)
}
export function infer(text) {
  const block = text.replace(/(?:沒有|並未|不再|未曾)(?:卡關|卡住|受阻)|(?:卡關|阻塞|受阻)(?:問題)?(?:已經?|均已)(?:解除|排除|解決)/g,'').match(/卡關|卡住|受阻|阻塞|停擺|無法繼續|等不到|被擋|尚未解決|耽誤|延誤/)
  const deadline=text.match(/截止|期限|今天要|明天前|本週[一二三四五六日]?前|週[一二三四五六日]前|本月底前|\d{1,2}[月/]\d{1,2}日?前|到期|逾期|緊急/)
  const people=text.match(/影響.{0,10}(?:團隊|開發|排程|上線|進度)|等我|無法開工|無法開始|阻擋/)
  const decision=text.match(/待決策|需要決策|待核准|請決定|待主管|需拍板|待確認|需要確認/)
  const reasons = [[block,'作業受阻'],[deadline,'有時限'],[people,'影響他人'],[decision,'需要確認或決策']].filter(x=>x[0]).map(([m,label])=>label+'「'+m[0]+'」')
  const uncertain=/未|沒|不|預計|預定|希望|預期|計畫|尚待|將|打算|才能|目標|如果|是否|部分|一半|只完成|僅完成|快要|即將|之前|還要|還需|仍需|待驗|待測|待審|待確認|待決策|[?？]|前完成|要完成|可完成|中途|(?:^|[^\d])(?:\d{1,2})\s*[%％]/.test(text)
  const done=!uncertain && !/進行中|測試中|正在|仍在|待辦|明天|下週|可能|預估|應該|預備|預先|尚在|預算中|要等|打算|準備|如能|假設|希望|只要|只差|差點/.test(text)
    && /(?:(?:已經?|全數已|皆已|均已)(?:全部|順利|正式)?(?:完成|結案|通過驗收|上線|交付)(?:了)?|驗收通過)[。！.!]?$/.test(text.trim())
  const running=/進行中|正在|持續|處理中|測試中|整理中|撰寫中|開發中|已開始|製作中|進度.{0,6}\d|[0-9]%|已新增|已提交|已送審|已修正|已送出/.test(text)
  const parts = text.split(/[，,。；：:\n]/).filter(Boolean)
  const title = truncate((parts[0]||text).replace(/^(關於|這週|本週|今天|目前)/,'').trim()||text,30)
  return {title, summary:excerpt(text), priority:block||deadline||people?'高':decision||!done?'中':'低',
    reason:reasons.join('、')||(done?'原文明示已完成，未提及急迫性':'未見明確急迫訊號，請確認'),
    status:block?'卡關':done?'完成':running?'進行中':'待確認'}
}
// Spoken introductions use only recognized text and the current roster.
export const compactName = name=>name.normalize('NFKC').replace(/\s+/gu,'').toLowerCase()
const escapePattern = s=>s.replace(/[.*+?^$()|[\]\\]/g,'\\$&')
const filler = /^(?:(?:各位(?:同事|夥伴)?好|大家好|各位早安|早安|午安|晚安|好的|好)[，,、\s]*)?/u
const endCue = /^(?:我的|以上是我的|以上)?(?:報告完畢|報告結束|報告到這裡|报告完毕|报告结束)(?:了)?[。！!，,\s]*$/u
const endSuffix = /[，,、；;\s]+(?:我的|以上是我的|以上)?(?:報告完畢|報告結束|報告到這裡|报告完毕|报告结束)(?:了)?[。！!，,\s]*$/u
const notName = /^(?:已將|已把|我將|我把|他將|她將|已交|已提交|這份|我來|我先|他來|她來|我在|我的|幫忙|稍後|繼續|最後|另外|這邊|現在|進行|請|由|讓|謝謝|剛|昨天|上週|上次|今天|最近|這次|此次|下週|這週|本週|每週|目前|接著|接下|主管|同事|專案|工作|進度|研究|測試|調查|財務|本次|年度|分析|簡短|書面|這份|那份|這是|以上|我的|他的|她的|聽完|看完|關於|這個|準備|完成|收到|整理|提交|送出|資料|業務|會議|我們|我請|他請|她請|後續|需要|產品|市場|客戶|項目|先做|給)/u
const cueSeparator=/^[\s，,。．：:！!、；;／/·-]*/u
const headingWord=/^(?:現在|開始|來|要|進行)?(?:報告|报告)(?!書|书|表|單|单|給|给|的|中|裡|里|上有|過|过|了|說|说|內容|内容|指出|完畢|结束|結束|嗎|吗|[?？])/u

export function aliasList(people,pairs=[]) {
  const used=new Set(people.map(compactName))
  return pairs.map(({heard,name})=>{
    const key=compactName(heard)
    if(!people.includes(name)||!key||key.length>30||!(/^[\p{L}\p{N}._-]+$/u.test(key))) throw new Error('別名須為 1 到 30 個字，請使用文字或數字。')
    if(used.has(key))throw new Error('「'+heard+'」與名單或其他別名重複，請用不同稱呼。')
    used.add(key)
    return {heard:heard.trim(),name}
  })
}

// A newly invited person's actual name takes precedence over a saved alias.
export function rosterAliases(people,pairs) {
  const present=new Set(people),names=new Set(people.map(compactName))
  const saved=pairs.filter(p=>present.has(p.name))
  const usable=saved.filter(p=>!names.has(compactName(p.heard)))
  return {saved,usable,blocked:saved.filter(p=>!usable.includes(p))}
}
// Prefer the actual words before a past speaker correction or punctuation pass.
// Never use the previously assigned speaker or an entire line as the alias.
export function heardName(segment,people,pairs=[]){
  const text=(segment.sourceText||segment.text||'').trim()
  const intro=opening(chunks(text)[0]?.trim()||'',people,pairs,true)
  return intro?.heard||''
}
export function aliasProposal(raw,name,people,pairs){
  const heard=typeof raw==='string'?raw.trim():''
  const key=compactName(heard)
  if(!name||!people.includes(name))return {error:'請先選擇本場的報告人。'}
  if(!key||heard.length>30||/(?:報告|报告)$/.test(key)||!/^[\p{L}\p{N}._-]+$/u.test(key)||/[\r\n\t]/.test(heard))
    return {error:'請只填一個名字，限 1 至 30 字，不要加上「報告」或標點。'}
  if(key==='未標記')return {error:'「未標記」不能作為別名。'}
  const formal=people.find(p=>compactName(p)===key)
  if(formal)return {error:formal===name?'這已是本人的正式姓名，無需另存。':'這是本場另一位成員的姓名，不能作為別名。'}
  const existing=pairs.find(p=>compactName(p.heard)===key)
  if(existing)return existing.name===name?{heard:existing.heard,known:true}:{error:'這個別名已屬於其他人。若要調整，請先到「設定別名」核對。'}
  const words=pairs.filter(p=>p.name===name).map(p=>p.heard)
  if(words.length>=20||[...words,heard].join('、').length>200)
    return {error:'每人最多 20 個別名，合計 200 字。請先到「設定別名」整理。'}
  return {heard,known:false}
}
export function correctedIntro(segment,heard,name,people,pairs){
  if(segment.kind!=='語音'||compactName(heardName(segment,people,pairs))!==compactName(heard))return segment.text
  const shown=heardName({text:segment.text},people,pairs)
  if(!shown||shown===name)return segment.text
  const at=segment.text.indexOf(shown)
  return at<0?segment.text:segment.text.slice(0,at)+name+segment.text.slice(at+shown.length)
}
function nearName(heard,people) {
  const a=[...compactName(heard)]
  if(a.length<3)return ''
  const near=people.filter(name=>{
    const b=[...compactName(name)]
    return a.length===b.length && a.filter((v,i)=>v!==b[i]).length===1
  })
  return near.length===1?near[0]:''
}
function opening(text,people,pairs,assist=false) {
  if(!/報告|报告|我是|我叫|這裡是|这里是/.test(text.slice(0,120)))return
  const greeting=text.match(filler)[0]
  const intro=text.slice(greeting.length).match(/^(?:我是|我叫|這裡是|这里是)\s*/u)?.[0]||''
  const body=text.slice(greeting.length+intro.length)
  const names=[...people.map(name=>({name,heard:name})),...pairs]
  const matches=[]
  function inspect(written,name){
    const rest=body.slice(written.length)
    const sep=rest.match(cueSeparator)[0]
    const marker=rest.slice(sep.length).match(headingWord)?.[0]||''
    if(!marker&&(!intro||(!sep&&rest&&!/^(?:今天|今日|本週|這週|這次|目前|這邊|現在|接下來)/.test(rest))))return
    if(!marker&&/^的/.test(rest.slice(sep.length)))return
    const prefix=greeting+intro+written+sep+marker
    const tail=text.slice(prefix.length).replace(cueSeparator,'')
    return {name,heard:written.trim(),content:tail}
  }
  for(const {heard,name} of names){
    const pattern=[...heard.replace(/\s/gu,'')].map(escapePattern).join('\\s*')
    const hit=body.match(new RegExp('^'+pattern,'iu'))
    if(hit){
      const mark=inspect(hit[0],name)
      if(mark)matches.push(mark)
    }
  }
  if(matches.length){
    const best=matches.sort((a,b)=>b.heard.length-a.heard.length)[0]
    return {...best,name:matches.some(m=>m.name!==best.name)?'':best.name}
  }
  // An unlisted self-introduction ends the preceding attribution. Never guess a name.
  if(assist){
    // The recognizer sometimes leaves out punctuation after 我是 + name.
    // Check only plausible lengths followed by an explicit boundary.
    for(let n=6;n>=2;n--){
      const word=[...body].slice(0,n).join('')
      if([...word].length!==n||!/^\p{Script=Han}+$/u.test(word))continue
      const mark=inspect(word,'')
      if(mark&&matchReading(word,people,pairs))return mark
    }
  }
  const guess=body.match(/^((?:\p{Script=Han}\s*){2,4}?|[a-zA-Z][\w-]{1,24})(?=[\s，,。！!：:、;；]|(?:現在|開始|來|要|進行)?(?:報告|报告)|$)/u)?.[1]?.trim()
  // A final 與 may be a misheard 宇 in a spoken introduction. Keep it
  // unassigned until confirmed, while still rejecting 與 joining two names.
  if(!guess||notName.test(guess)||/請|叫|說|聽|看|幫|替|和|與(?!$)|跟|向|找|等|問|由|做|寫|這|要|請求|送交|提出|關於|一份|一下|開會|已經|完成|提供|安排|發表|負責|確認/.test(guess))return
  const mark=inspect(guess,'')
  if(mark)return {...mark,suggestion:nearName(guess,people)}
}
function chunks(text){
  const re=/[。！？!?；;\n]+[\s]*/gu
  let start=0,result=[]
  for(const m of text.matchAll(re)){
    const end=m.index+m[0].length
    result.push(text.slice(start,end))
    start=end
  }
  if(start<text.length)result.push(text.slice(start))
  return result
}
export function routeSpeech(text,people,initial='',pairs=[],assist=false) {
  let speaker=initial,cue=null
  const lines=[]
  for(const sentence of chunks(text.trim())){
    const part=sentence.trim()
    if(!part)continue
    let mark=opening(part,people,pairs,assist)
    if(assist&&!mark&&/^報告[，,：:]/u.test(part))mark={name:'',heard:'未聽清姓名'}
    if(assist&&mark){
      // An exact, explicitly saved spelling takes priority over a phonetic guess.
      const confirmed=mark.name&&pairs.some(p=>p.name===mark.name&&compactName(p.heard)===compactName(mark.heard))
      const hit=confirmed?{name:mark.name,method:'別名'}:matchReading(mark.heard,people,pairs)
      if(hit)mark={...mark,...hit}
      else if(mark.name)mark.method=compactName(mark.heard)===compactName(mark.name)?'名單':'別名'
    }
    const closing=endCue.test(part)||endSuffix.test(part)
    if(mark){speaker=mark.name;cue=mark}
    const last=lines.at(-1)
    if(last&&!mark&&last.speaker===speaker)last.text+=sentence
    else lines.push({speaker,text:sentence,...(assist&&mark?{intro:mark}:{})})
    if(closing){speaker='';cue={end:true,name:''}}
  }
  return {speaker,cue,lines:lines.map(l=>({...l,text:l.text.trim()}))}
}
// Only spoken input gets punctuation and phonetic help. Keep the recognizer's
// text as evidence whenever we normalize a name or insert punctuation.
export function formatSpeech(text,{people=[],pairs=[],automatic=true,assist=true}={},initial=''){
  const result=automatic?routeSpeech(text,people,initial,pairs,assist):{lines:[{text,speaker:initial}],speaker:initial}
  result.lines=result.lines.map(({text,speaker,intro})=>{
    let display=text
    if(intro?.name&&intro.name!==intro.heard){
      const at=text.indexOf(intro.heard)
      if(at!==-1)display=text.slice(0,at)+intro.name+text.slice(at+intro.heard.length)
    }
    const readable=punctuate(display)
    const method=intro?.method
    return {speaker,text:readable,...(readable!==text?{sourceText:text}:{}),...(method?{method}:{})}
  })
  return result
}
export function couldStartName(text,people,pairs=[],assist=false){
  const key=compactName(text.replace(filler,'').replace(/^(?:我是|我叫|這裡是|这里是)/,'').replace(/[，,\s]+$/,''))
  if(!key)return /^(?:我是|我叫|這裡是|这里是)$/u.test(text)
  if(nearName(key,people)||assist&&matchReading(key,people,pairs))return true
  return [...people,...pairs.map(p=>p.heard)].some(n=>[compactName(n)+'報告',compactName(n)+'报告'].some(v=>key.length<v.length&&v.startsWith(key)))
}

// Preserve the literal cue in transcript evidence. Avoid treating an introduction as a task.
function substantive(s,m) {
  if(endCue.test(s.text.trim()))return ''
  const text=s.text.replace(endSuffix,'')
  const mark=opening(text,m.people||[s.speaker],[])
  if(!mark||(mark.name&&mark.name!==s.speaker))return text
  return mark.content
}
export function items(meeting) {
  if (!meeting) return []
  const groups = new Map()
  for (const s of meeting.segments) {
    if (!s.speaker) continue
    const id=s.parent||s.id
    if (!groups.has(id)) groups.set(id,[])
    groups.get(id).push(s)
  }
  return [...groups].flatMap(([id,sources])=>{
    const anchor = sources.find(s=>s.id===id)
    const text = sources.map(s=>substantive(s,meeting)).filter(Boolean).join(' ')
    if(!text&&!anchor?.edit)return []
    const auto=infer(text)
    // Multiple excerpts may describe milestones only. Require manual confirmation.
    if (sources.length>1 && auto.status==='完成') auto.status='待確認'
    return {id,speaker:anchor.speaker,sources,text,auto,...auto,...anchor.edit,edited:!!anchor.edit}
  })
}
export function ordered(meetings) {
  return [...meetings].sort((a,b)=>b.date.localeCompare(a.date)||b.seq-a.seq)
}
function movement(item,prior) {
  if (item.status==='卡關') return ['卡關','本次狀態為卡關']
  if (!prior) return ['新項目','沒有配對的較早項目']
  if (item.change && item.change!=='自動') return [item.change,'人工判讀：'+item.note]
  if (normalize(item.text)===normalize(prior.text) && item.status===prior.status) return ['持續','原文及狀態相同，沒有新增進展證據']
  if (item.status==='完成' && prior.status!=='完成') return ['進展','狀態由「'+prior.status+'」改為「完成」']
  if (prior.status==='卡關' && item.status==='進行中' && /已解除|已排除|已解決|已恢復/.test(item.text)) return ['進展','原文提及排除障礙，已恢復進行']
  const pct=s=>s.match(/(?:進度|已達|已完成|目前為)\s*(\d{1,3})\s*[%％]/)?.[1]
  const a=pct(prior.text), b=pct(item.text)
  if (+b<=100 && +b>+a && !/預計|目標|將/.test(item.text+prior.text)) return ['進展','原文進度由 '+a+'% 變為 '+b+'%']
  const milestone = item.text.match(/已提交|已送審|已送出|已交付|已修正|已新增|已通過測試|已開始/)
  if(milestone && !prior.text.includes(milestone[0]) && !/未|沒有|預計|是否|[?？]/.test(item.text)) return ['進展','新增里程碑「'+milestone[0]+'」，請核對原文']
  return ['持續','未找到明確的新里程碑，請核對兩次原文']
}
export function report(meetings,id) {
  const list=ordered(meetings), index=list.findIndex(m=>m.id===id)
  if(index<0) return {rows:[],missing:[],earlier:[]}
  const meeting=list[index], prior=list[index+1]
  const earlier=list.slice(index+1).flatMap(m=>items(m).map(i=>({...i,date:m.date,meetingId:m.id})))
  const previous=earlier.filter(i=>i.meetingId===prior?.id)
  const rows=items(meeting), used=new Set(), matches=new Map()
  const pair=(r,p,why)=>{matches.set(r.id,{p,why}); if(p) used.add(p.id)}
  for(const r of rows) {
    if (r.match==='new') pair(r,null,'手動指定新項目')
    else if (r.match && r.match!=='auto') {
      const p=earlier.find(i=>i.id===r.match && i.speaker===r.speaker)
      pair(r,p,p?'人工配對':'先前配對來源已更動，請重新配對')
    }
  }
  const candidates=[]
  for(const r of rows) if(!matches.has(r.id)) {
    for (const p of previous) {
      if (p.speaker!==r.speaker||used.has(p.id)) continue
      const score=similarity(r.title,p.title)
      if (score>=60) candidates.push({r,p,score})
    }
  }
  for (const {r,p,score} of candidates.sort((a,b)=>b.score-a.score)) {
    if(!used.has(p.id)&&!matches.has(r.id)) pair(r,p,'同一報告人，標題相似 '+score+'%')
  }
  for (const r of rows) {
    const {p,why}=matches.get(r.id)||{why:prior?'前次無可配對的同人項目':'沒有較早會議'}
    const [movementLabel,basis]=movement(r,p)
    Object.assign(r,{previous:p,pairReason:why,similarity:p?similarity(r.text,p.text):null,movement:movementLabel,basis})
  }
  return {rows,earlier,prior,missing:previous.filter(i=>!used.has(i.id))}
}
// Traverse only previously matched item IDs belonging to this same person.
export function projectBranches(meetings,mid,filter='') {
  const cache=new Map()
  function get(id){
    if(!cache.has(id))cache.set(id,report(meetings,id))
    return cache.get(id)
  }
  const {rows,missing}=get(mid)
  function history(row,meetingId){
    const chain=[]
    let r=row,id=meetingId
    while(r && r.speaker===row.speaker){
      chain.push({row:r,meetingId:id})
      if(!r.previous)break
      id=r.previous.meetingId
      r=get(id).rows.find(i=>i.id===r.previous.id)
    }
    return chain
  }
  const people=[...new Set([...meetings.find(m=>m.id===mid).people,...missing.map(r=>r.speaker)])]
  return people.filter(p=>!filter||filter===p).map(name=>({
    name,
    work:rows.filter(r=>r.speaker===name).map(r=>({row:r,history:history(r,mid)})),
    missing:missing.filter(r=>r.speaker===name)
  }))
}
export function exportText(meetings, id, type) {
  const m=meetings.find(x=>x.id===id)
  const head=[m.title+' ｜ '+m.date, '參與者：'+m.people.join('、'),'']
  const line=s=>'['+s.time+'] '+(s.speaker||unknown)+'　'+s.text+(s.method?' 〔'+s.method+'〕':'')+(s.sourceText?'\r\n    辨識原文　'+s.sourceText:'')
  if(type==='transcript')return [...head,'逐字稿（依收錄順序）',...m.segments.map(line)].join('\r\n')
  const {rows,missing}=report(meetings,id)
  const out=[...head,'會議紀要　｜　規則建議及人工修訂，請核對原文']
  for (const name of m.people) {
    out.push('','【'+name+'】')
    const own=rows.filter(r=>r.speaker===name)
    if(!own.length)out.push('本次無已歸屬的工作項目')
    for (const r of own) out.push('- '+r.title+'　'+r.status+'　重要度'+r.priority+'（'+r.reason+'）',
      '  '+r.summary, '  '+r.movement+'・'+r.basis+'。'+r.pairReason+(r.previous?'（'+r.previous.date+' '+r.previous.title+'，內容相似 '+r.similarity+'%）':''),
      ...r.sources.map(s=>'  原文 '+line(s)))
  }
  out.push('','前次未再提及（不代表完成）',...missing.map(i=>i.speaker+'　'+i.title+'　前次：'+i.status),'','未標記',...m.segments.filter(s=>!s.speaker).map(line))
  return out.join('\r\n')
}

