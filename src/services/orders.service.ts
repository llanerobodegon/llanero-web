"use client"

import { createClient } from "@/lib/supabase/client"
import { PaginationParams, PaginatedResponse } from "@/src/types/pagination"

const supabase = createClient()

export type OrderStatus = "pending" | "confirmed" | "on_delivery" | "completed" | "cancelled"
export type PaymentStatus = "pending" | "verified" | "rejected"
export type DeliveryType = "pickup" | "delivery"
export type PaymentMethodType = "pago_movil" | "transferencia" | "zelle" | "banesco_panama"

export interface OrderItem {
  id: string
  productId: string
  productName: string
  productSku: string | null
  requiresBoxReturn: boolean
  productImageUrl: string | null
  quantity: number
  unitPriceUsd: number
  unitPriceBs: number
  totalUsd: number
  totalBs: number
}

export interface OrderCustomer {
  id: string
  firstName: string
  lastName: string
  email: string
  phone: string | null
  phoneCode: string | null
}

export interface OrderWarehouse {
  id: string
  name: string
}

export interface OrderAddress {
  id: string
  label: string | null
  address1: string
  address2: string | null
  city: string
}

export interface OrderDeliveryPerson {
  id: string
  firstName: string
  lastName: string
}

export type BankAccountScope = "nacional" | "internacional"
export type BankAccountType = "zelle" | "banesco_panama"

export interface OrderBankAccount {
  id: string
  holderName: string
  rif: string | null
  bank: string | null
  accountNumber: string
  pagoMovilPhone: string | null
  scope: BankAccountScope
  type: BankAccountType | null
}

export interface Order {
  id: string
  orderNumber: string
  customer: OrderCustomer
  warehouse: OrderWarehouse
  address: OrderAddress | null
  deliveryPerson: OrderDeliveryPerson | null
  assignableDeliveryMembers?: { id: string; name: string }[]
  deliveryType: DeliveryType
  deliveryCode: string
  status: OrderStatus
  paymentStatus: PaymentStatus
  paymentMethodType: PaymentMethodType
  paymentBank: string | null
  paymentReference: string | null
  paymentProofUrl: string | null
  bankAccount: OrderBankAccount | null
  subtotalUsd: number
  subtotalBs: number
  returnDeliveryFeeUsd: number
  deliveryFeeUsd: number
  deliveryFeeBs: number
  totalUsd: number
  totalBs: number
  exchangeRate: number
  customerNotes: string | null
  adminNotes: string | null
  confirmedAt: string | null
  deliveredAt: string | null
  cancelledAt: string | null
  cancellationReason: string | null
  createdAt: string
  updatedAt: string
  items: OrderItem[]
}

export interface OrderListItem {
  id: string
  orderNumber: string
  customerName: string
  customerEmail: string
  warehouseName: string
  totalUsd: number
  totalBs: number
  status: OrderStatus
  paymentStatus: PaymentStatus
  createdAt: string
}

