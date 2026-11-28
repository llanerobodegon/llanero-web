import { createClient } from "@/lib/supabase/client"

export interface CatalogProduct {
  id: string
  sku: string | null
  name: string
  price: number
  is_active: boolean
}

export interface CatalogEntry {
  is_available: boolean | null
  products: CatalogProduct
}

const supabase = createClient()

export const catalogAuditService = {
  async load(warehouseId: string): Promise<CatalogEntry[]> {
    const entries: CatalogEntry[] = []
    const size = 500
    for (let offset = 0; ; offset += size) {
      const { data, error } = await supabase.from("warehouse_products")
        .select("is_available, products!inner(id,sku,name,price,is_active)")
        .eq("warehouse_id", warehouseId).order("product_id").range(offset, offset + size - 1)
        .returns<CatalogEntry[]>()
      if (error) throw error
      entries.push(...data)
      if (data.length < size) return entries
    }
  },

  async updatePrice(product: CatalogProduct, price: number) {
    const { error } = await supabase.from("products").update({ price })
      .eq("id", product.id).eq("sku", product.sku!).eq("price", product.price).select("id").single()
    if (error) throw error
  },

  async setAvailability(warehouseId: string, entry: CatalogEntry, available: boolean) {
    const query = supabase.from("warehouse_products").update({ is_available: available })
      .eq("warehouse_id", warehouseId).eq("product_id", entry.products.id)
    const guarded = entry.is_available === null
      ? query.is("is_available", null)
      : query.eq("is_available", entry.is_available)
    const { error } = await guarded.select("product_id").single()
    if (error) throw error
  },

  async pauseProducts(warehouseId: string, productIds: string[]) {
    const updated = new Set<string>()
    const batchSize = 100
    for (let index = 0; index < productIds.length; index += batchSize) {
      const { data, error } = await supabase.from("warehouse_products")
        .update({ is_available: false }).eq("warehouse_id", warehouseId).eq("is_available", true)
        .in("product_id", productIds.slice(index, index + batchSize)).select("product_id")
      if (error) break
      for (const row of data) updated.add(row.product_id)
    }
    return updated
  },
}
