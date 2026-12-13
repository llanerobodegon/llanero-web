import { createClient } from "@supabase/supabase-js"
import { getPanelStaff } from "@/lib/supabase/admin-access"

export async function GET(request: Request) {
  const staff = await getPanelStaff()
  if (!staff?.isAdmin) return Response.json({ error: "Acceso denegado" }, { status: 403 })

  const popupId = new URL(request.url).searchParams.get("popup")
  if (!popupId || popupId.length > 128) {
    return Response.json({ error: "Aviso inválido" }, { status: 400 })
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) return Response.json({ error: "Métricas no disponibles" }, { status: 503 })

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey)
  const results = await Promise.all(["view", "button_1", "button_2"].map(event =>
    supabase.from("home_popup_activity").select("event", { count: "exact", head: true })
      .eq("popup_id", popupId).eq("event", event)
  ))
  if (results.some(result => result.error)) {
    return Response.json({ error: "No se pudo cargar la actividad del aviso" }, { status: 500 })
  }
  const [views, firstButton, secondButton] = results.map(result => result.count ?? 0)
  return Response.json({ views, firstButton, secondButton }, { headers: { "Cache-Control": "no-store" } })
}
