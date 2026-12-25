import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {syncBuiltinESMExports} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {collect,options} from '../dist/input.js'

test('DSH filters nested logs and deduplicates sessions',async t=>{
  const root=await fs.mkdtemp(join(tmpdir(),'autopsy-discovery-'))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const folder=join(root,'project','session')
  await fs.mkdir(folder,{recursive:true})
  for(const id of ['a','b','old','copy']){
    const file=join(folder,id+'.jsonl')
    await fs.writeFile(file,JSON.stringify({type:'session',version:4,id:id==='copy'?'a':id}))
    if(id==='old')await fs.utimes(file,0,0)
  }
  const warnings=[]
  const args=['--source','dsh','--path',root]
  const rows=await collect(options([...args,'--days','1','--session','a']),warnings)
  assert.deepEqual(rows.map(s=>s.source),['dsh'])
  assert.deepEqual(warnings,['duplicate-session'])
  await assert.rejects(collect(options([...args,'--session','old','--days','1']),[]),/No matching/)
  assert.equal((await collect(options([...args]),[])).length,3)
  await t.test('DSH rejects linked ancestors and skips linked entries',async sub=>{
    const link=join(root,'link')
    await fs.writeFile(join(folder,'a.jsonl.zstd'),'invalid')
    try{
      await fs.symlink(folder,link,'junction')
    }catch(error){
      if(process.platform==='win32'&&error.code==='EPERM')return sub.skip('Windows denied junction creation (EPERM)')
      throw error
    }
    for(const path of [link,join(link,'a.jsonl'),join(link,'a.jsonl.zstd')]){
      await assert.rejects(collect(options(['--source','dsh','--path',path]),[]),/Linked/)
    }
    const scanWarnings=[]
    assert.equal((await collect(options([...args]),scanWarnings)).length,3)
    assert.ok(scanWarnings.includes('linked-entry'))
  })
})

test('a denied child directory does not suppress readable Codex siblings',async t=>{
  const root=await fs.mkdtemp(join(tmpdir(),'autopsy-discovery-'))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const denied=join(root,'2025'),readable=join(root,'2026')
  await fs.mkdir(denied)
  await fs.mkdir(readable)
  await fs.writeFile(join(readable,'example.jsonl'),JSON.stringify({type:'session_meta',payload:{id:'synthetic'}}))
  const original=fs.readdir
  const mock=t.mock.method(fs,'readdir',async(path,...args)=>{
    if(path===denied)throw Object.assign(new Error('private-directory'),{code:'EACCES'})
    return original(path,...args)
  })
  syncBuiltinESMExports()
  try{
    const warnings=[]
    const sessions=await collect(options(['--source','codex','--path',root]),warnings,new Map())
    assert.equal(sessions.length,1)
    assert.deepEqual(warnings,['codex-unreadable'])
    await assert.rejects(collect(options(['--source','codex','--path',denied]),[],new Map()),/Cannot read input/)
  }finally{
    mock.mock.restore()
    syncBuiltinESMExports()
  }
})
