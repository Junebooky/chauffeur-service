// Secure identifiers without requiring the newer randomUUID browser API.
export function newBookingId(source = globalThis.crypto) {
  if (typeof source.randomUUID === 'function') return source.randomUUID()
  const bytes = source.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-')
}
// Include JSON body reading inside the timeout; avoid AbortSignal.timeout on old Safari.
export async function withBookingTimeout(ms, task) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try { return await task(controller.signal) }
  finally { clearTimeout(timer) }
}
export function seoulIsoDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit'
  }).formatToParts(date)
  const get = type => parts.find(part => part.type === type).value
  return [get('year'),get('month'),get('day')].join('-')
}
