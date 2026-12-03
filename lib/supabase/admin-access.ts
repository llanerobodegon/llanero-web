import { createClient } from "./server"

export async function getActiveStaff() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: profile } = await supabase.from("users").select("role_id, is_active")
    .eq("id", user.id).maybeSingle()
  if (!profile?.is_active || (profile.role_id !== 2 && profile.role_id !== 3)) return null

  return { user, supabase, isAdmin: profile.role_id === 2 }
}
