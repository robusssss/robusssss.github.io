import {webcrypto as wc} from 'node:crypto';
const {ACCOUNT,TOKEN,PASSWORD,GH_TOKEN,GITHUB_REPOSITORY}=process.env;
const api='https://api.github.com/repos/'+GITHUB_REPOSITORY;
const branch='rm-analytics';
const gh=async(path,method='GET',body)=>{
 const response=await fetch(api+path,{method,headers:{Authorization:'Bearer '+GH_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(response.status===404&&method==='GET')return null;
 if(!response.ok)throw Error('GitHub HTTP '+response.status);
 return response.json();
};
const key=async salt=>wc.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},await wc.subtle.importKey('raw',Buffer.from(PASSWORD),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const b64=x=>Buffer.from(x).toString('base64'),decode=x=>Buffer.from(x,'base64');
const now=new Date(),dateFmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bratislava',year:'numeric',month:'2-digit',day:'2-digit'});
const dateAt=i=>dateFmt.format(Date.parse(dateFmt.format(now)+'T12:00Z')+86400000*i);
function midnight(date){
 const t=Date.parse(date+'T00:00Z');
 const offset=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Bratislava',hour:'2-digit',hourCycle:'h23'}).format(t));
 return new Date(t-offset*3600000).toISOString().slice(0,19)+'Z';
}
const query=`query ($account:String!, $start:Time!, $end:Time!) {
 viewer { accounts(filter:{accountTag:$account}) {
 total: rumPageloadEventsAdaptiveGroups(limit:1,filter:FILTER){count sum{visits}}
 countries: rumPageloadEventsAdaptiveGroups(limit:300,filter:FILTER,orderBy:[sum_visits_DESC]){dimensions{countryName} sum{visits}}
 sources: rumPageloadEventsAdaptiveGroups(limit:500,filter:FILTER,orderBy:[sum_visits_DESC]){dimensions{refererHost} sum{visits}}
 } }
}`.replaceAll('FILTER','{requestHost:"robusssss.github.io",datetime_geq:$start,datetime_lt:$end}');
async function day(date,end){
 const r=await fetch('https://api.cloudflare.com/client/v4/graphql',{method:'POST',headers:{Authorization:'Bearer '+TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query:query.replace(", $start:Time!, $end:Time!", "").replaceAll("$start",JSON.stringify(midnight(date))).replaceAll("$end",JSON.stringify(end)),variables:{account:ACCOUNT}}),signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('Cloudflare HTTP '+r.status);
 const result=await r.json();
 const data=result.data?.viewer?.accounts?.[0];
 if(result.errors?.length||!data?.total)throw Error('Cloudflare: '+String(result.errors?.[0]?.message||'Skontroluj účet a práva API.').replace(/[a-zA-Z0-9_-]{20,}/g,'…').slice(0,180));
 const group=(list,field)=>list.filter(x=>x.sum.visits>0).map(x=>[x.dimensions[field]||'',x.sum.visits]);
 return {date,visits:data.total[0]?.sum.visits||0,views:data.total[0]?.count||0,countries:group(data.countries,'countryName'),sources:group(data.sources,'refererHost')};
}
async function run(){
 if(!/^[a-f0-9]{32}$/i.test(ACCOUNT)||PASSWORD.length<16)throw Error('Skontroluj ID účtu a heslo s minimálne 16 znakmi.');
 const ref=await gh('/git/ref/heads/'+branch);
 const old=ref&&await gh('/contents/report.json?ref='+branch);
 let cache=[];
 if(old)try{
  const {salt,iv,box}=JSON.parse(decode(old.content).toString());
  cache=JSON.parse(Buffer.from(await wc.subtle.decrypt({name:'AES-GCM',iv:decode(iv)},await key(decode(salt)),decode(box))).toString()).days;
 }catch{console.log('Obnovujem prehľad s novým heslom.')}
 const days=[];
 const first=Math.min(-6,1-Number(dateAt(0).slice(-2)));
 for(let i=0;i>=first;i--){
  const date=dateAt(i);
  if(date<'2026-12-16')break;
  const prev=i < -1 && cache.find(d=>d.date===date);
  if(prev){days.push(prev);continue;}
  try{days.push(await day(date,i===0?now.toISOString().slice(0,19)+'Z':midnight(dateAt(i+1))))}
  catch(e){if(i>=-1)throw e;console.warn('Staršie údaje nedostupné.');break;}
 }
 const salt=wc.getRandomValues(new Uint8Array(16)),iv=wc.getRandomValues(new Uint8Array(12));
 const box=await wc.subtle.encrypt({name:'AES-GCM',iv},await key(salt),Buffer.from(JSON.stringify({updated:now,days})));
 const content=b64(JSON.stringify({salt:b64(salt),iv:b64(iv),box:b64(box)}));
 if(!ref){
  const tree=await gh('/git/trees','POST',{tree:[{path:'report.json',mode:'100644',type:'blob',content:decode(content).toString()}]});
  const commit=await gh('/git/commits','POST',{message:'Šifrovaný prehľad',tree:tree.sha,parents:[]});
  await gh('/git/refs','POST',{ref:'refs/heads/'+branch,sha:commit.sha});
 }else await gh('/contents/report.json','PUT',{message:'Obnoviť šifrovaný prehľad',branch,content,sha:old?.sha});
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
