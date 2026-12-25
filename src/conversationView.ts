import type { Report } from './types.js'
import type {matchConversation} from './conversation.js'

export function conversationView(report:Report,match:typeof matchConversation,
    t:(en:string,zh:string)=>string,label:(key:string)=>string,demo:(()=>string[][])|null){
  type Conversation=NonNullable<ReturnType<typeof match>>
  type Source=Report['sources'][number]
  const root=document.getElementById('conversation')!
  const toggle=document.createElement('input')
  toggle.type='checkbox'
  toggle.id='showMessages'
  toggle.autocomplete='off'
  toggle.checked=false
  const heading=document.createElement('div')
  heading.className='row'
  const title=document.createElement('h2')
  const control=document.createElement('label')
  control.htmlFor=toggle.id
  const controls=document.createElement('div')
  const note=document.createElement('p')
  const notice=document.createElement('p')
  notice.setAttribute('role','status')
  const body=document.createElement('div')
  // The private text is excluded from normal HTML serialization.
  const privateView=body.attachShadow({mode:'open'})
  const panels=document.createElement('div')
  panels.className='folders'
  controls.append(note,panels,notice)
  heading.append(title,toggle,control)
  root.append(heading,controls,body)
  let sid='',index=0,selection=0,loading=false,readFailed=false
  let active:Conversation|null=null
  const localTime=(time:string|null)=>time?new Date(time).toLocaleString(t('en-GB','zh-CN'),{hour12:false}):'—'

  function picker(key:'antigravity'|'codex'){
    const codex=key==='codex',name=codex?'Codex':'Antigravity'
    const sessions=report.sessions.filter(s=>s.source===key)
    const path=codex?'%USERPROFILE%\\.codex\\sessions':'%USERPROFILE%\\.gemini\\antigravity\\brain'
    const box=document.createElement('div')
    box.className='folder'
    box.id='folder-'+key
    const dir=document.createElement('input'),file=document.createElement('input')
    for(const input of [dir,file]){
      input.type='file'
      input.hidden=true
      input.autocomplete='off'
      input.onchange=()=>load(input)
    }
    dir.setAttribute('webkitdirectory','')
    file.accept='.jsonl'
    const folder=document.createElement('button'),one=document.createElement('button')
    folder.hidden=!('webkitdirectory' in dir)
    folder.onclick=()=>dir.click()
    one.onclick=()=>file.click()
    const status=document.createElement('small')
    status.setAttribute('role','status')
    const code=document.createElement('code')
    code.textContent=path
    const copy=document.createElement('button')
    copy.className='quiet'
    copy.onclick=async()=>{
      try{
        await navigator.clipboard.writeText(path)
        copy.textContent=t('Copied','已复制')
      }catch{
        const range=document.createRange()
        range.selectNodeContents(code)
        const selection=window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
        copy.textContent=t('Copy the selected path manually','请手动复制选中的路径')
      }
    }
    box.append(folder,one,status,code,copy,dir,file)
    if(sessions.length&&!demo)panels.append(box)
    const files=new Map<string,File|null>()
    let revision=0,skipped=0,indexing=false,attempted=false,empty=false
    function clear(){
      revision++
      files.clear()
      dir.value=file.value=''
      empty=attempted=indexing=false
      skipped=0
    }
    function record(id:string,f:File){
      if(files.has(id)){files.set(id,null);skipped++}
      else files.set(id,f)
    }
    function example(rows:string[][]){
      attempted=true
      for(const lines of rows){
        const text=lines.join('\n')
        const c=match(text,sessions,false)
        if(c)record(c.id,new File([text],'transcript.jsonl'))
      }
    }
    async function load(input:HTMLInputElement){
      if(toggle.disabled||!input.files)return
      const list=Array.from(input.files).filter(f=>codex?f.name.toLowerCase().endsWith('.jsonl'):f.name==='transcript.jsonl'&&
        (input===file||f.webkitRelativePath.endsWith('/.system_generated/logs/transcript.jsonl')))
      if(!list.length){
        input.value=''
        empty=true
        update()
        return
      }
      clear()
      toggle.checked=true
      const token=revision
      attempted=indexing=true
      if(current()?.key===key)resetMessage()
      paint()
      for(const f of list){
        try{
          const text=await f.text()
          if(token!==revision)return
          const c=match(text,sessions,false)
          if(c)record(c.id,f)
          else skipped++
        }catch{
          if(token!==revision)return
          skipped++
        }
      }
      indexing=false
      if(current()?.key===key)await readCurrent()
      else paint()
    }
    function update(){
      folder.textContent=t('Choose '+name+' folder','选 '+name+' 文件夹')
      one.textContent=folder.hidden?t('Choose '+name+' file','选 '+name+' 文件'):t('Single file','选单个文件')
      one.setAttribute('aria-label',t('Choose one '+name+' file','选单个 '+name+' 文件'))
      folder.disabled=one.disabled=toggle.disabled||indexing
      copy.textContent=t('Copy path','复制路径')
      copy.setAttribute('aria-label',t('Copy '+name+' path','复制 '+name+' 路径'))
      const count=Array.from(files.values()).filter(Boolean).length
      status.textContent=(indexing?t('Matching… ','正在匹配… '):t('Matched ','已匹配 '))+count+' / '+sessions.length+
        (empty?t(' · No log files found. Choose another folder.',' · 未找到日志文件，请重新选择文件夹。'):'')+
        (skipped?t(' · Some logs were unreadable, unmatched or conflicting.',' · 部分日志不可读、未匹配或有冲突。'):'')
      box.classList.toggle('needed',current()?.key===key&&!files.get(sid))
    }
    return {key,files,sessions,clear,example,update,button:folder.hidden?one:folder,
      get attempted(){return attempted},get indexing(){return indexing}}
  }
  const pickers:Partial<Record<Source,ReturnType<typeof picker>>>={antigravity:picker('antigravity'),codex:picker('codex')}
  const current=()=>{
    const source=report.sessions.find(s=>s.id===sid)?.source
    return source&&pickers[source]
  }
  function resetMessage(){
    selection++
    loading=readFailed=false
    active=null
    privateView.replaceChildren()
  }
  function clear(){
    resetMessage()
    for(const p of Object.values(pickers))p.clear()
  }
  async function readCurrent(){
    resetMessage()
    const token=selection,p=current()
    if(!p){paint();return}
    const source=p.indexing?null:p.files.get(sid)
    loading=!!source
    paint()
    if(!source)return
    try{
      const text=await source.text()
      if(token!==selection)return
      const c=match(text,p.sessions)
      if(c?.id===sid)active=c
      else p.files.delete(sid)
    }catch{
      if(token!==selection)return
      readFailed=true
      p.files.delete(sid)
    }
    loading=false
    paint()
  }
  toggle.onchange=()=>{
    clear()
    if(toggle.checked&&demo){
      current()?.example(demo())
      void readCurrent()
    }else paint()
  }
  window.addEventListener('pagehide',()=>{toggle.checked=false;clear();paint()})
  function paint(){
    const s=report.sessions.find(x=>x.id===sid),r=s?.turns[index]
    root.hidden=!r
    privateView.replaceChildren()
    const p=current(),codex=p?.key==='codex'
    title.textContent=t('Conversation','对话定位')+' · '+sid+' · '+t('Request ','第 ')+(index+1)+t('',' 次模型请求')+' · #'+r?.step
    if(r?.systemStarted)title.textContent+=t(' · System start',' · 系统消息启动')
    control.textContent=t('Show original messages','显示对话原文')
    toggle.hidden=!p
    if(!p){
      toggle.disabled=controls.hidden=true
      control.textContent=t('DeepSeek Harness does not yet support viewing original messages in reports.','DeepSeek Harness 暂不支持在报告中查看原文')
      return
    }
    toggle.disabled=!demo&&location.protocol!=='file:'
    if(toggle.disabled)control.textContent=t('Open the local HTML file to view messages','请在本机打开 HTML 文件查看对话')
    controls.hidden=toggle.disabled||!!demo&&!toggle.checked
    note.textContent=demo?t('Fictional messages only.','仅展示虚构的演示消息。'):t(
      'The browser may say “Upload”. You can confirm. Files are read locally and never sent online.',
      '浏览器弹窗可能显示「上传」，放心点确定，文件仅在本机读取，不会联网。')
    for(const item of Object.values(pickers))item.update()
    notice.textContent=demo?'':t('Choosing a file or folder turns on messages. Turn off before screen sharing to clear both sources.',
      '选择文件或文件夹会开启原文显示。分享屏幕前请关闭开关，清空已加载的原文和文件选择。')
    if(!toggle.checked||!s||!r)return
    const c=active
    if(loading||p.indexing)notice.textContent=t('Matching requests…','正在匹配请求…')
    else if(readFailed)notice.textContent=t('Cannot read the log. Select it again.','无法读取日志，请重新选择。')
    else if(p.attempted&&!c)notice.textContent=t('No unique match. Choose the original main log or rescan.','未能唯一匹配当前会话，请选择原始主日志或重新扫描。')
    else if(c)notice.textContent=t('Local time · Turn off before sharing your screen to clear messages and file selections.','本地时间 · 分享屏幕前请关闭开关，清空原文和文件选择。')
    if(!c||loading)return
    const frame=c.frames[index],prev=c.frames[index-1],prior=s.turns[index-1]
    const add=(tag:string,text:string)=>{
      const el=document.createElement(tag)
      el.textContent=text
      privateView.append(el)
      return el
    }
    add('style','h3{font-size:16px;margin:10px 0}p{margin:6px 0;color:#466064}pre{font:inherit;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere;max-height:15em;overflow:auto;background:#eef7f5;border-radius:10px;padding:14px;margin:8px 0 16px} small{display:block;margin:8px 0;color:#53696d}')
    function message(name:string,m:typeof frame.prompt){
      if(!m){add('p',name+t(' · Unknown',' · 无法确认'));return}
      add('p',name+' · '+t('Message ','第 ')+m.number+t('',' 条消息')+' · #'+m.step+' · '+localTime(m.time)+(m.truncated?t(' · Truncated',' · 已截断'):''))
      add('pre',m.text||t('No message text available.','没有可用的消息正文。')).tabIndex=0
    }
    if(codex){
      if(frame.gap){
        add('p',t('Cannot confirm message ownership for this request.','无法确认本次请求的消息归属。'))
        return
      }
      message(t('User question','用户提问'),frame.prompt)
      for(const call of r.calls)add('small',t('Tool call · ','工具调用 · ')+label(call.category))
      if(frame.answer)message(frame.commentary?t('Progress update','进度说明'):t('Final answer','最终回答'),frame.answer)
      else add('p',t('No confirmed visible reply for this request.','本次请求没有可确认的可见回答。'))
      return
    }
    const first=c.first?.text
    add('h3',r.systemStarted?t('Started with a system message','会话由系统消息启动'):
      first?t('Opening message · ','首条消息 · ')+first.slice(0,72)+(first.length>72?'…':''):t('Opening message unavailable','首条消息无法确认'))
    if(prior){
      if(!prior.systemStarted)message(t('Previous request followed','上次请求对应的提问'),prev.prompt)
      add('p','#'+prior.step+' · '+localTime(prior.time)+' · '+t('Previous model request','上次模型请求'))
      for(const call of prior.calls)add('small',t('Tool call · ','工具调用 · ')+label(call.category)+(call.file?' '+call.file:''))
    }
    if(frame.gap)add('p',t('Missing steps. The sequence may be incomplete.','存在日志断点，期间操作可能不完整。'))
    for(const event of frame.events){
      if(event.message){
        message(event.message===frame.prompt?t('Current request followed','本次请求对应的提问'):t('Intervening message','期间提问'),event.message)
      }else{
        const name={result:t('Tool result','工具返回'),system:t('System event','系统事件'),compression:t('Context compression','上下文压缩'),other:t('Other event','其他事件'),user:''}
        add('small','#'+event.step+' · '+localTime(event.time)+' · '+name[event.kind])
      }
    }
    if(r.systemStarted)add('p',t('This request preceded the first user question.','这次请求发生时，还没有用户提问。'))
    else if(!frame.prompt)add('p',t('No confirmed prompt for this request.','无法确认本次请求对应的提问。'))
    else if(frame.prompt===prev?.prompt)add('p',t('No new message. The model continued the same task.','期间没有新提问，模型继续处理上一条消息。'))
    add('p','#'+r.step+' · '+localTime(r.time)+' · '+t('Current model request','本次模型请求'))
    for(const call of r.calls)add('small',t('Requested tool · ','本次请求调用 · ')+label(call.category)+(call.file?' '+call.file:''))

  }
  function show(id:string,i:number){
    const changed=sid!==id
    sid=id
    index=i
    if(changed)void readCurrent()
    else paint()
  }
  show.focusPicker=()=>{
    const p=current()
    if(!p){control.tabIndex=-1;control.focus();return}
    const target=!demo&&!toggle.disabled&&!p.files.get(sid)?p.button:toggle
    target.focus()
  }
  return show
}
