export const unpriced=(total,missing)=>missing>0 && total===missing;

export function coverageMessage(data){
  const problems=[];
  if(data.unreadable)problems.push(data.unreadable+' 个日志文件无法读取');
  if(data.unreadableFolders)problems.push(data.unreadableFolders+' 个日志目录无法读取');
  if(data.skipped)problems.push('跳过 '+data.skipped+' 行异常记录');
  if(!problems.length)return '';
  return problems.join('，')+'。'+(data.denied?'请检查日志读取权限后刷新。':'请检查本机日志后刷新。');
}

export function threadLabels(threads,activity){
  const counts=new Map(),used=new Set(),next=new Map();
  for(const title of Object.values(threads))counts.set(title,(counts.get(title)||0)+1);
  const stamp=new Intl.DateTimeFormat('zh-CN',{dateStyle:'short',timeStyle:'short',hourCycle:'h23'});
  return Object.fromEntries(Object.entries(threads).sort(([a],[b])=>a.localeCompare(b)).map(([id,title])=>{
    if(counts.get(title)===1)return [id,title];
    const base=title+' · '+(activity[id]?stamp.format(activity[id]):'时间未知');
    let index=next.get(base)||1;
    let label=index===1?base:base+' · '+index;
    while(used.has(label)||counts.has(label))label=base+' · '+(++index);
    next.set(base,index+1);
    used.add(label);
    return [id,label];
  }));
}

const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2});
export function money(value){
  if(value!==0&&Math.abs(value)<0.01)return (value<0?'−':'')+'<$0.01';
  return usd.format(value);
}

// Space currency ticks at least a cent apart so rounded labels remain distinct.
export function costTicks(max){
  const step=Math.max(1,Math.ceil(max*100/4));
  return Array.from({length:Math.max(1,Math.ceil(max*100/step))+1},(_,i)=>i*step/100);
}
const decimal=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:1,maximumFractionDigits:1});
export const percentage=value=>decimal.format(value)+'%';
export const percentagePoints=value=>decimal.format(value)+' 个百分点';
