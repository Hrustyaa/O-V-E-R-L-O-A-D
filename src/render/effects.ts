import * as T from 'three'
import type { ImpactEvent, ReplayFrame, V } from '../shared'
import { parts } from '../content'
import type { Rig } from './rig'
import { paintTexture } from './materials'
import { H, random, TAU } from './fabrication'

const MAX=768
const v=new T.Vector3(),u=new T.Vector3(),dir=new T.Vector3(),Y=new T.Vector3(0,1,0)
const q=new T.Quaternion(),obj=new T.Object3D(),color=new T.Color()
interface Particle {
  p:T.Vector3
  v:T.Vector3
  birth:number
  life:number
  kind:'spark'|'chip'|'smoke'|'jet'|'glint'
  scale:number
}
const disc=()=>{
  return paintTexture(96,96,c=>{
    const g=c.createRadialGradient(48,48,0,48,48,48)
    g.addColorStop(0,'rgba(255,255,255,1)')
    g.addColorStop(.16,'rgba(255,255,255,.58)')
    g.addColorStop(.47,'rgba(255,255,255,.17)')
    g.addColorStop(1,'rgba(255,255,255,0)')
    c.fillStyle=g
    c.fillRect(0,0,96,96)
  })
}
function batch(g:T.BufferGeometry,m:T.Material,max=MAX){
  const b=new T.InstancedMesh(g,m,max)
  b.instanceMatrix.setUsage(T.DynamicDrawUsage)
  b.count=0
  b.frustumCulled=false
  return b
}
function stamp(batch:T.InstancedMesh,c?:T.Color){
  if(batch.count>=batch.instanceMatrix.count)return
  obj.updateMatrix()
  if(c)batch.setColorAt(batch.count,c)
  batch.setMatrixAt(batch.count++,obj.matrix)
}
const maxMarks=384

