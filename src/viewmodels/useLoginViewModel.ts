"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoginCredentials } from "@/src/models/user.model";
import { authService } from "@/src/services/auth.service";
import { createClient } from "@/lib/supabase/client";
import { parseAdminOrderId } from "@/src/lib/admin-order-link";
import { parsePanelRole } from "@/lib/supabase/panel-role";

const supabase = createClient();

export function useLoginViewModel() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const login = async (credentials: LoginCredentials) => {
    setIsLoading(true);
    setError(null);

    try {
      const orderId = parseAdminOrderId(new URLSearchParams(window.location.search).get("pedido"));
      const identifier = credentials.email.trim();
      if (!identifier.includes("@")) {
        const response = await fetch("/api/auth/phone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: identifier, password: credentials.password }),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => null);
          throw new Error(result?.error ?? "No se pudo iniciar sesión");
        }
        window.location.replace(orderId ? `/admin/orders?pedido=${orderId}` : "/admin/orders");
        return;
      }
      await authService.login({ ...credentials, email: identifier });
      const { data } = await supabase.rpc("admin_panel_role");
      const role = parsePanelRole(data);
      if (!role) {
        await authService.logout();
        setError("No tienes permisos para acceder al panel de administración");
        return;
      }

      router.push(orderId ? `/admin/orders?pedido=${orderId}` : role === "seller" ? "/admin/orders" : "/admin");
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error al iniciar sesión";
      // Translate common Supabase error messages to Spanish
      if (message.includes("Invalid login credentials")) {
        setError("Credenciales inválidas");
      } else if (message.includes("Email not confirmed")) {
        setError("Email no confirmado");
      } else {
        setError(message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const resetPassword = async (email: string) => {
    setIsLoading(true);
    setError(null);

    try {
      await authService.resetPassword(email);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error al enviar email";
      setError(message);
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const clearError = () => setError(null);

  return {
    isLoading,
    error,
    login,
    resetPassword,
    clearError,
  };
}
