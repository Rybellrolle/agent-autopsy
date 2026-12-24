export function codexLog(){
  const row=(type,payload)=>({type,payload,timestamp:'2026-01-01T01:02:03.000Z'})
  const event=(type,data={})=>row('event_msg',{type,turn_id:'fictional-turn',...data})
  const stats={input_tokens:75,cached_input_tokens:60,output_tokens:12,reasoning_output_tokens:7,total_tokens:87}
  return [
    row('session_meta',{id:'fictional'}),
    event('task_started'),
    row('turn_context',{model:'o3'}),
    row('response_item',{type:'message',role:'user',content:[{type:'input_text',text:'HIDDEN-CONTEXT'}]}),
    event('item_completed',{item:{type:'UserMessage',client_id:'fake',content:[{type:'text',text:'Fictional question <b>literal</b>'}]}}),
    row('response_item',{type:'reasoning',content:'HIDDEN-REASONING'}),
    row('response_item',{type:'custom_tool_call',name:'exec',call_id:'fake',input:'HIDDEN-COMMAND'}),
    row('response_item',{type:'custom_tool_call_output',call_id:'fake',output:'HIDDEN-OUTPUT'}),
    event('item_completed',{item:{type:'AgentMessage',phase:'final_answer',content:[{type:'Text',text:'Fictional answer'}]}}),
    row('response_item',{type:'message',role:'assistant',phase:'final_answer',status:'completed',content:[{type:'output_text',text:'Fictional answer'}]}),
    row('token_usage_record',{turn_id:'fictional-turn',model:'o3',usage:stats}),
    event('token_count',{info:{last_token_usage:stats,total_token_usage:stats}}),
    event('task_complete')
  ]
}
