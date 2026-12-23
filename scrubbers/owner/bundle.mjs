import {readFileSync as read,writeFileSync as write} from 'node:fs';
const get=n=>new URL(n,import.meta.url);
const model=read(get('owner-ledger.mjs'),'utf8').replace(/^export /gm,'');
const generated=read(get('generated.mjs'),'utf8').replace(/^export /gm,'');
const shell=read(get('index.html'),'utf8').replace(/<script type="module">[\s\S]*?(?=const get=id)/,()=>'<script>\n'+model+'\n'+generated+'\n');
write(get('tile-owner-scrub-private.html'),shell);
