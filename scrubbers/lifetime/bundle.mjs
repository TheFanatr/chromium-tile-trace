import {readFile,writeFile} from 'node:fs/promises';
const dir=import.meta.dir;const t=await readFile(dir+'/template.html','utf8');
const result=await Bun.build({entrypoints:[dir+'/app.mjs'],target:'browser',format:'iife',minify:false});
if(!result.success)throw Error('bundle failed');
const app=await result.outputs[0].text();
if(/<\/script/i.test(app))throw Error('unexpected script terminator');
const [projection,out]=process.argv.slice(2);
const model=projection?JSON.parse(await readFile(projection,'utf8')):null;
await writeFile(out??dir+'/index.html',t.replace('__PRELOAD__',JSON.stringify(model).replaceAll('<','\\u003c')).replace('__APP__',()=>app));
