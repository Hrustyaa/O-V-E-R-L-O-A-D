import * as T from 'three'
import { parts } from '../content'
import type { PartInstance, V } from '../shared'
import { Forge, type Finish, alloy, amber, black, copper, edge, groove, H, iron, lamp, led, orange, PI, rubber, steel, TAU, white, zero } from './fabrication'

const across: V = [0,0,H], face: V = [H,0,0], front: V=[0,PI,0]
export const sides = [-1,1]
const decalIndex: Record<string,number>={'07':3,'01':9,'X':13,'///':6,stripe:6,overload:0,danger:5}
const roughness: Record<string,number>={matte:.72,metal:.29,gloss:.19}

function wheel(f:Forge,id:string,[w,h]:V,coat:Finish) {
  const r=h/2, omni=id==='omni', n=id==='rubber'?22:id==='small'?14:18
  f.lathe(zero,[
    [r*.573,-w*.27],[r*.613,-w*.44],[r*.74,-w*.488],[r*.85,-w*.451],
    [r*.90,-w*.37],[r*.90,w*.37],[r*.85,w*.451],[r*.74,w*.488],
    [r*.613,w*.44],[r*.573,w*.27],[r*.573,-w*.27]
  ],rubber,across,n)
  f.cyl(zero,r*.607,w-.137,groove,across,n)
  for(let i=0;i<n;i++) f.nest(zero,[i*TAU/n,0,0],b=>{
    if(omni) b.cyl([0,r*.89,0],r*.125,w*.92,steel,[0,PI/5,H],8)
    else if(f.detail) for(const s of sides){
      b.box([s*w*.23,r*.928,0],[w*.51,r*.118,r*4.8/n],rubber,[0,s*.29,0])
      b.box([s*w*.46,r*.82,0],[.04,r*.14,r*3.5/n],rubber)
    } else b.box([0,r*.925,0],[w*.91,r*.13,r*4.3/n],rubber)
  })
  for(const s of sides)f.nest([s*(w*.5-.078),0,0],[0,0,-s*H],b=>{
    b.cyl(zero,r*.62,.032,iron,zero,n)
    b.cyl([0,.015,0],r*.54,.026,coat,zero,n)
    b.cyl([0,.024,0],r*.47,.026,black,zero,n)
    if(f.detail)for(let j=0;j<6;j++) b.nest(zero,[0,j*TAU/6,0],a=>{
      a.box([0,.037,r*.31],[r*.115,.025,r*.4],steel,[0,.18,0])
      a.cyl([0,.055,r*.32],r*.038,.018,edge,zero,6)
    })
    b.cyl([0,.05,0],r*.245,.045,alloy,zero,10,.86)
    b.cyl([0,.078,0],r*.146,.02,black,zero,6)
    b.cyl([0,.09,0],r*.09,.01,coat,zero,6)
    if(f.detail)b.box([r*.5,.033,0],[r*.09,.013,r*.11],white)
  })
}

function track(f:Forge,[w,h,d]:V,coat:Finish,id:string){
  const r=h*.47,z=d*.5-r,n=Math.max(2,Math.round(d/.47))
  f.plate(zero,[w*.82,h*.63,d*.84],black,.1)
  for(let i=0;i<n;i++) {
    const t=z*(i*2/(n-1)-1)
    f.cyl([0,0,t],r*.8,w*.89,rubber,across,14)
    f.cyl([0,0,t],r*.62,w*.93,iron,across,14)
    f.cyl([0,0,t],r*.4,w*.95,coat,across,9)
    f.cyl([0,0,t],r*.23,w*.985,alloy,across,6)
  }
  const tread=(g:Forge)=>{
    g.box([0,r-.02,0],[w*.96,.063,.137],id==='track'?rubber:iron)
    g.box([0,r+.012,0],[w,.03,.039],steel)
  }
  for(const s of sides){
    for(let t=-z;t<z;t+=.145)f.nest([0,0,t],[(s<0?PI:0),0,0],tread)
    for(let j=0;j<7;j++)f.nest([0,0,z*s],[s*(j+.5)*PI/7,0,0],tread)
    f.box([s*w*.48,r*.72,0],[.025,r*.21,d*.82],coat)
  }
}

