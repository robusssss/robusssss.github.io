'use strict';
const $=id=>document.getElementById(id);
async function downloads(id,repo,release){
 try{
  const r=await fetch('https://api.github.com/repos/robusssss/'+repo+'/releases/'+release);
  const data=await r.json();
  const apk=data.assets.find(a=>a.name===repo+'.apk'&&a.state==='uploaded');
  $(id).textContent=apk.download_count.toLocaleString('sk');
  $(id+'v').textContent=(data.name||data.tag_name).replace(/^Kuriér Denník /,'');
 }catch{$(id).textContent='—';$(id+'v').textContent='Údaj nedostupný'}
}
downloads('k','kurier','tags/latest');
downloads('b','moje-blocky','latest');
let encrypted,timer;
async function load(){
 try{
  const r=await fetch('https://raw.githubusercontent.com/robusssss/robusssss.github.io/rm-analytics/report.json',{cache:'no-store'});
  if(r.status===404){$('notice').textContent='Prvý prehľad ešte nie je pripravený.';return}
  encrypted=await r.json();
  $('notice').textContent='';$('submit').disabled=false;
 }catch{$('notice').textContent='Prehľad sa nepodarilo načítať. Skús obnoviť stránku.'}
}
load();
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function add(parent,tag,value=''){
 const e=document.createElement(tag);e.textContent=value;parent.append(e);return e;
}
function render({updated,days}){
 const root=$('details'),today=days[0],month=days.filter(d=>d.date.startsWith(today.date.slice(0,7)));
 const date=d=>d.slice(8)+'. '+d.slice(5,7)+'.';
 add(root,'small','Aktualizované '+new Date(updated).toLocaleString('sk',{timeZone:'Europe/Bratislava'})+' · Mesačné údaje od '+date(month.at(-1).date));
 function groups(key){
  const m=new Map();
  for(const d of month)for(const [name,n] of d[key])m.set(name,(m.get(name)||0)+n);
  return [...m].sort((a,b)=>b[1]-a[1]);
 }
 const sources=groups('sources');
 const grid=add(root,'div');grid.className='grid';
 for(const [label,n] of [['Návštevy dnes',today.visits],['Návštevy za mesiac',month.reduce((n,d)=>n+d.visits,0)],['Zobrazenia za mesiac',month.reduce((n,d)=>n+d.views,0)],['Z Facebooku za mesiac',sources.reduce((n,[host,hits])=>n+(/(^|\.)(facebook\.com|fb\.com|fb\.me)$/i.test(host)?hits:0),0)]]){
  const cell=add(grid,'div');add(cell,'span',label);add(cell,'strong',n.toLocaleString('sk'));
 }
 add(root,'h2','Denné návštevy');
 const chart=add(root,'div');chart.id='bars';
 const week=days.slice(0,7).reverse(),max=Math.max(1,...week.map(d=>d.visits));
 for(const day of week){
  const bar=add(chart,'div',day.visits);add(bar,'i').style.height=day.visits/max*110+'px';add(bar,'span',date(day.date));
 }
 const names=new Intl.DisplayNames(['sk'],{type:'region'});
 for(const [title,list] of [['Krajiny za mesiac',groups('countries')],['Odkiaľ prišli návštevy za mesiac',sources]]){
  add(root,'h2',title);
  if(!list.length)add(root,'p','Zatiaľ bez údajov.');
  for(let [name,n] of list.slice(0,5)){
   const row=add(root,'div');row.className='row';
   if(list!==sources&&/^[A-Z]{2}$/.test(name))name=names.of(name);
   add(row,'span',name||(list===sources?'Priamo alebo neznámy zdroj':'Neznáma krajina'));add(row,'b',n);
  }
 }
 add(root,'small','Facebook zahŕňa len rozpoznané odkazy. Prehľad sa automaticky zamkne po 10 minútach.');
}
$('login').onsubmit=async e=>{
 e.preventDefault();if(!encrypted||$('submit').disabled)return;
 $('submit').disabled=true;
 try{
  const raw=new TextEncoder().encode($('pass').value);$('pass').value='';
  const material=await crypto.subtle.importKey('raw',raw,'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:bytes(encrypted.salt),iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt']);
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(encrypted.iv)},key,bytes(encrypted.box));
  render(JSON.parse(new TextDecoder().decode(data)));
  $('gate').hidden=true;$('lock').hidden=$('details').hidden=false;$('notice').textContent='';
  timer=setTimeout(lock,600000);
 }catch{$('details').replaceChildren();$('notice').textContent='Skontroluj heslo alebo obnov stránku.'}
 finally{$('submit').disabled=false}
};
function lock(){
 clearTimeout(timer);$('details').replaceChildren();$('lock').hidden=$('details').hidden=true;$('gate').hidden=false;$('pass').value='';
}
$('lock').onclick=lock;window.addEventListener('pagehide',lock);
