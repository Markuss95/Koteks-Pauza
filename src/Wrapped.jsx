import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { crestFor, PersonName } from './crests.jsx'
import { cetNow } from './time.js'
import {
  yearInReview,
  wrappedYears,
  plural,
  dayMonth,
  shortDate,
  WEEKDAYS,
  WEEKDAYS_SHORT,
  MONTHS,
  MONTHS_SHORT,
} from './wrapped.js'
import './wrapped.css'

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const pct = (rate) => Math.round(rate * 100)
const litres = (l) => l.toLocaleString('hr-HR', { maximumFractionDigits: 1 })

// ---- Entry card -------------------------------------------------------------

// Wrapped is a December treat: from this day on (CET) the card is gone, even
// for pages left open. Move the date forward to bring it back next year.
const WRAPPED_HIDDEN_FROM = '2026-12-31'

// The admin can play anyone's story; everyone else gets just their own. Ranks
// and personas are still worked out across the whole crew either way.
export function WrappedCard({ data, viewerId, isAdmin }) {
  const { state } = data
  const today = cetNow().dateKey
  const years = useMemo(() => wrappedYears(state.history), [state.history])
  const thisYear = Number(today.slice(0, 4))
  const [pickedYear, setPickedYear] = useState(null)
  const year = pickedYear ?? (years.includes(thisYear) ? thisYear : years[0])
  const review = useMemo(() => (year ? yearInReview(state, year) : null), [state, year])
  const [openId, setOpenId] = useState(null)

  if (!review || today >= WRAPPED_HIDDEN_FROM) return null

  const people = isAdmin ? review.people : review.people.filter((p) => p.id === viewerId)
  if (people.length === 0) return null
  const open = people.find((p) => p.id === openId) ?? null
  const nextOf = (id) => people[(people.findIndex((p) => p.id === id) + 1) % people.length]

  return (
    <section className="card wrapped-entry">
      <div className="wrapped-entry__glow" aria-hidden="true" />
      <div className="card__head">
        <h2>Wrapped {year} ✨</h2>
        {isAdmin && <span className="muted">svi članovi</span>}
      </div>
      <p className="wrapped-entry__lead">
        {isAdmin
          ? 'Godina na kavi za svakog člana ekipe. Odaberi osobu i pusti priču.'
          : 'Tvoja godina na kavi je spremna. Pusti priču!'}
      </p>

      {years.length > 1 && (
        <div className="wrapped-entry__years">
          {years.map((y) => (
            <button
              key={y}
              type="button"
              className={`wrapped-year ${y === year ? 'is-on' : ''}`}
              onClick={() => setPickedYear(y)}
              aria-pressed={y === year}
            >
              {y}
            </button>
          ))}
        </div>
      )}

      <ul className={`wrapped-entry__grid ${isAdmin ? '' : 'wrapped-entry__grid--solo'}`}>
        {people.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              className={`wrapped-tile wrapped-tile--${i % 6}`}
              onClick={() => setOpenId(p.id)}
            >
              <Avatar name={p.name} />
              <span className="wrapped-tile__name">{p.name}</span>
              <span className="wrapped-tile__meta">
                {p.attended} {plural(p.attended, 'kava', 'kave', 'kava')} · {p.paid}{' '}
                {plural(p.paid, 'tura', 'ture', 'tura')}
              </span>
              <span className="wrapped-tile__play" aria-hidden="true">
                ▶
              </span>
            </button>
          </li>
        ))}
      </ul>

      {open &&
        createPortal(
          <WrappedStory
            key={`${year}-${open.id}`}
            review={review}
            person={open}
            next={isAdmin && people.length > 1 ? nextOf(open.id) : null}
            onNext={setOpenId}
            onClose={() => setOpenId(null)}
          />,
          document.body,
        )}
    </section>
  )
}

function Avatar({ name, size = 'md' }) {
  const crest = crestFor(name)
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  return (
    <span className={`wr-avatar wr-avatar--${size} ${crest ? 'wr-avatar--crest' : ''}`} aria-hidden="true">
      {crest ? <img src={crest.src} alt="" /> : initials}
    </span>
  )
}

// ---- Story player ------------------------------------------------------------

