"use client"

import { useState } from "react"
import { Search } from "lucide-react"
import type { Warehouse } from "@/src/models/warehouse.model"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  lookupSellerPayments,
  getSellerReview,
  type PaymentReview,
  type SellerMatch,
} from "@/src/services/payment-reviews"
import { AlertReview, ReviewCard, money, reviewTime } from "./payment-reviews"

export function SellerPaymentLookup({ warehouse }: { warehouse: Pick<Warehouse, "id" | "name"> | null }) {
  const [rows, setRows] = useState<SellerMatch[] | null>(null)
  const [item, setItem] = useState<PaymentReview | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  function clear() {
    setRows(null)
    setItem(null)
    setMessage("")
  }
  async function open(id: string) {
    setBusy(true)
    setMessage("")
    try {
      setItem(await getSellerReview(id))
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo cargar el caso.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="grid min-w-0 gap-4 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-xl font-semibold tracking-tight">Consultar un pago</h2>
      <form
        className="grid items-end gap-2 sm:grid-cols-[1fr_auto]"
        onSubmit={async (event) => {
          event.preventDefault()
          if (busy) return
          const term = String(new FormData(event.currentTarget).get("term") ?? "")
          clear()
          setBusy(true)
          try {
            const results = await lookupSellerPayments(term, warehouse?.id ?? null)
            setRows(results)
            if (results.length === 1 && results[0].receipt_id) await open(results[0].receipt_id)
          } catch (err) {
            setMessage(err instanceof Error ? err.message : "No se pudo completar la consulta.")
          } finally {
            setBusy(false)
          }
        }}
      >
        <label className="grid gap-1 text-sm text-muted-foreground">
          Teléfono del cliente o referencia de pago
          <Input
            className="h-11 text-foreground"
            placeholder="Ej. 0412 000 0123 o 5805"
            name="term"
            required
            minLength={4}
            maxLength={24}
            readOnly={busy}
            autoComplete="off"
            onChange={clear}
          />
        </label>
        <Button type="submit" disabled={busy} className="min-h-11">
          <Search />
          {busy ? "Consultando…" : "Buscar pago"}
        </Button>
      </form>
      {message && (
        <p className="rounded-lg bg-muted p-3 text-sm" role="status">
          {message}
        </p>
      )}
      {item ? (
        <div className="grid gap-2">
          {rows && rows.length > 1 && (
            <Button className="justify-self-start" variant="outline" onClick={() => setItem(null)}>
              Volver a las coincidencias
            </Button>
          )}
          <ReviewCard
            item={item}
            key={item.id}
            seller
            done={(msg) => {
              clear()
              setMessage(msg)
            }}
          />
        </div>
      ) : (
        <div className="grid gap-3 text-sm" aria-live="polite">
          {!rows && !message && !busy && (
            <p className="text-muted-foreground">
              Busca en {warehouse?.name ?? "tus sucursales"}. Si el cliente ya pagó, no solicites otro pago.
            </p>
          )}
          {rows?.length === 0 && (
            <p className="rounded-lg bg-muted p-4">
              Sin coincidencias. Confirma el teléfono y vuelve a consultar en dos minutos. Si ya pagó, avisa
              a administración y no le pidas otro pago.
            </p>
          )}
          {rows && rows.length > 1 && (
            <p>
              Confirma el teléfono, el monto y la hora.{" "}
              {rows.length === 20 ? "Se muestran las 20 coincidencias más recientes." : ""}
            </p>
          )}
          {rows?.map((row, i) => (
            <article key={row.order_id ?? row.case_id ?? i} className="grid gap-3 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  {row.order_number ?? "Comprobante sin pedido"} · {row.store}
                </strong>
                <span className="text-muted-foreground">{reviewTime(row.at_time)}</span>
              </div>
              <p>
                Tel. {row.phone_end ? "…" + row.phone_end : "sin registrar"} · Ref.{" "}
                {row.suffix ?? "sin registrar"}
              </p>
              {row.usd != null && (
                <strong>
                  {row.estimated ? "Monto posible · " : ""}$ {money(row.usd)}{" "}
                  {row.bs != null && " · Bs. " + money(row.bs)}
                </strong>
              )}
              {row.order_id ? (
                <>
                  <p>
                    {row.status === "cancelled" ? "Pedido cancelado · " : ""}
                    {row.payment_status === "verified"
                      ? "Pago verificado"
                      : row.payment_status === "rejected"
                        ? "Pago rechazado"
                        : "Pago pendiente de verificación"}
                  </p>
                  <a
                    className="font-semibold text-primary underline"
                    href={"/admin/orders?pedido=" + row.order_id}
                  >
                    Ver pedido
                  </a>
                </>
              ) : row.receipt_id ? (
                <Button type="button" disabled={busy} onClick={() => void open(row.receipt_id!)}>
                  Revisar comprobante
                </Button>
              ) : (
                <>
                  <p>El carrito o la entrega requieren confirmación. No pidas otro pago.</p>
                  {row.case_id ? (
                    <AlertReview id={row.case_id} alerted={row.alerted} />
                  ) : (
                    <p>Contacta a administración.</p>
                  )}
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
