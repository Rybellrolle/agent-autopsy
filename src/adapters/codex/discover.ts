import {readdir} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {absent,inspect,lines,regular,UsageError} from '../io.js'
import type {Adapter,Selection} from '../types.js'
import {parseCodex} from './parser.js'

async function discover(o:Selection,warnings:string[]){
  const root=resolve(o.path??join(process.env.CODEX_HOME||join(homedir(),'.codex'),'sessions'))
  const selected=new Map<string,string>()
  const cutoff=o.days?Date.now()-o.days*86400000:-Infinity
  async function add(path:string){
    try{
      if((await regular(path)).mtimeMs<cutoff)return
      for await(const line of lines(path)){
        if(!line.trim())continue
        const row=JSON.parse(line)
        if(row?.type!=='session_meta')return
        const key=row.payload?.id??row.payload?.session_id
        if(typeof key!=='string'||!key.trim()){warnings.push('invalid-session');return}
        if(o.session&&o.session!==key)return
        if(selected.has(key))warnings.push('duplicate-session')
        else selected.set(key,path)
        return
      }
    }catch(e){
      if(e instanceof SyntaxError){warnings.push('invalid-line');return}
      if(e instanceof UsageError||(e as NodeJS.ErrnoException).code)warnings.push('unsafe-or-unreadable')
      else throw e
    }
  }
  async function scan(dir:string,depth:number){
    const entries=await readdir(dir,{withFileTypes:true})
    for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))){
      const path=join(dir,entry.name)
      if(entry.isSymbolicLink()){warnings.push('linked-entry');continue}
      if(entry.isDirectory()&&depth<4&&/^(?:[0-9]{4}|[0-9]{2}|sessions)$/.test(entry.name)){
        try{
          await inspect(path)
          await scan(path,depth+1)
        }catch(e){
          if(!(e instanceof UsageError)&&!(e as NodeJS.ErrnoException).code)throw e
          warnings.push('codex-unreadable')
        }
      }else if(entry.isFile()&&entry.name.endsWith('.jsonl')&&!/^transcript(_full)?[.]jsonl$/.test(entry.name))await add(path)
    }
  }
  try{
    const stat=await inspect(root)
    if(stat.isFile())await add(root)
    else if(stat.isDirectory())await scan(root,0)
  }catch(e){
    if(!o.path&&absent(e))return selected
    if(!o.path&&o.source==='auto'&&(e instanceof UsageError||(e as NodeJS.ErrnoException).code)){
      warnings.push('codex-unreadable');return selected
    }
    if(e instanceof UsageError)throw e
    throw new UsageError('Cannot read input. Check --path and permissions.')
  }
  return selected
}

export const codex:Adapter={
  source:'codex',discover,
  parse:(id,path,files,ids)=>parseCodex(id,lines(path),files,ids)
}