// All visual fragments have bounded lifetime and share fixed-size GPU buffers.
// Simulation snapshots remain the sole source of large detached assemblies.
export class Effects {
  root=new T.Group()
  private glow=disc()
  private marks=batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({color:0x100f0d,depthWrite:false,transparent:true,opacity:.28,polygonOffset:true,polygonOffsetFactor:-1}),maxMarks)
  private marksCursor=0
  private sparks=batch(new T.BoxGeometry(),new T.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}))
  private chips=batch(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0x847c72,metalness:.78,roughness:.39}))
  private smoke=batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({color:0x48443e,map:this.glow,depthWrite:false,transparent:true,opacity:.48}))
  private lights=batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:this.glow,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}),MAX*2)
  private field=batch(new T.RingGeometry(.968,1,56),new T.MeshBasicMaterial({color:0x84e7ff,side:T.DoubleSide,transparent:true,depthWrite:false,opacity:.41,blending:T.AdditiveBlending}),72)
  private all=[this.sparks,this.chips,this.smoke,this.lights,this.field]
  private pool:Particle[]=Array.from({length:MAX},()=>({p:new T.Vector3(),v:new T.Vector3(),kind:'spark',birth:-1,life:0,scale:0}))
  private cursor=0
  private tick=-1
  private traces=new Map<string,T.Vector3>()
  private random=random(83)
  private flash=new T.PointLight(0xff8e3d,0,4)
  private flashTick=-10
  private intensity=0
  contacts:ImpactEvent[]=[]
  constructor(){
    this.root.add(...this.all,this.marks,this.flash)
  }
  private mark(x:number,z:number,w:number,d:number,yaw:number){
    obj.position.set(x,.006,z)
    obj.rotation.set(-H,yaw,0,'YXZ')
    obj.scale.set(w,d,1)
    obj.updateMatrix()
    this.marks.setMatrixAt(this.marksCursor,obj.matrix)
    this.marksCursor=(this.marksCursor+1)%maxMarks
    this.marks.count=Math.min(maxMarks,this.marks.count+1)
    this.marks.instanceMatrix.needsUpdate=true
  }
  private emit(kind:Particle['kind'],p:V,velocity:T.Vector3,life:number,scale:number){
    const a=this.pool[this.cursor]
    this.cursor=(this.cursor+1)%MAX
    a.kind=kind
    a.p.fromArray(p)
    a.v.copy(velocity)
    a.life=life
    a.birth=this.tick
    a.scale=scale
  }
  private impact(e:ImpactEvent,quality:number,flashes:boolean) {
    const r=this.random
    const k=e.kind==='detach'?.79:Math.min(1,e.impulse/540)
    if(k<.008&&e.kind!=='wear')return
    const count=Math.ceil((.44+quality*.36)*(3+k*63))
    const normal=dir.fromArray(e.n)
    for(let i=0;i<count;i++){
      const speed=1.4+r()*(4+k*9)
      v.set(r()-.5,r()*.76,r()-.5).normalize().addScaledVector(normal,(r()-.5)*1.11).multiplyScalar(speed)
      const chip=i%9===1&&k>.24
      this.emit(chip?'chip':'spark',e.p,v,.09+r()*(chip?.77:.38),.47+r()*.91)
    }
    if(k>.12){
      this.emit('glint',e.p,v.set(0,.22,0),flashes?.15:.08,.49+k*(flashes?2.79:1.04))
      if(e.p[1]<.46)this.mark(e.p[0],e.p[2],k*.34,k*.78,r()*TAU)
      if(flashes&&quality>=1 && (this.tick>this.flashTick||k>this.intensity)){
        this.flash.position.fromArray(e.p).y+=.29
        this.flashTick=this.tick
        this.intensity=k
      }
    }
    if(k>.32&&quality>0)this.emit('smoke',e.p,v.set(0,.73,0),.66,k*.91)
  }
  private halo(p:T.Vector3,size:number,c:T.Color,camera:T.Camera){
    obj.position.copy(p)
    obj.quaternion.copy(camera.quaternion)
    obj.scale.setScalar(size)
    stamp(this.lights,c)
  }
  private magnet(p:V,r:number){
    obj.position.fromArray(p)
    obj.rotation.set(-H,0,0)
    for(let i=0;i<3;i++){
      const a=((this.tick/60)+i/3)%1
      obj.position.y=p[1]+.11+a*.2
      obj.scale.setScalar((.67+a*.96)*r)
      stamp(this.field)
    }
  }
  private collect(frame:ReplayFrame,rigs:Rig[],quality:number,flashes:boolean,camera:T.Camera) {
    const r=this.random
    if(this.tick!==frame.tick){
      if(frame.tick<this.tick || frame.tick-this.tick>20)this.reset()
      this.tick=frame.tick
      this.contacts=this.contacts.filter(e=>this.tick-e.tick<24)
      for(const event of frame.events) {
        if(event.impulse>9&&this.contacts.length<64)this.contacts.push(event)
        this.impact(event,quality,flashes)
      }
      for(let i=0;i<frame.robots.length;i++){
        const b=frame.robots[i]
        const speed=Math.hypot(...b.v)
        for(const s of b.parts) {
          const part=rigs[i]?.pieces.get(s.id)
          if(!part)continue
          const def=parts[part.data.type]
          if((s.temp>=89||s.hp<.25)&&r()<.075*quality)this.emit('smoke',s.p,v.set((r()-.5)*.44,.68+r(),(r()-.5)*.39),1.32,.39+r()*.48)
          if(s.detached)continue
          if(quality&&s.load>1&&speed>1.5&&(def.cat==='wheel'||def.cat==='track')&&s.p[1]<.57) {
            const id=i+'.'+s.id
            let last=this.traces.get(id)
            if(!last)this.traces.set(id,last=new T.Vector3(...s.p))
            v.fromArray(s.p).sub(last)
            const len=v.length()
            if(len>.25){
              if(len<1.6)this.mark((s.p[0]+last.x)*.5,(s.p[2]+last.z)*.5,def.size[0]*.67,len+.036,Math.atan2(v.x,v.z))
              last.fromArray(s.p)
            }
          }
          if(def.cat==='thrust'&&s.active&&s.thrust>0){
            const k=Math.min(1,s.thrust/def.force)
            if(def.id==='booster')v.set(0,0,1)
            else v.set(0,-1,0)
            v.applyQuaternion(q.fromArray(s.q))
            const p=u.fromArray(s.p).addScaledVector(v,.253)
            for(let j=0;j<=quality;j++){
              dir.set(r()-.5,r()-.5,r()-.5).addScaledVector(v,1.9+r()*(k*3+2))
              this.emit('jet',p.toArray(),dir,.09+k*.1,.17+k*.26)
            }
          }
        }
      }
    }
    for(const hz of frame.hazards) {
      if(hz.kind==='magnet'&&hz.active)this.magnet(hz.p,hz.size[0]*.51)
      if(hz.warn){
        const k=flashes?.67+.35*Math.sin(this.tick*.27):.52
        this.halo(v.fromArray(hz.p),hz.size[0]*1.8,color.setRGB(k,.08,.004),camera)
        obj.rotation.set(-H,0,0)
        obj.position.set(hz.p[0],.036,hz.p[2])
        obj.scale.set(hz.size[0]*.75,hz.size[2]*.75,1)
        stamp(this.field)
      }
    }
    for(let i=0;i<frame.robots.length;i++){
      const b=frame.robots[i]
      for(const s of b.parts) {
        const id=rigs[i]?.pieces.get(s.id)?.data.type
        if(!id||s.detached)continue
        if(id==='magnet'&&s.active)this.magnet(s.p,.61)
        if(s.temp>90)this.halo(v.fromArray(s.p),1.11,color.setRGB(Math.min(.74,(s.temp-90)/39),.035,0),camera)
      }
    }
  }
  private particles(camera:T.Camera,tick:number){
    for(const a of this.pool){
      const t=(tick-a.birth)/60
      if(t<0 || t>=a.life)continue
      const f=1-t/a.life
      obj.position.copy(a.p).addScaledVector(a.v,t)
      if(a.kind==='spark'||a.kind==='chip'){
        obj.position.y-=4.9*t*t
        if(obj.position.y<.006) obj.position.y=.006+(-obj.position.y)*.21
        if(a.kind==='spark'){
          const size=a.scale*(.55+f*.45)
          obj.quaternion.setFromUnitVectors(Y,v.copy(a.v).addScaledVector(Y,-9.8*t).normalize())
          obj.scale.set(.012*size,.14*size,.012*size)
          stamp(this.sparks,color.setRGB(1.92*f,.24*f+.55*f*f,.055*f))
          this.halo(obj.position,.195*size,color.setRGB(.98*f,.22*f,.024*f),camera)
        }else{
          obj.rotation.set(a.v.z*t,a.v.x*t,a.v.y*t)
          obj.scale.set(.04*a.scale,.018,.089*a.scale)
          stamp(this.chips)
        }
      }else if(a.kind==='smoke'){
        obj.quaternion.copy(camera.quaternion)
        obj.scale.setScalar(a.scale*(.45+t*1.8))
        stamp(this.smoke,color.setScalar(.87*f))
      }else if(a.kind==='glint'){
        this.halo(obj.position,a.scale*(1.21-f*.56),color.setRGB(f*2.31,f*.71,f*.13),camera)
      }else{
        this.halo(obj.position,a.scale*(1.09+t),color.setRGB(f*.19,f*.58,f*.96),camera)
      }
    }
  }
  update(frame:ReplayFrame,rigs:Rig[],camera:T.Camera,quality:number,flashes:boolean,tick:number) {
    for(const batch of this.all)batch.count=0
    this.collect(frame,rigs,quality,flashes,camera)
    this.particles(camera,tick)
    this.flash.intensity=flashes?this.intensity*17*Math.max(0,1-(tick-this.flashTick)/8)**2:0
    for(const batch of this.all) {
      batch.visible=!!batch.count
      if(!batch.count)continue
      batch.instanceMatrix.needsUpdate=true
      if(batch.instanceColor)batch.instanceColor.needsUpdate=true
    }
  }
  reset(){
    this.contacts=[]
    this.traces.clear()
    this.tick=-1
    this.cursor=this.marksCursor=0
    this.marks.count=0
    this.flash.intensity=this.intensity=0
    this.flashTick=-10
    for(const p of this.pool)p.life=0
    for(const b of this.all)b.count=0
  }
  dispose(){
    for(const batch of [...this.all,this.marks]){
      batch.dispose()
      batch.geometry.dispose()
      ;(batch.material as T.Material).dispose()
    }
    this.glow.dispose()
    this.root.removeFromParent()
  }
}
