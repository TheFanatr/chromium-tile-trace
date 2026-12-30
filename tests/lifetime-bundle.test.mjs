import test from 'node:test';
import assert from 'node:assert/strict';
import {cpSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,statSync,linkSync,symlinkSync,writeFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';

const source=resolve(import.meta.dir,'..');
const publicViewer=join(source,'scrubbers/lifetime/index.html');
const preload=html=>JSON.parse(html.match(/<script id="preload" type="application\/json">([^]*?)<\/script>/)[1]);
test('public and private lifetime bundles have separate exclusive destinations',()=>{
 const root=mkdtempSync(join(realpathSync(tmpdir()),'ctt-bundle-test-'));
 try{
  const repo=join(root,'checkout'), privateDir=join(root,'private');
  mkdirSync(join(repo,'scrubbers'),{recursive:true});mkdirSync(privateDir);
  for(const name of ['lifetime','owner'])cpSync(join(source,'scrubbers',name),join(repo,'scrubbers',name),{recursive:true});
  const viewer=join(repo,'scrubbers/lifetime/index.html'),script=join(repo,'scrubbers/lifetime/bundle.mjs');
  const original=readFileSync(publicViewer);assert.deepEqual(readFileSync(viewer),original);
  const marker='GENONLY_PRIVATE_CAPTURE_MARKER_49ab',projection=join(privateDir,'projection.json'),output=join(privateDir,'preview.html');
  const model={schema:1,groups:[],screenshots:[{src:marker}]};writeFileSync(projection,JSON.stringify(model));
  const run=(...args)=>spawnSync(process.execPath,[script,...args],{cwd:repo,encoding:'utf8'});
  const refuse=(...args)=>{const r=run(...args);assert.notEqual(r.status,0,r.stdout+r.stderr);assert.deepEqual(readFileSync(viewer),original)};
  refuse(projection); // the original accidental default
  refuse(projection,viewer);
  const repoNew=join(repo,'new-preview.html');refuse(projection,repoNew);assert(!existsSync(repoNew));
  const alias=join(root,'alias');symlinkSync(repo,alias,process.platform==='win32'?'junction':'dir');
  refuse(projection,join(alias,'scrubbers/lifetime/index.html'));
  const privateAlias=join(root,'private-alias');symlinkSync(privateDir,privateAlias,process.platform==='win32'?'junction':'dir');
  refuse(projection,join(privateAlias,'aliased-preview.html'));assert(!existsSync(join(privateDir,'aliased-preview.html')));
  refuse(projection,join(repo,'scrubbers','..','new-preview.html'));

  refuse(projection,join(root,'missing','preview.html'));
  const good=run(projection,output);assert.equal(good.status,0,good.stdout+good.stderr);
  assert.deepEqual(preload(readFileSync(output,'utf8')),model);
  if(process.platform!=='win32')assert.equal(statSync(output).mode&0o077,0);
  const privateBytes=readFileSync(output);refuse(projection,output);assert.deepEqual(readFileSync(output),privateBytes);
  const hardlink=join(privateDir,'hardlink.html');linkSync(viewer,hardlink);refuse(projection,hardlink);assert.deepEqual(readFileSync(hardlink),original);
  if(process.platform!=='win32'){
   const leafAlias=join(privateDir,'viewer-link.html');symlinkSync(viewer,leafAlias);
   refuse(projection,leafAlias);assert.deepEqual(readFileSync(leafAlias),original);
  }

  refuse(projection,projection);assert.deepEqual(JSON.parse(readFileSync(projection,'utf8')),model);
  refuse(projection,join(privateDir,'extra.html'),'unexpected');
  const built=run();assert.equal(built.status,0,built.stdout+built.stderr);
  assert.equal(preload(readFileSync(viewer,'utf8')),null);
  assert(!readFileSync(viewer,'utf8').includes(marker));
  assert.deepEqual(readFileSync(viewer),original,'checked-in public demo must match clean build');
  assert.deepEqual(readFileSync(publicViewer),original,'test must not touch the real checked-in viewer');
 }finally{rmSync(root,{recursive:true,force:true})}
});
