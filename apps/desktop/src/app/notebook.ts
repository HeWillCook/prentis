import { blankWork, subject, type Entry, type Subject, type StudyThread } from '../contracts'
import { changeMain, mainThread } from './guidance'

function reference(thread: StudyThread,index:number){
 const item=thread.entries[index]
 if(!item)return
 const demo=item.help?.action.kind==='demonstrate'?item.help.action.tool:undefined
 const source=demo||item.tool?item:thread.entries[item.boardAt??item.help?.at??-1]
 const tool=demo??source?.tool
 if(!tool||!source)return item.insight||item.walkthrough?{source:item,tool:undefined,work:blankWork}:undefined
 const {value,node,params,sample,tail,index:step}=source.work
 // Never bring the answer, reveal state or intermediate reasoning into a reference copy.
 const position=source===item?{value,node,params,sample,tail,index:step}:item.position
 return {source,tool,work:{...blankWork,...position}}
}

function topicNameMap(data:Subject){
 return new Map<string,string>([
  ...(data.journey?.steps.map(s=>[s.id,s.topic] as const)??[]),
  ...(data.journey?.archived.map(s=>[s.id,s.name] as const)??[]),
 ])
}

/** The topic of the lesson in front of the learner, as a name, or undefined if it has none. */
export function currentLessonTopic(data:Subject):string|undefined{
 const thread=data.threads.find(t=>t.id===data.active)
 const id=thread?.entries[thread.current]?.topicId
 if(!id)return undefined
 const name=topicNameMap(data).get(id)??(data.topics.includes(id)?id:undefined)
 return name?.trim()||undefined
}

export function notebookPages(data:Subject){
 const topicNames=topicNameMap(data)
 return data.threads.flatMap((thread,ti)=>thread.entries.flatMap((item,index)=>{
  if(item.continuation||(!item.walkthrough&&!item.insight && (item.checkIn || (!item.tool&&!item.help&&item.boardAt===undefined))))return []
  const model=reference(thread,index)
  const title=item.insight?.title??item.walkthrough?.title??item.tool?.title??item.help?.action.label??model?.tool?.title??thread.name
  const tool=item.tool
  const body=item.insight?.body??item.walkthrough?.steps.map(s=>s.how+'\n\n'+s.why).join('\n\n')??(item.origin!=='local'?item.text:
    tool?.kind==='canvas'?tool.blocks.filter(b=>b.kind==='note').map(b=>b.text).join('\n\n'):
    tool?.kind==='beat'?tool.stages.map(s=>s.label).join(' · '):
    tool?.kind==='diagram'?tool.nodes.join(' → '):
    tool?.kind==='steps'||tool?.kind==='cards'?(tool.kind==='steps'?tool.steps:tool.cards)[item.work.index]?.ask??item.text:
    tool?.kind==='quiz'?tool.choices?.join(' · ')??'Practice question':item.text)
  const topic=(item.topicId&&(topicNames.get(item.topicId)??(data.topics.includes(item.topicId)?item.topicId:undefined)))||(thread.name!==data.name?thread.name:'General')
  const curated=!!(item.insight||item.walkthrough||item.annotation?.trim()||item.tool?.kind==='canvas'||item.tool?.kind==='beat'||item.help?.action.kind==='demonstrate')
  return [{ti,index,title,body,topic,curated,annotation:item.annotation,available:!!model,tool:model?.tool,work:model?.work}]
 }))
}

function park(thread:StudyThread){
 return thread.entries.map((e,i)=>i===thread.current&&thread.returnTo ? {...e,savedQuestion:thread.draft,savedDirection:thread.nextDraft}:e)
}

// One scratch copy per reference. Returning never copies work back into the original.
export function continueBoard(data:Subject,ti:number,index:number,scroll=0){
 const thread=mainThread(data), from=data.threads[ti]
 if(!from||from.entries[index]?.continuation)return data
 const model=reference(from,index)
 if(!model)return data
 const {source,tool,work}=model
 const continuation=from.id+':'+index
 const entries=park(thread)
 let current=entries.findIndex(e=>e.continuation===continuation)
 if(current<0){
  if(entries.length>=500)return data
  const copy:Entry={question:'',text:from.entries[index]!.insight?.body??from.entries[index]!.text,origin:'local',walkthrough:from.entries[index]!.walkthrough,insight:!tool?source.insight??{title:source.walkthrough!.title,body:source.text.slice(0,2400)}:undefined,continuation,tool,work,
    topicId:source.topicId,refs:source.refs,library:source.library,sourceIds:source.sourceIds??source.help?.sourceIds}
  current=entries.push(copy)-1
 }
 const {current:original,activeHelp,draft,nextDraft}=thread
 const changed=changeMain(data,{entries,current,draft:entries[current]!.savedQuestion??'',nextDraft:entries[current]!.savedDirection,activeHelp:undefined,
   returnTo:thread.returnTo??{current:original,activeHelp,draft,nextDraft,scroll}})
 // An externally revised activity may no longer accept a position from its previous version.
 return subject.safeParse(changed).success?changed:data
}
export function returnToWork(data:Subject){
 const thread=mainThread(data)
 if(!thread.returnTo)return data
 const {current,activeHelp,draft,nextDraft}=thread.returnTo
 return changeMain(data,{entries:park(thread),current,activeHelp,draft,nextDraft,returnTo:undefined})
}

