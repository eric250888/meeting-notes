import http from 'node:http'
import {execFile} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {openStore,mutate,username,roles,token,digest,verify,encode,assert} from './store.mjs'
const root=path.dirname(fileURLToPath(import.meta.url))
// Only used to distinguish two local copies on the same PC, never for login.
const launchId=digest(fs.realpathSync(root))
const assets=new Map(['index.html','app.mjs','analysis.mjs','style.css','voice.mjs','device.mjs','capture.mjs','offline/vosk-worker.js','offline/x-worker.mjs','offline/features.mjs','offline/ort.wasm.bundle.min.mjs','offline/ort-wasm-simd-threaded.mjs','offline/ort-wasm-simd-threaded.wasm','offline/encoder.int8.onnx','offline/decoder.onnx','offline/joiner.int8.onnx','offline/tokens.txt','speech.mjs','offline/pinyin.mjs','offline/cn2t.mjs','offline/cn-022.tar.gz'].map(file=>['/'+file,file]))
const common={
  'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY','Permissions-Policy':'microphone=(self), camera=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
}
async function body(req){
  assert(req.headers['content-type']?.split(';')[0]==='application/json','僅接受 JSON',415)
  const chunks=[]
  let len=0
  for await(const chunk of req) {
    len+=chunk.length
    assert(len<=1024*1024,'一次最多 1 MB',413)
    chunks.push(chunk)
  }
  try {
    const data=JSON.parse(Buffer.concat(chunks).toString())
    if(data&&typeof data==='object'&&!Array.isArray(data))return data
  }catch{}
  assert(false,'JSON 格式錯誤')
}
export async function serve(db,{port=8726,demo=false,site=''}={}){
  const https=!!site
  if(https) assert(!demo&&new URL(site).origin===site&&site.startsWith('https://'),'正式網址須為完整 HTTPS origin，不含路徑或尾斜線。範例模式僅限本機。')
  const defaultAdmin=()=>!!db.query("SELECT 1 FROM users WHERE name='admin' AND local_default=1")
  if(https)assert(!defaultAdmin(),'請先在本機變更 admin 預設密碼，或停止服務後執行 node server.mjs reset-admin 再啟用 HTTPS。')
  const cookieName=https?'__Host-meet':'meet'+port
  const cookie=(v,age)=>cookieName+'='+v+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(https?'; Secure':'')
  const leases=new Map(), attempts=new Map()
  let hashing=0
  async function limited(fn){
    assert(hashing<2,'登入服務忙碌，請稍候',429)
    hashing++
    try{return await fn()}finally{hashing--}
  }
  const getLease=id=>{
    const l=leases.get(id)
    if(l&&l.until>Date.now()&&db.query('SELECT 1 FROM sessions WHERE key=? AND expires>?',l.session,Date.now()))return l
    leases.delete(id)
  }
  let origin
  const server=http.createServer(async(req,res)=>{
    const json=(obj,code=200,extra={})=>{
      res.writeHead(code,{...common,'Content-Type':'application/json; charset=utf-8',...extra})
      res.end(JSON.stringify(obj))
    }
    try{
      const post=req.method==='POST'
      assert(req.method==='GET'||post,'不支援此方法',405)
      assert(req.headers.host===new URL(origin).host,'請使用設定的服務網址',403)
      if(https)assert(req.headers['x-forwarded-proto']==='https','請從 HTTPS 代理進入',403)
      if(post)assert(req.headers.origin===origin,'請從本網站操作',403)
      const url=req.url.split('?')[0]
      const file=assets.get(url==='/'?'/index.html':url)
      const offline=file?.startsWith('offline/')&&file!=='offline/pinyin.mjs'
      if(file&&!post&&!offline){
        const mime=file.endsWith('html')?'text/html':file.endsWith('css')?'text/css':'text/javascript'
        const bytes=fs.readFileSync(path.join(root,file))
        res.writeHead(200,{...common,'Content-Type':mime+'; charset=utf-8'})
        return res.end(bytes)
      }
      const b=post?await body(req):{}
      const key=digest((req.headers.cookie||'').split(';').map(c=>c.trim()).find(c=>c.startsWith(cookieName+'='))?.split('=')[1]||'')
      const session=()=>db.query('SELECT u.name,u.role FROM sessions s JOIN users u ON u.name=s.name WHERE s.key=? AND expires>? AND u.disabled=0',key,Date.now())
      if(post&&url==='/api/login'){
        const name=username(b.name)
        const now=Date.now()
        for(const [n,r] of attempts)if(r.until<now)attempts.delete(n)
        const attempt=attempts.get(name)||{count:0,until:now+300000}
        assert(attempt.count<8&&attempts.size<500,'嘗試次數過多，請稍後再試',429)
        attempts.set(name,attempt)
        attempt.count++
        const row=db.query('SELECT * FROM users WHERE name=?',name)
        const ok=await limited(()=>verify(b.password,row?.hash))
        assert(ok&&row&&!row.disabled&&db.query('SELECT 1 FROM users WHERE name=? AND hash=? AND disabled=0',name,row.hash),'帳號或密碼錯誤',401)
        attempts.delete(name)
        const id=token()
        db.run('DELETE FROM sessions WHERE expires<=? OR key=?',now,key)
        db.run('INSERT INTO sessions VALUES(?,?,?)',digest(id),name,now+28800000)
        return json({ok:true},200,{'Set-Cookie':cookie(id,28800)})
      }
      const user=session()
      const setup=!demo&&user?.name==='admin'&&defaultAdmin()
      if(!post&&url==='/api/session'){
        const sameFolder=!https&&!demo&&req.headers['x-meeting-launcher']===launchId
        return json({user:user||null,demo,...(setup?{setup:true}:{}),...(sameFolder?{sameFolder:true}:{})})
      }
      if(setup)assert(post&&['/api/password','/api/logout'].includes(url),'請先設定新的管理密碼',403)
      assert(user,'請重新登入',401)
      if(offline&&!post){
        assert(user.role!=='viewer','僅限主持人使用辨識引擎',403)
        const filename=path.join(root,file)
        assert(fs.existsSync(filename),'找不到裝置端辨識檔案，請檢查安裝內容',404)
        const mime=file.endsWith('.wasm')?'application/wasm':file.endsWith('.onnx')?'application/octet-stream':
          file.endsWith('.txt')?'text/plain; charset=utf-8':file.endsWith('.gz')?'application/gzip':'text/javascript; charset=utf-8'
        const csp=/worker\.m?js$/.test(file)?"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'":common['Content-Security-Policy']
        res.writeHead(200,{...common,'Content-Type':mime,'Cache-Control':file.endsWith('.onnx')||file.endsWith('.wasm')?'private, max-age=86400':'no-store','Content-Length':fs.statSync(filename).size,'Content-Security-Policy':csp})
        const stream=fs.createReadStream(filename)
        res.on('close',()=>stream.destroy())
        stream.on('error',()=>res.destroy())
        return stream.pipe(res)
      }
      if(post&&url==='/api/logout'){
        db.run('DELETE FROM sessions WHERE key=?',key)
        return json({ok:true},200,{'Set-Cookie':cookie('',0)})
      }
      if(post&&url==='/api/password'){
        const row=db.query('SELECT hash FROM users WHERE name=?',user.name)
        assert(await limited(()=>verify(b.current,row.hash)),'舊密碼錯誤')
        const hash=await limited(()=>encode(b.password))
        assert(session(),'請重新登入',401)
        db.run('UPDATE users SET hash=?,local_default=0 WHERE name=?',hash,user.name)
        db.run('DELETE FROM sessions WHERE name=? AND key<>?',user.name,key)
        return json({ok:true})
      }
      if(url==='/api/users'){
        assert(user.role==='admin','僅限管理員',403)
        if(post){
          const name=username(b.name)
          assert(roles.includes(b.role)&&name!==user.name,'角色無效或不可更動自己的權限')
          const hash=b.password?await limited(()=>encode(b.password)):null
          assert(session()?.role==='admin','僅限管理員',403)
          if(b.create===true){
            assert(hash&&!db.query('SELECT 1 FROM users WHERE name=?',name),'請設定密碼並使用未註冊的帳號')
            db.run('INSERT INTO users(name,hash,role) VALUES(?,?,?)',name,hash,b.role)
          }else{
            assert(name!=='admin','初始管理員請從主機重設')
            assert(db.run('UPDATE users SET role=?,disabled=?,hash=COALESCE(?,hash) WHERE name=?',b.role,b.disabled===true?1:0,hash,name).changes,'找不到帳號')
            db.run('DELETE FROM sessions WHERE name=?',name)
          }
        }
        return json({users:db.all('SELECT name,role,disabled FROM users ORDER BY name')})
      }
      if(!post&&url==='/api/state')return json(db.read())
      if(!post&&url==='/api/sync'){
        const active={}
        for(const id of leases.keys()) {const l=getLease(id);if(l)active[id]=l.name}
        const aliasVersion=user.role==='viewer'?undefined:db.query('SELECT version FROM speaker_aliases WHERE id=1').version
        return json({...db.query('SELECT revision FROM workspace'),active,aliasVersion})
      }
      assert(user.role!=='viewer','唯讀帳號無法修改或主持',403)
      if(url==='/api/aliases')return json(post?db.saveAliases(b):db.aliases())
      const lease=getLease(b.meeting)
      const owner=lease&&lease.session===key&&lease.code===b.code
      if(post&&url==='/api/voice'){
        if(b.action==='start'){
          assert(b.consent===true&&db.read().meetings.some(m=>m.id===b.meeting),'請先取得全員知情同意')
          assert(!lease,'另一個視窗正在主持，請先停止該場辨識',409)
          const code=token()
          db.run('INSERT INTO consent VALUES(?,?,?)',b.meeting,user.name,Date.now())
          leases.set(b.meeting,{session:key,name:user.name,code,until:Date.now()+20000})
          return json({code})
        }
        assert(owner,'主持連線已結束，請重新啟動',409)
        if(b.action==='stop')leases.delete(b.meeting)
        else if(b.action==='renew')lease.until=Date.now()+20000
        else assert(false)
        return json({ok:true})
      }
      if(post&&url==='/api/change'){
        if(b.op==='correctAlias')return json(db.correctWithAlias(b))
        const state=db.read()
        const id=mutate(state,b,owner)
        db.save(state)
        return json({id,revision:state.revision+1,meetings:state.meetings})
      }
      assert(false,'找不到頁面',404)
    }catch(err){
      if(!err.status)console.error('伺服器發生錯誤',err.code||err.name)
      json({error:err.status?err.message:'伺服器發生錯誤，請稍後再試'},err.status||500)
    }
  })
  await new Promise((resolve,reject)=>server.once('error',reject).listen(port,'127.0.0.1',resolve))
  origin=site||'http://127.0.0.1:'+server.address().port
  return {server,origin}
}

