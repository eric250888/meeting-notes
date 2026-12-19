// Local test only. In-memory leaf certificate, no installed roots, no external traffic.
import https from 'node:https'
import http from 'node:http'
import {X509Certificate} from 'node:crypto'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {openStore} from './store.mjs'
import {serve} from './server.mjs'
const db=openStore(':memory:')
const password=await db.init()
const pfx=Buffer.from(process.env.TEST_MEETING_CERT,'base64')
delete process.env.TEST_MEETING_CERT
const cert=Buffer.from(process.env.TEST_MEETING_PUBLIC,'base64')
delete process.env.TEST_MEETING_PUBLIC
const trust=new X509Certificate(cert).toString()
let upstream
const proxy=https.createServer({pfx,passphrase:''},(req,res)=>{
  const r=http.request({host:'127.0.0.1',port:upstream.address().port,path:req.url,method:req.method,
    headers:{...req.headers,'x-forwarded-proto':'https'}},response=>{
    res.writeHead(response.statusCode,response.headers)
    response.pipe(res)
  })
  req.pipe(r)
})
await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve))
const site='https://127.0.0.1:'+proxy.address().port
function call(path,cookie='',data){
  return new Promise((resolve,reject)=>{
    const req=https.request(site+path,{ca:trust,method:data?'POST':'GET',headers:{origin:site,cookie,'content-type':'application/json'}},res=>{
      assert.ok(res.socket.authorized)
      let b=''
      res.setEncoding('utf8')
      res.on('data',chunk=>b+=chunk)
      res.on('end',()=>resolve({status:res.statusCode,cookie:res.headers['set-cookie']?.[0],...JSON.parse(b)}))
    })
    req.on('error',reject)
    req.end(data?JSON.stringify(data):undefined)
  })
}
async function login(name) {
  const result=await call('/api/login','',{name,password})
  assert.equal(result.status,200)
  assert.match(result.cookie,/^__Host-meet=.*Secure$/)
  return result.cookie.split(';')[0]
}
try{
  upstream=(await serve(db,{port:0,site})).server
  assert.equal((await call('/api/state')).status,401)
  const admin=await login('admin')
  for(const role of ['editor','viewer']){
    assert.equal((await call('/api/users',admin,{create:true,name:role,role,password})).status,200)
  }
  const editor=await login('editor'), viewer=await login('viewer')
  const meeting=(await call('/api/change',editor,{op:'create',revision:0,date:'2026-12-17',title:'TLS test',people:['sample']})).id
  const append={op:'append',meeting,kind:'手動',batch:randomUUID(),lines:[{time:'09:00:00',speaker:'sample',text:'local TLS test'}]}
  assert.equal((await call('/api/change',editor,append)).status,200)
  assert.equal((await call('/api/state',viewer)).meetings[0].segments[0].text,'local TLS test')
  assert.equal((await call('/api/change',viewer,append)).status,403)
  assert.equal((await call('/api/users',editor)).status,403)
  console.log('PASS HTTPS loopback, verified temporary certificate, secure cookie, 401, shared R/W, viewer & editor 403')
}finally{
  proxy.close();upstream?.close();db.close()
}

