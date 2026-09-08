import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'

// Loads the shared coffee state from the backend and exposes actions that
// mutate it server-side. The most-clicked actions update the UI optimistically
// (instantly), then reconcile with the server — so it feels snappy even when
// the backend is a network hop away. Errors are surfaced via `error`.
export function useCoffeeData() {
  const [state, setState] = useState({ users: [], participation: {}, history: [], events: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Number of mutations currently in flight. We only refetch the authoritative
  // server state once the LAST one settles — refetching after each would let an
  // earlier finisher clobber a later, still-pending change (the flicker bug when
  // toggling two people quickly). Polls are likewise skipped while > 0.
  const pending = useRef(0)

  const refresh = useCallback(async () => {
    try {
      const data = await api.state()
      // Don't overwrite local state if a mutation started while we were fetching.
      if (pending.current === 0) {
        setState(data)
        setError(null)
      }
    } catch (e) {
      if (pending.current === 0) setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  // Poll so other people's actions show up without a manual refresh (but not
  // while one of our own mutations is still settling).
  useEffect(() => {
    const t = setInterval(() => {
      if (pending.current === 0) refresh()
    }, 15000)
    return () => clearInterval(t)
  }, [refresh])

  // Run a mutation. When the last in-flight mutation finishes, reconcile with
  // the server. Overlapping clicks therefore don't fight each other.
  const run = useCallback(
    async (fn) => {
      pending.current++
      try {
        await fn()
        return true
      } catch (e) {
        setError(e.message)
        return false
      } finally {
        pending.current--
        if (pending.current === 0) refresh()
      }
    },
    [refresh],
  )

  // Optimistic mutation: apply locally right away — using the functional form so
  // it builds on the latest state (and on any other in-flight optimistic change)
  // — then run. The final refresh (when all settle) reconciles with the server.
  const optimistic = useCallback(
    (apply, fn) => {
      setState((s) => apply(s))
      return run(fn)
    },
    [run],
  )

  const actions = {
    setParticipation: (date, userId, participating) =>
      optimistic(
        (s) => applyParticipation(s, date, userId, participating),
        () => api.setParticipation(date, userId, participating),
      ),
    recordPayment: (date, payerId) =>
      optimistic(
        (s) => applyPayment(s, date, payerId),
        () => api.recordPayment(date, payerId),
      ),
    undoPayment: (date) =>
      optimistic(
        (s) => applyUndo(s, date),
        () => api.undoPayment(date),
      ),
    // Admin actions are infrequent — plain run (wait for the server) is fine.
    createUser: (payload) => run(() => api.createUser(payload)),
    updateUser: (id, payload) => run(() => api.updateUser(id, payload)),
    deleteUser: (id) => run(() => api.deleteUser(id)),
    reset: () => run(() => api.reset()),
    clearError: () => setError(null),
  }

  return { state, loading, error, refresh, ...actions }
}

// ---- Optimistic state transforms (mirror the server's logic) --------------

function applyParticipation(s, date, userId, participating) {
  const user = s.users.find((u) => u.id === userId)
  const day = { ...(s.participation[date] || {}) }
  // Mirror the server: an explicit choice that matches the user's default is
  // stored as "no override" rather than as a redundant entry.
  if (user && user.defaultParticipating === !!participating) delete day[userId]
  else day[userId] = !!participating
  const participation = { ...s.participation }
  if (Object.keys(day).length) participation[date] = day
  else delete participation[date]
  return { ...s, participation }
}

function applyPayment(s, date, payerId) {
  const participantIds = participantsFor(s, date).map((u) => u.id)
  if (!participantIds.includes(payerId)) return s
  const n = participantIds.length
  const inSet = new Set(participantIds)
  const users = s.users.map((u) => {
    if (!inSet.has(u.id)) return u
    return { ...u, score: u.id === payerId ? u.score + 1 - n : u.score + 1 }
  })
  const history = [{ date, payerId, participantIds, ts: Date.now() }, ...s.history]
  return { ...s, users, history }
}

function applyUndo(s, date) {
  const entry = s.history.find((h) => h.date === date)
  if (!entry) return s
  const n = entry.participantIds.length
  const inSet = new Set(entry.participantIds)
  const users = s.users.map((u) => {
    if (!inSet.has(u.id)) return u
    return { ...u, score: u.id === entry.payerId ? u.score - 1 + n : u.score - 1 }
  })
  return { ...s, users, history: s.history.filter((h) => h.date !== date) }
}

// ---- Pure selectors (shared with the UI) ----------------------------------

// Someone is in on a given day if that day has an explicit choice for them;
// otherwise their per-user default decides (everyone is in by default except
// the occasional drop-in, whom an admin can flip in the "Ljudi" card).
export function isParticipating(state, dateKey, user) {
  return state.participation?.[dateKey]?.[user.id] ?? user.defaultParticipating !== false
}

export function participantsFor(state, dateKey) {
  return state.users.filter((u) => isParticipating(state, dateKey, u))
}

// Highest score pays. Ties go to whoever paid least recently — and anyone who
// has never paid (no entry) sorts first. Name is only a final stable fallback.
export function payerAmong(participants, history = []) {
  if (participants.length === 0) return null
  const lastPaid = {}
  for (const h of history) {
    if (!lastPaid[h.payerId] || h.date > lastPaid[h.payerId]) lastPaid[h.payerId] = h.date
  }
  return [...participants].sort(
    (a, b) =>
      b.score - a.score ||
      (lastPaid[a.id] || '').localeCompare(lastPaid[b.id] || '') ||
      a.displayName.localeCompare(b.displayName),
  )[0]
}

export function isRecorded(state, dateKey) {
  return state.history.some((h) => h.date === dateKey)
}

// Attendance is only ever recorded on a day someone paid the bill — that's the
// only time we snapshot who was present (a payment's participantIds). So the set
// of "coffee days" is exactly state.history, and a user attended a day iff their
// id is in that day's participants. Counts are computed purely from history, so
// no backend changes are needed.
export function attendanceStats(state) {
  const totalDays = state.history.length
  return state.users
    .map((u) => {
      const attended = state.history.reduce(
        (n, h) => n + (h.participantIds.includes(u.id) ? 1 : 0),
        0,
      )
      const paid = state.history.reduce((n, h) => n + (h.payerId === u.id ? 1 : 0), 0)
      return {
        id: u.id,
        displayName: u.displayName,
        attended,
        paid,
        rate: totalDays ? attended / totalDays : 0,
      }
    })
    .sort(
      (a, b) =>
        b.attended - a.attended ||
        b.paid - a.paid ||
        a.displayName.localeCompare(b.displayName),
    )
}

// One point per coffee day (chronological), tracking how a single user's
// attendance evolves: whether they were present that day, whether they paid,
// and their running attendance rate up to and including that day. Drives the
// per-user trend chart. An optional { from, to } window (inclusive date keys)
// restricts which coffee days are considered — the running rate is then
// computed within that window. Returns [] if no coffee days fall in range.
export function attendanceSeries(state, userId, { from, to } = {}) {
  const days = state.history
    .filter((h) => (!from || h.date >= from) && (!to || h.date <= to))
    .sort((a, b) => a.date.localeCompare(b.date))
  let attended = 0
  return days.map((h, i) => {
    const present = h.participantIds.includes(userId)
    if (present) attended++
    return {
      date: h.date,
      present,
      paid: h.payerId === userId,
      rate: attended / (i + 1),
    }
  })
}
