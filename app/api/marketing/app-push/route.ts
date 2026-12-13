import { createClient } from "@supabase/supabase-js"
import { getPanelStaff } from "@/lib/supabase/admin-access"

export async function GET(request: Request) {
  const staff = await getPanelStaff()
  if (!staff?.isAdmin) return Response.json({ error: "Acceso denegado" }, { status: 403 })
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) return Response.json({ error: "Historial no disponible" }, { status: 503 })
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey)
  const campaign = new URL(request.url).searchParams.get("campaign")
  if (campaign) {
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(campaign)) {
      return Response.json({ error: "Campaña inválida" }, { status: 400 })
    }
    const { data, error, count } = await supabase.from("marketing_push_opens")
      .select("user_id,opened_at,users(first_name,last_name,email)", { count: "exact" })
      .eq("campaign_id", campaign).order("opened_at", { ascending: false }).order("user_id").limit(100)
    if (error) return Response.json({ error: "No se pudo cargar la actividad" }, { status: 500 })
    return Response.json({ opens: data, count }, { headers: { "Cache-Control": "no-store" } })
  }
  const { data, error } = await supabase.from("marketing_push_campaigns")
    .select("id,title,created_at,recipients,accepted,rejected,unconfirmed,marketing_push_opens(count)")
    .order("created_at", { ascending: false }).limit(30)
  if (error) return Response.json({ error: "No se pudo cargar el historial" }, { status: 500 })
  return Response.json({ campaigns: data }, { headers: { "Cache-Control": "no-store" } })
}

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
  if (!audience.length) return Response.json({ recipients: 0, accepted: 0, rejected: 0, unconfirmed: 0 })
  const { data: campaign, error: campaignError } = await supabase.from("marketing_push_campaigns")
    .insert({ title, body, recipients: audience.length }).select("id").single()
  if (campaignError) return Response.json({ error: "No se pudo guardar la campaña. No se realizó el envío." }, { status: 500 })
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
        body: JSON.stringify(batch.map(to => ({
          to, title, body, sound: "default", channelId: "default",
          data: { marketing_campaign_id: campaign.id },
        }))),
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

  const { error: totalsError } = await supabase.from("marketing_push_campaigns")
    .update({ accepted, rejected, unconfirmed }).eq("id", campaign.id)
  return Response.json({ recipients: audience.length, accepted, rejected, unconfirmed, totalsSaved: !totalsError })
}
