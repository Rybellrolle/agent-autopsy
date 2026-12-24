// Synthetic events exercise the same parser and privacy boundary as local logs.
export function demoLogs():string[][] {
  const event=(step_index:number,type:string,extra:object={})=>({
    step_index,type,source:type==='USER_INPUT'?'USER_EXPLICIT':type==='COMPRESSION'?'SYSTEM':'MODEL',
    status:'DONE',created_at:new Date(Date.UTC(2026,4,15,10,0,step_index*20)).toISOString(),...extra
  })
  const turn=(step:number,input_tokens:number,cache_read_tokens:number,...tool_calls:object[])=>
    event(step,'PLANNER_RESPONSE',{model:'gemini-4-hydrogen-medium',input_tokens,cache_read_tokens,output_tokens:240,tool_calls})
  const read={name:'read_file',args:{Path:'/demo/example.ts',StartLine:1,EndLine:80}}
  const command={name:'run_command',args:{}}
  const result=(step:number,content:string)=>event(step,'GENERIC',{content})
  const sample='example line\n'.repeat(80)
  return [
    [event(0,'USER_INPUT',{content:'Review the example module.'}),turn(1,20941,0,{...read,id:'first'}),{...result(2,sample),tool_call_id:'first'},
     ...Array.from({length:18},(_,i)=>event(i+3,'CHECKPOINT',{source:'SYSTEM'})),
     turn(21,2147,26165,{...read,id:'second'}),{...result(22,sample),tool_call_id:'second'},turn(23,2437,26263,command),
     result(24,'output'.repeat(400)),turn(25,4074,28617),event(26,'USER_INPUT',{content:'Which lines need changes?'}),turn(27,2494,30642),event(28,'USER_INPUT',{content:'Can you verify the fix?'}),
     turn(29,33804,0,read,command),result(30,'a'.repeat(300)),result(31,'b'.repeat(500)),turn(32,920,32900)],
    [event(0,'USER_INPUT',{content:'Check the sample build output.'}),turn(1,3000,10000,command),result(2,'x'.repeat(40000)),
     turn(3,11000,12100),turn(4,800,22600),turn(5,920,23200),event(6,'COMPRESSION'),turn(7,7000,0)]
  ].map(rows=>rows.map(row=>JSON.stringify(row)))
}
