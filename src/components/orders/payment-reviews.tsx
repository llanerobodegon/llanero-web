"use client"

import { useCallback, useEffect, useId, useRef, useState } from "react"
import Image from "next/image"
import {
  Archive,
  ChevronRight,
  MessageCircle,
  ReceiptText,
  RefreshCw,
  Send,
  ShoppingBag,
} from "lucide-react"
import type { Warehouse } from "@/src/models/warehouse.model"
import { Button } from "@/components/ui/button"
import { getPaymentProofUrl } from "@/src/services/orders.service"
import {
  alertReview,
  listPaymentReviews,
  resolvePaymentReview,
  type PaymentReview,
} from "@/src/services/payment-reviews"

const field = "mt-1 w-full min-w-0 rounded-md border bg-background p-2 text-base sm:text-sm"
export const reviewTime = (s: string) =>
  new Date(s).toLocaleString("es-VE", {
    timeZone: "America/Caracas",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  })
export const money = (n: number) =>
  n.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function AlertReview({ id, alerted }: { id: string; alerted: boolean }) {
  const [status, setStatus] = useState<"idle" | "busy" | "sent" | "error">("idle")
  if (alerted || status === "sent")
    return (
      <span role="status" className="text-sm font-medium text-primary">
        Aviso registrado en Pagos por revisar
      </span>
    )
  return (
    <div>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full"
        disabled={status === "busy"}
        onClick={async () => {
          setStatus("busy")
          try {
            await alertReview(id)
            setStatus("sent")
          } catch {
            setStatus("error")
          }
        }}
      >
        <Send />
        {status === "busy" ? "Enviando…" : "Avisar a administración"}
      </Button>
      {status === "error" && <p role="alert">No se pudo enviar el aviso. Vuelve a consultar.</p>}
    </div>
  )
}

