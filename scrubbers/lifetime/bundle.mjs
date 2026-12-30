import {readFile,writeFile,realpath,stat,lstat} from 'node:fs/promises';
import {resolve,dirname,basename,join} from 'node:path';

const dir=import.meta.dir;
const checkout=await realpath(resolve(dir,'../..'));
const checkoutIdentity=await stat(checkout,{bigint:true});
const args=process.argv.slice(2);
if(args.length!==0&&(args.length!==2||!args[0]||!args[1]))
 throw Error('Usage: bun bundle.mjs (public demo) OR bun bundle.mjs <projection.json> <new private HTML outside this checkout>');

// A private projection may contain real screenshot bytes. Verify the actual
// output parent and its ancestors by filesystem identity, not just a pathname
// prefix (which can be defeated by symlinks, aliases or case differences).
async function privateOutput(raw){
 const output=resolve(raw),parent=dirname(output),physical=await realpath(parent);
 if(physical!==parent||!(await lstat(parent)).isDirectory())
  throw Error('Private output requires an existing, canonical ordinary directory (no aliases).');
 for(let p=physical;;p=dirname(p)){
  const s=await stat(p,{bigint:true});
  if(s.dev===checkoutIdentity.dev&&s.ino===checkoutIdentity.ino)
   throw Error('Private output must be outside this checkout.');
  if(dirname(p)===p)break;
 }
 return join(physical,basename(output));
}
const privateMode=args.length===2;
const output=privateMode?await privateOutput(args[1]):join(dir,'index.html');
// Read a projection only after its destination has passed the private guard.
const model=privateMode?JSON.parse(await readFile(args[0],'utf8')):null;
const t=await readFile(dir+'/template.html','utf8');
const result=await Bun.build({entrypoints:[dir+'/app.mjs'],target:'browser',format:'iife',minify:false});
if(!result.success)throw Error('bundle failed');
const app=await result.outputs[0].text();
if(/<\/script/i.test(app))throw Error('unexpected script terminator');
const html=t.replace('__PRELOAD__',JSON.stringify(model).replaceAll('<','\\u003c')).replace('__APP__',()=>app);
if(privateMode){
 // Recheck the exact parent after building; exclusive create refuses regular
 // files, symlink leaves and hard links, including any previous private HTML.
 if(await privateOutput(args[1])!==output)throw Error('Private output changed.');
 await writeFile(output,html,{flag:'wx',mode:0o600});
}else{
 await writeFile(output,html);
}
