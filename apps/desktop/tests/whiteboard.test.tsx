import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { changeMain, finishLesson, lessonContext, localEntry, mainThread, newSubject, parseLesson, starter, impulse, continueBoard, returnToWork } from '../src/app'
import { activity, subject, type StudioPort, type Subject } from '../src/contracts'
import { Shell } from '../src/ui/Shell'
import { MathText } from '../src/ui/MathText'
import { fullPrompt as lessonPrompt } from './prompt'

const drawing = {
 kind:'canvas',version:1,title:'Where does the shadow end?',
 control:{label:'Hour',min:0,max:4,start:1,step:1},
 blocks:[{kind:'sketch',label:'Moving shadow',marks:[
  {kind:'line',x:80,y:200,toX:[80,'t',60,'*','+'],toY:200,color:'mint'},
  {kind:'dot',x:[80,'t',60,'*','+'],y:200,label:'Tip',color:'gold'}
 ]}],stops:[{at:3,cue:'Compare the tip to its starting point.',target:1,mark:2,notice:'The tip is farther to the right.'}]
}
test('a new subject can use a moving illustration, named points and a local demonstration',()=>{
 const tool=activity.parse(drawing)
 const data=changeMain(newSubject('one','Science'),{entries:[localEntry(tool)]})
 expect(JSON.parse(lessonContext(data,1).focus).targets).toContain(1)
 const block=drawing.blocks[0]!
 for(const invalid of [{...drawing,code:'x'},{...drawing,stops:[{at:1,cue:'X',target:1,mark:3}]},{...drawing,stops:[{at:9,cue:'Invalid'}]},
  {...drawing,blocks:[{...block,marks:[{kind:'dot',x:['untrusted'],y:5}]}]},
  {...drawing,stops:[{at:2,cue:'Invalid',target:99}]}]){
  expect(parseLesson(JSON.stringify({text:'Fallback',tool:invalid}),true)).toEqual({text:'Fallback',visualUnavailable:true})
 }
})
test('a notebook continuation survives saving and cannot replace or transmit the original draft',()=>{
 const data=changeMain(newSubject('one','Science'),{entries:[localEntry(impulse),localEntry(starter(true)[0])],current:1,draft:'private pending question'})
 mainThread(data).entries[1]!.work={index:1,shown:false,input:'private result'}
 const review=continueBoard(data,0,0)
 expect(mainThread(review).draft).toBe('')
 const sent=changeMain(review,{draft:'Why?'})
 const share={...lessonContext(sent,2),refs:[],id:'one',install:'local' as const,model:'gemini-4-neon-medium' as const,revision:1}
 expect(JSON.stringify(share)).not.toContain('private')
 const next=finishLesson(sent,sent,parseLesson(JSON.stringify({text:'Area matters.',insight:{title:'Impulse',body:'$J=F t$'}})),share)
 const restored=mainThread(returnToWork(subject.parse(JSON.parse(JSON.stringify(next)))))
 expect(restored.current).toBe(1)
 expect(restored.entries[1]!.work.input).toBe('private result')
 expect(restored.draft).toBe('private pending question')
 expect(restored.entries.at(-1)?.insight?.title).toBe('Impulse')
})
test('math and Markdown are typeset without interpreting raw HTML',()=>{
 const {container}=render(<MathText>{'**Area** and \\(\\frac{1}{2}\\) <img src="x">'}</MathText>)
 expect(container.querySelector('strong')).toHaveTextContent('Area')
 expect(container.querySelector('.katex')).toBeTruthy()
 expect(container.querySelector('img')).toBeNull()
})
test('use a teacher-built drawing and return from an earlier notebook page with math and composer intact',async()=>{
 const user=userEvent.setup()
 let data=changeMain(newSubject('one','Science'),{entries:[localEntry(impulse),localEntry(starter(true)[0])],current:1})
 const teach=vi.fn(async()=>JSON.stringify({text:'Move the tip.',tool:drawing,insight:{title:'Shadow length',body:'Watch the **tip**.'}}))
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
 findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach,setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 const click=async(name:string|RegExp)=>user.click(await screen.findByRole('button',{name}))
 await click('Science')
 const field=screen.getByLabelText('Your reasoning')
 await user.type(field,'1/2')
 expect(document.querySelector('.math-entry .mfrac')).toBeTruthy()
 await user.type(screen.getByLabelText('Ask the teacher'),'keep this draft')
 await click('Library')
 await click('History')
 await screen.findByRole('heading',{name:'Library'},{timeout:3000})
 expect(screen.queryByText('keep this draft')).toBeNull()
 await user.click((await screen.findAllByRole('button',{name:/Continue here/}))[0]!)
 expect(screen.getByLabelText('Ask the teacher')).toHaveValue('')
 await user.type(screen.getByLabelText('Ask the teacher'),'Explain shadows{Enter}')
 await screen.findByRole('group',{name:/Moving shadow/})
 await click(/Compare the tip/)
 expect(screen.getByLabelText('Hour')).toHaveValue('3')
 expect(screen.getByText('The tip is farther to the right.')).toBeVisible()
 expect(document.querySelector('[data-pointed]')).toBeTruthy()
 await click('Return to my work')
 expect(screen.getByLabelText('Your reasoning')).toHaveValue('1/2')
 expect(screen.getByLabelText('Ask the teacher')).toHaveValue('keep this draft')
 await waitFor(()=>expect(mainThread(data).draft).toBe('keep this draft'))
 expect(teach).toHaveBeenCalledTimes(1)
})

test('powers can be checked immediately but ambiguous work still needs a teacher',async()=>{
 const {localCheck}=await import('../src/teaching-tools')
 const {blankWork}=await import('../src/contracts')
 const quiz=activity.parse({kind:'quiz',title:'Eight',answer:'8',why:'Cube two.'})
 const check=(input:string)=>localCheck(quiz,{...blankWork,input})
 expect(check('2^3')?.matches).toBe(true)
 expect(check('2^{2}')?.matches).toBe(false)
 for(const input of ['-2^2','1/0','0^0','2^3^2','exp(x)','1/2^3 + 1'])expect(check(input)).toBeUndefined()
})

