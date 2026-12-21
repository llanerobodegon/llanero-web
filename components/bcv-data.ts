"use server"

const caracas = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Caracas" })

async function readRate(path: "" | "/ultimo") {
  try {
    const res = await fetch("https://ve.dolarapi.com/v1/dolares/oficial" + path, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return null
    const { promedio, fechaActualizacion } = await res.json()
    if (typeof promedio !== "number" || !Number.isFinite(promedio) || promedio <= 0 ||
        typeof fechaActualizacion !== "string") return null
    return { value: promedio, day: caracas.format(new Date(fechaActualizacion)) }
  } catch {
    return null
  }
}

export async function getBcvRates() {
  const [official, latest] = await Promise.all([readRate(""), readRate("/ultimo")])
  const today = caracas.format(new Date())
  const current = official && official.day <= today ? official : null
  const upcoming = latest && latest.day > today ? latest : null
  const weekend = [0, 6].includes(new Date(today).getUTCDay())
  const applied = current?.day === today ? current :
    latest?.day === today ? latest : upcoming && (weekend || current) ? upcoming : current
  return { current, upcoming, applied, available: !!latest }
}
