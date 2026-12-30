const hour=3600000;

export function timeRange(choice,now,{from,to,origin}={}){
  const today=new Date(now);
  today.setHours(0,0,0,0);
  const month=offset=>+new Date(today.getFullYear(),today.getMonth()+offset,1);
  switch(choice){
    case 'custom': return [Date.parse(from),Date.parse(to)+60000];
    case 'all': return [origin??now,now];
    case 'month': return [month(0),now];
    case 'lastMonth': return [month(-1),month(0)];
    case '24': return [now-24*hour,now];
    case 'yesterday': {
      const end=+today;
      return [today.setDate(today.getDate()-1),end];
    }
    default: {
      const days={today:1,'168':7,'720':30,weeks:56}[choice];
      return [today.setDate(today.getDate()+1-days),now];
    }
  }
}

export function hourlyRange(choice,start,end){
  return ['today','yesterday','24'].includes(choice)||(choice==='custom'&&end-start<=24*hour);
}

// Keep local calendar boundaries even on days with a daylight-saving transition.
export function wholeDay(date){
  const day=date.split('T')[0];
  return [day+'T00:00',day+'T23:59'];
}

// Work in local calendar days rather than 24-hour durations so a DST transition
// never creates a missing day. Page zero is the most recent window.
export function heatWindow(start,end,page=0){
  if(!(end>start))return {start,end,pages:1,page:0};
  function ordinal(t){
    const day=new Date(t);
    const copy=new Date(0);
    copy.setUTCFullYear(day.getFullYear(),day.getMonth(),day.getDate());
    return +copy/86400000;
  }
  const days=ordinal(end-1)-ordinal(start)+1;
  const size=112;
  const pages=Math.ceil(days/size);
  const index=Math.max(0,Math.min(pages-1,page));
  function edge(offset){
    const d=new Date(end-1);
    d.setHours(0,0,0,0);
    return d.setDate(d.getDate()+1-size*offset);
  }
  return {start:index===pages-1?start:edge(index+1),end:index===0?end:edge(index),pages,page:index};
}
