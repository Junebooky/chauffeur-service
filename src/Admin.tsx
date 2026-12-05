import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, ChevronDown, ClipboardList, Copy, FileText, LayoutDashboard, LogOut, Mail, RefreshCw, Search, ShieldCheck, X } from 'lucide-react'
import AdminSchedule from './AdminSchedule'
import AdminPricingReconfirmation from './AdminPricingReconfirmation'
import AdminOvertimePreview from './AdminOvertimePreview'
import { bookingOptionLabels } from './booking-options.mjs'
import { additionalPolicyRows, additionalPolicyStatus } from './additional-pricing-policy.mjs'
import { documentCopy } from './i18n/document-copy.mjs'
import AdminMail from './AdminMail'
import AdminContent from './AdminContent'
import { AdminNotes, EditContact, EditJourney, dispatchSummary } from './AdminBookingTools'
import AdminBrand from './components/ui/AdminBrand'
import DisplayHeading from './components/ui/DisplayHeading'
import SectionEyebrow from './components/ui/SectionEyebrow'
import { bookingStatusKo, serviceKo, vehicleKo, moneyKo, dateKo, dayKo, nextActions } from './admin-locale'
import './admin.css'
import './admin-korean.css'

type Session = { access_token:string; refresh_token:string }
type Reservation = {
  id:string; reference:string;customer_name:string;customer_email:string;customer_phone:string;
  status:string;customer_type:string;quoted_total:number|null;quote_required:boolean;created_at:string;tax_included:boolean|null;
  contact_method:string;messenger_contact:string|null; company_name:string|null;updated_at:string;internal_note:string|null;
  options?: string[]; request_payload?: {options?: string[]; additionalPricingPolicy?: unknown; pricingReconfirmation?: {policy?: unknown; channel?: string; recordedAt?: string; evidence?: string}};
}
type Journey = {
  id:string;reservation_id:string;position:number;service_date:string;pickup_time:string;
  service_code:string;vehicle_class:string;pickup_address:string;destination_address:string;
  flight_number:string|null;quoted_amount:number|null;stops?:Array<{location:string;place?:{name?:string}}>;
}
type Delivery = {reservation_id:string;status:'pending'|'sending'|'sent'|'failed'|'uncertain';attempts:number;sent_at:string|null;claimed_at:string|null}
type Notification = Pick<Delivery,'reservation_id'|'status'|'attempts'|'sent_at'>
type Snapshot = {role:string;reservations:Reservation[];days:Journey[];deliveries:Delivery[];notifications:Notification[]}
type Preview = {subject:string;html:string;to:string;reference:string;total:number;taxIncluded:boolean;updatedAt:string;pdfBase64:string;filename:string;mailConfigured:boolean;paymentMethod:'on_site'|'separate'}
const deliveryLabels:Record<string,string>={pending:'발송 대기',sending:'발송 결과 확인 필요',sent:'발송 완료',failed:'발송 실패',uncertain:'발송 결과 확인 필요'}
function downloadFile(base64:string,filename:string,type:string){
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0))
  const url=URL.createObjectURL(new Blob([bytes],{type}))
  const link=document.createElement('a');link.href=url;link.download=filename;link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function downloadConfirmation(preview:Preview){downloadFile(preview.pdfBase64,preview.filename,'application/pdf')}

