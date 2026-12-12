import { Fragment, memo, useEffect, useRef, type ReactNode } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { marked, type Token } from 'marked'

function Equation({ source, display=false }: { source: string; display?:boolean }) {
 const ref=useRef<HTMLSpanElement>(null)
 useEffect(()=>{
  const el=ref.current!
  try {
   if(source.length>2400)throw Error()
   katex.render(source,el,{trust:false,strict:'ignore',maxSize:10,maxExpand:300,throwOnError:true,displayMode:display})
  } catch {el.textContent=source}
 },[source,display])
 return <span className="formula" ref={ref}/>
}

// Only React creates DOM. Markdown cannot supply attributes, links, images or raw HTML.
// Use spans so math remains legal in headings, choices, labels and paragraph text.
function formatted(text:string) {
 const formulas:ReactNode[]=[]
 const source=text.replace(/[\uE000\uE001]/g,'').replace(
 /(```[\s\S]*?```|`[^`\n]+`)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g,
 (_,code:string,a:string,b:string,c:string,d:string)=>{
   if(code)return code
   const index=formulas.length
   formulas.push(<Equation key={index} source={a||b||c||d} display={!!(a||b)}/>)
   return '\uE000'+index+'\uE001'
 })
 function tokens(list:Token[],depth=0):ReactNode {
  if(depth>24)return list.map(t=>t.raw).join('')
  return list.map((t,i)=>{
   const children=()=>tokens('tokens' in t?t.tokens??[]:[],depth+1)
   switch(t.type){
    case 'space':return null
    case 'br':return <br key={i}/>
    case 'strong':return <strong key={i}>{children()}</strong>
    case 'em':return <em key={i}>{children()}</em>
    case 'del':return <del key={i}>{children()}</del>
    case 'code':case 'codespan':return <code key={i}>{t.text}</code>
    case 'paragraph':case 'heading':case 'blockquote':
     return <span key={i} className={'md-'+t.type}>{children()}</span>
    case 'link':return <Fragment key={i}>{children()}</Fragment>
    case 'image':return t.text
    case 'list':return <span key={i} className="md-list" role="list">{t.items.map((item:Token,j:number)=>
      <span key={j} role="listitem">{t.ordered?Number(t.start)+j+'. ':'• '}{tokens('tokens' in item?item.tokens??[]:[],depth+1)}</span>)}</span>
    case 'table':return <span key={i} className="md-table" role="table">{[t.header,...t.rows].map((row,j)=>
     <span key={j} role="row">{row.map((cell:{tokens:Token[]},n:number)=><span role={j?'cell':'columnheader'} key={n}>{tokens(cell.tokens,depth+1)}</span>)}</span>)}</span>
    case 'text':case 'escape':return 'tokens' in t&&t.tokens?<Fragment key={i}>{children()}</Fragment>:
     String(t.text).split(/\uE000(\d+)\uE001/).map((part,j)=>j%2?formulas[Number(part)]:part)
    default:return t.raw
   }
  })
 }
 return tokens(marked.lexer(source,{breaks:true}))
}

export const MathText=memo(function MathText({ children }: { children: string }) {
 if(/^\\(?:frac|sqrt|sum|int|begin|lim|left|delta|pi|alpha|theta|infty)\b/.test(children.trim())&&!children.includes('$'))
  return <Equation source={children}/>
 if(!/[\\$*`~#|[\]<>]|\n|^[-+]\s|^\d+\.\s/.test(children))return <span className="math-copy">{children}</span>
 try{return <span className="math-copy">{formatted(children)}</span>}
 catch{return <span className="math-copy">{children}</span>}
})

