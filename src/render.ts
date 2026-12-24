import type {Report} from './types.js'
import {readFileSync} from 'node:fs'
import {styles} from './styles.js'
export {cardData} from './card.js'

export function render(report: Report,localNames:Record<string,string>={}):string {
  const asset=report.demo?'./viewer-demo.js':'./viewer.js'
  const script=readFileSync(new URL(asset,import.meta.url),'utf8')
  if(/<\/script\b/i.test(script))throw new Error('Unsafe script bundle')
  const payload=Object.keys(localNames).length?{...report,localNames}:report
  const data=JSON.stringify(payload).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Agent Autopsy</title>
<style>${styles}</style></head><body>
<header><div class="row wrap"><svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="#102d31"/><path d="M4 19H11L15 8L21 28L25 16H32" stroke="#72e9bd" stroke-width="3" fill="none"/></svg>
<b>Agent Autopsy</b><span id="demo"></span><select id="mode"><option></option><option></option></select><button id="language"></button><button class="active" id="share"></button></div></header>
<main class="wrap"><h1 id="title"></h1><div id="period"></div>
<div id="sourceFilter" class="row" role="group"></div><section id="stats"></section><details id="coverage"></details>
<section id="plan"></section><dialog id="rules" aria-labelledby="rulesTitle"></dialog>
<section id="usage"></section>
<section id="question" hidden aria-labelledby="questionTitle"></section>
<details id="timelineBox" class="technical"><summary id="timelineHeading"></summary>
<div class="grid"><section><div class="row"><h2 id="timeline"></h2><label id="sessionLabel" for="session"></label><select id="session"></select></div>
<div id="legend" class="row"></div><div id="chart"></div><div id="nav" class="row"></div></section>
<section id="inspect" aria-live="polite"></section></div></details>
<section id="conversation"></section>
<details id="diagnostics" class="technical"><summary id="diagnosticHeading"></summary><section id="findings"></section></details><footer id="footer"></footer></main>
<dialog id="modal" aria-labelledby="cardTitle"><div class="row"><h2 id="cardTitle"></h2><select id="scope" aria-labelledby="cardTitle"><option></option><option></option></select></div>
<canvas id="preview" width="1200" height="640"></canvas><p id="notice" role="status"></p><button class="active" id="download"></button><button id="close"></button></dialog>
<script type="application/json" id="data">${data}</script><script>${script}</script></body></html>`
}
