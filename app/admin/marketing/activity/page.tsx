import { redirect } from "next/navigation"

export default async function LegacyActivityPage({ searchParams }: {
  searchParams: Promise<{ desde?: string; hasta?: string }>
}) {
  const { desde, hasta } = await searchParams
  const query = new URLSearchParams()
  if (typeof desde === "string") query.set("desde", desde)
  if (typeof hasta === "string") query.set("hasta", hasta)
  redirect(query.size ? `/admin/app-activity?${query}` : "/admin/app-activity")
}
