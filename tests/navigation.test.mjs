import test from 'node:test';
import assert from 'node:assert/strict';
import {heatIndex,revealItem} from '../src/panel/navigation.js';

test('heatmap follows visual columns, including short rows',()=>{
 for(const columns of [7,14]){
  const next=(index,key)=>heatIndex(index,key,30,columns);
  assert.equal(next(0,'ArrowLeft'),0);
  assert.equal(next(0,'ArrowDown'),columns);
  assert.equal(next(columns,'ArrowUp'),0);
  assert.equal(next(columns-1,'ArrowRight'),columns);
  assert.equal(next(29,'ArrowRight'),29);
  assert.equal(next(29,'ArrowDown'),29);
  assert.equal(next(28-columns+2,'ArrowDown'),28-columns+2);
  assert.equal(next(5,'Home'),0);
  assert.equal(next(5,'End'),29);
  for(const key of ['Tab','Enter','Escape',' '])assert.equal(next(1,key),null);
 }
});
test('only scroll a menu when the focused row is clipped',()=>{
 const menu={clientTop:1,clientHeight:100,scrollTop:20,getBoundingClientRect:()=>({top:10})};
 const reveal=top=>revealItem(menu,{getBoundingClientRect:()=>({top,bottom:top+30})});
 reveal(11);assert.equal(menu.scrollTop,20);
 reveal(100.5);assert.equal(menu.scrollTop,40);
 reveal(0.5);assert.equal(menu.scrollTop,29);
});
