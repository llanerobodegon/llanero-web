import { createClient } from "@/lib/supabase/client"

export type ReviewQuote = {
  id: string
  time: string
  store: string
  usd: number
  bs: number
  items: string
  delivery: boolean
  address: string | null
  accounts: {id: string; label: string; type: string | null; scope: string; mobile: boolean}[] | null
}
export type PaymentReview = {
  id: string
  created: string
  proof: string
  customer: string
  phone: string
  reference: string | null
  needsName: boolean
  needsPhone: boolean
  legacy: boolean
  quotes: ReviewQuote[] | null
  addresses: {id: string; label: string}[] | null
}

export async function listPaymentReviews(): Promise<PaymentReview[]> {
  const {data,error} = await createClient().rpc("pending_payment_reviews")
  if (error || !Array.isArray(data)) throw new Error("No se pudieron consultar los comprobantes.")
  return data
}

export async function resolvePaymentReview(id: string, form: FormData, archive: boolean): Promise<string> {
  const value = (key: string) => archive ? null : String(form.get(key) ?? "").trim() || null
  if (!archive && !value("quote")) throw new Error("Elige una cotización.")
  const {data,error} = await createClient().rpc("resolve_payment_review", {
    p_receipt: id, p_quote: value("quote"), p_address: value("address"),
    p_name: value("name"), p_phone: value("phone"),
    p_method: value("method"), p_bank: value("bank"), p_reference: value("reference"),
    p_account: value("account"), p_reason: String(form.get("reason") ?? "").trim()
  })
  if (error) throw new Error(error.code === "P0001" ? error.message : "No se confirmó la operación. Actualiza antes de reintentar.")
  return data
}