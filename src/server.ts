import {Server} from '@modelcontextprotocol/sdk/server/index.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {ListToolsRequestSchema,CallToolRequestSchema,ListResourcesRequestSchema,ReadResourceRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {snapshot,summarize} from './usage';
const uri='ui://token-meter/dashboard.html', mimeType='text/html;profile=mcp-app';
const icons = [
  {file:'dialog-pulse.svg', mimeType:'image/svg+xml', theme:undefined},
  {file:'dialog-pulse.png', mimeType:'image/png', theme:'light' as const},
  {file:'dialog-pulse-dark.png', mimeType:'image/png', theme:'dark' as const}
].map(({file,mimeType,theme}) => {
  const data = readFileSync(join(__dirname, 'assets', file)).toString('base64');
  return {src: 'data:' + mimeType + ';base64,' + data, mimeType, sizes: ['128x128'], theme};
});
const server=new Server({name:'token-meter',icons,version:'2.1.14'},{capabilities:{resources:{},tools:{}}});
// Keep the panel current even when Codex keeps this MCP process alive across builds.
const panelPath=join(__dirname,'dashboard.html');
let panel:{stamp:string,revision:string,html:string};
function currentPanel(){
  const stat=statSync(panelPath,{bigint:true}),stamp=stat.ino+'-'+stat.mtimeNs+'-'+stat.size;
  if(panel?.stamp!==stamp){
    const html=readFileSync(panelPath,'utf8');
    const revision=html.match(/<meta name="panel-build" content="([0-9a-f]{64})">/)?.[1];
    if(!revision)throw Error('界面更新尚未就绪');
    panel={stamp,revision,html};
  }
  return panel;
}
const specs=[
  ['open_meter','Token 用量',{}, {ui:{resourceUri:uri},'openai/ui':{entrypoints:[{type:'global'},{type:'thread'}]}}],
  ['read_usage','刷新用量',{revision:{type:'string'}},{ui:{visibility:['app']}}],
  ['get_daily_usage','查询某日本机用量',{date:{type:'string',description:'本地日期 YYYY-MM-DD，默认今天'}}],
  ['get_session_usage','按对话名称查询用量',{session:{type:'string',description:'对话名称关键词'}}],
  ['get_model_usage','按模型汇总用量',{}],
  ['get_cache_rate','查询缓存读取占输入 Token 的比例',{}]
];
const timeProps={start:{type:'string',description:'ISO 起始时间（含）'},end:{type:'string',description:'ISO 截止时间（不含）'}};
server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:specs.map(([name,title,props,meta])=>({
  name,title,...(name==='open_meter'?{icons}:{}),description:title,inputSchema:{type:'object',additionalProperties:false,properties:['get_session_usage','get_model_usage','get_cache_rate'].includes(name)?{...timeProps,...props}:props},
  annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false},_meta:meta
}))}));
server.setRequestHandler(ListResourcesRequestSchema,async()=>({resources:[{uri,mimeType,icons,name:'Token 用量',_meta:{'token-meter/build':currentPanel().revision}}]}));
server.setRequestHandler(ReadResourceRequestSchema,async({params})=>{
  // Older desktop sessions keep requesting the resource URI they originally opened.
  const supported=/^ui:\/\/token-meter\/(?:0\.3\.(?:[1-9]|10|11)-beta|1\.3\.[1-8]|1\.3\.8-pre)\/dashboard\.html$/;
  if(params.uri!==uri&&!supported.test(params.uri))throw Error('未知资源');
  return {contents:[{uri:params.uri,mimeType,text:currentPanel().html,_meta:{'openai/ui':{availableDisplayModes:['inline','fullscreen'],preferredDisplayMode:'inline'}}}]};
});
server.setRequestHandler(CallToolRequestSchema,async({params:{name,arguments:a={}}})=>{
  if(name==='open_meter')return {content:[{type:'text',text:'Token 用量面板已就绪。'}]};
  // Compatibility only for a 1.3.8 page that was open before this upgrade.
  if(name==='check_panel'){
    const {revision,html}=currentPanel();
    return {content:[],_meta:{revision,...(a.build===revision?{}:{html})}};
  }
  const {usage,revision}=snapshot({refresh:name==='read_usage'});
  if(name==='read_usage'){
    return {content:[],_meta:{revision,...(a.revision===revision?{}:{usage})}};
  }
  if(!specs.some(s=>s[0]===name))throw Error('未知工具');
  let start=a.start===undefined?-Infinity:Date.parse(String(a.start)),end=a.end===undefined?Infinity:Date.parse(String(a.end));
  if(name==='get_daily_usage'){
    const date=a.date===undefined?new Date():new Date(String(a.date)+'T00:00:00');
    if(a.date!==undefined&&(!/^\d{4}-\d{2}-\d{2}$/.test(String(a.date))||date.getDate()!==Number(String(a.date).slice(-2))))throw Error('日期无效');
    start=date.setHours(0,0,0,0);date.setDate(date.getDate()+1);end=date.getTime();
  }
  if(!(start<end))throw Error('时间范围无效');
  const rows=usage.events.filter(([t,id])=>t>=start&&t<end&&(!a.session||usage.threads[id].includes(String(a.session))));
  let result;
  if(name==='get_session_usage'||name==='get_model_usage'){
    const bySession=name==='get_session_usage',groups=Map.groupBy(rows,r=>r[bySession?1:2]);
    result=Array.from(groups,([key,list])=>({name:bySession?usage.threads[key]:key,...summarize(list)})).sort((a,b)=>b.tokens-a.tokens);
  }else result=summarize(rows);
  return {content:[{type:'text',text:JSON.stringify(result)}]};
});
server.connect(new StdioServerTransport());
