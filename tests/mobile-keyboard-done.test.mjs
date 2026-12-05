import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
const booking=readFileSync(new URL('../src/Booking.tsx',import.meta.url),'utf8')
const time=readFileSync(new URL('../src/GlassTimeInput.tsx',import.meta.url),'utf8')
test('mobile Enter dismisses plain booking fields without submitting or intercepting IME/combobox',()=>{
 assert.match(booking,/event\.key !== 'Enter' \|\| event\.defaultPrevented \|\| event\.nativeEvent\.isComposing \|\| event\.keyCode === 229/)
 assert.match(booking,/matchMedia\('\(max-width: 1023px\)'\)/)
 assert.match(booking,/input\.getAttribute\('role'\) === 'combobox'/)
 assert.match(booking,/event\.preventDefault\(\)\s+input\.blur\(\)/)
 assert.equal((booking.match(/enterKeyHint="done"/g)||[]).length,6)
})
test('mobile time commit blurs only after a valid time and preserves desktop focus',()=>{
 assert.match(time,/if \(isMobile\(\) && inputRef\.current === document\.activeElement\)/)
 assert.match(time,/committedBlur\.current = true\s+try \{ inputRef\.current\?\.blur\(\) \}/)
 assert.match(time,/if \(committedBlur\.current\) return/)
 assert.match(time,/if \(normalized\) commitTime\(normalized\)/)
 assert.match(time,/aria-label=\{t\('Done'\)\}/)
 assert.match(time,/commitTime\(option\)\s+if \(!isMobile\(\)\) inputRef\.current\?\.focus/)
})
