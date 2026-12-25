import {demoLogs} from '../dist/demo.js'
import {codexLog as sampleLog} from './codexFixture.mjs'
import {execFileSync,spawn} from 'node:child_process'
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname,resolve,basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'

const browser=process.env.BROWSER_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe'
const dir=mkdtempSync(join(tmpdir(),'autopsy-browser-'))
process.on('exit',()=>{
  if(dirname(resolve(dir))===resolve(tmpdir()) && basename(dir).startsWith('autopsy-browser-'))
    rmSync(dir,{recursive:true,force:true,maxRetries:3})
})
const file=join(dir,'demo.html')
execFileSync(process.execPath,['dist/cli.js','--demo','--no-open','--out',file])
const codexLog=join(dir,'synthetic.jsonl')
const synthetic=sampleLog().map(row=>JSON.stringify(row)).join('\n')
writeFileSync(codexLog,synthetic)
const codexFile=join(dir,'codex.html')
execFileSync(process.execPath,['dist/cli.js','--source','codex','--path',codexLog,'--no-open','--out',codexFile])
const dshLog=join(dir,'session.v4.jsonl'),dshFile=join(dir,'dsh.html')
writeFileSync(dshLog,[
  {type:'session',version:4,id:'PRIVATE-dsh'},
  {type:'user/message',data:{source:{kind:'user'}}},
  {type:'assistant/message',time:1700000000000,data:{message:{source:{model:'deepseek-flash'}},
    usage:{inputTokens:12,outputTokens:5,cacheReadTokens:3,cacheWriteTokens:0,totalTokens:20}}}
].map(x=>JSON.stringify(x)).join('\n'))
execFileSync(process.execPath,['dist/cli.js','--source','dsh','--path',dshLog,'--no-open','--out',dshFile])
function checks(synthetic,antigravity){
  const el=id=>document.getElementById(id)
  const check=(ok,msg)=>{if(!ok)throw Error(msg)}
  async function waitFor(ready,label){
    const deadline=performance.now()+5000
    while(!ready()){
      if(performance.now()>=deadline)throw Error('Timed out waiting for '+label)
      await new Promise(resolve=>setTimeout(resolve,16))
    }
  }
  async function run(){
    function platform(key){
      const select=el('platform')
      select.value=key
      select.dispatchEvent(new Event('change'))
      check(el('platform').value===key&&document.activeElement===el('platform'),'platform selection and focus')
    }
    const sources=JSON.parse(el('data').textContent).sources
    if(sources.includes('dsh')){
      const mixed=sources.length===3,toggle=el('showMessages'),panel=el('conversation')
      if(mixed){
        check(el('period').textContent.includes('Antigravity · Codex · DSH'),'three sources')
        check(Array.from(el('platform').options,o=>o.text).join('|')==='All|Antigravity|Codex|DSH'&&el('session').length===4,'DSH filter')
        platform('dsh')
        check(el('coverage').textContent.includes('Compressed DSH logs skipped'),'DSH warning')
        check(el('coverage').textContent.includes('S05 · Unreadable DSH log'),'anonymous DSH warning')
      }else check(!el('sourceFilter').childElementCount,'single source hidden')
      el('timelineBox').open=true
      check(el('session').length===1&&el('period').textContent.startsWith('DeepSeek Harness'),'DSH name')
      check(toggle.disabled&&!el('folder-dsh')&&!panel.lastChild.shadowRoot.textContent,'DSH private area')
      check(panel.innerText.includes('does not yet support'),'English DSH fallback')
      el('language').click()
      check(panel.innerText.includes('DeepSeek Harness 暂不支持在报告中查看原文'),'Chinese DSH fallback')
      check(document.documentElement.scrollWidth<=innerWidth,'DSH overflow')
      if(mixed){
        platform('codex')
        check(!toggle.disabled&&!el('coverage').textContent.includes('已跳过 DSH'),'Codex restored')
        platform('antigravity')
        check(el('session').length===2&&el('platform').selectedOptions[0].text==='Antigravity','Antigravity platform')
        platform('all')
        check(el('session').length===4,'three sources restored')
      }
      check(!performance.getEntriesByType('resource').some(r=>/^https?:/.test(r.name)),'DSH external request')
      return 'PASS '+innerWidth
    }
    if(sources.length===1&&sources[0]==='codex'){
      check(el('period').textContent.startsWith('Codex'),'single subtitle')
      check(!el('sourceFilter').childElementCount,'single source hidden')
      const toggle=el('showMessages')
      const shadow=el('conversation').lastChild.shadowRoot
      check(!toggle.checked&&!toggle.disabled&&!shadow.textContent,'Codex opt-in')
      toggle.click()
      async function choose(n,folder=false){
        const input=el('conversation').querySelectorAll('input[type=file]')[folder?1:0]
        const files=new DataTransfer()
        for(let i=0;i<n;i++)files.items.add(new File([synthetic],'test'+i+'.jsonl'))
        input.files=files.files
        check(input.files.length===n,'fixture file count')
        await input.onchange(new Event('change'))
      }
      await choose(1)
      check(shadow.textContent.includes('Fictional question')&&shadow.textContent.includes('Fictional answer'),'visible messages')
      check(!shadow.querySelector('b')&&!shadow.textContent.includes('HIDDEN-')&&shadow.textContent.includes('Command'),'safe text')
      el('language').click()
      check(shadow.textContent.includes('最终回答'),'localized answer')
      await choose(2,true)
      check(!shadow.textContent&&el('conversation').textContent.includes('未能唯一匹配'),'duplicate file refusal')
      await choose(1,true)
      check(shadow.textContent.includes('Fictional answer'),'folder matching')
      const folder=el('folder-codex').querySelector('input[webkitdirectory]')
      const unrelated=new DataTransfer()
      unrelated.items.add(new File(['unrelated'],'notes.txt'))
      folder.files=unrelated.files
      await folder.onchange(new Event('change'))
      check(el('folder-codex').textContent.includes('未找到日志') && el('folder-codex').textContent.includes('1 / 1') &&
        shadow.textContent.includes('Fictional answer'),'preserve matches on wrong folder')
      toggle.click()
      check(!shadow.textContent,'Codex clear')
      check(document.documentElement.scrollWidth<=innerWidth,'Codex overflow')
      return 'PASS '+innerWidth
    }
    if(sources.includes('codex')){
      const session=el('session'),toggle=el('showMessages'),shadow=el('conversation').lastChild.shadowRoot
      const change=i=>{session.selectedIndex=i;session.dispatchEvent(new Event('change'))}
      const ag=el('folder-antigravity'),cx=el('folder-codex')
      const count=()=>el('stats').querySelector('strong').textContent
      check(session.querySelectorAll('optgroup').length===2 && count()==='3','grouped sessions')
      check(!toggle.checked && !toggle.disabled && !el('planScope').checked,'opt-in by default')
      check(ag.querySelector('code').textContent==='%USERPROFILE%\\.gemini\\antigravity\\brain' &&
        cx.querySelector('code').textContent==='%USERPROFILE%\\.codex\\sessions','Windows paths')
      const copies=[]
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async path=>copies.push(path)}})
      for(const panel of [ag,cx])panel.querySelector('.quiet').click()
      check(copies.join('|')===[ag,cx].map(p=>p.querySelector('code').textContent).join('|'),'copy paths')
      el('plan').querySelector('.quiet').click()
      check(el('timelineBox').open && document.activeElement===session,'change conversation shortcut')
      el('plan').querySelector('.viewChat').click()
      check(ag.classList.contains('needed') && document.activeElement===ag.querySelector('button') && !toggle.checked,'highlight only')
      el('planScope').click()
      check(el('planScope').checked && el('planCaption').textContent.includes('S01'),'scope')
      async function load(panel,text,name){
        const input=panel.querySelector('input[webkitdirectory]')
        const files=new DataTransfer()
        files.items.add(new File([text],name))
        input.files=files.files
        Object.defineProperty(input.files[0],'webkitRelativePath',{value:'brain/example/.system_generated/logs/'+name})
        await input.onchange(new Event('change'))
      }
      await load(cx,synthetic,'example.jsonl')
      check(cx.textContent.includes('1 / 1') && !shadow.textContent && toggle.checked,'match Codex first')
      await load(ag,antigravity,'transcript.jsonl')
      check(ag.textContent.includes('1 / 2') && shadow.textContent.includes('Review the example'),'match both')
      change(2)
      check(el('title').textContent.includes('No obvious issues') && !el('plan').querySelector('article'),'single-session title')
      check(!shadow.textContent && el('planCaption').textContent.includes('S03'),'clear stale and update scope')
      check(el('period').textContent.includes('Antigravity · Codex'),'mixed subtitle')
      const drawn=[]
      const ctx=el('preview').getContext('2d')
      const draw=ctx.fillText.bind(ctx)
      ctx.fillText=(text,...args)=>{drawn.push(text);draw(text,...args)}
      el('share').click()
      check(drawn.some(x=>x.includes('Antigravity · Codex')),'mixed card')
      el('scope').selectedIndex=1
      el('scope').dispatchEvent(new Event('change'))
      check(drawn.some(x=>x.includes('/   Codex')),'Codex card')
      el('close').click()
      el('usage-days').click()
      check(el('platform').length===3,'only available platforms')
      platform('codex')
      check(count()==='1' && session.length===1 && !el('planScope').checked && !el('plan').querySelector('article'),'Codex filter')
      check(el('coverage').textContent.includes('S03') && !el('usage').textContent.includes('S01'),'coverage and trend')
      check(el('coverage').firstChild.textContent.includes('Record issues in 1 conversation') &&
        el('coverage').querySelector('summary small').textContent.startsWith('2 notes'),'count affected conversations once')
      check(el('stats').querySelectorAll('strong')[1].textContent==='1','filtered requests')
      el('usage-prompts').click()
      check(el('usage').querySelectorAll('button.usageRow').length===1,'filtered usage')
      el('usage').querySelector('button.usageRow').click()
      check(el('question').textContent.includes('S03'),'filtered question')
      el('language').click()
      check(cx.textContent.includes('已匹配 1 / 1') && el('conversation').textContent.includes('上传'),'localized match')
      check(el('coverage').firstChild.textContent.includes('1 个会话存在记录异常') &&
        el('coverage').firstChild.textContent.includes('发现 2 项提示'),'localized coverage')
      platform('antigravity')
      check(el('stats').querySelectorAll('strong')[1].textContent==='13' && el('stats').textContent.includes('其中 12 次有完整用量记录'),'partial usage coverage')
      check(count()==='2' && session.length===2 && el('question').hidden && !el('coverage').textContent.includes('S03'),'Antigravity filter')
      check(el('plan').querySelector('article') && ag.textContent.includes('1 / 2'),'restore cards and files')
      platform('all')
      check(count()==='3' && session.length===3 && cx.textContent.includes('1 / 1'),'all sources restored')
      toggle.click()
      check(!toggle.checked&&!shadow.textContent&&cx.textContent.includes('0 / 1')&&ag.textContent.includes('0 / 2'),'clear both')
      check(!performance.getEntriesByType('resource').some(r=>/^https?:/.test(r.name)),'mixed external request')
      check(document.documentElement.scrollWidth<=innerWidth,'mixed overflow')
      return 'PASS '+innerWidth
    }
    const switchMode=index=>{
      el('mode').selectedIndex=index
      el('mode').dispatchEvent(new Event('change'))
    }
    const card=()=>document.querySelector('#plan article')
    check(el('mode').selectedIndex===0 && !el('timelineBox').open && !el('diagnostics').open,'beginner defaults')
    check(el('period').textContent.includes('Local dates'),'local reporting period')
    check(el('title').textContent.startsWith('Start here') && el('stats').children.length===4,'overview')
    check(el('coverage').firstChild.textContent.includes('No issues flagged') &&
      getComputedStyle(card().querySelector('h3')).fontSize==='20px','beginner coverage and issue title')
    check(card().textContent.includes('Why it matters') && !el('plan').querySelector('.ruleText'),'beginner advice')
    el('generate').click()
    check(el('stats').textContent.includes('2,000 tokens') && el('stats').textContent.includes('12 measured requests'),'reuse thresholds')
    const review=el('rules').querySelector('pre').textContent
    const destination=el('rules').querySelector('.promptWhere').textContent
    for(const hint of document.querySelectorAll('.actions .promptWhere, #rules .promptWhere')){
      const style=getComputedStyle(hint)
      check(style.color==='rgb(83, 105, 109)' && style.fontWeight==='400' && style.marginTop==='6px' &&
        style.marginBottom===(hint.closest('#rules')?'10px':'0px'),'neutral paste guidance')
    }
    const section=getComputedStyle(card().querySelector('b'))
    check(section.fontSize==='13px' && section.color==='rgb(9, 107, 93)' &&
      getComputedStyle(card().querySelector('.issueTitle')).marginBottom==='8px','beginner heading hierarchy')
    check(destination.includes('new conversation in the same project') && !review.includes(destination),'review destination outside prompt')
    check(card().querySelector('.copyPrompt + .promptWhere').textContent.includes('handoff summary'),'original conversation guidance')
    check([...document.querySelectorAll('#plan .promptWhere')].some(x=>x.textContent.includes('new or existing conversations')),'long output guidance')
    check(review.startsWith('Read only') && review.includes('No rule needed') && !/S0\d|AGENTS|\.md/.test(review),'anonymous review')
    el('rules').close()
    switchMode(1)
    check(el('inspect').querySelector('details:last-child').open,'expert evidence default')
    check(getComputedStyle(card().querySelector('h3')).fontSize==='17px','expert title unchanged')
    el('inspect').querySelector('details:last-child').open=false
    switchMode(0)
    switchMode(1)
    check(!el('inspect').querySelector('details:last-child').open,'keep collapsed request evidence')
    switchMode(0)
    const usageRows=()=>document.querySelectorAll('#usage button.usageRow')
    el('origin-system').click()
    check(usageRows().length===1,'system origin')
    usageRows()[0].click()
    check(el('conversation').textContent.includes('System start'),'system timeline')
    el('origin-unlinked').click()
    check(!usageRows().length && el('usage').textContent.includes('Every measured request'),'empty unknown')
    el('origin-prompts').click()
    check(usageRows().length===7,'question pagination')
    document.querySelector('.usageFoot button:last-child').click()
    check(el('usage-page').selectedIndex===1,'next usage page')
    el('usage-models').click()
    check(usageRows().length===1 && usageRows()[0].textContent.includes('gemini'),'model totals')
    el('usage-days').click()
    check(usageRows().length>0 && usageRows()[0].textContent.includes('2026-05'),'local history')
    document.querySelector('.dayBar').click()
    check(document.activeElement.classList.contains('usageRow'),'daily chart navigation')
    el('usage-prompts').click()
    const peak=usageRows()[0].title.split('#').pop()
    usageRows()[0].click()
    check(el('timelineBox').open && el('conversation').textContent.includes('#'+peak) && !el('showMessages').checked,'usage jump')
    const question=el('question')
    check(!question.hidden && document.activeElement===el('questionTitle') && question.querySelectorAll('.traceRow').length===2,'question steps')
    check(question.textContent.includes('34,724') && question.textContent.includes('Unattributed') && !question.textContent.includes('Can you verify'),'question summary')
    check(question.querySelector('[aria-current]').textContent.includes('#29'),'question peak')
    question.querySelector('.traceNotes button').click()
    check(document.activeElement===question.querySelector('[aria-current]'),'locate peak')
    question.querySelector('.traceRow:last-child button').click()
    check(el('conversation').textContent.includes('#32') && !el('showMessages').checked,'question timeline jump')
    el('language').click()
    check(question.textContent.includes('提问详情') && question.querySelector('[aria-current]').textContent.includes('#32'),'localized question')
    el('generate').click()
    check(el('rules').querySelector('pre').textContent.startsWith('本轮只读不改文件') && card().textContent.includes('为什么值得看'),'Chinese review')
    el('rules').close()
    check(card().querySelector('.promptWhere').textContent.includes('回到原对话发送') &&
      el('rules').querySelector('.promptWhere').textContent.includes('同一项目中新开一个对话'),'Chinese paste guidance')
    const plain=document.querySelector('#plan .example .plain')
    const evidenceToggle=plain.querySelector('button')
    check(plain.textContent.includes('要紧吗') && plain.lastChild.hidden,'plain summary')
    evidenceToggle.click()
    check(!plain.lastChild.hidden && plain.lastChild.textContent.includes('31,310'),'expand numeric evidence')
    evidenceToggle.click()
    check(plain.lastChild.hidden,'collapse numeric evidence')
    el('language').click()
    check(question.scrollWidth<=question.clientWidth && question.querySelector('.traceList').scrollWidth<=question.querySelector('.traceList').clientWidth,'question overflow')
    question.querySelector('.traceEvents button').click()
    check(el('targetEvidence').open && el('targetEvidence').textContent.includes('#29'),'question evidence')
    const eventButtons=[...question.querySelectorAll('.traceEvents button')]
    check(eventButtons.some(b=>b.textContent.includes('Possible repeat read')),'possible repeat in trace')
    eventButtons.find(b=>b.textContent.includes('Group output')&&b.textContent.includes('10,176')).click()
    check(el('targetEvidence').textContent.includes('10,176'),'group evidence from a question')
    question.querySelector('.row button').click()
    check(question.hidden && document.activeElement===usageRows()[0],'return to question')
    usageRows()[0].click()
    el('origin-system').click()
    check(question.hidden && !question.childElementCount,'clear question on scope change')
    el('origin-prompts').click()
    el('diagnostics').open=false
    check(card().querySelector('textarea').value && card().querySelectorAll('li').length===3,'prompt and manual guide')
    check(!el('showMessages').checked,'private by default')
    card().querySelector('.viewChat').click()
    check(!el('showMessages').checked && el('conversation').textContent.includes('#29'),'conversation opt-in')
    const writes=[]
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{writes.push(text)}}})
    card().querySelector('textarea').value='custom prompt'
    card().querySelector('textarea').dispatchEvent(new Event('input'))
    card().querySelector('.copyPrompt').click()
    await waitFor(()=>!card().querySelector('.copyPrompt').disabled,'clipboard write')
    check(writes[0]==='custom prompt','editable prompt')
    navigator.clipboard.writeText=async()=>{throw Error('denied')}
    card().querySelector('.copyPrompt').click()
    await waitFor(()=>card().querySelector('.how').open,'manual copy fallback')
    check(card().querySelector('.how').open && card().querySelector('textarea').selectionEnd===13,'manual copy fallback')
    check(document.documentElement.scrollWidth<=innerWidth,'beginner overflow')
    el('inspect').querySelector('details:last-child').open=true
    el('findings').querySelector('details').open=false
    switchMode(1)
    check(card().querySelector('.how').open && !el('findings').querySelector('details').open,'preserve plan and findings')
    check(el('timelineBox').open && el('diagnostics').open && el('inspect').querySelector('details:last-child').open,'expert details')
    switchMode(0)
    check(card().querySelector('.how').open && el('inspect').querySelector('details:last-child').open,'preserve inspect and plan')
    check(card().querySelector('textarea').value==='custom prompt','draft across modes')
    check(el('conversation').textContent.includes('#29'),'mode selection')
    const stats=el('stats').firstChild
    el('coverage').open=true
    check(el('coverage').textContent.includes('Tool result matching'),'matching summary')
    el('coverage').open=false
    const session=el('session')
    const change=i=>{session.selectedIndex=i;session.dispatchEvent(new Event('change'))}
    const messages=()=>el('conversation').lastChild.shadowRoot.textContent
    el('showMessages').click()
    await waitFor(()=>messages().includes('Review the example'),'first prompt')
    check(messages().includes('Review the example'),'first prompt')
    change(1)
    check(!messages(),'clear stale prompt')
    await waitFor(()=>messages().includes('sample build'),'second prompt')
    check(messages().includes('sample build'),'second prompt')
    check(el('stats').firstChild===stats,'global redraw')
    const more=document.querySelector('#plan .moreExamples')
    check(!more.open && more.querySelectorAll('.example').length===4,'five examples')
    more.querySelector('summary').click()
    more.querySelector('.example summary').click()
    check(more.open && more.querySelector('details').open,'example explanation')
    more.querySelector('button').click()
    check(session.selectedIndex===2 && el('targetEvidence').open && el('targetEvidence').textContent.includes('#29'),'cross-session jump')
    el('language').click()
    check(document.querySelector('#plan .moreExamples').open && document.querySelector('#plan .moreExamples details').open,'example state')
    el('language').click()
    change(0)
    for(const i of [0,1,3,2])el('tab'+i).click()
    const details=document.querySelectorAll('#findings details')
    check(details.length>1 && !details[1].querySelector('.evidence'),'lazy')
    details[0].open=false
    details[1].open=true
    await waitFor(()=>details[1].querySelector('.evidence'),'expanded evidence')
    check(details[1].querySelector('.evidence'),'expanded')
    el('coverage').open=true
    const nav=el('nav').firstChild.textContent.split('·').pop()
    el('language').click()
    await waitFor(()=>document.querySelectorAll('#findings details')[1]?.querySelector('.evidence') &&
      messages().includes('Review the example'),'localized evidence and selection')
    const after=document.querySelectorAll('#findings details')
    check(el('coverage').textContent.includes('工具返回匹配'),'localized matching summary')
    check(document.documentElement.lang==='zh-CN' && el('coverage').open && !after[0].open && after[1].open && after[1].querySelector('.evidence'),'restore')
    check(el('nav').firstChild.textContent.endsWith(nav)&&messages().includes('Review the example'),'selection')
    el('showMessages').click()
    check(!messages(),'privacy')
    document.querySelector('#plan article .viewEvidence').click()
    check(el('targetEvidence').open,'jump')
    el('language').click()
    check(el('targetEvidence').open && el('targetEvidence').querySelector('.evidence'),'restore evidence')
    el('generate').click()
    check(el('rules').open,'rules')
    el('rules').close()
    el('share').click()
    check(el('modal').open,'share')
    el('close').click()
    switchMode(0)
    const group=[...document.querySelectorAll('#plan article')].find(x=>x.querySelector('h3').textContent.includes('A group returned'))
    check(group && group.textContent.includes('40,704') && group.textContent.includes('10,176') && !group.querySelector('.ruleText'),'group totals')
    group.querySelector('.viewEvidence').click()
    check(el('targetEvidence').textContent.includes('#29') && el('targetEvidence').textContent.includes('10,176'),'group evidence')
    el('moreActions').click()
    const suspected=[...document.querySelectorAll('#plan article')].find(x=>x.querySelector('h3').textContent.includes('may have read'))
    check(suspected && !suspected.querySelector('.ruleText') && suspected.textContent.includes('Worth checking'),'suspected card')
    suspected.querySelector('.viewEvidence').click()
    check(el('targetEvidence').textContent.includes('Possible repeat read'),'possible repeat evidence')
    el('moreActions').click()
    check(document.documentElement.scrollWidth<=innerWidth,'overflow')
    check(!performance.getEntriesByType('resource').some(r=>/^https?:/.test(r.name)),'external request')
    return 'PASS '+innerWidth
  }
  run().catch(err=>'FAIL '+err.message).then(result=>parent.postMessage(result,'*'))
}
// Add synthetic sessions only in this browser fixture to exercise the five-case limit.
const demo=readFileSync(file,'utf8').replace(/(<script type="application\/json" id="data">)(.*?)(<\/script>)/,(_,start,json,end)=>{
  const report=JSON.parse(json)
  for(let i=3;i<=7;i++){
    const sample=structuredClone(report.sessions[0])
    sample.id='S0'+i
    sample.turns[0].uncachedInput+=i
    if(i===7)for(const turn of sample.turns){delete turn.promptStep;turn.systemStarted=true}
    report.sessions.push(sample)
  }
  report.sessions[0].findings.push({rule:'suspectedDuplicate',step:29,previous:1,confidence:'uncertain',
    evidence:{start:1,end:10,whole:false,offset:null,overlapLines:10,attribution:'inferred'}})
  const group=report.sessions[0].findings.find(f=>f.rule==='carry' && f.step===29 && f.evidence.attribution==='unattributed')
  Object.assign(group.evidence,{estimate:10176,chars:40704,carry:10176})
  return start+JSON.stringify(report).replaceAll('<','\\u003c')+end
}).replace('</body>','<script>('+checks.toString()+')()</script></body>')
const offline=readFileSync(codexFile,'utf8')
const mixed=offline.replace(/(<script type="application\/json" id="data">)(.*?)(<\/script>)/,(_,start,json,end)=>{
  const report=JSON.parse(json)
  const ag=JSON.parse(readFileSync(file,'utf8').match(/id="data">(.*?)<\/script>/)[1])
  report.sources=['antigravity','codex']
  report.sessions[0].id='S03'
  report.sessions[0].warnings.push('unknown-event','gap')
  const other=ag.sessions[1]
  other.turns.push({...other.turns.at(-1),step:other.turns.at(-1).step+1,uncachedInput:null,cacheRead:null,calls:[],results:[]})
  other.summary.requests++
  ag.summary.requests++
  report.sessions=[ag.sessions[0],report.sessions[0],ag.sessions[1]]
  for(const k of ['requests','complete','uncachedInput','cacheRead'])report.summary[k]+=ag.summary[k]
  report.summary.hitRate=report.summary.cacheRead/(report.summary.uncachedInput+report.summary.cacheRead)
  return start+JSON.stringify(report).replaceAll('<','\\u003c')+end
}).replace('</body>','<script>('+checks.toString()+')('+JSON.stringify(synthetic)+','+JSON.stringify(demoLogs()[0].join('\n'))+')</script></body>')
assert.doesNotMatch(offline,/Fictional question|Fictional answer|HIDDEN-/)
const single=offline.replace('</body>','<script>('+checks.toString()+')('+JSON.stringify(synthetic)+')</script></body>')
const dsh=readFileSync(dshFile,'utf8').replace('</body>','<script>('+checks.toString()+')()</script></body>')
assert.doesNotMatch(dsh,/PRIVATE-dsh/)
const triple=mixed.replace(/(<script type="application\/json" id="data">)(.*?)(<\/script>)/,(_,start,json,end)=>{
  const report=JSON.parse(json),sample=JSON.parse(dsh.match(/id="data">(.*?)<\/script>/)[1])
  report.sources.push('dsh')
  report.warnings.push('dsh-compressed-skipped','dsh-unreadable-S05')
  report.sessions.push({...sample.sessions[0],id:'S04'})
  for(const k of ['requests','complete','uncachedInput','cacheRead'])report.summary[k]+=sample.summary[k]
  report.summary.hitRate=report.summary.cacheRead/(report.summary.uncachedInput+report.summary.cacheRead)
  return start+JSON.stringify(report).replaceAll('<','\\u003c')+end
})
// Virtual time can expire before File.text() completes. Use a private DevTools
// pipe to receive the iframe result in real time, with the same 30s process limit.
async function runBrowser(width){
  const chrome=spawn(browser,['--headless','--no-first-run','--disable-background-networking','--disable-extensions',
    '--user-data-dir='+join(dir,'profile'),'--window-size='+width+',900','--force-device-scale-factor=1',
    '--remote-debugging-pipe','about:blank'],{timeout:30000,windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']})
  const input=chrome.stdio[3],output=chrome.stdio[4]
  const closed=new Promise((resolve,reject)=>{
    chrome.once('error',reject)
    chrome.once('close',resolve)
  })
  // Chrome frames each UTF-8 protocol message with a trailing NUL.
  const result=new Promise((resolve,reject)=>{
    const send=(id,method,params,sessionId)=>input.write(JSON.stringify({id,method,params,sessionId})+'\0')
    let session,buffer=''
    input.on('error',reject)
    output.on('error',reject)
    output.setEncoding('utf8').on('data',chunk=>{
      const frames=(buffer+chunk).split('\0')
      buffer=frames.pop()
      try{
        for(const frame of frames){
          const msg=JSON.parse(frame)
          if(msg.error)throw Error(msg.error.message)
          if(msg.id===1)send(2,'Target.attachToTarget',{targetId:msg.result.targetId,flatten:true})
          if(msg.id===2){
            session=msg.result.sessionId
            send(3,'Runtime.enable',{},session)
          }
          if(msg.id===3)send(4,'Runtime.addBinding',{name:'reportFixtureResult'},session)
          if(msg.id===4)send(5,'Page.navigate',{url:pathToFileURL(file).href},session)
          if(msg.id===5&&msg.result.errorText)throw Error(msg.result.errorText)
          if(msg.sessionId===session&&msg.method==='Runtime.bindingCalled'&&msg.params.name==='reportFixtureResult')
            resolve(msg.params.payload)
        }
      }catch(error){reject(error)}
    })
    send(1,'Target.createTarget',{url:'about:blank'})
  })
  try{
    return await Promise.race([result,closed.then(code=>{throw Error('Chrome exited before reporting a result (exit '+code+')')})])
  }finally{
    if(input.writable)input.write(JSON.stringify({id:6,method:'Browser.close'})+'\0')
    await closed
  }
}
for(const fixture of [demo,mixed,single,dsh,triple]){
  const child=join(dir,'fixture.html')
  writeFileSync(child,fixture)
  for(const width of [1320,360]){
    writeFileSync(file,'<!doctype html><body><script>onmessage=e=>{if(e.source===frames[0])reportFixtureResult(e.data)}</script><iframe width="'+width+'" height="900" src="fixture.html"></iframe></body>')
    const result=await runBrowser(width)
    console.log(fixture===demo?'Antigravity':fixture===mixed?'Mixed':fixture===single?'Codex':fixture===dsh?'DSH':'Three sources',result)
    assert.equal(result,'PASS '+width)
  }
}