test('reopening a conceptual note uses its content and excludes personal additions and the parked answer',async()=>{
 const {notebookPages,addReply}=await import('../src/app')
 const initial=newSubject('one','History')
 const discussion=addReply(initial,{text:'What would you like to learn?'},[])
 const concept=addReply(discussion,{text:'The courier changes.',insight:{title:'Relay',body:'New horses keep a message moving.'}},[])
 mainThread(concept).entries.at(-1)!.annotation='private addition'
 const data=changeMain(concept,{entries:[...mainThread(concept).entries,localEntry(impulse)],current:3,draft:'private draft'})
 expect(notebookPages(data).map(p=>p.title)).toEqual(['Relay',impulse.title])
 const next=continueBoard(data,0,2)
 const {focus}=lessonContext(next,4)
 expect(focus).toContain('New horses')
 expect(focus).not.toContain('private')
 expect(mainThread(returnToWork(next)).current).toBe(3)
})

const walkthrough={title:'Why use an integrating factor?',steps:[
 {how:'Look for a product derivative.',why:'It combines two terms into one derivative.'},
 {how:'Match the coefficient.',why:'The product rule gives one term for each factor.'}
]}
test('a walkthrough is a question and protects the live exercise even if a replacement is offered',async()=>{
 const user=userEvent.setup()
 let data=changeMain(newSubject('one','Calculus'),{entries:[localEntry(starter(true)[0])],draft:'private question'})
 const teach=vi.fn<StudioPort['teach']>(async()=>JSON.stringify({text:'Here is how it works.',walkthrough,tool:impulse}))
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
 findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach,setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 const click=async(name:string|RegExp)=>user.click(await screen.findByRole('button',{name}))
 await click('Calculus')
 await user.type(screen.getByLabelText('Your reasoning'),'private attempt')
 await click('Walk me through it')
 await screen.findByText(walkthrough.steps[0]!.why)
 expect(JSON.stringify(teach.mock.calls)).not.toContain('private')
 expect(mainThread(data).entries.at(-1)?.checkIn).toBeUndefined()
 // Walkthrough opens in its own independent tile while keeping the problem tile and private draft intact
 expect(document.querySelector('[data-tile-kind="walkthrough"] .walkthrough')).toBeTruthy()
 expect(screen.getByLabelText('Your reasoning')).toHaveValue('private attempt')
 await click('Next part')
 await screen.findByText(walkthrough.steps[1]!.why)
 await click('Close ' + walkthrough.title)
 expect(screen.getByLabelText('Your reasoning')).toHaveValue('private attempt')
 expect(screen.getByLabelText('Ask the teacher')).toHaveValue('private question')
 expect(teach).toHaveBeenCalledOnce()
})
test('a missed step survives a restart and prevents automatic replacement until revisited',async()=>{
 const {checkpoint,addReply}=await import('../src/app')
 const item=localEntry(impulse)
 item.work={...item.work,input:'5'}
 const data=changeMain(newSubject('one','Physics'),{entries:[item]})
 const check=checkpoint(impulse,item.work,'exercise')
 const share={...lessonContext(data,1),...check,refs:[],id:'one',install:'local' as const,model:'gemini-4-neon-medium' as const,revision:1}
 const retry=subject.parse(finishLesson(data,data,{text:'Check area',move:'continue'},share))
 expect(JSON.parse(lessonContext(retry,2).focus).revisit).toBe(1)
 const extended=addReply(retry,{text:'Next topic',tool:starter(true)[1]},[])
 expect(mainThread(extended).current).toBe(0)
 const item2=mainThread(extended).entries[0]!
 item2.work={...item2.work,input:'20'}
 const passed=finishLesson(extended,extended,{text:'It balances.',move:'continue'},{...share,...checkpoint(impulse,item2.work,'exercise')})
 expect(JSON.parse(lessonContext(passed,4).focus).revisit).toBeUndefined()
})

test('canvas supports overlaid comparison curves, powers/logs, and curved/ring/text sketch marks',async()=>{
 const {calculate}=await import('../src/teaching-tools')
 expect(calculate([2,3,'^'],0)).toBe(8)
 expect(calculate([Math.E,'ln'],0)).toBeCloseTo(1,6)
 expect(calculate([-1,'ln'],0)).toBeUndefined()
 const linearization=activity.parse({
  kind:'canvas',version:1,title:'Why a tangent line matches near the point',
  control:{label:'Distance x',min:-1,max:1,start:0.2,step:0.1},
  blocks:[
   {kind:'curve',label:'sin(x)',x:[-1.5,1.5],y:[-1.5,1.5],formula:['x','sin'],probe:true,
    compare:{label:'Linear approximation x',formula:['x']}},
   {kind:'sketch',label:'Neighborhood around the critical point',marks:[
    {kind:'ring',x:240,y:130,radius:46,color:'gold',label:'Local region'},
    {kind:'quad',x:120,y:200,cx:240,cy:70,toX:360,toY:140,color:'mint',label:'Nonlinear path'},
    {kind:'arrow',x:180,y:150,toX:[240,'t',60,'*','+'],toY:110,color:'clay',label:'Tangent'},
    {kind:'text',x:240,y:40,label:'Zoom near (0, 0)',color:'ink'}
   ]}
  ]
 })
 expect(linearization.kind).toBe('canvas')
 expect(parseLesson(JSON.stringify({text:'Bad ring',tool:{...linearization,blocks:[{kind:'sketch',label:'Bad',marks:[{kind:'ring',x:10,y:10}]}]}}),true)).toEqual({text:'Bad ring',visualUnavailable:true})
 expect(parseLesson(JSON.stringify({text:'Bad compare',tool:{...linearization,blocks:[{kind:'curve',label:'f',x:[0,1],y:[0,1],formula:['x'],compare:{label:'',formula:['x']}}]}}),true)).toEqual({text:'Bad compare',visualUnavailable:true})
 const user=userEvent.setup()
 let data=changeMain(newSubject('one','ODE'),{entries:[localEntry(linearization)]})
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach:async()=>'{}',setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'ODE'}))
 expect(screen.getByText(/Linear approximation x/)).toBeVisible()
 expect(screen.getByRole('img',{name:/Neighborhood around the critical point/})).toBeVisible()
 expect(screen.getAllByText('Local region').find((node) => node.getAttribute('aria-hidden') !== 'true')).toBeVisible()
})

