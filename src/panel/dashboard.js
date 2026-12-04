import {diagnostic} from './diagnostic.js';
import {updateComparison} from './period-view.tsx';
import {historyIndex,contributors,heatBuckets} from './insights.js';
import {timeRange,hourlyRange} from './ranges.js';
import {trendPoints} from './timeline.js';
import {compactMenu} from './compact-menu.js';
import {autoReviewRates} from '../pricing.js';
import {previousPeriod,previousTotals} from './comparison.js';
import {aggregate,exportRecords} from './aggregate.js';
import {drawUsageChart} from '../charts.tsx';
const $=id=>document.getElementById(id), fmt=n=>n.toLocaleString('zh-CN'), usd=n=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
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
$('from').value=localDate(today);$('to').value=localDate(Date.now());
let snapshotTime=window.meterResume?.snapshotTime??Date.now();
let activity={},history;
let expanded=null,disposeDiagnostic;
let matches=[], conversationGroups=[], chart, selectedSlot=null, tableScoped=false, rangeKey;
function resetBucket(){selectedSlot=null;tableScoped=false}
function renderBars(){
 if(!chart)return;
 const {buckets,start,end,timeline}=chart;
 drawUsageChart('bars',buckets,start,end,null,timeline,{metric:$('metric').value,selected:selectedSlot,select:selectSlot});
}
function renderTrend(){
 if(!chart)return;
 const {start,end,timeline,buckets}=chart;
 const metric=$('trendMetric').value;
 const values=timeline?trendPoints(timeline,buckets,end,metric):[];
 drawUsageChart('line',values,start,end,metric==='n'?'Token':'USD',timeline);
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
  const share=total?(100*g[mode]/total).toFixed(1)+'%':'—';
  item.textContent=usage.threads[g.key]+' · '+fmt(g.n)+' Token · '+(mode==='cost'?amount(g.cost,g.missing,g.n)+' · ':'')+share;
  $('leaders').append(item);
 }
 const models=sortGroups(bucket.models.values(),mode).map(g=>g.key+' '+(mode==='n'?fmt(g.n)+' Token':amount(g.cost,g.missing,g.n)));
 $('bucketModels').textContent=models.length?'模型贡献 · '+models.join('，'):'此时段没有用量';
 $('showBucket').hidden=!rows.length;
}
const metricIcon=value=>value==='n'?'M5 19v-5m7 5V5m7 14V9':'M3 6h18v12H3z M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0';
const syncMetric=compactMenu($('metric'),metricIcon);
const syncTrend=compactMenu($('trendMetric'),metricIcon);
$('trendMetric').onchange=renderTrend;
const syncRank = compactMenu($('rank'),()=>'M4 6h15M4 12h10M4 18h6m7-5v7m-3-3 3 3 3-3');
$('metric').onchange=()=>{if(tableScoped){$('rank').value=$('metric').value;syncRank()}renderBars();renderBucket();renderConversations()};
$('clearBucket').onclick=()=>{resetBucket();selectSlot(null);$('bars').focus()};
$('bars').onkeydown=e=>{
 const n=chart?.timeline?chart.buckets.filter((_,i)=>chart.timeline.edges[i]<chart.end).length:0;
 if(!n)return;
 if(e.key==='Escape'){resetBucket();selectSlot(null)}
 else if(['ArrowRight','ArrowLeft','Enter',' '].includes(e.key)){
  e.preventDefault();
  const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
  selectSlot(selectedSlot===null?(step<0?n-1:0):Math.min(n-1,Math.max(0,selectedSlot+step)));
 }
};
$('showBucket').onclick=()=>{tableScoped=true;$('rank').value=$('metric').value;syncRank();$('search').value='';renderConversations();$('chatTitle').focus();$('chatTitle').scrollIntoView({block:'start'})};
$('rank').onchange=renderConversations;
const glyphs=[
 'M4 20V10h3v10zm7 0V4h3v16zm7 0v-7h3v7z',
 'M3 17l5-7 5 3 7-9',
 'M3 4h18v16H3zm6 0v16m6-16v16M3 10h18M3 15h18',
 'M3 4h18v12H9l-5 4v-4H3z',
 'M12 3l9 5-9 5-9-5zm-9 9 9 5 9-5m-18 5 9 5 9-5',
 'M3 4h18v16H3zm0 5h18m-12 0v11'
];
document.querySelectorAll('h2').forEach((title,index)=>{
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('heading-icon');
 path.setAttribute('d',glyphs[index]||glyphs[4]);svg.append(path);title.prepend(svg);
});
const money=v=>'$'+usd(v);
function track(cell,values,denominator=values.reduce((a,b)=>a+b,0)){
 const bar=document.createElement('div');bar.className='usage-track';
 const labels=['命中输入','未命中输入','输出'];
 bar.title=values.map((v,i)=>(values.length===1?'用量':labels[i])+' '+fmt(v)).join(' · ');bar.setAttribute('aria-label',bar.title);
 values.forEach((v,i)=>{const part=document.createElement('i');part.style.width=(denominator?100*v/denominator:0)+'%';part.style.background=['#7166dc','#84a9ec','#d98954'][i];bar.append(part)});cell.append(bar);
}
function addLegend(body){const box=document.createElement('div');box.className='legend';['命中输入','未命中输入','输出'].forEach((v,i)=>{const item=document.createElement('span');item.textContent=v;item.style.setProperty('--swatch',['#7166dc','#84a9ec','#d98954'][i]);box.append(item)});body.closest('.scroll').before(box)}
addLegend($('rows'));addLegend($('models'));
const pickerKeys=['range','chat','model'];
function syncPickers(){
 for(const key of pickerKeys)$(key+'Value').textContent=$(key).selectedOptions[0]?.text||'全部';
}
function fillPicker(key){
 const select=$(key),query=$(key+'Find').value.trim().toLowerCase(),list=$(key+'List');list.replaceChildren();
 for(const opt of select.options){
  if(query&&!opt.text.toLowerCase().includes(query))continue;
  const b=document.createElement('button');b.textContent=opt.text;b.setAttribute('aria-pressed',String(opt.selected));
  b.onclick=()=>{select.value=opt.value;$(key+'Picker').open=false;$(key+'Label').focus();select.dispatchEvent(new Event('change'));render()};list.append(b);
 }
 if(!list.childElementCount)list.textContent='没有匹配项';
}
syncPickers();
for(const key of pickerKeys){
 const picker=$(key+'Picker');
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
 const percent=previous?' ('+sign+(100*Math.abs(difference)/previous).toFixed(1)+'%)':'';
 return '较上期 '+sign+format(Math.abs(difference))+percent;
}
function renderCostAndComparison(result,choice,start,end,chat,model){
 const {breakdown,input,output,cost,unknown}=result;
 const list=$('costParts');list.replaceChildren();
 const names=['普通输入','缓存命中','缓存写入','输出'];
 for(const [i,n] of breakdown.entries()){
  const term=document.createElement('dt'),value=document.createElement('dd');
  term.textContent=names[i];value.textContent='$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6});list.append(term,value);
 }
 if(unknown){
  const term=document.createElement('dt'),value=document.createElement('dd');
  term.textContent='未定价';value.textContent=fmt(unknown)+' Token';list.append(term,value);
 }
 $('saving').textContent='缓存读取预计节省 '+money(result.savings)+(unknown?' · 仅已定价':'');
 const period=previousPeriod(choice,start,end);
 $('tokenDelta').hidden=$('drivers').hidden=!period;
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
 const unpriced=(unknown>0 && unknown===input+output)||(prev.missing>0 && prev.missing===prev.tokens);
 $('costDelta').textContent=unpriced?'上期对比 · 缺少单价':deltaText(cost,prev.cost,money)+(unknown||prev.missing?' · 仅已定价':'');
 const periodText=period.map(t=>new Date(t).toLocaleString('zh-CN')).join(' – ');
 $('tokenDelta').title=$('costDelta').title=periodText;
}
function render(){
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
 chart={buckets:result.matches.length?buckets:[],start,end,timeline:result.matches.length?timeline:null};
 renderBars();renderBucket();
 renderHeat();
 if(!$('comparison').hidden)updateComparison(usage,heatContext);
 matches=result.matches;
 renderCostAndComparison(result,choice,start,end,selected,$('model').value);
 $('hit').textContent=input?(100*cache/input).toFixed(1)+'%':'—';
 $('models').replaceChildren();
 for(const [name,g] of [...models].sort((a,b)=>b[1].n-a[1].n)){const row=$('models').insertRow();for(const value of [name,fmt(g.n),amount(g.cost,g.missing,g.n)])row.insertCell().textContent=value;track(row.insertCell(),g.parts)}
 $('total').textContent=fmt(input+output);$('input').textContent=fmt(input);$('output').textContent=fmt(output);
 $('cost').textContent=amount(cost,unknown,input+output);$('cached').textContent=fmt(cache);$('uncached').textContent=fmt(input-cache);$('reason').textContent='其中推理 '+fmt(reason);
 $('error').textContent=custom&&!valid?'请选择有效的起止时间。':'';
 renderTrend();
 conversationGroups=[...groups.values()];
 renderConversations();
}
function renderConversations(){
 disposeDiagnostic?.();disposeDiagnostic=null;
 const body=$('rows');body.replaceChildren();
 const query=$('search').value.trim().toLowerCase();
 const scoped=tableScoped&&chart?.buckets[selectedSlot];
 $('tableRange').textContent=scoped?chart.timeline.labels[selectedSlot]:'';
 let visibleExpanded=false;
 for(const g of sortGroups(scoped?scoped.groups.values():conversationGroups,$('rank').value)){
  const title=usage.threads[g.key];if(!title.toLowerCase().includes(query))continue;
  const row=body.insertRow(),button=document.createElement('button');button.textContent=title;button.onclick=()=>{$('chat').value=g.key;render()};const name=row.insertCell(),toggle=document.createElement('button');
  const open=expanded?.id===g.key;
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
 $('empty').textContent=body.rows.length?'':query?'没有匹配的对话':'所选范围内没有用量记录';
}
let heatContext,drillRange;
const heatRange=$('heatRange'),heatTip=$('heatTip');
for(const option of $('range').options)heatRange.add(option.cloneNode(true));
heatRange.add(new Option('近 8 周','weeks'));
const syncHeat=compactMenu(heatRange,()=>glyphs[2]);
$('heatFrom').value=$('from').value;
$('heatTo').value=$('to').value;
heatRange.onchange=renderHeat;
$('heatFrom').oninput=$('heatTo').oninput=renderHeat;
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
document.addEventListener('scroll',hideHeatTip,true);
window.addEventListener('resize',hideHeatTip);
const clockLabel=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'});
const fullStamp=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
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
 const cells=$('heatDays');
 cells.replaceChildren();
 if(!buckets.length){cells.textContent=choice==='custom'?'请选择有效的起止时间。':'没有用量记录';return}
 const fragment=document.createDocumentFragment();
 let previous;
 for(const bucket of buckets){
  const day=new Date(bucket.start),button=document.createElement('button');
  const newYear=!previous||day.getFullYear()!==previous.getFullYear();
  const newDay=!previous||day.toDateString()!==previous.toDateString();
  const newMonth=newYear||day.getMonth()!==previous.getMonth();
  const dateLabel=(newYear?day.getFullYear()+'年\n':'')+(newMonth||hourly?day.getMonth()+1+'/':'')+day.getDate();
  button.type='button';
  button.textContent=hourly?(newDay?dateLabel+'\n':'')+clockLabel.format(day):dateLabel;
  const time=hourly||bucket.start!==new Date(bucket.start).setHours(0,0,0,0)||bucket.end!==new Date(bucket.start).setHours(24,0,0,0)
   ?fullStamp.format(day)+' – '+fullStamp.format(bucket.end):day.toLocaleDateString('zh-CN');
  button.setAttribute('aria-label',time+'\n'+fmt(bucket.tokens)+' Token');
  button.style.setProperty('--heat',bucket.tokens?Math.round(22+74*Math.sqrt(bucket.tokens/max))+'%':'0%');
  if(bucket.tokens/max>.36)button.className='heat-high';
  button.onfocus=button.onpointerenter=()=>showHeatTip(button);
  button.onblur=button.onpointerleave=hideHeatTip;
  button.onkeydown=e=>{if(e.key==='Escape')hideHeatTip()};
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
  if(m==='codex-auto-review')continue;
  const row=$('prices').insertRow();
  for(const value of [m,...(usage.rates[m]||['待定价','—','—','—'])])row.insertCell().textContent=value;
 }

 activity={...data.activity};
 for(const [stamp,id] of data.events)activity[id]=Math.max(activity[id]||0,stamp);
 const model=$('model'),previousModel=model.value;model.replaceChildren(new Option('全部模型',''));
 for(const name of [...new Set(data.events.map(row=>row[2]))].sort())model.add(new Option(name,name));
 model.value=previousModel;
 const sel=$('chat'),old=sel.value;sel.replaceChildren(new Option('全部对话',''));
 for(const [id,title] of Object.entries(data.threads).sort((a,b)=>(activity[b[0]]||0)-(activity[a[0]]||0)||a[1].localeCompare(b[1],'zh-CN')))sel.add(new Option(title,id));
 if(data.threads[old])sel.value=old;
 for(const key of ['chat','model'])if($(key+'Picker').open)fillPicker(key);

}
async function refreshUsage(){
 if(busy)return;
 busy=true;
 $('refresh').disabled=true;
 $('status').textContent='正在刷新…';
 try{
  const r=await rpc('tools/call',{name:'read_usage',arguments:{revision}});
  if(!r?._meta?.revision)throw Error('未收到用量数据');
  if(r._meta.usage)update(r._meta.usage);
  revision=r._meta.revision;
  snapshotTime=Date.now();
  render();
  $('status').textContent='上次刷新 · '+new Date(snapshotTime).toLocaleTimeString('zh-CN',{hour12:false});
 }catch(e){$('status').textContent='刷新失败 · '+e.message}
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
for(const id of ['range','from','to','chat','model'])$(id).addEventListener('input',render);
$('search').addEventListener('input',renderConversations);
$('csv').onclick=()=>{
 const safe=value=>{let text=String(value);if(/^[=+@\-\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"'};
 const csv=[['时间 UTC','对话名称','模型','输入','缓存读取','缓存写入','输出','推理','总 Token','估算 USD'],...exportRecords(matches,usage)].map(row=>row.map(safe).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='Codex-Token.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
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
   const controls=Object.fromEntries(['range','chat','model','from','to','search','metric','trendMetric','rank'].map(id=>[id,$(id).value]));
   window.meterResume={serial,origin:parentOrigin,mode:$('full').hidden?'fullscreen':'inline',controls,usage,revision,snapshotTime,status:$('status').textContent};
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
   update(resume.usage);revision=resume.revision;
   for(const [id,value] of Object.entries(resume.controls))if($(id))$(id).value=value;
   syncRank();syncMetric();syncTrend();render();$('status').textContent=resume.status;$('refresh').disabled=false;
  }else await refreshUsage();
 }else{
  const init=await rpc('ui/initialize',{appInfo:{name:'token-meter',version:'1.0.1'},appCapabilities:{},protocolVersion:'2026-01-26'});
  setMode(init.hostContext?.displayMode||'inline');
  parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/initialized',params:{}},parentOrigin);
  await refreshUsage();
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(checkTimer);else checkPanel()});
 scheduleCheck();
 }catch(e){$('status').textContent='连接失败 · '+e.message;setTimeout(connect,5000)}}
connect();
