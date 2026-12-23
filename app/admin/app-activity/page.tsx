import { redirect } from "next/navigation"
import Link from "next/link"
import { getPanelStaff } from "@/lib/supabase/admin-access"
import { AppDownloadsCard } from "@/src/components/marketing/app-downloads-card"
import { DecemberActivity } from "@/src/components/marketing/december-activity"
import { ActivityDashboard } from "@/src/components/marketing/activity-dashboard"

export const metadata = { title: "Ver actividades de la app" }

export default async function ActivityPage({ searchParams }: {
  searchParams: Promise<{ desde?: string; hasta?: string }>
}) {
  const staff = await getPanelStaff()
  if (!staff?.isAdmin) redirect("/admin")
  const { desde, hasta } = await searchParams
  const [{ data, error }, december] = await Promise.all([
    staff.supabase.rpc("app_activity_report", { p_start: desde || null, p_end: hasta || null }),
    staff.supabase.rpc("december_activity_2026"),
  ])
  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-semibold">Ver actividades de la app</h1>
        <p className="text-sm text-muted-foreground">Tienda móvil · Hora de Venezuela · Semana de lunes a domingo</p>
      </div>
      <AppDownloadsCard />
      <DecemberActivity data={december.error ? null : december.data} />
      {error || !data ? (
        <div role="alert" className="space-y-3 rounded-xl border p-5">
          <p>{error?.message === "Rango inválido" ? "Elige un intervalo dentro de los últimos 90 días." :
            "No pudimos consultar la actividad. Comprueba la conexión y la configuración de estadísticas."}</p>
          <Link className="underline" href="/admin/app-activity">Consultar los últimos 7 días</Link>
        </div>
      ) : <ActivityDashboard data={data} key={data.start + data.end} />}
    </div>
  )
}
