// The select holds the value used by the chart and table, including programmatic changes.
export function compactMenu(select, iconFor) {
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'compact-trigger';
  const menu = document.createElement('div');
  menu.className = 'compact-popup';
  menu.id = select.id + '-menu';
  menu.popover = 'auto';
  menu.setAttribute('role','menu');
  const name = select.getAttribute('aria-label');
  menu.setAttribute('aria-label',name);
  trigger.setAttribute('aria-controls',menu.id);
  trigger.setAttribute('aria-haspopup','menu');

  const ns = 'http://www.w3.org/2000/svg';
  function icon(path) {
    const svg = document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    const line = document.createElementNS(ns,'path');
    line.setAttribute('d',path);
    svg.append(line);
    return svg;
  }
  const glyph = icon(iconFor(select.value));
  const label = document.createElement('span');
  trigger.append(glyph,label,icon('m7 10 5 5 5-5'));
  const items = Array.from(select.options, option => {
    const item = document.createElement('button');
    item.type = 'button';
    item.tabIndex = -1;
    item.setAttribute('role','menuitemradio');
    item.append(option.text,icon('m5 12 4 4 10-10'));
    item.onclick = () => {
      select.value = option.value;
      sync();
      menu.hidePopover();
      trigger.focus();
      select.dispatchEvent(new Event('change',{bubbles:true}));
    };
    menu.append(item);
    return item;
  });
  function sync() {
    label.textContent = select.selectedOptions[0].text;
    trigger.setAttribute('aria-label',name+' · '+label.textContent);
    glyph.firstChild.setAttribute('d',iconFor(select.value));
    items.forEach((item,i)=>{
      item.firstChild.data=select.options[i].text;
      item.setAttribute('aria-checked',String(i===select.selectedIndex));
    });
  }
  function place() {
    const rect = trigger.getBoundingClientRect();
    const {width,height} = menu.getBoundingClientRect();
    const left = Math.max(4,Math.min(rect.right-width,innerWidth-width-4));
    const below = rect.bottom+4;
    const top = below+height <= innerHeight-4 ? below : Math.max(4,rect.top-height-4);
    menu.style.left = left+'px';
    menu.style.top = top+'px';
  }
  function open() {
    if (!menu.matches(':popover-open')) menu.showPopover({source:trigger});
    place();
    items[select.selectedIndex].focus({preventScroll:true});
  }
  trigger.onkeydown = event => {
    if (['ArrowDown','ArrowUp'].includes(event.key)) {event.preventDefault();open()}
  };
  menu.onkeydown = event => {
    const index = items.indexOf(document.activeElement);
    if (event.key==='Escape' || event.key==='Tab') {
      if(event.key==='Escape')event.preventDefault();
      menu.hidePopover();trigger.focus();
    } else if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key==='Home'?0:event.key==='End'?items.length-1:
        (index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
      items[next].focus({preventScroll:true});
    }
  };
  menu.addEventListener('toggle',()=>{
    const opened=menu.matches(':popover-open');
    trigger.setAttribute('aria-expanded',String(opened));
    if(opened){
      document.addEventListener('scroll',place,true);
      window.addEventListener('resize',place);
    }else{
      document.removeEventListener('scroll',place,true);
      window.removeEventListener('resize',place);
    }
  });
  // Native light-dismiss treats the invoker as part of the popover.
  trigger.popoverTargetElement = menu;
  trigger.onclick = event => {
    event.preventDefault();
    if(menu.matches(':popover-open'))menu.hidePopover();else open();
  };
  trigger.setAttribute('aria-expanded','false');
  select.hidden = true;
  select.after(trigger,menu);
  select.addEventListener('change',sync);
  sync();
  sync.dispose=()=>{
    menu.hidePopover();
    menu.remove();trigger.remove();
    document.removeEventListener('scroll',place,true);
    window.removeEventListener('resize',place);
    select.removeEventListener('change',sync);
  };
  return sync;
}
