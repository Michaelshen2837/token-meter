import {lowerBound} from './aggregate.js';

export function historyIndex(usage){
  const first=new Map(),latest=new Map(), models=new Map();
  for(const [stamp,id,m] of usage.events){
    if(!first.has(id))first.set(id,stamp);
    latest.set(m,stamp);
    if(!models.has(m))models.set(m,new Set());
    models.get(m).add(id);
  }
  function origin(chat,model){
    const ids=model?models.get(model):first.keys();
    if(!ids)return null;
    let start=Infinity;
    for(const id of ids){
      if(chat&&id!==chat)continue;
      start=Math.min(start,usage.created?.[id]??first.get(id));
    }
    return Number.isFinite(start)?start:null;
  }
  return {origin,latest};
}

export function heatBuckets(events,start,end,hourly,chat,model){
  const cells=[];
  let index=lowerBound(events,start);
  for(let from=start;from<end;){
    const next=new Date(from);
    if(hourly){
      next.setTime(from+(60-next.getMinutes())*60000-next.getSeconds()*1000-next.getMilliseconds());
    }else{
      next.setHours(24,0,0,0);
    }
    const stop=Math.min(end,+next);
    let tokens=0;
    while(index<events.length&&events[index][0]<stop){
      const [,id,m,input,,,out]=events[index++];
      if((!chat||chat===id)&&(!model||model===m))tokens+=input+out;
    }
    cells.push({start:from,end:stop,tokens});
    from=stop;
  }
  return cells;
}

export function contributors(groups,previous){
  const keys=new Set([...groups.keys(),...previous.keys()]);
  const changes=Array.from(keys,key=>({key,delta:(groups.get(key)?.cost||0)-(previous.get(key)||0)})).filter(item=>item.delta);
  const up=changes.filter(x=>x.delta>0).sort((a,b)=>b.delta-a.delta);
  const down=changes.filter(x=>x.delta<0).sort((a,b)=>a.delta-b.delta);
  const rest=[...up.slice(3),...down.slice(3)];
  return {up:up.slice(0,3),down:down.slice(0,3),rest:rest.length?rest.reduce((n,x)=>n+x.delta,0):null};
}

// Divergent histories need their own numeric scale. Keep equal values in the
// same tier, and keep zero separate even when one outlier dominates the grid.
export function heatScale(buckets){
  const values=buckets.map(b=>b.tokens).filter(n=>n>0).sort((a,b)=>a-b);
  const max=values.at(-1)??0;
  const levels=[.25,.5,.75].map(f=>values.length>=8?values[Math.floor((values.length-1)*f)]:Math.floor(max*f));
  const level=n=>!n?0:n===max?4:n<=levels[0]?1:n<=levels[1]?2:n<=levels[2]?3:4;
  const bounds=[0,1,2,3,4].map(tier=>{
    const subset=values.filter(n=>level(n)===tier);
    return tier===0?[0,0]:subset.length?[subset[0],subset.at(-1)]:null;
  });
  return {max,level,bounds};
}
