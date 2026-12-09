import { getActiveStaff } from "@/lib/supabase/admin-access"
import { getAppDownloads } from "@/src/services/app-downloads.server"

export const runtime = "nodejs"
export const maxDuration = 60

export async function GET() {
  const staff = await getActiveStaff()
  if (!staff?.isAdmin) return Response.json({ error: "Acceso denegado" }, { status: 403 })

  const endDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Caracas" }).format(new Date())
  return Response.json(await getAppDownloads(endDate), { headers: { "Cache-Control": "private, no-store" } })
}
