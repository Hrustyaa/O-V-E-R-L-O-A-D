import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { MatchConfig,ReplayFrame,RobotBlueprint,V } from '../shared'
import { Effects } from './effects'
import { Materials } from './materials'
import { Foundry } from './foundry'
import { Rig, Vision, type GarageOptions } from './rig'
import { H, PI } from './fabrication'
export type { GarageOptions } from './rig'

export interface DrawOptions {
  quality?:number
  shake?:number
  flashes?:boolean
  vision?:boolean
  xray?:boolean
  camera?:'follow'|'tactical'|'free'
  player?:number
  paused?:boolean
  finish?:boolean
  prev?:ReplayFrame
  alpha?:number
}
const tmp=new T.Vector3(),target=new T.Vector3(),local=new T.Vector3(),point=new T.Vector3()
const quat=new T.Quaternion()
const clamp=T.MathUtils.clamp
const iso=PI*.833
export class Stage {
  private scene=new T.Scene()
  private camera=new T.PerspectiveCamera(37,1,.024,146)
  private gfx:T.WebGLRenderer
  private mats=new Materials()
  private env:T.WebGLRenderTarget
  private place?:Foundry
  private rigs:Rig[]=[]
  private fx=new Effects()
  private lines=new Vision()
  private now=0
  private cameraMode:DrawOptions['camera']='free'
  private controls=new AbortController()
  private pointer?:{id:number,x:number,y:number,pan:boolean}
  private yaw=iso
  private pitch=.45
  private zoom=1
  private focus=new T.Vector3()
  private pan=new T.Vector3()
  private aim=0
  private snap=true
  private ray=new T.Raycaster()
  private w=0
  private h=0
  private quality=-1
  private lost=false
  private disposed=false
  private lastTick=-1
  private shake=0
  private lastPlayer=0
  private finished=false
  private orbit=0
  private finishFocus=new T.Vector3()
  private finishAzimuth=0
  private finishDistance=4.6
  private fog=0
  constructor(public canvas:HTMLCanvasElement){
    const renderer=this.gfx=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
    renderer.outputColorSpace=T.SRGBColorSpace
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=.93
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFShadowMap
    const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment()
    this.env=pmrem.fromScene(room,.04)
    room.dispose()
    pmrem.dispose()
    this.scene.environment=this.env.texture
    this.scene.environmentIntensity=.29
    this.scene.add(this.lines.mesh,this.fx.root)
    this.bind()
  }
  private bind(){
    const opts={signal:this.controls.signal}
    this.canvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault()
      this.lost=true
    },opts)
    this.canvas.addEventListener('webglcontextrestored',()=>{
      this.lost=false
      this.w=0
      const pmrem=new T.PMREMGenerator(this.gfx),room=new RoomEnvironment()
      this.env.dispose()
      this.env=pmrem.fromScene(room,.04)
      this.scene.environment=this.env.texture
      room.dispose();pmrem.dispose()
    },opts)
    this.canvas.addEventListener('pointerdown',e=>{
      if(e.defaultPrevented||this.cameraMode==='tactical'||e.button>2)return
      this.canvas.setPointerCapture(e.pointerId)
      this.pointer={id:e.pointerId,x:e.clientX,y:e.clientY,pan:this.cameraMode==='free'&&(e.button!==0||e.shiftKey)}
    },opts)
    this.canvas.addEventListener('pointermove',e=>{
      const ptr=this.pointer
      if(!ptr||e.pointerId!==ptr.id)return
      const dx=e.clientX-ptr.x,dy=e.clientY-ptr.y
      ptr.x=e.clientX;ptr.y=e.clientY
      if(ptr.pan){
        const scale=2*Math.tan(this.camera.fov*PI/360)*this.camera.position.distanceTo(this.focus)/Math.max(this.h,1)
        this.pan.addScaledVector(tmp.setFromMatrixColumn(this.camera.matrixWorld,0),-dx*scale)
        this.pan.addScaledVector(tmp.setFromMatrixColumn(this.camera.matrixWorld,1),dy*scale)
      }else{
        this.yaw-=dx*.008
        this.pitch=clamp(this.pitch+dy*.006,this.place?.theme?.1:-1.55,1.55)
      }
    },opts)
    for(const ev of ['pointerup','lostpointercapture','pointercancel'])this.canvas.addEventListener(ev,()=>{this.pointer=undefined},opts)
    this.canvas.addEventListener('contextmenu',e=>e.preventDefault(),opts)
    this.canvas.addEventListener('wheel',e=>{
      e.preventDefault()
      this.zoom=clamp(this.zoom*Math.exp(e.deltaY*.0014),this.place?.theme?.32:.045,2.2)
    },{...opts,passive:false})
  }
  private clear(){
    this.fx.reset()
    this.fx.root.visible=false
    this.place?.dispose()
    this.place=undefined
    for(const rig of this.rigs)rig.dispose()
    this.rigs=[]
    this.pointer=undefined
    this.lastTick=-1
    this.finished=false
    this.shake=0
    this.lines.reset()
    this.lines.finish()
  }
  view(kind:'front'|'top'|'bottom'|'side'|'iso'|'inside'){
    this.yaw=kind==='front'?PI:kind==='side'?H:kind==='iso'?iso:0
    this.pitch=kind==='top'?1.569:kind==='bottom'?-1.569:kind==='iso'?.31:0
    this.zoom=kind==='inside'?.06:1
    this.pan.setScalar(0)
    this.snap=true
  }
  garage(bp:RobotBlueprint,options:GarageOptions={}){
    this.lastPlayer=0
    if(!this.place||this.place.theme!==0){
      this.clear()
      this.place=new Foundry(this.scene,this.mats,-1)
      this.place.quality(Math.max(0,this.quality))
      this.cameraMode='free'
    }
    const reset=options.reset||this.rigs[0]?.bp.id!==bp.id
    if(!this.rigs[0]) {
      this.rigs=[new Rig(bp,this.mats,true)]
      this.scene.add(this.rigs[0].root)
    }
    const rig=this.rigs[0]
    rig.rebuild(bp,options)
    if(reset)this.view('iso')
    this.place.terrain.position.set(rig.center.x,rig.floor-.109,rig.center.z)
    if(this.place.grid)this.place.grid.visible=!!options.grid
  }
  match(config:MatchConfig) {
    this.clear()
    this.fx.root.visible=true
    this.place=new Foundry(this.scene,this.mats,config.arena)
    this.fog=(this.scene.fog as T.FogExp2).density
    this.place.quality(Math.max(0,this.quality))
    this.rigs=config.robots.map((bp,i)=>{
      const rig=new Rig(bp,this.mats,i===0 || this.quality>=3)
      this.scene.add(rig.root)
      return rig
    })
    this.view('top')
    this.cameraMode='free'
    this.pitch=.414
    this.lastPlayer=0
  }
  private size(q:number){
    const w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight)
    if(w!==this.w||h!==this.h||this.quality!==q){
      this.w=w;this.h=h;this.quality=q
      this.gfx.setPixelRatio(Math.min(window.devicePixelRatio,[.69,1,1.35,1.85][q]))
      this.gfx.setSize(w,h,false)
      this.gfx.shadowMap.enabled=q>0
      this.place?.quality(q)
      this.camera.aspect=w/h
    }
  }
  private finishCamera(frame:ReplayFrame,player:number,dt:number){
    const rig=this.rigs[player],bot=frame.robots[player],c=this.camera
    if(!this.finished){
      this.finished=true
      this.orbit=0
      this.pan.setScalar(0)
      this.zoom=1
      this.pitch=.408
      this.yaw=0
      this.cameraMode='free'
      const remain=bot.parts.filter(p=>!p.detached&&p.p[1]>-.5)
      // After a ring-out the core can be below the platform. Prefer the player's
      // own remaining visible fragments instead of moving anything for the shot.
      const visible=remain.length?remain:bot.parts.filter(p=>p.p[1]>-.5)
      this.finishFocus.fromArray(bot.com)
      if(visible.length){
        const bounds=new T.Box3()
        for(const p of visible)bounds.expandByPoint(tmp.fromArray(p.p))
        bounds.getCenter(this.finishFocus)
        if(!remain.length)this.finishFocus.fromArray(visible[0].p)
      }
      this.finishFocus.y=Math.max(.34,this.finishFocus.y)
      const longest=Math.max(rig.size.x,rig.size.y,rig.size.z)
      this.finishDistance=clamp(longest*1.52,3.36,6.9)
      const forward=tmp.set(0,0,-1).applyQuaternion(quat.fromArray(bot.q))
      const angle=Math.atan2(forward.x,forward.z)
      let best=-Infinity
      // Choose the most legible front quarter, preferring an unobstructed view
      // over empty space if opponents or the side rail are in the way.
      for(let i=0;i<24;i++){
        const a=angle+i*PI/12
        const d=this.finishDistance*.91
        const eye=target.copy(this.finishFocus).add(tmp.set(d*Math.sin(a),0,d*Math.cos(a)))
        const margin=12.7-Math.max(Math.abs(eye.x),Math.abs(eye.z))
        let score=2*Math.cos(a-angle)+Math.abs(Math.sin(a-angle))*1.52+Math.min(margin,1)*7
        for(const other of frame.robots){
          if(other===bot||other.com[1]<0)continue
          const dir=tmp.fromArray(other.com).sub(this.finishFocus)
          const along=dir.x*Math.sin(a)+dir.z*Math.cos(a)
          if(along>0&&along<d){
            const cross=Math.abs(dir.x*Math.cos(a)-dir.z*Math.sin(a))
            score-=Math.max(0,2.16-cross)*3.5
          }
        }
        if(score>best){this.finishAzimuth=a;best=score}
      }
    }
    if(!this.pointer)this.orbit+=dt*.19
    const a=this.finishAzimuth+this.yaw+.43*Math.sin(this.orbit)
    this.focus.copy(this.finishFocus).add(this.pan)
    const d=this.finishDistance*this.zoom
    const r=d*Math.cos(this.pitch)
    c.position.set(r*Math.sin(a),d*Math.sin(this.pitch),r*Math.cos(a)).add(this.focus)
    const span=Math.max(Math.abs(c.position.x),Math.abs(c.position.z))
    if(span>12.28)c.position.y=Math.max(c.position.y,2.56+(span-12.28)*.44)
    c.position.x=clamp(c.position.x,-13,13)
    c.position.z=clamp(c.position.z,-13,13)
    c.fov=41
    c.setViewOffset(this.w,this.h,-.17*this.w,0,this.w,this.h)
    c.updateProjectionMatrix()
    c.lookAt(this.focus)
    c.updateMatrixWorld()
  }
  private setCamera(frame:ReplayFrame|null,options:DrawOptions,dt:number,player:number) {
    const rig=this.rigs[player],garage=!this.place!.theme
    const mode=garage?'free':options.camera??'follow'
    if(!garage){
      const tactical=mode==='tactical'&&!options.finish
      ;(this.scene.fog as T.FogExp2).density=tactical?.005:this.fog
      this.gfx.toneMappingExposure=tactical?1.34:options.finish?1.09:.93
      if(options.finish&&frame){
        this.finishCamera(frame,player,dt)
        return
      }
    }else this.gfx.toneMappingExposure=.93
    const changed=this.cameraMode!==mode||this.lastPlayer!==player||this.finished
    this.finished=false
    if(changed){
      this.cameraMode=mode
      this.lastPlayer=player
      this.pan.setScalar(0)
      this.zoom=1
      this.pitch=.385
      this.yaw=this.aim
      this.snap=true
    }
    const c=this.camera
    c.fov=garage?35:mode==='tactical'?40:53
    const center=garage?rig.garage.centerX??.5:.5
    c.setViewOffset(this.w,this.h,(.5-center)*this.w,0,this.w,this.h)
    c.updateProjectionMatrix()
    if(mode==='tactical'){
      const height=39*Math.max(1,1.07/c.aspect)*Math.max(.62,this.zoom)
      this.focus.set(0,0,0)
      c.position.set(0,height,2)
      c.lookAt(0,0,0)
      if(this.place)this.place.terrain.visible=true
      this.snap=false
      c.updateMatrixWorld()
      return
    }
    const bot=frame?.robots[player]
    let distance=1
    if(garage){
      const fit=Math.max(.44,rig.size.x,rig.size.z,rig.size.y*1.25)
      distance=fit*Math.max(1.88,3.04/c.aspect)*this.zoom
      if(rig.bp.id==='display'||rig.bp.id==='box')distance*=1.34
      if(rig.garage.autoRotate&&!this.pointer&&!options.paused)this.yaw+=dt*.21
      target.copy(rig.center).add(this.pan)
      if(rig.bp.id==='box')target.y+=T.MathUtils.smootherstep(rig.garage.opening??0,.14,.79)*.241
      this.place!.terrain.visible=this.pitch>=-.017
      rig.shadow.visible=this.pitch>=-.017
      this.place!.dust.rotation.y+=dt*.004
    }else if(bot){
      tmp.set(0,0,1).applyQuaternion(quat.fromArray(bot.q))
      if(tmp.x*tmp.x+tmp.z*tmp.z>.02)this.aim=Math.atan2(tmp.x,tmp.z)
      const speed=Math.hypot(...bot.v)
      if(mode==='follow'){
        if(!this.pointer){
          const delta=this.aim-this.yaw
          this.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(this.snap?1:1-Math.exp(-6.2*dt))
        }
        target.fromArray(bot.p).add(tmp.set(-Math.sin(this.yaw)*.96,.38,-Math.cos(this.yaw)*.96))
      }else if(this.snap)target.fromArray(bot.p)
      else target.copy(this.focus).sub(local)
      target.add(this.pan)
      local.copy(this.pan)
      distance=(mode==='follow'?6.6+Math.min(speed*.11,1.48):6.8)*this.zoom
    }
    this.focus.lerp(target,this.snap || garage || mode==='free'?1:1-Math.exp(-16*dt))
    const cp=Math.cos(this.pitch)
    const eye=tmp.set(Math.sin(this.yaw)*cp,Math.sin(this.pitch),Math.cos(this.yaw)*cp).multiplyScalar(distance).add(this.focus)
    if(!garage){
      // Raise the view over the arena rail instead of letting it clip through a wall.
      const margin=Math.max(Math.abs(eye.x),Math.abs(eye.z))
      if(margin>12.3) {
        eye.y=Math.max(eye.y,2.98+(margin-12.3)*.53)
        eye.x=clamp(eye.x,-13.5,13.5)
        eye.z=clamp(eye.z,-13.5,13.5)
      }
      eye.y=clamp(eye.y,.24,16)
      const k=(options.shake??.5)*this.shake
      eye.y+=k*Math.sin(this.now*.057)
      eye.x+=k*Math.cos(this.now*.037)
    }
    c.position.copy(eye)
    c.lookAt(this.focus)
    this.snap=false
    c.updateMatrixWorld()
  }
  draw(frame:ReplayFrame|null,options:DrawOptions={}){
    if(this.disposed||!this.place||this.lost||!this.rigs.length)return
    const now=performance.now(),dt=Math.min(.066,(now-this.now)/1000)
    this.now=now
    this.size(clamp(Math.floor(options.quality??1),0,3))
    const player=clamp(options.player??0,0,this.rigs.length-1)
    const rig=this.rigs[player],garage=!this.place.theme
    const vision=!!(options.vision||rig.garage.vision),xray=!!(options.xray||rig.garage.xray)
    this.lines.reset()
    if(garage){
      rig.style(xray)
      this.lines.rig(rig,undefined,vision,xray)
    }else if(frame){
      const t=clamp(options.alpha??1,0,1)
      this.place.update(frame.hazards,options.prev?.hazards,t,frame.tick)
      for(let i=0;i<frame.robots.length;i++) {
        const bot=frame.robots[i],visible=i===player
        this.rigs[i]?.update(bot,options.prev?.robots[i],t,xray&&visible)
        if(visible)this.lines.rig(this.rigs[i],bot,vision,xray)
      }
      if(frame.tick!==this.lastTick){
        this.shake*=Math.exp(-Math.max(0,frame.tick-this.lastTick)*.22)
        for(const ev of frame.events)if(ev.robot===player&&ev.tick>this.lastTick)this.shake=Math.max(this.shake,Math.min(.33,ev.impulse*.00053))
        this.lastTick=frame.tick
      }
      if(vision)for(const ev of this.fx.contacts)if(ev.robot===player)this.lines.arrow(point.fromArray(ev.p),tmp.fromArray(ev.n).multiplyScalar(ev.impulse/250),0xff4b29)
    }else return
    this.lines.finish()
    this.setCamera(frame,options,dt,player)
    if(!garage&&frame){
      const tick=options.prev?T.MathUtils.lerp(options.prev.tick,frame.tick,options.alpha??1):frame.tick
      this.fx.update(frame,this.rigs,this.camera,this.quality,options.flashes!==false,tick)
    }
    this.place.cull(this.camera,this.focus,garage)
    this.gfx.render(this.scene,this.camera)
  }
  private cast(x:number,y:number){
    const rect=this.canvas.getBoundingClientRect()
    this.ray.setFromCamera(new T.Vector2((x-rect.left)*2/rect.width-1,1-(y-rect.top)*2/rect.height),this.camera)
  }
  pick(x:number,y:number):{id:string,point:V,normal:V}|null {
    const rig=this.rigs[this.lastPlayer]
    if(!rig)return null
    this.cast(x,y)
    const hit=this.ray.intersectObjects([...rig.pieces.values()].filter(p=>p.root.visible).flatMap(p=>p.meshes),false)[0]
    if(!hit||!hit.face)return null
    const normal=hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
    // Resolve bevels and smooth tread faces to the nearest construction-grid face.
    const ord=[Math.abs(normal.x),Math.abs(normal.y),Math.abs(normal.z)]
    const axis=ord.indexOf(Math.max(...ord))
    const unit:V=[0,0,0]
    unit[axis]=Math.sign(normal.getComponent(axis))
    return {id:hit.object.userData.part,point:hit.point.toArray(),normal:unit}
  }
  plane(x:number,y:number,height:number):V|null{
    this.cast(x,y)
    const p=this.ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-height),point)
    return p?p.toArray():null
  }
  project(p:V){
    point.fromArray(p).project(this.camera)
    return {x:(point.x+1)*this.w*.5,y:(1-point.y)*this.h*.5,visible:Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z))<=1}
  }
  stats(){
    const {render,memory}=this.gfx.info
    return {calls:render.calls,triangles:render.triangles,geometries:memory.geometries,textures:memory.textures}
  }
  dispose(){
    if(this.disposed)return
    this.disposed=true
    this.controls.abort()
    this.clear()
    this.fx.dispose()
    this.lines.dispose()
    this.mats.dispose()
    this.env.dispose()
    this.gfx.dispose()
  }
}
