import { useLocale } from './i18n/provider'
import { useEffect, useRef, useState } from 'react'
import { MoveRight } from 'lucide-react'
import { trackCtaClick } from './analytics.mjs'

const preview = import.meta.env.DEV && new URLSearchParams(location.search).get('experience') === '3d'

function Arrival({ reduced }: { reduced: boolean }) {
  const scene = useRef<HTMLDivElement>(null)
  const assets = import.meta.glob<string>('./experience/arrival/*.webp', {
    eager: true, query: '?url', import: 'default',
  })
  const image = (id: string) => assets['./experience/arrival/' + id + '.webp']
  const master = image('A01') || '/media/hero/bg_005.png'
  const hotel = image('A02')
  const car = image('A03')
  const mobile = image('A04')
  const layered = Boolean(hotel && car)

  useEffect(() => {
    const root = scene.current
    const scroller = root?.closest('section')?.parentElement
    if (!root || !scroller || reduced) return
    let frame = 0
    let x = 0
    let y = 0
    const draw = () => {
      frame = 0
      const progress = Math.min(1, Math.max(0, -root.getBoundingClientRect().top / Math.max(root.clientHeight, 1)))
      root.style.setProperty('--push', String(1.04 + progress * 0.06))
      root.style.setProperty('--pan', 'translate3d(' + x + 'px,' + y + 'px,0)')
      root.style.setProperty('--near', 'translate3d(' + x * 0.55 + 'px,' + y * 0.55 + 'px,0)')
    }
    const update = () => { if (!frame) frame = requestAnimationFrame(draw) }
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || scroller.scrollTop >= root.clientHeight) return
      x = (0.5 - event.clientX / innerWidth) * Math.min(18, innerWidth * 0.024)
      y = (0.5 - event.clientY / innerHeight) * Math.min(10, innerHeight * 0.024)
      update()
    }
    update()
    scroller.addEventListener('scroll', update)
    window.addEventListener('pointermove', move)
    return () => {
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', update)
      window.removeEventListener('pointermove', move)
      for (const key of ['--push', '--pan', '--near']) root.style.removeProperty(key)
    }
  }, [reduced])

  return (
    <div ref={scene} className="hero-backdrop arrival-scene" aria-hidden="true">
      <style>{`
        .arrival-scene { container-type: size }
        .arrival-frame {
          position: absolute;
          inset: 0;
          transform: var(--pan, translateZ(0)) scale(var(--push, 1));
          transition: transform 420ms ease-out;
        }
        /* Both layers use the same 16:9 crop so the car stays aligned. */
        .arrival-canvas {
          position: absolute;
          width: max(100cqw, 177.7778cqh);
          height: max(100cqh, 56.25cqw);
          --arrival-anchor: 82%;
          left: var(--arrival-anchor);
          top: 50%;
          transform: translate(calc(-1 * var(--arrival-anchor)), -50%);
        }
        .arrival-canvas img {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .arrival-foreground {
          position: absolute;
          inset: 0;
          transform: var(--near, none);
          transition: transform 420ms ease-out;
        }
        /* Limit the composited foreground to the vehicle area. */
        .arrival-foreground img { clip-path: inset(40% 4% 14% 34%) }
        .arrival-shadow {
          position: absolute;
          left: 36%;
          top: 69%;
          width: 54%;
          height: 12%;
          transform: rotate(-7deg);
          background: radial-gradient(ellipse at center, rgb(1 3 5 / 76%) 15%, rgb(1 3 5 / 52%) 45%, transparent 74%);
          filter: blur(4px);
        }
        .arrival-shadow::before, .arrival-shadow::after {
          content: '';
          position: absolute;
          width: 15%;
          height: 28%;
          background: radial-gradient(ellipse, rgb(0 0 0 / 82%), transparent 72%);
        }
        .arrival-shadow::before { left: 38%; top: 88% }
        .arrival-shadow::after { right: 0; top: 80% }
        @media (max-aspect-ratio: 4/3) {
          .arrival-foreground { display: none }
          .arrival-canvas { --arrival-anchor: 76% }
        }
        @media (orientation: portrait) {
          .arrival-canvas.has-mobile-image { inset: 0; width: 100%; height: 100%; transform: none }
        }
        @media (prefers-reduced-motion: reduce) {
          .arrival-frame, .arrival-foreground { transition: none; transform: none }
        }
      `}</style>
      <div className="arrival-frame">
        <div className={mobile ? 'arrival-canvas has-mobile-image' : 'arrival-canvas'}>
          <picture>
            {mobile && <source media="(orientation: portrait)" srcSet={mobile} />}
            {layered && <source media="(aspect-ratio > 4/3)" srcSet={hotel} />}
            <img src={master} alt="" fetchPriority="high" />
          </picture>
          {layered && (
            <div className="arrival-foreground">
              <div className="arrival-shadow" />
              <img src={car} alt="" />
            </div>
          )}
        </div>
      </div>
      <div className="hero-backdrop-overlay" />
    </div>
  )
}

