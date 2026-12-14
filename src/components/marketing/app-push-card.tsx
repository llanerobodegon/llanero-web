"use client"

import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { CardContent } from "@/components/ui/card"
import { MarketingDisclosure } from "./marketing-disclosure"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

const audiences = {
  customers: "Clientes con cuenta",
  guests: "Invitados",
  all: "Clientes e invitados",
} as const
type Audience = keyof typeof audiences

type Campaign = {
  id: string
  title: string
  created_at: string
  accepted: number | null
  audience: Audience
  marketing_push_opens: { count: number }[]
  guest_marketing_push_opens: { count: number }[]
}

type PushActivity = {
  count: number
  guestCount: number
  opens: {
    user_id: string
    opened_at: string
    users: { first_name: string | null; last_name: string | null; email: string | null } | null
  }[]
}

export function AppPushCard() {
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [audience, setAudience] = useState<Audience>("customers")
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState("")
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [activity, setActivity] = useState<PushActivity | null>(null)
  const [selected, setSelected] = useState("")
  const [historyError, setHistoryError] = useState("")
  const [loadingHistory, setLoadingHistory] = useState(false)

  async function loadHistory(campaign = "") {
    setLoadingHistory(true)
    setHistoryError("")
    setSelected(campaign)
    setActivity(null)
    try {
      const url = campaign ? `/api/marketing/app-push?campaign=${encodeURIComponent(campaign)}` : "/api/marketing/app-push"
      const response = await fetch(url, { cache: "no-store" })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      if (campaign) setActivity(result)
      else setCampaigns(result.campaigns)
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "No se pudo cargar el historial.")
    } finally {
      setLoadingHistory(false)
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending || !title.trim() || !body.trim()) return
    if (!window.confirm(`¿Enviar esta campaña a «${audiences[audience]}» con notificaciones activadas?`)) return

    setSending(true)
    setFeedback("")
    try {
      const response = await fetch("/api/marketing/app-push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, audience }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "No se pudo completar el envío")
      if (result.recipients === 0) {
        setFeedback("No hay dispositivos registrados con notificaciones activadas.")
      } else {
        setFeedback(`Expo aceptó ${result.accepted} de ${result.recipients} mensajes. Rechazados: ${result.rejected}. Sin confirmar: ${result.unconfirmed}.`)
      }
      if (result.accepted > 0) {
        setTitle("")
        setBody("")
      }
      if (result.totalsSaved === false) {
        setFeedback(previous => previous + " El historial no pudo guardar los resultados de Expo.")
      }
      if (campaigns !== null && result.recipients > 0) await loadHistory()
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "No se pudo comprobar el resultado del envío.")
    } finally {
      setSending(false)
    }
  }

  return (
    <MarketingDisclosure
      title="Notificación push"
      description="Envía novedades a clientes o invitados que activaron las notificaciones."
    >
      <CardContent>
        <form className="space-y-4" onSubmit={send}>
          <div className="space-y-2">
            <Label htmlFor="app-push-audience">Público</Label>
            <select id="app-push-audience" value={audience} disabled={sending}
              className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              onChange={event => setAudience(event.target.value as Audience)}>
              {Object.entries(audiences).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="app-push-title">Título</Label>
            <Input id="app-push-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={80} required disabled={sending} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="app-push-body">Mensaje</Label>
            <Textarea id="app-push-body" value={body} onChange={event => setBody(event.target.value)} maxLength={240} required disabled={sending} />
          </div>
          <Button type="submit" disabled={sending || !title.trim() || !body.trim()}>
            {sending ? "Enviando…" : "Enviar notificación"}
          </Button>
          {feedback && <p className="text-sm text-muted-foreground" role="status">{feedback}</p>}
        </form>
        <section className="mt-6 space-y-3 border-t pt-4" aria-label="Historial de campañas">
          <Button type="button" variant="outline" disabled={loadingHistory || sending} onClick={() => loadHistory()}>
            {loadingHistory ? "Cargando…" : campaigns ? "Actualizar historial" : "Ver historial de campañas"}
          </Button>
          {historyError && <p role="alert" className="text-sm text-destructive">{historyError}</p>}
          {campaigns && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Últimas 30 campañas. La actividad de invitados se cuenta por dispositivo.</p>
              {campaigns.length === 0 && <p className="text-sm">Todavía no hay campañas registradas.</p>}
              {campaigns.map(campaign => (
                <div key={campaign.id} className="space-y-2 rounded-md border p-3">
                  <p className="font-medium">{campaign.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {new Date(campaign.created_at).toLocaleString("es-VE")} · {audiences[campaign.audience]} · {campaign.accepted === null ? "Envío sin resumen" : `${campaign.accepted} aceptados por Expo`} · {campaign.marketing_push_opens[0]?.count ?? 0} clientes y {campaign.guest_marketing_push_opens[0]?.count ?? 0} invitados tocaron el aviso
                  </p>
                  <Button type="button" size="sm" variant="outline" disabled={loadingHistory || sending} onClick={() => loadHistory(campaign.id)}>Ver actividad</Button>
                  {selected === campaign.id && activity && (
                    <div className="space-y-1 text-sm">
                      {activity.count === 0 && activity.guestCount === 0 && <p>Todavía no se han registrado toques.</p>}
                      {activity.guestCount > 0 && <p>Dispositivos invitados que abrieron el aviso: {activity.guestCount}</p>}
                      {activity.count > activity.opens.length && <p>Mostrando los {activity.opens.length} toques más recientes de {activity.count}.</p>}
                      {activity.opens.map(open => (
                        <p key={open.user_id}>
                          {[open.users?.first_name, open.users?.last_name].filter(Boolean).join(" ") || open.users?.email || "Cliente"}
                          {" · "}{new Date(open.opened_at).toLocaleString("es-VE")}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </CardContent>
    </MarketingDisclosure>
  )
}
