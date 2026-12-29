// Shared by the HTML controls, compact menus and React charts.
export const series=[
  {name:'命中输入',color:'var(--series-hit)'},
  {name:'未命中输入',color:'var(--series-miss)'},
  {name:'输出',color:'var(--series-output)'}
];
export const icons={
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
  for(const target of document.querySelectorAll('[data-icon]')){
    const svg=icon(icons[target.dataset.icon]);
    if(target.matches('h2'))svg.classList.add('heading-icon');
    target.prepend(svg);
  }
  for(const name of ['chevron','check']){
    const mask='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="'+icons[name]+'"/></svg>';
    document.documentElement.style.setProperty('--'+name,'url("data:image/svg+xml,'+encodeURIComponent(mask)+'")');
  }
}
