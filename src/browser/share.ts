import {report,session,byId,t,num,rate,current,sources,sourceName,node} from './state.js'
import {cardData as project} from '../card.js'
import {label} from './labels.js'

const scope = byId('scope') as HTMLSelectElement
const modal = byId('modal') as HTMLDialogElement
const canvas = byId('preview') as HTMLCanvasElement
function preview(){
  const data=project(report,scope.selectedIndex===0?undefined:Number(session.value))
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#102d31'
  ctx.fillRect(0,0,1200,640)
  function line(str:string,x:number,y:number,size:number,color='#fff'){
    ctx.fillStyle=color
    ctx.font='600 '+size+'px system-ui'
    ctx.fillText(str,x,y,1060)
  }
  line('Agent Autopsy   /   '+(scope.selectedIndex===0?sources:sourceName([current()]))+(data.demo?t('    ·    DEMO','    ·    演示数据'):''),68,82,32,'#72e9bd')
  line(rate(data.hitRate),64,245,128)
  line(t('Cache hit rate','缓存命中率'),70,310,38)
  line(num(data.sessions)+t(' sessions',' 个会话'),690,159,36)
  line(num(data.requests)+t(' measured requests',' 次可计量请求'),690,230,32)
  line((data.requests?num(data.input):'—')+t(' input tokens',' 输入 Token'),690,300,32)
  ctx.fillStyle='#21464a'
  ctx.fillRect(60,372,1080,208)
  const rule=data.duplicates?'duplicate':data.drops?'drop':''
  line(rule?label(rule)+'   × '+num(data.duplicates||data.drops):t('Measured usage','实测用量'),90,452,44,'#72e9bd')
  line(data.duplicates?t('Read target lines first. Recheck after edits.','先读目标行，修改后复查。'):data.drops?t('Check model changes and request gaps.','检查模型变化和请求间隔。'):t('Compare similar sessions after changes.','更改后对照相似会话。'),90,526,31)
}
byId('share').onclick=()=>{
  byId('cardTitle').textContent=t('Share card','分享卡片')
  scope.options[0].text=t('All sessions','全部会话')
  scope.options[1].text=t('Selected session','所选会话')
  scope.options[1].disabled=!current()
  byId('download').textContent=t('Download PNG','下载 PNG')
  byId('close').textContent=t('Close','关闭')
  byId('notice').textContent=t('Anonymous totals only. Download to your device.','仅含匿名统计，可下载到本地。')
  modal.showModal()
  preview()
}
scope.onchange=preview
byId('close').onclick=()=>modal.close()
byId('download').onclick=()=>{
  try{
    const link=node('a')
    link.href=canvas.toDataURL('image/png')
    link.download='agent-autopsy.png'
    link.click()
  }catch{byId('notice').textContent=t('PNG unavailable. Check browser permissions.','无法生成 PNG，请检查浏览器权限。')}
}
