import {createReadStream} from 'node:fs'
import {lstat,realpath} from 'node:fs/promises'
import {dirname,resolve} from 'node:path'
import {createInterface} from 'node:readline'

export class UsageError extends Error {}
export const absent=(e:unknown)=>(e as NodeJS.ErrnoException).code==='ENOENT'
// Windows realpath expands 8.3 names and restores case. Verify every pair
// of ancestors before treating either spelling as a direct path.
async function direct(path:string){
  const input=resolve(path),canonical=resolve(await realpath(path))
  if(input===canonical)return true
  if(process.platform!=='win32')return false
  const inParts=input.split('\\'),outParts=canonical.split('\\')
  if(inParts.length!==outParts.length||inParts[0].toLowerCase()!==outParts[0].toLowerCase())return false
  const shortName=/^(?=[^.]{1,8}(?:\.|$))[\p{L}\p{N}!#$%&'()@^_`{}~-]+~\d+(?:\.[\p{L}\p{N}!#$%&'()@^_`{}~-]{1,3})?$/u
  for(let i=1;i<inParts.length;i++){
    if(inParts[i].toLowerCase()!==outParts[i].toLowerCase()&&!shortName.test(inParts[i]))return false
  }
  for(let p=input,cp=canonical;;p=dirname(p),cp=dirname(cp)){
    const a=await lstat(p,{bigint:true}),b=await lstat(cp,{bigint:true})
    if(a.isSymbolicLink()||b.isSymbolicLink()||a.dev!==b.dev||a.ino!==b.ino)return false
    if(dirname(p)===p||dirname(cp)===cp)return p.toLowerCase()===cp.toLowerCase()
  }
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
