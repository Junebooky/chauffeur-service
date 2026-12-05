import { issuedDownload } from '../server/confirmation-download.mjs'
import { fail } from '../server/chauffeur-supabase.mjs'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store, max-age=0')
 res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Content-Type-Options','nosniff')
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'Method not allowed.'})}
 try{
  const file=await issuedDownload(req.query?.token,req.query?.format)
  res.setHeader('Content-Type',file.type)
  res.setHeader('Content-Disposition','attachment; filename="'+file.filename+'"')
  res.setHeader('Content-Length',String(file.content.length))
  return res.status(200).end(file.content)
 }catch(error){return fail(res,error)}
}