test('a conceptual question can open a standalone walkthrough, let the learner ask about any part, and share that exact part',async()=>{
 const user=userEvent.setup()
 let data=newSubject('one','Differential Equations')
 const reply={
  text:'Let’s take the Jacobian one piece at a time instead of all at once.',
  walkthrough:{
   title:'Why the Jacobian works near a critical point',
   steps:[
    {how:'We are not solving for exact formulas $x(t), y(t)$; we want the local straight-line behavior near $(x_0,y_0)$.',why:'Most nonlinear systems have no closed-form solution, but nearby trajectories still behave like a linear system.'},
    {how:'Form the matrix of partial derivatives $J(x_0,y_0)$ to capture how each rate changes with $x$ and $y$.',why:'It is the 2D version of a tangent slope, valid at any critical point without shifting coordinates by hand.'}
   ]
  }
 }
 const teach=vi.fn<StudioPort['teach']>()
  .mockResolvedValueOnce(JSON.stringify(reply))
  .mockResolvedValueOnce(JSON.stringify({text:'Because near $(x_0,y_0)$, higher powers like $(x-x_0)^2$ shrink much faster than $(x-x_0)$.'}))
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach,setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'Differential Equations'}))
 await user.type(screen.getByLabelText('Ask the teacher'),'What is the point of the Jacobian?{Enter}')
 await screen.findByText(/Most nonlinear systems have no closed-form solution/)
 expect(screen.queryByRole('button',{name:'Try it myself'})).toBeNull()
 await user.click(screen.getByRole('button',{name:/Next part/}))
 await screen.findByText(/2D version of a tangent slope/)
 await user.click(screen.getByRole('button',{name:/Ask about this part/}))
 const composer=screen.getByLabelText('Ask the teacher') as HTMLTextAreaElement
 expect(composer.value).toContain('part 2')
 await user.type(composer,'why do partial derivatives give the best linear fit?{Enter}')
 await screen.findByText(/higher powers/)
 const secondShare=teach.mock.calls[1]![0]
 const focus=JSON.parse(secondShare.focus)
 expect(focus.view).toBe('walkthrough')
 expect(focus.walkthrough.title).toBe('Why the Jacobian works near a critical point')
 expect(focus.walkthrough.part).toBe(2)
 expect(focus.walkthrough.why).toContain('2D version of a tangent slope')
})

test('every JSON reply, canvas, and beat example in lesson.txt passes the live parser without fallback',()=>{
 const lines=lessonPrompt.split('\n')
 const replies=lines.filter(l=>l.startsWith('{"text":'))
 const canvases=lines.filter(l=>l.startsWith('{"kind":"canvas"'))
 const beats=lines.filter(l=>l.startsWith('{"kind":"beat"'))
 expect(replies.length).toBeGreaterThanOrEqual(6)
 expect(canvases.length).toBeGreaterThanOrEqual(3)
 expect(beats.length).toBeGreaterThanOrEqual(1)
 for(const line of replies){
  const parsed=parseLesson(line,true)
  expect(parsed.visualUnavailable).toBeUndefined()
 }
 for(const line of canvases){
  expect(activity.parse(JSON.parse(line)).kind).toBe('canvas')
 }
 for(const line of beats){
  expect(activity.parse(JSON.parse(line)).kind).toBe('beat')
 }
})

test('the lesson prompt documents memory fields',()=>{
 for(const field of ['"overview"','"struggle"','"profile"','"park"','"pathStep"','hintLevel','"recall"','"learner"'])
  expect(lessonPrompt).toContain(field)
 expect(lessonPrompt.length).toBeLessThan(30500)
})

test('walkthrough steps synchronize the canvas slider and spotlight mark while preserving manual control',async()=>{
 const user=userEvent.setup()
 const linked={
  ...localEntry(activity.parse(drawing)),
  walkthrough:{
   title:'Track the moving shadow',
   steps:[
    {how:'Start at hour 1.',why:'The shadow starts short.',at:1,target:1,mark:2},
    {how:'Jump to hour 3.',why:'The tip shifts right by 120 units.',at:3,target:1,mark:2}
   ]
  }
 }
 let data=changeMain(newSubject('one','Physics'),{entries:[linked]})
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach:async()=>'{}',setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'Physics'}))
 expect(screen.getByLabelText('Hour')).toHaveValue('1')
 expect(document.querySelector('[data-pointed]')).toBeTruthy()
 await user.click(screen.getByRole('button',{name:/Next part/}))
 expect(screen.getByLabelText('Hour')).toHaveValue('3')
 await user.click(screen.getByRole('button',{name:'Part 1'}))
 expect(screen.getByLabelText('Hour')).toHaveValue('1')
})

test('2D vector field block renders trajectories and sketch nudges colliding labels apart',async()=>{
 const user=userEvent.setup()
 const fieldTool=activity.parse({
  kind:'canvas',version:1,title:'Linearized saddle near (0, 0)',
  control:{label:'Initial angle',min:0,max:3,start:0.5,step:0.5},
  blocks:[
   {kind:'field',label:'Jacobian phase portrait',a:-1,b:0,c:0,d:2,start:[['t','cos'],['t','sin']]},
   {kind:'sketch',label:'Nearby labels',marks:[
    {kind:'dot',x:200,y:130,label:'Critical point',color:'mint'},
    {kind:'dot',x:210,y:132,label:'Tangent origin',color:'clay'}
   ]}
  ]
 })
 expect(parseLesson(JSON.stringify({text:'Bad field',tool:{...fieldTool,blocks:[{kind:'field',label:'Bad',a:'oops',b:0,c:0,d:1}]}}),true)).toEqual({text:'Bad field',visualUnavailable:true})
 let data=changeMain(newSubject('one','ODE'),{entries:[localEntry(fieldTool)]})
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach:async()=>'{}',setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'ODE'}))
 expect(screen.getByRole('img',{name:/Jacobian phase portrait/})).toBeVisible()
 const texts=[...document.querySelectorAll('.sketch svg text:not([aria-hidden="true"])')]
 expect(texts.length).toBe(2)
 const ys=texts.map(t=>Number(t.getAttribute('y')))
 expect(Math.abs(ys[0]!-ys[1]!)).toBeGreaterThanOrEqual(16)
})

