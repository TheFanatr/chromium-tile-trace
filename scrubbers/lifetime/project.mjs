import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {lifetimes} from './lifetimes.mjs';
const [input,out]=process.argv.slice(2);
if(!input||!out)throw Error('Usage: bun project.mjs local-trace.json[.gz] local-lifetimes.json');
const raw=await readFile(input);
const events=JSON.parse((input.endsWith('.gz')?gunzipSync(raw):raw).toString('utf8'));
await writeFile(out,JSON.stringify(lifetimes(events)),{flag:'wx'});
