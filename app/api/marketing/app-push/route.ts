import { createClient } from "@supabase/supabase-js"
import { getPanelStaff } from "@/lib/supabase/admin-access"

export async function POST(request: Request) {
  const staff = await getPanelStaff()
  if (!staff?.isAdmin) return Response.json({ error: "Acceso denegado" }, { status: 403 })

  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "Formato inválido" }, { status: 415 })
  }
  const payload = await request.json().catch(() => null)
  const title = typeof payload?.title === "string" ? payload.title.trim() : ""
  const body = typeof payload?.body === "string" ? payload.body.trim() : ""
  if (!title || title.length > 80 || !body || body.length > 240) {
    return Response.json({ error: "Revisa el título y el mensaje" }, { status: 400 })
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) return Response.json({ error: "El envío push no está configurado" }, { status: 503 })

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey)
  const { data: role, error: roleError } = await supabase.from("roles").select("id").eq("name", "customer").single()
  if (roleError) return Response.json({ error: "No se pudo cargar el público" }, { status: 500 })

  const tokens = new Set<string>()
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("users").select("push_token")
      .eq("role_id", role.id).eq("app_notification", true).not("push_token", "is", null)
      .order("id").range(offset, offset + pageSize - 1)
    if (error) return Response.json({ error: "No se pudo cargar el público" }, { status: 500 })
    for (const { push_token: token } of data) {
      if (typeof token === "string" && /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/.test(token)) tokens.add(token)
    }
    if (data.length < pageSize) break
  }

  const audience = [...tokens]
  let accepted = 0
  let rejected = 0
  let unconfirmed = 0
  for (let offset = 0; offset < audience.length; offset += 100) {
    const batch = audience.slice(offset, offset + 100)
    try {
      const pushAccessToken = process.env.EXPO_ACCESS_TOKEN
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(pushAccessToken ? { Authorization: "Bearer " + pushAccessToken } : {}),
        },
        body: JSON.stringify(batch.map(to => ({ to, title, body, sound: "default", channelId: "default" }))),
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) {
        if (response.status >= 500) unconfirmed += batch.length
        else rejected += batch.length
      } else {
        const result = await response.json()
        const tickets: { status?: string }[] = Array.isArray(result.data) ? result.data : []
        for (let index = 0; index < batch.length; index++) {
          if (tickets[index]?.status === "ok") accepted++
          else if (tickets[index]?.status === "error") rejected++
          else unconfirmed++
        }
      }
    } catch {
      unconfirmed += batch.length
    }
    if (offset + 100 < audience.length) await new Promise(resolve => setTimeout(resolve, 200))
  }

  return Response.json({ recipients: audience.length, accepted, rejected, unconfirmed })
}
