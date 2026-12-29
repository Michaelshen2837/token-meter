import {series,icons,metricIcon,setupIcons} from './visuals.js';
import {heatIndex} from './navigation.js';
import {unpriced,coverageMessage,threadLabels,money,percentage} from './presentation.js';
import {diagnostic} from './diagnostic.js';
import {updateComparison} from './period-view.tsx';
import {historyIndex,contributors,heatBuckets} from './insights.js';
import {timeRange,hourlyRange,wholeDay} from './ranges.js';
import {trendPoints,compactRange} from './timeline.js';
import {compactMenu} from './compact-menu.js';
import {autoReviewRates} from '../pricing.js';
import {previousPeriod,previousTotals} from './comparison.js';
import {aggregate,exportRecords} from './aggregate.js';
import {drawUsageChart} from '../charts.tsx';
const $=id=>document.getElementById(id), fmt=n=>n.toLocaleString('zh-CN');
let usage, revision='', serial=window.meterResume?.serial||0, busy=false, parentOrigin=window.meterResume?.origin||'*';
const pending=new Map();
function rpc(method,params){
 const id=++serial;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('连接超时'))},20000);
  pending.set(id,{resolve,reject,timer});
  parent.postMessage({jsonrpc:'2.0',id,method,params},parentOrigin);
 });
}
function setMode(value){
 if(!value)return;
 $('full').hidden=value==='fullscreen';
 
}
window.addEventListener('message',e=>{
 if(e.source!==parent || (parentOrigin!=='*'&&e.origin!==parentOrigin))return;
 const m=e.data;if(m?.jsonrpc!=='2.0')return;
 const p=pending.get(m.id);
 if(p){if(e.origin!=='null')parentOrigin=e.origin;clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}
 if(m.method==='ui/notifications/host-context-changed')setMode(m.params?.displayMode);
});
$('full').onclick=async()=>{try{const r=await rpc('ui/request-display-mode',{mode:'fullscreen'});setMode(r.mode)}catch(e){$('error').textContent=e.message}};
function localDate(ms){const d=new Date(ms);return new Date(ms-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
const today=new Date().setHours(0,0,0,0);
[$('from').value,$('to').value]=wholeDay(localDate(today));
let snapshotTime=window.meterResume?.snapshotTime??Date.now();
let activity={},history;
let expanded=null,disposeDiagnostic;
let matches=[], conversationGroups=[], chart, selectedSlot=null, tableScoped=false, rangeKey;
let previousTable;
function resetBucket(){
 selectedSlot=null;
 tableScoped=false;
 if(previousTable){
  $('rank').value=previousTable.rank;
  $('search').value=previousTable.search;
  syncRank();
  previousTable=null;
 }
}
function renderBars(){
 if(!chart)return;
 const {buckets,start,end,timeline}=chart;
 barLegend.hidden=$('metric').value!=='n'||!timeline;
 drawUsageChart('bars',buckets,start,end,null,timeline,{metric:$('metric').value,invalid:chart.invalid,unknown:chart.unknown,total:chart.total,selected:selectedSlot,select:selectSlot});
}
function renderTrend(){
 if(!chart)return;
 const {start,end,timeline,buckets}=chart;
 const metric=$('trendMetric').value;
 const values=timeline?trendPoints(timeline,buckets,end,metric):[];
 drawUsageChart('line',values,start,end,metric==='n'?'Token':'USD',timeline,{invalid:chart.invalid,unknown:chart.unknown,total:chart.total});
}
function selectSlot(index){
 selectedSlot=index;
 renderBars();renderBucket();renderConversations();
}
function sortGroups(items, mode){
 return [...items].sort((a,b)=>(mode==='recent'?0:b[mode]-a[mode])||(activity[b.key]||0)-(activity[a.key]||0)||a.key.localeCompare(b.key));
}
function renderBucket(){
 const bucket=chart?.buckets[selectedSlot];
 $('bucketDetail').hidden=!bucket;
 if(!bucket)return;
 const mode=$('metric').value;
 $('bucketTime').textContent=chart.timeline.labels[selectedSlot];
 const total=mode==='n'?bucket.命中输入+bucket.未命中输入+bucket.输出:bucket.cost;
 const rows=sortGroups(bucket.groups.values(),mode);
 $('leaders').replaceChildren();
 for(const g of rows.slice(0,5)){
  const item=document.createElement('li');
  const share=total?percentage(100*g[mode]/total):'—';
  item.textContent=usage.threads[g.key]+' · '+fmt(g.n)+' Token · '+(mode==='cost'?amount(g.cost,g.missing,g.n)+' · ':'')+share;
  $('leaders').append(item);
 }
 const models=sortGroups(bucket.models.values(),mode).map(g=>g.key+' '+(mode==='n'?fmt(g.n)+' Token':amount(g.cost,g.missing,g.n)));
 $('bucketModels').textContent=models.length?'模型贡献 · '+models.join('，'):'此时段没有用量';
 $('showBucket').hidden=!rows.length;
}
const syncMetric=compactMenu($('metric'),metricIcon);
const syncTrend=compactMenu($('trendMetric'),metricIcon);
$('trendMetric').onchange=renderTrend;
const syncRank = compactMenu($('rank'),()=>icons.sort);
$('metric').onchange=()=>{if(tableScoped){$('rank').value=$('metric').value;syncRank()}renderBars();renderBucket();renderConversations()};
$('clearBucket').onclick=()=>{resetBucket();selectSlot(null);$('bars').focus()};
$('bars').onkeydown=e=>{
 const n=chart?.timeline?chart.buckets.filter((_,i)=>chart.timeline.edges[i]<chart.end).length:0;
 if(!n||($('metric').value==='cost'&&unpriced(chart.total,chart.unknown)))return;
 if(e.key==='Escape'){resetBucket();selectSlot(null)}
 else if(['ArrowRight','ArrowLeft','Enter',' '].includes(e.key)){
  e.preventDefault();
  const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
  selectSlot(selectedSlot===null?(step<0?n-1:0):Math.min(n-1,Math.max(0,selectedSlot+step)));
 }
};
$('showBucket').onclick=()=>{
 const scroll=$('rows').closest('.scroll');
 if(!tableScoped)previousTable={rank:$('rank').value,search:$('search').value,top:scroll.scrollTop};
 tableScoped=true;
 $('rank').value=$('metric').value;
 syncRank();
 $('search').value='';
 renderConversations();
 scroll.scrollTop=0;
 $('chatTitle').focus();
 $('chatTitle').scrollIntoView({block:'start'});
};
$('allBuckets').onclick=()=>{
 const top=previousTable?.top||0;
 resetBucket();
 selectSlot(null);
 $('rows').closest('.scroll').scrollTop=top;
 $('chatTitle').focus({preventScroll:true});
};
$('rank').onchange=renderConversations;
setupIcons();
function track(cell,values,denominator=values.reduce((a,b)=>a+b,0)){
 const bar=document.createElement('div');bar.className='usage-track';
 bar.setAttribute('role','img');
 bar.title=values.map((v,i)=>(values.length===1?'用量':series[i].name)+' '+fmt(v)).join(' · ');bar.setAttribute('aria-label',bar.title);
 values.forEach((v,i)=>{const part=document.createElement('i');part.style.width=(denominator?100*v/denominator:0)+'%';part.style.background=series[i].color;bar.append(part)});cell.append(bar);
}
function addLegend(target){
 const box=document.createElement('div');
 box.className='legend';
 for(const {name,color} of series){
  const item=document.createElement('span');
  item.textContent=name;
  item.style.setProperty('--swatch',color);
  box.append(item);
 }
 target.before(box);
 return box;
}
const barLegend=addLegend($('bars'));
barLegend.hidden=true;
for(const id of ['rows','models'])addLegend($(id).closest('.scroll'));
const pickerKeys=['range','chat','model'];
function syncPickers(){
 for(const key of pickerKeys)$(key+'Label').title=$(key+'Value').textContent=$(key).selectedOptions[0]?.text||'全部';
}
function fillPicker(key){
 const select=$(key),query=$(key+'Find').value.trim().toLowerCase(),list=$(key+'List');list.replaceChildren();
 for(const opt of select.options){
  if(query&&!opt.text.toLowerCase().includes(query))continue;
  const b=document.createElement('button');const label=document.createElement('span');
  label.textContent=opt.text;b.append(label);b.title=opt.text;
  b.setAttribute('aria-pressed',String(opt.selected));
  b.onclick=()=>{select.value=opt.value;$(key+'Picker').open=false;$(key+'Label').focus();select.dispatchEvent(new Event('change'));render()};list.append(b);
 }
 if(!list.childElementCount)list.textContent='没有匹配项';
}
syncPickers();
for(const key of pickerKeys){
 const picker=$(key+'Picker');
 picker.addEventListener('focusout',event=>{
  if(event.relatedTarget&&!picker.contains(event.relatedTarget))picker.open=false;
 });
 picker.ontoggle=()=>{if(picker.open){for(const other of pickerKeys)if(other!==key)$(other+'Picker').open=false;$(key+'Find').value='';fillPicker(key);$(key+'Find').focus()}};
 $(key+'Find').oninput=()=>fillPicker(key);
 document.addEventListener('click',e=>{if(!picker.contains(e.target))picker.open=false});
 picker.onkeydown=e=>{
  if(e.key==='Escape'){picker.open=false;$(key+'Label').focus();return}
  if(!['ArrowDown','ArrowUp'].includes(e.key)||!picker.open)return;
  e.preventDefault();
  const items=Array.from($(key+'List').querySelectorAll('button'));
  const index=items.indexOf(document.activeElement);
  const next=e.key==='ArrowDown'?index+1:index<0?items.length-1:index-1;
  if(items.length)items[(next+items.length)%items.length].focus();
 };
}
const amount=(sum,missing,tokens)=>missing&&missing===tokens?'待定价':(missing?'部分 ':'')+money(sum);
function deltaText(current,previous,format){
 const difference=current-previous;
 const sign=difference>0?'+':difference<0?'−':'';
 const percent=previous?' ('+sign+percentage(100*Math.abs(difference)/previous)+')':'';
 return '较上期 '+sign+format(Math.abs(difference))+percent;
}
function renderCostAndComparison(result,choice,start,end,chat,model){
 const {breakdown,input,output,cost,unknown}=result;
 const list=$('costParts');list.replaceChildren();
 const names=['普通输入','缓存命中','缓存写入','输出'];
 const noPrice=unpriced(input+output,unknown);
 for(const [i,n] of (noPrice?[]:breakdown).entries()){
  const term=document.createElement('dt'),value=document.createElement('dd');
  term.textContent=names[i];value.textContent=money(n);list.append(term,value);
 }
 if(unknown){
  const term=document.createElement('dt'),value=document.createElement('dd');
  term.textContent='未定价';value.textContent=fmt(unknown)+' Token';list.append(term,value);
 }
 $('saving').textContent=noPrice?'缓存节省额待定价':'缓存读取预计节省 '+money(result.savings)+(unknown?' · 仅已定价':'');
 const period=previousPeriod(choice,start,end);
 $('tokenDelta').hidden=$('costDelta').hidden=$('drivers').hidden=!period;
 if(!period)return;
 const previousGroups=new Map();
 const prev=previousTotals(usage,period,chat,model,previousGroups);
 const {up,down,rest}=contributors(result.groups,previousGroups);
 const rows=$('driverRows');rows.replaceChildren();
 function addDriver(name,delta){
  const row=document.createElement('div');
  row.textContent=name+' · '+(delta<0?'−':'+')+money(Math.abs(delta));rows.append(row);
 }
 for(const item of [...up,...down])addDriver(usage.threads[item.key],item.delta);
 if(rest!==null)addDriver('其他',rest);
 if(!rows.childElementCount)rows.textContent='已定价费用无变化';
 $('tokenDelta').textContent=deltaText(input+output,prev.tokens,fmt);
 const unavailable=noPrice||unpriced(prev.tokens,prev.missing);
 if(unavailable)rows.textContent='缺少单价，暂时无法比较费用。';
 $('costDelta').textContent=unavailable?'上期对比 · 缺少单价':deltaText(cost,prev.cost,money)+(unknown||prev.missing?' · 仅已定价':'');
 const periodText=period.map(t=>new Date(t).toLocaleString('zh-CN')).join(' – ');
 $('tokenDelta').title=$('costDelta').title=periodText;
}
function clearExport(){
 $('csvFallback').hidden=true;
 $('csvFallback').open=false;
 $('csvText').value=$('csvScope').textContent='';
}
function render(){
 clearExport();
 syncPickers();
 $('fromLabel').hidden=$('toLabel').hidden=$('range').value!=='custom';
 if(!usage)return;

 const choice=$('range').value, custom=choice==='custom', now=snapshotTime, selected=$('chat').value;
 $('fromLabel').hidden=$('toLabel').hidden=!custom;
 const model=$('model').value;
 const origin=(selected||model)?history.origin(selected,model):usage.events[0]?.[0]??today;
 const [start,end]=custom&&drillRange?drillRange:timeRange(choice,now,{from:$('from').value,to:$('to').value,origin});
 heatContext={choice,now,start,end,origin,chat:selected,model};

 const result=aggregate(usage,choice,start,end,selected,$('model').value);
 const {valid,timeline,buckets,groups,models,input,cache,output,reason,cost,unknown}=result;
 const key=[choice,selected,$('model').value,custom?start:0,custom?end:0].join('|');
 if(key!==rangeKey||!result.matches.length||!buckets[selectedSlot])resetBucket();
 rangeKey=key;
 chart={invalid:!valid,unknown,total:input+output,buckets:result.matches.length?buckets:[],start,end,timeline:result.matches.length?timeline:null};
 renderBars();renderBucket();renderTrend();
 renderHeat();
 if(!$('comparison').hidden)updateComparison(usage,heatContext);
 matches=result.matches;
 $('csv').disabled=!valid||!matches.length;
 $('error').textContent=custom&&!valid?'请选择有效的起止时间。':'';
 for(const id of ['from','to'])$(id).setAttribute('aria-invalid',String(custom&&!valid));
 if(!valid){
  for(const id of ['total','input','output','cost','hit','cached','uncached'])$(id).textContent='—';
  for(const id of ['reason','saving','costParts','models'])$(id).replaceChildren();
  $('tokenDelta').hidden=$('costDelta').hidden=$('drivers').hidden=true;
  conversationGroups=[];renderConversations();
  return;
 }
 renderCostAndComparison(result,choice,start,end,selected,$('model').value);
 $('hit').textContent=input?percentage(100*cache/input):'—';
 $('models').replaceChildren();
 for(const [name,g] of [...models].sort((a,b)=>b[1].n-a[1].n)){const row=$('models').insertRow();for(const value of [name,fmt(g.n),amount(g.cost,g.missing,g.n)])row.insertCell().textContent=value;track(row.insertCell(),g.parts)}
 $('total').textContent=fmt(input+output);$('input').textContent=fmt(input);$('output').textContent=fmt(output);
 $('cost').textContent=amount(cost,unknown,input+output);$('cached').textContent=fmt(cache);$('uncached').textContent=fmt(input-cache);$('reason').textContent='其中推理 '+fmt(reason);
 conversationGroups=[...groups.values()];
 renderConversations();
}
function renderConversations(){
 disposeDiagnostic?.();disposeDiagnostic=null;
 const body=$('rows');body.replaceChildren();
 const query=$('search').value.trim().toLowerCase();
 const scoped=tableScoped&&chart?.buckets[selectedSlot];
 $('tableScope').hidden=!scoped;
 $('tableRange').textContent=scoped?'当前时段 · '+compactRange(chart.timeline.edges[selectedSlot],Math.min(chart.end,chart.timeline.edges[selectedSlot+1])):'';
 let visibleExpanded=false;
 for(const g of sortGroups(scoped?scoped.groups.values():conversationGroups,$('rank').value)){
  const title=usage.threads[g.key];if(!title.toLowerCase().includes(query))continue;
  const row=body.insertRow(),button=document.createElement('button');button.textContent=title;button.title=title;button.className='chat-name';button.onclick=()=>{$('chat').value=g.key;render()};const name=row.insertCell(),toggle=document.createElement('button');
  const open=expanded?.id===g.key;
  row.classList.toggle('expanded',open);
  toggle.className='diagnose-toggle';toggle.dataset.key=g.key;
  toggle.setAttribute('aria-label',(open?'收起':'展开')+'诊断 · '+title);
  toggle.setAttribute('aria-expanded',String(open));
  toggle.onclick=()=>{
   expanded=open?null:{id:g.key,limit:5,order:'recent'};
   renderConversations();
   Array.from(body.querySelectorAll('.diagnose-toggle')).find(b=>b.dataset.key===g.key)?.focus({preventScroll:true});
  };
  const heading=document.createElement('div');heading.className='record-heading';heading.append(toggle,button);name.append(heading);
  row.insertCell().textContent=fmt(g.n);row.insertCell().textContent=amount(g.cost,g.missing,g.n);track(row.insertCell(),g.parts);
  if(open){
   visibleExpanded=true;
   const cell=body.insertRow().insertCell();cell.colSpan=4;cell.className='diagnostic';
   const edges=chart.timeline?.edges;
   disposeDiagnostic=diagnostic(cell,expanded,matches,usage.rates,scoped?edges[selectedSlot]:chart.start,scoped?Math.min(chart.end,edges[selectedSlot+1]):chart.end);
  }
 }
 if(!visibleExpanded)expanded=null;
 $('empty').textContent=chart?.invalid?'请选择有效的起止时间。':body.rows.length?'':query?'没有匹配的对话':'所选范围内没有用量记录';
}
let heatContext,drillRange;
const heatRange=$('heatRange'),heatTip=$('heatTip');
for(const option of $('range').options)heatRange.add(option.cloneNode(true));
heatRange.add(new Option('近 8 周','weeks'));
const syncHeat=compactMenu(heatRange,()=>icons.heat);
$('heatFrom').value=$('from').value;
$('heatTo').value=$('to').value;
heatRange.onchange=renderHeat;
function bindCustomDates(from,to,renderRange){
 let lastDay;
 const remember=()=>{lastDay=from.value.split('T')[0]};
 remember();
 from.addEventListener('focus',remember);
 from.addEventListener('input',()=>{
  const day=from.value.split('T')[0];
  if(day&&day!==lastDay)[from.value,to.value]=wholeDay(day);
  remember();
  renderRange();
 });
 to.addEventListener('input',renderRange);
}
bindCustomDates($('heatFrom'),$('heatTo'),renderHeat);
$('heatReset').onclick=()=>{
 heatRange.value='follow';
 renderHeat();
 document.querySelector('[aria-controls="heatRange-menu"]').focus();
};
function hideHeatTip(){if(heatTip.matches(':popover-open'))heatTip.hidePopover()}
function showHeatTip(button){
 heatTip.textContent=button.getAttribute('aria-label');
 if(!heatTip.matches(':popover-open'))heatTip.showPopover();
 const cell=button.getBoundingClientRect(),tip=heatTip.getBoundingClientRect();
 heatTip.style.left=Math.max(4,Math.min(cell.left,innerWidth-tip.width-4))+'px';
 heatTip.style.top=Math.max(4,cell.top>tip.height+6?cell.top-tip.height-5:Math.min(innerHeight-tip.height-4,cell.bottom+5))+'px';
}
document.addEventListener('scroll',()=>{
 const focused=document.activeElement;
 if(heatTip.matches(':popover-open')&&focused.parentElement===$('heatDays')&&focused.matches(':focus-visible')){
  const rect=focused.getBoundingClientRect();
  if(rect.bottom>0&&rect.top<innerHeight){showHeatTip(focused);return}
 }
 hideHeatTip();
},true);
window.addEventListener('resize',hideHeatTip);
const clockLabel=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'});
const fullStamp=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const cells=$('heatDays');
let activeHeatStart;
cells.addEventListener('focusin',event=>{
 const button=event.target;
 if(button.tagName!=='BUTTON')return;
 const old=cells.querySelector('button[tabindex="0"]');
 if(old&&old!==button)old.tabIndex=-1;
 button.tabIndex=0;
 activeHeatStart=button.dataset.start;
 showHeatTip(button);
});
cells.addEventListener('keydown',event=>{
 if(event.key==='Escape'){hideHeatTip();return}
 if(event.altKey||event.metaKey||event.ctrlKey)return;
 const columns=Number(getComputedStyle(cells).getPropertyValue('--heat-columns'));
 const next=heatIndex(Number(event.target.dataset.index),event.key,cells.childElementCount,columns);
 if(next===null)return;
 event.preventDefault();
 const target=cells.children[next];
 target.focus({preventScroll:true});
 target.scrollIntoView({block:'nearest',inline:'nearest'});
});
function renderHeat(){
 const follow=heatRange.value==='follow';
 heatRange.options[0].text='跟随顶部 · '+$('range').selectedOptions[0].text;
 syncHeat();
 $('heatReset').hidden=follow;
 $('heatCustom').hidden=heatRange.value!=='custom';
 hideHeatTip();
 if(!heatContext)return;
 const {now,origin,chat,model}=heatContext;
 const choice=follow?heatContext.choice:heatRange.value;
 const [start,end]=follow?[heatContext.start,heatContext.end]:timeRange(choice,now,{from:$('heatFrom').value,to:$('heatTo').value,origin});
 const hourly=hourlyRange(choice,start,end);
 const buckets=heatBuckets(usage.events,start,end,hourly,chat,model);
 const max=buckets.reduce((n,b)=>Math.max(n,b.tokens),1);
 cells.replaceChildren();
 const caption=$('heatDate');
 caption.hidden=!buckets.length;
 if(buckets.length){
  const first=new Date(start),last=new Date(end-1);
  const date=d=>d.toLocaleDateString('zh-CN',{year:'numeric',month:'numeric',day:'numeric'});
  caption.textContent=first.toDateString()===last.toDateString()?date(first):date(first)+' – '+date(last);
 }
 if(!buckets.length){cells.textContent=choice==='custom'?'请选择有效的起止时间。':'没有用量记录';return}
 const fragment=document.createDocumentFragment();
 let previous;
 const current=Math.max(0,buckets.findIndex(bucket=>String(bucket.start)===activeHeatStart));
 for(const [index,bucket] of buckets.entries()){
  const day=new Date(bucket.start),button=document.createElement('button');
  const newMonth=!previous||day.getMonth()!==previous.getMonth();
  button.type='button';
  button.dataset.start=String(bucket.start);
  button.dataset.index=String(index);
  button.tabIndex=index===current?0:-1;
  button.textContent=hourly?clockLabel.format(day):(newMonth?day.getMonth()+1+'/':'')+day.getDate();
  const time=hourly||bucket.start!==new Date(bucket.start).setHours(0,0,0,0)||bucket.end!==new Date(bucket.start).setHours(24,0,0,0)
   ?fullStamp.format(day)+' – '+fullStamp.format(bucket.end):day.toLocaleDateString('zh-CN');
  button.setAttribute('aria-label',time+'\n'+fmt(bucket.tokens)+' Token');
  if(bucket.tokens)button.style.setProperty('--heat',Math.round(22+74*Math.sqrt(bucket.tokens/max))+'%');
  else button.className='heat-empty';
  if(bucket.tokens/max>.36)button.className='heat-high';
  button.onpointerenter=()=>showHeatTip(button);
  button.onblur=button.onpointerleave=hideHeatTip;
  button.onclick=()=>{
   drillRange=[bucket.start,bucket.end];
   $('range').value='custom';
   $('from').value=localDate(bucket.start);
   $('to').value=localDate(bucket.end-1);
   render();$('rangeLabel').focus();
  };
  fragment.append(button);
  previous=day;
 }
 cells.append(fragment);
}
function update(data){
 // An open panel can receive a snapshot from the previous server version.
 usage={...data,rates:{...data.rates,...autoReviewRates}};
 history=historyIndex(usage);
 $('prices').replaceChildren();
 for(const [m] of [...history.latest].sort((a,b)=>b[1]-a[1])){
  const row=$('prices').insertRow();
  for(const value of [m,...(usage.rates[m]||['待定价','—','—','—'])])row.insertCell().textContent=value;
 }

 activity={...data.activity};
 for(const [stamp,id] of data.events)activity[id]=Math.max(activity[id]||0,stamp);
 usage.threads=threadLabels(data.threads,activity);
 const warning=coverageMessage(data);
 $('coverage').hidden=!warning;
 $('coverage').textContent=warning?'统计可能不完整。'+warning:'';
 const model=$('model'),previousModel=model.value;model.replaceChildren(new Option('全部模型',''));
 for(const name of [...new Set(data.events.map(row=>row[2]))].sort())model.add(new Option(name,name));
 model.value=previousModel;
 if(model.selectedIndex<0)model.selectedIndex=0;
 const sel=$('chat'),old=sel.value;sel.replaceChildren(new Option('全部对话',''));
 for(const [id,title] of Object.entries(usage.threads).sort((a,b)=>(activity[b[0]]||0)-(activity[a[0]]||0)||a[1].localeCompare(b[1],'zh-CN')))sel.add(new Option(title,id));
 if(data.threads[old])sel.value=old;
 for(const key of ['chat','model'])if($(key+'Picker').open)fillPicker(key);

}
async function refreshUsage(){
 if(busy)return;
 busy=true;
 $('refresh').disabled=true;
 $('refreshError').hidden=true;
 $('status').textContent='正在刷新…';
 try{
  const r=await rpc('tools/call',{name:'read_usage',arguments:{revision}});
  if(r?.isError)throw Error(r.content?.[0]?.text||'读取失败');
  if(!r?._meta?.revision||(!r._meta.usage&&!usage))throw Error('未收到用量数据');
  const incoming=r._meta.usage;
  if(incoming&&!incoming.events.length&&coverageMessage(incoming))throw Error(coverageMessage(incoming).split('。')[0]+(incoming.denied?'，请检查读取权限':''));
  if(r._meta.usage)update(r._meta.usage);
  revision=r._meta.revision;
  snapshotTime=Date.now();
  render();
  $('status').textContent='上次刷新 · '+new Date(snapshotTime).toLocaleTimeString('zh-CN',{hour12:false});
 }catch(e){
  $('status').textContent=usage?'上次成功刷新 · '+new Date(snapshotTime).toLocaleString('zh-CN',{hour12:false}):'暂无可用数据';
  const reason=/EACCES|EPERM/.test(e.message)?'请检查本机日志读取权限':String(e.message||'读取失败');
  $('refreshError').textContent='刷新失败。'+(usage?'仍显示上次数据。':'')+reason.replace(/。$/,'')+'。点击刷新按钮重试。';
  $('refreshError').hidden=false;
 }
 finally{busy=false;$('refresh').disabled=false}
}
$('compareToggle').onclick=()=>{
 const panel=$('comparison');
 panel.hidden=!panel.hidden;
 $('compareToggle').setAttribute('aria-expanded',String(!panel.hidden));
 if(!panel.hidden&&usage)updateComparison(usage,heatContext);
};
$('refresh').onclick=refreshUsage;
for(const id of ['range','from','to']){
 for(const event of ['input','change'])$(id).addEventListener(event,()=>{drillRange=null});
}
bindCustomDates($('from'),$('to'),render);
for(const id of ['range','chat','model'])$(id).addEventListener('input',render);
$('search').addEventListener('input',renderConversations);
$('csv').onclick=()=>{
 const safe=value=>{let text=String(value);if(/^[=+@\-\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"'};
 const csv=[['时间 UTC','对话名称','模型','输入','缓存读取','缓存写入','输出','推理','总 Token','估算 USD'],...exportRecords(matches,usage)].map(row=>row.map(safe).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='Codex-Token.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 const {start,end}=heatContext;
 const scope=[localDate(start).replace('T',' ')+' 至 '+localDate(end-1).replace('T',' '),$('chatValue').textContent,$('modelValue').textContent,fmt(matches.length)+' 笔'];
 $('csvScope').textContent='顶部筛选（本地时间） · '+scope.join(' · ')+'。CSV 使用 UTC 时间。';
 $('csvFallback').hidden=false;$('csvText').value=csv;
};
const build=document.querySelector('meta[name="panel-build"]').content;
let checking=false,checkTimer;
function scheduleCheck(){
 clearTimeout(checkTimer);
 if(!document.hidden)checkTimer=setTimeout(checkPanel,15000);
}
let legacyCheckAt=0,legacyUri='';
async function readPanelUpdate(force=false){
 // resources/list is supported by live servers from before UI hot updates existed.
 const list=await rpc('resources/list',{});
 const resource=list?.resources?.find(item=>item.uri.startsWith('ui://token-meter/')&&item.uri.endsWith('/dashboard.html'));
 if(!resource)return null;
 const advertised=resource._meta?.['token-meter/build'];
 if(advertised===build)return null;
 if(!advertised&&!force&&resource.uri===legacyUri&&Date.now()-legacyCheckAt<60000)return null;
 const reply=await rpc('resources/read',{uri:resource.uri});
 const html=reply?.contents?.find(item=>item.uri===resource.uri)?.text;
 const revision=html?.match(/<meta name="panel-build" content="([0-9a-f]{64})">/)?.[1];
 if(!revision)return null;
 legacyCheckAt=Date.now();legacyUri=resource.uri;
 return revision===build?null:{revision,html};
}
async function checkPanel(){
 clearTimeout(checkTimer);
 if(checking||document.hidden)return;
 checking=true;
 try{
  const next=await readPanelUpdate();
  if(next?.html&&next.revision!==build&&!document.hidden&&!busy&&pending.size===0){
   const controls=Object.fromEntries(['range','chat','model','from','to','search','metric','trendMetric','rank','heatRange','heatFrom','heatTo'].map(id=>[id,$(id).value]));
   window.meterResume={serial,origin:parentOrigin,mode:$('full').hidden?'fullscreen':'inline',controls,usage,revision,snapshotTime,failure:$('refreshError').hidden?'':$('refreshError').textContent,status:$('status').textContent};
   document.open();document.write(next.html);document.close();
   return;
  }
 }catch{/* Keep the working view if the host is reconnecting. */}
 finally{checking=false}
 scheduleCheck();
}
async function connect(){try{
 const resume=window.meterResume;
 delete window.meterResume;
 if(resume){
  setMode(resume.mode);
  if(resume.usage){
   if(resume.failure){$('refreshError').textContent=resume.failure;$('refreshError').hidden=false}
   update(resume.usage);revision=resume.revision;
   for(const [id,value] of Object.entries(resume.controls))if($(id))$(id).value=value;
   syncRank();syncMetric();syncTrend();render();$('status').textContent=resume.status;$('refresh').disabled=false;
  }else await refreshUsage();
 }else{
  const init=await rpc('ui/initialize',{appInfo:{name:'token-meter',version:'1.1.0'},appCapabilities:{},protocolVersion:'2026-01-26'});
  setMode(init.hostContext?.displayMode||'inline');
  parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/initialized',params:{}},parentOrigin);
  await refreshUsage();
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(checkTimer);else checkPanel()});
 scheduleCheck();
 }catch(e){$('status').textContent='连接失败 · '+e.message;setTimeout(connect,5000)}}
connect();
