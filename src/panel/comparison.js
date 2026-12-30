import {estimateCost} from '../pricing.js';
import {lowerBound} from './aggregate.js';

export function previousPeriod(choice,start,end) {
  if (choice==='all' || !(end>start)) return null;
  if (choice==='today') {
    const previousDay=t=>{const d=new Date(t);d.setDate(d.getDate()-1);return +d};
    return [previousDay(start),previousDay(end)];
  }
  if (choice==='lastMonth') {
    const first=new Date(start);
    return [+new Date(first.getFullYear(),first.getMonth()-1,1),start];
  }
  if (choice==='month') {
    const first=new Date(start), current=new Date(end);
    const previousStart=+new Date(first.getFullYear(),first.getMonth()-1,1);
    current.setDate(1);
    current.setMonth(current.getMonth()-1);
    current.setDate(new Date(end).getDate());
    return [previousStart,Math.min(start,+current)];
  }
  return [start-(end-start),start];
}

export function previousTotals(usage,period,chat,model,byChat) {
  let tokens=0,cost=0,missing=0;
  const [start,end]=period;
  for(let i=lowerBound(usage.events,start);i<usage.events.length;i++){
    const [t,key,m,input,hit,write,out]=usage.events[i];
    if(t>=end)break;
    if((chat&&chat!==key)||(model&&model!==m))continue;
    tokens+=input+out;
    const value=estimateCost(usage.rates[m],input,hit,write,out);
    if(value===null)missing+=input+out;
    else {cost+=value;if(byChat)byChat.set(key,(byChat.get(key)||0)+value)}
  }
  return {tokens,cost,missing};
}

// Keep the summary window separate from the full previous-day curve.
export function comparisonWindow(choice,start,end){
  const prev=previousPeriod(choice,start,end);
  if(!prev)return null;
  return {prev,curve:choice==='today'?[prev[0],start]:prev,
    label:choice==='today'?'昨日同期':'上期',curveLabel:choice==='today'?'昨日全天':'上期'};
}
