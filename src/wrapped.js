// Year-in-review ("Wrapped") numbers, computed purely from payment history —
// the only place attendance is recorded (see attendanceStats in
// useCoffeeData.js). Nothing here touches the backend.

export const WEEKDAYS = ['ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak']
export const WEEKDAYS_SHORT = ['pon', 'uto', 'sri', 'čet', 'pet']
// "on Mondays" etc.
export const WEEKDAYS_ON = ['ponedjeljkom', 'utorkom', 'srijedom', 'četvrtkom', 'petkom']
export const MONTHS = [
  'siječanj',
  'veljača',
  'ožujak',
  'travanj',
  'svibanj',
  'lipanj',
  'srpanj',
  'kolovoz',
  'rujan',
  'listopad',
  'studeni',
  'prosinac',
]
export const MONTHS_SHORT = ['sij', 'velj', 'ožu', 'tra', 'svi', 'lip', 'srp', 'kol', 'ruj', 'lis', 'stu', 'pro']

// A small espresso is about 30 ml — close enough for a fun "litres" figure.
const ESPRESSO_LITRES = 0.03

// Croatian picks the noun form from the number's last digits:
// 1 kava, 2 kave, 5 kava, 11 kava, 21 kava, 22 kave.
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 10
  const b = Math.abs(n) % 100
  if (a === 1 && b !== 11) return one
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few
  return many
}

// "3. ožujka" from a YYYY-MM-DD key (local noon avoids TZ rollover).
export function dayMonth(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d, 12).toLocaleDateString('hr-HR', { day: 'numeric', month: 'long' })
}

// "15.5." from a YYYY-MM-DD key.
export function shortDate(key) {
  const [, m, d] = key.split('-').map(Number)
  return `${d}.${m}.`
}

// 0 = Monday … 6 = Sunday.
function weekdayOf(key) {
  const [y, m, d] = key.split('-').map(Number)
  return (new Date(y, m - 1, d, 12).getDay() + 6) % 7
}

// Years that have at least one coffee day, newest first.
export function wrappedYears(history) {
  return [...new Set(history.map((h) => Number(h.date.slice(0, 4))))].sort((a, b) => b - a)
}

