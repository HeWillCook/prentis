import { useRef, useState, type ComponentPropsWithRef } from 'react'
import { Search } from 'lucide-react'
import { MathText } from './MathText'
import { Modal } from './StudySetup'

const symbols = [
 ['Fraction','□/□'],['Power','□^□','exponent superscript'],['Square root','\\sqrt{□}'],['Definite integral','\\int_{□}^{□} □\\,\\mathrm{d}□'],
 ['Integral','\\int □\\,\\mathrm{d}□'],['Subscript','□_{□}'],['Nth root','\\sqrt[□]{□}'],
 ['Sum','\\sum_{□}^{□} □','sigma'],['Limit','\\lim_{□\\to □} □'],['Derivative','\\frac{d□}{d□}'],
 ['Partial derivative','\\frac{\\partial □}{\\partial □}'],['Absolute value','\\left|□\\right|'],
 ['Logarithm','\\log_{□}(□)'],['Matrix','\\begin{pmatrix}□ & □ \\\\ □ & □\\end{pmatrix}'],
 ['Infinity','\\infty'],['Pi','\\pi'],['Delta','\\delta'],['Change','\\Delta','delta'],['Alpha','\\alpha'],
 ['Beta','\\beta'],['Sigma','\\sigma'],['Theta','\\theta'],['Mu','\\mu'],['Lambda','\\lambda'],['Omega','\\omega'],
 ['Multiply','\\times'],['Plus or minus','\\pm'],['Not equal','\\ne'],['Less or equal','\\le'],['Greater or equal','\\ge'],
 ['Approximately','\\approx'],['Arrow','\\to'],['Real numbers','\\mathbb{R}'],['Vector','\\vec{□}'],
] as const

export function formatMath(raw:string){
 const value=raw.trim()
 if(!value||value.includes('$')||value.length>1000||value.includes('\n'))return value
 if(!/[\\^/□_]/.test(value)||(!value.includes('\\')&&/[a-z]{5}/i.test(value)))return value
 if(!/[\\^□]/.test(value)&&!/\d\s*\/|\/\s*\d|\)\s*\/|\/\s*\(/.test(value)&&!/(?<![a-z_])[a-z]_[\da-z{]/i.test(value))return value
 if(!value.includes('\\')&&/[a-z]{2}_|_[a-z]{2}/i.test(value))return value
 const latex=value.replace(/(\([^()]+\)|(?<![\w.])[\d.]+|(?<![a-z])[a-z□](?![a-z]))\s*\/\s*(\([^()]+\)|[\d.]+(?![\w.])|(?<![a-z])[a-z□](?![a-z]))/gi,'\\frac{$1}{$2}')
  .replace(/e\^([+-](?:\d+(?:\.\d+)?)?[a-zA-Z]|\d+(?:\.\d+)?[a-zA-Z])(?=(?:sin|cos|tan|sec|csc|cot|ln|log|exp|sqrt|abs)\b|[^a-zA-Z0-9_^]|$)/g,'e^{$1}')
  .replace(/\^(-?\d+(?:\.\d+)?|\([^()]+\))/g,'^{$1}').replaceAll('□','\\square ')
 return '$'+latex+'$'
}
export function MathEntry({value,set,field,...props}:Omit<ComponentPropsWithRef<'textarea'>,'value'|'onChange'> & {
 value:string;set:(text:string)=>void;field:React.RefObject<HTMLTextAreaElement|null>
}){
 const [search,find]=useState<string>()
 const selection=useRef([0,0])
 function remember(){
  const el=field.current!
  selection.current=[el.selectionStart,el.selectionEnd]
 }
 function insert(pattern:string){
  const [from=0,to=0]=selection.current
  const text=pattern.replace('□',()=>value.slice(from,to)||'□')
  const next=value.slice(0,from)+text+value.slice(to)
  if(next.length>2000)return
  set(next);find(undefined)
  requestAnimationFrame(()=>{
   const el=field.current
   if(!el||el.value!==next)return
   el.focus()
   const at=text.indexOf('□')
   if(at<0)el.setSelectionRange(from+text.length,from+text.length)
   else el.setSelectionRange(from+at,from+at+1)
  })
 }
 const preview=formatMath(value)
 const matches=symbols.filter(item=>item.join(' ').toLowerCase().includes(search?.toLowerCase().trim()??''))
 function button([name,pattern]:typeof symbols[number],compact=false){
  return <button type="button" key={name} title={name} aria-label={name}
    onClick={()=>{if(compact)remember();insert(pattern)}}>
    <MathText>{formatMath(pattern)}</MathText>{!compact&&name}
   </button>
 }
 return <div className="math-entry">
  <textarea {...props} ref={field} value={value} onChange={e=>set(e.currentTarget.value)}
   onKeyDown={e=>{
    if(e.key==='Tab'){
     const el=e.currentTarget
     const target=e.shiftKey?value.slice(0,el.selectionStart).lastIndexOf('□'):value.indexOf('□',el.selectionEnd)
     if(target!==-1){e.preventDefault();el.setSelectionRange(target,target+1);return}
    }
    props.onKeyDown?.(e)
   }}/>
  {(preview!==value.trim()||/[$*`]/.test(value))&&<div className="math-preview"><MathText>{preview}</MathText></div>}
  {value.includes('□')&&<small>Fill each box before submitting. Tab moves to the next box.</small>}
  {!props.readOnly&&<div className="math-keys">
    {symbols.slice(0,4).map(s=>button(s,true))}
    <button type="button" onClick={()=>{remember();find('')}}><Search/> Symbols</button>
  </div>}
  {search!==undefined&&<Modal title="Symbols and templates" close={()=>find(undefined)}>
    <input type="search" autoFocus required aria-label="Search symbols" value={search} placeholder="Search for a fraction, integral, delta…" onChange={e=>find(e.target.value)}
     onKeyDown={e=>{
      if(e.key==='Escape'&&!e.nativeEvent.isComposing){e.preventDefault();find(undefined);return}
      if(e.key==='Enter'&&matches[0]&&!e.nativeEvent.isComposing){e.preventDefault();insert(matches[0][1])}
     }}/>
    <p>Use Tab to fill the next box.</p>
    <div className="symbol-list">{matches.length?matches.map(s=>button(s)):'No matching symbols.'}</div>
  </Modal>}
 </div>
}

