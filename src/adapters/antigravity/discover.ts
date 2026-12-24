import {readdir} from 'node:fs/promises'
import {basename,dirname,join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {absent,inspect,lines,regular,UsageError} from '../io.js'
import type {Adapter,Selection} from '../types.js'
import {parseSession} from './parser.js'

const mainName='transcript.jsonl'
const subdir=join('.system_generated','logs')
async function discover(o:Selection,warnings:string[]){
  const root=resolve(o.path??join(homedir(),'.gemini','antigravity','brain'))
  const selected=new Map<string,string>()
  const cutoff=o.days?Date.now()-o.days*86400000:-Infinity
  async function add(id:string,path:string){
    if(o.session&&id!==o.session) return
    try {
      const stat=await regular(path)
      if(stat.mtimeMs<cutoff) return
      if(selected.has(id)){warnings.push('duplicate-session');return}
      selected.set(id,path)
    }catch(e){if(!absent(e)) warnings.push('unsafe-or-unreadable')}
  }
  try{
    const stat=await inspect(root)
    if(stat.isFile()&&(process.platform==='win32'?basename(root).toLowerCase():basename(root))===mainName){
      const dir=dirname(root)
      await add(basename(dir)==='logs'&&basename(dirname(dir))==='.system_generated'?basename(dirname(dirname(dir))):basename(dir),root)
    }else if(stat.isDirectory()){
      const entries=await readdir(root,{withFileTypes:true})
      if(entries.some(e=>e.name==='.system_generated')) await add(basename(root),join(root,subdir,mainName))
      else for(const item of entries.sort((a,b)=>a.name.localeCompare(b.name))){
        if(item.isSymbolicLink()){warnings.push('linked-entry');continue}
        if(item.isDirectory()) await add(item.name,join(root,item.name,subdir,mainName))
      }
    }
  }catch(e){
    if(!o.path&&absent(e))return selected
    if(!o.path&&o.source==='auto'&&(e instanceof UsageError||(e as NodeJS.ErrnoException).code)){
      warnings.push('antigravity-unreadable');return selected
    }
    if(e instanceof UsageError) throw e
    throw new UsageError('Cannot read input. Check --path and permissions.')
  }
  return selected
}

export const antigravity:Adapter={
  source:'antigravity',discover,
  parse:(id,path,files,ids)=>parseSession(id,lines(path),()=>lines(join(dirname(path),'transcript_full.jsonl')),files,ids)
}