test('a lesson note goes to Notes, Saved keeps only ⌘S cards, and everything else stays in History',async()=>{
 const user=userEvent.setup()
 const plainQuiz=activity.parse({kind:'quiz',title:'Quick drill',choices:['A','B'],answer:'A',why:'Because A.'})
 let data=changeMain(newSubject('one','ODE'),{
  entries:[
   {...localEntry(impulse),topicId:'t1',insight:{title:'Impulse as area',body:'$J = F\\Delta t$.'}},
   {...localEntry(plainQuiz),topicId:'t2'}
  ],
  current:1
 })
 data={...data,journey:{steps:[{id:'t1',topic:'Dirac delta',task:'Explore',minutes:5},{id:'t2',topic:'Drills',task:'Practice',minutes:5}],next:'t2',reason:'Review',accepted:0,archived:[]}}
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach:async()=>'{}',setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'ODE'}))
 await user.click(screen.getByRole('button',{name:'Library'}))
 await user.click(await screen.findByRole('button',{name:'History'},{timeout:3000}))
 // Nothing is saved yet, so History lists everything grouped by topic.
 expect(screen.getByRole('button',{name:'History'})).toHaveAttribute('aria-pressed','true')
 expect(screen.getByRole('heading',{name:'Dirac delta'})).toBeVisible()
 expect(screen.getByText('Impulse as area')).toBeVisible()
 expect(screen.getByText('Quick drill')).toBeVisible()
 expect(screen.getByText('Everything you closed, removed or changed. Undo works until you close this subject.')).toBeVisible()
 // Writing a note is an explicit act, so the page's note joins Notes; Saved stays for ⌘S cards.
 await user.click(screen.getAllByRole('button',{name:/Add a note/})[0]!)
 await user.type(screen.getByLabelText('Note'),'Area under the force')
 await user.click(screen.getByRole('button',{name:'Notes'}))
 const notes=screen.getByRole('region',{name:'Notes'})
 expect(within(notes).getByText('Area under the force')).toBeVisible()
 expect(within(notes).getByRole('button',{name:/Open lesson Impulse as area/})).toBeVisible()
 expect(within(notes).queryByText('Quick drill')).toBeNull()
 await user.click(screen.getByRole('button',{name:'Saved'}))
 expect(screen.queryByText('Area under the force')).toBeNull()
})

test('a nested canvas demonstration on a text exercise promotes beside the walkthrough and syncs with its steps',async()=>{
 const user=userEvent.setup()
 const {addReply}=await import('../src/app')
 const stepTask=activity.parse({
  kind:'steps',
  title:"Linearize $x'=-x+x^2$ at $0$",
  steps:[{ask:'Compute the Jacobian at $(0,0)$.',why:'$J(0,0)=-1$.'}]
 })
 let data=changeMain(newSubject('one','ODE'),{entries:[localEntry(stepTask)],draft:'Explain the Jacobian'})
 data=addReply(data,parseLesson(JSON.stringify({
  text:'Step through the walkthrough beside the visual.',
  explanation:{
   version:1,kind:'demonstrate',label:'Compare curve and tangent',
   tool:{
    kind:'canvas',version:1,title:'Local linearization',
    control:{label:'Distance from 0',min:0.2,max:1.2,start:0.2,step:0.2},
    blocks:[
     {kind:'curve',label:'Nonlinear',x:[0,1.5],y:[-2,1],formula:[-1,'x','*','x',2,'^','+'],compare:{label:'Tangent',formula:[-1,'x','*']},probe:true},
     {kind:'value',label:'Gap',formula:['t',2,'^']}
    ]
   }
  },
  walkthrough:{
   title:'Why linearization works',
   steps:[
    {how:'Close to 0 they overlap.',why:'Higher powers are tiny.',at:0.2,target:1},
    {how:'Farther from 0 they split.',why:'$x^2$ grows quickly.',at:1.2,target:2}
   ]
  }
 }),true),[])
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach:async()=>'{}',setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'ODE'}))
 // Demonstration and walkthrough combine into one card beside the problem tile so the visual has room
 const tiles=[...document.querySelectorAll<HTMLElement>('.module-tile')]
 expect(tiles.length).toBe(2)
 const walkTile=tiles.find(t=>t.getAttribute('aria-label')==='Why linearization works')!
 expect(walkTile).toBeTruthy()
 expect(screen.queryByRole('button',{name:'View explanation'})).toBeNull()
 // Advancing the walkthrough synchronizes the companion canvas slider inside the same card
 const slider=within(walkTile).getByRole('slider')
 expect(slider).toHaveValue('0.2')
 await user.click(within(walkTile).getByRole('button',{name:/Next part/}))
 expect(slider).toHaveValue('1.2')
})

test('a pure conceptual canvas without a question hides Try it myself and collapses duplicate stop buttons during a synced walkthrough',async()=>{
 const user=userEvent.setup()
 const concept=activity.parse({
  kind:'canvas',version:1,title:'How an axon fires',
  control:{label:'Distance',min:0,max:4,start:0,step:1},
  blocks:[
   {kind:'curve',label:'Active',x:[0,4],y:[0,120],formula:[110],probe:true}
  ],
  stops:[
   {at:0,cue:'Start at 0',target:1,notice:'Both begin at 110 mV.'},
   {at:2,cue:'Middle of axon',target:1,notice:'Regenerated at 2 mm.'}
  ]
 })
 const entry={
  ...localEntry(concept),
  walkthrough:{
   title:'Step by step',
   steps:[
    {how:'Start at 0.',why:'Both begin equal.',at:0,target:1},
    {how:'Move to 2.',why:'Channels regenerate it.',at:2,target:1}
   ]
  }
 }
 let data=changeMain(newSubject('one','Neuro'),{entries:[entry]})
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach:async()=>'{}',setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'Neuro'}))
 expect(screen.queryByRole('button',{name:'Try it myself'})).toBeNull()
 expect(screen.queryByRole('button',{name:'Start at 0'})).toBeNull()
 expect(screen.getByText('Both begin at 110 mV.')).toBeVisible()
 await user.click(screen.getByRole('button',{name:/Next part/}))
 expect(screen.getByRole('slider')).toHaveValue('2')
 expect(screen.getByText('Regenerated at 2 mm.')).toBeVisible()
})

