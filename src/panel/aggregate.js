import {barTimeline} from './timeline.js';
import {estimateCost} from '../pricing.js';

export function lowerBound(events, time) {
  let lo = 0, hi = events.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (events[mid][0] < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function addGroup(groups, key, hit, miss, out, value, time, model) {
  let group = groups.get(key);
  if (!group) {
    group = {key, latest:time, model, n:0, cost:0, missing:0, parts:[0,0,0]};
    groups.set(key, group);
  }
  const tokens = hit + miss + out;
  group.latest = time;
  if (group.model !== model) group.model = null;
  group.n += tokens;
  group.cost += value ?? 0;
  if (value === null) group.missing += tokens;
  group.parts[0] += hit;
  group.parts[1] += miss;
  group.parts[2] += out;
}

export function aggregate(usage, choice, start, end, chat, model) {
  const valid = Number.isFinite(start) && Number.isFinite(end) && start < end;
  const timeline = valid ? barTimeline(choice, start, end) : null;
  const buckets = Array.from({length: timeline ? timeline.edges.length-1 : 0}, () => ({命中输入:0, 未命中输入:0, 输出:0,cost:0,missing:0,groups:new Map(),models:new Map()}));
  const groups = new Map(), models = new Map(), matches = [];
  let savings=0, written=0;
  const breakdown=[0,0,0,0];
  let input=0, cache=0, output=0, reason=0, cost=0, unknown=0, bar=0;
  for (let j=valid ? lowerBound(usage.events,start) : usage.events.length; j<usage.events.length; j++) {
    const event = usage.events[j];
    const [t,key,m,i,c,w,o,r] = event;
    if (t >= end) break;
    if ((model && model !== m) || (chat && chat !== key)) continue;
    while (t >= timeline.edges[bar+1]) bar++;
    const value = estimateCost(usage.rates[m],i,c,w,o,breakdown);
    input+=i; written+=w; cache+=c; output+=o; reason+=r; cost+=value??0;
    if (value===null) unknown+=i+o;
    buckets[bar].命中输入+=c; buckets[bar].未命中输入+=i-c; buckets[bar].输出+=o;
    const bucket=buckets[bar];
    bucket.cost+=value??0;
    if(value===null) bucket.missing+=i+o;
    addGroup(bucket.groups,key,c,i-c,o,value,t,m);
    addGroup(bucket.models,m,c,i-c,o,value,t,m);
    const rate=usage.rates[m];
    if(rate)savings+=c*(rate[0]-rate[1])/1e6;
    addGroup(groups,key,c,i-c,o,value,t,m);
    addGroup(models,m,c,i-c,o,value,t,m);
    matches.push(event);
  }
  return {breakdown,savings,written,start,end,valid,timeline,buckets,groups,models,matches,input,cache,output,reason,cost,unknown};
}

export function exportRecords(events, usage) {
  return events.map(([t,key,m,i,c,w,o,r]) => [
    new Date(t).toISOString(),usage.threads[key],m,i,c,w,o,r,i+o,estimateCost(usage.rates[m],i,c,w,o)??''
  ]);
}
