import {antigravity} from './adapters/antigravity/discover.js'
import {codex} from './adapters/codex/discover.js'
import {inspect,UsageError} from './adapters/io.js'
import {parseSession} from './parser.js'
import {demoLogs} from './demo.js'
import type {Session,Source} from './types.js'

export {UsageError}
export interface Options {
  source:Source|'auto'; demo:boolean; json:boolean; open:boolean; days:number|null
  path?:string; session?:string; output?:string; help?:boolean; version?:boolean; debug?:boolean; shortPaths?:boolean
}
export function options(args:string[]):Options {
  const o:Options={source:'antigravity',demo:false,json:false,open:true,days:null}
  const seen=new Set<string>()
  const value=()=> {
    if(!args[0] || args[0].startsWith('--')) throw new UsageError('Missing option value. See --help.')
    return args.shift()!
  }
  while(args.length){
    const key=args.shift()!
    if(seen.has(key)) throw new UsageError('Duplicate option. See --help.')
    seen.add(key)
    switch(key){
      case '--source': {
        const source=value()
        if(source!=='auto'&&source!=='antigravity'&&source!=='codex')throw new UsageError('Invalid source. See --help.')
        o.source=source
        break
      }
      case '--debug': o.debug=true; break
      case '--version': case '-v': o.version=true; break
      case '--help': case '-h': o.help=true; break
      case '--demo': o.demo=true; break
      case '--no-open': o.open=false; break
      case '--short-paths': o.shortPaths=true; break
      case '--session': o.session=value(); break
      case '--path': o.path=value(); break
      case '--days': {
        const n=value()
        if(!/^[1-9]\d*$/.test(n)||!Number.isSafeInteger(+n)) throw new UsageError('--days requires a positive integer.')
        o.days=+n
        break
      }
      case '--out': o.output=value(); break
      case '--json':
        o.open=false
        o.json=true
        if(args[0]&&!args[0].startsWith('--')) o.output=value()
        break
      default: throw new UsageError('Unknown argument. See --help.')
    }
  }
  if(o.demo&&o.source==='codex') throw new UsageError('Demo uses Antigravity.')
  if(o.demo&&(o.path||o.days||o.session)) throw new UsageError('--demo excludes --path, --session and --days.')
  if(o.json&&seen.has('--out')) throw new UsageError('--json excludes --out.')
  if(o.json&&o.shortPaths) throw new UsageError('--short-paths is for private HTML only.')
  return o
}

export async function collect(o:Options,warnings:string[],files=new Map<string,string>()){
  const label=(i:number)=>'S'+String(i+1).padStart(2,'0')
  if(o.demo) return Promise.all(demoLogs().map((rows,i)=>parseSession(label(i),rows,()=>[],files)))
  const sessions:Session[]=[]
  let next=0
  let adapters=[antigravity,codex]
  if(o.source==='auto'&&o.path){
    // For a single file, prefer a verified Codex header over an ambiguous filename.
    try{
      if((await inspect(o.path)).isFile())adapters=[codex,antigravity]
    }catch(e){
      if(e instanceof UsageError)throw e
      throw new UsageError('Cannot read input. Check --path and permissions.')
    }
  }
  for(const adapter of adapters){
    if(adapters[0]===codex&&sessions.length)break
    if(o.source!=='auto'&&o.source!==adapter.source)continue
    const selected=await adapter.discover(o,warnings)
    if(!selected.size&&o.source==='auto'&&!o.path)warnings.push(adapter.source+'-no-matches')
    const ids=new Map([...selected.keys()].map(key=>[key,label(next++)]))
    for(const [key,path] of selected){
      const id=ids.get(key)!
      try{
        sessions.push(await adapter.parse(id,path,files,ids))
      }catch(e){
        if(!(e as NodeJS.ErrnoException).code) throw e
        warnings.push(id+'-unreadable')
      }
    }
  }
  if(!sessions.length) throw new UsageError('No matching logs. Check directory, permissions and filters.')
  return sessions
}