test('finishing a conceptual walkthrough closes the card without prompting for practice',async()=>{
 const user=userEvent.setup()
 const concept=activity.parse({
  kind:'canvas',version:1,title:'How an axon fires',
  control:{label:'Distance',min:0,max:2,start:0,step:1},
  blocks:[{kind:'curve',label:'Active',x:[0,2],y:[0,120],formula:[110],probe:true}]
 })
 const quiz=activity.parse({
  kind:'quiz',title:'Pick the right height',choices:['10','20'],answer:'20',why:'1 / 0.05 = 20.'
 })
 let data=changeMain(newSubject('one','Science'),{
  entries:[
   {...localEntry(concept),topicId:'p1',walkthrough:{title:'Signal regen',steps:[{how:'Part 1',why:'Why 1',at:0},{how:'Part 2',why:'Why 2',at:2}]}},
   {...localEntry(quiz),topicId:'p2'}
  ],
  current:0
 })
 data={...data,journey:{steps:[{id:'p1',topic:'Axon model',task:'Explore',minutes:5},{id:'p2',topic:'Quick check',task:'Verify',minutes:5}],next:'p1',reason:'Start visually.',accepted:0,archived:[]}}
 const teach=vi.fn<StudioPort['teach']>(async()=>JSON.stringify({text:'Exact match.',move:'continue'}))
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach,setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'Science'}))
 // Pathway orientation visible in board kicker
 expect(screen.getByText(/Path 1 of 2 · Axon model/)).toBeVisible()
 // At last step of pure conceptual walkthrough, clicking "Done" closes the walkthrough card without asking for practice
 await user.click(screen.getByRole('button',{name:/Next part/}))
 await user.click(screen.getByRole('button',{name:/Done/}))
 expect(teach).not.toHaveBeenCalled()
 expect(screen.queryByRole('article',{name:'Signal regen'})).toBeNull()

 // Switch to quiz entry (final step), answer correctly in Independent/Guided without clicking Show step
 data=changeMain(data,{current:1,draft:''})
 await user.click(screen.getByRole('button',{name:'Progress'}))
 expect(await screen.findByText('Up next', undefined, { timeout: 3000 })).toBeVisible()
 // Path status comes from checked evidence, not from an activity merely existing.
 expect(screen.getByText('Up next · Not checked')).toHaveTextContent('Up next · Not checked · 5 min')
 expect(screen.getByText('Not checked')).toBeVisible()
})

test('answering a final guided exercise step correctly unlocks Next exercise immediately locally without calling the teacher',async()=>{
 const user=userEvent.setup()
 const quiz=activity.parse({
  kind:'quiz',title:'Pick the right height',choices:['10','20'],answer:'20',why:'1 / 0.05 = 20.'
 })
 let data=changeMain(newSubject('one','Physics'),{entries:[localEntry(quiz)]})
 const teach=vi.fn<StudioPort['teach']>(async()=>JSON.stringify({text:'Spot on.',move:'continue'}))
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach,setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'Physics'}))
 await user.click(screen.getByLabelText('20'))
 await user.click(screen.getByRole('button',{name:'Send step'}))
 expect(teach).not.toHaveBeenCalled()
 expect(await screen.findByRole('button',{name:'Next exercise'})).toBeVisible()
 await user.click(screen.getByRole('button',{name:'Progress'}))
 await user.click(screen.getByRole('button',{name:'Learn'}))
 expect(screen.getByRole('button',{name:'Next exercise'})).toBeVisible()
 expect(screen.getByText('Matches the key.')).toBeVisible()
})

test('multi-step problems stack prior steps above the active step and let the teacher highlight past work',async()=>{
 const user=userEvent.setup()
 const problem=activity.parse({
  kind:'steps',
  title:'Solve the linear ODE',
  steps:[
   {ask:'Find the integrating factor.',check:{rate:2,variable:'t'},why:'Multiply by exp(integral of 2 dt).'},
   {ask:'Multiply both sides and integrate.',why:'LHS becomes d/dt(e^(2t)y).'},
  ],
 })
 let data=changeMain(newSubject('one','Diff Eq'),{entries:[localEntry(problem)]})
 const teach=vi.fn<StudioPort['teach']>(async()=>JSON.stringify({
  text:'Check the exponent in your integrating factor from step 1.',
  explanation:{version:1,kind:'point',target:1,label:'Step 1 integrating factor'},
 }))
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach,setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'Diff Eq'}))
 await user.type(screen.getByLabelText('Your reasoning'),'e^(2t){Enter}')
 expect(teach).not.toHaveBeenCalled()
 await user.click(await screen.findByRole('button',{name:'Next step'}))
 expect(screen.getByText('Step 2 of 2')).toBeVisible()
 const prior=screen.getByLabelText('Earlier steps')
 expect(prior).toHaveTextContent('Find the integrating factor.')
 expect(prior).toHaveTextContent('Step 1')
 // Submit step 2; teacher receives priorWork and points back to step 1
 await user.type(screen.getByLabelText('Your reasoning'),'y = 3{Enter}')
 await waitFor(()=>expect(teach).toHaveBeenCalledOnce())
 expect(JSON.parse(teach.mock.calls[0]![0].focus).priorWork).toEqual([{step:1,answer:'e^(2t)'}])
 await waitFor(()=>expect(prior.querySelector('.past-step.teacher-point')).not.toBeNull())
 // Clicking Edit on Step 1 jumps back to edit Step 1
 await user.click(screen.getByRole('button',{name:'Edit step 1'}))
 expect(screen.getByText('Step 1 of 2')).toBeVisible()
 expect(screen.getByLabelText('Your reasoning')).toHaveValue('e^(2t)')
})

test('promoted visual explanation slides beside the problem and supports Expand and Side by side',async()=>{
 const user=userEvent.setup()
 const problem=activity.parse({
  kind:'steps',
  title:'Solve by integrating factor',
  steps:[{ask:'What is the integrating factor?',why:'Use e^(2t).'}],
 })
 let data=changeMain(newSubject('one','Diff Eq'),{entries:[localEntry(problem)]})
 const teach=vi.fn<StudioPort['teach']>(async()=>JSON.stringify({
  text:'Watch how the slope field behaves.',
  explanation:{
   version:1,
   kind:'demonstrate',
   label:'Slope field view',
   tool:{kind:'ode',title:'Direction field',a:-2,b:6,initial:1},
  },
 }))
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach,setup:async()=>'ready',cancel:async()=>{}}
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'Diff Eq'}))
 // Problem lives in its own Drafting Room card, and requesting a visual spawns a separate card beside it
 const problemTile=document.querySelector('[aria-label="Solve by integrating factor"]')!
 expect(problemTile).toHaveTextContent('Solve by integrating factor')
 expect(document.querySelector('.guide-panes.whiteboard .study-compose')).not.toBeNull()
 await user.type(screen.getByLabelText('Ask the teacher'),'Show me visually{Enter}')
 const maxBtn=await screen.findByRole('button',{name:'Maximize Slope field view'})
 expect(document.querySelectorAll('.module-tile')).toHaveLength(2)
 // There is always exactly ONE teacher sprite on screen, and no dismissible intro banner on the spawned card
 expect(document.querySelectorAll('.teacher-sprite')).toHaveLength(1)
 expect(document.querySelector('[aria-label="Slope field view"] .module-intro-note')).toBeNull()
 expect(document.querySelector('.desk-maximized-wrap')).toBeNull()
 await user.click(maxBtn)
 expect(document.querySelector('.desk-maximized-wrap')).not.toBeNull()
 await user.click(screen.getByRole('button',{name:'Restore Slope field view'}))
 expect(document.querySelector('.desk-maximized-wrap')).toBeNull()

 // Closing removes the card cleanly (no Shelf tray) and leaves the other card untouched
 expect(document.querySelector('.minimized-tray')).toBeNull()
 await user.click(screen.getByRole('button',{name:'Close Slope field view'}))
 expect(document.querySelectorAll('.module-tile')).toHaveLength(1)

 // The desk places cards itself: there is no snap menu to move them around
 expect(document.querySelector('.ctrl-snap')).toBeNull()
})

