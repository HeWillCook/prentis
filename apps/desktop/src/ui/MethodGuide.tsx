import { ArrowLeft, ArrowRight, BookOpen, Check, MessageCircleQuestion, RotateCcw } from 'lucide-react'
import type { Entry } from '../contracts'
import { MathText } from './MathText'

type Props={
 method?:Entry
 retry:boolean
 busy:boolean
 shareable:boolean
 provider:string
 hasExercise?:boolean
 ask?:(text:string)=>void
 request:()=>void
 update:(part:number,closed:boolean)=>void
 held?:{part:number;step?:number}
 showHeld?:(part:number)=>void
 // On a desk card, the last part closes the card: finishing an explanation is not a request for practice.
 close?:()=>void
}

export function MethodGuide({method,retry,busy,shareable,provider,hasExercise=true,ask,request,update,held,showHeld,close}:Props){
 const steps=method?.walkthrough?.steps
 const index=Math.min(method?.methodPart??0,(steps?.length??1)-1)
 const part=steps?.[index]
 if(!method||!steps||method.methodClosed){
  if(!hasExercise&&!steps)return null
  return <div className="method-switch">
   {retry&&<small>Let’s stay with this step. Try again or work through the method.</small>}
   <button type="button" disabled={!method&&(busy||!shareable)} onClick={()=>method?update(0,false):request()}>
    <BookOpen/>Walk me through it
   </button>
   {!method&&!shareable&&<small>This activity is outside your sharing selection.</small>}
  </div>
 }
 return <section aria-label="Method walkthrough" className="walkthrough">
  {/* The step announces itself whole, as before line focus existed. data-reading-live lets
      line focus still treat its prose as reading, where other live regions are status text. */}
  {part&&<div aria-live="polite" data-reading-live="">
   <div className="method-head">
    <small>Method · {index+1} of {steps.length}</small>
    {steps.length>1&&<div className="method-trail" role="navigation" aria-label="Walkthrough parts">
     {steps.map((_,i)=><button key={i} type="button" aria-label={'Part '+(i+1)} aria-current={i===index?'step':undefined}
      onClick={()=>update(i,false)}>{i+1}</button>)}
    </div>}
   </div>
   <h3><MathText>{method.walkthrough!.title}</MathText></h3>
   {part.held&&held?.part===index?<div className="method-held">
    <p>Hidden: this part would give away {held.step?'step '+held.step:'an answer you haven’t reached'}.</p>
    {showHeld&&<button type="button" className="suggestion" onClick={()=>showHeld(index)}>Show anyway</button>}
   </div>:<>
    <div className="method-how"><MathText>{part.how}</MathText></div>
    <div className="method-why"><strong>Why this works</strong> <MathText>{part.why}</MathText></div>
   </>}
  </div>}
  <div className="method-actions">
   {index>0&&<button type="button" onClick={()=>update(index-1,false)}><ArrowLeft/>Previous part</button>}
   {index+1<steps.length?<button type="button" className="primary" onClick={()=>update(index+1,false)}>Next part<ArrowRight/></button>:
    !hasExercise&&close?<button type="button" className="primary" onClick={close}><Check/>Done</button>:
    index>0&&<button type="button" onClick={()=>update(0,false)}><RotateCcw/>Start over</button>}
   {ask&&<button type="button" className="suggestion" onClick={()=>ask('About “'+method.walkthrough!.title+'” (part '+(index+1)+'): ')}>
    <MessageCircleQuestion/>Ask about this part
   </button>}
   {hasExercise&&<button type="button" className="outline" onClick={()=>update(index,true)}>Try it myself</button>}
  </div>
 </section>
}