export interface UpdateOrderData {
  status?: OrderStatus
  paymentStatus?: PaymentStatus
  deliveryPersonId?: string | null
  adminNotes?: string | null
  cancellationReason?: string | null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRowToOrderListItem(row: any): OrderListItem {
  const customer = row.users
  const warehouse = row.warehouses
  return {
    id: row.id,
    orderNumber: row.order_number,
    customerName: customer ? `${customer.first_name || ""} ${customer.last_name || ""}`.trim() || customer.email : "Sin cliente",
    customerEmail: customer?.email || "",
    warehouseName: warehouse?.name || "",
    totalUsd: parseFloat(row.total_usd),
    totalBs: parseFloat(row.total_bs),
    status: row.status,
    paymentStatus: row.payment_status,
    createdAt: row.created_at,
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRowToOrder(row: any): Order {
  const customer = row.users
  const warehouse = row.warehouses
  const address = row.addresses
  const deliveryPerson = row.delivery_person
  const bankAccount = row.bank_accounts

  return {
    id: row.id,
    orderNumber: row.order_number,
    customer: customer ? {
      id: customer.id,
      firstName: customer.first_name || "",
      lastName: customer.last_name || "",
      email: customer.email,
      phone: customer.phone,
      phoneCode: customer.phone_code,
    } : {
      id: "",
      firstName: "",
      lastName: "",
      email: "",
      phone: null,
      phoneCode: null,
    },
    warehouse: warehouse ? {
      id: warehouse.id,
      name: warehouse.name,
    } : {
      id: "",
      name: "",
    },
    address: address ? {
      id: address.id,
      label: address.label,
      address1: address.address_line_1,
      address2: address.address_line_2,
      city: address.city,
    } : null,
    deliveryPerson: deliveryPerson ? {
      id: deliveryPerson.id,
      firstName: deliveryPerson.first_name || "",
      lastName: deliveryPerson.last_name || "",
    } : null,
    deliveryType: row.delivery_type,
    deliveryCode: row.delivery_code,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMethodType: row.payment_method_type,
    paymentBank: row.payment_bank,
    paymentReference: row.payment_reference,
    paymentProofUrl: row.payment_proof_url,
    bankAccount: bankAccount ? {
      id: bankAccount.id,
      holderName: bankAccount.holder_name,
      rif: bankAccount.rif,
      bank: bankAccount.bank,
      accountNumber: bankAccount.account_number,
      pagoMovilPhone: bankAccount.pago_movil_phone,
      scope: bankAccount.scope,
      type: bankAccount.type,
    } : null,
    subtotalUsd: parseFloat(row.subtotal_usd),
    subtotalBs: parseFloat(row.subtotal_bs),
    returnDeliveryFeeUsd: Number(row.return_delivery_fee_usd) || 0,
    deliveryFeeUsd: parseFloat(row.delivery_fee_usd || 0),
    deliveryFeeBs: parseFloat(row.delivery_fee_bs || 0),
    totalUsd: parseFloat(row.total_usd),
    totalBs: parseFloat(row.total_bs),
    exchangeRate: parseFloat(row.exchange_rate),
    customerNotes: row.customer_notes,
    adminNotes: row.admin_notes,
    confirmedAt: row.confirmed_at,
    deliveredAt: row.delivered_at,
    cancelledAt: row.cancelled_at,
    cancellationReason: row.cancellation_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: (row.order_items || []).map((item: {
      id: string
      product_id: string
      product_name: string
      product_sku: string | null
      requires_box_return?: boolean
      product_image_url: string | null
      quantity: number
      unit_price_usd: string
      unit_price_bs: string
      total_usd: string
      total_bs: string
    }) => ({
      id: item.id,
      productId: item.product_id,
      productName: item.product_name,
      productSku: item.product_sku ?? null,
      requiresBoxReturn: item.requires_box_return ?? false,
      productImageUrl: item.product_image_url,
      quantity: item.quantity,
      unitPriceUsd: parseFloat(item.unit_price_usd),
      unitPriceBs: parseFloat(item.unit_price_bs),
      totalUsd: parseFloat(item.total_usd),
      totalBs: parseFloat(item.total_bs),
    })),
  }
}

class OrdersService {
  async getPaginated(
    params: PaginationParams,
    filters?: { status?: OrderStatus; paymentStatus?: PaymentStatus; warehouseId?: string }
  ): Promise<PaginatedResponse<OrderListItem>> {
    const { page, pageSize } = params
    const from = (page - 1) * pageSize
    const to = from + pageSize - 1

    // Build count query
    let countQuery = supabase
      .from("orders")
      .select("*", { count: "exact", head: true })

    if (filters?.status) {
      countQuery = countQuery.eq("status", filters.status)
    }
    if (filters?.paymentStatus) {
      countQuery = countQuery.eq("payment_status", filters.paymentStatus)
    }
    if (filters?.warehouseId) {
      countQuery = countQuery.eq("warehouse_id", filters.warehouseId)
    }

    const { count: totalCount, error: countError } = await countQuery

    if (countError) {
      console.error("Error counting orders:", countError)
      throw new Error("Failed to count orders")
    }

    // Build data query
    let dataQuery = supabase
      .from("orders")
      .select(`
        id,
        order_number,
        total_usd,
        total_bs,
        status,
        payment_status,
        created_at,
        users!orders_user_id_fkey (
          id,
          first_name,
          last_name,
          email
        ),
        warehouses (
          name
        )
      `)
      .order("created_at", { ascending: false })
      .range(from, to)

    if (filters?.status) {
      dataQuery = dataQuery.eq("status", filters.status)
    }
    if (filters?.paymentStatus) {
      dataQuery = dataQuery.eq("payment_status", filters.paymentStatus)
    }
    if (filters?.warehouseId) {
      dataQuery = dataQuery.eq("warehouse_id", filters.warehouseId)
    }

    const { data, error } = await dataQuery

    if (error) {
      console.error("Error fetching orders:", error)
      throw new Error("Failed to fetch orders")
    }

    const items: OrderListItem[] = (data || []).map(mapRowToOrderListItem)

    return {
      data: items,
      totalCount: totalCount || 0,
      page,
      pageSize,
      totalPages: Math.ceil((totalCount || 0) / pageSize),
    }
  }

  async getById(id: string, seller = false): Promise<Order | null> {
    // First get the order with basic relations
    const { data: orderData, error: orderError } = await supabase
      .from("orders")
      .select(`
        *,
        warehouses (
          id,
          name
        ),
        addresses (
          id,
          label,
          address_line_1,
          address_line_2,
          city
        ),
        bank_accounts (
          id,
          holder_name,
          rif,
          bank,
          account_number,
          pago_movil_phone,
          scope,
          type
        ),
        order_items (
          id,
          product_id,
          product_name,
          product_sku,
          requires_box_return,
          product_image_url,
          quantity,
          unit_price_usd,
          unit_price_bs,
          total_usd,
          total_bs
        )
      `)
      .eq("id", id)
      .single()

    if (orderError) {
      if (orderError.code === "PGRST116") return null
      console.error("Error fetching order:", orderError)
      throw new Error("Failed to fetch order")
    }

    // Get customer data
    const { data: customerData } = await supabase
      .from("users")
      .select("id, first_name, last_name, email, phone, phone_code")
      .eq("id", orderData.user_id)
      .single()

    // Get delivery person data if assigned
    let deliveryPersonData = null
    if (!seller && orderData.delivery_person_id) {
      const { data } = await supabase
        .from("users")
        .select("id, first_name, last_name")
        .eq("id", orderData.delivery_person_id)
        .single()
      deliveryPersonData = data
    }

    // Combine all data
    const combinedData = {
      ...orderData,
      users: customerData,
      delivery_person: deliveryPersonData,
    }

    const order = mapRowToOrder(combinedData)
    if (seller && order.deliveryType === "delivery") {
      const { data: members, error } = await supabase.rpc("seller_order_delivery_options", { p_order_id: id })
      if (error) console.error("Error loading delivery options for the seller:", error.code)
      const options = (members ?? []) as { id: string; first_name: string; last_name: string; is_current: boolean }[]
      const current = options.find((member) => member.is_current)
      order.assignableDeliveryMembers = error ? undefined : options.map((member) => ({
        id: member.id,
        name: `${member.first_name} ${member.last_name}`.trim(),
      }))
      if (orderData.delivery_person_id) {
        order.deliveryPerson = {
          id: orderData.delivery_person_id,
          firstName: current?.first_name ?? "Repartidor asignado",
          lastName: current?.last_name ?? "",
        }
        if (!current) {
          order.assignableDeliveryMembers?.push({ id: orderData.delivery_person_id, name: "Repartidor asignado" })
        }
      }
    }
    return order
  }

  async update(current: Order, data: UpdateOrderData, seller = false): Promise<Order> {
    const { id } = current
    const updateData: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }

    if (data.status !== undefined) {
      updateData.status = data.status

      // Set timestamps based on status
      if (data.status === "confirmed") {
        updateData.confirmed_at = new Date().toISOString()
      } else if (data.status === "completed") {
        updateData.delivered_at = new Date().toISOString()
      } else if (data.status === "cancelled") {
        updateData.cancelled_at = new Date().toISOString()
        if (data.cancellationReason) {
          updateData.cancellation_reason = data.cancellationReason
        }
      }
    }

    if (data.paymentStatus !== undefined) {
      updateData.payment_status = data.paymentStatus

      if (data.paymentStatus === "verified") {
        if (!current.confirmedAt) updateData.confirmed_at = new Date().toISOString()
        if (data.status === undefined && current.status === "pending") {
          updateData.status = "confirmed"
        }
      }
    }

    if (data.deliveryPersonId !== undefined) {
      updateData.delivery_person_id = data.deliveryPersonId
    }

    if (data.adminNotes !== undefined) {
      updateData.admin_notes = data.adminNotes
    }

    const { data: saved, error } = await supabase
      .from("orders")
      .update(updateData)
      .eq("id", id)
      .eq("updated_at", current.updatedAt)
      .select("id")
      .maybeSingle()

    if (error) {
      console.error("Error updating order:", error.message, error.code, error.details, error.hint)
      throw new Error(seller ? error.message : `Failed to update order: ${error.message}`)
    }

    if (!saved) throw new Error("No se guardó el cambio. Vuelve a abrir el pedido y revisa su estado y tus permisos.")
    const order = await this.getById(id, seller)
    if (!order) throw new Error("Se guardó el cambio, pero no se pudo recargar el pedido. Actualiza la página.")
    return order
  }

  async delete(id: string): Promise<void> {
    const { error } = await supabase
      .from("orders")
      .delete()
      .eq("id", id)

    if (error) {
      console.error("Error deleting order:", error)
      throw new Error("Failed to delete order")
    }
  }

  async getDeliveryMembers(): Promise<{ id: string; name: string }[]> {
    const { data: deliveryRole } = await supabase
      .from("roles")
      .select("id")
      .eq("name", "delivery")
      .single()

    if (!deliveryRole) return []

    const { data, error } = await supabase
      .from("users")
      .select("id, first_name, last_name")
      .eq("role_id", deliveryRole.id)
      .eq("is_active", true)
      .eq("delivery_status", "available")
      .order("first_name")

    if (error) {
      console.error("Error fetching delivery members:", error)
      return []
    }

    return (data || []).map((user) => ({
      id: user.id,
      name: `${user.first_name || ""} ${user.last_name || ""}`.trim(),
    }))
  }
}

export const ordersService = new OrdersService()

/** Bucket privado de los comprobantes que sube la app nueva. */
const PAYMENT_RECEIPTS_BUCKET = "payment-receipts"
/** Duración del enlace firmado de un comprobante (segundos). */
const PAYMENT_PROOF_URL_TTL = 60 * 10

/**
 * URL para ver un comprobante de pago.
 * - Comprobantes viejos (app 1.2.5): `payment_proof_url` es una URL pública y se usa tal cual.
 * - Comprobantes nuevos: `payment_proof_url` es `payment-receipts/<uid>/<archivo>` (bucket
 *   privado) y se crea un enlace firmado temporal; solo admin y gerentes pueden crearlo.
 */
export async function getPaymentProofUrl(value: string, sellerOrderId?: string): Promise<string> {
  if (/^https?:\/\//i.test(value)) return value
  if (sellerOrderId) {
    const response = await fetch(`/api/order-payment-proof?id=${encodeURIComponent(sellerOrderId)}`)
    if (!response.ok) throw new Error("No se pudo abrir el comprobante")
    const { url } = await response.json()
    return url
  }

  const prefix = `${PAYMENT_RECEIPTS_BUCKET}/`
  const path = value.startsWith(prefix) ? value.slice(prefix.length) : value
  const { data, error } = await supabase.storage
    .from(PAYMENT_RECEIPTS_BUCKET)
    .createSignedUrl(path, PAYMENT_PROOF_URL_TTL)

  if (error || !data) {
    console.error("Error creating payment proof URL:", error)
    throw new Error("No se pudo abrir el comprobante")
  }
  return data.signedUrl
}

// Helper functions for display
export function getStatusLabel(status: OrderStatus): string {
  const labels: Record<OrderStatus, string> = {
    pending: "Pendiente",
    confirmed: "Confirmado",
    on_delivery: "En Camino",
    completed: "Completado",
    cancelled: "Cancelado",
  }
  return labels[status] || status
}

export function getStatusColor(status: OrderStatus): string {
  const colors: Record<OrderStatus, string> = {
    pending: "bg-yellow-500",
    confirmed: "bg-blue-500",
    on_delivery: "bg-indigo-500",
    completed: "bg-green-500",
    cancelled: "bg-red-500",
  }
  return colors[status] || "bg-gray-400"
}

export function getPaymentStatusLabel(status: PaymentStatus): string {
  const labels: Record<PaymentStatus, string> = {
    pending: "Pendiente",
    verified: "Verificado",
    rejected: "Rechazado",
  }
  return labels[status] || status
}

export function getPaymentStatusColor(status: PaymentStatus): string {
  const colors: Record<PaymentStatus, string> = {
    pending: "bg-yellow-500",
    verified: "bg-green-500",
    rejected: "bg-red-500",
  }
  return colors[status] || "bg-gray-400"
}

export function getDeliveryTypeLabel(type: DeliveryType): string {
  const labels: Record<DeliveryType, string> = {
    pickup: "Retiro en Bodegón",
    delivery: "Delivery",
  }
  return labels[type] || type
}

export function getPaymentMethodLabel(type: PaymentMethodType): string {
  const labels: Record<PaymentMethodType, string> = {
    pago_movil: "Pago Móvil",
    transferencia: "Transferencia",
    zelle: "Zelle",
    banesco_panama: "Banesco Panamá",
  }
  return labels[type] || type
}

export function formatCurrency(amount: number, currency: "USD" | "BS"): string {
  if (currency === "USD") {
    return `$${amount.toFixed(2)}`
  }
  return `Bs. ${amount.toFixed(2)}`
}

export function formatDate(dateString: string): string {
  const date = new Date(dateString)
  return date.toLocaleDateString("es-VE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

export function formatDateTime(dateString: string): string {
  const date = new Date(dateString)
  return date.toLocaleDateString("es-VE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}
