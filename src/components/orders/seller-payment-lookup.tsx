"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { lookupSellerPayments, type SellerMatch } from "@/src/services/payment-reviews"

export function SellerPaymentLookup() {
  const [rows, setRows] = useState<SellerMatch[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  return <section className="grid min-w-0 gap-3 rounded-xl border p-4">
    <h2 className="font-semibold">Consultar pago de un cliente</h2>
    <form className="flex flex-wrap gap-2" onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      const term = String(new FormData(event.currentTarget).get("term") ?? "")
      setBusy(true)
      setRows(null)
      setError("")
      try { setRows(await lookupSellerPayments(term)) }
      catch (e) { setError(e instanceof Error ? e.message : "No se pudo completar la consulta.") }
      finally { setBusy(false) }
    }}>
      <Input aria-label="Teléfono o referencia" placeholder="Teléfono completo o referencia" name="term"
        minLength={4} maxLength={24} required autoComplete="off" readOnly={busy}
        onChange={()=>{setRows(null);setError("")}} className="min-w-0 flex-1 basis-56" />
      <Button disabled={busy}>{busy ? "Buscando…" : "Consultar"}</Button>
    </form>
    <p className="text-sm text-muted-foreground">Solo tus sucursales. Confirma teléfono, monto y hora. Si falta la referencia, busca por teléfono.</p>
    <div role="status" className="grid gap-2 text-sm">
      {error && <p className="text-destructive">{error}</p>}
      {rows?.length === 0 && <p>Sin coincidencias. Si ya pagó, no solicites otro pago. Espera dos minutos y consulta de nuevo o avisa a administración.</p>}
      {rows?.length === 20 && <p>Se muestran las 20 coincidencias más recientes.</p>}
      {rows?.map((row,index)=><article key={row.order_id ?? row.receipt_id ?? index} className="grid gap-1 rounded-lg bg-muted/50 p-3">
        <strong>{row.order_number ?? "Comprobante sin pedido"} · {row.store}</strong>
        <p>{new Date(row.at_time).toLocaleString("es-VE",{timeZone:"America/Caracas"})} · Tel. {row.phone_end ? "…" + row.phone_end : "sin registrar"} · Ref. {row.suffix ?? "sin registrar"}</p>
        {row.usd != null && <p>{row.estimated && "Monto posible · "}$ {row.usd.toFixed(2)} {row.bs != null && " · Bs. " + row.bs.toLocaleString("es-VE",{minimumFractionDigits:2})}</p>}
        {row.order_id ? <>
          <p>{row.status === "cancelled" ? "Pedido cancelado · " : ""}{row.payment_status === "verified" ? "Pago verificado" : row.payment_status === "rejected" ? "Pago rechazado" : "Pago pendiente de verificación"}</p>
          <a className="underline" href={"/admin/orders?pedido="+row.order_id}>Ver pedido</a>
        </> : <>
          <p>{row.estimated && "Coincidencia aproximada. "}El comprobante no confirma el abono. Avisa a administración y no pidas otro pago.</p>
          {row.receipt_id && <a className="underline" target="_blank" rel="noreferrer" href={"/api/order-payment-proof?receipt="+row.receipt_id}>Ver comprobante</a>}
        </>}
      </article>)}
    </div>
  </section>
}