const DB_URL = import.meta.env.VITE_SUPABASE_URL as string|undefined
const PUBLIC_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string|undefined
const SESSION_KEY='chauffeur-admin-session'
const storedSession = ():Session|null => {
  try {
    const data=sessionStorage.getItem(SESSION_KEY)
    if(!data)return null
    const value=JSON.parse(data) as Session
    return value.access_token && value.refresh_token ? value:null
  }catch{return null}
}
const setStored = (session:Session) => {sessionStorage.setItem(SESSION_KEY,JSON.stringify(session))}
const credential = () => ({apikey:PUBLIC_KEY||'','Content-Type':'application/json'})
const readableError = async (response:Response, fallback:string) => {
  try {const json=await response.json();return typeof json?.msg==='string'?json.msg:typeof json?.error_description==='string'?json.error_description:typeof json?.error==='string'?json.error:fallback}
  catch{return fallback}
}
function AuthGate({onLogin}:{onLogin:(session:Session)=>void}) {
  const [email,setEmail]=useState('')
  const [code,setCode]=useState('')
  const [password,setPassword]=useState('')
  const [showPassword,setShowPassword]=useState(false)
  const [sent,setSent]=useState(false)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const configOk=Boolean(DB_URL&&PUBLIC_KEY)
  const requestLink=async(e:FormEvent)=>{
    e.preventDefault();setError('');setNotice('')
    if(!configOk){setError('관리자 인증 설정을 확인해 주세요.');return}
    setBusy(true)
    try{
      const response=await fetch(DB_URL+'/auth/v1/otp?redirect_to='+encodeURIComponent(window.location.origin+'/admin/live'),{
        method:'POST',headers:credential(),body:JSON.stringify({email:email.trim(),create_user:false})
      })
      if(!response.ok)throw new Error(await readableError(response,'이메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.'))
      setSent(true)
      setNotice('메일함을 확인해 주세요. 로그인 링크를 누르면 바로 업무를 시작할 수 있어요.')
    }catch(err){setError(err instanceof Error?err.message:'다시 시도해 주세요.')}
    finally{setBusy(false)}
  }
  const verify=async(e:FormEvent)=>{
    e.preventDefault();setError('');setBusy(true)
    try{
      const response=await fetch(DB_URL+'/auth/v1/verify',{
        method:'POST',headers:credential(),body:JSON.stringify({email:email.trim(),token:code.trim(),type:'email'})
      })
      if(!response.ok)throw new Error(await readableError(response,'인증번호가 맞지 않아요. 다시 확인해 주세요.'))
      const data=await response.json()
      if(!data.access_token||!data.refresh_token)throw new Error('로그인 정보를 확인하지 못했어요.')
      onLogin({access_token:data.access_token,refresh_token:data.refresh_token})
    }catch(err){setError(err instanceof Error?err.message:'다시 시도해 주세요.')}
    finally{setBusy(false)}
  }
  const passwordLogin=async(e:FormEvent)=>{
    e.preventDefault();setError('');setBusy(true)
    try{
      const response=await fetch(DB_URL+'/auth/v1/token?grant_type=password',{
        method:'POST',headers:credential(),body:JSON.stringify({email:email.trim(),password})
      })
      if(!response.ok)throw new Error('이메일이나 비밀번호를 다시 확인해 주세요.')
      const data=await response.json()
      if(!data.access_token||!data.refresh_token)throw new Error('인증에 실패했어요.')
      onLogin({access_token:data.access_token,refresh_token:data.refresh_token})
    }catch(err){setError(err instanceof Error?err.message:'다시 시도해 주세요.')}
    finally{setBusy(false)}
  }
  return <div className="admin-root admin-login admin-ko">
    <section className="admin-login-card admin-auth-card">
      <AdminBrand />
      <SectionEyebrow>관리자 전용</SectionEyebrow>
      <DisplayHeading as="h1">예약을 처리해 볼까요?</DisplayHeading>
      <p>고객 정보와 예약 승인 내용은 관리자만 볼 수 있어요. 비밀번호 대신 이메일로 로그인할 수 있어요.</p>
      <form className="admin-stack" onSubmit={showPassword?passwordLogin:requestLink}>
        <label>관리자 이메일<input type="email" required autoComplete="email" placeholder="이메일 주소 입력" value={email} onChange={e=>setEmail(e.target.value)}/></label>
        {showPassword&&<label>비밀번호<input type="password" required value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/></label>}
        <button type="submit" disabled={busy||!configOk} className="admin-primary">{busy?'확인하고 있어요…':showPassword?'로그인하기':'이메일로 로그인 링크 받기'} <ArrowRight size={15}/></button>
      </form>
      {sent&&!showPassword&&<form onSubmit={verify} className="admin-stack admin-code-entry"><label>메일에 인증번호가 있다면 입력해 주세요<input inputMode="numeric" autoComplete="one-time-code" placeholder="인증번호" value={code} onChange={e=>setCode(e.target.value)} required /></label><button type="submit" disabled={busy||!code.trim()} className="admin-secondary">인증번호 확인</button></form>}
      {notice&&<p className="admin-success" role="status">{notice}</p>}
      {error&&<p className="admin-error" role="alert">{error}</p>}
      <button className="admin-text-link" onClick={()=>{setShowPassword(!showPassword);setError('')}}>{showPassword?'이메일 링크로 로그인':'기존 비밀번호로 로그인'}</button>
      <a className="admin-back" href="/admin"><ArrowLeft size={13}/> 예약 현황만 보기</a>
    </section>
  </div>
}
const Empty=({children}:{children:ReactNode})=><div className="admin-empty">{children}</div>

