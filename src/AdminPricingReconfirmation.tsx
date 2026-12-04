import { useState } from 'react'
type Draft={draftId:string;updatedAt:string;message:string}
export default function AdminPricingReconfirmation({load,record,busy}:{load:()=>Promise<Draft>;record:(body:Record<string,unknown>)=>Promise<boolean>;busy:boolean}){
 const [draft,setDraft]=useState<Draft|null>(null),[channel,setChannel]=useState('email'),[evidence,setEvidence]=useState(''),[confirmed,setConfirmed]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState('')
 return <div className="admin-edit-details">
  <p className="admin-ko-caption">변경 안내문을 고객에게 전달하고 실제 회신 또는 통화로 동의받은 뒤 기록해 주세요. 자동 발송 또는 자동 확정은 하지 않아요.</p>
  <button type="button" className="admin-secondary" disabled={busy||loading} onClick={async()=>{setLoading(true);setDraft(null);setConfirmed(false);setEvidence('');setError('');try{setDraft(await load())}catch(e){setError(e instanceof Error?e.message:'변경 안내문을 준비하지 못했어요.')}finally{setLoading(false)}}}>{loading?'안내문 준비 중…':'변경 조건 안내문 준비'}</button>
  {error&&<p role="alert">{error}</p>}
  {draft&&<form className="admin-edit-form" onSubmit={e=>{e.preventDefault();if(confirmed)void record({draftId:draft.draftId,updatedAt:draft.updatedAt,channel,evidence,acknowledged:confirmed})}}>
    <label>고객 전달용 안내문<textarea readOnly value={draft.message} rows={12}/></label>
    <button type="button" className="admin-secondary" onClick={async()=>{try{await navigator.clipboard.writeText(draft.message);setError('안내문을 복사했어요.')}catch{setError('복사하지 못했어요. 안내문을 직접 선택해 주세요.')}}}>안내문 복사</button>
    <label>확인 방법<select value={channel} onChange={e=>setChannel(e.target.value)}><option value="email">이메일 회신</option><option value="messenger">메신저 회신</option><option value="phone">전화 통화</option></select></label>
    <label>확인 기록 (회신 날짜·메시지 참조 또는 통화 기록)<textarea value={evidence} onChange={e=>setEvidence(e.target.value)} minLength={8} maxLength={500} required rows={2}/></label>
    <label style={{display:'flex',flexDirection:'row',alignItems:'flex-start',gap:8}}><input style={{width:'auto',flexShrink:0}} type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required/>고객이 위 변경 조건 및 추가요금에 실제로 동의했음을 확인합니다.</label>
    <button className="admin-primary" disabled={busy||!confirmed||evidence.trim().length<8}>고객 재확인 기록 저장</button>
  </form>}
 </div>
}
