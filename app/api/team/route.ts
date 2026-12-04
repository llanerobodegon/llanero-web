import { createClient } from "@supabase/supabase-js"
import { NextRequest, NextResponse } from "next/server"
import { getActiveStaff } from "@/lib/supabase/admin-access"
import { parsePanelRole } from "@/lib/supabase/panel-role"
import { internalSellerEmail, isInternalSellerEmail, normalizeSellerPhone } from "@/lib/supabase/seller-login"
import { randomUUID } from "node:crypto"
import { parseAdminOrderId } from "@/src/lib/admin-order-link"

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Missing env vars:", {
      hasUrl: !!supabaseUrl,
      hasKey: !!serviceRoleKey
    })
    throw new Error("Missing Supabase environment variables")
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

export async function DELETE(request: NextRequest) {
  try {
    const staff = await getActiveStaff()
    if (!staff?.isAdmin) return NextResponse.json({ error: "Acceso denegado" }, { status: 403 })
    const supabaseAdmin = getSupabaseAdmin()

    const { searchParams } = new URL(request.url)
    const userId = searchParams.get("id")

    if (!userId) {
      return NextResponse.json(
        { error: "ID de usuario requerido" },
        { status: 400 }
      )
    }
    const { data: target } = await supabaseAdmin.from("users").select("role_id").eq("id", userId).maybeSingle()
    const { data: role } = await supabaseAdmin.from("roles").select("name").eq("id", target?.role_id ?? 0).maybeSingle()
    if (userId === staff.user.id || !parsePanelRole(role?.name)) {
      return NextResponse.json({ error: "Miembro del equipo no válido" }, { status: 400 })
    }

    // Delete warehouse assignments first
    await supabaseAdmin
      .from("warehouse_users")
      .delete()
      .eq("user_id", userId)

    // Delete user from users table
    const { error: deleteUserError } = await supabaseAdmin
      .from("users")
      .delete()
      .eq("id", userId)

    if (deleteUserError) {
      console.error("Error deleting user profile:", deleteUserError)
      return NextResponse.json(
        { error: "Error al eliminar el perfil del usuario" },
        { status: 500 }
      )
    }

    // Delete user from auth
    const { error: deleteAuthError } = await supabaseAdmin.auth.admin.deleteUser(userId)

    if (deleteAuthError) {
      console.error("Error deleting auth user:", deleteAuthError)
      return NextResponse.json(
        { error: "Error al eliminar el usuario de autenticación" },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true }, { status: 200 })
  } catch (error) {
    console.error("Unexpected error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error inesperado" },
      { status: 500 }
    )
  }
}