// Full-screen, Instagram-story style: segments fill along the top and advance
// on their own. Tap the left third to go back, anywhere else to go forward,
// hold to pause. Arrow keys, space and Escape work too.
function WrappedStory({ review, person, next, onNext, onClose }) {
  const [index, setIndex] = useState(0)
  const [run, setRun] = useState(0) // bumped on every move so the slide replays
  const [paused, setPaused] = useState(false)
  const [hidden, setHidden] = useState(() => document.hidden)
  const dialogRef = useRef(null)
  const hold = useRef({ down: false, held: false, timer: null })

  const restart = useCallback(() => {
    setIndex(0)
    setRun((r) => r + 1)
    setPaused(false)
  }, [])

  const slides = useMemo(
    () => buildSlides(person, review, { restart, next, onNext }),
    [person, review, restart, next, onNext],
  )
  const i = Math.min(index, slides.length - 1)
  const slide = slides[i]

  const go = useCallback(
    (to) => {
      if (to > slides.length - 1) return
      setIndex(Math.max(0, to))
      setRun((r) => r + 1)
      setPaused(false)
    },
    [slides.length],
  )

  // Keyboard, scroll lock, focus in and back out.
  useEffect(() => {
    const returnTo = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()
    const onVisibility = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.body.style.overflow = overflow
      document.removeEventListener('visibilitychange', onVisibility)
      clearTimeout(hold.current.timer)
      returnTo?.focus?.()
    }
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') go(i + 1)
      else if (e.key === 'ArrowLeft') go(i - 1)
      else if (e.key === ' ' && !e.target.closest?.('button')) {
        e.preventDefault()
        setPaused((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, i, onClose])

  const interactive = (el) => !!el.closest('button, a, input, .crest-name')

  const onPointerDown = (e) => {
    if (e.button !== 0 || interactive(e.target)) return
    const h = hold.current
    h.down = true
    h.held = false
    h.timer = setTimeout(() => {
      h.held = true
      setPaused(true)
    }, 220)
  }
  const onPointerUp = (e) => {
    const h = hold.current
    if (!h.down) return
    h.down = false
    clearTimeout(h.timer)
    if (h.held) {
      setPaused(false)
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    go((e.clientX - rect.left) / rect.width < 0.3 ? i - 1 : i + 1)
  }
  const onPointerCancel = () => {
    const h = hold.current
    if (!h.down) return
    h.down = false
    clearTimeout(h.timer)
    if (h.held) setPaused(false)
  }

  const stopped = paused || hidden

  return (
    <div
      className="wr"
      role="dialog"
      aria-modal="true"
      aria-label={`Wrapped ${review.year} — ${person.name}`}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="wr-frame">
        <button
          type="button"
          className="wr-nav wr-nav--prev"
          onClick={() => go(i - 1)}
          disabled={i === 0}
          aria-label="Prethodno"
        >
          ‹
        </button>

        <div
          ref={dialogRef}
          tabIndex={-1}
          className="wr-stage"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onPointerLeave={onPointerCancel}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div
            key={`${slide.key}-${run}`}
            className={`wr-slide wr-theme--${slide.theme} ${slide.center ? 'wr-slide--center' : ''}`}
          >
            <Beans seed={i + 1} />
            <div className="wr-slide__body">{slide.render()}</div>
          </div>

          <div className="wr-chrome">
            <div className="wr-progress">
              {slides.map((s, k) => {
                const active = k === i && s.ms > 0
                const done = k < i || (k === i && !s.ms)
                return (
                  <span key={s.key} className="wr-progress__seg">
                    <span
                      key={active ? `run-${run}` : 'still'}
                      className={`wr-progress__fill ${done ? 'is-done' : ''} ${active ? 'is-active' : ''}`}
                      style={
                        active
                          ? {
                              animationDuration: `${s.ms}ms`,
                              animationPlayState: stopped ? 'paused' : 'running',
                            }
                          : undefined
                      }
                      onAnimationEnd={active ? () => go(i + 1) : undefined}
                    />
                  </span>
                )
              })}
            </div>
            <div className="wr-head">
              <Avatar name={person.name} size="sm" />
              <span className="wr-head__who">
                <strong>{person.name}</strong>
                <span>Wrapped {review.year}</span>
              </span>
              {slide.ms > 0 && (
                <button
                  type="button"
                  className="wr-icon"
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? 'Nastavi' : 'Pauziraj'}
                  title={paused ? 'Nastavi (razmaknica)' : 'Pauziraj (razmaknica)'}
                >
                  {paused ? '▶' : '❚❚'}
                </button>
              )}
              <button type="button" className="wr-icon" onClick={onClose} aria-label="Zatvori" title="Zatvori (Esc)">
                ✕
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="wr-nav wr-nav--next"
          onClick={() => go(i + 1)}
          disabled={i === slides.length - 1}
          aria-label="Sljedeće"
        >
          ›
        </button>
      </div>
    </div>
  )
}

// ---- Slides ------------------------------------------------------------------

// `ms` is how long a slide stays up; 0 means it waits (the last one).
function buildSlides(p, r, ctx) {
  const y = r.year
  const slides = [{ key: 'intro', theme: 'intro', ms: 5200, center: true, render: () => <IntroSlide p={p} year={y} /> }]

  if (p.attended === 0) {
    slides.push({ key: 'ghost', theme: 'ghost', ms: 6500, center: true, render: () => <GhostSlide year={y} /> })
  } else {
    slides.push(
      { key: 'attended', theme: 'caramel', ms: 7000, render: () => <AttendedSlide p={p} r={r} /> },
      { key: 'paid', theme: 'cherry', ms: 7000, render: () => <PaidSlide p={p} /> },
      { key: 'balance', theme: 'pistachio', ms: 8000, render: () => <BalanceSlide p={p} /> },
      { key: 'weekday', theme: 'latte', ms: 7000, render: () => <WeekdaySlide p={p} /> },
    )
    if (r.lastMonth > r.firstMonth) {
      slides.push({ key: 'months', theme: 'night', ms: 7000, render: () => <MonthsSlide p={p} r={r} /> })
    }
    slides.push({ key: 'streak', theme: 'fire', ms: 6500, center: true, render: () => <StreakSlide p={p} /> })
    if (p.benefactor || p.favourite) {
      slides.push({ key: 'bonds', theme: 'violet', ms: 7000, render: () => <BondsSlide p={p} /> })
    }
    if (r.people.length > 1) {
      slides.push({ key: 'rank', theme: 'teal', ms: 8000, render: () => <RankSlide p={p} r={r} /> })
    }
  }

  slides.push({ key: 'crew', theme: 'gold', ms: 7500, render: () => <CrewSlide r={r} /> })
  if (p.attended > 0) {
    slides.push({ key: 'persona', theme: 'holo', ms: 8000, center: true, render: () => <PersonaSlide p={p} /> })
  }
  slides.push({ key: 'outro', theme: 'espresso', ms: 0, center: true, render: () => <OutroSlide p={p} r={r} {...ctx} /> })
  return slides
}

// Staggered entrance: children rise in after `d` ms.
function In({ d = 0, className = '', children }) {
  return (
    <div className={`wr-in ${className}`} style={{ '--d': `${d}ms` }}>
      {children}
    </div>
  )
}

function CountUp({ to, delay = 350, ms = 1300, decimals = 0 }) {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? to : 0))
  useEffect(() => {
    if (prefersReducedMotion()) {
      setValue(to)
      return undefined
    }
    let raf
    let start
    const step = (t) => {
      start ??= t
      const k = Math.min(1, (t - start) / ms)
      setValue(to * (1 - (1 - k) ** 3))
      if (k < 1) raf = requestAnimationFrame(step)
    }
    const timer = setTimeout(() => {
      raf = requestAnimationFrame(step)
    }, delay)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
    }
  }, [to, delay, ms])
  return (
    <>
      {value.toLocaleString('hr-HR', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
    </>
  )
}

function IntroSlide({ p, year }) {
  return (
    <>
      <In d={80}>
        <span className="wr-kicker">Koteks Pauza</span>
      </In>
      <In d={220}>
        <h1 className="wr-title">
          Wrapped
          <span className="wr-title__year">{year}</span>
        </h1>
      </In>
      <In d={600} className="wr-cup-wrap">
        <Cup />
      </In>
      <In d={1000}>
        <p className="wr-lead">
          <strong>{p.name}</strong>, ovo je tvoja godina na kavi.
        </p>
      </In>
      <In d={1700}>
        <p className="wr-hint">Klikni ili dodirni za dalje →</p>
      </In>
    </>
  )
}

function GhostSlide({ year }) {
  return (
    <>
      <In d={100}>
        <span className="wr-emoji wr-emoji--float">👻</span>
      </In>
      <In d={350}>
        <span className="wr-kicker">U {year}.</span>
      </In>
      <In d={500}>
        <h2 className="wr-persona">te nismo vidjeli na kavi.</h2>
      </In>
      <In d={1100}>
        <p className="wr-lead">Pauza te čeka. {year + 1}. je nova prilika.</p>
      </In>
    </>
  )
}

function rateQuip(rate) {
  if (rate >= 0.95) return 'Praktički živiš na pauzi. ☕'
  if (rate >= 0.8) return 'Pouzdan kao aparat za espresso.'
  if (rate >= 0.6) return 'Solidno. Pauza te voli.'
  if (rate >= 0.35) return 'Dođeš kad stigneš. Poštujemo.'
  return 'Rijetko, ali kvalitetno. 🦜'
}

function AttendedSlide({ p, r }) {
  return (
    <>
      <In d={0}>
        <span className="wr-kicker">U {r.year}. si s ekipom popio</span>
      </In>
      <In d={150}>
        <div className="wr-big">
          <CountUp to={p.attended} />
        </div>
      </In>
      <In d={300}>
        <div className="wr-unit">{plural(p.attended, 'kavu', 'kave', 'kava')}</div>
      </In>
      <In d={1100}>
        <p className="wr-lead">
          {/* No closing full stop: the date already ends in one. */}
          To je <strong>{pct(p.rate)}%</strong> od {r.totalDays}{' '}
          {plural(r.totalDays, 'pauze', 'pauze', 'pauza')} od prve kave {shortDate(r.firstDay)}
        </p>
      </In>
      <In d={1600}>
        <p className="wr-quip">{rateQuip(p.rate)}</p>
      </In>
      <In d={2200}>
        <p className="wr-foot">
          ≈ {litres(p.litres)} L espressa
          {/* Only worth a mention when it isn't the crew's first coffee too. */}
          {p.first !== r.firstDay && ` · tvoja prva kava ${shortDate(p.first)}`}
        </p>
      </In>
    </>
  )
}

function PaidSlide({ p }) {
  if (p.paid === 0) {
    return (
      <>
        <In d={0}>
          <span className="wr-kicker">Ture koje si platio</span>
        </In>
        <In d={150}>
          <div className="wr-big">0</div>
        </In>
        <In d={900}>
          <p className="wr-lead">Ni jednu. Baš ni jednu. 🕵️</p>
        </In>
        <In d={1500}>
          <p className="wr-quip">Ljestvica pamti — tvoj red dolazi.</p>
        </In>
      </>
    )
  }
  return (
    <>
      <In d={0}>
        <span className="wr-kicker">Platio si</span>
      </In>
      <In d={150}>
        <div className="wr-big">
          <CountUp to={p.paid} />
        </div>
      </In>
      <In d={300}>
        <div className="wr-unit">{plural(p.paid, 'turu', 'ture', 'tura')}</div>
      </In>
      <In d={1100}>
        <p className="wr-lead">
          Na tvoj račun: <strong>{p.treated}</strong> {plural(p.treated, 'kava', 'kave', 'kava')}.
        </p>
      </In>
      {p.biggest && (
        <In d={1500}>
          <div className="wr-stat">
            <span className="wr-stat__label">Najveća tura</span>
            <span className="wr-stat__value">
              {p.biggest.count} {plural(p.biggest.count, 'kava', 'kave', 'kava')}
            </span>
            <span className="wr-stat__sub">{dayMonth(p.biggest.date)}</span>
          </div>
        </In>
      )}
      <In d={2100}>
        <p className="wr-quip">
          {p.paidRank === 1 ? 'Najviše tura u ekipi. Respect. 🫡' : 'Hvala ti u ime svih žednih. 🙏'}
        </p>
      </In>
    </>
  )
}

function BalanceSlide({ p }) {
  const b = p.balance
  const verdict =
    b > 2
      ? 'Kava ti teče, novčanik miruje. 🦊'
      : b < -2
        ? 'Velikodušnost razine: mecena. 👑'
        : 'Savršena ravnoteža. Kao dobar espresso. ⚖️'
  return (
    <>
      <In d={0}>
        <span className="wr-kicker">Kavska bilanca</span>
      </In>
      <div className="wr-versus">
        <In d={200} className="wr-versus__side">
          <span className="wr-versus__label">Častili su tebe</span>
          <span className="wr-versus__n">
            <CountUp to={p.received} delay={450} />
          </span>
          <span className="wr-versus__unit">{plural(p.received, 'kava', 'kave', 'kava')}</span>
        </In>
        <In d={450} className="wr-versus__vs">
          vs
        </In>
        <In d={650} className="wr-versus__side">
          <span className="wr-versus__label">Častio si ti</span>
          <span className="wr-versus__n">
            <CountUp to={p.treatedOthers} delay={900} />
          </span>
          <span className="wr-versus__unit">{plural(p.treatedOthers, 'kava', 'kave', 'kava')}</span>
        </In>
      </div>
      <In d={1600} className="wr-balance">
        <span className="wr-balance__n">
          {b > 0 ? '+' : b < 0 ? '−' : '±'}
          {Math.abs(b)}
        </span>
        <span className="wr-balance__label">
          {b > 0 ? 'u tvoju korist' : b < 0 ? 'u korist ekipe' : 'ni kave duga'}
        </span>
      </In>
      <In d={2100}>
        <p className="wr-quip">{verdict}</p>
      </In>
      <In d={2600}>
        <p className="wr-foot">Bilanca prati ljestvicu: tko je u plusu, uskoro plaća.</p>
      </In>
    </>
  )
}

const DAY_QUIPS = [
  'Najbolji lijek za ponedjeljak. ☀️',
  'Utorak? Neobično, ali poštujemo. 🎯',
  'Sredina tjedna, vrhunac kofeina. ⛰️',
  'Četvrtak je mali petak. 🚀',
  'Petak se slavi uz kavu. 🥳',
]

function WeekdaySlide({ p }) {
  const fav = p.favWeekday ?? 0
  return (
    <>
      <In d={0}>
        <span className="wr-kicker">Tvoj dan za kavu je</span>
      </In>
      <In d={200}>
        <div className="wr-word">{WEEKDAYS[fav]}</div>
      </In>
      <In d={500}>
        <Bars values={p.weekdays} labels={WEEKDAYS_SHORT} highlight={fav} delay={700} />
      </In>
      <In d={1700}>
        <p className="wr-quip">{DAY_QUIPS[fav]}</p>
      </In>
    </>
  )
}

function MonthsSlide({ p, r }) {
  const best = p.bestMonth ?? r.firstMonth
  const values = p.months.slice(r.firstMonth, r.lastMonth + 1)
  const labels = MONTHS_SHORT.slice(r.firstMonth, r.lastMonth + 1)
  const n = p.months[best]
  return (
    <>
      <In d={0}>
        <span className="wr-kicker">Najjači mjesec</span>
      </In>
      <In d={200}>
        <div className="wr-word">{MONTHS[best]}</div>
      </In>
      <In d={500}>
        <Bars values={values} labels={labels} highlight={best - r.firstMonth} delay={700} />
      </In>
      <In d={1700}>
        <p className="wr-lead">
          <strong>{n}</strong> {plural(n, 'kava', 'kave', 'kava')} u jednom mjesecu.
        </p>
      </In>
    </>
  )
}

function Bars({ values, labels, highlight, delay = 600 }) {
  const max = Math.max(1, ...values)
  return (
    <div className="wr-bars" style={{ '--cols': values.length }}>
      {values.map((v, k) => (
        <div key={k} className={`wr-bars__col ${k === highlight ? 'is-top' : ''}`}>
          <span className="wr-bars__n">{v}</span>
          <span className="wr-bars__track">
            <span
              className="wr-bars__fill"
              style={{ height: `${Math.max(v ? 6 : 0, (v / max) * 100)}%`, '--d': `${delay + k * 70}ms` }}
            />
          </span>
          <span className="wr-bars__label">{labels[k]}</span>
        </div>
      ))}
    </div>
  )
}

function streakQuip(n) {
  if (n >= 20) return 'Neuništiv. 🔥'
  if (n >= 10) return 'Ozbiljan ritam.'
  if (n >= 5) return 'Lijep mali niz.'
  return 'Svaki niz negdje počinje.'
}

function StreakSlide({ p }) {
  const { length, from, to } = p.streak
  return (
    <>
      <In d={0}>
        <span className="wr-kicker">Najduži niz</span>
      </In>
      <In d={150}>
        <span className="wr-emoji wr-emoji--flame">🔥</span>
      </In>
      <In d={350}>
        <div className="wr-big">
          <CountUp to={length} delay={500} />
        </div>
      </In>
      <In d={500}>
        <div className="wr-unit">{plural(length, 'pauza', 'pauze', 'pauza')} zaredom</div>
      </In>
      <In d={1300}>
        <p className="wr-lead">
          {length > 1 ? `od ${dayMonth(from)} do ${dayMonth(to)}` : dayMonth(from)}
        </p>
      </In>
      <In d={1800}>
        <p className="wr-quip">{streakQuip(length)}</p>
      </In>
    </>
  )
}

function BondsSlide({ p }) {
  return (
    <>
      <In d={0}>
        <span className="wr-kicker">Kavske veze</span>
      </In>
      {p.benefactor && (
        <In d={250}>
          <Bond label="Najčešće te častio" person={p.benefactor} />
        </In>
      )}
      {p.favourite && (
        <In d={900}>
          <Bond label="Ti si najčešće častio" person={p.favourite} />
        </In>
      )}
      <In d={1600}>
        <p className="wr-quip">Prijateljstvo se mjeri u espressima. ☕</p>
      </In>
    </>
  )
}

function Bond({ label, person }) {
  return (
    <div className="wr-bond">
      <Avatar name={person.name} size="lg" />
      <div className="wr-bond__text">
        <span className="wr-bond__label">{label}</span>
        <span className="wr-bond__name">
          <PersonName name={person.name} />
        </span>
      </div>
      <span className="wr-bond__count">{person.count}×</span>
    </div>
  )
}

function RankSlide({ p, r }) {
  const sorted = [...r.people].sort((a, b) => b.attended - a.attended || a.name.localeCompare(b.name))
  let shown = sorted.slice(0, 8)
  if (!shown.includes(p)) shown = [...sorted.slice(0, 7), p]
  const max = Math.max(1, sorted[0].attended)
  return (
    <>
      <In d={0}>
        <span className="wr-kicker">U ekipi si</span>
      </In>
      <In d={150} className="wr-rank-head">
        <span className="wr-big wr-big--rank">#{p.attendedRank}</span>
        <span className="wr-unit">
          po dolascima
          <span className="wr-rank-head__sub">#{p.paidRank} po turama</span>
        </span>
      </In>
      <ol className="wr-rank">
        {shown.map((o, k) => (
          <li
            key={o.id}
            className={`wr-rank__row wr-in ${o.id === p.id ? 'is-me' : ''}`}
            style={{ '--d': `${600 + k * 90}ms` }}
          >
            <span className="wr-rank__pos">{o.attendedRank}</span>
            <span className="wr-rank__name">{o.name}</span>
            <span className="wr-rank__bar">
              <span style={{ width: `${(o.attended / max) * 100}%` }} />
            </span>
            <span className="wr-rank__n">{o.attended}</span>
          </li>
        ))}
      </ol>
    </>
  )
}

function CrewSlide({ r }) {
  const b = r.biggestRound
  return (
    <>
      <In d={0}>
        <span className="wr-kicker">A cijela ekipa je u {r.year}. popila</span>
      </In>
      <In d={150}>
        <div className="wr-big">
          <CountUp to={r.totalCoffees} ms={1600} />
        </div>
      </In>
      <In d={300}>
        <div className="wr-unit">{plural(r.totalCoffees, 'kavu', 'kave', 'kava')}</div>
      </In>
      <In d={1200} className="wr-chips">
        <span className="wr-chip">
          {r.totalDays} {plural(r.totalDays, 'pauza', 'pauze', 'pauza')} od prve kave{' '}
          {shortDate(r.firstDay)}
        </span>
        <span className="wr-chip">≈ {litres(r.litres)} L espressa</span>
      </In>
      {b && (
        <In d={1800}>
          <div className="wr-stat">
            <span className="wr-stat__label">Tura godine</span>
            <span className="wr-stat__value">
              {b.count} {plural(b.count, 'kava', 'kave', 'kava')}
            </span>
            <span className="wr-stat__sub">
              častio <PersonName name={b.payer} />, {dayMonth(b.date)}
            </span>
          </div>
        </In>
      )}
    </>
  )
}

function PersonaSlide({ p }) {
  const { emoji, title, text, why } = p.persona
  return (
    <>
      <In d={0}>
        <span className="wr-kicker">Tvoj kavski tip je</span>
      </In>
      <In d={300}>
        <span className="wr-emoji wr-emoji--pop">{emoji}</span>
      </In>
      <In d={800}>
        <h2 className="wr-persona">{title}</h2>
      </In>
      <In d={1300}>
        <p className="wr-lead">{text}</p>
      </In>
      <In d={1900}>
        <p className="wr-quip">{why}</p>
      </In>
    </>
  )
}

function OutroSlide({ p, r, restart, next, onNext }) {
  const fav = p.favWeekday
  const cells = [
    ['Kave', p.attended],
    ['Ture', p.paid],
    ['Častio', p.treatedOthers],
    ['Najduži niz', p.streak.length],
    ['Dolasci', `${pct(p.rate)}%`],
    ['Dan', fav == null ? '—' : WEEKDAYS_SHORT[fav]],
  ]
  return (
    <>
      <In d={0} className="wr-poster">
        <div className="wr-poster__head">
          <Avatar name={p.name} size="lg" />
          <div>
            <span className="wr-poster__eyebrow">Koteks Pauza · Wrapped {r.year}</span>
            <strong className="wr-poster__name">{p.name}</strong>
          </div>
        </div>
        <div className="wr-poster__persona">
          <span>{p.persona.emoji}</span> {p.persona.title}
        </div>
        <dl className="wr-poster__grid">
          {cells.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="wr-poster__thanks">
          Hvala na svakoj kavi. Vidimo se u {r.year + 1}. ☕
        </p>
      </In>
      <In d={500} className="wr-actions">
        <button type="button" className="wr-btn" onClick={restart}>
          ↺ Ispočetka
        </button>
        {next && (
          <button type="button" className="wr-btn wr-btn--primary" onClick={() => onNext(next.id)}>
            Sljedeći: {next.name} →
          </button>
        )}
      </In>
    </>
  )
}

// ---- Decoration --------------------------------------------------------------

// A few coffee beans drifting behind each slide; positions are seeded so a
// slide looks the same every time it's shown.
function Beans({ seed }) {
  const beans = useMemo(() => {
    let x = seed * 7919
    const rnd = () => {
      x = (x * 9301 + 49297) % 233280
      return x / 233280
    }
    return Array.from({ length: 7 }, () => ({
      left: rnd() * 100,
      top: rnd() * 100,
      size: 16 + rnd() * 34,
      rot: Math.round(rnd() * 360),
      delay: -rnd() * 10,
      dur: 8 + rnd() * 8,
    }))
  }, [seed])
  return (
    <div className="wr-beans" aria-hidden="true">
      {beans.map((b, k) => (
        <svg
          key={k}
          className="wr-bean"
          viewBox="0 0 40 56"
          style={{
            left: `${b.left}%`,
            top: `${b.top}%`,
            width: b.size,
            '--rot': `${b.rot}deg`,
            animationDelay: `${b.delay}s`,
            animationDuration: `${b.dur}s`,
          }}
        >
          <ellipse cx="20" cy="28" rx="17" ry="25" />
          <path d="M20 5 C 9 20, 31 36, 20 51" />
        </svg>
      ))}
    </div>
  )
}

function Cup() {
  return (
    <svg className="wr-cup" viewBox="0 0 140 130" aria-hidden="true">
      <g className="wr-cup__steam">
        <path d="M52 44 c-8 -9 8 -15 0 -26" />
        <path d="M70 40 c-8 -9 8 -15 0 -26" />
        <path d="M88 44 c-8 -9 8 -15 0 -26" />
      </g>
      <path className="wr-cup__body" d="M30 56 h80 v18 a34 34 0 0 1 -34 34 h-12 a34 34 0 0 1 -34 -34 z" />
      <path className="wr-cup__handle" d="M110 64 h6 a13 13 0 0 1 0 26 h-10" />
      <ellipse className="wr-cup__saucer" cx="70" cy="116" rx="52" ry="7" />
      <ellipse className="wr-cup__crema" cx="70" cy="57" rx="38" ry="5" />
    </svg>
  )
}
