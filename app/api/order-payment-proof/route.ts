import { createClient } from "@supabase/supabase-js"
import { getPanelStaff } from "@/lib/supabase/admin-access"
import { parseAdminOrderId } from "@/src/lib/admin-order-link"

export async function GET(request: Request) {
  const staff = await getPanelStaff()
  if (!staff) return new Response(null, { status: 403 })

  const id = parseAdminOrderId(new URL(request.url).searchParams.get("id"))
  if (!id) return new Response(null, { status: 400 })
  const { data: order } = await staff.supabase.from("orders").select("user_id, payment_proof_url")
    .eq("id", id).maybeSingle()

  const proof = order?.payment_proof_url
  if (!proof) return new Response(null, { status: 404 })
  const path = proof.replace(/^payment-receipts\//, "")
  if (!path.startsWith(`${order.user_id}/`) || path.split("/").some((segment: string) => segment === "..")) {
    return new Response(null, { status: 404 })
  }

  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
  const { data, error } = await supabaseAdmin.storage.from("payment-receipts").createSignedUrl(path, 60)
  if (error || !data) return new Response(null, { status: 404 })
  return Response.json({ url: data.signedUrl }, { headers: { "Cache-Control": "private, no-store" } })
}