function rotor(f:Forge,id:string,[w,h,d]:V,coat:Finish){
  const flat=id==='horizontal', disc=id==='saw'
  const r=(flat?Math.min(w,d):Math.min(h,d))*.485, height=flat?h:w
  if(id==='drum'){
    f.cyl(zero,r*.81,w*.91,steel,across,24)
    for(let i=0;i<6;i++) f.nest(zero,[i*TAU/6,0,0],b=>{
      for(const s of sides)b.box([s*w*.215,r*.85,0],[w*.4,r*.19,r*.24],i%2?alloy:iron,[0,s*.14,0])
      if(f.detail)for(let j=-2;j<=2;j++)b.bolt([w*j*.153,r*.947,0],.012)
    })
    f.cyl(zero,r*.6,w,coat,across,16)
    f.cyl(zero,r*.34,w+.022,iron,across,12)
    return
  }
  f.nest(zero,flat?zero:across,b=>{
    const n=disc?26:4
    b.cyl(zero,r*(disc?.9:.81),height*.51,disc?alloy:steel,zero,32)
    if(flat){
      b.cyl(zero,r*.86,height*.33,edge,zero,32,.97)
      b.cyl(zero,r*.78,height*.56,alloy,zero,32,.91)
      b.cyl(zero,r*.64,height*.57,black,zero,32)
      for(let i=0;i<8;i++) b.bolt([Math.cos(TAU*i/8)*r*.695,height*.285,Math.sin(TAU*i/8)*r*.695],.018)
    }
    b.cyl(zero,r*(disc?.58:.46),height*.53,black,zero,24)
    for(let i=0;i<n;i++)b.nest(zero,[0,i*TAU/n,0],a=>{
      if(disc)a.box([r*.06,0,r*.899],[r*.146,height*.56,r*.165],edge,[0,.5,0])
      else {
        a.plate([0,0,r*.55],[r*.42,height*.77,r*.78],flat?iron:coat,r*.085,[0,.13,0])
        a.plate([r*.105,0,r*.821],[r*.42,height*.87,r*.25],iron,r*.032)
        a.box([r*.236,0,r*.90],[r*.208,height*.89,r*.12],edge,[0,.21,0])
        for(const s of sides){
          a.bolt([s*r*.119,height*.395,r*.61],r*.036)
          a.box([s*r*.16,height*.386,r*.473],[r*.038,.007,r*.33],black)
        }
      }
    })
    b.cyl(zero,r*.325,height*.89,iron,zero,16)
    b.cyl(zero,r*.24,height*.93,alloy,zero,12)
    b.cyl(zero,r*.14,height,black,zero,6)
    b.cyl([0,height*.5,0],r*.078,.02,coat,zero,6)
    if(f.detail)for(let i=0;i<6;i++)b.bolt([Math.sin(i*TAU/6)*r*.226,height*.469,Math.cos(i*TAU/6)*r*.226],r*.022)
  })
}

