const hour = 3600000;
const timeFormat = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'});
export const clock = t => timeFormat.format(t);
const dayFormat = new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric'});
export const date = t => dayFormat.format(t);
export function barTimeline(choice,start,end){
  const calendarDay = choice==='today'||choice==='yesterday';
  const first = new Date(start);
  const last = new Date(end);
  if(calendarDay)last.setTime(new Date(first.getFullYear(),first.getMonth(),first.getDate()+1).getTime());
  if(choice==='month')last.setTime(new Date(first.getFullYear(),first.getMonth()+1,1).getTime());
  const daily = ['month','lastMonth','168','720'].includes(choice)||(!calendarDay && last.getTime()-start>25*hour);
  const edges = [start];
  if(daily){
    const cursor=new Date(first);
    cursor.setHours(0,0,0,0);
    const step=Math.max(1,Math.ceil((last.getTime()-start)/(60*24*hour)));
    while(cursor<last){
      cursor.setDate(cursor.getDate()+step);
      edges.push(Math.min(+cursor,+last));
    }
  }else{
    const count=Math.min(25,Math.max(1,Math.ceil((+last-start)/hour)));
    for(let i=1;i<=count;i++)edges.push(start+(+last-start)*i/count);
  }
  const n=edges.length-1;
  const full=t=>new Date(t).getFullYear()+'/'+date(t)+' '+clock(t);
  const labels=edges.slice(0,-1).map((t,i)=>full(t)+' – '+full(edges[i+1]));
  return {edges,labels,choice,start,end:+last,calendarDay,daily};
}

export function axisTicks(timeline,width){
  const {edges,start,end,calendarDay,daily,choice}=timeline;
  const n=edges.length-1;
  const steps=Math.min(n,Math.max(1,Math.min(6,Math.floor(width/(calendarDay?52:100)))));
  const crossedYear=new Date(start).getFullYear()!==new Date(end-1).getFullYear();
  return Array.from({length:steps+1},(_,j)=>{
    const index=Math.round(n*j/steps),last=index===n;
    const stamp=last && ['month','lastMonth'].includes(choice)?end-1:edges[index];
    const day=(crossedYear?new Date(stamp).getFullYear()+'/':'')+date(stamp);
    const crossDay=new Date(start).toDateString()!==new Date(end).toDateString();
    let label=calendarDay?(last?'24:00':clock(stamp)):day;
    if(!calendarDay && (!daily||choice==='custom'||choice==='all'))label=(crossDay?day+' ':'')+clock(stamp);
    return {position:index/n,label};
  });
}

export function trendPoints(timeline,buckets,stop,metric){
  const {edges}=timeline;
  let sum=0,missing=0,total=0;
  const points=[{time:edges[0],position:0,value:0}];
  for(const [i,b] of buckets.entries()){
    if(edges[i]>=stop)break;
    const tokens=b.命中输入+b.未命中输入+b.输出;
    total+=tokens;
    missing+=b.missing||0;
    sum+=metric==='n'?tokens:b.cost;
    const time=Math.min(stop,edges[i+1]);
    points.push({time,position:i+(time-edges[i])/(edges[i+1]-edges[i]),value:metric==='cost'&&missing>0&&missing===total?null:sum,missing});
  }
  return points;
}

// End is exclusive. Midnight belongs to the close of the preceding display day.
export function compactRange(start,end){
  const first=new Date(start),last=new Date(Math.max(start,end-1));
  const years=first.getFullYear()!==last.getFullYear();
  const day=d=>(years?d.getFullYear()+'/':'')+date(d);
  const midnight=t=>new Date(t).setHours(0,0,0,0)===t;
  const same=first.toDateString()===last.toDateString();
  if(midnight(start)&&midnight(end)&&end>start){
    return same?day(first)+' 全天':day(first)+' – '+day(last);
  }
  return day(first)+' '+clock(start)+' – '+(same?'':day(last)+' ')+(midnight(end)&&end>start?'24:00':clock(end));
}
