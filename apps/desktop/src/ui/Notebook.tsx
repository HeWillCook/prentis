import { useState } from 'react'
import { ArrowUpRight, PencilLine, Search } from 'lucide-react'
import { notebookPages } from '../app'
import type { Subject } from '../contracts'
import { MathText } from './MathText'
import { StaticDrawing } from './Illustration'
import { CanvasView } from './CanvasView'
import { Modal } from './StudySetup'

type Page=ReturnType<typeof notebookPages>[number]

function Reference({item,open,write,disabled}:{item:Page;open:()=>void;write:(body:string)=>void;disabled:boolean}){
 const [editing,setEditing]=useState(false)
 const {tool,work}=item
 const value=tool?.kind==='canvas'?work?.value??tool.control.start:undefined
 return <section className="reference">
  <h4><MathText>{item.title}</MathText></h4>
  <MathText>{item.body}</MathText>
  {tool?.kind==='canvas'&&<button disabled={disabled} title="Reopen drawing" aria-label={"Reopen "+item.title} className="snapshot" onClick={open}>
   <span><MathText>{tool.control.label}</MathText> · {value}</span>
   <StaticDrawing value>
    <CanvasView identity={'book:'+item.ti+':'+item.index} tool={tool} value={value!} change={()=>{}} preview/>
   </StaticDrawing>
  </button>}
  {editing?<textarea aria-label="Personal note" maxLength={4000} autoFocus placeholder="Add a note with Markdown or $math$…" value={item.annotation??''} onChange={e=>write(e.target.value)}/>:null}
  {item.annotation&&<div className="personal-note"><MathText>{item.annotation}</MathText></div>}
  <div className="study-line">
   <button onClick={()=>setEditing(!editing)}><PencilLine/>{editing?'Done':item.annotation?'Edit note':'Add a note'}</button>
   {item.available&&<button disabled={disabled} className="outline" onClick={open}>Continue here <ArrowUpRight/></button>}
  </div>
 </section>
}
export function Notebook({data,close,open,write,busy}:{data:Subject;close:()=>void;open:(ti:number,i:number)=>void;write:(ti:number,i:number,value:string)=>void;busy:boolean}){
 const [query,search]=useState('')
 const [showAll,setShowAll]=useState(false)
 const pages=notebookPages(data)
 const hasCurated=pages.some(p=>p.curated)
 const hasExtra=hasCurated&&pages.some(p=>!p.curated)
 const q=query.trim().toLowerCase()
 const visible=pages.filter(p=>(showAll||!hasCurated||p.curated||!!q)&&[p.topic,p.title,p.body,p.annotation,p.tool?.title].join(' ').toLowerCase().includes(q))
 const groups:Array<{topic:string;items:Page[]}>=[]
 for(const page of visible){
  const existing=groups.find(g=>g.topic===page.topic)
  if(existing)existing.items.push(page)
  else groups.push({topic:page.topic,items:[page]})
 }
 return <Modal title="Notebook" close={close}>
  <div className="notebook">
   <div className="book-bar">
    <div className="book-search"><Search/><input type="search" required placeholder="Find an idea or example" aria-label="Search notebook" value={query} onChange={e=>search(e.target.value)}/></div>
    {hasExtra&&<div className="book-filter" role="group" aria-label="Notebook filter">
     <button type="button" aria-pressed={!showAll} onClick={()=>setShowAll(false)}>Study guide</button>
     <button type="button" aria-pressed={showAll} onClick={()=>setShowAll(true)}>All activities</button>
    </div>}
   </div>
   {busy&&<small>Finish or stop the current reply to continue from a drawing.</small>}
   {!groups.length&&<p>{pages.length?'No matching ideas.':'Your first example and explanations will appear here.'}</p>}
   {groups.map(group=><div className="book-topic" key={group.topic}>
    <h3><MathText>{group.topic}</MathText></h3>
    {group.items.map(p=><Reference item={p} key={p.ti+':'+p.index} disabled={busy} open={()=>open(p.ti,p.index)} write={text=>write(p.ti,p.index,text)}/>)}
   </div>)}
  </div>
 </Modal>
}
