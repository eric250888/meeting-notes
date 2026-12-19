// Streaming X-ASR. Only model assets are requested. PCM and decoder state stay in this worker.
import * as ort from './ort.wasm.bundle.min.mjs'
import {Features} from './features.mjs'
let encoder,decoder,joiner,tokens
const local=path=>new URL(path,import.meta.url).href
async function get(path){
  const response=await fetch(local(path))
  if(!response.ok)throw Error('asset '+response.status)
  return response
}
export async function load(read=async file=>new Uint8Array(await (await get(file)).arrayBuffer())){
  ort.env.wasm.numThreads=1
  ort.env.wasm.proxy=false
  ort.env.wasm.wasmBinary=await read('ort-wasm-simd-threaded.wasm')
  const open=async file=>ort.InferenceSession.create(await read(file),{executionProviders:['wasm'],graphOptimizationLevel:'all'})
  tokens=[]
  for(const line of new TextDecoder().decode(await read('tokens.txt')).trim().split(/\r?\n/)){
    const [token,id]=line.trim().split(/\s+/)
    tokens[+id]=token
  }
  encoder=await open('encoder.int8.onnx')
  decoder=await open('decoder.onnx')
  joiner=await open('joiner.int8.onnx')
  if(encoder.inputMetadata[0].shape[1]!==61||tokens.length!==5000)throw Error('model version')
}
function zero({type,shape}){
  const dims=shape.map(x=>typeof x==='number'?x:1),n=dims.reduce((a,b)=>a*b)
  const data=type==='int64'?new BigInt64Array(n):type==='int32'?new Int32Array(n):new Float32Array(n)
  return new ort.Tensor(type,data,dims)
}
export class Stream{
  constructor(rate){
    this.rate=rate;this.features=new Features(rate)
    this.states=encoder.inputMetadata.slice(1).map(zero)
    this.ids=[0n,0n]
    this.blank=0;this.text='';this.frames=0;this.seconds=0
  }
  async decode(){
    const y=new ort.Tensor('int64',BigInt64Array.from(this.ids),[1,2])
    this.context=(await decoder.run({y})).decoder_out
  }
  async step(){
    if(!this.context)await this.decode()
    const feeds={x:new ort.Tensor('float32',this.features.chunk(),[1,61,80])}
    this.states.forEach((state,i)=>feeds[encoder.inputNames[i+1]]=state)
    const out=await encoder.run(feeds)
    this.states=encoder.outputNames.slice(1).map(name=>out[name])
    const frames=out.encoder_out
    for(let i=0;i<frames.dims[1];i++){
      const encoder_out=new ort.Tensor('float32',frames.data.subarray(512*i,512*(i+1)),[1,512])
      const {logit}=await joiner.run({encoder_out,decoder_out:this.context})
      const data=logit.data
      let id=0
      for(let t=1;t<data.length;t++)if(data[t]>data[id])id=t
      this.frames++
      if(id===0||id===1||tokens[id]==='<unk>'){this.blank++;continue}
      const token=tokens[id].replace(/▁/gu,' ')
      const space=/[\p{Script=Latin}\d]$/u.test(this.text)&&/^ [\p{Script=Latin}\d]/u.test(token)
      this.text+=(space?' ':'')+token.trim()
      this.ids=[this.ids[1],BigInt(id)]
      await this.decode()
      this.blank=0
    }
  }
  async accept(data,final=false){
    if(data){this.features.accept(data);this.seconds+=data.length/this.rate}
    if(final&&this.seconds>0)this.features.accept(new Float32Array(Math.round(this.rate*1.25)))
    while(this.features.frames.length>=61)await this.step()
    const endpoint=final||(this.text&&(this.blank>=17||this.frames>=480||(/[。！？!?]$/u.test(this.text)&&this.blank>=4)))
    if(endpoint){
      const text=this.text.trim()
      this.text='';this.frames=0;this.blank=0
      if(!final){this.ids=[0n,0n];this.context=null}
      return {event:'result',result:{text:/[\p{L}\p{N}]/u.test(text)?text:''}}
    }
    if(!this.text)this.frames=0
    return {event:'partialresult',result:{partial:this.text}}
  }
}
if(typeof self!=='undefined'&&typeof self.postMessage==='function'){
  let stream,queue=Promise.resolve(),failed=false
  self.onmessage=({data:m})=>{
    queue=queue.then(async()=>{
      if(failed)return
      if(m.action==='load'){await load();postMessage({event:'load',result:true})}
      if(m.action==='create')stream=new Stream(m.sampleRate)
      if(m.action==='audioChunk')postMessage(await stream.accept(m.data))
      if(m.action==='remove'){postMessage(await stream.accept(null,true));stream=null}
    }).catch(e=>{failed=true;postMessage({event:'error',reason:String(e?.message||'engine').slice(0,120)})})
  }
}

