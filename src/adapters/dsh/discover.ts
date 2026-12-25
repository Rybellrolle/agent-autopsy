import * as zlib from 'node:zlib'
import {createReadStream} from 'node:fs'
import type {Transform} from 'node:stream'
import {readFile,readdir} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {absent,inspect,lines,regular,UsageError} from '../io.js'
import type {Adapter,Selection} from '../types.js'
import {parseDsh} from './parser.js'

const zstdDecompress=(zlib as {zstdDecompressSync?:(buf:Buffer,opts?:{maxOutputLength?:number})=>Buffer}).zstdDecompressSync
const createDecoder=(zlib as {createZstdDecompress?:(opts:{maxOutputLength:number})=>Transform}).createZstdDecompress
const limit=128*1024*1024
export const upgrade='Compressed DSH logs require native Zstandard. Upgrade Node or decompress with zstdcat to .jsonl.'
const unreadable='Cannot read DSH log. Check permissions and the session v4 format.'
const compressedError='Cannot read DSH log. Check the Zstandard data and the 128 MiB compressed and decoded size limits.'

// The caller has checked the file with regular(). Stop as soon as the header is complete.
async function* headerLines(path:string,size:number){
  if(!/\.zstd$/i.test(path)||!createDecoder){yield* records(path);return}
  if(size>limit)throw new UsageError(compressedError)
  const decoder=createDecoder({maxOutputLength:limit})
  const input=createReadStream(path,{highWaterMark:4096})
  input.on('error',error=>decoder.destroy(error))
  let bytes=0
  const parts:Buffer[]=[]
  try{
    for await(const chunk of input.pipe(decoder)){
      bytes+=chunk.length
      if(bytes>limit)throw new UsageError(compressedError)
      let start=0
      for(let end=chunk.indexOf(10);end>=0;end=chunk.indexOf(10,start)){
        parts.push(chunk.subarray(start,end))
        yield Buffer.concat(parts).toString('utf8')
        parts.length=0
        start=end+1
      }
      if(start<chunk.length)parts.push(chunk.subarray(start))
    }
    if(parts.length)yield Buffer.concat(parts).toString('utf8')
  }catch{throw new UsageError(compressedError)}
  finally{input.destroy();decoder.destroy()}
}

async function* records(path:string){
  if(!/\.zstd$/i.test(path)){yield* lines(path);return}
  const stat=await regular(path)
  if(!zstdDecompress)throw new UsageError(upgrade)
  if(stat.size>limit)throw new UsageError(compressedError)
  const input=await readFile(path)
  let data:Buffer
  try{data=zstdDecompress(input,{maxOutputLength:limit})}
  catch{throw new UsageError(compressedError)}
  let start=0
  while(start<data.length){
    const end=data.indexOf(10,start)
    yield data.toString('utf8',start,end<0?data.length:end)
    if(end<0)break
    start=end+1
  }
}

async function discover(o:Selection,warnings:string[]){
  const root=resolve(o.path??join(process.env.DSH_HOME||join(homedir(),'.dsh'),'sessions'))
  const selected=new Map<string,string>()
  const cutoff=o.days?Date.now()-o.days*86400000:-Infinity
  function warnUnreadable(){
    if(!warnings.includes('dsh-unreadable'))warnings.push('dsh-unreadable')
  }
  async function add(path:string,single=false){
    const compressed=/\.zstd$/i.test(path)
    try{
      const stat=await regular(path)
      if(single&&compressed&&!zstdDecompress)throw new UsageError(upgrade)
      if(stat.mtimeMs<cutoff)return
      if(compressed&&!zstdDecompress){
        warnings.push('dsh-compressed-skipped')
        return
      }
      for await(const line of headerLines(path,stat.size)){
        if(!line.trim())continue
        const row=JSON.parse(line)
        if(row?.type!=='session'){
          if(compressed||single)throw new UsageError(unreadable)
          return
        }
        if(row.version!==4||typeof row.id!=='string'||!row.id.trim()){
          warnings.push('invalid-session')
          return
        }
        if(o.session&&o.session!==row.id)return
        if(selected.has(row.id))warnings.push('duplicate-session')
        else selected.set(row.id,path)
        return
      }
      if(compressed||single)throw new UsageError(unreadable)
    }catch(e){
      if(!(e instanceof UsageError||e instanceof SyntaxError||(e as NodeJS.ErrnoException).code))throw e
      if(single)throw e instanceof UsageError?e:new UsageError(unreadable)
      warnUnreadable()
    }
  }
  async function scan(dir:string,depth:number){
    const entries=await readdir(dir,{withFileTypes:true})
    for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))){
      const path=join(dir,entry.name)
      if(entry.isSymbolicLink()){warnings.push('linked-entry');continue}
      if(entry.isDirectory()&&depth<4&&!entry.name.startsWith('.')){
        try{await inspect(path);await scan(path,depth+1)}
        catch(e){
          if(!(e instanceof UsageError)&&!(e as NodeJS.ErrnoException).code)throw e
          warnUnreadable()
        }
      }else if(entry.isFile()&&/\.jsonl(?:\.zstd)?$/i.test(entry.name))await add(path)
    }
  }
  try{
    const stat=await inspect(root)
    if(stat.isFile())await add(root,true)
    else if(stat.isDirectory())await scan(root,0)
  }catch(e){
    if(!o.path&&absent(e))return selected
    if(!o.path&&o.source==='auto'&&(e instanceof UsageError||(e as NodeJS.ErrnoException).code)){
      warnUnreadable()
      return selected
    }
    if(e instanceof UsageError)throw e
    throw new UsageError(unreadable)
  }
  return selected
}

export const dsh:Adapter={
  source:'dsh',discover,
  parse:(id,path,files,ids)=>parseDsh(id,records(path),files,ids)
}
