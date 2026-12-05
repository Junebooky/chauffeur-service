// Private, time-limited bearer links to a stored, issued confirmation. No public storage.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { origin } from '../src/i18n/seo.mjs'
import { db, validUuid, ApiError } from './chauffeur-supabase.mjs'
import { renderConfirmationPng } from './confirmation-png.mjs'
const lifetime=30*24*60*60
const signingKey=()=>process.env.CONFIRMATION_DOWNLOAD_SECRET || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const mac=(value,key)=>createHmac('sha256',createHmac('sha256',key).update('chauffeur-confirmation-download-v1').digest()).update(value).digest('hex')
export function confirmationLinks(id,now=Date.now()){
 const key=signingKey()
 if(!key||!validUuid(id))return null
 const value=id.toLowerCase()+'.'+(Math.floor(now/1000)+lifetime)
 const token=value+'.'+mac(value,key)
 const link=format=>origin+'/api/confirmation-download?format='+format+'&token='+encodeURIComponent(token)
 return {pdf:link('pdf'),png:link('png')}
}
export function validateDownloadToken(token,now=Date.now()){
 if(typeof token!=='string'||token.length>130)return null
 const [id,expiry,sig,...rest]=token.split('.'),key=signingKey()
 if(rest.length||!key||!validUuid(id)||!/^\d{1,12}$/.test(expiry||'')||!/^\p{ASCII_Hex_Digit}{64}$/u.test(sig||''))return null
 const exp=Number(expiry),seconds=Math.floor(now/1000)
 if(exp<=seconds||exp>seconds+lifetime)return null
 const expected=mac(id+'.'+expiry,key)
 if(!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(sig,'hex')))return null
 return id
}
export const safeFilename=(reference,format)=>String(reference||'CHAUFFEUR').replace(/[^A-Za-z0-9-]/g,'').slice(0,80)+'-Confirmation.'+format
export async function issuedDownload(token,format){
 const id=validateDownloadToken(token)
 if(!id||!['pdf','png'].includes(format))throw new ApiError(404,'This confirmation link is unavailable or expired. Please use your email attachment.')
 const rows=await db('confirmation_deliveries?select=snapshot,pdf_base64&reservation_id=eq.'+id+'&status=eq.sent&limit=1')
 if(!rows?.[0]?.pdf_base64)throw new ApiError(404,'This confirmation link is unavailable or expired. Please use your email attachment.')
 const pdf=Buffer.from(rows[0].pdf_base64,'base64')
 return {filename:safeFilename(rows[0].snapshot?.reference,format),content:format==='pdf'?pdf:await renderConfirmationPng(pdf),type:format==='pdf'?'application/pdf':'image/png'}
}
