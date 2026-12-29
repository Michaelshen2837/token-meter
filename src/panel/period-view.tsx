import {metricIcon} from './visuals.js';
import {unpriced,money,costTicks,percentage,percentagePoints} from './presentation.js';
import {compactMenu} from './compact-menu.js';
import React,{useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ResponsiveContainer,LineChart,Line,XAxis,YAxis,CartesianGrid,Tooltip} from 'recharts';
import {compactRange} from './timeline.js';
import {timeRange} from './ranges.js';
import {previousPeriod} from './comparison.js';
import {summarizePeriod} from './period-analysis.js';

const unavailable=p=>unpriced(p?.n,p?.unknown);
const chartValue=(p,metric)=>metric==='cost'&&unavailable(p)?null:p?.[metric];
const number=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const stamp=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const rangeLabel=p=>stamp.format(p.start)+' – '+stamp.format(p.end);
const hit=p=>p.input?100*p.hit/p.input:null;
const cash=p=>unavailable(p)?'待定价':money(p?.cost??0)+(p?.unknown?'（未定价 '+number.format(p.unknown)+' Token）':'');
function difference(a,b,format){
  const delta=a-b;
  return (delta>0?'+':'')+format(delta)+(b?'（'+(delta>0?'+':'')+percentage(delta/b*100)+'）':'');
}
function clockHour(time){
  const d=new Date(time);
  return d.getHours()+d.getMinutes()/60+d.getSeconds()/3600+d.getMilliseconds()/3600000;
}
function TodaySeries({periods,metric}){
  const container=React.useRef(null);
  const [width,setWidth]=useState(360),[active,setActive]=useState(null);
  React.useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(1,entry.contentRect.width)));
    observer.observe(container.current);
    return ()=>observer.disconnect();
  },[]);
  const left=58,right=Math.max(left+1,width-26),top=12,bottom=151;
  const points=useMemo(()=>periods.map((period,index)=>period.buckets.map(bucket=>({
    bucket, hour:index===1&&bucket.end===period.end?24:clockHour(bucket.end), value:chartValue(bucket,metric)
  }))),[periods,metric]);
  const peak=useMemo(()=>Math.max(0,...points.flat().map(p=>p.value))||1,[points]);
  const maximum=metric==='cost'?Math.ceil(peak*50)/50:peak;
  const hours=useMemo(()=>[...new Set(points.flat().map(p=>p.hour))].sort((a,b)=>a-b),[points]);
  const step=width<400?6:width<650?4:3;
  const ticks=Array.from({length:24/step+1},(_,i)=>i*step);
  const x=h=>left+h/24*(right-left),y=v=>bottom-v/maximum*(bottom-top);
  const selected=hours.includes(active)?active:null;
  function hover(e){
    const hour=(e.clientX-e.currentTarget.getBoundingClientRect().left-left)*24/(right-left);
    if(!hours.length||hour<0||hour>hours.at(-1)+0.12){setActive(null);return}
    setActive(hours.reduce((near,h)=>Math.abs(h-hour)<Math.abs(near-hour)?h:near));
  }
  function key(e){
    if(e.key==='Escape'){setActive(null);return}
    if(!['Home','End','ArrowLeft','ArrowRight'].includes(e.key)||!hours.length)return;
    e.preventDefault();
    const index=hours.indexOf(active);
    setActive(e.key==='Home'?hours[0]:e.key==='End'?hours.at(-1):hours[Math.max(0,Math.min(hours.length-1,index+(e.key==='ArrowRight'?1:-1)))]);
  }
  return <><div className="period-legend"><span>━ 今天</span><span>┄ 昨天全天</span></div>
    <div className="today-series" ref={container}>
      <svg height="190" viewBox={`0 0 ${width} 190`} tabIndex={0} role="group" aria-label="今日分时对照，左右方向键查看时段" onKeyDown={key}
        onFocus={()=>setActive(hours[0]??null)} onBlur={()=>setActive(null)} onPointerMove={hover} onPointerLeave={()=>setActive(null)}>
        {[0,.5,1].map(f=><g key={f}><line x1={left} x2={right} y1={y(maximum*f)} y2={y(maximum*f)} stroke="var(--edge)"/>
          <text x={left-5} y={y(maximum*f)+3} textAnchor="end">{metric==='cost'?money(maximum*f):Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(maximum*f)}</text></g>)}
        {ticks.map(h=><text key={h} x={x(h)} y={bottom+19} textAnchor="middle">{String(h).padStart(2,'0')+':00'}</text>)}
        {points.map((series,i)=>{
          const color=i?'var(--line)':'var(--accent)';
          const segments=[];
          let segment=[];
          for(const p of series){
            if(p.value===null){segment=[];continue}
            if(!segment.length)segments.push(segment);
            segment.push(p);
          }
          return <g key={i}>{segments.map((part,k)=>part.length===1?<circle key={k} cx={x(part[0].hour)} cy={y(part[0].value)} r={2} fill={color}/>:<polyline key={k} fill="none" stroke={color} strokeWidth="2" strokeDasharray={i?'5 3':undefined} points={part.map(p=>x(p.hour)+','+y(p.value)).join(' ')}/>)}
            {series.filter(p=>p.value!==null&&(p.hour===selected||p===series.at(-1))).map((p,j)=><circle key={j} cx={x(p.hour)} cy={y(p.value)} r={i?2:3} fill={color}/>)}</g>;
        })}
      </svg>
      {selected!==null&&<div role="status" className="bucket-tip compare-tip today-tip" style={{left:Math.max(0,Math.min(width-230,x(selected)+6))}}>
        {points.map((series,i)=>{
          const p=series.find(item=>item.hour===selected)??(i===1?series.find(item=>new Date(item.bucket.start).getHours()===Math.ceil(selected)-1):null);
          if(!p)return null;
          return <div key={i}><b>{i?'昨天':'今天'}</b> {metric==='cost'?cash(p.bucket):number.format(p.value)+' Token'}<small>{rangeLabel(p.bucket)}</small></div>;
        })}
      </div>}
    </div></>;
}
function Series({periods,metric,hourly}){
  const data=useMemo(()=>Array.from({length:Math.max(...periods.map(p=>p.buckets.length))},(_,i)=>({
    index:i+1,current:chartValue(periods[0].buckets[i],metric),previous:chartValue(periods[1].buckets[i],metric)
  })),[periods,metric]);
  const ticks=metric==='cost'?costTicks(data.reduce((max,row)=>Math.max(max,row.current||0,row.previous||0),0)):undefined;
  const label=i=>'第 '+i+(hourly?' 小时':' 天');
  return <><div className="period-legend"><span>━ 本期</span><span>┄ 上期</span></div>
    <ResponsiveContainer width="100%" height={190}><LineChart data={data} accessibilityLayer margin={{left:0,right:16,top:12}}>
      <CartesianGrid stroke="var(--edge)" vertical={false}/><XAxis tick={{fill:"var(--muted)"}} dataKey="index" tickFormatter={label} minTickGap={30}/>
      <YAxis tick={{fill:"var(--muted)"}} width={58} ticks={ticks} domain={ticks?[0,ticks.at(-1)]:undefined} tickFormatter={n=>metric==='cost'?money(n):n>=1e6?(n/1e6).toFixed(1)+'M':n>=1000?(n/1000).toFixed(1)+'K':n}/>
      <Tooltip isAnimationActive={false} content={({active,label:offset})=>active&&offset!=null?<div className="bucket-tip compare-tip" role="status">{periods.map((p,i)=>{
        const b=p.buckets[Number(offset)-1];
        return <div key={i}><b>{i?previousLabel:'本期'}</b> {b?<>{metric==='cost'?cash(b):number.format(b.n)+' Token'}<small>{rangeLabel(b)}</small></>:'此期已结束'}</div>
      })}</div>:null}/>
      {['current','previous'].map((key,i)=><Line key={key} dataKey={key} stroke={i?'var(--line)':'var(--accent)'} strokeDasharray={i?'5 3':undefined} strokeWidth={2} dot={false} activeDot={{r:4}} isAnimationActive={false}
        {...(periods[i].buckets.length===1?{dot:{r:3}}:{})}/>)}
    </LineChart></ResponsiveContainer></>;
}
function PeriodMenu({id,name,value,onChange,icon,children}){
  const select=React.useRef(null);
  const sync=React.useRef(null);
  React.useLayoutEffect(()=>{
    sync.current=compactMenu(select.current,icon);
    return ()=>sync.current.dispose();
  },[icon]);
  React.useLayoutEffect(()=>sync.current(),[value]);
  return <span><select hidden id={id} ref={select} aria-label={name} value={value} onChange={onChange}>{children}</select></span>;
}
function Compare({usage,context}){
  const {choice,start,end,chat,model}=context;
  const [metric,setMetric]=useState('n');
  const today=choice==='today';
  const yesterdayStart=today?timeRange('yesterday',start)[0]:null;
  const prev=today&&start===end?[yesterdayStart,yesterdayStart]:previousPeriod(choice,start,end);
  const [a,b]=prev??[];
  const hourly=choice==='today'||Math.max(end-start,b-a)<=86400000;
  const periods=useMemo(()=>(today||(choice!=='all'&&end>start&&b>a))?
    [[start,end],[a,b]].map(range=>summarizePeriod(usage,range,chat,model,hourly)):null,
    [choice,usage,start,end,a,b,chat,model,hourly]);
  const yesterday=useMemo(()=>today?summarizePeriod(usage,[yesterdayStart,start],chat,model,true):null,
    [today,usage,yesterdayStart,start,chat,model]);
  const curves=useMemo(()=>today?[periods[0],yesterday]:null,[today,periods,yesterday]);
  const previousLabel=today?'昨日同期':'上期';
  if(!prev)return <p>{choice==='all'?'请选择有限的本期时间范围以开始对比。':'请选择有效的本期起止时间。'}</p>;
  if(!periods)return <p>当前时段尚无可比较的上期。</p>;
  const rows=periods?Array.from(new Set(periods.flatMap(p=>[...p.models.keys()])),name=>{
    const items=periods.map(p=>p.models.get(name));
    return {name,items,delta:(items[0]?.[metric]??0)-(items[1]?.[metric]??0)};
  }).sort((x,y)=>Math.abs(y.delta)-Math.abs(x.delta)||x.name.localeCompare(y.name)):[];
  const [current,previous]=periods?.map(p=>p.summary)??[];
  const compared=today?curves:periods;
  const hasMissing=metric==='cost'&&compared.some(p=>p.summary.unknown>0);
  const noCosts=hasMissing&&compared.every(p=>!p.summary.n||unavailable(p.summary));
  const format=metric==='cost'?money:number.format;
  return <><div className="top"><h2>跨期对照</h2></div>
  <div className="period-pair">{periods.map((p,i)=>{
    const s=p.summary;
    return <div key={i}><b>{i?previousLabel:'本期'}</b><details className="period-time">
      <summary title={rangeLabel(p)}>{compactRange(p.start,p.end)}</summary>
      <small>{rangeLabel(p)}</small>
    </details>
    <strong>{number.format(s.n)} Token</strong><span>估算费用 {cash(s)}</span>
    <span>缓存命中率 {s.input?percentage(hit(s)):'—'}</span>
    </div>
  })}</div>
  <p className="period-delta">本期变化 · Token {difference(current.n,previous.n,number.format)} · 已定价费用 {unavailable(current)||unavailable(previous)?'待定价':difference(current.cost,previous.cost,money)} · 命中率 {hit(current)===null||hit(previous)===null?'—':percentagePoints(hit(current)-hit(previous))}</p>
  <div className="top"><h3>分时对照</h3><PeriodMenu id="compareMetric" icon={metricIcon} name="分时对照指标" value={metric} onChange={e=>setMetric(e.target.value)}><option value="n">Token</option><option value="cost">费用 USD</option></PeriodMenu></div>
  {hasMissing&&<p className="price-note">{noCosts?'费用待定价':'仅统计已定价费用，完全未定价的时段留空。'}</p>}
  {!noCosts&&(choice==='today'?<TodaySeries periods={curves} metric={metric}/>:<Series periods={periods} metric={metric} hourly={hourly}/>)}
  <div className="scroll comparison-table">
    <table aria-label={metric==='cost'?'各模型估算费用差额（USD）':'各模型 Token 差额'}>
      <thead><tr><th>模型</th><th>本期</th><th>{previousLabel}</th><th>差额</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.name}>
        <td>{r.name}</td>
        {r.items.map((item,i)=><td key={i} data-label={i?previousLabel:'本期'}>{metric==='cost'?cash(item):number.format(item?.n??0)}</td>)}
        <td data-label="差额">{metric==='cost'&&r.items.some(unavailable)?'—':(r.delta>0?'+':'')+format(r.delta)}</td>
      </tr>)}</tbody>
    </table>
  </div>
  {!rows.length&&<p>两期均无匹配用量。</p>}</>;
}
let root;
export function updateComparison(usage,context){
  root??=createRoot(document.getElementById('comparison'));
  root.render(<Compare usage={usage} context={context}/>);
}
