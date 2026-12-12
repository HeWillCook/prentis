import {useId,useRef,type PointerEvent} from 'react'
import type {Canvas,Formula} from '../contracts'
import {calculate} from '../teaching-tools'
import {Illustration} from './Illustration'
import {MathText} from './MathText'

type SketchBlock=Extract<Canvas['blocks'][number],{kind:'sketch'}>
type Handle={value:number,x:number,y:number}
type Props={block:SketchBlock;value:number;identity:string;ask?:(text:string)=>void;highlighted?:number;control:Canvas['control'];change?:(value:number)=>void}

export function Sketch({block,value,identity,ask,control,change,highlighted}:Props){
 const arrow=useId()
 const drag=useRef<{start:DOMPoint,dx:number,dy:number,points:Handle[]}|undefined>(undefined)
 const count=Math.round((control.max-control.min)/control.step)
 const local=(event:PointerEvent<SVGGElement>)=>{
  const transform=event.currentTarget.getScreenCTM()
  if(transform)return new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse())
 }
 // Project onto reachable positions only. The range input is the keyboard
 // equivalent and is always available, including for dense functions.
 function begin(event:PointerEvent<SVGGElement>,m:SketchBlock['marks'][number],x:number,y:number){
  const start=local(event)
  if(!start||event.button!==0)return
  const points:Handle[]=[]
  for(let i=0;i<=count;i++){
    const t=i===count?control.max:+(control.min+i*control.step).toFixed(10)
    const px=coord(m.x,t),py=coord(m.y,t)
    if(Number.isFinite(px)&&Number.isFinite(py))points.push({x:px,y:py,value:t})
  }
  drag.current={start,dx:x,dy:y,points}
  event.currentTarget.setPointerCapture(event.pointerId)
 }
 function move(event:PointerEvent<SVGGElement>){
  if(!drag.current||!event.currentTarget.hasPointerCapture(event.pointerId))return
  const p=local(event)
  if(!p)return
  const {start,dx,dy,points}=drag.current
  const distance=(q:Handle)=>Math.hypot(p.x-start.x+dx-q.x,p.y-start.y+dy-q.y)
  const best=points.reduce((a,b)=>distance(a)<=distance(b)?a:b)
  if(best.value!==value)change?.(best.value)
 }
 let movable=false
 const labels=new Set<string>()
 const positions:string[]=[]
 const placed:{l:number;r:number;t:number;b:number}[]=[]
 const placeLabel=(x:number,rawY:number,text:string,belowY:number)=>{
  const width=Math.min(220,Math.max(36,text.length*8.5))
  const anchor=x<90?'start':x>390?'end':'middle'
  const l=anchor==='start'?x:anchor==='end'?x-width:x-width/2
  const r=l+width
  const overlaps=(y:number)=>placed.some(p=>l<p.r+4&&r>p.l-4&&y-15<p.b+2&&y+3>p.t-2)
  let y=Math.max(16,Math.min(250,rawY))
  if(overlaps(y)){
   const candidates=[belowY,y-20,y+20,y-40,y+40,y+60,y-60].map(n=>Math.max(16,Math.min(250,n)))
   const clear=candidates.find(c=>!overlaps(c))
   if(clear!==undefined)y=clear
  }
  placed.push({l,r,t:y-15,b:y+3})
  return {y,anchor} as const
 }
 const coord=(v:number|Formula,t=value)=>typeof v==='number'?v:calculate(v,t)??NaN
 const marks=block.marks.map((mark,i)=>{
  const color='var(--'+(mark.color==='gold'?'ochre':mark.color??'ink')+')'
  const x=coord(mark.x),y=coord(mark.y)
  const a=mark.kind==='dot'?coord(mark.radius??7):mark.kind==='ring'?coord(mark.radius):mark.kind==='box'?coord(mark.width):mark.kind==='text'?0:coord(mark.toX)
  const b=mark.kind==='dot'||mark.kind==='ring'?a:mark.kind==='box'?coord(mark.height):mark.kind==='text'?0:coord(mark.toY)
  const cx=mark.kind==='quad'?coord(mark.cx):0
  const cy=mark.kind==='quad'?coord(mark.cy):0
  if(![x,y,a,b,cx,cy].every(n=>Math.abs(n)<=10000)||((mark.kind==='dot'||mark.kind==='ring'||mark.kind==='box')&&Math.min(a,b)<0))return null
  if(mark.label){
   if(mark.kind!=='text')labels.add(mark.label)
   const point=(x:number,y:number)=>'('+ +x.toFixed(2)+', '+ +y.toFixed(2)+')'
   positions.push(mark.label+' '+point(x,y)+(
    mark.kind==='dot'||mark.kind==='ring'?' radius '+ +a.toFixed(2):
    mark.kind==='box'?' size '+point(a,b):
    mark.kind==='text'?'':
    mark.kind==='quad'?' via '+point(cx,cy)+' to '+point(a,b):
    ' to '+point(a,b)))
  }
  const handle=mark.kind!=='text'&&!!change&&count<=256&&[mark.x,mark.y].some(v=>Array.isArray(v)&&v.includes('t'))
  if(handle)movable=true
  const rawLabelY=mark.kind==='text'?y:mark.kind==='ring'?Math.max(16,y-a-10):Math.max(16,y-12)
  const belowY=mark.kind==='ring'?y+a+20:mark.kind==='box'?y+b+18:y+24
  const labelPos=mark.label?placeLabel(x,rawLabelY,mark.label,belowY):undefined
  return <g key={i} className={handle?'move-mark':undefined}
    onPointerDown={handle?e=>begin(e,mark,x,y):undefined} onPointerMove={handle?move:undefined}
    onLostPointerCapture={()=>{drag.current=undefined}}
    stroke={color} fill={color} strokeWidth="2.3" strokeLinejoin="round">
   {highlighted===i+1&&<circle data-pointed="" cx={x} cy={y} r={mark.kind==='dot'||mark.kind==='ring'?a+9:18} stroke="var(--ochre)" strokeDasharray="5 4" fill="none"/>}
   {handle&&<circle cx={x} cy={y} r="21" stroke="none" fillOpacity=".08"/>}
   {mark.kind==='dot'?<circle cx={x} cy={y} r={a} fillOpacity=".72"/>:
    mark.kind==='ring'?<circle cx={x} cy={y} r={a} fillOpacity=".08" strokeDasharray="6 4"/>:
    mark.kind==='box'?<rect x={x} y={y} width={a} height={b} rx={4} fillOpacity=".2"/>:
    mark.kind==='quad'?<>
     {handle&&<path d={`M${x} ${y}Q${cx} ${cy} ${a} ${b}`} fill="none" strokeWidth="20" strokeOpacity="0"/>}
     <path d={`M${x} ${y}Q${cx} ${cy} ${a} ${b}`} fill="none"/>
    </>:
    mark.kind==='text'?null:
    <>
    {handle&&<line x1={x} y1={y} x2={a} y2={b} strokeWidth="20" strokeOpacity="0"/>}
    <line x1={x} y1={y} x2={a} y2={b} markerEnd={mark.kind==='arrow'?'url(#'+arrow+i+')':undefined}/>
    </>}
   {mark.label&&labelPos&&<text x={x} y={labelPos.y} stroke="var(--canvas)" paintOrder="stroke" strokeWidth="4"
    textAnchor={labelPos.anchor} fontSize={mark.kind==='text'?'15':'16'} fontWeight="550">{mark.label}</text>}
  </g>
 })
 if(marks.includes(null))return <p role="status">The drawing is undefined here. Try another setting.</p>
 return <div className="drawing-sheet sketch">
  <Illustration identity={identity} label={block.label} viewBox="0 0 480 260">
   <defs>{block.marks.map((m,i)=>m.kind==='arrow'&&<marker key={i} id={arrow+i} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3 0 6Z" fill={'var(--'+(m.color==='gold'?'ochre':m.color??'ink')+')'}/></marker>)}</defs>
   <g data-wash="">{marks}</g>
  </Illustration>
  <small><MathText>{block.label}</MathText>{movable?" · Drag a moving part or use the slider":""}</small>
  {ask&&<div className="parts">{[...labels].map(label=><button key={label} onClick={()=>ask('Explain “'+label+'” in '+block.label+'.')}><MathText>{label}</MathText></button>)}</div>}
  {positions.length>0&&<details><summary>Drawing details</summary>{positions.join(' · ')}</details>}
 </div>
}
