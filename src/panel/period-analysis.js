import {lowerBound} from './aggregate.js';
import {estimateCost} from '../pricing.js';

export function recordsFor(events,rates,id,start,end,order){
  const records=[];
  for(let i=lowerBound(events,start);i<events.length;i++){
    const event=events[i];
    const [time,key,model,input,hit,write,output]=event;
    if(time>=end)break;
    if(key===id)records.push({event,tokens:input+output,cost:estimateCost(rates[model],input,hit,write,output)});
  }
  return records.sort((a,b)=>{
    if(order==='cost'&&a.cost!==b.cost)return a.cost===null?1:b.cost===null?-1:b.cost-a.cost;
    if(order==='n'&&a.tokens!==b.tokens)return b.tokens-a.tokens;
    return b.event[0]-a.event[0];
  });
}

const totals=()=>({n:0,cost:0,unknown:0,input:0,hit:0});
export function summarizePeriod(usage,[start,end],chat,model,hourly){
  const summary=totals(),models=new Map(),buckets=[];
  let index=lowerBound(usage.events,start);
  for(let from=start;from<end;){
    const stop=Math.min(end,hourly?from+3600000:new Date(from).setHours(24,0,0,0));
    const bucket={start:from,end:stop,...totals()};
    while(index<usage.events.length&&usage.events[index][0]<stop){
      const [,id,m,input,hit,write,out]=usage.events[index++];
      if((chat&&id!==chat)||(model&&m!==model))continue;
      const cost=estimateCost(usage.rates[m],input,hit,write,out);
      if(!models.has(m))models.set(m,totals());
      for(const item of [bucket,summary,models.get(m)]){
        item.input+=input;item.hit+=hit;item.n+=input+out;
        if(cost===null)item.unknown+=input+out;
        else item.cost+=cost;
      }
    }
    buckets.push(bucket);from=stop;
  }
  return {start,end,summary,models,buckets};
}

// Anchor each interval at its start. Extend the final value to the cutoff
// for drawing only, without adding a bucket to the usage totals.
export function hourlyPositions(period,fullDay){
  function hour(time){
    const d=new Date(time);
    return d.getHours()+d.getMinutes()/60+d.getSeconds()/3600+d.getMilliseconds()/3600000;
  }
  const points=period.buckets.map(bucket=>({bucket,hour:hour(bucket.start)}));
  const last=period.buckets.at(-1);
  if(last)points.push({bucket:last,hour:fullDay?24:hour(period.end)});
  return points;
}
