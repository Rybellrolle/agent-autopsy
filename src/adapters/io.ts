import {createReadStream} from 'node:fs'
import {lstat,realpath} from 'node:fs/promises'
import {dirname,resolve} from 'node:path'
import {createInterface} from 'node:readline'

export class UsageError extends Error {}
export const absent=(e:unknown)=>(e as NodeJS.ErrnoException).code==='ENOENT'
// realpath may restore the on-disk spelling of a Windows path. Only accept
// case differences after checking the file identity and each ancestor.
async function direct(path:string){
  const input=resolve(path),canonical=resolve(await realpath(path))
  if(input===canonical)return true
  if(process.platform!=='win32'||input.toLowerCase()!==canonical.toLowerCase())return false
  const a=await lstat(input,{bigint:true}),b=await lstat(canonical,{bigint:true})
  if(a.dev!==b.dev||a.ino!==b.ino)return false
  for(let p=input;dirname(p)!==p;p=dirname(p)){
    if((await lstat(p)).isSymbolicLink())return false
  }
  return true
}
export async function regular(path:string){
  const stat=await lstat(path)
  if(stat.isSymbolicLink()||!stat.isFile()||!await direct(path))
    throw new UsageError('Expected an ordinary log file without links.')
  return stat
}
export async function* lines(path:string) {
  await regular(path)
  const stream=createReadStream(path,{encoding:'utf8'})
  const reader=createInterface({input:stream,crlfDelay:Infinity})
  try {yield* reader} finally {reader.close(); stream.destroy()}
}

export async function inspect(root:string){
  const stat=await lstat(root)
  if(stat.isSymbolicLink()||!await direct(root)) throw new UsageError('Linked input paths are unsupported.')
  return stat
}
