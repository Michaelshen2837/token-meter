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
