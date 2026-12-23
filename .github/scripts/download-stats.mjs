const {GH_TOKEN,GITHUB_REPOSITORY}=process.env;
const api='https://api.github.com/repos/';
const headers={Accept:'application/vnd.github+json',Authorization:'Bearer '+GH_TOKEN,'X-GitHub-Api-Version':'2022-11-28'};
async function get(path,options={}){
 const resp=await fetch(api+path,{...options,headers:{...headers,...options.headers},signal:AbortSignal.timeout(20000)});
 if(!resp.ok)throw Error(path+' HTTP '+resp.status);
 return resp.json();
}
function trim(r){
 if(!r||!Array.isArray(r.assets))throw Error('Missing release assets');
 return {tag_name:r.tag_name,name:r.name,draft:r.draft,prerelease:r.prerelease,assets:r.assets.map(a=>({name:a.name,download_count:a.download_count,size:a.size,state:a.state}))};
}
const [releases,kurier,blocky]=await Promise.all([
 get(GITHUB_REPOSITORY+'/releases?per_page=100'),
 get('robusssss/kurier/releases/tags/latest'),
 get('robusssss/moje-blocky/releases/latest')
]);
const snapshot={updatedAt:new Date().toISOString(),site:releases.map(trim),kurier:trim(kurier),blocky:trim(blocky)};
const existing=await get(GITHUB_REPOSITORY+'/contents/download-stats.json?ref=main');
const old=JSON.parse(Buffer.from(existing.content,'base64').toString('utf8'));
// Last recorded 1.15 count before replacement (commit 87b883c5).
const current=kurier.assets.find(a=>a.name==='kurier.apk'&&a.state==='uploaded');
const previous=old.kurier?.assets?.find(a=>a.name==='kurier.apk'&&a.state==='uploaded');
if(!current||!previous||!current.id||!Number.isSafeInteger(current.download_count)||!Number.isSafeInteger(previous.download_count))throw Error('Missing Kuriér APK statistics');
const changed=previous.id ? previous.id!==current.id : previous.size!==current.size||old.kurier.name!==kurier.name;
snapshot.kurier.previousDownloads=(old.kurier.previousDownloads??74)+(changed?previous.download_count:0);
const saved=snapshot.kurier.assets.find(a=>a.name==='kurier.apk'&&a.state==='uploaded');
saved.id=current.id;
saved.created_at=current.created_at;
if(!changed)saved.download_count=Math.max(previous.download_count,current.download_count);
const fields=['site','kurier','blocky'];
if(fields.every(k=>JSON.stringify(old[k])===JSON.stringify(snapshot[k]))){console.log('Bez zmien.');process.exit(0);}
await get(GITHUB_REPOSITORY+'/contents/download-stats.json',{
 method:'PUT',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({message:'Aktualizovať počty stiahnutí',content:Buffer.from(JSON.stringify(snapshot,null,2)+'\n').toString('base64'),sha:existing.sha,branch:'main'})
});
console.log('Počty stiahnutí aktualizované.');
