// Read-only Places API smoke test. Never submits bookings or sends email.
import {randomUUID} from 'node:crypto'
const base='https://www.jpchauffeurkorea.com'
async function call(action,body) {
  const response=await fetch(base+'/api/places/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)})
  const json=(response.headers.get('content-type')||'').includes('application/json')
  const data=json?await response.json():null
  console.log(action,'HTTP',response.status,'JSON',json,'mode',data?.mode||'-','count',Array.isArray(data?.results)?data.results.length:'-')
  if(!response.ok||!json)throw Error(action+' returned HTTP '+response.status)
  return data
}
const checks=[
 ['popular EN',async()=>{const sessionToken=randomUUID();const data=await call('search',{query:'',sessionToken,locale:'en'});if(data.results?.length<1||!data.results?.length)throw Error('No popular places');const resolved=await call('resolve',{id:data.results[0].id,sessionToken,locale:'en'});if(resolved.source!=='popular'||!Number.isFinite(resolved.latitude))throw Error('Invalid curated selection')}],
 ['curated KO',async()=>{const data=await call('search',{query:'인천공항 제1여객터미널',sessionToken:randomUUID(),locale:'ko'});if(!data.results?.some(p=>p.id==='curated:icn-t1'))throw Error('Missing Korean match')}],
 ...[['en','Seoul City Hall'],['ko','서울시청']].map(([locale,query])=>['live '+locale,async()=>{const sessionToken=randomUUID();const data=await call('search',{query,sessionToken,locale});if(data.mode!=='google'||!data.results?.length)throw Error('Live Google results unavailable');const resolved=await call('resolve',{id:data.results[0].id,sessionToken,locale});if(resolved.source!=='google'||!resolved.selectionToken||!Number.isFinite(resolved.latitude))throw Error('Google selection not verified')}])
]
let failed=0
for(const [name,check] of checks){try{await check();console.log('PASS',name)}catch(e){failed++;console.log('FAIL',name,e.message)}}
if(failed)process.exitCode=1
