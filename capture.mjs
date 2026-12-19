// AudioWorklet, mono PCM. The destination receives silence, never the input.
class MeetingInput extends AudioWorkletProcessor {
  constructor(){
    super()
    this.size=Math.round(sampleRate*0.032)
    this.buffer=new Float32Array(this.size)
    this.used=0
  }
  process(inputs){
    const channel=inputs[0]?.[0]
    if(channel)for(const x of channel){
      this.buffer[this.used++]=x*32768
      if(this.used===this.size){
        this.port.postMessage(this.buffer,[this.buffer.buffer])
        this.buffer=new Float32Array(this.size)
        this.used=0
      }
    }
    return true
  }
}
registerProcessor('meeting-input',MeetingInput)

