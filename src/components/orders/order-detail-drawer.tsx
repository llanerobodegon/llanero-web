"use client"

import { useState } from "react"
import { toast } from "sonner"
import {
  X,
  Loader2,
  MapPin,
  Phone,
  Mail,
  Store,
  Truck,
  CreditCard,
  Package,
  Calendar,
  User,
  FileText,
  ImageIcon,
  Settings,
  AlertTriangle,
  Trash2,
  Building2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Separator } from "@/components/ui/separator"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import {
  Order,
  OrderBankAccount,
  OrderStatus,
  PaymentStatus,
  UpdateOrderData,
  getStatusLabel,
  getStatusColor,
  getPaymentStatusLabel,
  getPaymentStatusColor,
  getDeliveryTypeLabel,
  getPaymentMethodLabel,
  formatCurrency,
  formatDateTime,
  getPaymentProofUrl,
} from "@/src/services/orders.service"

interface OrderDetailDrawerProps {
  seller: boolean
  order: Order | null
  isOpen: boolean
  isLoading: boolean
  deliveryMembers: { id: string; name: string }[]
  onClose: () => void
  onUpdate: (id: string, data: UpdateOrderData) => Promise<Order>
  onDelete: (id: string) => Promise<void>
}

function BankAccountInfo({
  bankAccount,
  paymentMethodType,
}: {
  bankAccount: OrderBankAccount
  paymentMethodType: string
}) {
  const isInternacional = bankAccount.scope === "internacional"
  const scopeLabel = isInternacional ? "Internacional" : "Nacional"
  const typeLabel = bankAccount.type === "zelle" ? "Zelle" : bankAccount.type === "banesco_panama" ? "Banesco Panamá" : null

  return (
    <div className="bg-muted/30 rounded-lg p-3 space-y-2 text-sm border-l-2 border-primary/40">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
        Cuenta destino ({scopeLabel}{typeLabel ? ` · ${typeLabel}` : ""})
      </p>
      <p className="flex items-center gap-2">
        <Building2 className="h-3 w-3 text-muted-foreground flex-shrink-0" />
        <span className="font-medium">{bankAccount.holderName}</span>
      </p>
      {bankAccount.rif && (
        <p>
          <span className="text-muted-foreground">RIF:</span>{" "}
          <span className="font-medium font-mono">{bankAccount.rif}</span>
        </p>
      )}
      {bankAccount.bank && (
        <p>
          <span className="text-muted-foreground">Banco:</span>{" "}
          <span className="font-medium">{bankAccount.bank}</span>
        </p>
      )}
      {paymentMethodType === "pago_movil" && bankAccount.pagoMovilPhone && (
        <p>
          <span className="text-muted-foreground">Teléfono:</span>{" "}
          <span className="font-medium font-mono">{bankAccount.pagoMovilPhone}</span>
        </p>
      )}
      {(paymentMethodType === "transferencia" || isInternacional) && (
        <p>
          <span className="text-muted-foreground">N° Cuenta:</span>{" "}
          <span className="font-medium font-mono">{bankAccount.accountNumber}</span>
        </p>
      )}
    </div>
  )
}

const ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "on_delivery",
  "completed",
  "cancelled",
]

const PAYMENT_STATUSES: PaymentStatus[] = ["pending", "verified", "rejected"]

