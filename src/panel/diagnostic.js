import {icons} from './visuals.js';
import {money} from './presentation.js';
import {compactMenu} from './compact-menu.js';
import {recordsFor} from './period-analysis.js';

const counts=new Intl.NumberFormat('zh-CN');

const timestamp=new Intl.DateTimeFormat('zh-CN',{dateStyle:'short',timeStyle:'medium',hourCycle:'h23'});
export function diagnostic(container,state,events,rates,start,end){
  const heading=document.createElement('div'),order=document.createElement('select');
  heading.className='top';
  const title=document.createElement('strong');title.textContent='用量记录';
  order.id='recordOrder';
  order.setAttribute('aria-label','记录排序');
  for(const [value,label] of [['recent','最近发生'],['n','Token 最多'],['cost','费用最高']])order.add(new Option(label,value));
  order.value=state.order;
  heading.append(title,order);
  const list=document.createElement('div'),more=document.createElement('button'),status=document.createElement('small');
  status.setAttribute('role','status');
  more.textContent='再显示 20 笔';
  container.append(heading,list,status,more);
  const menu=compactMenu(order,()=>icons.sort);
  let records;
  function fill(reset){
    if(reset){
      list.replaceChildren();
      records=recordsFor(events,rates,state.id,start,end,state.order);
    }
    const limit=Math.min(state.limit,records.length);
    for(let i=list.childElementCount;i<limit;i++){
      const {event,tokens,cost}=records[i];
      const [time,,model,input,hit,write,output,reason]=event;
      const details=document.createElement('details'),summary=document.createElement('summary');
      const stamp=document.createElement('small'),name=document.createElement('span'),usage=document.createElement('b');
      stamp.textContent=timestamp.format(time);name.textContent=model;
      usage.textContent=counts.format(tokens)+' Token · '+(cost===null?'待定价':money(cost));
      const text=document.createElement('span');text.append(stamp,name,usage);summary.append(text);
      const parts=document.createElement('p');
      parts.textContent='命中输入 '+counts.format(hit)+' · 未命中输入 '+counts.format(input-hit)+(write?'（其中缓存写入 '+counts.format(write)+'）':'')+' · 输出 '+counts.format(output)+'（其中推理 '+counts.format(reason)+'）';
      details.append(summary,parts);list.append(details);
    }
    more.hidden=limit>=records.length;
    status.textContent='已显示 '+limit+' / '+records.length+' 笔';
  }
  order.onchange=()=>{state.order=order.value;state.limit=5;fill(true)};
  more.onclick=()=>{
    const firstNew=list.childElementCount;
    state.limit+=20;fill(false);
    const item=list.children[firstNew]?.querySelector('summary');
    item?.focus({preventScroll:true});
    item?.scrollIntoView({block:'nearest'});
  };
  fill(true);
  return menu.dispose;
}
