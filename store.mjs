import {DatabaseSync} from 'node:sqlite'
import {randomBytes,randomUUID,scrypt,timingSafeEqual,createHash} from 'node:crypto'
import {promisify} from 'node:util'
import {sample} from './sample.mjs'
import {items,ordered,statuses,priorities,aliasList,compactName,aliasProposal,correctedIntro} from './analysis.mjs'

export function assert(ok, message='輸入不正確', code=400) {
  if(!ok) throw Object.assign(new Error(message),{status:code})
}
function str(value,max,required=true) {
  assert(typeof value==='string' && value.trim().length<=max && (!required||value.trim()) && !/[\x00-\x08\x0b-\x1f\x7f]/.test(value),'請確認欄位已填妥且未超過長度限制')
  return value.trim()
}
function pick(v,allowed) {assert(allowed.includes(v),'選項無效');return v}
function stamp(v) {assert(typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v),'請填入時、分、秒');return v}
export const token=()=>randomBytes(32).toString('hex')
export const digest=v=>createHash('sha256').update(v).digest('hex')
const derive=(password,salt)=>promisify(scrypt)(password,salt,64,{N:131072,r:8,p:1,maxmem:160*1024*1024})
export async function encode(password) {
  assert(typeof password==='string' && password.trim().length>=12 && password.length<=128,'密碼須為 12 至 128 字元')
  return hashPassword(password)
}
async function hashPassword(password){
  const salt=token()
  return salt+':'+(await derive(password,salt)).toString('hex')
}
export async function verify(password,encoded) {
  const [salt,hex]=encoded?.split(':')||['invalid','0'.repeat(128)]
  return timingSafeEqual(await derive(typeof password==='string'?password.slice(0,128):'',salt),Buffer.from(hex,'hex'))
}
export const roles=['admin','editor','viewer']
export function username(s) {
  const v=str(s,40).toLowerCase()
  assert(/^[a-z0-9][a-z0-9._-]{1,39}$/.test(v),'帳號限 2–40 個英數字、點、底線及連字號')
  return v
}
export function openStore(file) {
  const db=new DatabaseSync(file)
  db.exec('PRAGMA busy_timeout=4000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;'+
    'CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY, hash TEXT NOT NULL, role TEXT NOT NULL, disabled INTEGER DEFAULT 0);'+
    'CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, name TEXT REFERENCES users(name), expires INTEGER);'+
    'CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL);'+
    "INSERT OR IGNORE INTO workspace VALUES (1,0,'[]');"+
    'CREATE TABLE IF NOT EXISTS consent (meeting TEXT, host TEXT, at INTEGER);'+
    'CREATE TABLE IF NOT EXISTS speaker_aliases (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, pairs TEXT NOT NULL);'+
    "INSERT OR IGNORE INTO speaker_aliases VALUES(1,0,'[]');")
  const query=(sql,...p)=>db.prepare(sql).get(...p)
  const run=(sql,...p)=>db.prepare(sql).run(...p)
  const all=(sql,...p)=>db.prepare(sql).all(...p)
  if(!all('PRAGMA table_info(users)').some(c=>c.name==='local_default'))
    db.exec('ALTER TABLE users ADD COLUMN local_default INTEGER NOT NULL DEFAULT 0')
  function read(){
    const {revision,data}=query('SELECT revision,data FROM workspace WHERE id=1')
    return {revision,meetings:JSON.parse(data)}
  }
  function aliases(){
    const {version,pairs}=query('SELECT version,pairs FROM speaker_aliases WHERE id=1')
    return {version,pairs:JSON.parse(pairs)}
  }
  function saveAliases(body){
    const previous=aliases()
    const conflict='別名已由其他人更新。請複製變更內容，關閉後重新開啟別名設定。'
    assert(previous.version===body.version,conflict,409)
    const m=read().meetings.find(m=>m.id===body.meeting)
    assert(m,'找不到會議',404)
    assert(Array.isArray(body.pairs)&&body.pairs.length<=m.people.length*20,'每人最多 20 個別名')
    const pairs=body.pairs.map(p=>{
      assert(p&&typeof p==='object','別名格式不正確')
      return {name:pick(p.name,m.people),heard:str(p.heard,30)}
    })
    for(const name of m.people){
      const spellings=pairs.filter(p=>p.name===name).map(p=>p.heard)
      assert(spellings.length<=20&&spellings.join('、').length<=200,'每人最多 20 個別名，合計 200 字')
    }
    // Editing this roster must leave absent people's aliases intact.
    const retained=previous.pairs.filter(p=>!m.people.includes(p.name))
    const merged=[...retained,...pairs]
    try{
      aliasList(m.people,pairs)
      const keys=new Set(retained.map(p=>compactName(p.heard)))
      for(const p of pairs)if(keys.has(compactName(p.heard)))throw new Error('「'+p.heard+'」已是其他成員的別名，請換一個稱呼。')
    }catch(error){assert(false,error.message)}
    assert(run('UPDATE speaker_aliases SET version=version+1,pairs=? WHERE id=1 AND version=?',
      JSON.stringify(merged),body.version).changes,conflict,409)
    return aliases()
  }
  // One transaction for the correction and the additive spelling. Re-read
  // aliases under the write lock, retaining absent members and concurrent additions.
  function correctWithAlias(body){
    db.exec('BEGIN IMMEDIATE')
    try{
      const state=read()
      const m=state.meetings.find(x=>x.id===body.meeting)
      const segment=m?.segments.find(x=>x.id===body.id)
      assert(segment,'找不到會議或段落',404)
      const before=aliases()
      const choice=aliasProposal(str(body.alias,30),body.speaker,m.people,before.pairs)
      assert(!choice.error,choice.error)
      const original=segment.sourceText||segment.text
      const text=body.text===segment.text?correctedIntro(segment,choice.heard,body.speaker,m.people,before.pairs):body.text
      const renamed=text!==body.text
      const id=mutate(state,{...body,op:'correct',text},false)
      if(renamed)segment.sourceText=original
      save(state)
      if(!choice.known){
        const next=[...before.pairs,{name:body.speaker,heard:choice.heard}]
        assert(run('UPDATE speaker_aliases SET version=version+1,pairs=? WHERE id=1 AND version=?',
          JSON.stringify(next),before.version).changes,'別名剛有變動，請重新確認。',409)
      }
      const directory=aliases()
      db.exec('COMMIT')
      return {id,meetings:state.meetings,revision:state.revision+1,directory}
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  function save({revision,meetings}) {
    assert(run('UPDATE workspace SET revision=revision+1,data=? WHERE id=1 AND revision=?',JSON.stringify(meetings),revision).changes,'資料有更新，請重新整理後再試',409)
  }
  async function init(demo=false,reset=false,pass=randomBytes(18).toString('base64url')) {
    const localDefault=pass==='admin'&&(!reset||demo)
    const hash=await (localDefault?hashPassword(pass):encode(pass))
    db.exec('BEGIN IMMEDIATE')
    try {
      if(reset) {
        assert(run("UPDATE users SET hash=?,disabled=0,role='admin',local_default=? WHERE name='admin'",hash,Number(localDefault)).changes,'請先初始化')
        run("DELETE FROM sessions WHERE name='admin'")
      } else {
        assert(!query("SELECT name FROM users LIMIT 1"),'已初始化，不會覆寫資料')
        run("INSERT INTO users (name,hash,role,local_default) VALUES ('admin',?,'admin',?)",hash,Number(localDefault))
        if(demo) save({revision:0,meetings:sample()})
      }
      db.exec('COMMIT')
    }catch(e){db.exec('ROLLBACK');throw e}
    return pass
  }
  return {query,run,all,init,read,save,aliases,saveAliases,correctWithAlias,close:()=>db.close()}
}
function fields(body,m) {
  return {speaker:pick(body.speaker,['',...m.people]),time:stamp(body.time),text:str(body.text,3000)}
}
function detach(m,s) {
  const anchor=m.segments.find(a=>a.id===(s.parent||s.id))
  delete anchor.edit
  if (s.parent) {delete s.parent;return}
  for (const child of m.segments.filter(c=>c.parent===s.id)) delete child.parent
}
export function mutate(state,b,canSpeak) {
  const {meetings,revision}=state
  const m=meetings.find(a=>a.id===b.meeting)
  if(b.op!=='append') assert(b.revision===revision,'另一位成員已更新資料。請先複製修改內容，再關閉視窗重新核對。',409)
  if(b.op==='create') {
    const title=str(b.title,80), date=str(b.date,10)
    assert(/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date,'日期無效')
    assert(Array.isArray(b.people)&&b.people.length>0&&b.people.length<=50,'請輸入 1 到 50 人')
    const people=b.people.map(s=>str(s,30))
    assert(!people.includes('未標記')&&new Set(people).size===people.length,'請用不同名稱區分同名成員，未標記為保留字')
    const id=randomUUID()
    meetings.push({id,title,date,people,seq:meetings.length+1,segments:[]})
    return id
  }
  assert(m,'找不到會議',404)
  if(b.op==='append') {
    assert(Array.isArray(b.lines)&&b.lines.length>0&&b.lines.length<=100,'每次限 1 到 100 段')
    const kind=pick(b.kind,['語音','手動'])
    if(kind==='語音')assert(canSpeak,'請重新確認同意並啟動辨識',403)
    const batch=str(b.batch,64)
    assert(/^[a-f0-9-]{20,64}$/.test(batch))
    if(!m.segments.some(s=>s.batch===batch)){
      for(const line of b.lines){
        const row={...fields(line,m),kind,batch,id:randomUUID()}
        if(kind==='語音'){
          if(line.sourceText)row.sourceText=str(line.sourceText,3000)
          if(line.method)row.method=pick(line.method,['名單','別名','同音','近音','同音待確認','別名同音'])
        }
        m.segments.push(row)
      }
    }
    return m.id
  }
  const s=m.segments.find(i=>i.id===b.id)
  assert(s,'找不到段落',404)
  if (b.op==='correct') {
    const updated=fields(b,m)
    if(updated.speaker!==s.speaker||updated.text!==s.text){
      detach(m,s)
      delete s.method
      if(updated.text!==s.text)delete s.sourceText
    }
    if (b.split===true) {
      const parts=updated.text.split(/\r?\n/).map(p=>p.trim()).filter(Boolean)
      assert(parts.length>=2&&parts.length<=100,'拆分時請用換行分成 2 到 100 段')
      detach(m,s)
      updated.text=parts.shift()
      m.segments.splice(m.segments.indexOf(s)+1,0,...parts.map(text=>({...updated,text,id:randomUUID(),kind:s.kind,corrected:true})))
    }
    Object.assign(s,updated,{corrected:true})
  } else if (b.op==='group') {
    if(b.target) {
      const a=m.segments.find(i=>i.id===b.target)
      assert(a && a!==s && !a.parent && a.speaker && a.speaker===s.speaker,'只能併入同一人的其他項目')
      assert(!m.segments.some(c=>c.parent===s.id),'請先拆開已合併的段落')
      detach(m,s)
      delete a.edit
      s.parent=a.id
    } else detach(m,s)
  } else if(b.op==='edit') {
    assert(s.speaker&&!s.parent)
    if(b.reset) {delete s.edit;return m.id}
    const title=str(b.title,60),summary=str(b.summary,120),reason=str(b.reason,140)
    assert(summary.split('\n').length<=2,'大綱請限制在兩行內')
    const status=pick(b.status,statuses), priority=pick(b.priority,priorities)
    if(status==='完成')assert(b.confirm===true,'標示完成前請核對原文')
    const match=str(b.match,64)
    if(!['new','auto'].includes(match)){
      const sorted=ordered(meetings)
      const older=sorted.slice(sorted.indexOf(m)+1)
      assert(older.some(o=>items(o).some(r=>r.id===match&&r.speaker===s.speaker)),'限配對同一人較早的項目')
      assert(!m.segments.some(c=>c!==s&&c.edit?.match===match),'已有其他項目手動配對此來源')
    }
    const change=pick(b.change,['自動','進展','持續'])
    const note=str(b.note,120,change!=='自動')
    s.edit={title,summary,reason,status,priority,match,change,note}
  } else assert(false)
  return m.id
}

