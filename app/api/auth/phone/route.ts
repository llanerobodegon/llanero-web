import { randomUUID } from "node:crypto"
import { createClient as createServiceClient } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { internalSellerEmail, normalizeSellerPhone } from "@/lib/supabase/seller-login"

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return new Response(null, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  const phone = typeof body?.phone === "string" && body.phone.length <= 32
    ? normalizeSellerPhone(body.phone) : null
  const password = body?.password
  const invalid = () => Response.json({ error: "Teléfono o contraseña incorrectos" }, { status: 401 })
  if (!phone || typeof password !== "string" || !password || password.length > 256) return invalid()

  const admin = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: profile, error: lookupError } = await admin.from("users").select("id, email, roles!inner(name)")
    .eq("seller_login_phone", phone).eq("is_active", true).eq("roles.name", "seller").maybeSingle()
  if (lookupError) {
    console.error("Could not look up seller login", lookupError.code)
    return Response.json({ error: "No se pudo iniciar sesión. Intenta de nuevo." }, { status: 503 })
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword({
    email: profile?.email ?? internalSellerEmail(randomUUID()),
    password,
  })
  if (error?.status === 429) {
    return Response.json({ error: "Demasiados intentos. Espera unos minutos y vuelve a intentar." }, { status: 429 })
  }
  if (error) return invalid()

  const { data: role } = await supabase.rpc("admin_panel_role")
  if (!profile || data.user?.id !== profile.id || role !== "seller") {
    await supabase.auth.signOut({ scope: "local" })
    return invalid()
  }
  return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } })
}
