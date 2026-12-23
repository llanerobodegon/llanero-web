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
  accounts: { id: string; label: string; type: string | null; scope: string; mobile: boolean }[] | null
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
  alerted: boolean
  legacy: boolean
  quotes: ReviewQuote[] | null
  addresses: { id: string; label: string }[] | null
}

export async function listPaymentReviews(warehouseId: string | null): Promise<PaymentReview[]> {
  const { data, error } = await createClient().rpc("payment_reviews_for_warehouse", {
    p_warehouse: warehouseId,
  })
  if (error || !Array.isArray(data)) throw new Error("No se pudieron consultar los comprobantes.")
  return data
}

export async function resolvePaymentReview(id: string, form: FormData, archive: boolean): Promise<string> {
  const value = (key: string) => (archive ? null : String(form.get(key) ?? "").trim() || null)
  if (!archive && !value("quote")) throw new Error("Elige una cotización.")
  const { data, error } = await createClient().rpc("resolve_payment_review", {
    p_receipt: id,
    p_quote: value("quote"),
    p_address: value("address"),
    p_name: value("name"),
    p_phone: value("phone"),
    p_method: value("method"),
    p_bank: value("bank"),
    p_reference: value("reference"),
    p_account: value("account"),
    p_reason: String(form.get("reason") ?? "").trim(),
  })
  if (error)
    throw new Error(
      error.code === "P0001"
        ? error.message
        : "No se confirmó la operación. Actualiza antes de reintentar.",
    )
  return data
}

export type SellerMatch = {
  at_time: string
  store: string
  order_id: string | null
  order_number: string | null
  payment_status: string | null
  status: string | null
  usd: number | null
  bs: number | null
  suffix: string | null
  phone_end: string | null
  estimated: boolean
  receipt_id: string | null
  case_id: string | null
  alerted: boolean
}

export async function lookupSellerPayments(
  term: string,
  warehouseId: string | null,
): Promise<SellerMatch[]> {
  const { data, error } = await createClient().rpc("seller_payments_for_warehouse", {
    p_search: term,
    p_warehouse: warehouseId,
  })
  if (error || !Array.isArray(data)) {
    throw new Error(
      error?.code === "P0001" ? error.message : "No se pudo consultar el pago. Vuelve a intentarlo.",
    )
  }
  return data
}

export async function getSellerReview(id: string): Promise<PaymentReview> {
  const { data, error } = await createClient().rpc("seller_review_details", { p_receipt: id })
  if (error || !data?.quotes?.length)
    throw new Error("El caso cambió. Consulta de nuevo o avisa a administración.")
  return data
}

export async function alertReview(id: string) {
  const { data, error } = await createClient().rpc("alert_payment_review", { p_receipt: id })
  if (error || data !== true) throw new Error("No se confirmó el aviso. Vuelve a consultar el pago.")
}
