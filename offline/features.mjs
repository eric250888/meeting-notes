// 16 kHz log Mel filter bank for the streaming Mandarin/English encoder.
// 25 ms Povey window, 10 ms hop, 80 bins, no dithering, reflected left edge.
const mel=f=>1127*Math.log1p(f/700)
const low=mel(20),span=(mel(8000)-low)/81
const bins=Array.from({length:256},(_,i)=>(mel(i*16000/512)-low)/span)
const windowFn=Float64Array.from({length:400},(_,i)=>(.5-.5*Math.cos(2*Math.PI*i/399))**.85)
const reverse=Array.from({length:512},(_,n)=>parseInt(n.toString(2).padStart(9,'0').split('').reverse().join(''),2))
const cos=Float64Array.from({length:256},(_,i)=>Math.cos(i*Math.PI/256))
const sin=Float64Array.from({length:256},(_,i)=>-Math.sin(i*Math.PI/256))
function spectrum(samples,offset){
  const a=new Float64Array(512),b=new Float64Array(512),out=new Float32Array(80)
  let mean=0
  for(let i=0;i<400;i++)mean+=samples[offset+i]/400
  let last=samples[offset]-mean
  for(let i=0;i<400;i++){
    const value=samples[offset+i]-mean
    a[reverse[i]]=(value-.97*last)*windowFn[i]
    last=value
  }
  for(let size=1;size<512;size*=2){
    for(let start=0;start<512;start+=size*2)for(let j=0;j<size;j++){
      const k=j*256/size,x=start+j,y=x+size
      const re=a[y]*cos[k]-b[y]*sin[k],im=a[y]*sin[k]+b[y]*cos[k]
      a[y]=a[x]-re;b[y]=b[x]-im
      a[x]+=re;b[x]+=im
    }
  }
  for(let i=1;i<256;i++){
    const power=a[i]*a[i]+b[i]*b[i],bin=bins[i],j=Math.floor(bin)
    if(j>0&&j<=80)out[j-1]+=power*(j+1-bin)
    if(j>=0&&j<80)out[j]+=power*(bin-j)
  }
  for(let i=0;i<80;i++)out[i]=Math.log(Math.max(out[i],1.1920929e-7))
  return out
}
// Fractional resampling with a windowed sinc. Keep only filter history between calls.
class Resample {
  constructor(rate){
    this.ratio=rate/16000
    this.n=Math.ceil(9*Math.max(1,this.ratio))
    const cutoff=.94/Math.max(1,this.ratio)
    this.history=new Float32Array(this.n)
    this.pos=this.n
    this.taps=Array.from({length:128},(_,phase)=>{
      const data=[]
      for(let k=-this.n+1;k<=this.n;k++){
        const x=k-phase/128
        const sinc=x?Math.sin(Math.PI*x*cutoff)/(Math.PI*x):cutoff
        data.push(sinc*(.5+.5*Math.cos(Math.PI*x/this.n)))
      }
      const sum=data.reduce((x,y)=>x+y,0)
      return data.map(x=>x/sum)
    })
  }
  push(data){
    const all=new Float32Array(this.history.length+data.length)
    all.set(this.history);all.set(data,this.history.length)
    const result=[]
    while(Math.floor(this.pos)+this.n<all.length){
      const at=Math.floor(this.pos),taps=this.taps[Math.floor((this.pos-at)*128)]
      let value=0
      for(let j=0;j<taps.length;j++)value+=all[at-this.n+1+j]*taps[j]
      result.push(value);this.pos+=this.ratio
    }
    const used=Math.floor(this.pos)-this.n
    this.history=all.slice(used);this.pos-=used
    return result
  }
}
export class Features {
  constructor(rate){
    if(rate!==16000)this.filter=new Resample(rate)
    this.tail=[];this.frames=[];this.first=true
  }
  accept(input){
    const values=this.filter?this.filter.push(input):input
    for(const x of values)this.tail.push(x/32768)
    if(this.first&&this.tail.length>=120){
      this.tail.unshift(...this.tail.slice(0,120).reverse());this.first=false
    }
    let i=0
    for(;i+400<=this.tail.length;i+=160)this.frames.push(spectrum(this.tail,i))
    this.tail=this.tail.slice(i)
  }
  chunk(){
    const f=new Float32Array(61*80)
    for(let i=0;i<61;i++)f.set(this.frames[i],i*80)
    this.frames.splice(0,48)
    return f
  }
}

