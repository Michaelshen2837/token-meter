import React from 'react';
import {createRoot} from 'react-dom/client';
import {ResponsiveContainer, BarChart, LineChart, Bar, Line, XAxis, YAxis, Tooltip, ReferenceLine, CartesianGrid} from 'recharts';
const roots=new WeakMap();
import {date,clock,axisTicks} from './panel/timeline.js';
const tokenLabel = v => {
  for(const [threshold,unit] of [[1e9,'B'],[1e6,'M'],[1e3,'K']] as const){
    if(Math.abs(v)>=threshold)return (v/threshold).toFixed(1)+unit;
  }
  return String(v);
};
const series = [
  {name:'命中输入',color:'#7166dc'}, {name:'未命中输入',color:'#84a9ec'}, {name:'输出',color:'#d98954'}
];
const count = new Intl.NumberFormat('zh-CN');
function BucketTooltip({active,payload,timeline,expense}) {
  const bucket = payload?.[0]?.payload;
  if (!active || !bucket || !timeline) return null;
  const total = series.reduce((sum, item) => sum + bucket[item.name], 0);
  return <div className="bucket-tip" role="tooltip">
    <div className="tip-time">{timeline.labels[bucket.time]}</div>
    {expense ? <div className="tip-total">已定价费用 <strong>{bucket.cost.toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:6})}</strong>{bucket.missing>0&&<small>部分未定价</small>}</div> : <><div className="tip-total"><span>总量</span><strong>{count.format(total)} <small>Token</small></strong></div>
    {series.map(({name,color})=><div className="tip-part" key={name}><i style={{background:color}}/><span>{name}</span><b>{count.format(bucket[name])}</b></div>)}
    </>}
  </div>;
}
function TimeAxis({timeline}){
  const ref=React.useRef(null);
  const [width,setWidth]=React.useState(250);
  React.useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return ()=>observer.disconnect();
  },[]);
  return <div ref={ref} className="hour-axis" aria-label="时间轴">{axisTicks(timeline,width).map(({position,label})=>
    <span key={position} style={{left:position*100+'%'}}>{label}</span>)}</div>;
}
export function drawUsageChart(id,values,start,end,currency,timeline,options={}){
  const target=document.getElementById(id);
  if(!roots.has(target))roots.set(target,createRoot(target));
  if(!timeline){roots.get(target).render(<p className="chart-empty">所选范围内没有用量记录</p>);return}
  const bars=id==='bars';
  const data=bars?values.map((value,time)=>timeline.edges[time]>=end?{time}:{time,...value}):values;
  const label=(t,payload)=>{
    if(bars)return timeline.labels[t];
    const stamp=payload?.[0]?.payload?.time;
    return stamp==null?'':new Date(stamp).getFullYear()+'/'+date(stamp)+' '+clock(stamp);
  };
  const expense=options.metric==='cost';
  const Plot=bars?BarChart:LineChart;
  roots.get(target).render(<><ResponsiveContainer width="100%" height={168}><Plot data={data} accessibilityLayer={!bars} onClick={bars ? state=>{
      const index=state?.activeTooltipIndex;
      if(index!=null && timeline.edges[Number(index)]<end && data[Number(index)])options.select(Number(index));
    }:undefined} margin={{top:12,right:22,left:0,bottom:0}}>
    <CartesianGrid stroke="var(--edge)" vertical={false}/>{bars?<XAxis dataKey="time" hide/>:<XAxis dataKey="position" type="number" hide domain={[0,timeline.edges.length-1]} ticks={data.map(p=>p.position)}/>}
    <YAxis width={54} tickFormatter={(bars&&!expense)||currency==='Token'?tokenLabel:undefined}/>
    <Tooltip content={bars ? props=><BucketTooltip {...props} timeline={timeline} expense={expense}/> : undefined} cursor={bars ? {fill:"var(--wash)"} : undefined} isAnimationActive={false} labelFormatter={label} formatter={(v,name)=>[bars||currency==='Token'?count.format(Number(v)):Number(v).toFixed(4),bars?name:currency]} contentStyle={{background:'var(--card)'}}/>
    {bars&&options.selected!=null&&<ReferenceLine x={options.selected} stroke="var(--accent)" strokeDasharray="3 3"/>}
    {bars&&expense?<Bar dataKey="cost" fill="var(--line)" isAnimationActive={false}/>:bars?series.map(({name,color})=><Bar key={name} name={name} dataKey={name} stackId="tokens" fill={color} isAnimationActive={false}/>):<Line dataKey="value" stroke={currency==='Token'?'var(--accent)':'var(--line)'} strokeWidth={2.5} dot={false} isAnimationActive={false}/>}
  </Plot></ResponsiveContainer><TimeAxis timeline={timeline}/></>);
}
