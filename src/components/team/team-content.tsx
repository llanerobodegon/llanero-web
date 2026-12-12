"use client"

import { useState, useMemo, useEffect } from "react"
import { toast } from "sonner"
import { Plus, Users, Search, X, Loader2, Check, Eye, EyeOff } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { DataTable } from "@/src/components/team/data-table"
import { getColumns } from "@/src/components/team/columns"
import { TeamSkeleton } from "@/src/components/team/team-skeleton"
import { EmptyState } from "@/components/empty-state"
import {
  useTeamViewModel,
  TeamMember,
  CreateTeamMemberData,
} from "@/src/viewmodels/useTeamViewModel"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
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
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { getRoleLabel, getFullName } from "@/src/services/team.service"
import { cn } from "@/lib/utils"
import { normalizeSellerPhone } from "@/lib/supabase/seller-login"
import { useWarehouseContext } from "@/src/contexts/warehouse-context"

// Phone codes for Venezuela
const PHONE_CODES = ["0412", "0414", "0416", "0422", "0424", "0426"]

export function TeamContent() {
  const { warehouses: availableWarehouses, selectedWarehouse, setSelectedWarehouse, isLoading: loadingBodegones } = useWarehouseContext()
  const {
    teamMembers,
    roles,
    warehouses,
    isLoading,
    error,
    pagination,
    filters,
    setPage,
    setPageSize,
    setFilters,
    createTeamMember,
    updateTeamMember,
    revokeTeamMemberAccess,
  } = useTeamViewModel()

  // Current user state
  const [currentUserId, setCurrentUserId] = useState<string | undefined>(undefined)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data }) => {
      setCurrentUserId(data.user?.id)
    })
  }, [])

  // Drawer state
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null)

  // Form state
  const [roleId, setRoleId] = useState<number | null>(null)
  const [selectedWarehouses, setSelectedWarehouses] = useState<string[]>([])
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [savedAccess, setSavedAccess] = useState<{ login: string; password: string } | null>(null)

  const copyAccess = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success("Copiado al portapapeles")
    } catch {
      toast.error("Selecciona el texto y cópialo manualmente")
    }
  }
  const [showPassword, setShowPassword] = useState(false)
  const [phoneCode, setPhoneCode] = useState("0414")
  const [phone, setPhone] = useState("")
  const [isActive, setIsActive] = useState(true)

  // Warehouse popover state
  const [warehousePopoverOpen, setWarehousePopoverOpen] = useState(false)

  // Delete dialog state
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false)
  const [memberToRevoke, setMemberToRevoke] = useState<TeamMember | null>(null)
  const [isRevoking, setIsRevoking] = useState(false)

  // Search state
  const [searchQuery, setSearchQuery] = useState("")

  // Filtered data
  const filteredMembers = useMemo(() => {
    if (!searchQuery) return teamMembers
    const query = searchQuery.toLowerCase()
    return teamMembers.filter((member) => {
      const fullName = getFullName(member).toLowerCase()
      return (
        fullName.includes(query) ||
        member.email.toLowerCase().includes(query) ||
        `${member.phoneCode ?? ""}${member.phone ?? ""}`.includes(query.replace(/\s/g, ""))
      )
    })
  }, [teamMembers, searchQuery])

  // Reset form
  const resetForm = () => {
    setRoleId(roles.find((role) => role.name === "seller")?.id ?? null)
    setSelectedWarehouses([])
    setFirstName("")
    setLastName("")
    setEmail("")
    setPassword("")
    setShowPassword(false)
    setPhoneCode("0414")
    setPhone("")
    setIsActive(true)
    setEditingMember(null)
  }

  const openCreateDrawer = () => {
    resetForm()
    setIsDrawerOpen(true)
  }

  const openEditDrawer = (member: TeamMember) => {
    setEditingMember(member)
    setRoleId(member.roleId)
    setSelectedWarehouses(member.warehouses.map((w) => w.id))
    setFirstName(member.firstName)
    setLastName(member.lastName)
    setEmail(member.email)
    setPassword("")
    setPhoneCode(member.phoneCode || "0414")
    setPhone(member.phone || "")
    setIsActive(member.isActive)
    setIsDrawerOpen(true)
  }

  const handleCloseDrawer = () => {
    if (isSubmitting) return
    setIsDrawerOpen(false)
    resetForm()
  }

  // Toggle warehouse selection
  const toggleWarehouse = (warehouseId: string) => {
    setSelectedWarehouses((prev) =>
      prev.includes(warehouseId)
        ? prev.filter((id) => id !== warehouseId)
        : [...prev, warehouseId]
    )
  }

  // Select all warehouses
  const selectAllWarehouses = () => {
    setSelectedWarehouses(warehouses.map((w) => w.id))
  }

  // Clear all warehouses
  const clearAllWarehouses = () => {
    setSelectedWarehouses([])
  }

  const isSeller = roles.find((role) => role.id === roleId)?.name === "seller"
  const login = isSeller
    ? normalizeSellerPhone(phoneCode + phone)?.replace(/^\+58/, "0") ?? ""
    : email.trim()
  const hasLogin = isSeller
    ? selectedWarehouses.length > 0 && Boolean(normalizeSellerPhone(`${phoneCode}${phone}`))
    : Boolean(email.trim())
  const isFormValid = roleId && firstName.trim() && lastName.trim() && hasLogin
    && (password.length >= 8 || (editingMember && password.length === 0))

  const generatePassword = () => {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    setPassword(Array.from(bytes, byte => alphabet[byte & 31]).join(""))
    setShowPassword(true)
  }

  const passwordField = (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="team-password">
          {editingMember ? "Nueva contraseña" : <>Contraseña <span className="text-destructive">*</span></>}
        </Label>
        {isSeller && (
          <Button type="button" size="sm" variant="outline" disabled={isSubmitting} onClick={generatePassword}>
            Generar nueva
          </Button>
        )}
      </div>
      <div className="relative">
        <Input
          id="team-password"
          className="pr-10"
          type={showPassword ? "text" : "password"}
          placeholder="Mínimo 8 caracteres"
          value={password}
          autoComplete="new-password"
          onChange={(e) => setPassword(e.target.value)}
          disabled={isSubmitting}
        />
        <button
          type="button"
          aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
          onClick={() => setShowPassword(!showPassword)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
        >
          {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {password && password.length < 8 && (
        <p className="text-xs text-destructive">
          La contraseña debe tener al menos 8 caracteres
        </p>
      )}
    </div>
  )

  const handleSubmit = async () => {
    if (!isFormValid || !roleId) return

    setIsSubmitting(true)
    try {
      const data: CreateTeamMemberData = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        ...((!editingMember || (isSeller && password)) && { password }),
        phoneCode: phone ? phoneCode : null,
        phone: phone || null,
        roleId,
        isActive,
        warehouseIds: selectedWarehouses,
      }

      if (editingMember) {
        await updateTeamMember(editingMember.id, data)
        toast.success("Miembro actualizado correctamente")
      } else {
        await createTeamMember(data)
        toast.success("Miembro agregado correctamente")
      }

      if (data.password) setSavedAccess({ login, password: data.password })
      handleCloseDrawer()
    } catch (err) {
      console.error("Error saving team member:", err)
      const errorMessage = err instanceof Error ? err.message : "Error al guardar el miembro"
      toast.error(errorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRevokeClick = (member: TeamMember) => {
    setMemberToRevoke(member)
    setRevokeDialogOpen(true)
  }

  const handleConfirmRevoke = async () => {
    if (!memberToRevoke) return

    setIsRevoking(true)
    try {
      await revokeTeamMemberAccess(memberToRevoke.id)
      toast.success("Acceso retirado")
      setRevokeDialogOpen(false)
      setMemberToRevoke(null)
    } catch (err) {
      console.error("Error revoking team access:", err)
      toast.error(err instanceof Error ? err.message : "No se pudo retirar el acceso")
    } finally {
      setIsRevoking(false)
    }
  }

  const columns = useMemo(
    () =>
      getColumns({
        onEdit: openEditDrawer,
        onRevoke: handleRevokeClick,
        currentUserId,
      }),
    [currentUserId]
  )

  if (error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-4">
        <p className="text-destructive mb-4">{error}</p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          Reintentar
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col gap-4 px-4 py-[50px] mx-auto w-full max-w-[1200px]">
      {/* Title Section */}
      <div className="mb-[25px]">
        <h1 className="text-2xl font-semibold">
          Equipo{" "}
          <span className="text-muted-foreground font-normal">
            ({pagination.totalCount})
          </span>
        </h1>
        <p className="text-sm text-muted-foreground">
          Gestiona los miembros de tu equipo
        </p>
      </div>

      {/* Action Section */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar miembro..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={filters.roleId?.toString() ?? "all"}
          onValueChange={(value) => setFilters(value === "all" ? {} : { roleId: Number(value) })}
          disabled={isLoading || roles.length === 0}
        >
          <SelectTrigger aria-label="Filtrar por rol" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los roles</SelectItem>
            {roles.map((role) => (
              <SelectItem key={role.id} value={String(role.id)}>
                {getRoleLabel(role.name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={selectedWarehouse?.id ?? "all"}
          onValueChange={(value) => {
            setPage(1)
            setSelectedWarehouse(availableWarehouses.find((warehouse) => warehouse.id === value) ?? null)
          }}
          disabled={loadingBodegones || isLoading || availableWarehouses.length === 0}
        >
          <SelectTrigger aria-label="Filtrar por bodegón" className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los bodegones</SelectItem>
            {availableWarehouses.map((warehouse) => (
              <SelectItem key={warehouse.id} value={warehouse.id}>{warehouse.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={openCreateDrawer} className="ml-auto" disabled={isLoading}>
          <Plus />
          Agregar miembro
        </Button>
      </div>

      {isLoading ? (
        <TeamSkeleton />
      ) : filteredMembers.length === 0 && (searchQuery || filters.roleId !== undefined || selectedWarehouse) ? (
        <div className="rounded-lg border bg-background p-8 text-center">
          <p className="text-muted-foreground">
            No se encontraron miembros con los filtros aplicados
          </p>
          <Button
            variant="link"
            onClick={() => {
              setSearchQuery("")
              setFilters({})
              setSelectedWarehouse(null)
            }}
            className="mt-2"
          >
            Limpiar filtros
          </Button>
        </div>
      ) : teamMembers.length === 0 ? (
        <div className="rounded-lg border bg-background">
          <EmptyState
            icon={Users}
            title="No hay miembros en el equipo"
            description="Agrega miembros a tu equipo para gestionar tus bodegones"
            actionLabel="Agregar miembro"
            onAction={openCreateDrawer}
          />
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={filteredMembers}
          pagination={pagination}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      )}

      {/* Create/Edit Drawer */}
      <Sheet open={!!savedAccess} onOpenChange={(open) => { if (!open) setSavedAccess(null) }}>
        <SheetContent side="right" className="gap-5 p-6">
          <SheetHeader>
            <SheetTitle>Acceso guardado</SheetTitle>
            <SheetDescription>
              Copia los datos para enviarlos en privado. Al cerrar, la contraseña dejará de estar disponible aquí.
            </SheetDescription>
          </SheetHeader>
          {savedAccess && (
            <>
              <div className="space-y-1 rounded-lg bg-muted p-4 text-sm">
                <p>Usuario</p>
                <p className="select-all break-all font-medium">{savedAccess.login}</p>
                <p className="pt-3">Contraseña nueva</p>
                <p className="select-all whitespace-pre-wrap break-all font-mono">{savedAccess.password}</p>
              </div>
              <Button onClick={() => copyAccess(`Usuario: ${savedAccess.login}\nContraseña: ${savedAccess.password}`)}>
                Copiar usuario y contraseña
              </Button>
              <Button variant="outline" onClick={() => setSavedAccess(null)}>Cerrar</Button>
            </>
          )}
        </SheetContent>
      </Sheet>
      <Sheet open={isDrawerOpen} onOpenChange={(open) => { if (!open) handleCloseDrawer() }}>
        <SheetContent side="right" className="flex flex-col gap-0">
          <SheetHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Users className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <SheetTitle>
                    {editingMember ? "Editar Miembro" : "Agregar Miembro"}
                  </SheetTitle>
                  <SheetDescription>
                    {editingMember
                      ? "Modifica la información del miembro"
                      : "Agrega un nuevo miembro al equipo"}
                  </SheetDescription>
                </div>
              </div>
              <button
                onClick={handleCloseDrawer}
                className="p-1.5 rounded-full bg-muted hover:bg-muted/80 cursor-pointer transition-colors"
              >
                <X className="size-4" />
              </button>
            </div>
          </SheetHeader>

          <Separator />

          {editingMember && (
            <div className="flex items-center gap-3 border-b bg-muted/40 px-6 py-3">
              <div className="min-w-0 flex-1 text-sm">
                <p className="text-xs text-muted-foreground">{isSeller ? "Teléfono de acceso" : "Correo de acceso"}</p>
                <p className="select-all break-all font-medium">{login || "Sin dato válido"}</p>

              </div>
              <Button size="sm" variant="outline" disabled={!login} onClick={() => copyAccess(login)}>Copiar</Button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-6 py-6">
            <div className="space-y-6">
              {editingMember && isSeller && (
                <div className="space-y-2 border-b pb-4">
                  {passwordField}
                  <p className="text-xs text-muted-foreground">
                    {password
                      ? "Al guardar, la nueva clave reemplazará la anterior y se cerrarán las sesiones del vendedor. Luego podrás copiar ambos datos."
                      : "Si olvidó su clave, genera una nueva. Deja el campo vacío para conservar la actual."}
                  </p>
                </div>
              )}
              {/* Role Selection */}
              <div className="space-y-2">
                <Label>
                  Rol <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={roleId?.toString() || ""}
                  onValueChange={(value) => {
                    setRoleId(Number(value))
                    if (editingMember) {
                      setPassword("")
                      setShowPassword(false)
                    }
                  }}
                  disabled={isSubmitting}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecciona un rol" />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((role) => (
                      <SelectItem key={role.id} value={role.id.toString()}>
                        {getRoleLabel(role.name)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Warehouse Selection */}
              <div className="space-y-2">
                <Label>Bodegones</Label>
                <Popover open={warehousePopoverOpen} onOpenChange={setWarehousePopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={warehousePopoverOpen}
                      className="w-full justify-between font-normal"
                      disabled={isSubmitting}
                    >
                      {selectedWarehouses.length === 0
                        ? "Seleccionar bodegones"
                        : selectedWarehouses.length === warehouses.length
                        ? "Todos los bodegones"
                        : `${selectedWarehouses.length} bodegón(es) seleccionado(s)`}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-full p-0" align="start">
                    <Command>
                      <CommandInput placeholder="Buscar bodegón..." />
                      <CommandList>
                        <CommandEmpty>No se encontraron bodegones.</CommandEmpty>
                        <CommandGroup>
                          <CommandItem
                            onSelect={() => {
                              if (selectedWarehouses.length === warehouses.length) {
                                clearAllWarehouses()
                              } else {
                                selectAllWarehouses()
                              }
                            }}
                            className="font-medium"
                          >
                            <div
                              className={cn(
                                "mr-2 flex h-4 w-4 items-center justify-center rounded-sm border border-primary",
                                selectedWarehouses.length === warehouses.length
                                  ? "bg-primary text-primary-foreground"
                                  : "opacity-50"
                              )}
                            >
                              {selectedWarehouses.length === warehouses.length && (
                                <Check className="h-3 w-3" />
                              )}
                            </div>
                            Todos los bodegones
                          </CommandItem>
                          {warehouses.map((warehouse) => (
                            <CommandItem
                              key={warehouse.id}
                              onSelect={() => toggleWarehouse(warehouse.id)}
                            >
                              <div
                                className={cn(
                                  "mr-2 flex h-4 w-4 items-center justify-center rounded-sm border border-primary",
                                  selectedWarehouses.includes(warehouse.id)
                                    ? "bg-primary text-primary-foreground"
                                    : "opacity-50"
                                )}
                              >
                                {selectedWarehouses.includes(warehouse.id) && (
                                  <Check className="h-3 w-3" />
                                )}
                              </div>
                              {warehouse.name}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                {selectedWarehouses.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {selectedWarehouses.map((id) => {
                      const warehouse = warehouses.find((w) => w.id === id)
                      return warehouse ? (
                        <Badge key={id} variant="secondary" className="text-xs">
                          {warehouse.name}
                        </Badge>
                      ) : null
                    })}
                  </div>
                )}
              </div>

              {/* First Name */}
              <div className="space-y-2">
                <Label>
                  Nombre <span className="text-destructive">*</span>
                </Label>
                <Input
                  placeholder="Nombre"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              {/* Last Name */}
              <div className="space-y-2">
                <Label>
                  Apellido <span className="text-destructive">*</span>
                </Label>
                <Input
                  placeholder="Apellido"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              {/* Email */}
              <div className="space-y-2">
                <Label>
                  Correo electrónico {isSeller ? "(opcional)" : <span className="text-destructive">*</span>}
                </Label>
                <Input
                  type="email"
                  placeholder="correo@ejemplo.com"
                  value={email}
                  autoComplete="off"
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isSubmitting || !!editingMember}
                />
                {editingMember && (
                  <p className="text-xs text-muted-foreground">
                    El correo no puede ser modificado
                  </p>
                )}
              </div>

              {!editingMember && passwordField}

              {/* Phone */}
              <div className="space-y-2">
                <Label>Teléfono {isSeller && <span className="text-destructive">*</span>}</Label>
                <div className="flex gap-2">
                  <Select
                    value={phoneCode}
                    onValueChange={setPhoneCode}
                    disabled={isSubmitting}
                  >
                    <SelectTrigger className="w-24">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PHONE_CODES.map((code) => (
                        <SelectItem key={code} value={code}>
                          {code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    placeholder="1234567"
                    inputMode="numeric"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 7))}
                    disabled={isSubmitting}
                    className="flex-1"
                  />
                </div>
              </div>

              {/* Active status */}
              <div className="space-y-2">
                <Label>Estado</Label>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">
                    Miembro activo
                  </span>
                  <Switch
                    checked={isActive}
                    onCheckedChange={setIsActive}
                    disabled={isSubmitting}
                  />
                </div>
              </div>
            </div>
          </div>

          <SheetFooter className="border-t pt-4">
            <div className="flex gap-3 w-full">
              <Button
                variant="outline"
                className="flex-1"
                onClick={handleCloseDrawer}
                disabled={isSubmitting}
              >
                Cancelar
              </Button>
              <Button
                className="flex-1"
                onClick={handleSubmit}
                disabled={!isFormValid || isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {editingMember ? "Guardando..." : "Agregando..."}
                  </>
                ) : editingMember ? (
                  "Guardar cambios"
                ) : (
                  "Agregar Miembro"
                )}
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Confirmation dialog */}
      <AlertDialog open={revokeDialogOpen} onOpenChange={(open) => !isRevoking && setRevokeDialogOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Retirar acceso?</AlertDialogTitle>
            <AlertDialogDescription>
              Se cerrarán las sesiones y se desactivarán los avisos de pedidos de{" "}
              <strong>
                {memberToRevoke && getFullName(memberToRevoke)}
              </strong>.{" "}
              El historial del equipo se conserva.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isRevoking}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmRevoke}
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={isRevoking}
            >
              {isRevoking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Retirando acceso…
                </>
              ) : (
                "Retirar acceso"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