function armature(f:Forge,id:string,[w,h,d]:V,coat:Finish,jaw:number) {
  const a=w/2,z=d*.5,hammer=id==='hammer'||id==='axe'
  if(jaw){
    // In jaw space the origin is the actual rear hinge.
    f.cyl(zero,Math.min(a*.17,h*.44,d*.085),h,steel,zero,12)
    f.cyl([0,h*.51,0],a*.09,.04,coat,zero,8)
    f.plate([0,0,-z*.83],[a*.22,h*.78,d*.89],coat,.07)
    f.plate([-jaw*a*.13,0,-d*.808],[a*.34,h*.91,d*.222],iron,.053,[0,jaw*.68,0])
    f.plate([-jaw*a*.13,h*.46,-d*.808],[a*.28,.024,d*.211],alloy,.027,[0,jaw*.68,0])
    f.bolt([-jaw*a*.13,h*.487,-d*.808],a*.041)
    f.decal([0,h*.394,-d*.45],d*.33,a*.155,6,[-H,0,H])
    f.cyl([jaw*a*.118,h*.243,-d*.46],h*.052,d*.581,steel,face,10)
    f.cyl([jaw*a*.118,h*.243,-d*.31],h*.081,d*.241,black,face,10)
    for(let j=0;j<3;j++)f.cyl([jaw*a*.118,h*.243,-d*(.233+j*.082)],h*.087,d*.023,alloy,face,10)
    f.cable([[0,.03,-d*.153],[jaw*a*.088,h*.275,-d*.178],[jaw*a*.149,h*.244,-d*.316]],.014,orange,8)
    for(let i=0;i<5;i++)f.box([-jaw*a*.137,0,-d*(.37+i*.09)],[a*.12,h*.58,.071],edge,[0,-jaw*.23,0])
    f.box([jaw*a*.108,0,-d*.43],[.016,h*.28,d*.47],black)
    if(id==='arm')f.cyl([0,0,-d*.42],a*.15,h*.92,alloy,zero,10)
  }else if(hammer){
    f.cyl([0,0,z*.83],Math.min(h*.3,z*.152),w*.98,iron,across,14)
    for(const s of sides){
      f.plate([s*a*.24,0,0],[w*.19,h*.25,d*.9],coat,.032)
      f.cyl([s*a*.39,0,z*.19],h*.061,z,alloy,face,10)
      f.bolt([s*a*.24,h*.13,z*.82],w*.051)
    }
    f.plate([0,0,-z*.7],[w*.84,h*.79,z*.557],iron,.05)
    if(id==='hammer'){
      f.plate([0,-h*.35,-z*.7],[w,h*.24,z*.62],alloy,.05)
      f.box([0,.12*h,-z*.7],[w*.89,h*.14,z*.56],orange)
    }else{
      f.plate([0,-h*.28,-z*.71],[w,h*.37,z*.55],alloy,.05,[0,0,PI],.78)
      f.box([0,-h*.466,-z*.465],[w,.031,.062],edge)
    }
  }else if(id==='ram'||id==='piston'){
    f.cyl([0,0,d*.075],Math.min(a,h/2)*.77,d*.75,alloy,face,16)
    for(let i=0;i<5;i++) f.cyl([0,0,(.015+i*.084)*d],Math.min(a,h/2)*.86,d*.049,iron,face,16)
    f.plate([0,0,-z*.806],[w,h,d*.193],coat,.053)
    f.plate([0,0,-z*.92],[w*.95,h*.78,d*.111],steel,.03)
    f.decal([0,0,-z*.978],w*.8,h*.33,6,front)
  }else{
    f.cyl([0,0,z*.82],Math.min(z*.18,h*.39),w,iron,across,12)
    for(const s of sides){
      f.plate([s*w*.34,0,0],[w*.175,h,d],coat,.043,zero,.88,true)
      f.box([s*w*.34,-h*.46,-z*.88],[w*.171,h*.088,d*.23],alloy)
    }
    if(id==='flipper') f.plate([0,-.09*h,0],[w*.73,h*.76,d*.97],steel,.063,zero,.81,true)
    f.plate([0,0,z*.58],[w*.718,h*.54,d*.22],black,.03)
  }
}

