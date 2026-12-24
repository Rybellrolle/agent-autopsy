export const styles=`
*{box-sizing:border-box}
body{margin:0;background:#f3f6f6;color:#152e32;font:14px/1.55 system-ui,sans-serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.wrap{max-width:1240px;margin:auto;padding:0 4%}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
header{background:white;border-bottom:1px solid #dee6e6;padding:17px 0}
header b{font-size:18px;letter-spacing:-.7px}
button,select{background:white;color:inherit;font:600 13px system-ui;border:1px solid #ccdada;border-radius:9px;padding:9px 14px;cursor:pointer;max-width:100%}
button:hover,select:hover{border-color:#158069;background:#e4f6f1;color:#073a35}
button:disabled{opacity:.45;cursor:default}
:focus-visible{outline:3px solid #6053d5;outline-offset:2px}
.active{background:#14393c;color:white;border-color:#14393c}
#mode{margin-left:auto}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(28px,4vw,39px);letter-spacing:-1.5px;margin-top:26px}
h2{font-size:20px;letter-spacing:-.55px;margin-right:auto}
small,#period,footer,#legend,p,#stats,#coverage,label{color:#53696d;font-size:13px}
small{display:block}
#period,footer{white-space:pre-wrap}
section,dialog{background:white;border:1px solid #dce6e6;padding:23px;border-radius:18px;box-shadow:0 3px 8px #183f4004;min-width:0}
#stats{display:grid;grid-template-columns:repeat(4,1fr);padding:21px 0;margin-top:20px}
#stats div{padding:0 24px;border-left:1px solid #e1e9ea}
#stats div:first-child{border:none}
strong{display:block;color:#122d31;font-size:clamp(24px,3vw,33px);line-height:1.5;letter-spacing:-1px}
#stats div:last-child strong{color:#007e69}
#coverage{margin:12px 4px}
#coverage>summary small{margin-top:3px;font-weight:400}
#coverage[open]>summary small span{display:none}
#sourceFilter:not(:empty){margin-top:14px;gap:6px}
#plan label{cursor:pointer;gap:5px}
#planScope{margin:0;accent-color:#096b5d}
.quiet{padding:5px 7px;background:transparent;color:#096b5d;border-color:transparent}
#plan{margin-bottom:16px}
.usageRows{border-block:1px solid #dce6e6}
#question{margin:14px 0;scroll-margin-top:12px}
#question h3{margin:20px 0 4px}
.traceStats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;background:#f3f8f7;border-radius:12px;padding:16px;margin:16px 0}
.traceStats strong{font-size:clamp(18px,2.3vw,28px)}
.traceNotes{border-left:3px solid #12846c;padding-left:12px;margin-bottom:10px;line-height:1.8}
.traceNotes button{display:block;border:0;padding:5px 0;color:#086354;text-align:left;white-space:normal;overflow-wrap:anywhere}
.traceNotes button:after{content:' ↓'}
.traceRow:focus-within{background:#f3f8f7}
.traceList{margin-top:14px;max-height:65vh;overflow:auto}
.traceRow{display:grid;grid-template-columns:112px minmax(0,1fr) minmax(0,1fr);gap:15px;padding:14px 6px;border-top:1px solid #dce6e6;align-items:start}
.traceRow button[aria-current]{color:white;background:#14393c}
.traceInfo .usageBar{margin-bottom:5px}
.traceEvents button{margin:5px 6px 0 0;padding:4px 8px;color:#82421b;background:#fff6ed;border-color:#eed5c2}
.failedResult{color:#ac3327}
@media(max-width:760px){
  .traceStats{grid-template-columns:repeat(2,minmax(0,1fr));padding:12px}
  .traceRow{grid-template-columns:1fr;gap:7px}
  .traceRow>button{justify-self:start}
}
.usageRow{display:grid;grid-template-columns:1.5fr minmax(120px,2fr) repeat(3,1fr);gap:12px;align-items:center;width:100%;padding:10px 8px;text-align:right;font-size:13px;font-variant-numeric:tabular-nums}
.usageRow>:first-child{text-align:left;overflow-wrap:anywhere;min-width:0}
.usageHead{color:#52686b;background:#f5f8f8}
button.usageRow{border:none;border-radius:0;border-top:1px solid #eef2f2}
.usageRow small{grid-column:1/-1;text-align:left;font-weight:400}
.usageBar{display:block;position:relative;background:#eff5f4;border-radius:5px;overflow:hidden;padding:4px 8px}
.usageBar i{position:absolute;inset:0 auto 0 0;background:#a4e0ce}
.dailyBars{display:flex;align-items:stretch;height:100px;gap:3px;margin:12px 0 0;border-bottom:1px solid #aabfbc}
.dailyBars>*{flex:1;min-width:0;display:flex;justify-content:center;align-items:end;color:#53696d;overflow:hidden}
.dailyBars .dayBar{padding:0;border:none;border-radius:0;background:transparent}
.dailyBars i{width:100%;max-width:44px;background:#a4d5ca;border-radius:4px 4px 0 0}
.dayBar[aria-pressed=true] i{background:#127463}
.dayBar:hover i,.dayBar:focus-visible i{background:#6454d8}
.dailyBars+.usageFoot{justify-content:space-between;margin:4px 0 14px}
.dailyBars+.usageFoot small{width:auto;margin:0}
.usageBar span{position:relative;color:#103832}
.compactLabel{display:none}
.usageFoot{margin-top:12px}
.usageFoot small{margin-right:auto}
.origins{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.origins button{text-align:left;padding:14px}
.origins strong{font-size:20px;letter-spacing:0;margin:3px 0}
.origins button[aria-pressed=true]{background:#e7f7f2;box-shadow:inset 0 0 0 1px #127463;border-color:#127463;color:#075e50}
@media(max-width:700px){
  .origins{grid-template-columns:1fr;gap:6px}
  .origins button{display:grid;grid-template-columns:1fr auto;align-items:center;padding:8px 12px}
  .origins strong{font-size:15px;margin:0}
  .origins small{grid-column:1/-1}
}
@media(max-width:700px){
  #usage h2,.usageFoot small{width:100%}
  .usageRow{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;font-size:12px;text-align:left;padding:10px 2px}
  .usageHead{display:none}
  .usageKey,.usageBar{grid-column:1/-1}
  .usageBar{text-align:right}
  .compactLabel{display:block;font-weight:400;color:#53696d}
}
.actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:12px;margin:16px 0 12px}
.actions article{padding:16px;background:#f5f8f8;border-radius:12px;display:flex;flex-direction:column;align-items:flex-start}
.actions h3{margin:6px 0 3px;font-size:17px}
.actions h3.issueTitle{font-size:20px;line-height:1.35;margin-bottom:8px}
.actions b{font-size:13px;letter-spacing:0;color:#096b5d}
.actions small{font-weight:650;font-size:12px}
.priority0 small{color:#a23c0c}
.priority1 small{color:#5140ae}
.promptWhere,.actions .promptWhere{color:#53696d;font-weight:400;margin:6px 0 0}
#rules .promptWhere{margin:6px 0 10px}
.actions p{margin:7px 0 14px}
.actions details{width:100%;margin-bottom:12px;font-size:13px}
.actions .example{width:100%}
.actions .moreExamples{margin:14px 0 0}
.moreExamples .example{border-top:1px solid #d8e4e2;margin-top:12px;padding-top:12px}
.actions summary,#findings h4{color:#096b5d}
#findings h4{margin:14px 0 0}
.plain{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:10px 18px;background:#eef7f5;border-radius:10px;padding:16px;line-height:1.7;margin:8px 0 14px;color:#15383a}
.plain dt{font-weight:650;color:#096b5d}
.plain dd{margin:0}
.actions .plain,#inspect .plain{display:block;background:white;padding:12px;font-size:13px}
.plain dd+dt{margin-top:0}
.actions dd+dt,#inspect dd+dt{margin-top:10px}
@media(max-width:680px){.plain{display:block}.plain dd+dt{margin-top:10px}}
.actions button{margin-top:auto;padding:6px 10px}
.actions p.nextStep{font-size:14px;color:#152e32;margin:2px 0 10px}
.actions .clue{color:#476268;font-size:13px}
.actions .how{margin:12px 0;padding-bottom:12px;border-bottom:1px solid #d8e4e2}
.how textarea{display:block;width:100%;resize:vertical;margin:10px 0;padding:9px;font:inherit;color:inherit;border:1px solid #a9c9c5;border-radius:8px}
.how b{font-size:14px;letter-spacing:0}
.how ol{padding-left:20px}
.how li+li{margin-top:6px}
.how .ruleText{padding:10px;background:white;border-radius:8px;white-space:pre-wrap}
.example button{margin:0 5px 6px 0}
.technical{margin:14px 0}
.technical>summary{padding:12px 16px;background:#e1edeb;color:#154943;border-radius:10px}
.technical[open]>summary{margin-bottom:10px}
#rules pre{white-space:pre-wrap;font:14px/1.8 system-ui;padding:16px;background:#eef5f4;border-radius:10px}
#targetEvidence{outline:2px solid #158069;outline-offset:5px;border-radius:6px}
summary{cursor:pointer;font-weight:600}
.grid{display:grid;grid-template-columns:minmax(0,1.95fr) minmax(360px,1fr);gap:16px}
#legend{margin:16px 0;gap:18px}
#legend span:before{content:'';display:inline-block;border-radius:3px;width:10px;height:10px;background:#6454d8;margin-right:6px}
#legend .green:before{background:#32b49a}
#legend .orange:before{background:#dc551e;clip-path:polygon(0 0,100% 0,50% 100%)}
svg{display:block}
text{font:11px system-ui;fill:#50656a}
.chosen{font-weight:bold;fill:#152e32}
g{cursor:pointer}
g:hover rect:first-of-type{fill:#e2efef}
#nav small{margin-right:auto}
#nav{margin-top:8px}
#inspect{background:#112e33;color:white}
#inspect small{color:#c4dddd;margin:5px 0}
#inspect .badge,#demo:not(:empty){display:inline-block;border-radius:6px;padding:4px 9px;background:#ffe5ce;color:#943c09;font-weight:650;font-size:12px}
#demo:not(:empty){color:#136251;background:#def5ed}
#inspect h2{font-size:26px}
table{border-collapse:collapse;width:100%;margin:12px 0;text-align:right;font-size:13px;table-layout:fixed}
td:first-child{text-align:left}
td{padding:6px 0;border-bottom:1px solid #345156}
tr:first-child{color:#b5cdce;font-size:12px}
tr:nth-child(2) td:last-child{color:#ffbf8e;font-weight:bold}
#inspect details{margin-top:12px;color:#84e8cc}
#inspect p{color:white}
#findings{margin-top:16px}
#conversation{margin-top:16px}
#conversation h2{font-size:17px}
#conversation label{cursor:pointer;color:#096b5d;font-weight:650}
#conversation input[type=checkbox]{width:18px;height:18px;accent-color:#096b5d;margin:0;cursor:pointer}
#conversation button{margin:0 8px 6px 0}
.folders{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:12px;margin:12px 0}
.folder{min-width:0;border-radius:12px;background:#f3f7f7;padding:14px}
.folder.needed button:first-of-type,.folder.needed button[hidden]+button{background:#096b5d;color:white;border-color:#096b5d}
.folder code{font-size:13px;user-select:all}
.folder small{margin:2px 0 6px}
#conversation .quiet{margin:0 0 0 4px}
#conversation .row{margin-bottom:8px}
@media print{#conversation{display:none}}
p,h3{margin:14px 0}
#findings details{border-top:1px solid #dfe7e8;padding:14px 0 0;margin-top:14px}
.evidence{margin-top:12px;gap:6px}
.evidence span{padding:4px 8px;border-radius:6px;background:#eff4f5;font-size:13px}
details button,dialog button{margin:0 8px 4px 0}
footer{padding:24px 0}
dialog{width:min(95%,680px);color:inherit}
dialog::backdrop{background:#102d3177}
canvas{width:100%;margin-top:16px;border-radius:12px}
@media(max-width:900px){
.grid{grid-template-columns:100%}
#stats{grid-template-columns:repeat(2,1fr);gap:16px 0}
#stats div:nth-child(3){border:none}
}
@media(max-width:560px){
section,dialog{padding:15px}
#stats div{padding:0 12px}
#legend{gap:8px;font-size:12px}
header .row{gap:6px}
header b{font-size:16px}
header svg{width:26px}
button,select{padding:9px}
#demo{order:4}
#timeline{width:100%}
}
`
