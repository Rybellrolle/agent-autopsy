#!/usr/bin/env node
import {writeFile,readFile} from 'node:fs/promises'
import {resolve,win32} from 'node:path'
import {spawn} from 'node:child_process'
import {collect,options,UsageError} from './input.js'
import {diagnose,summarize} from './diagnostics.js'
import {render} from './render.js'
import {DIAGNOSTICS_VERSION,SCHEMA_VERSION} from './versions.js'
import type {Report} from './types.js'

function openReport(path:string){
  const [program,...args]=process.platform==='win32'?['rundll32.exe','url.dll,FileProtocolHandler',path]:
    [process.platform==='darwin'?'open':'xdg-open',path]
  const warn=()=>console.error('Report saved. Open the HTML file manually.')
  const child=spawn(program,args,{stdio:'ignore',windowsHide:true,shell:false})
  child.on('error',warn)
  child.on('exit',code=>{if(code!==0) warn()})
}

async function main(){
  const o=options(process.argv.slice(2))
  if(o.version||o.help){
    const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'))
    if(o.version){console.log(version);return}
    console.log(`agent-autopsy ${version} — offline session diagnostics
Usage: agent-autopsy [options]

  --source antigravity|codex|dsh|auto   Default: auto. Missing sources are skipped silently.
  --path <file|dir>                Use a local log or directory. Links are rejected.
  --session <id>                   Select a source session ID.
  --days <n>                       Include full sessions updated in the last n days.
  --demo                           Synthetic data only. Excludes path, session, days, Codex and DSH.
  --out <file>                     HTML output (default: agent-autopsy-report.html).
  --no-open                        Do not launch a browser.
  --short-paths                    Embed filenames in private HTML only.
  --json [file]                    JSON to stdout or file. Excludes --out and --short-paths.
  --debug                          Print sanitized code locations on failure to stderr.
  -v, --version                    Print the installed version.
  -h, --help                       Show this help.

Default folders: ~/.gemini/antigravity/brain, $CODEX_HOME/sessions (~/.codex/sessions),
and $DSH_HOME/sessions (~/.dsh/sessions). DSH .zstd requires native Node Zstandard or zstdcat.
Existing files are preserved. No network connection or API key is required.

Examples:
  agent-autopsy --no-open --out review.html
  agent-autopsy --source dsh --days 7 --no-open
  agent-autopsy --source codex --days 7 --json`)
    return
  }
  const warnings:string[]=[]
  const files=new Map<string,string>()
  const parsed=await collect(o,warnings,files)
  const sessions=diagnose(parsed)
  // Only the offline viewer gets origin metadata. Never include message text.
  if(!o.json) sessions.forEach((s,i)=>s.turns.forEach((turn,j)=>{
    const source=parsed[i].turns[j]
    if(source.promptStep!==undefined)turn.promptStep=source.promptStep
    else if(source.systemStarted)turn.systemStarted=true
  }))
  const summary=summarize(sessions.flatMap(s=>s.turns))
  const report:Report={sources:[...new Set(sessions.map(s=>s.source))],schemaVersion:SCHEMA_VERSION,diagnosticsVersion:DIAGNOSTICS_VERSION,demo:o.demo,days:o.days,sessions,warnings,summary}
  const names:Record<string,string>={}
  if(o.shortPaths){
    console.error('Private HTML includes filenames. Do not share the report.')
    for(const [path,id] of files){
      const name=win32.basename(path)
      if(/^[\p{L}\p{N}_. -]{1,96}$/u.test(name)) names[id]=name
    }
  }
  const data=o.json?JSON.stringify(report)+'\n':render(report,names)
  if(o.json&&!o.output){process.stdout.write(data);return}
  const path=resolve(o.output??'agent-autopsy-report.html')
  if(o.open&&!/\.html?$/i.test(path)) throw new UsageError('Use .html for automatic opening or specify --no-open.')
  if(process.platform==='win32'&&path.slice(2).includes(':')) throw new UsageError('Invalid output path.')
  try{await writeFile(path,data,{flag:'wx',mode:0o600})}
  catch(e){
    throw new UsageError((e as NodeJS.ErrnoException).code==='EEXIST'?'File exists. Choose another output path.':'Cannot save report. Check directory and permissions.')
  }
  const count=warnings.length+sessions.reduce((n,s)=>n+s.warnings.length,0)
  console.error((o.demo?'DEMO · ':'')+sessions.length+' sessions · '+summary.complete+' measured requests · '+count+' warnings · '+(o.json?'JSON':'HTML')+' saved'+(o.output?'':' to agent-autopsy-report.html'))
  if(o.open) openReport(path)
}
main().catch(error=>{
  console.error('agent-autopsy:',error instanceof UsageError?error.message:'Analysis failed. Check input format and permissions.')
  if(process.argv.slice(2).includes('--debug')&&error instanceof Error){
    // Never echo the message, source line, local path or user-provided data.
    const frames=(error.stack??'').split('\n').filter(s=>/^\s+at /.test(s))
    const locations=frames.flatMap(line=>{
      const match=/\/dist\/((?:adapters\/(?:codex\/|dsh\/|antigravity\/)?)?[a-zA-Z]+\.js:\d+:\d+)\)?$/.exec(line)
      return match?[match[1]]:[]
    })
    console.error('Debug:',error instanceof UsageError?'usage':'analysis',...locations.slice(0,6))
  }
  process.exitCode=1
})