export function ReviewCard({
  item,
  done,
  seller = false,
}: {
  item: PaymentReview
  done: (message: string) => void
  seller?: boolean
}) {
  const only = item.quotes?.length === 1 ? item.quotes[0] : null
  const [quoteId, selectQuote] = useState(only?.id ?? "")
  const quote = item.quotes?.find((q) => q.id === quoteId)
  const [method, selectMethod] = useState("")
  const national = method === "transferencia" || method === "pago_movil"
  const [mode, setMode] = useState<"recover" | "archive" | null>(null)
  const [url, setUrl] = useState("")
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const incomplete = seller && (item.needsName || item.needsPhone)
  const archive = mode === "archive"
  async function openProof() {
    setLoading(true)
    setFailed(false)
    setError("")
    try {
      setUrl(seller ? "/api/order-payment-proof?receipt=" + item.id : await getPaymentProofUrl(item.proof))
    } catch {
      setError("No se pudo abrir el comprobante. Inténtalo de nuevo.")
    } finally {
      setLoading(false)
    }
  }
  function begin(next: "recover" | "archive" | null) {
    setMode(next)
    selectMethod("")
    setError("")
    if (next === "recover" && !url) void openProof()
  }
  const subtitle = !item.quotes?.length
    ? "No encontramos un carrito. Consulta los pedidos del cliente antes de archivar."
    : incomplete
      ? "Faltan datos del cliente. Avisa a administración para completar el perfil."
      : item.legacy
        ? "La coincidencia es aproximada. Confirma el monto, la sucursal y los productos con el cliente."
        : "Revisa el comprobante y comprueba que no exista otro pedido."
  return (
    <article className="grid min-w-0 gap-4 rounded-xl border bg-background p-4 text-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
          {item.alerted ? "Revisión solicitada por ventas" : "Comprobante sin pedido"}
        </span>
        <time className="text-muted-foreground">{reviewTime(item.created)}</time>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 break-words">
          <h3 className="font-semibold">{seller ? "Teléfono " + item.phone : item.customer}</h3>
          <p className="text-muted-foreground">
            {seller ? "Sucursal asignada" : item.phone || "Sin teléfono"}
          </p>
        </div>
        {quote && (
          <div>
            <strong className="text-xl tabular-nums">Bs. {money(quote.bs)}</strong>
            <p className="text-muted-foreground">
              $ {money(quote.usd)} · {item.legacy ? "Monto posible" : "Monto cotizado"}
            </p>
          </div>
        )}
      </div>
      {item.quotes && item.quotes.length > 1 && !archive && (
        <label>
          Elige el carrito que confirmó el cliente
          <select
            value={quoteId}
            className={field}
            disabled={busy}
            onChange={(e) => {
              selectQuote(e.target.value)
              selectMethod("")
            }}
          >
            <option value="">Selecciona una cotización</option>
            {item.quotes.map((q) => (
              <option key={q.id} value={q.id}>
                {q.store} · {reviewTime(q.time)} · $ {money(q.usd)} · {q.delivery ? "Delivery" : "Retiro"}
              </option>
            ))}
          </select>
        </label>
      )}
      <dl className="grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">Sucursal</dt>
          <dd className="font-semibold">{quote?.store ?? "Por confirmar"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Entrega</dt>
          <dd className="font-semibold">
            {!quote ? "Por confirmar" : quote.delivery ? "Delivery" : "Retiro en tienda"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Referencia</dt>
          <dd className="font-semibold">{item.reference || "Ver comprobante"}</dd>
        </div>
      </dl>
      {quote && <p className="border-t pt-3">{quote.items}</p>}
      <Button
        type="button"
        className="min-h-11 w-full"
        variant="outline"
        disabled={loading}
        onClick={() => (url ? setUrl("") : void openProof())}
      >
        <ReceiptText />
        {loading ? "Abriendo…" : url ? "Ocultar comprobante" : "Ver comprobante"}
      </Button>
      {url && (
        <div className="grid justify-items-center gap-2 rounded-lg bg-muted p-3">
          {!failed ? (
            <Image
              width={480}
              height={600}
              unoptimized
              src={url}
              alt="Comprobante enviado por el cliente"
              className="max-h-96 w-auto max-w-full object-contain"
              onError={() => setFailed(true)}
            />
          ) : (
            <p>Vista previa no disponible. Abre el archivo original.</p>
          )}
          <a className="font-medium underline" target="_blank" rel="noreferrer" href={url}>
            Abrir original ↗
          </a>
        </div>
      )}
      <div className="flex gap-3 rounded-lg bg-muted/60 p-4">
        <MessageCircle className="mt-1 size-4 shrink-0 text-primary" />
        <div>
          <h3 className="font-semibold">{seller ? "¿Qué le digo al cliente?" : "Antes de resolver"}</h3>
          {seller && (
            <p>“Recibimos tu comprobante. Vamos a revisar el pago. No necesitas pagar de nuevo.”</p>
          )}
          <p className={seller ? "mt-2 text-muted-foreground" : ""}>{subtitle}</p>
        </div>
      </div>
      {!mode ? (
        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
          {!!item.quotes?.length && !incomplete && (
            <Button className="min-h-11" type="button" disabled={!quote} onClick={() => begin("recover")}>
              <ShoppingBag />
              Recuperar pedido
            </Button>
          )}
          {seller ? (
            <AlertReview id={item.id} alerted={item.alerted} />
          ) : (
            <Button type="button" className="min-h-11" variant="outline" onClick={() => begin("archive")}>
              <Archive />
              Archivar sin pedido
            </Button>
          )}
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy || (seller && archive) || (!archive && (!url || !quote || incomplete))) return
            const values = new FormData(e.currentTarget)
            setBusy(true)
            setError("")
            try {
              const result = await resolvePaymentReview(item.id, values, archive)
              done(
                archive
                  ? "Comprobante archivado sin crear pedido."
                  : "Pedido " + result + " creado. Pago pendiente de verificación.",
              )
            } catch (err) {
              setBusy(false)
              setError(err instanceof Error ? err.message : "Revisa los pedidos antes de reintentar.")
            }
          }}
        >
          <fieldset disabled={busy} className="grid min-w-0 gap-4 border-t pt-4">
            {archive ? (
              <>
                <h3 className="font-semibold">Archivar sin crear un pedido</h3>
                <label>
                  Motivo del archivo
                  <select className={field} required name="reason" defaultValue="">
                    <option value="">Elige un motivo</option>
                    <option>Comprobante de prueba</option>
                    <option>Pedido atendido previamente</option>
                    <option>Comprobante duplicado</option>
                    <option>Pago no realizado, confirmado con el cliente</option>
                  </select>
                </label>
                <p>Se conservará el comprobante y saldrá de la lista de pendientes.</p>
              </>
            ) : (
              <>
                <h3 className="font-semibold">Confirmar datos del pedido</h3>
                <input type="hidden" name="quote" value={quote?.id ?? ""} />
                <input
                  type="hidden"
                  name="reason"
                  value="Comprobante sin pedido. Carrito y entrega confirmados con el cliente."
                />
                {quote && (
                  <div key={quote.id} className="grid min-w-0 gap-3 sm:grid-cols-2">
                    <p className="sm:col-span-2">
                      {quote.items} ·{" "}
                      <strong>
                        $ {money(quote.usd)} / Bs. {money(quote.bs)}
                      </strong>
                    </p>
                    {item.needsName && (
                      <label>
                        Nombre confirmado para completar el perfil
                        <input name="name" required maxLength={100} className={field} />
                      </label>
                    )}
                    {item.needsPhone && (
                      <label>
                        Teléfono confirmado para completar el perfil
                        <input name="phone" required pattern="[0-9]{11}" className={field} />
                      </label>
                    )}
                    {quote.delivery && (
                      <label className="sm:col-span-2">
                        Dirección confirmada con el cliente
                        <select
                          className={field}
                          required
                          name="address"
                          defaultValue={quote.address ?? ""}
                        >
                          <option value="">Confirma la dirección y cobertura</option>
                          {item.addresses
                            ?.filter((a) => !quote.address || a.id === quote.address)
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.label}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                    <label>
                      Método de pago
                      <select
                        name="method"
                        required
                        className={field}
                        value={method}
                        onChange={(e) => selectMethod(e.target.value)}
                      >
                        <option value="">Seleccionar</option>
                        <option value="pago_movil">Pago móvil</option>
                        <option value="transferencia">Transferencia</option>
                        <option value="zelle">Zelle</option>
                        <option value="banesco_panama">Banesco Panamá</option>
                      </select>
                    </label>
                    <label>
                      Cuenta receptora
                      <select key={method} name="account" className={field} required defaultValue="">
                        <option value="">Seleccionar</option>
                        {quote.accounts
                          ?.filter((a) =>
                            national
                              ? a.scope === "nacional" && (method !== "pago_movil" || a.mobile)
                              : a.type === method,
                          )
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.label}
                            </option>
                          ))}
                      </select>
                    </label>
                    {national && (
                      <label>
                        Banco emisor
                        <input name="bank" required className={field} maxLength={100} />
                      </label>
                    )}
                    <label>
                      Referencia
                      <input
                        name="reference"
                        readOnly={seller && !!item.reference}
                        defaultValue={item.reference ?? ""}
                        required
                        className={field}
                        minLength={4}
                        maxLength={10}
                        pattern={national ? "[0-9]{4,10}" : "[A-Za-z0-9]{4,10}"}
                      />
                    </label>
                  </div>
                )}

                <label className="flex items-start gap-2">
                  <input type="checkbox" required className="mt-1 size-4 shrink-0 accent-primary" />
                  {seller
                    ? "Revisé el comprobante, confirmé el carrito y la entrega con el cliente y comprobé que no exista otro pedido."
                    : "Confirmé el abono, los productos y la entrega. Revisé que no exista otro pedido."}
                </label>
                <p>El pago quedará pendiente de verificación. Espera la confirmación antes de entregar.</p>
                {!url && <p>Abre el comprobante para continuar.</p>}
              </>
            )}
            <div className="grid gap-2 sm:flex sm:flex-wrap">
              <Button type="submit" className="min-h-11" disabled={!archive && (!url || !quote)}>
                {busy ? "Guardando…" : archive ? "Confirmar archivo" : "Crear pedido pendiente"}
              </Button>
              <Button variant="outline" type="button" className="min-h-11" onClick={() => begin(null)}>
                Cancelar
              </Button>
            </div>
          </fieldset>
        </form>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </article>
  )
}

