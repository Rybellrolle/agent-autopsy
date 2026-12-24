import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {syncBuiltinESMExports} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {collect,options} from '../dist/input.js'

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