export function OrderDetailDrawer({
  seller,
  order,
  isOpen,
  isLoading,
  deliveryMembers,
  onClose,
  onUpdate,
  onDelete,
}: OrderDetailDrawerProps) {
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isOpeningProof, setIsOpeningProof] = useState(false)
  const [activeTab, setActiveTab] = useState("details")
  const recoveredSale = seller && Boolean(order?.adminNotes?.match(/^Recuperado por (ventas|administración)[.]/))
  const sellerReadOnly = seller && (order?.status === "completed" || Boolean(order?.deliveredAt))
  const [status, setStatus] = useState<OrderStatus | "">("")
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | "">("")
  const [deliveryPersonId, setDeliveryPersonId] = useState<string>("")
  const [adminNotes, setAdminNotes] = useState("")
  const [version, setVersion] = useState(order?.updatedAt)
  const [saveError, setSaveError] = useState("")
  const stale = order && version !== order.updatedAt && !isSaving
  const hasChanges = order && (
    status !== order.status || paymentStatus !== order.paymentStatus ||
    (order.deliveryType === "delivery" && deliveryPersonId !== (order.deliveryPerson?.id || "")) ||
    (!seller && adminNotes !== (order.adminNotes || ""))
  )

  // Reset form when order changes
  const resetForm = () => {
    if (order) {
      setStatus(order.status)
      setPaymentStatus(order.paymentStatus)
      setDeliveryPersonId(order.deliveryPerson?.id || "")
      setAdminNotes(order.adminNotes || "")
    }
  }

  // Reset when order changes
  if (order && status === "") {
    resetForm()
  }

  const handleSave = async () => {
    if (!order || sellerReadOnly || stale || isSaving || !hasChanges) return

    setSaveError("")
    setIsSaving(true)
    try {
      const updateData: UpdateOrderData = {}

      if (status && status !== order.status) {
        updateData.status = status
      }
      if (paymentStatus && paymentStatus !== order.paymentStatus) {
        updateData.paymentStatus = paymentStatus
      }
      if (order.deliveryType === "delivery" && deliveryPersonId !== (order.deliveryPerson?.id || "")) {
        updateData.deliveryPersonId = deliveryPersonId || null
      }
      if (!seller && adminNotes !== (order.adminNotes || "")) {
        updateData.adminNotes = adminNotes
      }

      if (Object.keys(updateData).length > 0) {
        const updated = await onUpdate(order.id, updateData)
        // El guardado puede cambiar más de lo que se envió (verificar el pago confirma el
        // pedido). Se vuelve a llenar el formulario con lo que quedó guardado; si no, el estado
        // viejo del formulario se enviaría en el siguiente guardado y revertiría el pedido.
        if (updated) {
          setVersion(updated.updatedAt)
          setStatus(updated.status)
          setPaymentStatus(updated.paymentStatus)
          setDeliveryPersonId(updated.deliveryPerson?.id || "")
          setAdminNotes(updated.adminNotes || "")
        }
        toast.success("Pedido actualizado correctamente")
      }
    } catch (err) {
      console.error("Error updating order:", err)
      const message = err instanceof Error ? err.message : "Error al actualizar el pedido"
      setSaveError(message)
      toast.error(message)
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!order) return

    setIsDeleting(true)
    try {
      await onDelete(order.id)
      toast.success("Pedido eliminado correctamente")
      handleClose()
    } catch (err) {
      console.error("Error deleting order:", err)
      toast.error("Error al eliminar el pedido")
    } finally {
      setIsDeleting(false)
    }
  }

  const handleOpenPaymentProof = async (value: string) => {
    // La pestaña se abre antes de esperar el enlace firmado para que el navegador no la bloquee.
    const tab = window.open("", "_blank")
    setIsOpeningProof(true)
    try {
      const url = await getPaymentProofUrl(value, seller ? order?.id : undefined)
      if (tab) {
        tab.opener = null
        tab.location.href = url
      } else {
        window.open(url, "_blank", "noopener,noreferrer")
      }
    } catch (err) {
      tab?.close()
      console.error("Error opening payment proof:", err)
      toast.error("No se pudo abrir el comprobante")
    } finally {
      setIsOpeningProof(false)
    }
  }

  const handleClose = () => {
    setStatus("")
    setPaymentStatus("")
    setDeliveryPersonId("")
    setAdminNotes("")
    setActiveTab("details")
    onClose()
  }

  return (
    <Sheet open={isOpen} onOpenChange={handleClose}>
      <SheetContent side="right" className="flex flex-col gap-0 sm:max-w-lg overflow-hidden p-0">
        <SheetHeader className="px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                <Package className="h-5 w-5 text-primary" />
              </div>
              <div>
                <SheetTitle>
                  {order?.orderNumber || "Cargando..."}
                </SheetTitle>
                <SheetDescription>
                  Detalles del pedido
                </SheetDescription>
              </div>
            </div>
            <button
              onClick={handleClose}
              className="p-1.5 rounded-full bg-muted hover:bg-muted/80 cursor-pointer transition-colors"
            >
              <X className="size-4" />
            </button>
          </div>
        </SheetHeader>

        <Separator />

        {isLoading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : order ? (
          <Tabs value={sellerReadOnly ? "details" : activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col overflow-hidden">
            <div className="px-6 pt-4">
              <TabsList className={sellerReadOnly ? "grid w-full grid-cols-1" : seller ? "grid w-full grid-cols-2" : "grid w-full grid-cols-3"}>
                <TabsTrigger value="details" className="gap-2 cursor-pointer">
                  <FileText className="h-4 w-4" />
                  Detalles
                </TabsTrigger>
                {!sellerReadOnly && <TabsTrigger value="manage" className="gap-2 cursor-pointer">
                  <Settings className="h-4 w-4" />
                  Gestionar
                </TabsTrigger>}
                {!seller && <TabsTrigger value="danger" className="gap-2 cursor-pointer text-destructive data-[state=active]:text-destructive">
                  <AlertTriangle className="h-4 w-4" />
                  Peligro
                </TabsTrigger>}
              </TabsList>
              {sellerReadOnly && (
                <p className="mt-3 text-sm text-muted-foreground">
                  {order.status === "completed"
                    ? "Pedido completado. Disponible para consulta."
                    : "Este pedido tiene una fecha de entrega registrada. Pide al administrador que revise el estado."}
                </p>
              )}
            </div>

            <TabsContent value="details" className="flex-1 overflow-hidden m-0">
              <ScrollArea className="h-full">
                <div className="px-6 py-4 space-y-6">
                  {/* Status Badges */}
                  <div className="flex gap-2">
                    <Badge
                      variant="outline"
                      className="bg-transparent border-gray-300 text-gray-700 font-normal"
                    >
                      <span className={`h-2 w-2 rounded-full ${getStatusColor(order.status)}`} />
                      {getStatusLabel(order.status)}
                    </Badge>
                    <Badge
                      variant="outline"
                      className="bg-transparent border-gray-300 text-gray-700 font-normal"
                    >
                      <span className={`h-2 w-2 rounded-full ${getPaymentStatusColor(order.paymentStatus)}`} />
                      Pago: {getPaymentStatusLabel(order.paymentStatus)}
                    </Badge>
                  </div>

                  {/* Delivery Code */}
                  <div className="bg-muted/50 rounded-lg p-4 text-center">
                    <p className="text-xs text-muted-foreground mb-1">Código de Entrega</p>
                    <p className="text-3xl font-bold tracking-widest">{order.deliveryCode}</p>
                  </div>

                  {/* Customer Info */}
                  <div className="space-y-3">
                    <h4 className="font-medium flex items-center gap-2">
                      <User className="h-4 w-4" />
                      Cliente
                    </h4>
                    <div className="bg-muted/30 rounded-lg p-3 space-y-2 text-sm">
                      <p className="font-medium">
                        {order.customer.firstName} {order.customer.lastName}
                      </p>
                      <p className="text-muted-foreground flex items-center gap-2">
                        <Mail className="h-3 w-3" />
                        {order.customer.email}
                      </p>
                      {order.customer.phone && (
                        <a
                          href={`tel:${order.customer.phoneCode}${order.customer.phone}`}
                          className="text-muted-foreground flex items-center gap-2 hover:text-primary transition-colors"
                        >
                          <Phone className="h-3 w-3" />
                          {order.customer.phoneCode} {order.customer.phone}
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Delivery Info */}
                  <div className="space-y-3">
                    <h4 className="font-medium flex items-center gap-2">
                      {order.deliveryType === "delivery" ? (
                        <Truck className="h-4 w-4" />
                      ) : (
                        <Store className="h-4 w-4" />
                      )}
                      {getDeliveryTypeLabel(order.deliveryType)}
                    </h4>
                    <div className="bg-muted/30 rounded-lg p-3 space-y-2 text-sm">
                      <p className="font-medium">{order.warehouse.name}</p>
                      {order.deliveryType === "delivery" && order.address && (
                        <p className="text-muted-foreground flex items-start gap-2">
                          <MapPin className="h-3 w-3 mt-1 flex-shrink-0" />
                          <span>
                            {order.address.address1}
                            {order.address.address2 && `, ${order.address.address2}`}
                            {order.address.city && `, ${order.address.city}`}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Payment Info */}
                  <div className="space-y-3">
                    <h4 className="font-medium flex items-center gap-2">
                      <CreditCard className="h-4 w-4" />
                      Información de Pago
                    </h4>

                    {/* Destination bank account */}
                    {order.bankAccount && (
                      <BankAccountInfo
                        bankAccount={order.bankAccount}
                        paymentMethodType={order.paymentMethodType}
                      />
                    )}

                    {/* Customer payment details */}
                    <div className="bg-muted/30 rounded-lg p-3 space-y-2 text-sm">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
                        Datos del pago
                      </p>
                      <p>
                        <span className="text-muted-foreground">Método:</span>{" "}
                        <span className="font-medium">{getPaymentMethodLabel(order.paymentMethodType)}</span>
                      </p>
                      {order.paymentBank && (
                        <p>
                          <span className="text-muted-foreground">Banco emisor:</span>{" "}
                          <span className="font-medium">{order.paymentBank}</span>
                        </p>
                      )}
                      {order.paymentReference && (
                        <p>
                          <span className="text-muted-foreground">Referencia:</span>{" "}
                          <span className="font-medium font-mono">{order.paymentReference}</span>
                        </p>
                      )}
                      <div className="flex items-center gap-1">
                        <span className="text-muted-foreground">Comprobante:</span>{" "}
                        {order.paymentProofUrl ? (
                          <button
                            type="button"
                            onClick={() => handleOpenPaymentProof(order.paymentProofUrl!)}
                            disabled={isOpeningProof}
                            className="text-primary hover:underline inline-flex items-center gap-1 font-medium disabled:opacity-60"
                          >
                            {isOpeningProof ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <ImageIcon className="h-3 w-3" />
                            )}
                            Ver imagen
                          </button>
                        ) : (
                          <span className="text-muted-foreground italic">No adjunto</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Order Items */}
                  <div className="space-y-3">
                    <h4 className="font-medium flex items-center gap-2">
                      <Package className="h-4 w-4" />
                      Productos ({order.items.length})
                    </h4>
                    <div className="space-y-2">
                      {order.items.map((item) => (
                        <div
                          key={item.id}
                          className="bg-muted/30 rounded-lg p-3 flex justify-between items-center"
                        >
                          <div className="flex-1">
                            <p className="font-medium text-sm">{item.productName}</p>
                            {item.requiresBoxReturn && (
                              <p className="text-xs font-medium">
                                {item.quantity === 1
                                  ? "Devolver 1 caja vacía al bodegón de origen"
                                  : `Devolver ${item.quantity} cajas vacías al bodegón de origen`}
                              </p>
                            )}
                            {item.productSku && (
                              <p className="text-xs text-muted-foreground">SKU: {item.productSku}</p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              {item.quantity} × {formatCurrency(item.unitPriceUsd, "USD")}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-medium text-sm">{formatCurrency(item.totalUsd, "USD")}</p>
                            <p className="text-xs text-muted-foreground">{formatCurrency(item.totalBs, "BS")}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Totals */}
                  <div className="space-y-2 bg-muted/30 rounded-lg p-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Subtotal</span>
                      <span>{formatCurrency(order.subtotalUsd, "USD")}</span>
                    </div>
                    {order.deliveryFeeUsd > order.returnDeliveryFeeUsd && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Delivery</span>
                        <span>{formatCurrency(order.deliveryFeeUsd - order.returnDeliveryFeeUsd, "USD")}</span>
                      </div>
                    )}
                    {order.returnDeliveryFeeUsd > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Recargo por retorno de caja</span>
                        <span>{formatCurrency(order.returnDeliveryFeeUsd, "USD")}</span>
                      </div>
                    )}
                    <Separator />
                    <div className="flex justify-between font-medium">
                      <span>Total</span>
                      <div className="text-right">
                        <p>{formatCurrency(order.totalUsd, "USD")}</p>
                        <p className="text-xs text-muted-foreground">{formatCurrency(order.totalBs, "BS")}</p>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground text-right">
                      Tasa: {order.exchangeRate} Bs/$
                    </p>
                  </div>

                  {/* Timestamps */}
                  <div className="space-y-2 text-sm">
                    <p className="flex items-center gap-2 text-muted-foreground">
                      <Calendar className="h-3 w-3" />
                      Creado: {formatDateTime(order.createdAt)}
                    </p>
                    {order.confirmedAt && (
                      <p className="flex items-center gap-2 text-muted-foreground">
                        <Calendar className="h-3 w-3" />
                        Confirmado: {formatDateTime(order.confirmedAt)}
                      </p>
                    )}
                    {order.deliveredAt && (
                      <p className="flex items-center gap-2 text-muted-foreground">
                        <Calendar className="h-3 w-3" />
                        Entregado: {formatDateTime(order.deliveredAt)}
                      </p>
                    )}
                  </div>

                  {/* Customer Notes */}
                  {order.customerNotes && (
                    <div className="space-y-2">
                      <h4 className="font-medium flex items-center gap-2 text-sm">
                        <FileText className="h-4 w-4" />
                        Notas del Cliente
                      </h4>
                      <p className="text-sm text-muted-foreground bg-muted/30 rounded-lg p-3">
                        {order.customerNotes}
                      </p>
                    </div>
                  )}
                </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent value="manage" className="flex-1 overflow-hidden m-0">
              <ScrollArea className="h-full">
                <div className="px-6 py-4 space-y-6">
                  {/* Current Status Display */}
                  <div className="flex gap-2">
                    <Badge
                      variant="outline"
                      className="bg-transparent border-gray-300 text-gray-700 font-normal"
                    >
                      <span className={`h-2 w-2 rounded-full ${getStatusColor(order.status)}`} />
                      {getStatusLabel(order.status)}
                    </Badge>
                    <Badge
                      variant="outline"
                      className="bg-transparent border-gray-300 text-gray-700 font-normal"
                    >
                      <span className={`h-2 w-2 rounded-full ${getPaymentStatusColor(order.paymentStatus)}`} />
                      Pago: {getPaymentStatusLabel(order.paymentStatus)}
                    </Badge>
                  </div>

                  {/* Status */}
                  <div className="space-y-2">
                    <Label>Estado del Pedido</Label>
                    <Select
                      value={status}
                      onValueChange={(value) => setStatus(value as OrderStatus)}
                      disabled={isSaving || (recoveredSale && order.paymentStatus !== "verified")}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Seleccionar estado" />
                      </SelectTrigger>
                      <SelectContent>
                        {ORDER_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {getStatusLabel(s)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Payment Status */}
                  <div className="space-y-2">
                    <Label>Estado del Pago</Label>
                    {recoveredSale && <p className="text-sm text-muted-foreground">Administración verifica el pago de este pedido recuperado.</p>}
                    <Select
                      value={paymentStatus}
                      onValueChange={(value) => setPaymentStatus(value as PaymentStatus)}
                      disabled={isSaving || recoveredSale}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Seleccionar estado de pago" />
                      </SelectTrigger>
                      <SelectContent>
                        {PAYMENT_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {getPaymentStatusLabel(s)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Delivery Person */}
                  {order.deliveryType === "delivery" ? (
                    <div className="space-y-2">
                      <Label>Repartidor Asignado</Label>
                      <Select
                        value={deliveryPersonId || "none"}
                        onValueChange={(value) => setDeliveryPersonId(value === "none" ? "" : value)}
                        disabled={isSaving || (seller && !order.assignableDeliveryMembers)}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Seleccionar repartidor" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sin asignar</SelectItem>
                          {deliveryMembers.map((member) => (
                            <SelectItem key={member.id} value={member.id}>
                              {member.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {seller && !order.assignableDeliveryMembers ? (
                        <p className="text-xs text-muted-foreground">No se pudieron cargar los repartidores.</p>
                      ) : seller && !deliveryMembers.some((member) => member.id !== order.deliveryPerson?.id) && (
                        <p className="text-xs text-muted-foreground">No hay otros repartidores disponibles para este bodegón.</p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Label>Repartidor asignado</Label>
                      <p className="text-sm text-muted-foreground">
                        El cliente eligió Retiro en tienda y recoge el pedido en el bodegón.
                      </p>
                    </div>
                  )}

                  {/* Admin Notes */}
                  {!seller && <div className="space-y-2">
                    <Label>Notas Internas</Label>
                    <Textarea
                      placeholder="Notas internas del pedido..."
                      value={adminNotes}
                      onChange={(e) => setAdminNotes(e.target.value)}
                      disabled={isSaving}
                      rows={4}
                    />
                  </div>}
                </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent value="danger" className="flex-1 overflow-hidden m-0">
              <ScrollArea className="h-full">
                <div className="px-6 py-4 space-y-6">
                  <div className="rounded-lg border border-destructive/50 p-4 space-y-4">
                    <div className="space-y-2">
                      <h4 className="font-medium text-destructive flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4" />
                        Zona de Peligro
                      </h4>
                      <p className="text-sm text-muted-foreground">
                        Las acciones en esta sección son irreversibles. Procede con precaución.
                      </p>
                    </div>

                    <Separator />

                    <div className="flex items-center justify-between gap-4">
                      <div className="space-y-1">
                        <p className="text-sm font-medium">Eliminar pedido</p>
                        <p className="text-xs text-muted-foreground">
                          Se eliminará permanentemente el pedido {order.orderNumber} y todos sus datos asociados.
                        </p>
                      </div>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="destructive" size="sm" disabled={isDeleting}>
                            {isDeleting ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                            Eliminar
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>
                              ¿Eliminar pedido {order.orderNumber}?
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                              Esta acción no se puede deshacer. Se eliminará permanentemente el pedido y todos sus datos asociados del sistema.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={handleDelete}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                              Eliminar pedido
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                </div>
              </ScrollArea>
            </TabsContent>
          </Tabs>
        ) : null}

        {activeTab !== "danger" && (
          <SheetFooter className="border-t px-6 py-4">
            {!sellerReadOnly && (stale || saveError) && (
              <p role="alert" className="text-sm text-destructive">
                {stale ? "El pedido cambió. Ciérralo y vuelve a abrirlo para revisar el estado antes de guardar." : saveError}
              </p>
            )}
            <div className="flex gap-3 w-full">
              <Button
                variant="outline"
                className="flex-1"
                onClick={handleClose}
                disabled={isSaving}
              >
                Cerrar
              </Button>
              {!sellerReadOnly && <Button
                className="flex-1"
                onClick={handleSave}
                disabled={isSaving || isLoading || !hasChanges || Boolean(stale)}
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Guardando...
                  </>
                ) : (
                  hasChanges ? "Guardar Cambios" : "Sin cambios"
                )}
              </Button>}
            </div>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