export function PaymentReviews({ warehouse }: { warehouse: Pick<Warehouse, "id" | "name"> | null }) {
  const [expanded, setExpanded] = useState(false)
  const panelId = useId()
  const warehouseId = warehouse?.id ?? null
  const [items, setItems] = useState<PaymentReview[]>([])
  const [status, setStatus] = useState("Consultando comprobantes…")
  const [notice, setNotice] = useState("")
  const request = useRef(0)
  const refresh = useCallback(async () => {
    const current = ++request.current
    try {
      const rows = await listPaymentReviews(warehouseId)
      if (current === request.current) {
        setItems(rows)
        setStatus("")
      }
    } catch {
      if (current === request.current) setStatus("No se pudo actualizar la bandeja. Reintenta.")
    }
  }, [warehouseId])
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) void refresh()
    }
    const start = setTimeout(tick, 0)
    const timer = setInterval(tick, 60000)
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearTimeout(start)
      clearInterval(timer)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [refresh])

  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 flex-1">
          <button
            type="button"
            className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-primary"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((open) => !open)}
          >
            <ChevronRight
              aria-hidden="true"
              className={`size-5 shrink-0 motion-safe:transition-transform ${expanded ? "rotate-90" : ""}`}
            />
            <span>
              <span className="flex flex-wrap items-center gap-2 text-base font-semibold sm:text-lg">
                Pagos por revisar
                {!status && (
                  <span className="rounded-md bg-amber-100 px-2 text-sm text-amber-900">
                    {items.length}
                  </span>
                )}
              </span>
              <span className="block text-xs font-normal text-muted-foreground">
                {warehouse?.name ?? "Todas las sucursales"}
              </span>
            </span>
          </button>
        </h2>
        <Button
          variant="outline"
          onClick={() => {
            setNotice("")
            setStatus("Actualizando…")
            void refresh()
          }}
        >
          <RefreshCw />
          Actualizar
        </Button>
      </div>
      {(status || notice) && (
        <p role="status" className="text-sm">
          {status || notice}
        </p>
      )}
      <div id={panelId} hidden={!expanded}>
        <div className="grid min-w-0 gap-3">
          {!status && !items.length && (
            <p className="text-sm text-muted-foreground">No hay pagos pendientes de revisión.</p>
          )}
          {items.map((item) => (
            <ReviewCard
              key={item.id}
              item={item}
              done={(msg) => {
                setItems((old) => old.filter((i) => i.id !== item.id))
                setNotice(msg)
                void refresh()
              }}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
