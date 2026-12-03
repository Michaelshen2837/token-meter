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