export default function Admin(){
  const [session,setSession]=useState<Session|null>(storedSession)
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
  const [loading,setLoading]=useState(false)
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')
  const [selectedId,setSelectedId]=useState('')
  const selectedRef=useRef('')
  const detailRequest=useRef(0)
  const [scheduleRevision,setScheduleRevision]=useState(0)
  const [search,setSearch]=useState('')
  const [filter,setFilter]=useState('all')
  const [tab,setTab]=useState<'home'|'reservations'|'calendar'|'mail'|'content'>(()=>new URLSearchParams(window.location.search).has('gmail')?'mail':'home')
  const [paymentMethod,setPaymentMethod]=useState<'on_site'|'separate'>('on_site')
  const [preview,setPreview]=useState<Preview|null>(null)
  const [previewId,setPreviewId]=useState('')
  const [previewReadOnly,setPreviewReadOnly]=useState(false)
  const [previewPending,setPreviewPending]=useState(false)
  const confirmationDialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{if(preview&&confirmationDialog.current&&!confirmationDialog.current.open)confirmationDialog.current.showModal()},[preview])

  useEffect(()=>{
    const hash=window.location.hash
    const params=new URLSearchParams(hash.startsWith('#')?hash.slice(1):'')
    const access=params.get('access_token'),refresh=params.get('refresh_token')
    if(access&&refresh){
      const next={access_token:access,refresh_token:refresh}
      setStored(next);setSession(next)
      window.history.replaceState({},'',window.location.pathname+window.location.search)
    }
    const query=new URLSearchParams(window.location.search)
    const type=query.get('error_description')
    if(type)setError('로그인 링크가 만료되었어요. 다시 요청해 주세요.')
  },[])
  const signOut=()=>{sessionStorage.removeItem(SESSION_KEY);setSession(null);setSnapshot(null);setPreview(null);selectedRef.current='';detailRequest.current++;setSelectedId('');setTab('home')}
  const api=useCallback(async(method:'GET'|'POST',body?:Record<string,unknown>,endpoint:'/api/admin'|'/api/journal'='/api/admin')=>{
    if(!session)throw new Error('로그인이 필요해요.')
    const call=async(token:string)=>fetch(endpoint,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},...(body?{body:JSON.stringify(body)}:{})})
    let response=await call(session.access_token)
    if(response.status===401&&DB_URL&&PUBLIC_KEY){
      const refreshed=await fetch(DB_URL+'/auth/v1/token?grant_type=refresh_token',{
        method:'POST',headers:credential(),body:JSON.stringify({refresh_token:session.refresh_token})
      })
      if(refreshed.ok){
        const data=await refreshed.json()
        if(data.access_token&&data.refresh_token){
          const next={access_token:data.access_token,refresh_token:data.refresh_token}
          setStored(next);setSession(next)
          response=await call(next.access_token)
        }
      }
    }
    if(response.status===401){signOut();throw new Error('로그인이 만료되었어요. 다시 로그인해 주세요.')}
    let data:any
    try {data=await response.json()} catch {throw new Error('서버 응답을 확인하지 못했어요.')}
    if(!response.ok)throw new Error(data.error||'처리하지 못했어요. 다시 시도해 주세요.')
    return data
  },[session])
  const journalApi=useCallback((body:Record<string,unknown>)=>api('POST',body,'/api/journal'),[api])
  const refresh=useCallback(async()=>{
    if(!session)return
    setLoading(true)
    try{
      const s=await api('GET') as Snapshot
      const id=selectedRef.current||s.reservations[0]?.id||''
      if(id){
        const full=(await api('POST',{action:'booking_detail',reservation_id:id})).data as {reservation:Reservation;days:Journey[];deliveries:Delivery[];notifications:Notification[]}
        s.reservations=[...s.reservations.filter(r=>r.id!==id),full.reservation].sort((a,b)=>b.created_at.localeCompare(a.created_at))
        s.days=[...s.days.filter(d=>d.reservation_id!==id),...full.days]
        s.deliveries=[...s.deliveries.filter(d=>d.reservation_id!==id),...full.deliveries]
        s.notifications=[...(s.notifications||[]).filter(d=>d.reservation_id!==id),...full.notifications]
      }
      setSnapshot(s);selectedRef.current=id;setSelectedId(id);setScheduleRevision(v=>v+1)
    }catch(err){setError(err instanceof Error?err.message:'예약을 불러오지 못했어요.')}
    finally{setLoading(false)}
  },[api,session])
  useEffect(()=>{void refresh()},[refresh])
  const mutate=async(body:Record<string,unknown>,success:string)=>{
    setPending(true);setError('');setMessage('')
    try {await api('POST',body);setMessage(success);await refresh();return true}
    catch(err){setError(err instanceof Error?err.message:'다시 시도해 주세요.');return false}
    finally{setPending(false)}
  }
  const reservations=snapshot?.reservations||[]
  const items=useMemo(()=>reservations.filter(r=>
    (filter==='all'||r.status===filter||filter==='reviewing'&&['quoted','awaiting_deposit'].includes(r.status))&&[r.reference,r.customer_name,r.customer_email].some(s=>s.toLowerCase().includes(search.toLowerCase()))
  ),[reservations,search,filter])
  const current=reservations.find(r=>r.id===selectedId)||null
  const days=(snapshot?.days||[]).filter(d=>d.reservation_id===selectedId).sort((a,b)=>a.position-b.position)
  const delivery=(snapshot?.deliveries||[]).find(d=>d.reservation_id===selectedId)
  const operatorNotice=(snapshot?.notifications||[]).find(d=>d.reservation_id===selectedId)
  const pricingReady=!!current&&!current.quote_required&&current.tax_included!=null&&current.quoted_total!=null&&days.length>0&&days.every(d=>Number.isSafeInteger(d.quoted_amount)&&Number(d.quoted_amount)>=0)&&days.reduce((sum,d)=>sum+Number(d.quoted_amount),0)===current.quoted_total
  const revision=current?.request_payload?.pricingReconfirmation
  const additionalPolicy=revision?.policy??current?.request_payload?.additionalPricingPolicy
  const policyDays=days.map(day=>({date:day.service_date,time:day.pickup_time,vehicle:day.vehicle_class,service:day.service_code,pickup:day.pickup_address,destination:day.destination_address,flight:day.flight_number,stops:day.stops,total:day.quoted_amount}))
  const policyStatus=additionalPolicyStatus(additionalPolicy,policyDays,{total:current?.quoted_total??null,taxIncluded:current?.tax_included??null,journeys:policyDays})
  const savedRates=additionalPolicyRows(additionalPolicy)
  const policyBlocked=policyStatus==='changed'||policyStatus==='invalid'
  const canEdit=!!snapshot&&['owner','admin','operator'].includes(snapshot.role)
  const canRevise=canEdit&&!!current&&['requested','reviewing','quoted','awaiting_deposit'].includes(current.status)&&!delivery
  const selectBooking=async(id:string,keepFilter=false)=>{
    if(pending)return
    const request=++detailRequest.current
    setTab('reservations');if(!keepFilter){setFilter('all');setSearch('')}setPreview(null);setPaymentMethod('on_site')
    setLoading(true);setError('')
    try{
      const full=(await api('POST',{action:'booking_detail',reservation_id:id})).data as {reservation:Reservation;days:Journey[];deliveries:Delivery[];notifications:Notification[]}
      if(request!==detailRequest.current)return
      setSnapshot(prev=>prev?{...prev,reservations:[...prev.reservations.filter(r=>r.id!==id),full.reservation].sort((a,b)=>b.created_at.localeCompare(a.created_at)),days:[...prev.days.filter(d=>d.reservation_id!==id),...full.days],deliveries:[...prev.deliveries.filter(d=>d.reservation_id!==id),...full.deliveries],notifications:[...(prev.notifications||[]).filter(d=>d.reservation_id!==id),...full.notifications]}:prev)
      selectedRef.current=id;setSelectedId(id)
    }catch(err){if(request===detailRequest.current)setError(err instanceof Error?err.message:'예약을 불러오지 못했어요.')}
    finally{if(request===detailRequest.current)setLoading(false)}
  }
  const openFilter=(status:string)=>{setFilter(status);setSearch('');const match=reservations.find(r=>r.status===status||status==='reviewing'&&['quoted','awaiting_deposit'].includes(r.status));setTab('reservations');if(match)void selectBooking(match.id,true);else{selectedRef.current='';setSelectedId('')}}
  const saveEdit=async(patch:Record<string,unknown>)=>{
    if(!current||pending)return false
    return mutate({action:'edit_booking',reservation_id:current.id,expected_updated_at:current.updated_at,patch},'변경 사항을 저장했어요.')
  }
  const copyDispatch=async()=>{
    if(!current)return
    try{await navigator.clipboard.writeText(dispatchSummary(current.reference,days,current.options??current.request_payload?.options??[]));setMessage('운행 정보를 복사했어요. 필요한 업체나 기사에게 전달해 주세요.')}
    catch{setError('복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요.')}
  }
  const stats=[
    ['새 예약',reservations.filter(r=>r.status==='requested').length],
    ['확인 중',reservations.filter(r=>['reviewing','quoted','awaiting_deposit'].includes(r.status)).length],
    ['확정된 예약',reservations.filter(r=>['confirmed','in_progress'].includes(r.status)).length],
  ] as const
  const openPreview=async(readOnly=false,method=paymentMethod)=>{
    if(!current||!canEdit)return
    if(!readOnly&&policyBlocked){setError('차량·서비스 변경으로 추가요금 조건 재확인이 필요해요. 기존 조건을 복원하거나 고객과 별도 변경 절차를 진행해 주세요.');return}
    if(!readOnly&&!pricingReady){setError('날짜별 최종 요금과 예약 총액을 먼저 확인해 주세요.');return}
    setPreviewPending(true);setError('');setPreview(null)
    try{
      const res=await api('POST',{action:readOnly?'confirmation_document':'confirmation_preview',reservation_id:current.id,payment_method:method})
      setPreview(res.data as Preview);setPreviewId(current.id);setPreviewReadOnly(readOnly)
    }catch(err){setError(err instanceof Error?err.message:'미리보기를 불러오지 못했어요.')}
    finally{setPreviewPending(false)}
  }
  const sendConfirmation=async()=>{
    if(!current||!preview||current.id!==previewId||pending)return
    setPending(true);setError('');setMessage('')
    try{
      const res=await api('POST',{action:'confirm_and_send',reservation_id:current.id,expected_status:current.status,
        expected_updated_at:preview.updatedAt,payment_method:preview.paymentMethod})
      setPreview(null)
      setMessage(res.data.delivery==='sent'?'예약을 확정하고 고객에게 확인서를 보냈어요.':'예약은 확정됐어요. 이메일 발송 상태를 확인해 주세요.')
      await refresh()
    }catch(err){setError(err instanceof Error?err.message:'확정 결과를 확인하지 못했어요. 새로고침해 주세요.');setPreview(null);await refresh()}
    finally{setPending(false)}
  }
  const retryOperator=async()=>{
    if(!current||pending)return
    setPending(true);setError('');setMessage('')
    try{
      const res=await api('POST',{action:'retry_booking_notification',reservation_id:current.id})
      setMessage(res.data.delivery==='sent'?'회사 Gmail에 예약 접수 안내를 보냈어요.':'접수 이메일 발송 상태를 확인해 주세요.')
      await refresh()
    }catch(err){setError(err instanceof Error?err.message:'다시 시도해 주세요.');await refresh()}
    finally{setPending(false)}
  }
  const retry=async()=>{
    if(!current||pending)return
    setPending(true);setError('');setMessage('')
    try{
      const res=await api('POST',{action:'retry_confirmation',reservation_id:current.id})
      setMessage(res.data.delivery==='sent'?'고객에게 확인서를 보냈어요.':'발송 상태를 다시 확인해 주세요.')
      await refresh()
    }catch(err){setError(err instanceof Error?err.message:'다시 시도해 주세요.');await refresh()}
    finally{setPending(false)}
  }
  const change=(status:string)=>{
    if(!current)return
    if(status==='confirmed'){void openPreview();return}
    if(['declined','cancelled','completed'].includes(status)&&!window.confirm(
      status==='cancelled'?'예약을 취소할까요?':status==='declined'?'이 예약을 거절할까요?':'서비스를 완료 처리할까요?'))return
    void mutate({action:'advance',reservation_id:current.id,expected_status:current.status,status},'예약 상태를 변경했어요.')
  }
  if(!session)return <AuthGate onLogin={s=>{setStored(s);setSession(s);setSnapshot(null)}}/>
  return <div className="admin-root admin-ko">
    <aside className="admin-sidebar">
      <AdminBrand />
      <p className="admin-sidebar-eyebrow">운영 관리</p>
      <button className={tab==='home'?'selected':''} type="button" onClick={()=>setTab('home')}><LayoutDashboard size={17}/> 홈</button>
      <button className={tab==='reservations'?'selected':''} type="button" onClick={()=>setTab('reservations')}><ClipboardList size={17}/> 예약 관리</button>
      <button className={tab==='calendar'?'selected':''} type="button" onClick={()=>setTab('calendar')}><CalendarDays size={17}/> 일정</button>
      {snapshot?.role==='owner'&&<button className={tab==='mail'?'selected':''} type="button" onClick={()=>setTab('mail')}><Mail size={17}/> 메일함</button>}
      {snapshot?.role==='owner'&&<button className={tab==='content'?'selected':''} type="button" onClick={()=>setTab('content')}><FileText size={17}/> 콘텐츠 관리</button>}
      <div className="admin-sidebar-bottom"><span><ShieldCheck size={14}/> 관리자 권한 · {snapshot?.role||'확인 중'}</span><a href="/admin">예약 현황만 보기 <ArrowRight size={13}/></a><button onClick={signOut}><LogOut size={15}/> 로그아웃</button></div>
    </aside>
    <main className="admin-main">
      <header className="admin-topbar"><span>CHAUFFEUR / {tab==='home'?'홈':tab==='calendar'?'일정':tab==='mail'?'메일함':tab==='content'?'콘텐츠 관리':'예약 관리'}</span><button disabled={loading} onClick={()=>void refresh()}><RefreshCw size={14}/> 새로고침</button></header>
      <div className="admin-content">
        {error&&<div className="admin-error admin-banner" role="alert">{error}<button onClick={()=>setError('')}>닫기</button></div>}
        {message&&<div className="admin-success admin-banner" role="status">{message}<button onClick={()=>setMessage('')}>닫기</button></div>}
        {tab==='content'?<AdminContent api={journalApi} role={snapshot?.role}/>:tab==='mail'?<AdminMail api={api} role={snapshot?.role}/>:tab!=='reservations'?<AdminSchedule mode={tab} reservations={reservations} api={api} revision={scheduleRevision} deliveries={snapshot?.deliveries||[]} openBooking={id=>void selectBooking(id)} openFilter={openFilter} loading={loading}/>:<>
          <div className="admin-heading"><div><SectionEyebrow>예약 운영</SectionEyebrow><DisplayHeading as="h1">예약 업무, 여기서 끝내요.</DisplayHeading><p>새 예약을 확인하고 고객에게 확정 안내를 보내 주세요.</p></div><span className="admin-count">실제 예약 {reservations.length}건</span></div>
          <div className="admin-stats">{stats.map(([label,count])=><div key={label}><span>{label}</span><strong>{count}</strong></div>)}</div>
          <div className="admin-board">
            <section className="admin-list">
              <div className="admin-panel-heading"><h2>예약 요청</h2><span>최신 {reservations.length}건</span></div>
              <div className="admin-filters"><div className="admin-search"><Search size={15}/><input aria-label="예약 검색" placeholder="예약번호 또는 고객명 검색" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="admin-select-wrap"><select value={filter} aria-label="예약 상태" onChange={e=>setFilter(e.target.value)}><option value="all">전체 상태</option>{Object.entries(bookingStatusKo).filter(([status])=>!['quoted','awaiting_deposit'].includes(status)).map(([status,name])=><option value={status} key={status}>{name}</option>)}</select><ChevronDown size={14}/></div></div>
              {loading&&!snapshot?<Empty>예약을 불러오고 있어요…</Empty>:!items.length?<Empty>{reservations.length?'조건에 맞는 예약이 없어요.':'아직 접수된 예약이 없어요.'}</Empty>:<div className="admin-booking-list">{items.map(r=><button key={r.id} className={'admin-booking '+(r.id===selectedId?'active':'')} disabled={loading||pending} onClick={()=>void selectBooking(r.id,true)}><div><strong>{r.reference}</strong><span>{r.customer_name}</span><small>{dateKo(r.created_at)}</small></div><div className="admin-booking-right"><span className={'admin-status '+r.status}>{bookingStatusKo[r.status]||r.status}</span></div></button>)}</div>}
            </section>
            <section className="admin-detail">
              {loading?<Empty>예약 정보를 불러오고 있어요…</Empty>:!current?<Empty>왼쪽에서 예약을 선택해 주세요.</Empty>:<>
                <div className="admin-panel-heading"><div><span className="admin-eyebrow">예약 상세</span><h2>{current.reference}</h2></div><span className={'admin-status '+current.status}>{bookingStatusKo[current.status]||current.status}</span></div>
                <div className="admin-detail-scroll">
                  <section className="admin-section admin-ko-step"><span className="admin-ko-eyebrow">지금 할 일</span><h3>{current.status==='requested'?'새 예약이 도착했어요.':current.status==='confirmed'?'예약이 확정됐어요.':current.status==='completed'?'서비스가 완료됐어요.':'예약 진행 상태를 확인해 주세요.'}</h3>
                    <p className="admin-ko-caption">차량과 기사는 나중에 준비해도 괜찮아요. 먼저 예약을 확정하고 확인서를 보내 주세요.</p>
                    {canEdit&&<div className="admin-ko-actions">{(nextActions[current.status]||[]).map(a=><button type="button" key={a.to} disabled={pending||previewPending||(a.to==='confirmed'&&(!pricingReady||policyBlocked))} className={'admin-action-'+a.style} title={a.to==='confirmed'&&policyBlocked?'추가요금 정책 재확인이 필요해요.':a.to==='confirmed'&&!pricingReady?'날짜별 최종 요금과 총액을 확인해 주세요.':a.hint} onClick={()=>change(a.to)}>{pending||previewPending?'처리하고 있어요…':a.label}{a.style==='primary'&&<ArrowRight size={15}/>}</button>)}</div>}
                    {!canEdit&&<p className="admin-ko-caption">이 계정은 예약 변경 권한이 없어요.</p>}
                  </section>
                  <section className="admin-section"><h3>고객 정보</h3><div className="admin-info-grid"><div><small>예약자</small><strong>{current.customer_name}</strong></div><div><small>전화번호</small><strong>{current.customer_phone}</strong></div><div className="wide"><small>이메일</small><strong>{current.customer_email}</strong></div>{current.company_name&&<div className="wide"><small>기업명</small><strong>{current.company_name}</strong></div>}</div>{canRevise&&<EditContact key={current.id+current.updated_at} reservation={current} save={saveEdit} busy={pending}/>}</section>
                  <section className="admin-section"><h3>이동 일정 <span>총 {days.length}일</span></h3>{canEdit&&days.length>0&&<button className="admin-secondary admin-share-btn" onClick={()=>void copyDispatch()}><Copy size={14}/> 운행 정보 복사</button>}{days.map(d=><div className="admin-ko-day" key={d.id}><div className="admin-day-top"><span>DAY {String(d.position).padStart(2,'0')}</span><strong>{dayKo(d.service_date)} · {d.pickup_time.slice(0,5)}</strong></div><h4>{vehicleKo(d.vehicle_class)} · {serviceKo(d.service_code)}</h4><div className="admin-ko-route"><span>{d.pickup_address}</span><ArrowRight size={13}/><span>{d.destination_address}</span></div>{d.flight_number&&<small>항공편 {d.flight_number}</small>}
                    {d.stops?.map((stop,i)=><small className="admin-ko-caption" key={i}>경유 {i+1} · {stop.place?.name||stop.location}</small>)}
                    <div className="admin-money"><span>이 날짜의 서비스 요금</span><strong>{moneyKo(d.quoted_amount)}</strong></div>
                    {canRevise&&<EditJourney key={d.id+current.updated_at} day={d} reservation={current} save={saveEdit} busy={pending}/>}
                  </div>)}</section>
                  <section className="admin-section"><h3>예약 요금</h3>{bookingOptionLabels(current.options??current.request_payload?.options??[],'ko').map(label=><div className="admin-money" key={label}><span>{label}</span><small>전 일정 · 선택됨</small></div>)}<div className="admin-money"><span>서비스 금액 · {current.tax_included===true?'세금 포함':current.tax_included===false?'세금 별도':'세금 확인 필요'}</span><strong>{moneyKo(pricingReady?current.quoted_total:null)}</strong></div>{!pricingReady&&<p className="admin-ko-caption">날짜별 최종 요금과 세금 조건을 저장하면 예약을 확정할 수 있어요.</p>}{!canRevise&&<p className="admin-ko-caption">확정 이후의 일정·요금 변경은 기존 확인서와 일치하도록 별도 변경 절차가 필요해요.</p>}</section>
                  <section className="admin-section"><h3>추가요금 정책</h3>
                    {policyStatus==='missing'?<p className="admin-ko-caption">예약 당시 기록이 없어요. 현재 요금을 소급 적용하지 않으며 고객과 별도 확인이 필요해요.</p>:<>
                      {policyBlocked&&<p className="admin-ko-caption" role="alert">기존 차량·서비스 조건과 다르거나 정책 기록을 확인할 수 없어요. 자동 확정을 차단했어요.</p>}
                      {savedRates&&<><p className="admin-ko-caption">예약 당시 저장된 요금 · 부가세 별도 · {revision?'담당자 재확인 기록 있음':savedRates.acknowledged?'고객 확인 기록 있음':'고객 확인 기록 없음 — 별도 안내 필요'}</p>
                        {savedRates.groups.map(group=><div key={group.label}><h4>{documentCopy('ko',group.label)}</h4>{group.rows.map(row=><div className="admin-money" key={row.label}><span>{row.label}</span><strong>{row.amount}{documentCopy('ko',row.unit)}</strong></div>)}</div>)}
                        <div className="admin-money"><span>{savedRates.mileage.distance}km 초과분</span><strong>{savedRates.mileage.amount}/km</strong></div>
                        {savedRates.unknown&&<p className="admin-ko-caption">그 외 차량은 별도 요금 확인이 필요해요.</p>}
                      </>}
                    </>}
                    {revision&&<p className="admin-ko-caption">재확인 기록 · {revision.recordedAt?dateKo(revision.recordedAt):''} · {revision.channel==='email'?'이메일':revision.channel==='messenger'?'메신저':'전화'} · {revision.evidence}</p>}
                    {canRevise&&(policyStatus==='changed'||(policyStatus==='saved'&&savedRates?.acknowledged===false))&&<AdminPricingReconfirmation key={current.id+current.updated_at} busy={pending} load={async()=> (await api('POST',{action:'pricing_reconfirmation_preview',reservation_id:current.id})).data} record={body=>mutate({action:'pricing_reconfirmation_record',reservation_id:current.id,...body},'고객 재확인 기록을 저장했어요. 확정 메일을 미리보기한 뒤 예약을 확정해 주세요.')}/>}
                  </section>
                  {canEdit&&policyStatus==='saved'&&savedRates?.acknowledged&&days.length>0&&<section className="admin-section"><h3>운행 추가요금</h3><AdminOvertimePreview key={current.id+current.updated_at} policy={additionalPolicy} days={policyDays.map((d,i)=>({...d,id:days[i].id}))}/></section>}
                  {operatorNotice&&<section className="admin-section"><h3><Mail size={16}/> 회사 접수 이메일</h3><div className="admin-money"><span>예약 접수 알림</span><strong>{deliveryLabels[operatorNotice.status]}</strong></div>
                    {operatorNotice.status==='sending'&&<p className="admin-ko-caption">중복 발송을 막기 위해 보낸 메일부터 확인해 주세요.</p>}
                    {canEdit&&['pending','failed'].includes(operatorNotice.status)&&<button type="button" className="admin-secondary" disabled={pending} onClick={()=>void retryOperator()}>접수 이메일 보내기</button>}
                  </section>}
                  {['confirmed','in_progress','completed','cancelled'].includes(current.status)&&<section className="admin-section"><h3><Mail size={16}/> 고객에게 보낸 안내</h3>
                    {delivery?<><div className="admin-money"><span>확정 이메일</span><strong>{deliveryLabels[delivery.status]||delivery.status}</strong></div>
                      {delivery.sent_at&&<p className="admin-ko-caption">{dateKo(delivery.sent_at)} 발송 요청이 Gmail에 전달됐어요.</p>}
                      {['uncertain','sending'].includes(delivery.status)&&<p className="admin-ko-caption">중복 발송을 막기 위해 자동 재발송하지 않아요. Gmail 보낸편지함에서 먼저 확인해 주세요.</p>}
                      {canEdit&&<div className="admin-ko-actions"><button type="button" className="admin-action-secondary" disabled={previewPending||pending} onClick={()=>void openPreview(true)}><FileText size={14}/> 확인서 및 이메일 보기</button>
                        {['pending','failed'].includes(delivery.status)&&current.status!=='cancelled'&&<button type="button" className="admin-action-primary" disabled={pending} onClick={()=>void retry()}>확정 이메일 다시 보내기</button>}</div>}
                    </>:<><p className="admin-ko-caption">아직 확정 이메일 발송 기록이 없어요.</p>{canEdit&&current.status==='confirmed'&&<button type="button" className="admin-secondary" disabled={previewPending||pending} onClick={()=>void openPreview()}>확정 이메일 준비하기</button>}</>}
                  </section>}
                  <AdminNotes key={current.id+current.updated_at} reservation={current} save={saveEdit} busy={pending} canEdit={canEdit} loadHistory={async()=>{const res=await api('POST',{action:'booking_history',reservation_id:current.id});return res.data}}/>
                </div>
              </>}
            </section>
          </div>
        </>}
      </div>
    </main>
    {preview&&current?.id===previewId&&<dialog ref={confirmationDialog} className="admin-confirmation-modal" aria-labelledby="confirmation-modal-title" onCancel={e=>{e.preventDefault();if(!pending)setPreview(null)}}>
        <header><div><span className="admin-ko-eyebrow">{preview.reference}</span><h2 id="confirmation-modal-title">{previewReadOnly?'확정 안내 내용':'예약을 확정할까요?'}</h2></div><button type="button" aria-label="닫기" disabled={pending} onClick={()=>setPreview(null)}><X size={18}/></button></header>
        {!previewReadOnly&&<p className="admin-ko-caption">고객에게 보낼 이메일과 PDF 확인서를 먼저 확인해 주세요.</p>}
        <div className="admin-confirmation-meta"><small>받는 사람</small><strong>{preview.to}</strong><small>제목</small><strong>{preview.subject}</strong><small>서비스 금액</small><strong>{moneyKo(preview.total)} · {preview.taxIncluded?'세금 포함':'세금 별도'}</strong></div>
        {!previewReadOnly&&<label className="admin-confirmation-payment">결제 안내<select value={paymentMethod} disabled={previewPending||pending} onChange={e=>{const method=e.target.value as 'on_site'|'separate';setPaymentMethod(method);void openPreview(false,method)}}><option value="on_site">현장결제</option><option value="separate">고객과 별도 협의</option></select></label>}
        <iframe title="고객용 확정 이메일 미리보기" sandbox="" srcDoc={preview.html} className="admin-confirmation-email"/>
        <button className="admin-secondary" type="button" onClick={()=>downloadConfirmation(preview)}><FileText size={16}/> PDF 확인서 받기</button>
        <button className="admin-secondary" type="button" disabled={previewPending||pending} onClick={async()=>{
          if(!previewId)return
          setPreviewPending(true);setError('')
          try{const res=await api('POST',{action:'confirmation_png',reservation_id:previewId,read_only:previewReadOnly,payment_method:preview.paymentMethod,expected_updated_at:preview.updatedAt})
            downloadFile(res.data.pngBase64,res.data.filename,'image/png')
          }catch(err){setError(err instanceof Error?err.message:'PNG 확인서를 생성하지 못했어요.')}
          finally{setPreviewPending(false)}
        }}><FileText size={16}/> PNG 확인서 받기</button>
        {!previewReadOnly&&<><p className="admin-ko-caption">{preview.mailConfigured?'확정 후 이메일이 전송돼요. 차량·기사 배정은 필요하지 않아요.':'메일 설정이 아직 없어요. 예약은 먼저 확정하고, 설정 후 다시 보내면 돼요.'}</p><button className="admin-primary" type="button" disabled={pending||previewPending} onClick={()=>void sendConfirmation()}>{pending?'예약을 확정하고 있어요…':preview.mailConfigured?'예약 확정하고 이메일 보내기':'예약 먼저 확정하기'} <ArrowRight size={15}/></button></>}
    </dialog>}
  </div>
}
