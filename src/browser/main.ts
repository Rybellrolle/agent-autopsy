import {ui,mode,session,byId,current,timelineBox,diagnostics,populateSessions} from './state.js'
import {chooseSession,redrawTimeline,inspectedSession,inspectedIndex} from './timeline.js'
import {refresh} from './overview.js'
import './share.js'

mode.onchange=()=>{
  const preserveInspect=timelineBox.open||current()?.id===inspectedSession&&ui.selected===inspectedIndex
  ui.expert=mode.selectedIndex===1
  timelineBox.open=diagnostics.open=ui.expert
  refreshWithState(preserveInspect)
}
timelineBox.ontoggle=()=>{if(timelineBox.open)redrawTimeline()}
byId('language').onclick=()=>{
  ui.chinese=!ui.chinese
  refreshWithState(true)
}
function refreshWithState(preserveInspect:boolean){
  const sections=['coverage','plan','inspect','findings']
  const states=sections.map(id=>Array.from(byId(id).querySelectorAll('details'),el=>el.open))
  const target=byId('targetEvidence')
  const position=target?Array.from(byId('findings').querySelectorAll('details')).indexOf(target as HTMLDetailsElement):-1
  refresh(states[sections.indexOf('findings')])
  sections.forEach((id,k)=>byId(id).querySelectorAll('details').forEach((el,i)=>{
    if(id!=='inspect'||preserveInspect)el.open=states[k][i]??el.open
    if(id==='findings'&&i===position){el.id='targetEvidence';el.tabIndex=-1}
  }))
}
populateSessions()
session.onchange=()=>chooseSession()
chooseSession(true)
let frame=0
window.addEventListener('resize',()=>{
  cancelAnimationFrame(frame)
  frame=requestAnimationFrame(redrawTimeline)
})