test('parseLesson normalizes common visual quirks (color aliases, missing version, step rounding) while rejecting unsafe operators',()=>{
 const normalized=parseLesson(JSON.stringify({
  text:'Slide to see the two normal shifts.',
  layout:'split',
  explanation:{
   kind:'demonstrate',
   tool:{
    kind:'canvas',
    title:'Variance of X1 - X2',
    control:{label:'Shift',min:-2.5,max:2.5,start:0.12,step:0.3},
    blocks:[
     {kind:'sketch',label:'Two means',marks:[
      {kind:'dot',x:120,y:130,color:'blue',label:'X1',extra:'ignored'},
      {kind:'arrow',x:120,y:130,toX:300,toY:130,color:'red',label:'Gap D'},
     ]},
     {kind:'curve',label:'Shift',x:[-1,1],y:[-2,2],formula:['x','t','+'],probe:true},
    ],
    stops:[{at:0.45,cue:'Shift right',target:1,mark:2}],
   },
  },
 }),true)
 expect(normalized.visualUnavailable).toBeUndefined()
 expect(normalized.layout).toBe('split')
 expect(normalized.explanation?.kind).toBe('demonstrate')
 if(normalized.explanation?.kind==='demonstrate'&&normalized.explanation.tool.kind==='canvas'){
  expect(normalized.explanation.tool.version).toBe(1)
  expect(normalized.explanation.tool.blocks[0]?.kind==='sketch'&&normalized.explanation.tool.blocks[0].marks[0]?.color).toBe('violet')
  expect(normalized.explanation.tool.blocks[0]?.kind==='sketch'&&normalized.explanation.tool.blocks[0].marks[1]?.color).toBe('clay')
 }
 // Unknown/unsafe operators must still be rejected
 const unsafe=parseLesson(JSON.stringify({
  text:'Bad formula',
  explanation:{
   version:1,kind:'demonstrate',label:'Bad',
   tool:{kind:'canvas',version:1,title:'Bad',control:{label:'t',min:0,max:1,start:0,step:0.5},
    blocks:[{kind:'value',label:'x',formula:['t','eval']}]},
  },
 }),true)
 expect(unsafe.visualUnavailable).toBe(true)
})

test('replies with layout save cleanly, teacher bubble expands past chats, composer has only files and model, and unsaved subjects never trap the learner',async()=>{
 const user=userEvent.setup()
 const problem=activity.parse({
  kind:'steps',
  title:'Solve linear ODE',
  steps:[{ask:'Find the integrating factor.',why:'Use e^(2t).'}],
 })
 let data=changeMain(newSubject('one','Diff Eq'),{entries:[localEntry(problem)]})
 let failSave=false
 const teach=vi.fn<StudioPort['teach']>(async()=>JSON.stringify({
  text:'Second explanation here.',
  layout:'split',
 }))
 const port:StudioPort={
  list:async()=>[data],
  load:async()=>({data,revision:1}),
  save:async(s,r)=>{
   if(failSave)throw Error('Disk full')
   data=subject.parse(s)
   return r+1
  },
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach,setup:async()=>'ready',cancel:async()=>{},
 }
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'Diff Eq'}))
 // Composer bubble shows files + model and no More dropdown
 expect(screen.queryByText('More')).toBeNull()
 expect(screen.getByRole('button',{name:/Gemini 4 Neon/})).toBeVisible()
 expect(screen.getByRole('button',{name:/Add materials/})).toBeVisible()
 // Teacher reply with layout:'split' must persist cleanly without breaking subject.parse
 await user.type(screen.getByLabelText('Ask the teacher'),'First question{Enter}')
 expect(await screen.findByText('Second explanation here.')).toBeVisible()
 await waitFor(()=>expect(screen.queryByText('Saved locally')).toBeNull())
 // Full conversation transcript remains accessible behind the chat log toggle
 await user.click(screen.getByRole('button',{name:'Chat log'}))
 expect(screen.getByText('First question')).toBeVisible()
 expect(screen.getByText('Second explanation here.')).toBeVisible()
 await user.click(screen.getByRole('button',{name:'Chat log'}))
 // Even if saving fails later, clicking Subjects offers Leave without saving instead of trapping the user
 failSave=true
 await user.type(screen.getByLabelText('Ask the teacher'),'unsaved draft')
 await user.click(screen.getByRole('button',{name:'Subjects'}))
 expect(await screen.findByRole('dialog',{name:/Couldn’t save recent changes/})).toBeVisible()
 await user.click(screen.getByRole('button',{name:'Leave without saving'}))
 expect(await screen.findByRole('button',{name:'Diff Eq'})).toBeVisible()
})

