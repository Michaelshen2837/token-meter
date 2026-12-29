// Arrow keys follow the current grid, including a partial last row.
export function heatIndex(index,key,count,columns){
  switch(key){
    case 'Home':return 0;
    case 'End':return count-1;
    case 'ArrowLeft':return Math.max(0,index-1);
    case 'ArrowRight':return Math.min(count-1,index+1);
    case 'ArrowUp':return index>=columns?index-columns:index;
    case 'ArrowDown':return index+columns<count?index+columns:index;
    default:return null;
  }
}

// Scroll only the popup, never the surrounding panel.
export function revealItem(menu,item){
  const box=menu.getBoundingClientRect(),row=item.getBoundingClientRect();
  const top=box.top+menu.clientTop,bottom=top+menu.clientHeight;
  if(row.top<top)menu.scrollTop-=Math.ceil(top-row.top);
  else if(row.bottom>bottom)menu.scrollTop+=Math.ceil(row.bottom-bottom);
}