function turbine(f:Forge,id:string,[w,h,d]:V,coat:Finish) {
  const axial=id==='booster'
  const r=Math.min(w,axial?h:d)*.48,l=(axial?d:h)*.5
  f.nest(zero,axial?[-H,0,0]:zero,b=>{
    b.cyl(zero,r*.88,l*1.41,iron,zero,22)
    for(const s of sides){
      b.cyl([0,s*l*.72,0],r,l*.31,coat,zero,22)
      b.cyl([0,s*l*.86,0],r*.89,l*.17,steel,zero,22)
      b.cyl([0,s*l*.94,0],r*.82,l*.064,groove,zero,22)
      b.cyl([0,s*l*.97,0],r*.29,l*.08,alloy,zero,12)
      for(let j=0;j<10;j++) b.nest([0,s*l*.975,0],[0,j*TAU/10,0],a=>{
        a.box([r*.04,0,r*.54],[r*.29,.019,r*.54],s>0?steel:black,[0,.3,.19])
      })
    }
    for(let i=0;i<8;i++)b.nest(zero,[0,i*TAU/8,0],a=>a.box([0,0,r*.89],[r*.173,l*1.32,.03],alloy))
    if(id==='vector')b.cyl(zero,r*.34,r*2,steel,across)
    if(id!=='fan') for(let i=0;i<3;i++)b.cyl([0,l*(i*.21-.26),0],r*.912,l*.087,led,zero,20)
  })
}

function drive(f:Forge,id:string,[w,h,d]:V,coat:Finish){
  const r=Math.min(w,d)*.45
  if(id==='spring'){
    const coil:V[]=[]
    for(let i=0;i<=60;i++)coil.push([r*.76*Math.cos(i*.625),h*(i/71-.42),r*.76*Math.sin(i*.625)])
    f.cable(coil,r*.097,orange,90)
    f.cyl(zero,r*.38,h,steel)
    for(const s of sides)f.cyl([0,h*.44*s,0],r,h*.117,black)
  }else if(['motor','torque','speed','hinge'].includes(id)){
    const r=Math.min(d,h)*.43
    f.cyl(zero,r,w*.79,iron,across)
    f.cyl(zero,r*.48,w,steel,across)
    for(const s of sides)f.cyl([w*.35*s,0,0],r*1.08,w*.102,coat,across)
    for(let i=0;i<14;i++)f.nest(zero,[TAU*i/14,0,0],g=>{
      g.box([0,r,0],[w*.52,r*.141,r*.213],id==='torque'?copper:steel)
    })
    if(id!=='hinge')for(const s of sides){
      f.cyl([w*.466*s,0,0],r*.319,.055,alloy,across,8)
      f.cyl([w*.498*s,0,0],r*.161,.021,groove,across,6)
      if(id==='torque')for(let k=0;k<8;k++)f.nest(zero,[k*TAU/8,0,0],b=>b.box([w*.439*s,r*.483,0],[.042,.032,.063],alloy))
    }
    if(id!=='hinge')f.cable([[-w*.31,r*.79,0],[0,r*1.05,r*.43],[w*.32,r*.69,r*.62]],.015,orange)
  }else{
    f.cyl(zero,r,h*.72,iron,zero,18)
    for(const s of sides) f.cyl([0,h*.39*s,0],r*1.014,h*.17,alloy,zero,18)
    f.cyl([0,h*.436,0],r*.74,h*.106,black)
    f.cyl([0,h*.45,0],r*.51,h*.1,coat,zero,8)
    for(let i=0;i<16;i++)f.nest(zero,[0,TAU*i/16,0],b=>b.box([0,0,r],[r*.2,h*.59,r*.174],id==='magnet'?copper:steel))
    if(id==='magnet')for(let j=0;j<4;j++)f.cyl([0,h*(j*.16-.24),0],r*1.03,h*.07,led,zero,20)
  }
}

