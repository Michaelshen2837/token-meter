import {Log,type Row,type Limits} from './session-log';
import {autoReviewRates,estimateCost} from './pricing.js';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {zstdDecompressSync} from 'node:zlib';
import {createHash} from 'node:crypto';

const home=process.env.CODEX_HOME || join(homedir(),'.codex');
export const rates: Record<string,number[]> = {
  ...autoReviewRates,
  'gpt-6-luna':[.1,.01,.125,.5],
  'gpt-6.3-astra':[8,.4,10,40],
  'gpt-6.2-sol':[2,.1,2.5,10], 'gpt-6.1-sol':[2,.1,2.5,10], 'gpt-6.2-astra':[8,.4,10,40],
  'gpt-6-astra':[10,1,12.5,50], 'gpt-5.4':[2.5,.25,2.5,15], 'gpt-5.4-mini':[.75,.075,.75,4.5]
};
const cache=new Map<string,Log>();
let checked=0,previous;
function titles(activity:Record<string,number>, created:Record<string,number>){
  const names={};
  try{for(const line of fs.readFileSync(join(home,'session_index.jsonl'),'utf8').split('\n')){
    try{const r=JSON.parse(line);if(Date.parse(r.created_at))created[r.id]=Date.parse(r.created_at);if(r.thread_name)names[r.id]=r.thread_name;activity[r.id]=Math.max(activity[r.id]||0,Date.parse(r.updated_at)||0)}catch{}
  }}catch{}
  for(const file of fs.readdirSync(home).filter(s=>/^state_\d+\.sqlite$/.test(s)).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}))){
    let db;
    try{
      db=new DatabaseSync(join(home,file),{readOnly:true});
      const columns=new Set(db.prepare('pragma table_info(threads)').all().map(r=>r.name));
      const stamp=columns.has('updated_at_ms')?'coalesce(updated_at_ms,updated_at*1000)':columns.has('updated_at')?'updated_at*1000':'0';
      const birth=columns.has('created_at_ms')?'created_at_ms':columns.has('created_at')?'created_at*1000':'null';
      for(const r of db.prepare('select id,title,'+birth+' as birth,'+(columns.has('name')?'name':'null as name')+','+stamp+' as stamp from threads').all()){
        if(Number(r.birth)>0) created[r.id]=Number(r.birth);
        names[r.id]=r.name||names[r.id]||r.title;
        activity[r.id]=Math.max(activity[r.id]||0,Number(r.stamp)||0);
      }
      break;
    }catch{}finally{db?.close()}
  }
  return names;
}
export function snapshot({refresh=false}={}){
  // Queries in a batch can share a snapshot. Opening or refreshing the panel
  // always checks for newly completed log entries, even within that batch.
  if(!refresh&&previous&&Date.now()-checked<2000)return previous;
  const seen=new Set<string>(),threads={}, rows=new Map<string,{event:Row,n:number}>();
  let unreadable=0,skipped=0,unreadableFolders=0,denied=false;
  function recordError(error:unknown){
    const code=(error as NodeJS.ErrnoException).code;
    denied ||= code==='EACCES'||code==='EPERM';
  }
  for(const folder of ['sessions','archived_sessions']){
    const root=join(home,folder);
    let entries;
    try{entries=fs.readdirSync(root,{recursive:true,withFileTypes:true})}
    catch(error){
      if((error as NodeJS.ErrnoException).code==='ENOENT')continue;
      unreadableFolders++;recordError(error);continue;
    }
    for(const entry of entries){
      if(!entry.isFile()||!entry.name.match(/\.jsonl(?:\.zst)?$/))continue;
      const path=join(entry.parentPath,entry.name), packed=path.endsWith('.zst');
      seen.add(path);
      try{
        const stat=fs.statSync(path);
        let log=cache.get(path);
        if(!log||stat.ino!==log.inode||stat.size<log.offset||(stat.mtimeMs!==log.modified&&(packed||stat.size===log.offset)))log=new Log(stat.ino);
        if(stat.size>log.offset){
          const fd=fs.openSync(path,'r');let bytes;
          try{const buf=Buffer.alloc(stat.size-log.offset);bytes=buf.subarray(0,fs.readSync(fd,buf,0,buf.length,log.offset))}finally{fs.closeSync(fd)}
          if(packed)bytes=zstdDecompressSync(bytes);
          const length=packed?bytes.length:bytes.lastIndexOf(10)+1;
          for(const line of bytes.toString('utf8',0,length).split('\n'))log.consume(line);
          log.offset=packed?stat.size:log.offset+length;
        }
        log.modified=stat.mtimeMs; cache.set(path,log);
      }catch(error){unreadable++;recordError(error);cache.delete(path)}
    }
  }
  if((unreadable||unreadableFolders)&&seen.size===unreadable){
    throw Error(denied?'无法读取日志，请检查读取权限':'无法读取日志，请检查本机日志文件');
  }
  const activity:Record<string,number>={};
  const created:Record<string,number>={};
  const names=titles(activity,created);
  const parents=new Map<string,string>();
  const limits:Limits={};
  for(const [path,log] of cache){
    if(!seen.has(path)){cache.delete(path);continue}
    for(const minutes of [300,10080]){
      const limit=log.limits[minutes];
      if(limit&&limit.stamp>(limits[minutes]?.stamp??0))limits[minutes]=limit;
    }
    skipped+=log.skipped;
    if(!log.thread)continue;
    if(log.createdAt)created[log.thread]=log.createdAt;
    threads[log.thread]=names[log.thread]||log.title||'未命名对话';
    if(log.isGuardian){
      const existing=parents.get(log.thread);
      parents.set(log.thread,existing===undefined||existing===log.parentThread?log.parentThread:'');
    }
    const copies=new Map<string,number>();
    for(const event of log.events){
      const key=JSON.stringify(event), n=(copies.get(key)||0)+1;
      copies.set(key,n);if(n>(rows.get(key)?.n||0))rows.set(key,{event,n});
    }
  }
  const owners=new Map<string,string>();
  for(const child of parents.keys()){
    let owner=child;
    const visited=new Set<string>();
    while(parents.has(owner)&&!visited.has(owner)){
      visited.add(owner);
      owner=parents.get(owner)!;
    }
    if(!owner||visited.has(owner)||!(Object.hasOwn(threads,owner)||Object.hasOwn(names,owner)))continue;
    owners.set(child,owner);
    threads[owner] ||= names[owner] || '未命名对话';
    activity[owner]=Math.max(activity[owner]||0,activity[child]||0);
    delete threads[child];
    delete activity[child];
  }
  // Deduplicate archive copies by original ID above; distinct children may emit identical rows.
  const events=Array.from(rows.values()).flatMap(({event,n})=>{
    const owner=owners.get(event[1]);
    const attributed=owner?event.slice() as Row:event;
    if(owner)attributed[1]=owner;
    return Array(n).fill(attributed);
  }).sort((a,b)=>a[0]-b[0]);
  const usage={threads,activity,created,events,rates,limits,skipped,unreadable,unreadableFolders,denied};
  checked=Date.now();
  previous={usage,revision:createHash('sha256').update(JSON.stringify(usage)).digest('hex')};
  return previous;
}
export function summarize(events){
  let input=0,cached=0,output=0,reasoning=0,knownCost=0,unpricedTokens=0;
  for(const [, ,model,i,c,w,o,r] of events){
    input+=i;cached+=c;output+=o;reasoning+=r;
    const rate=rates[model];
    if(rate)knownCost+=estimateCost(rate,i,c,w,o);
    else unpricedTokens+=i+o;
  }
  return {tokens:input+output,input,cached,output,reasoning,cacheHitPercent:input?100*cached/input:null,knownCostUSD:knownCost,unpricedTokens};
}
