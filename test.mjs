import test from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {cpSync,mkdirSync,mkdtempSync,rmSync,writeFileSync,realpathSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createServer} from 'node:http'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {sample} from './sample.mjs'
import {matchReading,punctuate} from './speech.mjs'
import {heardName,aliasProposal,formatSpeech,report,infer,items,similarity,exportText,routeSpeech,couldStartName,aliasList,projectBranches,rosterAliases} from './analysis.mjs'
import {openStore,mutate,verify} from './store.mjs'
import {runningHere,serve} from './server.mjs'
test('Windows 免安裝啟動檔只用包內 Node.js，支援中文與空白路徑', {skip:process.platform!=='win32'},t=>{
  const cwd=mkdtempSync(join(tmpdir(),'會議 免安裝-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true,maxRetries:3}))
  for(const file of ['runtime/node.exe','start.cmd','preview.cmd','offline/pinyin.mjs'])
    cpSync(join(import.meta.dirname,file),join(cwd,file))
  // Probe both real launchers without opening a browser or starting a meeting.
  writeFileSync(join(cwd,'server.mjs'),`
    import {DatabaseSync} from 'node:sqlite'
    const db=new DatabaseSync(':memory:')
    db.close()
    console.log(JSON.stringify([process.execPath,process.arch,...process.argv.slice(2)]))
  `)
  const SystemRoot=process.env.SystemRoot,cmd=join(SystemRoot,'System32','cmd.exe')
  const env={SystemRoot,WINDIR:SystemRoot,ComSpec:cmd,PATH:join(SystemRoot,'System32'),USERPROFILE:cwd,TEMP:cwd,TMP:cwd}
  for(const [launcher,args] of [['start.cmd',['first-run','--open']],['preview.cmd',['demo']]]){
    const result=spawnSync(cmd,['/d','/c',launcher],{cwd,env,encoding:'utf8',windowsHide:true,timeout:15000,input:''})
    assert.equal(result.status,0,result.error?.message||result.stderr||result.stdout)
    const [exe,platform,...actual]=JSON.parse(result.stdout)
    assert.equal(realpathSync(exe).toLowerCase(),realpathSync(join(cwd,'runtime','node.exe')).toLowerCase())
    assert.equal(platform,'x64')
    assert.deepEqual(actual,args)
  }
})
test('本機重開只接受同資料夾的正式服務，拒絕範例、其他副本和轉址',async t=>{
  const db=openStore(':memory:')
  const normal=await serve(db,{port:0})
  const demo=await serve(db,{demo:true,port:0})
  const other=createServer((req,res)=>{
    if(req.url==='/api/session'&&req.headers['x-meeting-launcher']){
      res.writeHead(200,{'Content-Type':'application/json'})
      return res.end('{"demo":false,"user":null}')
    }
    res.writeHead(302,{location:normal.origin});res.end()
  })
  await new Promise(resolve=>other.listen(0,'127.0.0.1',resolve))
  t.after(()=>{normal.server.close();demo.server.close();other.close();db.close()})
  assert.equal(await runningHere(normal.server.address().port),true)
  assert.deepEqual(await (await fetch(normal.origin+'/api/session')).json(),{user:null,demo:false})
  await assert.rejects(runningHere(demo.server.address().port),/已被占用/)
  const port=other.address().port
  await assert.rejects(runningHere(port),/已被占用/)
  other.removeAllListeners('request')
  other.on('request',(_,res)=>{res.writeHead(302,{location:normal.origin+'/api/session'});res.end()})
  await assert.rejects(runningHere(port),/已被占用/)
  await new Promise(resolve=>other.close(resolve))
  assert.equal(await runningHere(port),false)
})
test('停止後複製整個 data，另一目錄仍保有管理密碼、角色、會議、逐字稿與別名',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'meeting-move-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const src=join(dir,'original','data'),dst=join(dir,'new','data')
  mkdirSync(src,{recursive:true})
  const first=openStore(join(src,'meetings.sqlite'))
  const password=await first.init()
  const state=first.read()
  const meeting=mutate(state,{op:'create',title:'合成移機測試',date:'2026-12-17',people:['測試甲'],revision:0})
  mutate(state,{meeting,op:'append',kind:'手動',batch:randomUUID(),lines:[{text:'測試移轉。',time:'09:00:00',speaker:'測試甲'}]})
  first.save(state)
  first.saveAliases({meeting,version:0,pairs:[{name:'測試甲',heard:'阿甲'}]})
  first.run("INSERT INTO users (name,hash,role) SELECT 'member',hash,'viewer' FROM users WHERE name='admin'")
  first.close()
  cpSync(src,dst,{recursive:true})
  const second=openStore(join(dst,'meetings.sqlite'))
  try{
    const admin=second.query("SELECT role,hash FROM users WHERE name='admin'")
    assert.equal(admin.role,'admin')
    assert.ok(await verify(password,admin.hash))
    assert.equal(second.query("SELECT role FROM users WHERE name='member'").role,'viewer')
    assert.deepEqual(second.read().meetings,state.meetings)
    assert.deepEqual(second.aliases().pairs,[{name:'測試甲',heard:'阿甲'}])
  }finally{second.close()}
})
test('發音比對只對當場的自報姓名生效，原文和標點分開保留',()=>{
  const settings={people:['張仲賢','陳柏宇','李心怡'],pairs:[{name:'張仲賢',heard:'阿賢'}]}
  for(const [original,name] of [['張中嫌報告今天要開會','張仲賢'],['我是陳博宇，這週處理訂單','陳柏宇'],['李欣一報告，今天測試','李心怡'],['啊閒報告，今天跑測試','張仲賢']]){
    const r=formatSpeech(original,settings,'陳柏宇')
    assert.equal(r.speaker,name)
    assert.equal(r.lines[0].sourceText,original)
    assert.ok(r.lines[0].text.includes(name))
    assert.ok(r.lines[0].text.endsWith('。'))
  }
  assert.equal(formatSpeech('張仲嫌報告，簽核。',{...settings,assist:false},'陳柏宇').speaker,'')
  assert.equal(formatSpeech('大家好我是陳博宇今天要說明新內容',settings,'李心怡').speaker,'陳柏宇')
  assert.equal(formatSpeech('我請陳博宇報告進度',settings,'張仲賢').speaker,'張仲賢')
  assert.equal(formatSpeech('確認陳柏宇的測試',settings,'張仲賢').speaker,'張仲賢')
  assert.equal(formatSpeech('陳柏宇報告。',{...settings,automatic:false},'張仲賢').speaker,'張仲賢')
  assert.equal(formatSpeech('報告，今天測試系統',settings,'陳柏宇').speaker,'')
  assert.equal(formatSpeech('張仲賢報告，今天開會。陳博宇報告這週測試。',settings).lines[1].speaker,'陳柏宇')
  assert.equal(formatSpeech('報告完畢。',settings,'李心怡').speaker,'')
  assert.equal(formatSpeech('王小美報告，工作完成了。',settings,'陳柏宇').speaker,'')
  assert.ok(couldStartName('陳博宇',settings.people,[],true))
  assert.equal(matchReading('啊嫌',['陳柏宇'],settings.pairs),undefined)
})
test('同音成員、近音與別名衝突保留未標記，避免替他人下結論',()=>{
  const people=['李欣怡','李心儀','黃志明']
  const pairs=[{name:'黃志明',heard:'黎新宜'}]
  assert.equal(formatSpeech('我是黎新宜，今天測試',{people,pairs}).speaker,'黃志明')
  assert.equal(formatSpeech('我是黎新宜，今天測試',{people,pairs:[]}).speaker,'')
  for(const s of ['李心怡報告，今天測試','李欣怡報告']){
    const r=formatSpeech(s,{people,pairs},'黃志明')
    assert.equal(r.speaker,'')
    assert.equal(r.cue.candidates.length,3)
    assert.equal(r.lines[0].method,'同音待確認')
  }
  assert.equal(matchReading('章中弦',['張仲賢']).name,'張仲賢')
  assert.equal(matchReading('章總閒',['張仲賢']).method,'近音')
  assert.equal(matchReading('小雨',['陳柏宇'],[{name:'陳柏宇',heard:'小宇'}]).name,'陳柏宇')
})
test('確認段落補標點，保護既有標點、網址、英數與小數',()=>{
  for(const [input,result] of [
    ['張仲賢報告今天測試','張仲賢報告，今天測試。'],
    ['今天完成第一版但是還有一項要改','今天完成第一版，但是還有一項要改。'],
    ['請問進度如何','請問進度如何？'],['可以交付嗎','可以交付嗎？'],
    ['進度為 45.6%，API 目前正常。','進度為 45.6%，API 目前正常。'],
    ['連結 https://local.example/另外/test','連結 https://local.example/另外/test'],
    ['API 1.3','API 1.3'],['「這樣好嗎？」','「這樣好嗎？」']
  ])assert.equal(punctuate(input),result)
})
const weeks=sample()
const latest=weeks.at(-1)
const data=report(weeks,latest.id)
const segment=(text,speaker='甲')=>({id:randomUUID(),time:'09:00:00',text,speaker})
test('自報姓名才換人；一般提及、轉述、部分姓名不搶走歸屬',()=>{
  const people=['張仲賢','王小美']
  for(const line of ['張仲賢報告，付款測試。','大家好，我是張仲賢，今天討論訂單。','我叫張仲賢。','張 仲 賢，報告，本週進度','張仲賢报告新的进度','我是張仲賢今天要說明新內容','張仲賢報告上週進展']){
    assert.equal(routeSpeech(line,people,'王小美').speaker,'張仲賢',line)
  }
  for(const line of ['張仲賢','這次請張仲賢報告。','謝謝張仲賢報告','張仲賢報告的內容待確認','我請張仲賢報告','測試報告已經完成。','張仲賢報告書在這裡','我是張仲賢的同事','今天報告本週進度']){
    assert.equal(routeSpeech(line,people,'王小美').speaker,'王小美',line)
  }
  assert.equal(routeSpeech('報告完畢。',people,'王小美').speaker,'')
  assert.equal(couldStartName('張仲賢',people),true)
  assert.equal(couldStartName('張仲嫌',people),true)
  const ended=routeSpeech('張仲賢報告，簽核已完成，報告完畢。',people)
  assert.equal(ended.speaker,'')
  assert.equal(ended.lines[0].speaker,'張仲賢')
  assert.equal(couldStartName('張仲賢報告',people),false)
})
test('一段兩位報告人；他人不混入，各自保留原話，報名本身不成為工作項目',()=>{
  const people=['張仲賢','王小美']
  const text='張仲賢報告，網站，進度 40%。目前持續開發中。王小美報告，資料清理，已完成。'
  const result=routeSpeech(text,people)
  assert.deepEqual(result.lines.map(l=>l.speaker),people)
  assert.equal(result.lines.map(l=>l.text).join(''),text)
  assert.equal(result.speaker,'王小美')
  const m={people,segments:[segment('張仲賢報告。',people[0]),...result.lines.map(s=>segment(s.text,s.speaker)),segment('報告完畢。',people[1])]}
  assert.deepEqual(items(m).map(r=>r.title),['網站','資料清理'])
  assert.equal(items(m)[0].sources[0].text,result.lines[0].text)
  assert.ok(!items(m)[1].summary.includes('王小美報告'))
})
test('未列名與近似姓名均清除前一人，不私自推定同音字；唯一別名才自動套用',()=>{
  const people=['張仲賢','陳佳玲']
  const review=routeSpeech('張仲嫌報告，金流測試。',people,'陳佳玲')
  assert.equal(review.speaker,'')
  assert.equal(review.cue.suggestion,'張仲賢')
  assert.equal(routeSpeech('林志遠報告，網站測試。',people,'陳佳玲').speaker,'')
  const aliases=aliasList(people,[{heard:'張仲嫌',name:'張仲賢'}])
  assert.equal(routeSpeech('張仲嫌報告，金流測試。',people,'陳佳玲',aliases).speaker,'張仲賢')
  assert.throws(()=>aliasList(people,[{heard:'陳佳玲',name:'張仲賢'}]),/重複/)
  assert.throws(()=>aliasList(people,[...aliases,{heard:'張仲嫌',name:'陳佳玲'}]),/重複/)
  assert.equal(routeSpeech('張仲嫌報告，開發。',[...people,'張仲良']).cue.suggestion,'')
  assert.equal(routeSpeech('林小明報告，開發。',['林小明','林 小明'],'原先').speaker,'')
})
test('裝置端中文合成語音的誤聽案例，無標點時僅接受已核對別名',async()=>{
  const {Converter}=await import('./offline/cn2t.mjs')
  const tw=Converter({from:'cn',to:'tw'})
  const people=['張仲賢','陳柏宇']
  // Actual Vosk text from two synthesized introductions, before OpenCC.
  const a=tw('张总中报告今天我们要开会测试麦克风')
  const b=tw('陈波与报告订单系统正在测试')
  assert.equal(routeSpeech(a,people,people[1]).speaker,'')
  assert.equal(routeSpeech(b,people,people[0]).speaker,'')
  assert.equal(routeSpeech('甲與乙報告進度',people,people[0]).speaker,people[0])
  const list=aliasList(people,[{heard:'張總中',name:people[0]},{heard:'陳波與',name:people[1]}])
  assert.equal(routeSpeech(a,people,'',list).speaker,people[0])
  assert.equal(routeSpeech(tw('报告完毕'),people,people[0],list).speaker,'')
  assert.equal(routeSpeech(b,people,'',list).speaker,people[1])
  assert.match(a,/開會測試麥克風/)
})
test('樹狀圖沿配對追溯各週，同名項目不跨人；人工指定新項目會截斷分支',()=>{
  const branches=projectBranches(weeks,latest.id,'林以安')
  assert.equal(branches.length,1)
  const root=branches[0]
  assert.equal(root.work.find(w=>w.row.title==='會員中心改版').history.length,3)
  assert.deepEqual(root.missing.map(r=>r.title),['插圖授權'])
  const a=segment('網站，進行中。'),b=segment('網站，進行中。','乙')
  const c=segment('網站，持續開發。'),d=segment('網站，已完成。','乙')
  c.edit={match:'new'}
  const series=[{id:'a',people:['甲','乙'],date:'2026-01-01',segments:[a,b]},{id:'b',people:['甲','乙'],date:'2026-01-08',segments:[c,d]}]
  const graph=projectBranches(series,'b')
  assert.equal(graph[0].work[0].history.length,1)
  assert.deepEqual(graph[1].work[0].history.map(n=>n.row.id),[d.id,b.id])
})
test('共用別名獨立保存、重開舊版資料庫、缺席後再加入、撞名防護與刪除',t=>{
  const dir=mkdtempSync(join(tmpdir(),'alias-persist-'))
  const file=join(dir,'legacy.sqlite')
  const old=new DatabaseSync(file)
  old.exec('CREATE TABLE workspace (id INTEGER PRIMARY KEY,revision INTEGER NOT NULL,data TEXT NOT NULL)')
  const meeting=(id,people)=>({id,people,segments:[],title:'模擬週會',date:'2027-01-02',seq:1})
  const original=[meeting('start',['林以安','陳柏宇']),meeting('absent',['陳柏宇']),meeting('back',['林以安','張仲賢']),meeting('conflict',['林以安','林乙安'])]
  old.prepare('INSERT INTO workspace VALUES (1,42,?)').run(JSON.stringify(original))
  old.close()
  let db=openStore(file)
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})})
  assert.deepEqual(db.aliases(),{version:0,pairs:[]})
  const pair={name:'林以安',heard:'林乙安'}
  const update=(meeting,pairs,version=db.aliases().version)=>db.saveAliases({meeting,version,pairs})
  update('start',[pair])
  assert.throws(()=>update('start',[],0),/更新/)
  assert.throws(()=>update('start',[{...pair,name:'張仲賢'}]),/無效/)
  assert.throws(()=>update('start',[{...pair,heard:'陳柏宇'}]),/重複/)
  assert.throws(()=>update('start',[{...pair,heard:'林 以 安'}]),/重複/)
  assert.throws(()=>update('absent',[{...pair,name:'陳柏宇'}]),/其他成員/)
  assert.deepEqual(rosterAliases(original[1].people,db.aliases().pairs).usable,[])
  update('absent',[{name:'陳柏宇',heard:'陳柏雨'}])
  db.close()
  db=openStore(file)
  const {usable}=rosterAliases(original[2].people,db.aliases().pairs)
  assert.deepEqual(usable,[pair])
  assert.equal(routeSpeech('林乙安報告，介面已完成。',original[2].people,'',usable).speaker,'林以安')
  const blocked=rosterAliases(original[3].people,db.aliases().pairs)
  assert.deepEqual(blocked.blocked,[pair])
  assert.equal(routeSpeech('林乙安報告，進度 30%。',original[3].people,'',blocked.usable).speaker,'林乙安')
  update('back',[])
  assert.deepEqual(db.aliases().pairs,[{name:'陳柏宇',heard:'陳柏雨'}])
  assert.deepEqual(db.read(),{revision:42,meetings:original})
})
function compare(a,b){
  return report([{id:1,date:'2026-10-01',segments:a},{id:2,date:'2026-10-08',segments:b}],2)
}
test('相似度與進展獨立，重複內容不加分',()=>{
  const r=data.rows.find(r=>r.title==='設計系統')
  assert.equal(r.similarity,100)
  assert.equal(r.movement,'持續')
  const search=data.rows.find(r=>r.title==='搜尋效能優化')
  assert.equal(search.movement,'進展')
  assert.match(search.basis,/40%.*75%/)
  assert.equal(data.rows.find(r=>r.title==='金流串接').movement,'卡關')
  assert.equal(similarity('A，B！','aB'),100)
  const near=compare([segment('新版網站，正在整理產品圖片與說明文字。')],[segment('新版網站，正在整理產品圖片與說明文字和格式。')]).rows[0]
  assert.ok(near.similarity>85)
  assert.equal(near.movement,'持續')
})
test('沒有提到不等於完成，未知說話者不列入個人報告',()=>{
  assert.equal(data.missing.length,1)
  assert.equal(data.missing[0].title,'插圖授權')
  assert.equal(data.missing[0].status,'待確認')
  assert.equal(compare([],[segment('已完成','')]).rows.length,0)
})
test('相同項目不能合併不同人，一對一配對且可改配',()=>{
  const a=segment('備份，進度 20%'),b=segment('備份，進度 60%','乙')
  const r=compare([a],[b])
  assert.equal(r.rows[0].movement,'新項目')
  assert.equal(r.missing.length,1)
  const c=segment('備份，進度 60%'),d=segment('備份，進度 20%')
  assert.equal(compare([a],[c,d]).rows.filter(i=>i.previous).length,1)
  c.edit={match:'new'}
  assert.equal(compare([a],[c]).rows[0].movement,'新項目')
  c.edit={match:a.id,change:'持續',note:'複核前次進度'}
  assert.equal(compare([a],[c]).rows[0].movement,'持續')
})
test('不能從預期或否定宣布完成，重要度可追溯命中詞',()=>{
  for(const text of ['尚未完成','預計明天完成','快要完成','已完成 30%','是否已完成？','如果已完成，等通知','部分已完成','已完成一半','希望週五前完成','未完成驗收','沒有完成','進度 100%','已完成，仍需修改。','已完成，測試進行中。','預定正式上線','已經完成了嗎'])assert.notEqual(infer(text).status,'完成',text)
  assert.equal(infer('測試，已完成。').status,'完成')
  assert.equal(infer('卡關已解除，正在進行中。').status,'進行中')
  const long='測試進度。'+'補充一般事項。'.repeat(20)+'週五前需決策。'
  assert.equal(infer(long).summary,'測試進度。\n週五前需決策。')
  assert.equal(infer('測試，卡關。').priority,'高')
  assert.match(infer('明天前交付').reason,/明天前/)
  assert.match(infer('待決策').reason,/待決策/)
})
test('文本匯出保留時戳及人工修正；更改姓名重算分組',()=>{
  const a=segment('介面，已提交'),b=segment('待決策'),c=segment('暫時未知','')
  const m={id:1,people:['甲','乙'],segments:[a,b,c],title:'合成會議',date:'2026-01-01'}
  const change=body=>mutate({revision:1,meetings:[m]},{revision:1,meeting:1,...body})
  change({op:'group',id:b.id,target:a.id})
  assert.equal(items(m)[0].sources.length,2)
  const edit={op:'edit',id:a.id,title:'介面',summary:'合成大綱',priority:'高',status:'完成',reason:'人工核對',match:'auto',change:'自動',note:''}
  assert.throws(()=>change(edit),/核對/)
  change({...edit,confirm:true})
  assert.match(exportText([m],1,'minutes'),/合成大綱/)
  assert.match(exportText([m],1,'transcript'),/09:00:00\] 未標記/)
  change({...b,op:'correct',speaker:'乙'})
  assert.equal(items(m).length,2)
  assert.equal(items(m)[0].edited,false)
  assert.throws(()=>change({op:'group',id:b.id,target:a.id}),/同一人/)
  change({...b,op:'correct',text:'收件，進行中。\n出版，卡關。',split:true})
  assert.deepEqual(items(m).map(i=>i.speaker),['甲','乙','乙'])
  assert.equal(items(m)[2].status,'卡關')
})
test('只取自報開場原文，避免把內文、其他人的姓名或別名加入個人設定',()=>{
  const people=['張仲賢','陳柏宇']
  const pairs=[{name:'未出席者',heard:'阿明'},{name:'張仲賢',heard:'A君'}]
  assert.equal(heardName({sourceText:'陳博宇報告，這週處理訂單',text:'陳柏宇報告，這週處理訂單。'},people),'陳博宇')
  assert.equal(heardName({text:'已將報告交給張仲賢。陳柏宇報告，今天測試。'},people),'')
  assert.equal(heardName({text:'我是張總翔，這週有更新。'},people),'張總翔')
  for(const word of ['','阿明','陳柏宇','張仲賢','未標記','名，字','張總翔報告','名'.repeat(31)])
    assert.ok(aliasProposal(word,'張仲賢',people,pairs).error,word)
  assert.deepEqual(aliasProposal('Ａ君','張仲賢',people,pairs),{heard:'A君',known:true})
  assert.ok(aliasProposal('阿張','張仲賢',people,Array.from({length:20},(_,i)=>({name:'張仲賢',heard:'張'+i}))).error)
})
test('加別名與換人整筆回滾，重新儲存保留辨識原文且不重複新增',t=>{
  const db=openStore(':memory:')
  t.after(()=>db.close())
  const state=db.read()
  const meeting=mutate(state,{op:'create',title:'測試',date:'2026-12-17',revision:0,people:['張仲賢','陳柏宇']})
  const entry={id:randomUUID(),kind:'語音',text:'陳柏宇報告，更新。',sourceText:'陳博宇報告，更新',speaker:'陳柏宇',time:'09:00:00',method:'同音'}
  state.meetings[0].segments.push(entry)
  db.save(state)
  const fix={id:entry.id,meeting,revision:1,text:entry.text,time:entry.time,speaker:'張仲賢',alias:'陳博宇'}
  db.run("CREATE TRIGGER simulate BEFORE UPDATE ON speaker_aliases BEGIN SELECT RAISE(ABORT,'cancelled'); END")
  assert.throws(()=>db.correctWithAlias(fix),/cancelled/)
  assert.deepEqual(db.read(),{...state,revision:1})
  assert.deepEqual(db.aliases(),{version:0,pairs:[]})
  db.run('DROP TRIGGER simulate')
  const saved=db.correctWithAlias(fix)
  const line=saved.meetings[0].segments[0]
  assert.equal(line.speaker,'張仲賢')
  assert.equal(line.text,'張仲賢報告，更新。')
  assert.equal(line.sourceText,entry.sourceText)
  assert.equal(saved.revision,2)
  assert.throws(()=>db.correctWithAlias({...fix,alias:'不同別名'}),e=>e.status===409)
  db.correctWithAlias({...fix,text:line.text,revision:2})
  assert.deepEqual(db.aliases(),{version:1,pairs:[{name:'張仲賢',heard:'陳博宇'}]})
  assert.equal(formatSpeech(entry.sourceText,{people:state.meetings[0].people,pairs:db.aliases().pairs}).speaker,'張仲賢')
})
test('本機正式空間須先換掉 admin 預設密碼，既有密碼不覆寫，HTTPS 拒絕預設值',async t=>{
  const db=openStore(':memory:')
  const site='https://meet.example.internal'
  t.after(()=>db.close())
  await db.init(false,false,'admin')
  await assert.rejects(serve(db,{port:0,site}),/預設密碼/)
  const {server,origin}=await serve(db,{port:0})
  t.after(()=>server.close())
  const request=(path,cookie='',data)=>fetch(origin+path,{headers:{cookie,origin,'content-type':'application/json'},...(data?{method:'POST',body:JSON.stringify(data)}:{})})
  const login=password=>request('/api/login','',{name:'admin',password})
  const cookie=(await login('admin')).headers.get('set-cookie').split(';')[0]
  const other=(await login('admin')).headers.get('set-cookie').split(';')[0]
  assert.equal((await (await request('/api/session',cookie)).json()).setup,true)
  for(const path of ['/api/state','/api/aliases','/api/users','/api/sync','/offline/encoder.int8.onnx'])
    assert.equal((await request(path,cookie)).status,403)
  assert.equal((await request('/api/change',cookie,{op:'create'})).status,403)
  assert.equal((await request('/api/password',cookie,{current:'admin',password:'admin'})).status,400)
  const password=randomUUID()
  assert.equal((await request('/api/password',cookie,{current:'admin',password})).status,200)
  assert.equal((await request('/api/state',other)).status,401)
  assert.equal((await request('/api/state',cookie)).status,200)
  await assert.rejects(db.init(false,false,'admin'),/不會覆寫/)
  assert.equal((await login('admin')).status,401)
  assert.equal((await login(password)).status,200)
  const secure=await serve(db,{port:0,site})
  secure.server.close()
})
test('API 持久化、登入、角色、撤權、衝突、同意及主持互斥',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'meeting-test-'))
  const file=join(dir,'test.sqlite')
  let db=openStore(file)
  const password=await db.init()
  const {server,origin}=await serve(db,{port:0})
  t.after(()=>{server.close();db.close();rmSync(dir,{recursive:true,force:true})})
  const call=async(path,cookie='',data,source=origin)=>{
    const r=await fetch(origin+path,{headers:{cookie,origin:source,'content-type':'application/json'},...(data?{method:'POST',body:JSON.stringify(data)}:{})})
    const value=await r.json()
    return {...value,http:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0]}
  }
  const login=async(name,pass=password)=>(await call('/api/login','',{name,password:pass})).cookie
  assert.equal((await call('/api/state')).http,401)
  assert.equal((await call('/api/login','',{name:'admin',password},'https://invalid.example')).http,403)
  assert.equal(await login('admin','wrong'),undefined)
  const admin=await login('admin')
  for(const role of ['viewer','editor'])assert.equal((await call('/api/users',admin,{create:true,name:role,password,role})).http,200)
  const viewer=await login('viewer'),editor=await login('editor')
  assert.equal((await call('/api/users',editor)).http,403)
  assert.equal((await call('/api/users',editor,{name:'viewer',role:'admin'})).http,403)
  assert.equal((await call('/data/meetings.sqlite',admin)).http,404)
  const creation={op:'create',title:'合成週會',date:'2026-12-17',people:['甲','乙'],revision:0}
  const write=(cookie,b)=>call('/api/change',cookie,b)
  assert.equal((await write(viewer,creation)).http,403)
  const m=await write(editor,creation)
  assert.equal(m.http,200)
  assert.equal((await write(admin,creation)).http,409)
  const meeting=m.id
  const body={meeting,pairs:[{name:'甲',heard:'阿甲'}],version:0}
  assert.equal((await call('/api/aliases')).http,401)
  assert.equal((await call('/api/aliases',viewer)).http,403)
  for(const path of ['/offline/vosk-worker.js','/offline/cn-022.tar.gz','/offline/cn2t.mjs','/offline/x-worker.mjs','/offline/encoder.int8.onnx','/offline/ort-wasm-simd-threaded.wasm']){
    assert.equal((await call(path)).http,401)
    assert.equal((await call(path,viewer)).http,403)
    const asset=await fetch(origin+path,{headers:{cookie:editor}})
    assert.equal(asset.status,200)
    assert.ok(Number(asset.headers.get('content-length'))>1000)
    if(/worker\.m?js$/.test(path))assert.match(asset.headers.get('content-security-policy'),/'wasm-unsafe-eval'/)
    assert.doesNotMatch(asset.headers.get('content-security-policy'),/'unsafe-eval'/)
    await asset.body.cancel()
  }
  assert.equal((await call('/offline/SOURCES.md',editor)).http,404)
  assert.equal((await call('/api/aliases',viewer,body)).http,403)
  assert.equal((await call('/api/aliases',editor,body)).http,200)
  assert.deepEqual((await call('/api/aliases',admin)).pairs,body.pairs)
  assert.equal((await call('/api/aliases',admin,body)).http,409)
  assert.equal((await call('/api/sync',editor)).aliasVersion,1)
  assert.equal((await call('/api/aliases',editor,{...body,version:1,pairs:[{}]})).http,400)
  const claim={meeting,action:'start',consent:true}
  const voice=(cookie,b)=>call('/api/voice',cookie,b)
  assert.equal((await voice(viewer,claim)).http,403)
  assert.equal((await voice(editor,{...claim,consent:false})).http,400)
  const {code}=await voice(editor,claim)
  assert.ok(code)
  assert.equal((await voice(admin,claim)).http,409)
  const append={op:'append',meeting,kind:'語音',lines:[segment('合成逐字稿')],batch:randomUUID()}
  assert.equal((await write(editor,append)).http,403)
  assert.equal((await write(admin,{...append,code})).http,403)
  assert.equal((await write(editor,{...append,code})).http,200)
  assert.equal((await write(viewer,{...append,kind:'手動'})).http,403)
  await write(editor,{...append,code})
  assert.equal((await voice(editor,{meeting,code,action:'stop'})).http,200)
  const view=await call('/api/state',viewer)
  assert.equal(view.meetings[0].segments.length,1)
  assert.equal(view.meetings[0].segments[0].text,'合成逐字稿')
  const fix={op:'correctAlias',meeting,id:view.meetings[0].segments[0].id,text:'合成逐字稿',time:'09:00:00',revision:view.revision,speaker:'乙',alias:'小乙'}
  assert.equal((await write(viewer,fix)).http,403)
  assert.equal((await write(editor,{...fix,alias:'阿甲'})).http,400)
  assert.equal((await call('/api/state',viewer)).revision,view.revision)
  assert.equal((await write(editor,fix)).http,200)
  assert.equal((await call('/api/state',viewer)).meetings[0].segments[0].speaker,'乙')
  assert.equal((await call('/api/sync',admin)).aliasVersion,2)
  assert.equal((await write(editor,{...append,code})).http,403)
  await Promise.all([admin,editor].map(cookie=>write(cookie,{...append,batch:randomUUID(),kind:'手動'})))
  assert.equal((await call('/api/state',viewer)).meetings[0].segments.length,3)
  assert.equal((await call('/api/users',admin,{name:'editor',role:'viewer',disabled:true})).http,200)
  assert.equal((await call('/api/state',editor)).http,401)
  assert.equal(await login('editor'),undefined)
  await call('/api/logout',viewer,{})
  assert.equal((await call('/api/state',viewer)).http,401)
  db.close()
  db=openStore(file)
  assert.equal(db.read().meetings[0].segments[0].text,'合成逐字稿')
  assert.deepEqual(db.aliases().pairs,[...body.pairs,{name:'乙',heard:'小乙'}])
  assert.equal(db.query('SELECT count(*) AS n FROM consent').n,1)
})
test('私人 HTTPS 代理模式拒絕直連、限制來源、設定安全 Cookie',async t=>{
  const db=openStore(':memory:')
  const password=await db.init()
  const site='https://meet.example.internal'
  const {server}=await serve(db,{port:0,site})
  t.after(()=>{server.close();db.close()})
  const post=async (host,proto)=>new Promise(async(resolve,reject)=>{
    const http=await import('node:http')
    const r=http.request({host:'127.0.0.1',port:server.address().port,path:'/api/login',method:'POST',headers:{host,origin:site,'x-forwarded-proto':proto,'content-type':'application/json'}},res=>{res.resume();resolve(res)})
    r.on('error',reject);r.end(JSON.stringify({name:'admin',password}))
  })
  assert.equal((await post('meet.example.internal','http')).statusCode,403)
  assert.equal((await post('other.invalid','https')).statusCode,403)
  const res=await post('meet.example.internal','https')
  assert.equal(res.statusCode,200)
  assert.match(res.headers['set-cookie'][0],/__Host-meet=.*HttpOnly; SameSite=Strict;.*; Secure/)
})