function fairing(f:Forge,p:PartInstance,[w,h,d]:V,coat:Finish) {
  const forward=p.p[2]<0, a=w*.5,b=h*.5,z=d*.5
  const slope=forward?(p.type==='armor'?.242:p.type==='panel'?.48:.72):0
  const angle= -Math.atan(h*slope/d)
  f.plate(zero,[w*.985,h*.98,d*.985],iron,.111,zero,slope,true)
  f.nest([0,b*(.979-slope),0],[angle,0,0],g=>{
    const depth=d/Math.cos(angle)
    g.plate([0,-.001,0],[w*.936,.022,depth*.965],groove,.095,zero,0,true)
    g.plate([0,.017,0],[w*.64,.034,depth*.934],coat,.088,zero,0,true)
    for(const s of sides) {
      g.plate([s*a*.865,.013,0],[w*.093,.046,depth*.89],coat,.035)
      g.box([s*a*.577,.035,0],[.029,.007,depth*.75],white)
      g.box([s*a*.516,.035,0],[.014,.006,depth*.75],black)
      for(let j=-3;j<=3;j++)g.box([s*a*.722,.011,j*depth*.108],[w*.064,.016,.036],steel,[.19,0,0])
      for(const t of sides)g.bolt([s*a*.839,.038,t*depth*.328],.018)
      g.cable([[s*a*.816,.022,.1],[s*a*.778,.068,.018],[s*a*.799,.047,-.131]],.014,black,7)
    }
    if(p.type==='armor')for(const s of sides){
      g.plate([s*a*.696,.054,0],[.136,.079,depth*.827],iron,.032)
      g.decal([s*a*.696,.095,0],[.364,.29][Number(!forward)],.086,6,[-H,0,H])
    }
    if(p.type==='panel')for(const s of sides)g.box([s*a*.672,.052,0],[.022,.012,d*.78],led)
    if(p.decal||forward) {
      g.decal([0,.038,0],w*.342,depth*.598,decalIndex[p.decal??(coat[0]==='#ff5817'?'07':coat[0]==='#ebba29'?'01':'X')]??3,[H,PI,0])
      if(!p.decal)for(const s of sides)g.box([s*a*.405,.037,0],[.053,.006,depth*.484],steel)
    }else{
      g.plate([0,.031,0],[w*.40,.021,d*.81],black,.061)
      for(const s of sides){
        for(let j=0;j<7;j++)g.box([s*w*.093,.056,(j-3)*d*.082],[w*.158,.027,d*.044],steel,[.37,0,0])
        g.box([w*.312*s,0,z*.987],[w*.139,.043,.028],amber)
        g.plate([w*.391*s,-h*.386,z*.983],[w*.11,.111,.04],groove,.016)
        g.box([w*.391*s,-h*.386,z*1.015],[w*.081,.053,.02],amber)
      }
      g.decal([0,.072,z*.712],w*.235,.087,0)
    }
  })
}
function shell(f:Forge,id:string,cat:string,[w,h,d]:V,coat:Finish,decal:string|undefined) {
  const a=w/2,b=h/2,z=d/2, r=Math.min(.083,a*.43,z*.43), core=cat==='core'
  const stripe=decalIndex[decal??'']
  if(id==='wedge'){
    f.plate(zero,[w,h,d],coat,r,zero,.89,true)
    f.plate([0,-b*.91,-z*.93],[w*.99,h*.09,d*.14],edge,.03)
    f.nest([0,b*.126,0],[Math.atan(-h*.89/d),0,0],a=>{
      const len=Math.hypot(h*.89,d)
      for(const s of sides){
        a.box([w*s*.375,.006,0],[.043,.014,len*.76],white)
        for(const t of sides)a.bolt([w*s*.31,.006,len*.31*t])
      }
      a.decal([0,.009,0],w*.42,len*.32,stripe??0,[H,PI,0])
    })
    return
  }
  if(id==='brace'||id==='beam') {
    const L=Math.max(w,d), width=Math.min(w,d)
    f.nest(zero,[0,w>d?0:H,0],a=>{
      a.plate(zero,[L*.977,h*.955,width*.4],iron,.024,zero,0,true)
      for(const s of sides) {
        a.plate([0,b*.78*s,0],[L,h*.22,width],coat,.032,zero,0,true)
        a.plate([L*.427*s,0,0],[L*.123,h*.92,width*.93],steel,.021)
        a.bolt([L*.427*s,b*.92,0])
      }
      if(id==='beam'){
        for(const s of sides){
          a.plate([s*L*.34,0,-width*.37],[L*.25,h*.52,width*.31],black,.044)
          a.plate([s*L*.34,.012,-width*.452],[L*.19,h*.28,width*.16],iron,.024)
          for(let j=-1;j<=1;j++)a.box([s*L*.34+j*.069,.019,-width*.539],[.048,.061,.01],lamp)
          a.decal([s*L*.362,b*.78,-width*.506],L*.18,h*.145,6,front)
          a.cyl([s*L*.247,-h*.19,-width*.27],.052,h*.46,alloy,zero,12)
        }
        for(let j=-4;j<=4;j++)a.box([j*.061,0,-width*.265],[.035,h*.67,.057],steel,[0,0,.23])
      }
      if(id==='brace')for(let j=0;j<5;j++)a.box([(j-2)*L*.15,0,0],[.035,h*.98,width*.81],steel,[0,0,j%2?.62:-.62])
    })
    return
  }
  if(id==='bumper') {
    f.plate(zero,[w*.995,h*.8,d*.66],steel,.03,zero,0,true)
    for(let j=0;j<7;j++) {
      const x=(j-3)*w/7
      f.plate([x,0,0],[w*.126,h,d],rubber,.024,zero,0,true)
      for(const s of sides) {
        f.box([x,.14*h,s*z],[w*.071,.027,.012],steel)
        f.bolt([x,-.24*h,s*z],.021,[s*H,0,0])
      }
    }
    if(decal){
      for(const s of sides) {
        f.plate([0,0,s*(z+.017)],[w*.441,h*.511,.051],steel,.021)
        f.decal([0,0,s*(z+.044)],w*.398,h*.412,stripe??2,[0,s<0?PI:0,0])
        for(const t of sides){
          f.box([w*.317*t,0,s*(z+.013)],[.091,h,.042],coat)
          f.box([w*.389*t,0,s*(z+.012)],[.032,h,.036],alloy)
        }
      }
    }
    return
  }
  if(['heavy','block','light'].includes(id)){
    for(const s of sides)for(let j=-2;j<=2;j++){
      f.box([s*a*.997,.007,d*j*.116],[.02,h*.424,d*.071],id==='heavy'?coat:steel,[.32,0,0])
      if(id!=='light')f.box([w*j*.119,.044,s*z*.979],[.031,h*.37,.032],black)
    }
    for(const s of sides)f.decal([0,-.063,s*z*.998],.224,.059,stripe??(id==='heavy'?12:4),[0,s<0?PI:0,0])
  }
  const pack=cat==='battery',cool=id==='cooler'
  const base=(pack||cool||core)?black:id==='weight'?steel:cat==='frame'?iron:coat
  f.plate([0,-b*.105,0],[w*.985,h*.84,d*.985],base,r,zero,0,true)
  f.plate([0,b*.67,0],[w*.956,h*.117,d*.956],groove,r,zero,0,true)
  f.plate([0,b*.832,0],[w*.983,h*.148,d*.981],coat,r,zero,0,true)
  for(const s of sides){
    f.box([0,-b*.55,z*.491*s*2],[w*.80,h*.043,.008],black)
    if(id==='armored'){
      f.plate([0,b*.67,z*.921*s],[w*.92,.091,.057],steel,.025)
      f.plate([a*.921*s,-.024,0],[.07,h*.584,d*.89],iron,.026)
    }
    if(core){
      f.box([0,0,z*.988*s],[w*.68,h*.355,.022],groove)
      for(let j=-2;j<=2;j++)f.box([w*j*.11,0,z*.996*s],[w*.084,h*.102,.024],s<0?lamp:amber)
      f.box([a*.989*s,0,0],[.02,h*.48,d*.73],iron)
      for(let j=-2;j<=2;j++)f.box([a*.996*s,0,d*j*.123],[.02,h*.33,d*.065],groove,[.29,0,0])
    } else if(pack){
      f.box([a*.992*s,0,0],[.012,h*.55,d*.69],black)
      f.box([a*1.001*s,0,0],[.009,h*.17,d*.42],led)
    }
    for(const t of sides) {
      const x=(a-r)*s*.89,z0=(z-r)*t*.88
      f.bolt([x,b*.98,z0],Math.min(.019,r*.43))
      if((cat==='armor'||cat==='frame')&&h>=.25&&f.detail)f.bolt([x,.034,z*.991*t],.014,[t*H,0,0])
    }
  }
  if(pack){
    for(const s of sides){
      f.box([a*.69*s,0,0],[w*.098,h*.975,d*.997],iron)
      f.cyl([a*.47*s,b*.987,z*.44],r*.52,.046,s>0?copper:steel)
    }
    const cells=id==='pack'?6:id==='cell'?3:4
    for(const s of sides)for(let i=0;i<cells;i++){
      const x=w*.56*((i+.5)/cells-.5)
      f.cyl([x,0,s*z*.90],w*.257/cells,h*.75,id==='power'?copper:steel,zero,10)
      f.box([x,b*.236,s*z*.993],[w*.37/cells,.022,.011],id==='power'?amber:led)
    }
    f.cable([[-a*.47,b*.995,z*.44],[-a*.29,b+.022,z*.66],[a*.23,b+.019,z*.59],[a*.47,b*.99,z*.44]],.012,orange)
    f.decal([0,b*.992,-z*.14],w*.55,d*.24,stripe??1)
  }else if(cool||core){
    f.plate([0,b*.976,0],[w*.65,.027,d*.62],black,.032)
    if(cool) {
      for(let i=-5;i<=5;i++)f.box([i*w*.054,b*.992+.017,0],[w*.026,.024,d*.54],steel)
    }else{
      f.plate([0,b*.979+.013,0],[w*.59,.024,d*.5],steel,.028)
      f.decal([0,b*.981+.027,0],w*.54,d*.35,stripe??3)
      for(const s of sides)f.box([a*.71*s,b*.975,0],[w*.048,.009,d*.53],led)
    }
  }else if(cat==='armor') {
    for(const s of sides){
      f.box([a*.64*s,b*.981,0],[w*.046,.004,d*.54],white)
      f.box([a*.55*s,b*.981,0],[w*.023,.004,d*.54],black)
      if(w>.45)f.box([0,0,z*.986*s],[w*.38,h*.19,.01],iron)
    }
    f.decal([0,b*.986,0],w*.43,Math.min(d*.46,w*.155),stripe??(id==='roof'?3:0))
    if(h>=.25&&w>=.5)f.decal([0,0,-z*.997],w*.36,h*.144,6,front)
  }else{
    f.plate([0,b*.963,0],[w*.66,.019,d*.64],iron,.027)
    for(let i=-2;i<=2;i++) {
      f.box([0,b*.975+.009,i*d*.11],[w*.54,.016,d*.07],groove)
      f.box([0,b*.975+.017,i*d*.11],[w*.53,.009,d*.028],steel,[.15,0,0])
    }
  }
  if(stripe!==undefined && !pack && !core && cat!=='armor') f.decal([0,b*.98+.027,0],w*.64,d*.31,stripe)
  if((cat==='frame'||cat==='armor')&&f.detail&&w>.4&&d>.4){
    // Dabs along the lap joint form a small weld bead, embedded in the side.
    for(let i=-7;i<=7;i++)f.box([w*.036*i,-b*.495,z*.983],[w*.034,.014,.016],i%2===0?alloy:steel,[0,0,.28])
  }
}

