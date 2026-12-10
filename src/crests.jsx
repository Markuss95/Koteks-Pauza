import { useEffect, useState } from 'react'
import hnsLogo from './assets/hns.png'
import osijekLogo from './assets/osijek.png'
import orangeImg from './assets/orange.png'
import markoImg from './assets/marko.webp'
import ivanImg from './assets/ivan.webp'

// Clicking certain names flashes that person's picture across the screen —
// they asked for it. The click still reaches whatever control the name sits
// in, so chips and rows keep working.
const CREST_POP_EVENT = 'crest-pop'
const CREST_POP_MS = 270

// Matched against the start of the lower-cased display name, so "Branko M."
// and "Barić" both land.
const CRESTS = [
  { prefixes: ['dino'], src: hnsLogo },
  { prefixes: ['barić', 'baric', 'branko', 'vlatko'], src: osijekLogo },
  { prefixes: ['tuta'], src: orangeImg },
  { prefixes: ['marko'], src: markoImg },
  { prefixes: ['ivan'], src: ivanImg },
]

export function crestFor(name) {
  if (typeof name !== 'string') return null
  const n = name.trim().toLowerCase()
  return CRESTS.find((c) => c.prefixes.some((p) => n.startsWith(p))) ?? null
}

export function popCrest(name) {
  const crest = crestFor(name)
  if (crest) window.dispatchEvent(new CustomEvent(CREST_POP_EVENT, { detail: crest }))
}

export function CrestPop() {
  // `run` is bumped on every click so a fresh click restarts the animation
  // instead of riding out the one already playing.
  const [shown, setShown] = useState(null)

  useEffect(() => {
    let run = 0
    const onPop = (e) => setShown({ crest: e.detail, run: ++run })
    window.addEventListener(CREST_POP_EVENT, onPop)
    return () => window.removeEventListener(CREST_POP_EVENT, onPop)
  }, [])

  useEffect(() => {
    if (!shown) return undefined
    const t = setTimeout(() => setShown(null), CREST_POP_MS)
    return () => clearTimeout(t)
  }, [shown])

  if (!shown) return null
  return (
    <div className="crest-pop" aria-hidden="true">
      <img key={shown.run} className="crest-pop__logo" src={shown.crest.src} alt="" />
    </div>
  )
}

// Renders a person's name. Names with a crest are a tap target for the pop.
export function PersonName({ name }) {
  if (!crestFor(name)) return <>{name}</>
  return (
    <span className="crest-name" onClick={() => popCrest(name)}>
      {name}
    </span>
  )
}
