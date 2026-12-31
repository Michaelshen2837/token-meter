const fields=['input_tokens','cached_input_tokens','cache_write_input_tokens','output_tokens','reasoning_output_tokens'];
export type Row=[number,string,string,number,number,number,number,number];
export type Limits=Record<number,{stamp:number,used:number,reset:number}>;
export class Log {
  limits:Limits={};
  offset=0; modified=0; thread=''; title=''; model='未知模型'; previous:number[]=[]; events:Row[]=[]; skipped=0;
  createdAt=0;
  isGuardian=false; parentThread='';
  constructor(public inode:number){}
  consume(line:string){
    if(!line.trim())return;
    try {
      const {type,payload:p,timestamp}=JSON.parse(line);
      if(type==='session_meta'){
        this.createdAt=Date.parse(p.timestamp)||Date.parse(timestamp)||this.createdAt;
        this.thread=p.id||p.session_id||this.thread;
        this.isGuardian=p.thread_source==='guardian_review'||p.source?.subagent?.other==='guardian';
        this.parentThread=typeof p.parent_thread_id==='string'?p.parent_thread_id:'';
      }
      if(type==='turn_context')this.model=p.model||this.model;
      if(type!=='event_msg')return;
      if(p.type==='user_message'&&!this.title)this.title=String(p.message||'').replace(/\s+/g,' ').slice(0,70);
      if(p.type!=='token_count')return;
      const stamp=Date.parse(timestamp);
      const limits=p.rate_limits;
      if(limits?.limit_id==='codex'&&Number.isFinite(stamp)){
        for(const w of [limits.primary,limits.secondary]){
          const minutes=w?.window_minutes;
          if(minutes!==300&&minutes!==10080)continue;
          const used=w.used_percent,reset=w.resets_at*1000;
          if(!Number.isFinite(used)||used<0||used>100||!Number.isFinite(w.resets_at)||reset<=stamp||reset>8.64e15)continue;
          if(stamp>=(this.limits[minutes]?.stamp??0))this.limits[minutes]={stamp,used,reset};
        }
      }
      if(!p.info)return;
      const {total_token_usage:total,last_token_usage:last}=p.info;
      if(!(total||last))return;
      const counts=(obj)=>fields.map(k=>Math.max(0,Number(obj[k]||0)));
      let delta=counts(last||total);
      if(total){
        const current=counts(total);
        if(this.previous.length&&current.every((n,i)=>n>=this.previous[i]))delta=current.map((n,i)=>n-this.previous[i]);
        this.previous=current;
      }
      if(delta.some(Boolean)&&Number.isFinite(stamp)&&this.thread)this.events.push([stamp,this.thread,this.model,...delta] as Row);
    }catch{this.skipped++}
  }
}
