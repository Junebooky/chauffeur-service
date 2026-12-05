import { renderConfirmationPng } from '../server/confirmation-png.mjs'
import { safeFilename } from '../server/confirmation-download.mjs'
import { ApiError, db, fail, hasDatabase, noCache, onlyString, requireStaff, validUuid } from '../server/chauffeur-supabase.mjs'

import { previewReconfirmation, recordReconfirmation } from '../server/pricing-reconfirmation.mjs'
import { confirmAndSend, getConfirmationPreview, sendQueuedConfirmation, confirmationPreview } from '../server/confirmation-delivery.mjs'

import { scheduleWindow, bookingDetail } from '../server/booking-schedule.mjs'

import { gmailStatus,gmailStart,gmailList,gmailRead,gmailSend } from '../server/gmail.mjs'

import { sendBookingNotification } from '../server/booking-notification.mjs'

const writeRoles = new Set(['owner','admin','operator'])
const financeRoles = new Set(['owner','admin','finance'])
const ownerRoles = new Set(['owner','admin'])
const allowedStatuses = new Set(['requested','reviewing','quoted','awaiting_deposit','confirmed','in_progress','completed','cancelled','declined'])
const allowedAssignmentStatuses = new Set(['sourcing','proposed','assigned','confirmed','completed','cancelled'])
const allowedPaymentStatuses = new Set(['requested','pending','paid','failed','refunded','cancelled'])
const allowedPaymentKinds = new Set(['deposit','balance','full','refund','adjustment'])
const allowedPaymentMethods = new Set(['bank_transfer','paypal_invoice','international_wire','other'])
const safeMoney = value => Number.isFinite(Number(value)) && Number(value)>=0 && Number(value)<1e12 ? Number(value) : null
const roleCheck = (role,allowed) => { if (!allowed.has(role)) throw new ApiError(403,'Your account cannot change this section.') }
const requireId = value => { if(!validUuid(value)) throw new ApiError(400,'Invalid record identifier.'); return value }
const getBody = req => typeof req.body === 'string' ? JSON.parse(req.body) : req.body
const selectAll = (table,fields='*',limit=500) => db(table+'?select='+encodeURIComponent(fields)+'&limit='+limit)

