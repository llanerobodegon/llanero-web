"use client"

import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from "react"
import { toast } from "sonner"
import { createClient } from "@/lib/supabase/client"
import { notificationsService, NotificationRow } from "@/src/services/notifications.service"

export type { NotificationRow as AppNotification }

interface NotificationsContextType {
  /** Pedidos que han llegado y siguen pendientes de revisar (los ya vistos no se listan). */
  notifications: NotificationRow[]
  unreadCount: number
  /** Quita una notificación de la lista (queda como vista para este usuario). */
  markAsRead: (id: string) => void
  /** "Limpiar": quita todas las pendientes. */
  clearAll: () => void
}

const NotificationsContext = createContext<NotificationsContextType | undefined>(undefined)

function playNotificationSound(audio: AudioContext) {
  for (const [frequency, delay, duration] of [[830, 0, 0.3], [1046, 0.15, 0.4]]) {
    const start = audio.currentTime + delay
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.connect(gain)
    gain.connect(audio.destination)
    oscillator.frequency.setValueAtTime(frequency, start)
    gain.gain.setValueAtTime(0.3, start)
    gain.gain.exponentialRampToValueAtTime(0.01, start + duration)
    oscillator.start(start)
    oscillator.stop(start + duration)
  }
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<NotificationRow[]>([])
  const refreshRef = useRef<() => void>(() => {})
  const pendingReads = useRef(new Set<string>())

  useEffect(() => {
    const supabase = createClient()
    let audio: AudioContext | undefined
    let soundPending = false
    let disposed = false
    let syncing = false
    let syncAgain = false
    let loaded = false
    const seen = new Set<string>()

    function sound() {
      if (audio?.state !== "running") {
        soundPending = true
        return
      }
      soundPending = false
      try {
        playNotificationSound(audio)
      } catch (error) {
        console.error("Could not play notification sound:", error)
      }
    }

    async function unlockSound() {
      const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Audio) return
      try {
        audio ??= new Audio()
        if (audio.state !== "running") await audio.resume()
        if (!disposed && soundPending) sound()
      } catch (error) {
        console.error("Could not enable notification sound:", error)
      }
    }

    async function refresh() {
      if (disposed) return
      if (syncing) {
        syncAgain = true
        return
      }
      syncing = true
      try {
        const data = await notificationsService.getAll()
        if (disposed) return
        const fresh = loaded ? data.filter((notice) => !notice.read && !seen.has(notice.id)) : []
        data.forEach((notice) => seen.add(notice.id))
        loaded = true
        setNotifications(data.map((notice) =>
          pendingReads.current.has(notice.id) ? { ...notice, read: true } : notice
        ))
        if (fresh.length) sound()
        fresh.forEach((notice) => toast.info(notice.title, {
          description: notice.description ?? undefined,
          duration: 8000,
        }))
      } catch (error) {
        console.error("Error fetching notifications:", error)
      } finally {
        syncing = false
        if (syncAgain && !disposed) {
          syncAgain = false
          void refresh()
        }
      }
    }

    const refreshVisible = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    refreshRef.current = refresh
    void refresh()

    const channel = supabase.channel("notifications-realtime").on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "notifications", filter: "type=eq.order_created" },
      refresh
    )
    // Resolve the browser's current session before joining the channel.
    void supabase.realtime.setAuth().then(() => {
      if (!disposed) channel.subscribe((status) => {
        if (status === "SUBSCRIBED") void refresh()
      })
    }).catch((error) => console.error("Notification connection unavailable:", error))

    const interval = window.setInterval(refreshVisible, 15000)
    document.addEventListener("visibilitychange", refreshVisible)
    window.addEventListener("focus", refreshVisible)
    window.addEventListener("online", refreshVisible)
    window.addEventListener("pointerup", unlockSound)
    window.addEventListener("keydown", unlockSound)

    return () => {
      disposed = true
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", refreshVisible)
      window.removeEventListener("focus", refreshVisible)
      window.removeEventListener("online", refreshVisible)
      window.removeEventListener("pointerup", unlockSound)
      window.removeEventListener("keydown", unlockSound)
      if (audio) void audio.close().catch(() => {})
      void supabase.removeChannel(channel)
    }
  }, [])

  const markIdsAsRead = useCallback(async (ids: string[]) => {
    if (!ids.length) return
    const selected = new Set(ids)
    ids.forEach((id) => pendingReads.current.add(id))
    setNotifications((prev) => prev.map((notice) => selected.has(notice.id) ? { ...notice, read: true } : notice))
    try {
      await notificationsService.markAllAsRead(ids)
    } catch (error) {
      console.error("Error marking notifications as read:", error)
      toast.error("No se pudieron actualizar las notificaciones")
    } finally {
      ids.forEach((id) => pendingReads.current.delete(id))
      refreshRef.current()
    }
  }, [])

  const markAsRead = useCallback((id: string) => markIdsAsRead([id]), [markIdsAsRead])
  const clearAll = useCallback(
    () => markIdsAsRead(notifications.filter((notice) => !notice.read).map((notice) => notice.id)),
    [markIdsAsRead, notifications]
  )

  // Solo las pendientes: una notificación vista o limpiada sale de la lista.
  const pending = notifications.filter((n) => !n.read)
  const unreadCount = pending.length

  return (
    <NotificationsContext.Provider value={{ notifications: pending, unreadCount, markAsRead, clearAll }}>
      {children}
    </NotificationsContext.Provider>
  )
}

export function useNotifications() {
  const context = useContext(NotificationsContext)
  if (context === undefined) {
    throw new Error("useNotifications must be used within a NotificationsProvider")
  }
  return context
}