export function machinePart(p:PartInstance, color:string, detail:boolean, jaw=0) {
  const {type:id}=p, {cat,size}=parts[id]
  const paint: Finish = [p.color||color,p.finish==='metal'?.74:.32,roughness[p.finish??'']??.37]
  const f=new Forge(detail)
  switch(cat){
    case 'armor': if(['armor','panel','plate'].includes(id))fairing(f,p,size,paint);else shell(f,id,cat,size,paint,p.decal);break
    case 'wheel': wheel(f,id,size,paint); break
    case 'track': track(f,size,paint,id); break
    case 'rotor': rotor(f,id,size,paint); break
    case 'weapon': armature(f,id,size,paint,jaw); break
    case 'thrust': turbine(f,id,size,paint); break
    case 'motor': case 'joint': case 'special':
      if(id==='piston') armature(f,id,size,paint,jaw)
      else if(id==='weight'||id==='cooler') shell(f,id,cat,size,paint,p.decal)
      else drive(f,id,size,paint)
      break
    default: shell(f,id,cat,size,paint,p.decal)
  }
  if(p.decal && decalIndex[p.decal]!=null && !jaw && ['wheel','track','rotor','weapon','joint','thrust','motor'].includes(cat)){
    const [w,h,d]=size
    if(cat==='wheel'||cat==='track')for(const s of sides) f.decal([w*.5*s+(cat==='wheel'?.019:.004)*s,0,0],h*.165,h*.066,decalIndex[p.decal],[0,s*H,0])
    else if(id==='horizontal'||id==='turret')f.decal([0,h*.5+.012,0],w*.12,w*.045,decalIndex[p.decal])
    else if(id==='drum'||id==='vertical'||id==='saw')f.decal([w*.5+.013,0,0],h*.18,h*.057,decalIndex[p.decal],[0,H,0])
    else if(id==='hammer'||id==='axe')f.decal([0,h*.407,-d*.35],w*.51,d*.113,decalIndex[p.decal])
    else if(cat==='motor')f.decal([w*.506,0,0],d*.35,d*.115,decalIndex[p.decal],[0,H,0])
  }
  const geo=f.finish()
  // Fit the authored envelope to the catalogue. Leave 1 cm for surface details,
  // apply no offset or normalisation to the two independent gripper pivots.
  if(!jaw){
    geo.computeBoundingBox()
    const {min,max}=geo.boundingBox!
    const shrink=(i:number)=>(Math.min(1,(size[i]*.5+.01)/Math.max(Math.abs(min.getComponent(i)),Math.abs(max.getComponent(i)))))
    geo.scale(shrink(0),shrink(1),shrink(2))
  }
  return geo
}