test('Library Files renders compact extension badges and opens files in the native in-app viewer',async()=>{
 const user=userEvent.setup()
 const mdText='# Impulse Notes\nArea equals $1$.'
 const encoded=btoa(mdText)
 let data=subject.parse({
  ...newSubject('one','Stats'),
  sources:[
   {id:'s1',name:'Lecture_1.md',disk:{path:'Prentis/Uploads/Lecture_1.md',size:mdText.length,stamp:'1'}},
   {id:'s2',name:'Slides.pdf',disk:{path:'Prentis/Uploads/Slides.pdf',size:407000,stamp:'2'}},
  ],
 })
 const readFile=vi.fn(async()=>({data:encoded,size:mdText.length}))
 const port:StudioPort={
  folder:{
   status:async()=>'/tmp/stats',
   manage:vi.fn(async()=>null),
   stage:vi.fn(),
   copy:vi.fn(),
   readFile,
   warning:()=>undefined,
  },
  list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,
  teach:vi.fn(async()=>'Ok.'),setup:async()=>'ready',cancel:async()=>{},
 }
 render(<Shell mode="local" studio={port}/>)
 await user.click(await screen.findByRole('button',{name:'Stats'}))
 await user.click(screen.getByRole('button',{name:'Library'}))
 await user.click(await screen.findByRole('button',{name:'Files'},{timeout:3000}))
 expect(screen.getByText('MD')).toBeVisible()
 expect(screen.getByText('PDF')).toBeVisible()
 await user.click(screen.getByRole('button',{name:/Lecture_1\.md/}))
 await waitFor(()=>expect(readFile).toHaveBeenCalledWith('one','Prentis/Uploads/Lecture_1.md'))
 expect(await screen.findByText('Impulse Notes')).toBeVisible()
 await user.click(screen.getByRole('button',{name:'Raw'}))
 expect(screen.getByText(/# Impulse Notes/)).toBeVisible()
 await user.click(screen.getByRole('button',{name:'Ask teacher'}))
 expect((screen.getByLabelText('Ask the teacher') as HTMLTextAreaElement).value).toBe('In Lecture_1.md, ')
})

const meanSteps = activity.parse({
 kind:'steps',title:'Difference of two means',
 steps:[{ask:'Find the mean of $D$.',why:'Subtract the means.',check:{value:7}},
  {ask:'Find the SD of $D$.',why:'Add the variances.',check:{value:3.4641,tolerance:0.002}}],
})
function onPathSubject():Subject{
 const data=changeMain(newSubject('one','Stats'),{entries:[{...localEntry(meanSteps),topicId:'sampling'}]})
 return {...data,topics:['Sampling','Intervals'],journey:{steps:[
  {id:'sampling',topic:'Sampling',task:'Means',minutes:20},{id:'intervals',topic:'Intervals',task:'CIs',minutes:20}],
  next:'sampling',reason:'Start with sampling.',accepted:0,archived:[]}}
}
async function openHistory(){
 const toggle=screen.queryByRole('button',{name:'Chat log'})
 if(toggle)await userEvent.setup().click(toggle)
}

function room(initial:Subject,extra:Partial<StudioPort>={}){
 const user=userEvent.setup()
 let data=initial
 const teach=vi.fn<StudioPort['teach']>()
 const port:StudioPort={list:async()=>[data],load:async()=>({data,revision:1}),save:async(s,r)=>{data=subject.parse(s);return r+1},
  findMaterials:async()=>[],readMaterial:async()=>[],preview:async s=>s.focus,teach,setup:async()=>'ready',cancel:async()=>{},...extra}
 render(<Shell mode="local" studio={port}/>)
 const click=async(name:string|RegExp)=>user.click(await screen.findByRole('button',{name}))
 const ask=async(text:string)=>{await user.type(screen.getByLabelText('Ask the teacher'),text);await click('Send')}
 return {user,teach,click,ask,saved:()=>data}
}

test('an overview reply shows a chip and Undo removes the field',async()=>{
 const {teach,click,ask,saved}=room(onPathSubject())
 await click('Stats')
 teach.mockResolvedValueOnce(JSON.stringify({text:'Noted the final.',overview:{kind:'exam',title:'Final',dates:[{label:'Final',date:'2026-12-18'}]}}))
 await ask('My final is on the 18th')
 // The bubble stays empty after a turn; saved changes and their Undo are in History.
 await openHistory()
 expect(await screen.findByText('Saved to overview')).toBeVisible()
 await waitFor(()=>expect(saved().overview?.title).toBe('Final'))
 await click('Undo')
 await waitFor(()=>expect(saved().overview).toBeUndefined())
 expect(screen.queryByText('Saved to overview')).toBeNull()
 expect(screen.getByText('Noted the final.')).toBeVisible()
})

test('Path updated Undo keeps the reply visible',async()=>{
 const {teach,click,ask,saved}=room(onPathSubject())
 await click('Stats')
 teach.mockResolvedValueOnce(JSON.stringify({text:'Intervals first; they are quicker points.',tool:starter(true)[1],
  plan:{outcome:'Pass the final',reason:'Quicker points.',next:1,steps:[{topic:'Intervals',task:'CIs',minutes:20},{topic:'Sampling',task:'Means',minutes:20}]}}))
 await ask('What should I do first?')
 await openHistory()
 expect(await screen.findByText('Path updated')).toBeVisible()
 await waitFor(()=>expect(saved().journey?.next).toBe('intervals'))
 await click('Undo')
 await waitFor(()=>expect(saved().journey?.next).toBe('sampling'))
 expect(saved().topics).toEqual(['Sampling','Intervals'])
 expect(screen.getByText('Intervals first; they are quicker points.')).toBeVisible()
 expect(screen.queryByRole('button',{name:'Start this step'})).toBeNull()
})

test('Stay on this returns to the parked board with zero teach calls',async()=>{
 const {teach,click,ask,saved}=room(onPathSubject())
 await click('Stats')
 teach.mockResolvedValueOnce(JSON.stringify({text:'Let’s set this aside and score some interval points.',move:'park',
  park:{reason:'Stuck after three tries.',returnBy:'2026-12-14'},tool:starter(true)[1],pathStep:'intervals'}))
 await ask('I keep missing this')
 await waitFor(()=>expect(saved().parked).toHaveLength(1))
 expect(mainThread(saved()).current).toBe(1)
 await openHistory()
 await click('Stay on this')
 await waitFor(()=>expect(saved().parked).toEqual([]))
 expect(mainThread(saved()).current).toBe(0)
 expect((await screen.findAllByText(/Find the mean of/)).length).toBeGreaterThan(0)
 expect(teach).toHaveBeenCalledOnce()
})

function yesterday(){
 const data=onPathSubject()
 return {...data,evidence:[{id:'r1',thread:mainThread(data).id,at:1,day:'2026-12-11',topicId:'sampling',board:0,step:0,
  task:'0123456789abcdef',result:'match' as const,keyed:true,help:{hint:2,walkthrough:false,visual:false,revealed:false}}]}
}

test('reopening the next day shows the offer and Try one sends request recall',async()=>{
 vi.useFakeTimers({toFake:['Date']})
 vi.setSystemTime(new Date(2026,11,12,9))
 try{
  const {teach,click}=room(yesterday())
  await click('Stats')
  expect(await screen.findByText('Last time this took 2 hints. Try one fresh question first?')).toBeVisible()
  teach.mockResolvedValueOnce(JSON.stringify({text:'Here is a fresh one.'}))
  await click('Try one')
  await waitFor(()=>expect(teach).toHaveBeenCalledOnce())
  expect(JSON.parse(teach.mock.calls[0]![0].focus).request).toBe('recall')
  expect(teach.mock.calls[0]![0].check).toBe('Give me one fresh question on what I needed help with last time.')
  expect(screen.queryByText(/Try one fresh question first/)).toBeNull()
 }finally{vi.useRealTimers()}
})

test('the next-day offer hides once the learner edits the board and never shows the same day',async()=>{
 vi.useFakeTimers({toFake:['Date']})
 vi.setSystemTime(new Date(2026,11,12,9))
 try{
  const {user,click}=room(yesterday())
  await click('Stats')
  expect(await screen.findByText(/Try one fresh question first/)).toBeVisible()
  await user.type(screen.getByLabelText('Your reasoning'),'4')
  expect(screen.queryByText(/Try one fresh question first/)).toBeNull()
 }finally{vi.useRealTimers()}
 vi.useFakeTimers({toFake:['Date']})
 vi.setSystemTime(new Date(2026,11,11,18))
 try{
  const second=room(yesterday())
  await second.click('Stats')
  await screen.findAllByText(/Find the mean of/)
  expect(screen.queryByText(/Try one fresh question first/)).toBeNull()
 }finally{vi.useRealTimers()}
})

test('a profile reply saves through the port; a rejected note shows no chip; a failing save shows the failure chip',async()=>{
 const saveProfile=vi.fn<NonNullable<StudioPort['saveProfile']>>().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error('disk'))
 const {teach,click,ask}=room(onPathSubject(),{loadProfile:async()=>({version:1,notes:[]}),saveProfile})
 await click('Stats')
 teach.mockResolvedValueOnce(JSON.stringify({text:'I will start with a worked example.',profile:{add:[{text:'Likes a worked example first',kind:'said'}]}}))
 await ask('Show me an example before I try')
 await openHistory()
 expect(await screen.findByText('Saved to your profile')).toBeVisible()
 expect(saveProfile).toHaveBeenCalledOnce()
 expect(saveProfile.mock.calls[0]![0].notes.map(n=>n.text)).toEqual(['Likes a worked example first'])
 teach.mockResolvedValueOnce(JSON.stringify({text:'Noted.',profile:{add:[{text:'Struggles with Sampling',kind:'observed'}]}}))
 await ask('Thanks')
 expect(await screen.findByText('Noted.')).toBeVisible()
 expect(screen.queryByText('Saved to your profile')).toBeNull()
 expect(saveProfile).toHaveBeenCalledOnce()
 teach.mockResolvedValueOnce(JSON.stringify({text:'Short sessions it is.',profile:{add:[{text:'Prefers short sessions',kind:'said'}]}}))
 await ask('I like short sessions')
 // The live announcement repeats the failure; the chip in History is the saved one.
 const failure=await screen.findAllByText('Couldn’t save to your profile')
 expect(failure.some((node)=>!!node.closest('.saved-chip'))).toBe(true)
 expect(screen.getByText('Short sessions it is.')).toBeVisible()
})

test('a profile patch applies to the stored profile, keeping notes saved since the subject opened',async()=>{
 let stored={version:1 as const,notes:[] as {id:string;text:string;kind:'said'|'observed';updated:number}[]}
 const loadProfile=vi.fn(async()=>structuredClone(stored))
 const saveProfile=vi.fn(async(p:typeof stored)=>{stored=p})
 const {teach,click,ask}=room(onPathSubject(),{loadProfile,saveProfile})
 await click('Stats')
 await waitFor(()=>expect(loadProfile).toHaveBeenCalled())
 stored={version:1,notes:[{id:'elsewhere',text:'Prefers diagrams first',kind:'said',updated:1}]}
 teach.mockResolvedValueOnce(JSON.stringify({text:'Noted.',profile:{add:[{text:'Likes short sessions',kind:'said'}]}}))
 await ask('Short sessions please')
 await openHistory()
 expect(await screen.findByText('Saved to your profile')).toBeVisible()
 expect(stored.notes.map(n=>n.text)).toEqual(['Prefers diagrams first','Likes short sessions'])
})

test('a stale profile Undo announces the refusal and keeps its chip and History row',async()=>{
 let stored={version:1 as const,notes:[] as {id:string;text:string;kind:'said'|'observed';updated:number}[]}
 const loadProfile=vi.fn(async()=>structuredClone(stored))
 const saveProfile=vi.fn(async(p:typeof stored)=>{stored=p})
 const {user,teach,click,ask}=room(onPathSubject(),{loadProfile,saveProfile})
 await click('Stats')
 await waitFor(()=>expect(loadProfile).toHaveBeenCalled())
 teach.mockResolvedValueOnce(JSON.stringify({text:'Noted.',profile:{add:[{text:'Likes short sessions',kind:'said'}]}}))
 await ask('Short sessions please')
 await openHistory()
 expect(await screen.findByText('Saved to your profile')).toBeVisible()
 await waitFor(()=>expect(stored.notes.map(n=>n.text)).toEqual(['Likes short sessions']))
 await click('Progress')
 await click('Your profile')
 const dialog=await screen.findByRole('dialog',{name:'Your profile'})
 await within(dialog).findByDisplayValue('Likes short sessions')
 await user.click(within(dialog).getByRole('button',{name:'Remove'}))
 await waitFor(()=>expect(stored.notes).toEqual([]))
 await user.click(within(dialog).getByRole('button',{name:'Close'}))
 await waitFor(()=>expect(screen.queryByRole('dialog',{name:'Your profile'})).toBeNull())
 await click('Library')
 await click('History')
 expect(await screen.findByRole('heading',{name:'History'},{timeout:3000})).toBeVisible()
 const row=(await screen.findByText('Saved to your profile')).closest('.module-history-row') as HTMLElement
 await user.click(within(row).getByRole('button',{name:'Undo'}))
 expect(await screen.findByText('This changed again since. Undo the newer change first.')).toBeVisible()
 expect(screen.getByText('Saved to your profile').closest('.module-history-row')).toBeTruthy()
 expect(saveProfile).toHaveBeenCalledTimes(2)
 await click('Learn')
 if(screen.queryByRole('button',{name:'Chat log'})?.getAttribute('aria-pressed')==='false')
  await user.click(screen.getByRole('button',{name:'Chat log'}))
 expect(await screen.findByText('Saved to your profile')).toBeVisible()
 expect(screen.getByText('Saved to your profile').closest('.saved-chip')).toBeTruthy()
})
