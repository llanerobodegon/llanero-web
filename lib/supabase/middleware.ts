import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { parsePanelRole } from "./panel-role"

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Do not run code between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Protected routes - redirect to login if not authenticated
  if (
    !user &&
    request.nextUrl.pathname.startsWith("/admin")
  ) {
    const url = request.nextUrl.clone()
    url.pathname = "/auth"
    return NextResponse.redirect(url)
  }

  // Role-based access control for authenticated users
  if (user && (request.nextUrl.pathname.startsWith("/admin") || request.nextUrl.pathname === "/auth")) {
    const { data } = await supabase.rpc("admin_panel_role")
    const role = parsePanelRole(data)

    // Block unauthorized roles from admin
    if (request.nextUrl.pathname.startsWith("/admin") && !role) {
      await supabase.auth.signOut({ scope: "local" })
      const url = request.nextUrl.clone()
      url.pathname = "/auth"
      url.searchParams.set("error", "unauthorized")
      const redirect = NextResponse.redirect(url)
      supabaseResponse.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
      return redirect
    }

    // Only redirect allowed roles from auth to admin
    const path = request.nextUrl.pathname
    if (role === "seller" && !["/admin/orders", "/admin/order-alerts", "/admin/account"].includes(path)) {
      const url = request.nextUrl.clone()
      url.pathname = path === "/admin/settings" ? "/admin/order-alerts" : "/admin/orders"
      const redirect = NextResponse.redirect(url)
      supabaseResponse.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
      return redirect
    }
    if (path === "/auth" && role) {
      const url = request.nextUrl.clone()
      url.pathname = "/admin"
      return NextResponse.redirect(url)
    }
  }

  return supabaseResponse
}