// Stator, hoses and bearings mount on the frame side of a moving part.
// Their transform follows the parent, never the spin of the moving body.
export function bearing(p:PartInstance,color:string){
  const {size:[w,h,d]}=parts[p.type], rear=d/2
  const f=new Forge(),coat:Finish=[p.color??color,.34,.4]
  if(p.type==='horizontal'){
    f.cyl([0,h*.67,0],.131,.089,iron,zero,16)
    f.plate([0,h*.86,rear*.54],[.264,.123,rear*1.36],black,.066)
    f.plate([0,h*1.069,rear*.548],[.231,.043,rear*1.31],steel,.053)
    f.cyl([0,h*1.172,0],.084,.031,alloy,zero,10)
    f.cyl([0,h*1.212,0],.041,.03,groove,zero,6)
    for(const s of sides){
      f.plate([s*.136,h*.862,rear*.67],[.069,.124,rear*.77],coat,.03,[0,s*.126,0])
      f.cyl([s*.156,h*.83,rear*.28],.025,.349,alloy,face,10)
      f.cable([[s*.107,.24,.026],[s*.121,.301,.261],[s*.204,.298,rear*.792],[s*.246,.171,rear*.99]],.017,s>0?orange:rubber,11)
      f.bolt([s*.077,h*1.152,rear*.74],.021)
      f.bolt([s*.077,h*1.152,rear*.36],.015)
    }
    f.decal([0,h*1.159,rear*.51],.189,.077,6)
  }else{
    for(const s of sides){
      const x=s*(w*.5+.052)
      f.plate([x,0,rear*.43],[.073,h*.47,rear*1.48],steel,.039)
      f.plate([x,.04,rear*.56],[.091,h*.286,rear*1.144],coat,.024)
      f.cyl([x,0,0],h*.191,.149,iron,across,14)
      f.cyl([x,0,0],h*.12,.187,alloy,across,10)
      f.cyl([x,0,0],h*.063,.211,groove,across,6)
      f.bolt([x,h*.238,rear*.77],.021)
    }
  }
  return f.finish()
}
