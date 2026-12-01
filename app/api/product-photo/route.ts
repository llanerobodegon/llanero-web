import { createHash, randomBytes } from "node:crypto"
import { createClient as createServiceClient } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"

const table = "product_photo_transfers"
const maxBytes = 1024 * 1024
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const hash = (token: string) => createHash("sha256").update(token).digest("hex")
const status = (code: number) => new Response(null, {
  status: code,
  headers: { "Cache-Control": "no-store" },
})

function database() {
  return createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

async function editor() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase.from("users").select("role_id").eq("id", user.id).single()
  return data?.role_id === 2 || data?.role_id === 3 ? { user, supabase } : null
}

export async function POST(request: Request) {
  const auth = await editor()
  if (!auth) return status(403)
  if (request.headers.get("origin") !== new URL(request.url).origin) return status(403)
  const { productId } = await request.json().catch(() => ({})) ?? {}
  if (typeof productId !== "string" || !uuid.test(productId)) return status(400)
  const { data: product } = await auth.supabase.from("products").select("id").eq("id", productId).maybeSingle()
  if (!product) return status(404)

  const token = randomBytes(32).toString("hex")
  const db = database()
  await db.from(table).delete().lt("expires_at", new Date().toISOString())
  const { data, error } = await db.from(table).insert({
    user_id: auth.user.id, product_id: productId, token_hash: hash(token),
  }).select("id,expires_at").single()
  if (error) return status(500)
  return Response.json({ id: data.id, token, expiresAt: data.expires_at }, { headers: { "Cache-Control": "no-store" } })
}

export async function PUT(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? ""
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  if (!uuid.test(id) || !token) return status(400)
  const mime = request.headers.get("content-type")
  if (!mime || !["image/jpeg", "image/png", "image/webp"].includes(mime)) return status(415)
  const size = Number(request.headers.get("content-length"))
  if (!Number.isSafeInteger(size) || size <= 0) return status(411)
  if (size > maxBytes) return status(413)
  const db = database()
  const tokenHash = hash(token)
  const { data: transfer, error: lookupError } = await db.from(table).select("mime")
    .eq("id", id).eq("token_hash", tokenHash).gt("expires_at", new Date().toISOString()).maybeSingle()
  if (lookupError) return status(500)
  if (!transfer) return status(404)
  if (transfer.mime) return status(204)

  const image = Buffer.from(await request.arrayBuffer())
  if (image.length !== size) return status(400)
  const valid = mime === "image/jpeg" ? image.subarray(0, 3).toString("hex") === "ffd8ff"
    : mime === "image/png" ? image.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
    : image.toString("ascii", 0, 4) === "RIFF" && image.toString("ascii", 8, 12) === "WEBP"
  if (!valid) return status(415)
  const { data: saved, error } = await db.from(table).update({ mime, image_base64: image.toString("base64") })
    .eq("id", id).eq("token_hash", tokenHash).gt("expires_at", new Date().toISOString())
    .is("mime", null).select("id").maybeSingle()
  if (error) return status(500)
  if (saved) return status(204)
  const { data: alreadySaved, error: retryError } = await db.from(table).select("id")
    .eq("id", id).eq("token_hash", tokenHash).gt("expires_at", new Date().toISOString())
    .not("mime", "is", null).maybeSingle()
  return status(retryError ? 500 : alreadySaved ? 204 : 404)
}

export async function GET(request: Request) {
  const auth = await editor()
  if (!auth) return status(403)
  const params = new URL(request.url).searchParams
  const id = params.get("id") ?? ""
  const productId = params.get("productId") ?? ""
  if (!uuid.test(id) || !uuid.test(productId)) return status(400)
  const { data, error } = await database().from(table).select("mime,image_base64")
    .eq("id", id).eq("user_id", auth.user.id).eq("product_id", productId)
    .gt("expires_at", new Date().toISOString()).maybeSingle()
  if (error) return status(500)
  if (!data) return status(404)
  if (!data.mime) return status(204)
  return new Response(new Uint8Array(Buffer.from(data.image_base64, "base64")), {
    headers: { "Content-Type": data.mime, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  })
}
