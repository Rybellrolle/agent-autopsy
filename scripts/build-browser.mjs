import {build} from 'esbuild'

// Compile two self-contained scripts so real reports never embed demo messages.
for(const demo of [false,true]){
  await build({
    entryPoints:['src/browser/main.ts'], bundle:true, platform:'browser', format:'iife',
    target:'es2022', charset:'utf8', legalComments:'none', define:{DEMO_BUILD:String(demo)},
    outfile:demo?'dist/viewer-demo.js':'dist/viewer.js'
  })
}
