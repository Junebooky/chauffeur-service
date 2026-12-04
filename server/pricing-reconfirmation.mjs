import { createHash } from 'node:crypto'
import { db, ApiError } from './chauffeur-supabase.mjs'
import { additionalPolicyStatus, additionalPolicyRows, captureAdditionalPricingPolicy, reconfirmationTerms } from '../src/additional-pricing-policy.mjs'
import { documentCopy } from '../src/i18n/document-copy.mjs'
import catalog from '../src/catalog.json' with {type:'json'}
const money=n=>'KRW '+Number(n).toLocaleString('en-US')
const vehicle=id=>catalog.vehicles.find(v=>v.id===id)?.name||id
const service=id=>catalog.services.find(s=>s.id===id)?.name||id
export function makeReconfirmationProposal(snapshot) {
 if(!snapshot)throw new ApiError(404,'예약을 찾을 수 없어요.')
 const old=snapshot.additionalPricingPolicy,status=additionalPolicyStatus(old,snapshot.journeys,snapshot)
 if(status!=='changed'&&!(status==='saved'&&old.acknowledged===false))throw new ApiError(409,'변경된 조건 또는 미확인 요금 정책이 없어요.')
 if(snapshot.quoteRequired||typeof snapshot.taxIncluded!=='boolean'||!Number.isSafeInteger(snapshot.total)||snapshot.total<0||!snapshot.journeys.length||snapshot.journeys.some(d=>!Number.isSafeInteger(d.total)||d.total<0)||snapshot.journeys.reduce((sum,d)=>sum+d.total,0)!==snapshot.total)
   throw new ApiError(409,'날짜별 금액과 세금 조건을 먼저 저장해 주세요.')
 const policy=captureAdditionalPricingPolicy(snapshot.journeys,undefined,snapshot.updatedAt)
 if(policy.days.some(d=>!d.tier))throw new ApiError(409,'요금이 정해지지 않은 차량은 별도로 협의해 주세요.')
 const locale=snapshot.preferredLocale==='ko'?'ko':'en',t=s=>documentCopy(locale,s),ko=locale==='ko'
 const rates=p=>{const rows=additionalPolicyRows(p);return [...rows.groups.flatMap(g=>[t(g.label),...g.rows.map(r=>r.label+' · '+r.amount+t(r.unit))]),t(rows.mileage.label)+' '+rows.mileage.distance+' km · '+rows.mileage.amount+'/km']}
 const message=[ko?'예약 변경 조건 확인 요청':'Please confirm your revised reservation terms',t('Reference')+': '+snapshot.reference,'',
  ko?'이전 차량 및 서비스':'Previous vehicles and services',...old.days.map(d=>d.date+' · '+vehicle(d.vehicle)+' · '+service(d.service)),...rates(old),'',
  ko?'변경된 일정 및 요금':'Revised itinerary and rates',
  ...snapshot.journeys.flatMap(d=>[d.date+' '+d.time+' KST · '+vehicle(d.vehicle)+' · '+service(d.service),d.pickup+' → '+d.destination,...(d.stops||[]).map(stop=>t('Stop')+': '+stop.location),money(d.total)]),
  (ko?'변경 이용 금액':'Revised service total')+' · '+(snapshot.taxIncluded?t('Tax included'):t('Tax excluded'))+': '+money(snapshot.total),'',t('ADDITIONAL CHARGES'),...rates(policy),
  t('Additional charges are not included in the service total and may apply based on actual usage. Rates exclude tax.'),'',
  ko?'위 변경 조건과 추가요금에 동의하시는지 회신해 주세요. 예약 확정은 별도로 안내드립니다.':'Please reply to confirm these revised terms and additional rates. Your reservation confirmation will follow separately.'
 ].join('\n')
 const draftId=createHash('sha256').update(JSON.stringify({snapshot,policy})).digest('hex')
 return {draftId,updatedAt:snapshot.updatedAt,message,policy}
}
async function getDraft(id){
 const rows=await db('reservations?select=status&id=eq.'+id+'&limit=1')
 if(!rows?.length)throw new ApiError(404,'예약을 찾을 수 없어요.')
 if(!['requested','reviewing','quoted','awaiting_deposit'].includes(rows[0].status))throw new ApiError(409,'확정 전 예약만 변경할 수 있어요.')
 const snapshot=await db('rpc/confirmation_snapshot_v1',{method:'POST',body:{p_reservation_id:id,p_payment_method:'on_site'}})
 return {snapshot,draft:makeReconfirmationProposal(snapshot)}
}
export async function previewReconfirmation(id){return (await getDraft(id)).draft}
export async function recordReconfirmation(id,staffId,body){
 if(body.acknowledged!==true||!['email','messenger','phone'].includes(body.channel)||typeof body.evidence!=='string'||body.evidence.trim().length<8||body.evidence.trim().length>500||typeof body.draftId!=='string'||!/^[a-f0-9]{64}$/.test(body.draftId))throw new ApiError(400,'고객 확인 방법과 회신·통화 기록을 입력하고 확인해 주세요.')
 const {snapshot,draft}=await getDraft(id)
 if(body.draftId!==draft.draftId||body.updatedAt!==draft.updatedAt)throw new ApiError(409,'변경 조건이 달라졌어요. 새로 미리보기하고 고객에게 다시 확인해 주세요.')
 const policy={...draft.policy,acknowledged:true,acknowledgementMethod:'staff_recorded',acknowledgedAt:new Date().toISOString(),reconfirmedTerms:reconfirmationTerms(snapshot)}
 const result=await db('rpc/record_pricing_reconfirmation_v1',{method:'POST',body:{p_reservation_id:id,p_expected_updated_at:snapshot.updatedAt,p_actor_user_id:staffId,p_policy:policy,p_channel:body.channel,p_evidence:body.evidence.trim(),p_draft_id:draft.draftId}})
 if(!result?.ok)throw new ApiError(result?.reason==='forbidden'?403:result?.reason==='not_found'?404:409,'예약 또는 변경 조건이 달라졌어요. 다시 확인해 주세요.')
 return {ok:true}
}
