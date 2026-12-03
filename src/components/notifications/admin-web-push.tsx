"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { adminWebPushService } from "@/src/services/admin-web-push.service"

const publicKey = process.env.NEXT_PUBLIC_ADMIN_WEB_PUSH_PUBLIC_KEY

export function AdminWebPush() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")

  useEffect(() => {
    if (!publicKey) return
    let active = true

    async function prepare() {
      const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
        || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
      const standalone = window.matchMedia("(display-mode: standalone)").matches
        || (navigator as Navigator & { standalone?: boolean }).standalone === true
      if (appleMobile && !standalone) {
        setMessage("Agrega Llanero Admin a la pantalla de inicio y ábrelo desde su ícono para activar los avisos.")
        return
      }
      if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
        setMessage("Este navegador no admite avisos de pedidos en segundo plano.")
        return
      }
      try {
        const worker = await adminWebPushService.prepare()
        const subscribed = await adminWebPushService.isEnabled(worker)
        if (!active) return
        setRegistration(worker)
        setEnabled(subscribed)
      } catch {
        if (active) setMessage("No pudimos cargar los avisos de este dispositivo.")
      }
    }

    void prepare()
    return () => { active = false }
  }, [])

  async function toggle() {
    if (!registration || !publicKey) return
    setBusy(true)
    setMessage("")
    try {
      if (enabled) {
        await adminWebPushService.disable(registration)
      } else {
        await adminWebPushService.enable(registration, publicKey)
      }
      setEnabled(!enabled)
    } catch {
      setMessage(Notification.permission === "denied"
        ? "Permite las notificaciones en los ajustes del navegador o del teléfono."
        : "No pudimos cambiar los avisos de este dispositivo. Inténtalo de nuevo.")
    } finally {
      setBusy(false)
    }
  }

  async function testNotification() {
    if (!registration) return
    if (Notification.permission !== "granted") {
      setMessage("Permite las notificaciones en los ajustes del navegador o del teléfono.")
      return
    }

    setMessage("")
    try {
      await registration.showNotification("Prueba de Llanero Admin", {
        body: "Este aviso comprueba las notificaciones de este dispositivo.",
        icon: "/llanero-logo.png",
        tag: "llanero-admin-device-test",
      })
      setMessage("Prueba solicitada. Busca «Prueba de Llanero Admin» en la barra de notificaciones.")
    } catch {
      setMessage("El navegador no pudo mostrar la prueba de notificación.")
    }
  }

  if (!publicKey) {
    return <p className="text-sm text-muted-foreground">Los avisos en segundo plano aún no están habilitados.</p>
  }
  return (
    <div className="space-y-2">
      {registration && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={toggle} disabled={busy}>
            {enabled ? "Desactivar avisos en este dispositivo" : "Activar avisos de pedidos"}
          </Button>
          {enabled && (
            <Button variant="outline" size="sm" onClick={testNotification} disabled={busy}>
              Probar aviso en este dispositivo
            </Button>
          )}
        </div>
      )}
      {!registration && !message && <p role="status" className="text-sm text-muted-foreground">Cargando…</p>}
      {message && <p aria-live="polite" className="text-sm text-muted-foreground">{message}</p>}
    </div>
  )
}
