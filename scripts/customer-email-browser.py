"""Browser layout smoke test for the exact email renderer, with remote images blocked."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path('test-results/customer-locale/email')
assert len(list(root.glob('*.html')))==12
with sync_playwright() as p:
    for engine in (p.chromium,p.webkit):
        browser=engine.launch()
        for width in (320,375,680):
            page=browser.new_page(viewport={'width':width,'height':840})
            page.route('https://**/*',lambda route:route.abort())
            for source in sorted(root.glob('*.html')):
                page.goto(source.resolve().as_uri())
                count=int(source.stem.split('-')[1])
                assert page.locator('body').inner_text().count('DAY 0')==count,source.name
                assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth+2"""),(engine.name,width,source.name)
                assert page.evaluate("""() => [...document.querySelectorAll('td')].every(el => el.scrollWidth <= el.clientWidth+3)"""),(engine.name,width,source.name,'cell overflow')
                if source.stem in ('en-3-confirmed','ko-7-confirmed','en-3-declined'):
                    page.screenshot(path=str(root/(engine.name+'-'+str(width)+'-'+source.stem+'.png')),full_page=True)
            page.close()
        browser.close()
        print('PASS',engine.name,'email layouts at 320 / 375 / 680px; all 12 fixtures, remote images blocked')