const HERO_SLIDE_COUNT = 4
const HERO_SLIDE_INTERVAL_MS = 5000

export default function Hero({
  reducedMotion,
  goTo,
}: {
  reducedMotion: boolean
  goTo?: (index: number) => void
}) {
  const { t } = useLocale()
  const [activeSlide, setActiveSlide] = useState(0)
  const [isResetting, setIsResetting] = useState(false)

  useEffect(() => {
    if (preview || reducedMotion) return
    const timer = window.setInterval(() => {
      setIsResetting(false)
      setActiveSlide((prev) => (prev >= HERO_SLIDE_COUNT ? 1 : prev + 1))
    }, HERO_SLIDE_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [reducedMotion])

  useEffect(() => {
    if (reducedMotion || activeSlide !== HERO_SLIDE_COUNT) return
    const resetTimer = window.setTimeout(() => {
      setIsResetting(true)
      setActiveSlide(0)
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsResetting(false)
        })
      })
    }, 950)
    return () => window.clearTimeout(resetTimer)
  }, [activeSlide, reducedMotion])

  return (
    <section
      id="welcome"
      className="hero-track"
      aria-label="Welcome to Chauffeur"
    >
      <div className="hero-stage">
        {preview ? <Arrival reduced={reducedMotion} /> : (
        <div className="hero-backdrop" aria-hidden="true">
          <div
            className={`hero-backdrop-track ${isResetting ? 'is-resetting' : ''}`}
            style={{
              transform: `translate3d(-${activeSlide * 100}%, 0, 0)`,
            }}
          >
            <div className="hero-backdrop-slide">
              <img
                src="/media/hero/bg_005.png"
                alt=""
                fetchPriority="high"
                className="hero-backdrop-img"
              />
            </div>
            <div className="hero-backdrop-slide">
              <img
                src="/media/hero/bg_004.png"
                alt=""
                fetchPriority="low"
                decoding="async"
                className="hero-backdrop-img"
              />
            </div>
            <div className="hero-backdrop-slide">
              <img
                src="/media/hero/bg_02.png"
                alt=""
                fetchPriority="low"
                decoding="async"
                className="hero-backdrop-img"
              />
            </div>
            <div className="hero-backdrop-slide">
              <img
                src="/media/hero/bg_003.png"
                alt=""
                fetchPriority="low"
                decoding="async"
                className="hero-backdrop-img"
              />
            </div>
            <div className="hero-backdrop-slide">
              <img
                src="/media/hero/bg_005.png"
                alt=""
                fetchPriority="low"
                decoding="async"
                className="hero-backdrop-img"
              />
            </div>
          </div>
          <div className="hero-backdrop-overlay" />
        </div>
        )}
        <div className="hero-heading">
          <h1>
            Premium
            <br />
            Chauffeur Service
          </h1>
          <p className="hero-subtitle">
            {t("A discreet, safe, and refined travel experience")}
            <br className="hero-subtitle-break" />
            {' '}{t("for business and personal occasions.")}
          </p>
          <button
            type="button"
            className="hero-book-link"
            onClick={() => {
              trackCtaClick('book_now', 'hero')
              goTo?.(3)
            }}
          >
            <span>{t("Book Now")}</span>
            <MoveRight size={18} strokeWidth={1.25} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  )
}
