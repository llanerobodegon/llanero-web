"use client"

import { useState, useRef, useEffect, useEffectEvent } from "react"
import Image from "next/image"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import {
  ArrowLeft,
  Upload,
  Trash2,
  Loader2,
  Package,
  DollarSign,
  Barcode,
  Store,
  CirclePower,
  Camera,
  Aperture,
} from "lucide-react"
import { compressImage } from "@/lib/image-compression"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { categoryService } from "@/src/services/category.service"
import { subcategoryService } from "@/src/services/subcategory.service"
import { warehouseService } from "@/src/services/warehouse.service"
import { uploadService } from "@/src/services/upload.service"
import { productService } from "@/src/services/product.service"
import { useBreadcrumb } from "@/src/contexts/breadcrumb-context"
import { useWarehouseContext } from "@/src/contexts/warehouse-context"

interface Category {
  id: string
  name: string
}

interface Subcategory {
  id: string
  name: string
  categoryId: string
}

interface Warehouse {
  id: string
  name: string
  logoUrl: string | null
}

interface WarehouseProduct {
  warehouseId: string
  isAvailable: boolean
}

interface ProductFormContentProps {
  productId?: string
}

const ACCEPTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"]
const MAX_FILE_SIZE = 5 * 1024 * 1024 // 5MB
const FOTO_PRODUCTO_ANDROID_URL =
  "intent://abrir#Intent;scheme=fotoproducto;package=com.castejon.fotoproducto;end"
const FOTO_PRODUCTO_IOS_URL = "fotoproducto://abrir"
const MAX_IMAGES = 4