async function event(userId, reservationId, eventType, meta = {}) {
  try {
    await db('audit_events',{method:'POST',body:{
      reservation_id:reservationId||null,actor_user_id:userId,event_type:eventType,metadata:meta
    },prefer:'return=minimal'})
  } catch { console.error('Chauffeur audit event could not be recorded.') }
}
export default async function handler(req,res) {
  noCache(res)
  if(!['GET','POST'].includes(req.method)) {
    res.setHeader('Allow','GET, POST')
    return res.status(405).json({error:'Method not allowed.'})
  }
  if(!hasDatabase()) return res.status(503).json({error:'Database is not configured.'})
  try {
    const staff=await requireStaff(req)
    if (req.method==='GET') {
      const reservations=await db('reservations?select=*&order=created_at.desc&limit=150')
      const ids=reservations.map(r=>r.id).filter(validUuid)
      const selection='in.('+ids.join(',')+')'
      const [days,deliveries,notifications]=ids.length?await Promise.all([
        db('reservation_days?select=*&reservation_id='+selection+'&order=position.asc&limit=10000'),
        db('confirmation_deliveries?select=reservation_id,status,attempts,sent_at,claimed_at&reservation_id='+selection),
        db('notification_outbox?select=reservation_id,status,attempts,sent_at&event_type=eq.booking_requested&reservation_id='+selection)
      ]):[[],[],[]]
      return res.status(200).json({role:staff.role,reservations,days,deliveries,notifications})
    }
    const b=getBody(req)
    if(!b || typeof b!=='object' || Array.isArray(b) || JSON.stringify(b).length>15000)
      throw new ApiError(400,'Invalid request body.')
    const action=b.action
    let data
    if(action==='gmail_status') data=await gmailStatus(staff)
    else if(action==='gmail_start') data=await gmailStart(staff,res,req.headers.origin)
    else if(action==='gmail_list') data=await gmailList(staff,b.folder,b.pageToken)
    else if(action==='gmail_read') data=await gmailRead(staff,b.id)
    else if(action==='gmail_send') data=await gmailSend(staff,b)
    else if(action==='retry_booking_notification') {
      roleCheck(staff.role,writeRoles)
      data={delivery:await sendBookingNotification(requireId(b.reservation_id))}
    } else if(action==='schedule_window') {
      data=await scheduleWindow(b.from,b.to)
    } else if(action==='booking_detail') {
      data=await bookingDetail(requireId(b.reservation_id))
    } else if(action==='edit_booking') {
      roleCheck(staff.role,writeRoles)
      const patch=b.patch
      if(typeof b.expected_updated_at!=='string'||!Number.isFinite(Date.parse(b.expected_updated_at))||
        !patch||typeof patch!=='object'||Array.isArray(patch)||!['contact','day','note'].includes(patch.kind))
        throw new ApiError(400,'수정할 정보를 확인해 주세요.')
      if(patch.kind==='day'&&(!validUuid(patch.day_id)||!/^\d{4}-\d{2}-\d{2}$/.test(patch.date||'')||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(patch.time||'')||typeof patch.amount!=='number'||
        !Number.isSafeInteger(patch.amount)||patch.amount<0||typeof patch.tax_included!=='boolean'))
        throw new ApiError(400,'날짜, 시간, 요금과 세금 조건을 확인해 주세요.')
      data=await db('rpc/edit_booking_v1',{method:'POST',body:{
        p_reservation_id:requireId(b.reservation_id),p_expected_updated_at:b.expected_updated_at,p_actor_user_id:staff.id,p_patch:patch
      }})
      if(!data?.ok)throw new ApiError(data?.reason==='forbidden'?403:data?.reason==='not_found'?404:409,
        ({stale:'다른 변경 사항이 있어요. 새로고침 후 다시 수정해 주세요.',locked:'확정된 예약은 확인서 변경 절차가 필요해요.',overlap:'다른 날짜의 일정과 겹치거나 순서가 맞지 않아요.',invalid:'입력한 정보를 다시 확인해 주세요.'})[data?.reason]||'예약을 수정할 수 없어요.')
    } else if(action==='booking_history') {
      const id=requireId(b.reservation_id)
      data=await db('audit_events?select=event_type,created_at&reservation_id=eq.'+id+'&order=created_at.desc&limit=30')
    } else if(action==='pricing_reconfirmation_preview') {
      roleCheck(staff.role,writeRoles)
      data=await previewReconfirmation(requireId(b.reservation_id))
    } else if(action==='pricing_reconfirmation_record') {
      roleCheck(staff.role,writeRoles)
      data=await recordReconfirmation(requireId(b.reservation_id),staff.id,b)
    } else if(action==='confirmation_preview') {
      roleCheck(staff.role,writeRoles)
      data=await getConfirmationPreview(requireId(b.reservation_id),b.payment_method)
    } else if(action==='confirmation_png') {
      const id=requireId(b.reservation_id)
      let document
      if(b.read_only===true){
        const rows=await db('confirmation_deliveries?select=snapshot,pdf_base64&reservation_id=eq.'+id+'&limit=1')
        if(!rows?.[0])throw new ApiError(404,'아직 발행된 확인서가 없어요.')
        document=confirmationPreview(rows[0].snapshot)
        if(rows[0].pdf_base64)document.pdfBase64=rows[0].pdf_base64
      }else{
        roleCheck(staff.role,writeRoles)
        document=await getConfirmationPreview(id,b.payment_method)
        if(document.updatedAt!==b.expected_updated_at)throw new ApiError(409,'예약 정보가 변경됐어요. 다시 미리보기를 열어 주세요.')
      }
      const png=await renderConfirmationPng(Buffer.from(document.pdfBase64,'base64'))
      data={pngBase64:png.toString('base64'),filename:safeFilename(document.reference,'png')}
    } else if(action==='confirm_and_send') {
      roleCheck(staff.role,writeRoles)
      data=await confirmAndSend({id:requireId(b.reservation_id),expectedStatus:b.expected_status,
        updatedAt:b.expected_updated_at,paymentMethod:b.payment_method,staffId:staff.id})
    } else if(action==='retry_confirmation') {
      roleCheck(staff.role,writeRoles)
      data={delivery:await sendQueuedConfirmation(requireId(b.reservation_id),staff.id)}
    } else if(action==='confirmation_document') {
      roleCheck(staff.role,writeRoles)
      const id=requireId(b.reservation_id)
      const rows=await db('confirmation_deliveries?select=snapshot,pdf_base64&reservation_id=eq.'+id+'&limit=1')
      if(!rows?.length)throw new ApiError(404,'아직 발행된 확인서가 없어요.')
      data=confirmationPreview(rows[0].snapshot)
      if(rows[0].pdf_base64)data.pdfBase64=rows[0].pdf_base64
    } else if(action==='status' || action==='advance') {
      roleCheck(staff.role,writeRoles)
      const id=requireId(b.reservation_id)
      if(!allowedStatuses.has(b.status)||!allowedStatuses.has(b.expected_status))
        throw new ApiError(400,'예약 상태를 다시 확인해 주세요.')
      if(b.status==='confirmed')throw new ApiError(409,'확정 메일 미리보기에서 예약을 확정해 주세요.')
      data=await db('rpc/advance_reservation_v1',{
        method:'POST',
        body:{
          p_reservation_id:id,p_expected_status:b.expected_status,
          p_next_status:b.status,p_actor_user_id:staff.id
        }
      })
      if(!data?.ok) {
        if(data?.reason==='not_found') throw new ApiError(404,'예약을 찾을 수 없어요.')
        if(data?.reason==='stale') throw new ApiError(409,'다른 변경 사항이 있어요. 새로고침 후 다시 시도해 주세요.')
        if(data?.reason==='invalid_transition') throw new ApiError(409,'지금 상태에서는 이 작업을 진행할 수 없어요.')
        throw new ApiError(403,'예약을 변경할 권한이 없어요.')
      }
    } else if(action==='supplier') {
      roleCheck(staff.role,writeRoles)
      if(!onlyString(b.company_name,150)) throw new ApiError(400,'Enter a supplier name.')
      data=await db('vehicle_suppliers',{method:'POST',prefer:'return=representation',body:{
        company_name:onlyString(b.company_name,150),
        contact_name:onlyString(b.contact_name,120)||null,
        contact_phone:onlyString(b.contact_phone,40)||null,
        contact_email:onlyString(b.contact_email,180)||null
      }})
      await event(staff.id,null,'supplier.created')
    } else if(action==='driver') {
      roleCheck(staff.role,writeRoles)
      if(!onlyString(b.full_name,120)) throw new ApiError(400,'Enter a chauffeur name.')
      data=await db('drivers',{method:'POST',prefer:'return=representation',body:{
        full_name:onlyString(b.full_name,120),
        phone:onlyString(b.phone,40)||null,
        email:onlyString(b.email,180)||null,
        supplier_id:b.supplier_id?requireId(b.supplier_id):null
      }})
      await event(staff.id,null,'driver.created')
    } else if(action==='assignment') {
      roleCheck(staff.role,writeRoles)
      const id=requireId(b.reservation_day_id)
      if(!allowedAssignmentStatuses.has(b.status)) throw new ApiError(400,'Invalid assignment status.')
      const vehicleCost=b.vehicle_cost===''||b.vehicle_cost==null?null:safeMoney(b.vehicle_cost)
      const driverCost=b.driver_cost===''||b.driver_cost==null?null:safeMoney(b.driver_cost)
      if(vehicleCost===null && b.vehicle_cost!=='' && b.vehicle_cost!=null ||
         driverCost===null && b.driver_cost!=='' && b.driver_cost!=null)
        throw new ApiError(400,'Invalid assignment amount.')
      const payload={
        reservation_day_id:id,status:b.status,
        supplier_id:b.supplier_id?requireId(b.supplier_id):null,
        driver_id:b.driver_id?requireId(b.driver_id):null,
        vehicle_cost:vehicleCost,driver_cost:driverCost,
        vehicle_identifier:onlyString(b.vehicle_identifier,70)||null,
        updated_at:new Date().toISOString(),
        ...(b.status==='assigned'?{assigned_at:new Date().toISOString()}:{})
      }
      data=await db('assignments?on_conflict=reservation_day_id',{
        method:'POST',body:payload,prefer:'resolution=merge-duplicates,return=representation'
      })
      const days=await db('reservation_days?select=reservation_id&id=eq.'+id+'&limit=1')
      await event(staff.id,days?.[0]?.reservation_id??null,'assignment.updated',{reservation_day_id:id})
    } else if(action==='payment') {
      roleCheck(staff.role,financeRoles)
      const id=requireId(b.reservation_id)
      if(!allowedPaymentKinds.has(b.kind)||!allowedPaymentMethods.has(b.method)||!allowedPaymentStatuses.has(b.status))
        throw new ApiError(400,'Invalid payment details.')
      const amount=safeMoney(b.amount)
      if(amount===null) throw new ApiError(400,'Invalid amount.')
      data=await db('payment_records',{method:'POST',prefer:'return=representation',body:{
        reservation_id:id,kind:b.kind,method:b.method,status:b.status,amount,currency:'KRW',
        external_reference:onlyString(b.external_reference,200)||null,
        ...(b.status==='paid'?{paid_at:new Date().toISOString()}:{})
      }})
      await event(staff.id,id,'payment.recorded',{kind:b.kind,status:b.status})
    } else if(action==='payment_status') {
      roleCheck(staff.role,financeRoles)
      const id=requireId(b.payment_id)
      if(!allowedPaymentStatuses.has(b.status)) throw new ApiError(400,'Invalid payment status.')
      data=await db('payment_records?id=eq.'+id,{method:'PATCH',prefer:'return=representation',body:{
        status:b.status,updated_at:new Date().toISOString(),
        ...(b.status==='paid'?{paid_at:new Date().toISOString()}:{})
      }})
      if(!data?.length) throw new ApiError(404,'Payment not found.')
      await event(staff.id,data[0].reservation_id,'payment.status_changed',{status:b.status})
    } else {
      throw new ApiError(400,'Unknown operation.')
    }
    return res.status(200).json({ok:true,data})
  } catch(error) { return fail(res,error) }
}