// A second double-click can reopen this copy. Don't silently switch databases
// when a different installation (e.g. the demo or an older copy) owns the port.
export async function runningHere(port){
  const origin='http://127.0.0.1:'+port
  try{
    const res=await fetch(origin+'/api/session',{redirect:'error',signal:AbortSignal.timeout(2500),
      headers:{'X-Meeting-Launcher':launchId,connection:'close'}})
    if(res.ok&&res.headers.get('content-type')?.startsWith('application/json')){
      const info=await res.json()
      if(info.sameFolder===true&&info.demo===false&&info.user===null)return true
    }else await res.body?.cancel()
  }catch(error){
    if(error.cause?.code==='ECONNREFUSED')return false
  }
  throw new Error('連接埠 '+port+' 已被占用或無法確認。若已開啟另一份會議記錄，請先停止收音、確認同步，再於原視窗按 Ctrl+C，然後重開 start.cmd。')
}
function openLocal(origin){
  assert(/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin),'只能開啟本機會議網址')
  console.log('正在開啟預設瀏覽器。若沒有自動開啟，請手動前往 '+origin)
  execFile(process.env.ComSpec||'cmd.exe',['/d','/c','start','""',origin+'/'],
    {windowsHide:true,windowsVerbatimArguments:true},error=>{
      if(error)console.error('請在瀏覽器開啟 '+origin)
    })
}
async function main(){
  const cmd=process.argv[2]||'start'
  assert(['start','init','reset-admin','demo','reset-demo','first-run'].includes(cmd),'未知指令')
  const demo=['demo','reset-demo'].includes(cmd)
  const site=process.env.MEETING_ORIGIN||''
  const port=Number(process.env.MEETING_PORT||(demo?8727:8726))
  const autoOpen=cmd==='first-run'&&process.argv[3]==='--open'&&process.platform==='win32'&&!site
  if(autoOpen&&port&&await runningHere(port)){
    openLocal('http://127.0.0.1:'+port)
    return
  }
  const dir=path.join(root,'data')
  fs.mkdirSync(dir,{recursive:true,mode:0o700})
  const db=openStore(path.join(dir,demo?'demo.sqlite':'meetings.sqlite'))
  if(cmd==='init'||cmd.startsWith('reset-')||((demo||cmd==='first-run')&&!db.query('SELECT 1 FROM users LIMIT 1'))){
    const reset=cmd.startsWith('reset-')
    const localDefault=demo||(!reset&&!process.env.MEETING_ORIGIN)
    const pass=await db.init(demo,reset,localDefault?'admin':undefined)
    console.log(localDefault?'本機初始帳號 admin　密碼 admin'+(demo?'（合成範例）':'，首次登入須更改密碼'):'帳號 admin　隨機密碼（只顯示一次） '+pass)
    if(cmd!=='demo'&&cmd!=='first-run'){db.close();return}
  }
  assert(db.query('SELECT 1 FROM users LIMIT 1'),'請先執行 node server.mjs init')
  const {server,origin}=await serve(db,{demo,port,site})
  console.log((demo?'合成範例，禁止輸入真實資料':'私人會議空間')+'　'+origin)
  if(autoOpen){
    console.log('請保留這個視窗。會後停止收音並確認同步，再按 Ctrl+C 結束服務。')
    console.log('資料保存在 '+path.join(dir,'meetings.sqlite'))
    openLocal(origin)
  }
  const stop=()=>server.close(()=>{db.close();process.exit()})
  process.on('SIGINT',stop)
  process.on('SIGTERM',stop)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)
  main().catch(e=>{console.error(e.message);process.exitCode=1})