export function ProductFormContent({ productId }: ProductFormContentProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { setOverride } = useBreadcrumb()
  const { selectedWarehouse } = useWarehouseContext()
  const isEditMode = Boolean(productId)
  const preselectedWarehouseId = searchParams.get("warehouse")

  // Data state
  const [categories, setCategories] = useState<Category[]>([])
  const [subcategories, setSubcategories] = useState<Subcategory[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [isLoadingData, setIsLoadingData] = useState(true)

  // Form state - General Info
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [subcategoryId, setSubcategoryId] = useState("")

  // Form state - Images
  const [imageFiles, setImageFiles] = useState<File[]>([])
  const [imagePreviews, setImagePreviews] = useState<string[]>([])
  const [existingImageUrls, setExistingImageUrls] = useState<string[]>([])
  const [imagesToDelete, setImagesToDelete] = useState<string[]>([])
  const [imageError, setImageError] = useState<string | null>(null)
  const [isProcessingImages, setIsProcessingImages] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const [fotoProductoUrl, setFotoProductoUrl] = useState<string | null>(null)
  const [pendingPhotoTransferId, setPendingPhotoTransferId] = useState<string | null>(null)
  const returnedPhotoTransferId = searchParams.get("fotoProducto")
  const photoTransferId = returnedPhotoTransferId ?? pendingPhotoTransferId
  const [photoLaunch, setPhotoLaunch] = useState<{
    id: string
    productId: string
    url: string
    expiresAt: number
  } | null>(null)
  const [canTransferPhoto, setCanTransferPhoto] = useState(false)
  useEffect(() => {
    const { userAgent, platform, maxTouchPoints } = navigator
    if (/Android/i.test(userAgent)) {
      setFotoProductoUrl(FOTO_PRODUCTO_ANDROID_URL)
    } else if (/iPhone|iPad|iPod/i.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)) {
      setFotoProductoUrl(FOTO_PRODUCTO_IOS_URL)
      const { protocol, hostname } = window.location
      setCanTransferPhoto(protocol === "https:" && ["llanerobodegon.com", "www.llanerobodegon.com"].includes(hostname))
    }
  }, [])

  // Form state - Price
  const [price, setPrice] = useState("")

  // Form state - Inventory (SKU/Barcode)
  const [hasSkuBarcode, setHasSkuBarcode] = useState(false)
  const [sku, setSku] = useState("")
  const [barcode, setBarcode] = useState("")

  // Form state - Status
  const [isActive, setIsActive] = useState(true)

  // Form state - Discount/Promo (global)
  const [requiresBoxReturn, setRequiresBoxReturn] = useState(false)
  const [isOnDiscount, setIsOnDiscount] = useState(false)
  const [isPromo, setIsPromo] = useState(false)
  const [discountPrice, setDiscountPrice] = useState("")

  // Form state - Availability (Warehouses)
  const [selectedWarehouses, setSelectedWarehouses] = useState<string[]>([])
  const [existingWarehouseProducts, setExistingWarehouseProducts] = useState<WarehouseProduct[]>([])
  const [reactivatingWarehouse, setReactivatingWarehouse] = useState(false)
  const currentWarehouseProduct = existingWarehouseProducts.find(item => item.warehouseId === selectedWarehouse?.id)

  async function reactivateInWarehouse() {
    if (!productId || !selectedWarehouse || reactivatingWarehouse || isSubmitting || !isActive) return
    const warehouseId = selectedWarehouse.id
    setReactivatingWarehouse(true)
    try {
      const { createClient } = await import("@/lib/supabase/client")
      const { data, error } = await createClient().from("warehouse_products").upsert({
        warehouse_id: warehouseId,
        product_id: productId,
        is_available: true,
      }, { onConflict: "warehouse_id,product_id" }).select("is_available").single()
      if (error) throw error
      if (data.is_available !== true) throw new Error("Supabase no confirmó la disponibilidad.")
      setExistingWarehouseProducts(items => [
        ...items.filter(item => item.warehouseId !== warehouseId),
        { warehouseId, isAvailable: true },
      ])
      setSelectedWarehouses(ids => ids.includes(warehouseId) ? ids : [...ids, warehouseId])
      toast.success(`Producto reactivado en ${selectedWarehouse.name}`)
    } catch (error) {
      console.error("Error guardando la disponibilidad del bodegón:", error)
      toast.error("No se pudo activar el producto en el bodegón", {
        description: error && typeof error === "object" && "message" in error
          ? String(error.message) : "Vuelve a cargar la ficha e inténtalo otra vez.",
      })
    } finally {
      setReactivatingWarehouse(false)
    }
  }

  // Submit state
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

  // Filtered subcategories based on selected category
  const filteredSubcategories = subcategories.filter(
    (sub) => sub.categoryId === categoryId
  )

  // Load data
  useEffect(() => {
    const loadData = async () => {
      setIsLoadingData(true)
      try {
        const [categoriesRes, subcategoriesRes, warehousesRes] = await Promise.all([
          categoryService.getPaginated({ page: 1, pageSize: 100 }),
          subcategoryService.getPaginated({ page: 1, pageSize: 100 }),
          warehouseService.getPaginated({ page: 1, pageSize: 100 }),
        ])

        setCategories(categoriesRes.data.map((c) => ({ id: c.id, name: c.name })))
        setSubcategories(
          subcategoriesRes.data.map((s) => ({
            id: s.id,
            name: s.name,
            categoryId: s.categoryId,
          }))
        )
        setWarehouses(
          warehousesRes.data.map((w) => ({
            id: w.id,
            name: w.name,
            logoUrl: w.logoUrl,
          }))
        )

        // Pre-select warehouse from query param (create mode only)
        if (!productId && preselectedWarehouseId) {
          const exists = warehousesRes.data.some((w) => w.id === preselectedWarehouseId)
          if (exists) {
            setSelectedWarehouses([preselectedWarehouseId])
          }
        }

        // Load product data if editing
        if (productId) {
          const product = await productService.getById(productId)
          if (product) {
            setName(product.name)
            setDescription(product.description || "")
            setCategoryId(product.categoryId || "")
            setSubcategoryId(product.subcategoryId || "")
            setPrice(product.price.toString())
            setExistingImageUrls(product.imageUrls)
            setIsActive(product.isActive)

            // Set breadcrumb override with product name
            setOverride(productId, product.name)

            if (product.sku || product.barcode) {
              setHasSkuBarcode(true)
              setSku(product.sku || "")
              setBarcode(product.barcode || "")
            }

            // Load discount/promo from product
            setIsOnDiscount(product.isOnDiscount)
            setRequiresBoxReturn(product.requiresBoxReturn)
            setIsPromo(product.isPromo)
            if (product.discountPrice) {
              setDiscountPrice(product.discountPrice.toString())
            }

            // Load warehouse products
            const { createClient } = await import("@/lib/supabase/client")
            const supabase = createClient()

            const { data: warehouseProducts, error: warehouseError } = await supabase
              .from("warehouse_products")
              .select("warehouse_id, is_available")
              .eq("product_id", productId)

            if (warehouseError) throw warehouseError
            if (warehouseProducts) {
              const wpData: WarehouseProduct[] = warehouseProducts.map((wp) => ({
                warehouseId: wp.warehouse_id,
                isAvailable: wp.is_available === true,
              }))

              setExistingWarehouseProducts(wpData)
              setSelectedWarehouses(wpData.map((wp) => wp.warehouseId))
            }
          } else {
            toast.error("Producto no encontrado")
            router.push("/admin/stock")
          }
        }
      } catch (err) {
        console.error("Error loading data:", err)
        toast.error("Error al cargar los datos")
      } finally {
        setIsLoadingData(false)
      }
    }

    loadData()
  }, [productId, router])

  // Reset subcategory when category changes (only in create mode or when user manually changes)
  const handleCategoryChange = (newCategoryId: string) => {
    setCategoryId(newCategoryId)
    // Only reset subcategory if it doesn't belong to the new category
    const currentSubcategory = subcategories.find((s) => s.id === subcategoryId)
    if (currentSubcategory && currentSubcategory.categoryId !== newCategoryId) {
      setSubcategoryId("")
    }
  }

  // Image handling
  const validateFile = (file: File): string | null => {
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      return "Formato no válido. Usa PNG, JPG, GIF o WEBP"
    }
    if (file.size > MAX_FILE_SIZE) {
      return "El archivo es muy grande. Máximo 5MB"
    }
    return null
  }

  const totalImages = existingImageUrls.length + imageFiles.length

  const readAsDataURL = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = (e) => resolve(e.target?.result as string)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })

  const handleFileSelect = async (files: File[]) => {
    if (files.length === 0) return

    const remainingSlots = MAX_IMAGES - totalImages
    if (remainingSlots <= 0) {
      setImageError(`Máximo ${MAX_IMAGES} imágenes permitidas`)
      return
    }

    setImageError(null)
    setIsProcessingImages(true)

    const newFiles: File[] = []
    const newPreviews: string[] = []
    let lastError: string | null = null

    try {
      for (const original of files.slice(0, remainingSlots)) {
        if (!original.type.startsWith("image/")) {
          lastError = "Formato no válido. Usa PNG, JPG, GIF o WEBP"
          continue
        }

        let file = original
        try {
          file = await compressImage(original)
        } catch {
          // Keep the original; validation below decides if it's usable
        }

        const error = validateFile(file)
        if (error) {
          lastError = error
          continue
        }

        newFiles.push(file)
        newPreviews.push(await readAsDataURL(file))
      }

      if (newFiles.length > 0) {
        setImageFiles((prev) => [...prev, ...newFiles])
        setImagePreviews((prev) => [...prev, ...newPreviews])
      }
      setImageError(lastError)
    } finally {
      setIsProcessingImages(false)
    }
  }

  const attachTransferredPhoto = useEffectEvent(async (image: Blob) => {
    const extension = image.type === "image/jpeg" ? "jpg" : image.type.split("/")[1]
    await handleFileSelect([new File([image], `foto-producto.${extension}`, { type: image.type })])
  })

  const hasPhotoSlot = totalImages < MAX_IMAGES
  useEffect(() => {
    if (!canTransferPhoto || !productId || !hasPhotoSlot || isLoadingData || photoTransferId) return
    const controller = new AbortController()
    let timer: number | undefined
    let inFlight = false
    let refreshAt = 0

    async function preparePhoto() {
      if (document.hidden || inFlight || controller.signal.aborted || Date.now() < refreshAt) return
      inFlight = true
      window.clearTimeout(timer)
      setPhotoLaunch(null)
      try {
        const response = await fetch("/api/product-photo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productId }),
          signal: controller.signal,
        })
        if (!response.ok) throw new Error()
        const { id, token, expiresAt } = await response.json()
        if (controller.signal.aborted || !productId) return
        const expiration = Date.parse(expiresAt)
        if (!Number.isFinite(expiration)) throw new Error()
        const url = new URL(FOTO_PRODUCTO_IOS_URL)
        url.search = new URLSearchParams({ id, token, productId, origin: window.location.origin }).toString()
        setPhotoLaunch({ id, productId, url: url.toString(), expiresAt: expiration })
        refreshAt = expiration - 60_000
      } catch {
        refreshAt = Date.now() + 15_000
      } finally {
        inFlight = false
        if (!controller.signal.aborted) {
          timer = window.setTimeout(preparePhoto, Math.max(1000, refreshAt - Date.now()))
        }
      }
    }

    void preparePhoto()
    document.addEventListener("visibilitychange", preparePhoto)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", preparePhoto)
    }
  }, [canTransferPhoto, hasPhotoSlot, isLoadingData, photoTransferId, productId])

  useEffect(() => {
    if (!photoTransferId || !productId || isLoadingData) return
    const controller = new AbortController()
    const params = new URLSearchParams({ id: photoTransferId, productId })
    let inFlight = false
    function finishTransfer() {
      setPhotoLaunch(null)
      setPendingPhotoTransferId(null)
      const current = new URL(window.location.href)
      if (current.searchParams.get("fotoProducto") === photoTransferId) {
        current.searchParams.delete("fotoProducto")
        window.history.replaceState(null, "", current)
      }
    }
    async function checkPhoto() {
      if (document.hidden || inFlight || controller.signal.aborted) return
      inFlight = true
      try {
        const response = await fetch(`/api/product-photo?${params}`, { signal: controller.signal })
        if (response.status === 204) return
        if (!response.ok) {
          if (response.status >= 500) return
          finishTransfer()
          toast.error("La sesión de Foto Producto terminó. Vuelve a abrir la app desde el editor.")
          return
        }
        const image = await response.blob()
        if (!controller.signal.aborted) {
          await attachTransferredPhoto(image)
          finishTransfer()
        }
      } catch {
        // Retry when the browser reconnects or returns to the foreground.
      } finally {
        inFlight = false
      }
    }
    const timer = window.setInterval(checkPhoto, 3000)
    void checkPhoto()
    document.addEventListener("visibilitychange", checkPhoto)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", checkPhoto)
    }
  }, [photoTransferId, productId, isLoadingData])

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Copy before clearing the input, otherwise the FileList is emptied
    const files = Array.from(e.target.files ?? [])
    e.target.value = ""
    handleFileSelect(files)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    handleFileSelect(Array.from(e.dataTransfer.files))
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
  }

  const removeNewImage = (index: number) => {
    setImageFiles((prev) => prev.filter((_, i) => i !== index))
    setImagePreviews((prev) => prev.filter((_, i) => i !== index))
  }

  const removeExistingImage = (url: string) => {
    setExistingImageUrls((prev) => prev.filter((u) => u !== url))
    setImagesToDelete((prev) => [...prev, url])
  }

  // Warehouse selection
  const toggleWarehouse = (warehouseId: string) => {
    setSelectedWarehouses((prev) => {
      if (prev.includes(warehouseId)) {
        return prev.filter((id) => id !== warehouseId)
      } else {
        return [...prev, warehouseId]
      }
    })
  }

  const selectAllWarehouses = () => {
    if (selectedWarehouses.length === warehouses.length) {
      setSelectedWarehouses([])
    } else {
      setSelectedWarehouses(warehouses.map((w) => w.id))
    }
  }

  // Form validation
  const isFormValid =
    name.trim() &&
    categoryId &&
    price &&
    parseFloat(price) > 0 &&
    selectedWarehouses.length > 0

  // Delete product
  const handleDelete = async () => {
    if (!productId) return

    setIsDeleting(true)
    try {
      await productService.delete(productId)
      toast.success("Producto eliminado correctamente")
      router.push("/admin/stock")
    } catch (err) {
      console.error("Error deleting product:", err)
      toast.error("Error al eliminar el producto")
    } finally {
      setIsDeleting(false)
      setDeleteDialogOpen(false)
    }
  }

  // Submit
  const handleSubmit = async () => {
    if (!isFormValid) return

    setIsSubmitting(true)
    try {
      const { createClient } = await import("@/lib/supabase/client")
      const supabase = createClient()

      // Handle images
      let finalImageUrls: string[] = [...existingImageUrls]

      // Delete removed images
      if (imagesToDelete.length > 0) {
        await Promise.all(
          imagesToDelete.map((url) =>
            uploadService.deleteImage(url).catch((err) => {
              console.error("Error deleting image:", err)
            })
          )
        )
      }

      // Upload new images
      if (imageFiles.length > 0) {
        const uploadPromises = imageFiles.map((file) =>
          uploadService.uploadProductImage(file)
        )
        const newUrls = await Promise.all(uploadPromises)
        finalImageUrls = [...finalImageUrls, ...newUrls]
      }

      if (isEditMode && productId) {
        // Update product (including discount/promo)
        await productService.update(productId, {
          name: name.trim(),
          description: description.trim() || null,
          categoryId: categoryId || undefined,
          subcategoryId: subcategoryId || null,
          imageUrls: finalImageUrls,
          price: parseFloat(price),
          sku: hasSkuBarcode && sku.trim() ? sku.trim() : null,
          barcode: hasSkuBarcode && barcode.trim() ? barcode.trim() : null,
          isActive,
          isOnDiscount,
          requiresBoxReturn,
          isPromo,
          discountPrice: discountPrice ? parseFloat(discountPrice) : null,
        })

        const existingIds = new Set(existingWarehouseProducts.map(item => item.warehouseId))
        const added = selectedWarehouses.filter(id => !existingIds.has(id))
        const removed = [...existingIds].filter(id => !selectedWarehouses.includes(id))

        if (added.length) {
          const { error } = await supabase.from("warehouse_products").upsert(
            added.map(warehouseId => ({
              warehouse_id: warehouseId, product_id: productId, is_available: true,
            })),
            { onConflict: "warehouse_id,product_id", ignoreDuplicates: true }
          )
          if (error) throw error
        }
        if (removed.length) {
          const { error } = await supabase.from("warehouse_products").delete()
            .eq("product_id", productId).in("warehouse_id", removed)
          if (error) throw error
        }

        toast.success("Producto actualizado correctamente")
      } else {
        // Create product (including discount/promo)
        const { data: product, error: productError } = await supabase
          .from("products")
          .insert({
            name: name.trim(),
            description: description.trim() || null,
            category_id: categoryId,
            subcategory_id: subcategoryId || null,
            image_urls: finalImageUrls,
            price: parseFloat(price),
            sku: hasSkuBarcode && sku.trim() ? sku.trim() : null,
            barcode: hasSkuBarcode && barcode.trim() ? barcode.trim() : null,
            is_active: true,
            is_on_discount: isOnDiscount,
            requires_box_return: requiresBoxReturn,
            is_promo: isPromo,
            discount_price: discountPrice ? parseFloat(discountPrice) : null,
          })
          .select()
          .single()

        if (productError) {
          throw productError
        }

        // Add to selected warehouses
        const warehouseProducts = selectedWarehouses.map((warehouseId) => ({
          warehouse_id: warehouseId,
          product_id: product.id,
          is_available: true,
        }))

        const { error: warehouseError } = await supabase
          .from("warehouse_products")
          .insert(warehouseProducts)

        if (warehouseError) {
          throw warehouseError
        }

        toast.success("Producto agregado correctamente")
      }

      router.push("/admin/stock")
    } catch (err) {
      console.error("Error saving product:", err)
      toast.error(isEditMode ? "Error al actualizar el producto" : "Error al crear el producto")
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isLoadingData) {
    return (
      <div className="flex flex-1 flex-col gap-4 px-4 py-[50px] mx-auto w-full max-w-[1200px]">
        <div className="flex items-center gap-4 mb-[25px]">
          <Button variant="ghost" size="icon" disabled>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-semibold">
              {isEditMode ? "Editar Producto" : "Agregar Producto"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isEditMode
                ? "Modifica la información del producto"
                : "Crea un nuevo producto y agrégalo al inventario"}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col gap-4 px-4 py-[50px] mx-auto w-full max-w-[1200px]">
      {/* Header */}
      <div className="flex items-center justify-between mb-[25px]">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push("/admin/stock")}
            className="cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-semibold">
              {isEditMode ? "Editar Producto" : "Agregar Producto"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isEditMode
                ? "Modifica la información del producto"
                : "Crea un nuevo producto y agrégalo al inventario"}
            </p>
          </div>
        </div>
        <div className="flex gap-3">
          {isEditMode && (
            <Button
              variant="outline"
              size="icon"
              onClick={() => setDeleteDialogOpen(true)}
              disabled={isSubmitting || isDeleting}
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => router.push("/admin/stock")}
            disabled={isSubmitting || isDeleting}
          >
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={!isFormValid || isSubmitting || isDeleting || isProcessingImages || reactivatingWarehouse}>
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Guardando...
              </>
            ) : isEditMode ? (
              "Guardar cambios"
            ) : (
              "Guardar producto"
            )}
          </Button>
        </div>
      </div>

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column */}
        <div className="space-y-6">
          {/* Status Card - only show in edit mode */}
          {isEditMode && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CirclePower className="h-5 w-5 text-muted-foreground" />
                  <CardTitle>Estado</CardTitle>
                </div>
                <CardDescription>
                  Estado general y disponibilidad por bodegón
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {selectedWarehouse && (
                  <div className="rounded-md border bg-muted/40 p-3">
                    <p className="text-xs text-muted-foreground">{selectedWarehouse.name}</p>
                    <p className="mt-1 text-sm font-semibold">
                      {isActive && currentWarehouseProduct?.isAvailable
                        ? "Disponible en este bodegón"
                        : "No disponible en este bodegón"}
                    </p>
                    {!currentWarehouseProduct?.isAvailable && (
                      <Button type="button" variant="outline" size="sm" className="mt-2"
                        disabled={!isActive || isSubmitting || isDeleting || reactivatingWarehouse}
                        onClick={() => void reactivateInWarehouse()}>
                        {reactivatingWarehouse ? "Activando…" : currentWarehouseProduct ? "Reactivar en este bodegón" : "Activar en este bodegón"}
                      </Button>
                    )}
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="isActive" className="cursor-pointer">
                      Estado general · {isActive ? "Activo" : "Inactivo"}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Este interruptor aplica a todos los bodegones.
                    </p>
                  </div>
                  <Switch
                    id="isActive"
                    checked={isActive}
                    onCheckedChange={setIsActive}
                    disabled={isSubmitting}
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {/* General Info Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Package className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Información General</CardTitle>
              </div>
              <CardDescription>
                Datos básicos del producto
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">
                  Nombre del producto <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  placeholder="Ej: Coca-Cola 2L"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Descripción</Label>
                <Textarea
                  id="description"
                  placeholder="Descripción del producto (opcional)"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="category">
                  Categoría <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={categoryId}
                  onValueChange={handleCategoryChange}
                  disabled={isSubmitting}
                >
                  <SelectTrigger id="category" className="w-full">
                    <SelectValue placeholder="Selecciona" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="subcategory">Subcategoría</Label>
                <Select
                  value={subcategoryId}
                  onValueChange={setSubcategoryId}
                  disabled={isSubmitting || !categoryId}
                >
                  <SelectTrigger id="subcategory" className="w-full">
                    <SelectValue placeholder="Selecciona" />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredSubcategories.map((subcategory) => (
                      <SelectItem key={subcategory.id} value={subcategory.id}>
                        {subcategory.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Imágenes</Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_IMAGE_TYPES.join(",")}
                  onChange={handleFileInputChange}
                  className="hidden"
                  multiple
                  disabled={isSubmitting || isProcessingImages}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  // Sin `capture` y con un tipo no-imagen para que Chrome en Android
                  // muestre el menú con Cámara y apps (Foto Producto) en vez de la
                  // galería de fotos. handleFileSelect descarta lo que no sea imagen.
                  accept="image/*,application/octet-stream"
                  onChange={handleFileInputChange}
                  className="hidden"
                  disabled={isSubmitting || isProcessingImages}
                />

                {(existingImageUrls.length > 0 || imagePreviews.length > 0) && (
                  <div className="grid grid-cols-4 gap-2 mb-2">
                    {/* Existing images */}
                    {existingImageUrls.map((url, index) => (
                      <div
                        key={`existing-${index}`}
                        className="relative aspect-square rounded-lg overflow-hidden bg-muted group"
                      >
                        <Image
                          src={url}
                          alt={`Image ${index + 1}`}
                          fill
                          className="object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removeExistingImage(url)}
                          className="absolute top-1 right-1 p-1 rounded-full bg-destructive text-white opacity-0 group-hover:opacity-100 transition-opacity"
                          disabled={isSubmitting}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {/* New images */}
                    {imagePreviews.map((preview, index) => (
                      <div
                        key={`new-${index}`}
                        className="relative aspect-square rounded-lg overflow-hidden bg-muted group"
                      >
                        <Image
                          src={preview}
                          alt={`Preview ${index + 1}`}
                          fill
                          className="object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removeNewImage(index)}
                          className="absolute top-1 right-1 p-1 rounded-full bg-destructive text-white opacity-0 group-hover:opacity-100 transition-opacity"
                          disabled={isSubmitting}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {totalImages < MAX_IMAGES && (
                  <div className="space-y-2">
                    <div
                      onClick={() => {
                        if (!isSubmitting && !isProcessingImages) fileInputRef.current?.click()
                      }}
                      onDrop={handleDrop}
                      onDragOver={handleDragOver}
                      className={`border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors ${
                        isSubmitting || isProcessingImages
                          ? "opacity-50 cursor-not-allowed"
                          : "hover:border-primary/50"
                      }`}
                    >
                      {isProcessingImages ? (
                        <Loader2 className="h-6 w-6 mx-auto text-muted-foreground mb-2 animate-spin" />
                      ) : (
                        <Upload className="h-6 w-6 mx-auto text-muted-foreground mb-2" />
                      )}
                      <p className="text-sm text-muted-foreground">
                        {isProcessingImages ? (
                          "Optimizando imagen..."
                        ) : (
                          <>
                            Arrastra imágenes o{" "}
                            <span className="text-primary">selecciona archivos</span>
                          </>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        PNG, JPG, GIF o WEBP ({MAX_IMAGES - totalImages} restantes)
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={isSubmitting || isProcessingImages}
                    >
                      <Camera className="h-4 w-4 mr-2" />
                      Tomar foto
                    </Button>
                    {canTransferPhoto && photoLaunch && photoLaunch.productId === productId &&
                    !isProcessingImages && !isSubmitting ? (
                      <Button asChild variant="outline" className="w-full">
                        <a href={photoLaunch.url} onClick={(event) => {
                          if (Date.now() >= photoLaunch.expiresAt) {
                            event.preventDefault()
                            setPhotoLaunch(null)
                            setPendingPhotoTransferId(null)
                            return
                          }
                          setPendingPhotoTransferId(photoLaunch.id)
                        }}>
                          <Aperture className="h-4 w-4 mr-2" />
                          Abrir Foto Producto
                        </a>
                      </Button>
                    ) : canTransferPhoto && productId ? (
                      <Button type="button" variant="outline" className="w-full" disabled>
                        <Aperture className="h-4 w-4 mr-2" />
                        Abrir Foto Producto
                      </Button>
                    ) : fotoProductoUrl && (
                      <Button asChild variant="outline" className="w-full">
                        <a href={fotoProductoUrl}>
                          <Aperture className="h-4 w-4 mr-2" />
                          Abrir Foto Producto
                        </a>
                      </Button>
                    )}
                    {photoTransferId && (
                      <p className="text-sm text-muted-foreground">
                        Toca «Usar en Llanero Web» en Foto Producto para adjuntar la foto.
                      </p>
                    )}
                  </div>
                )}

                {imageError && (
                  <p className="text-sm text-destructive">{imageError}</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Price Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Precio</CardTitle>
              </div>
              <CardDescription>
                Precio base del producto
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="price">
                  Precio <span className="text-destructive">*</span>
                </Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                    $
                  </span>
                  <Input
                    id="price"
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="0.00"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    disabled={isSubmitting}
                    className="pl-7"
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Precio del producto en todos los bodegones
                </p>
              </div>

              {/* Promo switch */}
              <div className="flex items-center justify-between">
                <Label htmlFor="isPromo" className="cursor-pointer">
                  Promoción
                </Label>
                <Switch
                  id="isPromo"
                  checked={isPromo}
                  onCheckedChange={setIsPromo}
                  disabled={isSubmitting}
                />
              </div>

              {/* Discount switch */}
              <div className="flex items-center justify-between">
                <Label htmlFor="isOnDiscount" className="cursor-pointer">
                  Descuento
                </Label>
                <Switch
                  id="isOnDiscount"
                  checked={isOnDiscount}
                  onCheckedChange={setIsOnDiscount}
                  disabled={isSubmitting}
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="requiresBoxReturn">Requiere devolución de caja al bodegón</Label>
                  <p id="box-return-help" className="text-sm text-muted-foreground">
                    Con delivery, el cliente entrega la caja vacía al repartidor y se aplica el recargo del bodegón.
                  </p>
                </div>
                <Switch
                  id="requiresBoxReturn"
                  checked={requiresBoxReturn}
                  onCheckedChange={setRequiresBoxReturn}
                  aria-describedby="box-return-help"
                />
              </div>

              {/* Discount price input */}
              {isOnDiscount && (
                <div className="space-y-2">
                  <Label htmlFor="discountPrice">
                    Precio con descuento <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                      $
                    </span>
                    <Input
                      id="discountPrice"
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="0.00"
                      value={discountPrice}
                      onChange={(e) => setDiscountPrice(e.target.value)}
                      disabled={isSubmitting}
                      className="pl-7"
                    />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Inventory Card (SKU/Barcode) */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Barcode className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Inventario</CardTitle>
              </div>
              <CardDescription>
                Identificadores del producto
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="hasSkuBarcode"
                  checked={hasSkuBarcode}
                  onCheckedChange={(checked) => setHasSkuBarcode(checked as boolean)}
                  disabled={isSubmitting}
                  className="cursor-pointer"
                />
                <Label htmlFor="hasSkuBarcode" className="cursor-pointer">
                  Este producto tiene un SKU o Código de barras
                </Label>
              </div>

              {hasSkuBarcode && (
                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div className="space-y-2">
                    <Label htmlFor="sku">SKU</Label>
                    <Input
                      id="sku"
                      placeholder="Ej: COCA-2L-001"
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="barcode">Código de barras</Label>
                    <Input
                      id="barcode"
                      placeholder="Ej: 7501055300167"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      disabled={isSubmitting}
                    />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Availability Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Store className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Disponibilidad</CardTitle>
              </div>
              <CardDescription>
                Selecciona los bodegones donde estará disponible{" "}
                <span className="text-destructive">*</span>
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-end mb-3">
                <Button
                  variant="link"
                  size="sm"
                  onClick={selectAllWarehouses}
                  disabled={isSubmitting}
                  className="text-xs h-auto p-0"
                >
                  {selectedWarehouses.length === warehouses.length
                    ? "Deseleccionar todos"
                    : "Seleccionar todos"}
                </Button>
              </div>
              <div className="space-y-2">
                {warehouses.map((warehouse) => {
                  const isSelected = selectedWarehouses.includes(warehouse.id)
                  return (
                    <div
                      key={warehouse.id}
                      className={`flex items-center space-x-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                        isSelected
                          ? "border-primary bg-muted/30"
                          : "hover:bg-muted/50"
                      }`}
                      onClick={() => !isSubmitting && toggleWarehouse(warehouse.id)}
                    >
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => toggleWarehouse(warehouse.id)}
                        onClick={(e) => e.stopPropagation()}
                        disabled={isSubmitting}
                        className="cursor-pointer"
                      />
                      <div className="relative h-8 w-8 rounded overflow-hidden bg-muted flex items-center justify-center">
                        {warehouse.logoUrl ? (
                          <Image
                            src={warehouse.logoUrl}
                            alt={warehouse.name}
                            fill
                            className="object-cover"
                          />
                        ) : (
                          <Store className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <span className="font-medium flex-1">{warehouse.name}</span>
                    </div>
                  )
                })}

                {warehouses.length === 0 && (
                  <p className="text-center text-muted-foreground py-4">
                    No hay bodegones disponibles
                  </p>
                )}
              </div>

              {selectedWarehouses.length > 0 && (
                <p className="text-sm text-muted-foreground mt-4">
                  {selectedWarehouses.length} bodegón(es) seleccionado(s)
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar producto?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción eliminará permanentemente <strong>{name}</strong> y lo
              removerá de todos los bodegones donde esté disponible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Eliminando...
                </>
              ) : (
                "Eliminar"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
