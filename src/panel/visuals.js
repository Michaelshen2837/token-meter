// Shared by the HTML controls, compact menus and React charts.
export const series=[
  {name:'命中输入',color:'var(--series-hit)'},
  {name:'未命中输入',color:'var(--series-miss)'},
  {name:'输出',color:'var(--series-output)'}
];
export const icons={
  brand:'M5.75 3.75h12.5a2.75 2.75 0 0 1 2.75 2.75v9a2.75 2.75 0 0 1-2.75 2.75H11L6.5 21v-2.75h-.75A2.75 2.75 0 0 1 3 15.5v-9a2.75 2.75 0 0 1 2.75-2.75ZM6.5 11.5H9l2-4 2.5 7 2-4h2',
  calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1m-9 3h1m3 0h1',
  compare:'M4 8h16l-4-4m4 12H4l4 4',
  cache:'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  close:'M6 6l12 12M6 18 18 6',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  right:'m9 5 7 7-7 7',
  back:'m10 5-7 7 7 7M3 12h18',
  split:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 4v16',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2.5 5 5 5',
  refresh:'M20 5v6h-6M20 11a8 8 0 1 0-2 6.5',
  full:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  bars:'M4 20V10h3v10zm7 0V4h3v16zm7 0v-7h3v7z',
  trend:'M3 17l5-7 5 3 7-9',
  heat:'M3 4h18v16H3zm6 0v16m6-16v16M3 10h18M3 15h18',
  chat:'M3 4h18v12H9l-5 4v-4H3z',
  models:'M12 3l9 5-9 5-9-5zm-9 9 9 5 9-5m-18 5 9 5 9-5',
  tokens:'M5 19v-5m7 5V5m7 14V9',
  cost:'M3 6h18v12H3z M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  sort:'M4 6h15M4 12h10M4 18h6m7-5v7m-3-3 3 3 3-3',
  chevron:'m7 10 5 5 5-5',
  check:'m5 12 4 4 10-10'
};
export const metricIcon=value=>value==='n'?icons.tokens:icons.cost;
export function icon(path){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const line=document.createElementNS(ns,'path');
  line.setAttribute('d',path);
  svg.append(line);
  return svg;
}
export function setupIcons(){
  for(const name of ['chevron','check']){
    const mask='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="'+icons[name]+'"/></svg>';
    document.documentElement.style.setProperty('--'+name,'url("data:image/svg+xml,'+encodeURIComponent(mask)+'")');
  }
}
