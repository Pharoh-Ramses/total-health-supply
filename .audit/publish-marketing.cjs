const fs = require('node:fs');
const path = require('node:path');
const {getCliClient} = require(require.resolve('sanity/cli', {paths:[process.cwd()]}));
const AUDIT='/home/ramses/Code/total-health-supply/.audit';
const ROOT='/home/ramses/.t3/worktrees/total-health-supply/t3-513ad13e';
const first=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/marketing-evidence/M2/import-retry-live.json'),'utf8'));
const second=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/marketing-evidence/M3/seed-dryrun.json'),'utf8'));
const ids=[...first.documents.filter(d=>d.action!=="skipped-fixture").map(d=>d.id.replace(/^drafts\./,'')),...second.documentIds.map(d=>d.publishedId)];
if(ids.length!==25 || new Set(ids).size!==25)throw new Error('Expected exactly 25 imported business documents');
const client=getCliClient({apiVersion:'2026-02-01',perspective:'raw',useCdn:false});
if(client.config().projectId!=='ls1p5cep'||client.config().dataset!=='development'||!client.config().token)throw new Error('Incorrect CLI credentials or target');
function refs(v,result=[]){if(Array.isArray(v))v.forEach(x=>refs(x,result));else if(v&&typeof v==='object'){if(typeof v._ref==='string')result.push(v._ref);Object.values(v).forEach(x=>refs(x,result));}return [...new Set(result)];}
async function main(){
const before=await client.fetch('*[!(_id in path("_.**"))]');
const byId=new Map(before.map(d=>[d._id,d]));
const selected=ids.map(id=>{const draft=byId.get('drafts.'+id),published=byId.get(id);if(!draft&&!published)throw new Error('Missing imported document '+id);return {id,draft,published,document:draft||published};});
const order=[],pending=new Map(selected.map(x=>[x.id,x]));
while(pending.size){let progress=false;for(const [id,item] of pending){const deps=refs(item.document).filter(ref=>pending.has(ref)&&!byId.has(ref));if(deps.length)continue;order.push(item);pending.delete(id);progress=true;}if(!progress)throw new Error('Unresolved publication dependency cycle '+[...pending.keys()].join(','));}
for(const item of selected)for(const ref of refs(item.document))if(!byId.has(ref)&&!ids.includes(ref))throw new Error('Missing reference '+ref+' in '+item.id);
const manifest=order.map(x=>({id:x.id,type:x.document._type,title:x.document.title||x.document.name||null,slug:x.document.slug?.current||null,draftRevision:x.draft?._rev||null,publishedRevision:x.published?._rev||null,references:refs(x.document),action:x.draft?'publish':'skip'}));
fs.writeFileSync(path.join(AUDIT,'sanity-publication-plan-20261105.json'),JSON.stringify({projectId:'ls1p5cep',dataset:'development',manifest},null,2));
console.log(JSON.stringify({planned:manifest.length,publish:manifest.filter(x=>x.action==="publish").length,skip:manifest.filter(x=>x.action==="skip").length}));
if(!process.argv.includes('--apply'))return;
const backup=path.join(AUDIT,'sanity-before-publication-20261105.json');
if(!fs.existsSync(backup))fs.writeFileSync(backup,JSON.stringify(before,null,2),{mode:0o600});
const receipt={projectId:'ls1p5cep',dataset:'development',startedAt:new Date().toISOString(),documents:[]};
const receiptPath=path.join(AUDIT,'sanity-publication-receipt-20261105.json');
for(const item of order){
 if(item.draft){
  const action={actionType:'sanity.action.document.publish',draftId:item.draft._id,publishedId:item.id,ifDraftRevisionId:item.draft._rev};
  if(item.published)action.ifPublishedRevisionId=item.published._rev;
  await client.action(action);
 }
 const published=await client.getDocument(item.id);
 if(!published||published._type!==item.document._type)throw new Error('Published readback failed '+item.id);
 receipt.documents.push({id:item.id,type:published._type,revision:published._rev,action:item.draft?'published':'already-published'});
 fs.writeFileSync(receiptPath,JSON.stringify(receipt,null,2));
 console.log(JSON.stringify(receipt.documents.at(-1)));
}
const after=await client.fetch('*[!(_id in path("_.**"))]');
const finalById=new Map(after.map(d=>[d._id,d]));
const selectedIds=new Set(ids.flatMap(id=>[id,'drafts.'+id]));
const protectedBefore=before.filter(d=>!selectedIds.has(d._id));
for(const d of protectedBefore)if(JSON.stringify(finalById.get(d._id))!==JSON.stringify(d))throw new Error('Protected document changed '+d._id);
for(const d of after)if(!selectedIds.has(d._id)&&!byId.has(d._id))throw new Error('Unexpected document created '+d._id);
for(const id of ids){if(!finalById.has(id)||finalById.has('drafts.'+id))throw new Error('Publication incomplete '+id);}
receipt.completedAt=new Date().toISOString();receipt.protectedDocumentsUnchanged=protectedBefore.length;receipt.businessPublished=ids.length;receipt.passed=true;
fs.writeFileSync(receiptPath,JSON.stringify(receipt,null,2));
console.log(JSON.stringify({passed:true,businessPublished:ids.length,protectedDocumentsUnchanged:protectedBefore.length}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