export async function PATCH(request: NextRequest) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Acceso denegado" }, { status: 403 })
  }
  const staff = await getActiveStaff()
  if (!staff?.isAdmin) return NextResponse.json({ error: "Acceso denegado" }, { status: 403 })
  const body = await request.json().catch(() => null)
  const id = parseAdminOrderId(body?.id)
  if (!id || typeof body?.password !== "string" || body.password.length < 8 || body.password.length > 256) {
    return NextResponse.json({ error: "Ingresa una contraseña de al menos 8 caracteres" }, { status: 400 })
  }
  const admin = getSupabaseAdmin()
  const { data: seller } = await admin.from("users").select("id, roles!inner(name)")
    .eq("id", id).eq("roles.name", "seller").maybeSingle()
  if (!seller) return NextResponse.json({ error: "Vendedora no encontrada" }, { status: 404 })
  const { error } = await admin.auth.admin.updateUserById(id, { password: body.password })
  if (error) {
    console.error("Could not reset seller password", error.code)
    return NextResponse.json({ error: "No se pudo cambiar la contraseña" }, { status: 500 })
  }
  const { error: sessionError } = await admin.rpc("close_seller_sessions", { p_user_id: id })
  if (sessionError) {
    console.error("Could not close seller sessions after password reset", sessionError.code)
    return NextResponse.json({ error: "Se cambió la contraseña, pero no se pudieron cerrar las sesiones" }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}

export async function POST(request: NextRequest) {
  try {
    const staff = await getActiveStaff()
    if (!staff?.isAdmin) return NextResponse.json({ error: "Acceso denegado" }, { status: 403 })
    const supabaseAdmin = getSupabaseAdmin()

    const body = await request.json()
    const {
      firstName,
      lastName,
      email,
      password,
      phoneCode,
      phone,
      roleId,
      isActive,
      warehouseIds,
    } = body

    // Validate required fields
    if (!firstName || !lastName || !roleId || typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { error: "Faltan campos requeridos" },
        { status: 400 }
      )
    }

    // Get role name for metadata
    const { data: roleData } = await supabaseAdmin
      .from("roles")
      .select("name")
      .eq("id", roleId)
      .single()

    const roleName = parsePanelRole(roleData?.name)
    if (!roleName) {
      return NextResponse.json({ error: "Rol de equipo no válido" }, { status: 400 })
    }
    const contactEmail = typeof email === "string" ? email.trim() : ""
    if ((!contactEmail && roleName !== "seller") || isInternalSellerEmail(contactEmail)) {
      return NextResponse.json({ error: "Ingresa un correo válido para esta cuenta" }, { status: 400 })
    }
    const sellerPhone = roleName === "seller" ? normalizeSellerPhone(`${phoneCode ?? ""}${phone ?? ""}`) : null
    if (roleName === "seller") {
      if (!sellerPhone) {
        return NextResponse.json({ error: "Ingresa un teléfono venezolano válido" }, { status: 400 })
      }
      if (!Array.isArray(warehouseIds) || warehouseIds.length === 0) {
        return NextResponse.json({ error: "Selecciona al menos un bodegón para la vendedora" }, { status: 400 })
      }
      const { data: warehouses, error } = await supabaseAdmin.from("warehouses").select("id").in("id", warehouseIds)
      if (error || warehouses.length !== new Set(warehouseIds).size || warehouseIds.length !== warehouses.length) {
        return NextResponse.json({ error: "Revisa los bodegones seleccionados" }, { status: 400 })
      }
      const { count, error: phoneError } = await supabaseAdmin.from("users").select("id", { count: "exact", head: true })
        .eq("seller_login_phone", sellerPhone)
      if (phoneError) return NextResponse.json({ error: "No se pudo verificar el teléfono" }, { status: 503 })
      if (count) return NextResponse.json({ error: "El teléfono ya está registrado en Equipo" }, { status: 409 })
    }

    const loginEmail = contactEmail || internalSellerEmail(randomUUID())
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: loginEmail,
      password,
      email_confirm: true,
      user_metadata: {
        name: `${firstName} ${lastName}`,
        first_name: firstName,
        last_name: lastName,
        role: roleName,
      },
    })

    if (authError) {
      console.error("Error creating user:", authError)
      console.error("Auth error details:", JSON.stringify(authError, null, 2))
      if (authError.message?.includes("already been registered")) {
        return NextResponse.json(
          { error: "Este correo ya está registrado" },
          { status: 400 }
        )
      }
      return NextResponse.json(
        { error: `Error al crear el usuario: ${authError.message}` },
        { status: 500 }
      )
    }

    console.log("User created successfully:", authData.user.id)

    const userId = authData.user.id
    async function rollbackSeller() {
      if (roleName !== "seller") return
      const { error } = await supabaseAdmin.auth.admin.deleteUser(userId)
      if (error) console.error("Could not roll back seller creation", error.message)
    }

    // Check if user was created by trigger, if not insert manually
    const { data: existingUser } = await supabaseAdmin
      .from("users")
      .select("id")
      .eq("id", userId)
      .single()

    if (existingUser) {
      // Update the user record that was auto-created by the trigger
      const { error: updateError } = await supabaseAdmin
        .from("users")
        .update({
          first_name: firstName,
          last_name: lastName,
          phone_code: phoneCode || null,
          phone: phone || null,
          seller_login_phone: sellerPhone,
          role_id: roleId,
          is_active: isActive ?? true,
        })
        .eq("id", userId)

      if (updateError) {
        await rollbackSeller()
        if (updateError.code === "23505" && sellerPhone) {
          return NextResponse.json({ error: "El teléfono ya está registrado en Equipo" }, { status: 409 })
        }
        console.error("Error updating user:", updateError)
        return NextResponse.json(
          { error: "Error al actualizar el usuario" },
          { status: 500 }
        )
      }
    } else {
      // Insert user manually (trigger may have failed or be disabled)
      const { error: insertError } = await supabaseAdmin
        .from("users")
        .insert({
          id: userId,
          first_name: firstName,
          last_name: lastName,
          email: loginEmail,
          phone_code: phoneCode || null,
          phone: phone || null,
          seller_login_phone: sellerPhone,
          role_id: roleId,
          is_active: isActive ?? true,
        })

      if (insertError) {
        await rollbackSeller()
        if (insertError.code === "23505" && sellerPhone) {
          return NextResponse.json({ error: "El teléfono ya está registrado en Equipo" }, { status: 409 })
        }
        console.error("Error inserting user:", insertError)
        return NextResponse.json(
          { error: "Error al crear el perfil del usuario" },
          { status: 500 }
        )
      }
    }

    // Assign warehouses if provided
    if (warehouseIds && warehouseIds.length > 0) {
      const warehouseAssignments = warehouseIds.map((warehouseId: string) => ({
        user_id: userId,
        warehouse_id: warehouseId,
      }))

      const { error: warehouseError } = await supabaseAdmin
        .from("warehouse_users")
        .insert(warehouseAssignments)

      if (warehouseError) {
        console.error("Error assigning warehouses:", warehouseError)
        if (roleName === "seller") {
          await rollbackSeller()
          return NextResponse.json(
            { error: "No se pudieron asignar los bodegones. Intenta crear la cuenta de nuevo." },
            { status: 500 }
          )
        }
        // Don't fail the whole operation for warehouse assignment
      }
    }

    // Fetch the complete user data
    const { data: userData, error: fetchError } = await supabaseAdmin
      .from("users")
      .select(`
        *,
        roles (id, name, description),
        warehouse_users (
          warehouses (id, name)
        )
      `)
      .eq("id", userId)
      .single()

    if (fetchError) {
      console.error("Error fetching created user:", fetchError)
      return NextResponse.json(
        { error: "Usuario creado pero no se pudo obtener los datos" },
        { status: 500 }
      )
    }

    return NextResponse.json({ data: userData }, { status: 201 })
  } catch (error) {
    console.error("Unexpected error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error inesperado" },
      { status: 500 }
    )
  }
}
