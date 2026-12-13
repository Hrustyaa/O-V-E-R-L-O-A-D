import * as T from 'three'
import { Forge, H, alloy, amber, black, groove, iron, lamp, orange, steel, zero } from './fabrication'
import type { Materials } from './materials'
import type { V } from '../shared'

// Low-cost cones of illuminated haze. Endpoints are tied to physical fixtures,
// softened to zero at the floor. Opaque objects naturally occlude the effect.
export function luminaires(theme:number,accent:number,mats:Materials,wall:number){
  const frame=new Forge(false)
  const group=new T.Group()
  const haze=new T.Group()
  const garage=!theme,lights=garage?2:3
  const count=lights
  const shader=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    blending:T.AdditiveBlending,forceSinglePass:true,
    vertexShader:`
      varying vec2 st;
      varying vec3 tint;
      void main(){
        st=uv; tint=instanceColor;
        gl_Position=projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      varying vec3 tint;
      void main(){
        float x=abs(st.x-.5)*2.;
        float v=smoothstep(0.,1.,st.y);
        float cone=pow(max(0.,1.-x*x),2.)*v*(.45+v*v);
        float glow=pow(max(0.,1.-x),5.)*pow(v,9.);
        gl_FragColor=vec4(tint*(.117*cone+.325*glow),1.);
      }`
  })
  const trapezoid=new T.PlaneGeometry(1,1)
  const geo=trapezoid.attributes.position
  for(let i=0;i<geo.count;i++)if(geo.getY(i)>.1)geo.setX(i,geo.getX(i)*.28)
  const shafts=new T.InstancedMesh(trapezoid,shader,count)
  const haloMat=new T.MeshBasicMaterial({map:mats.shadow,transparent:true,opacity:.68,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,fog:false})
  haloMat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','diffuseColor.a *= texture2D(map,vMapUv).a;')}
  const halos=new T.InstancedMesh(new T.PlaneGeometry(),haloMat,count*2)
  const floor=new T.InstancedMesh(new T.PlaneGeometry(),haloMat,count)
  const m=new T.Matrix4(),pos=new T.Vector3(),rot=new T.Quaternion(),size=new T.Vector3()
  for(let i=0;i<lights;i++){
    const index=i
    const x=(i-(lights-1)/2)*(garage?5.7:8.1)
    const h=garage?1.78:i===1?5.51:4.6,r=garage?4.31:12.48
    const tint=new T.Color((i+wall)%2?0xa5cdff:theme===0?0xff8b29:accent)
    const warm=(i+wall)%2===0
    const at:V=[x,h,-r]
    frame.nest(zero,[0,wall*H,0],f=>f.nest(at,zero,g=>{
      g.box([0,0,0],[garage?.812:2.11,.21,.321],iron)
      g.box([0,.24,-.371],[.119,.54,.089],steel,[-.91,0,0])
      g.box([0,.458,-.79],[garage?.546:1,.136,.588],black)
      g.box([0,.082,.171],[garage?.76:1.9,.04,.044],alloy)
      g.box([0,-.032,.171],[garage?.65:1.78,.058,.068],warm?amber:lamp)
      g.box([0,-.107,.011],[garage?.69:1.87,.02,.269],lamp)
      for(const s of [-1,1]){
        g.box([s*(garage?.387:1.014),-.035,.077],[.08,.181,.211],orange)
        if(garage)g.cable([[s*.317,.018,0],[s*.42,-.096,-.31],[s*.28,.469,-.939]],.018,groove)
      }
    }))
    const rayLength=garage?2.27:h
    const transform=(z:number,y:number,axis:number,w:number,l:number)=>{
      pos.set(x,h+y,-r+z).applyAxisAngle(Y,wall*H)
      rot.setFromEuler(new T.Euler(axis,wall*H,0,'YXZ'))
      size.set(w,l,1)
      return m.compose(pos,rot,size)
    }
    shafts.setColorAt(index,tint)
    shafts.setMatrixAt(index,transform(.437,-rayLength*.5,-.344,garage?2.55:5.36,rayLength))
    halos.setColorAt(index*2,tint)
    halos.setMatrixAt(index*2,transform(.239,0,0,garage?2.37:5.89,garage?.941:2.03))
    halos.setColorAt(index*2+1,tint.clone().multiplyScalar(.52))
    halos.setMatrixAt(index*2+1,transform(.239,0,0,garage?3.23:6.41,garage?.198:.423))
    floor.setColorAt(index,tint.clone().multiplyScalar(.119))
    floor.setMatrixAt(index,transform(garage?.34:1,-h+.009,-H,garage?3.14:5.96,garage?3.11:6.24))
  }
  haze.add(shafts,halos,floor)
  group.add(new T.Mesh(frame.finish(),mats.base),haze)
  return {group,haze}
}
const Y=new T.Vector3(0,1,0)