// Highest entry of an { id: count } map as { id, name, count }, ties by name.
function topOf(counts, nameOf) {
  return (
    Object.entries(counts)
      .map(([id, count]) => ({ id, name: nameOf(id), count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0] ?? null
  )
}

const indexOfMax = (arr) => arr.reduce((best, v, i) => (v > arr[best] ? i : best), 0)

// Everything the Wrapped story shows, for every current user, for one year.
export function yearInReview(state, year) {
  const prefix = `${year}-`
  const days = state.history
    .filter((h) => h.date.startsWith(prefix))
    .sort((a, b) => a.date.localeCompare(b.date))
  const nameOf = (id) => state.users.find((u) => u.id === id)?.displayName ?? '—'

  const totalDays = days.length
  const totalCoffees = days.reduce((n, h) => n + h.participantIds.length, 0)
  const months = days.map((h) => Number(h.date.slice(5, 7)) - 1)
  const biggestRound = days.reduce(
    (best, h) =>
      !best || h.participantIds.length > best.count
        ? { count: h.participantIds.length, date: h.date, payer: nameOf(h.payerId) }
        : best,
    null,
  )

  const people = state.users.map((u) => personYear(u, days, nameOf))
  rankPeople(people)
  assignPersonas(people)

  return {
    year,
    // First recorded coffee of the year: counts run from here, not from 1.1.
    firstDay: days[0]?.date ?? null,
    totalDays,
    totalCoffees,
    litres: totalCoffees * ESPRESSO_LITRES,
    // The app may have started mid-year: charts only span months with data.
    firstMonth: months.length ? Math.min(...months) : 0,
    lastMonth: months.length ? Math.max(...months) : 11,
    biggestRound,
    people,
    byId: Object.fromEntries(people.map((p) => [p.id, p])),
  }
}

function personYear(user, days, nameOf) {
  const id = user.id
  let attended = 0
  let paid = 0
  let treated = 0 // coffees on rounds they paid, their own included
  let received = 0 // coffees someone else paid for
  let biggest = null
  let first = null
  let last = null
  let run = 0
  let runFrom = null
  let streak = { length: 0, from: null, to: null }
  const weekdays = [0, 0, 0, 0, 0]
  const months = Array(12).fill(0)
  const paidBy = {}
  const paidFor = {}

  for (const h of days) {
    if (!h.participantIds.includes(id)) {
      run = 0
      continue
    }
    attended++
    first ??= h.date
    last = h.date
    if (run === 0) runFrom = h.date
    run++
    if (run > streak.length) streak = { length: run, from: runFrom, to: h.date }

    const wd = weekdayOf(h.date)
    if (wd < 5) weekdays[wd]++
    months[Number(h.date.slice(5, 7)) - 1]++

    const n = h.participantIds.length
    if (h.payerId === id) {
      paid++
      treated += n
      if (!biggest || n > biggest.count) biggest = { count: n, date: h.date }
      for (const other of h.participantIds) {
        if (other !== id) paidFor[other] = (paidFor[other] || 0) + 1
      }
    } else {
      received++
      paidBy[h.payerId] = (paidBy[h.payerId] || 0) + 1
    }
  }

  const treatedOthers = treated - paid
  return {
    id,
    name: user.displayName,
    attended,
    rate: days.length ? attended / days.length : 0,
    paid,
    treated,
    treatedOthers,
    received,
    // Positive: the crew bought you more than you bought them. It mirrors how
    // the score moves, so a big plus usually means you're up next.
    balance: received - treatedOthers,
    biggest,
    first,
    last,
    streak,
    weekdays,
    favWeekday: attended ? indexOfMax(weekdays) : null,
    months,
    bestMonth: attended ? indexOfMax(months) : null,
    litres: attended * ESPRESSO_LITRES,
    benefactor: topOf(paidBy, nameOf), // paid for you most often
    favourite: topOf(paidFor, nameOf), // you paid for them most often
  }
}

// Competition ranking (1, 2, 2, 4) on attendance and on rounds paid.
function rankPeople(people) {
  for (const p of people) {
    p.attendedRank = 1 + people.filter((o) => o.attended > p.attended).length
    p.paidRank = 1 + people.filter((o) => o.paid > p.paid).length
  }
}

// Each persona goes to whoever fits it best, and nobody gets two, so the crew
// ends up with a spread of types instead of everyone being "Stup ekipe".
// `metric` picks the best fit; `eligible` stops a weak fit from winning just
// because nobody else is left.
const PERSONAS = [
  {
    key: 'pillar',
    emoji: '🏛️',
    title: 'Stup ekipe',
    text: 'Bez tebe pauza nije pauza. Dolaziš po suncu, po kiši i ponedjeljkom.',
    why: (p) => `${p.attended} ${plural(p.attended, 'dolazak', 'dolaska', 'dolazaka')} — najviše u ekipi.`,
    metric: (p) => p.attended,
    eligible: (p) => p.rate >= 0.6,
  },
  {
    key: 'patron',
    emoji: '👑',
    title: 'Mecena',
    text: 'Častiš kao da sutra ne postoji. Ekipa ti duguje — i to zna.',
    why: (p) => `Častio si drugima ${p.treatedOthers} ${plural(p.treatedOthers, 'kavu', 'kave', 'kava')}.`,
    metric: (p) => p.treatedOthers,
    eligible: (p) => p.paid >= 1,
  },
  {
    key: 'marathon',
    emoji: '🏃',
    title: 'Maratonac',
    text: 'Niz za nizom. Tvoja kondicija za kavu je zavidna.',
    why: (p) => `${p.streak.length} ${plural(p.streak.length, 'pauza', 'pauze', 'pauza')} zaredom.`,
    metric: (p) => p.streak.length,
    eligible: (p) => p.streak.length >= 5,
  },
  {
    key: 'host',
    emoji: '🎉',
    title: 'Domaćin velikih tura',
    text: 'Kad ti plaćaš, cijela ekipa je tu. Slučajnost? Ne vjerujemo.',
    why: (p) => `Najveća tura: ${p.biggest.count} ${plural(p.biggest.count, 'kava', 'kave', 'kava')}.`,
    metric: (p) => (p.biggest ? p.biggest.count * 100 + p.paid : 0),
    eligible: (p) => !!p.biggest,
  },
  {
    key: 'rare',
    emoji: '🦜',
    title: 'Rijetka ptica',
    text: 'Kad se pojaviš, to je događaj. Ekipa ti uvijek čuva mjesto.',
    why: (p) => `Bio si na ${Math.round(p.rate * 100)}% pauza — svaki dolazak se pamti.`,
    metric: (p) => 1 - p.rate,
    eligible: (p) => p.rate < 0.6,
  },
  {
    key: 'debtor',
    emoji: '🦊',
    title: 'Vješti dužnik',
    text: 'Kava teče, novčanik miruje. Ljestvica te ipak gleda.',
    why: (p) => `Primio si ${p.balance} ${plural(p.balance, 'kavu', 'kave', 'kava')} više nego što si častio.`,
    metric: (p) => p.balance,
    eligible: (p) => p.balance > 0,
  },
]

// Whoever is left gets a type from their favourite day.
const DAY_PERSONAS = [
  { emoji: '🌅', title: 'Ponedjeljkaš', text: 'Ponedjeljak bez kave? Ne s tobom. Ti spašavaš tjedan.' },
  { emoji: '🎯', title: 'Utorkaš', text: 'Utorak je tvoj tajni dan. Nitko ne zna zašto, svi poštuju.' },
  { emoji: '⛰️', title: 'Srijedaš', text: 'Sredina tjedna, vrhunac kofeina. Ti držiš tempo.' },
  { emoji: '🚀', title: 'Četvrtkaš', text: 'Četvrtak je mali petak, a ti ga slaviš kako treba.' },
  { emoji: '🥳', title: 'Petkaš', text: 'Petkom te nema tko zaustaviti. Vikend počinje uz kavu.' },
]

const GHOST = {
  key: 'ghost',
  emoji: '👻',
  title: 'Duh pauze',
  text: 'Ove godine te nismo vidjeli na kavi. Mjesto te čeka.',
  why: () => 'Nula dolazaka. Za sada.',
}

function assignPersonas(people) {
  const open = new Set(people.filter((p) => p.attended > 0).map((p) => p.id))
  for (const persona of PERSONAS) {
    const winner = people
      .filter((p) => open.has(p.id) && persona.eligible(p))
      .sort((a, b) => persona.metric(b) - persona.metric(a) || b.attended - a.attended || a.name.localeCompare(b.name))[0]
    if (!winner) continue
    winner.persona = { key: persona.key, emoji: persona.emoji, title: persona.title, text: persona.text, why: persona.why(winner) }
    open.delete(winner.id)
  }
  for (const p of people) {
    if (p.persona) continue
    if (p.attended === 0) {
      p.persona = { ...GHOST, why: GHOST.why(p) }
      continue
    }
    const day = DAY_PERSONAS[p.favWeekday ?? 0]
    const n = p.weekdays[p.favWeekday ?? 0]
    p.persona = {
      key: 'day',
      ...day,
      why: `${n} ${plural(n, 'kava', 'kave', 'kava')} ${WEEKDAYS_ON[p.favWeekday ?? 0]}.`,
    }
  }
}
