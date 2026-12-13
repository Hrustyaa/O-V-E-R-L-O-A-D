import {useState} from 'react'
import {Wrench,RotateCcw,Clapperboard,Play,Activity,ChevronsRight} from 'lucide-react'
import type {Recording} from '../replay'
import {arenas,parts} from '../content'
import {useText,useGame,Emblem,format,Go} from './Common'
import {useProfile,repairCost,repair} from '../workshop/profile'
import {DamageMap} from './Match'
import {challenges} from '../sim/challenges'
const reasons:Record<string,[string,string]>={core:['Ядро разрушено','Core destroyed'],ring:['Вылет','Ring out'],surrender:['Сдача','Surrender'],immobile:['Нет тяги','Immobile'],impact:['Удар','Impact'],contact:['Контакт','Contact'],heat:['Нагрев','Heat'],wear:['Трение','Friction'],crush:['Сдавливание','Compression'],detach:['Отрыв','Detached']}
interface Props{record:Recording,reward:number,back:()=>void,again:()=>void,garage:()=>void,watch:(kill:boolean)=>void,next?:()=>void,career:boolean}
export function Results({record,reward,back,again,garage,watch,next,career}:Props){
 const g=useGame(),t=useText(),p=useProfile(),[damage,details]=useState(false)
 const {frames,config:c,player}=record,f=frames.at(-1)!,me=f.robots[player],bp=c.robots[player]
 const events=frames.flatMap(f=>f.events).filter(e=>e.robot===player)
 const cost=repairCost(p,bp)
 const training=['lab','sandbox'].includes(c.mode)
 const task=c.challenge&&challenges[c.challenge-1]
 const title=training?t('Заезд завершён','Run complete'):f.winner===player?task?t('Зачёт','Passed'):t('Победа','Victory'):task?t('Эксперимент','Experiment'):f.winner<0?t('Ничья','Draw'):t('Поражение','Defeat')
 return <div className="results">
 <div className="stack pane">
 <small>{arenas[c.arena].variant} · {format(f.tick/60)}</small>
 <h1>{damage?t('Повреждения','Damage'):title}</h1>
 {me.out&&<p>{t(...reasons[me.out])}</p>}
 {damage?<><DamageMap record={record}/>
 {me.parts.filter(x=>x.detached||x.hp<.999||x.function<.999).map(x=>{
  const instance=bp.parts.find(k=>k.id===x.id)!
  return <div key={x.id} className="row">{x.id} · {parts[instance.type][g.options.lang]} <b>{x.detached?'×':Math.round(100*x.hp)+'%'}</b></div>
 })}
 {events.length===0&&<p>{t('Удары не зафиксированы','No impacts recorded')}</p>}
 {events.slice().reverse().slice(0,60).map(e=><small key={e.id}>{format(e.tick/60)} · {e.part} · {reasons[e.kind]?t(...reasons[e.kind]):e.kind} · {e.impulse.toFixed()} N·s</small>)}</>:<>
 {f.robots.map((r,i)=>({r,i})).sort((a,b)=>Number(b.i===f.winner)-Number(a.i===f.winner)||b.r.score-a.r.score).map(({r,i})=><div className={'seed '+(i===player?'hot':'')} key={i}><Emblem n={i}/>{c.robots[i].name} <b>{r.score.toFixed()}</b></div>)}
 {task&&<><h3>{task[g.options.lang]}</h3><b>{g.experiment?.progress}</b><p>{t(...task.hint)}</p></>}
 <div className="row">{t('Пиковый удар','Peak impulse')}<b>{events.reduce((n,e)=>Math.max(n,e.impulse),0).toFixed()} N·s</b></div>
 <div className="row">{t('Потеряно деталей','Parts lost')}<b>{me.parts.filter(x=>x.detached).length}</b></div>
 {reward>0&&<h2 className="orange">+{reward} CR</h2>}
 </>}
 {career&&cost>0&&<button className="btn" onClick={()=>repair()} disabled={p.credits<cost}><Wrench/>{t('Ремонт','Repair')} · {cost} CR</button>}
 </div>
 <div className="resultBtns actions">
 <button className="btn" onClick={back}>{t('Меню','Menu')}</button>
 <button className="btn" onClick={garage}>{t('Гараж','Garage')}</button>
 <button className="btn" onClick={()=>details(!damage)}><Activity/>{damage?t('Итоги','Results'):t('Урон','Damage')}</button>
 <button className="btn" onClick={()=>watch(false)}><Clapperboard/>{t('Повтор','Replay')}</button>
 <button className="btn" onClick={()=>watch(true)}><Play/>Kill Cam</button>
 {next?<Go action={next}>{task?t('Задания','Challenges'):c.mode==='tournament'?t('Сетка','Bracket'):t('Дальше','Next')}<ChevronsRight/></Go>:<button className="btn hot" onClick={again}><RotateCcw/>{t('Ещё раз','Rematch')}</button>}
 </div></div>
}
