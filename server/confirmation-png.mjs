// Render the issued A4 PDF itself, so PNG never recalculates a booking or its rates.
import { createRequire } from 'node:module'
import { dirname, join, sep } from 'node:path'
const require = createRequire(import.meta.url)
const LIMIT=2_800_000
let renderer
async function loadRenderer(){
 if(!renderer)renderer=(async()=>{
  const canvas=await import('@napi-rs/canvas')
  const font=require.resolve('@expo-google-fonts/noto-sans-kr/400Regular/NotoSansKR_400Regular.ttf')
  if(!canvas.GlobalFonts.registerFromPath(font,'HYSMyeongJo-Medium'))throw new Error('Confirmation Korean font unavailable')
  canvas.GlobalFonts.registerFromPath(font,'Noto Sans KR')
  const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs')
  const root=dirname(require.resolve('pdfjs-dist/package.json'))
  return {canvas,pdf,root}
 })().catch(error=>{renderer=undefined;throw error})
 return renderer
}
export async function renderConfirmationPng(bytes){
 const {canvas,pdf,root}=await loadRenderer()
 const task=pdf.getDocument({data:new Uint8Array(bytes),cMapUrl:join(root,'cmaps')+sep,cMapPacked:true,standardFontDataUrl:join(root,'standard_fonts')+sep,useSystemFonts:true,useWorkerFetch:false,isEvalSupported:false,verbosity:0})
 try{
  const document=await task.promise
  if(!document.numPages||document.numPages>40)throw new Error('Confirmation page limit exceeded')
  const first=await document.getPage(1)
  const base=first.getViewport({scale:1})
  let scale=Math.min(2,Math.sqrt(14_000_000/(base.width*base.height*document.numPages)),15800/(base.height*document.numPages))
  for(let attempt=0;attempt<4;attempt++){
   const w=Math.ceil(base.width*scale),h=Math.ceil(base.height*scale)
   const combined=canvas.createCanvas(w,h*document.numPages),ctx=combined.getContext('2d')
   ctx.fillStyle='#ffffff';ctx.fillRect(0,0,combined.width,combined.height)
   for(let i=1;i<=document.numPages;i++){
    const page=await document.getPage(i),viewport=page.getViewport({scale})
    const sheet=canvas.createCanvas(w,h),sheetCtx=sheet.getContext('2d')
    await page.render({canvas:sheet,canvasContext:sheetCtx,viewport,background:'#ffffff'}).promise
    ctx.drawImage(sheet,0,(i-1)*h)
    page.cleanup()
   }
   const result=combined.toBuffer('image/png')
   if(result.length<=LIMIT)return result
   scale*=0.78
  }
  throw new Error('Confirmation PNG size limit exceeded')
 }finally{await task.destroy()}
}
