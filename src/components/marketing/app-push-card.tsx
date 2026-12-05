"use client"

import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

export function AppPushCard() {
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState("")

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending || !title.trim() || !body.trim()) return
    if (!window.confirm("¿Enviar a los clientes con notificaciones de la app activadas?")) return

    setSending(true)
    setFeedback("")
    try {
      const response = await fetch("/api/marketing/app-push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body }),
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
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "No se pudo comprobar el resultado del envío.")
    } finally {
      setSending(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notificación push</CardTitle>
        <CardDescription>Envía un mensaje a los clientes con notificaciones activadas, incluidas versiones anteriores de la app.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={send}>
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
      </CardContent>
    </Card>
  )
}
