// Local Mandarin readings, without tones. A sound match is only evaluated
// inside a spoken introduction, never by searching the report for a name.
import syllables from './offline/pinyin.mjs'
const readings=new Map()
for(const [sound,characters] of Object.entries(syllables)){
  for(const ch of characters){
    if(!readings.has(ch))readings.set(ch,[])
    readings.get(ch).push(sound)
  }
}
const key=s=>s.normalize('NFKC').replace(/[\s·]/gu,'').toLowerCase()
const fold=s=>s.replace(/^([zcs])h/,'$1')
function distance(heard,target){
  const a=[...key(heard)],b=[...key(target)]
  if(a.length!==b.length||a.length<2||a.length>6)return Infinity
  let soft=0
  for(let i=0;i<a.length;i++){
    if(a[i]===b[i])continue
    const from=readings.get(a[i]),to=readings.get(b[i])
    if(!from||!to)return Infinity
    if(from.some(p=>to.includes(p)))continue
    if(from.some(p=>to.some(q=>fold(p)===fold(q))))soft++
    else return Infinity
  }
  return soft===0?0:soft===1&&a.length>=3?1:Infinity
}
export function matchReading(heard,people,pairs=[]){
  if(!/^\p{Script=Han}{2,6}$/u.test(key(heard)))return
  const allowed=new Set(people)
  const matches=new Map()
  function inspect(name,spelling){
    const diff=distance(heard,spelling)
    if(Number.isFinite(diff)&&(!matches.has(name)||diff<matches.get(name).diff||key(spelling)===key(heard)))matches.set(name,{name,diff,spelling})
  }
  for(const name of people)inspect(name,name)
  for(const p of pairs)if(allowed.has(p.name))inspect(p.name,p.heard)
  const results=[...matches.values()]
  if(!results.length)return
  if(results.length!==1)return {name:'',method:'同音待確認',candidates:results.map(r=>r.name)}
  const {name,spelling,diff}=results[0]
  const method=key(heard)===key(spelling)?name===spelling?'名單':'別名':diff?'近音':name===spelling?'同音':'別名同音'
  return {name,method,spelling}
}

// Adapted for completed meeting utterances from the supplied idea-voice.js.
// Preserve existing punctuation and leave typed input and URL paths untouched.
export function punctuate(text){
  let s=text.trim()
  if(!s||!/\p{Script=Han}/u.test(s))return s
  const existing=/[。！？!?…；;：:，、,.]["'」』）)]*$/u
  const urls=[...s.matchAll(/https?:\/\/[^\s\u3000，。！？]+/gu)]
  let cursor=0,formatted=''
  for(const term of s.matchAll(/(?<![之只不])(?:但是|不過|而且|接著|然後|另外|最後|所以|因此|舉例來說|接下來|以上是我的報告|報告完畢|謝謝大家)/gu)){
    const i=term.index,part=s.slice(cursor,i).trimEnd()
    if(urls.some(m=>i>=m.index&&i<m.index+m[0].length))continue
    if(part.split(/[。！？!?；;：:，,]/u).at(-1).trim().length<5||s.slice(i+term[0].length).trim().length<2||existing.test(part))continue
    formatted+=part+'，'
    cursor=i
  }
  s=formatted+s.slice(cursor)
  s=s.replace(/^((?:大家好|各位好|早安|午安))(?=[\p{Script=Han}])/u,'$1，')
  s=s.replace(/^((?:(?:大家好|各位好|早安|午安)[，,])?(?:我是|我叫|這裡是)?[\p{Script=Han}A-Za-z]{2,6}(?:來|開始)?報告)(?=(?:今天|昨天|我們|這|目前|上週|本週|下週|進度|我|接下來|關於|已經|訂單|系統|網站|測試))/u,'$1，')
  if(!existing.test(s)&&!urls.some(m=>m.index+m[0].length===text.trim().length)){
    const clause=s.split(/[。！？!?；;，,]/u).at(-1).trim().replace(/["'」』）)]+$/u,'')
    const question=/^(?:請問|為什麼|要不要|能不能|可不可以|該不該|什麼時候|你覺得)/u.test(clause)||
      /(?:嗎(?:呢)?|呢|對不對|好不好|行不行|可不可以|能不能|要不要|是不是|有沒有|怎麼辦)$/u.test(clause)
    s+=question?'？':'。'
  }
  return s
}

