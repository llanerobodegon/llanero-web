"use client"

import { useSyncExternalStore } from "react"
import { getBcvRates } from "./bcv-data"

export type Rates = Awaited<ReturnType<typeof getBcvRates>>
type State = { rates: Rates | null; loading: boolean }
const initial: State = { rates: null, loading: true }
let state = initial
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | undefined
let fetching = false

function publish(next: State) {
  state = next
  listeners.forEach(listener => listener())
}

export async function refreshBcv() {
  if (fetching || document.hidden) return
  fetching = true
  try {
    if (!state.loading) publish({ ...state, loading: true })
    const rates = await getBcvRates().catch(() => null)
    if (listeners.size) publish({ rates, loading: false })
  } finally {
    fetching = false
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    void refreshBcv()
    timer = setInterval(refreshBcv, 60_000)
    document.addEventListener("visibilitychange", refreshBcv)
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refreshBcv)
      state = initial
    }
  }
}

export function useBcvRates() {
  return useSyncExternalStore(subscribe, () => state, () => initial)
}

export function useCurrentBcv() {
  return useSyncExternalStore(subscribe, () => state.rates?.current?.value ?? null, () => null)
}
