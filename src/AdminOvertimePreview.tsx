import { useState } from 'react'
import { overtimePreview } from './overtime-preview.mjs'
import { moneyKo, vehicleKo } from './admin-locale'
type Day={id:string;date:string;time:string;vehicle:string;service:string}
const reasons:Record<string,string>={policy_unavailable:'고객 확인이 기록된 요금 정책이 필요해요.',policy_mismatch:'저장된 차량 또는 서비스 조건과 일치하지 않아요.',manual_service:'별도 견적 또는 기본 운영시간 밖 일정은 이미 합의된 금액을 확인해야 해요.',invalid_time:'실제 시작·종료 시간을 확인해 주세요. 종료는 시작 이후이며 48시간 이내여야 해요.',invalid_distance:'주행거리는 0 이상의 정수 km를 입력해 주세요.',invalid_bands:'저장된 시간대 정책이 겹쳐 별도 확인이 필요해요.'}
const issues:Record<string,string>={daytime_extension:'09:00–18:00 내 기본시간 초과분은 별도 요금 확인이 필요해요.',mileage_scope:'125km 기준 적용 여부를 아직 선택하지 않았어요.',distance_missing:'실제 주행거리를 입력해 주세요.'}
export default function AdminOvertimePreview({policy,days}:{policy:unknown;days:Day[]}){
 const [index,setIndex]=useState(0),[start,setStart]=useState(''),[end,setEnd]=useState(''),[distance,setDistance]=useState(''),[scope,setScope]=useState('')
 const day=days[index]
 const result=day&&start&&end?overtimePreview({policy,dayIndex:index,journey:day,actualStart:start,actualEnd:end,distanceKm:distance===''?null:Number(distance),mileageApplies:scope===''?null:scope==='yes'}):null
 return <details className="admin-edit-details"><summary>추가요금 계산 미리보기</summary>
  <div className="admin-edit-form">
   <p className="admin-ko-caption">예약 당시 저장된 요금으로 계산하는 내부 시뮬레이션이에요. 시간 비례(분 단위), 합계 원 단위 반올림을 가정해요. 아직 청구·저장하지 않아요.</p>
   <label>운행 일정<select value={index} onChange={e=>{setIndex(Number(e.target.value));setStart('');setEnd('');setDistance('');setScope('')}}>{days.map((d,i)=><option key={d.id} value={i}>DAY {i+1} · {d.date} · {vehicleKo(d.vehicle)}</option>)}</select></label>
   {day&&<p className="admin-ko-caption">예약 출발: {day.date} {day.time.slice(0,5)} KST · {day.service==='airport'?'기본 3시간':day.service==='day'?'기본 9시간':'별도 협의'}</p>}
   <div className="admin-edit-grid">
    <label>실제 시작 (KST)<input type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label>
    <label>실제 종료 (KST)<input type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></label>
   </div>
   <label>125km 기준 적용 (미리보기 가정)<select value={scope} onChange={e=>setScope(e.target.value)}><option value="">미정 — 확인 필요</option><option value="yes">해당 일정에 적용 가정</option><option value="no">해당 일정에 미적용 가정</option></select></label>
   <label>실제 주행거리 (km, 정수)<input type="number" min={0} max={100000} step={1} value={distance} onChange={e=>setDistance(e.target.value)}/></label>
   {result&&!result.ok&&<p className="admin-ko-caption" role="alert">{reasons[result.reason]||'입력값을 확인해 주세요.'}</p>}
   {result?.ok&&<div aria-live="polite">
    <div className="admin-money"><span>기본 제공 시간 내 실제 이용</span><strong>{result.includedMinutes}분</strong></div>
    {result.bands.map(b=><div className="admin-money" key={b.start}><span>{b.start}–{b.end} · {b.minutes}분</span><strong>{b.estimate.toLocaleString('ko-KR',{maximumFractionDigits:2})}원</strong></div>)}
    {result.unpricedMinutes>0&&<div className="admin-money"><span>미정 초과시간</span><strong>{result.unpricedMinutes}분</strong></div>}
    <div className="admin-money"><span>초과거리 {result.excessKm===null?'':result.excessKm+'km'}</span><strong>{moneyKo(result.mileageEstimate)}</strong></div>
    {result.unresolved.map(issue=><p className="admin-ko-caption" key={issue}>{issues[issue]}</p>)}
    <div className="admin-money"><span>{result.estimate===null?'확인된 항목의 부분 합계':'추가요금 예상 합계'} · 부가세 별도</span><strong>{moneyKo(result.knownEstimate)}</strong></div>
    {result.estimate===null&&<p className="admin-ko-caption">최종 합계는 미정이에요.</p>}
   </div>}
  </div>
 </details>
}
