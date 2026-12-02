"use client";

import React, { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { AdminNavbar } from "@/components/layout/admin-navbar";
import { DatabaseAlertBanner } from "@/components/admin/database-alert-banner";
import { AiCopilotWidget } from "@/components/ai/ai-copilot-widget";
import { ADMIN_EMPLOYEE_ROLES, getRoutePermission, hasPermission } from "@/lib/permissions";
import { TruckLoader } from "@/components/ui/truck-loader";
import { Loader2, ShieldCheck, Lock } from "lucide-react";

const ADMIN_ROLES: readonly string[] = ADMIN_EMPLOYEE_ROLES;

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const transitionStartRef = React.useRef<number>(0);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let isMounted = true;

    const verifyAdminAuth = async () => {
      try {
        let parsedUser: any = null;
        try {
          const rawUser = localStorage.getItem("spd_user") || localStorage.getItem("spd_admin_auth");
          if (rawUser) parsedUser = JSON.parse(rawUser);
        } catch {}

        // If user profile explicitly has non-admin role (e.g., CUSTOMER or DRIVER), reject immediately
        if (parsedUser && parsedUser.role && !ADMIN_ROLES.includes(parsedUser.role)) {
          if (isMounted) setIsAuthorized(false);
          const redirectTarget = pathname ? `?redirect=${encodeURIComponent(pathname)}` : "";
          window.location.replace(`/admin-login${redirectTarget}`);
          return;
        }

        // Optimistically authorize if localStorage has valid admin profile while background-verifying cookie
        const hasLocalAdmin = Boolean(parsedUser && (!parsedUser.role || ADMIN_ROLES.includes(parsedUser.role)));
        if (hasLocalAdmin && isMounted) {
          setIsAuthorized(true);
          const reqPerm = getRoutePermission(pathname || "/admin");
          setPermissionDenied(Boolean(reqPerm && !hasPermission(parsedUser, reqPerm)));
        }

        // Authoritative check against /api/auth/me (reads httpOnly spd-auth-token cookie even in new tabs!)
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!res.ok) {
          if (res.status === 401 || res.status === 403 || !hasLocalAdmin) {
            try {
              localStorage.removeItem("spd_user");
              localStorage.removeItem("spd_admin_auth");
            } catch {}
            if (isMounted) setIsAuthorized(false);
            const redirectTarget = pathname ? `?redirect=${encodeURIComponent(pathname)}` : "";
            window.location.replace(`/admin-login${redirectTarget}`);
          }
          return;
        }

        const meJson = await res.json().catch(() => ({}));
        const meUser = meJson?.data;
        if (!meJson?.success || !meUser || !ADMIN_ROLES.includes(meUser.role)) {
          if (isMounted) setIsAuthorized(false);
          const redirectTarget = pathname ? `?redirect=${encodeURIComponent(pathname)}` : "";
          window.location.replace(`/admin-login${redirectTarget}`);
          return;
        }

        try {
          localStorage.setItem("spd_user", JSON.stringify(meUser));
        } catch {}

        if (isMounted) {
          setIsAuthorized(true);
          const reqPerm = getRoutePermission(pathname || "/admin");
          setPermissionDenied(Boolean(reqPerm && !hasPermission(meUser, reqPerm)));
        }
      } catch {
        // Only redirect if we didn't even have local state
        try {
          const rawUser = localStorage.getItem("spd_user");
          if (rawUser) {
            if (isMounted) setIsAuthorized(true);
            return;
          }
        } catch {}
        if (isMounted) setIsAuthorized(false);
        window.location.replace("/admin-login");
      }
    };

    verifyAdminAuth();

    return () => {
      isMounted = false;
    };
  }, [pathname]);

  // Handle route transition loader for tab/navigation changes
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement)?.closest("a");
      if (!target) return;
      const href = target.getAttribute("href");
      if (
        href &&
        href.startsWith("/admin") &&
        !href.startsWith("/admin#") &&
        !target.hasAttribute("download") &&
        target.getAttribute("target") !== "_blank"
      ) {
        const cleanHref = href.split("?")[0].split("#")[0];
        const cleanCurrent = pathname.split("?")[0].split("#")[0];
        if (cleanHref !== cleanCurrent) {
          transitionStartRef.current = Date.now();
          setIsNavigating(true);
        }
      }
    };

    const handleCustomLoading = (e: any) => {
      if (e.detail?.active) {
        transitionStartRef.current = Date.now();
        setIsNavigating(true);
      } else {
        setIsNavigating(false);
      }
    };

    document.addEventListener("click", handleDocumentClick, { capture: true });
    window.addEventListener("spd-route-loading", handleCustomLoading);

    return () => {
      document.removeEventListener("click", handleDocumentClick, { capture: true });
      window.removeEventListener("spd-route-loading", handleCustomLoading);
    };
  }, [pathname]);

  // Auto-dismiss smoothly when target route finishes loading with min ~600ms duration for satisfying feel
  useEffect(() => {
    if (isNavigating) {
      const elapsed = Date.now() - transitionStartRef.current;
      const remaining = Math.max(0, 600 - elapsed);
      const timer = setTimeout(() => {
        setIsNavigating(false);
      }, remaining);
      return () => clearTimeout(timer);
    }
  }, [pathname, isNavigating]);

  // While verifying or if unauthorized, do not render any admin UI, tables, or confidential logistics data
  if (!isAuthorized) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-950 text-slate-100">
        <div className="flex flex-col items-center gap-4 text-center px-4 max-w-sm">
          <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center shadow-2xl relative">
            <Loader2 className="w-7 h-7 text-spd-red animate-spin" />
            <ShieldCheck className="w-4 h-4 text-emerald-400 absolute bottom-1 right-1" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold tracking-wider uppercase text-white">
              Verifying Admin Access...
            </p>
            <p className="text-xs text-slate-400">
              Securing SPD Logistics Operations Hub
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <TruckLoader isVisible={isNavigating} subtitle="SPD Logistics • Loading Operations..." />
      <Sidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />
      <div className="flex flex-col flex-1 overflow-hidden lg:ml-0 min-w-0">
        <AdminNavbar onMenuClick={() => setMobileOpen(true)} />
        <DatabaseAlertBanner />
        <main className="flex-1 overflow-y-auto p-3 sm:p-5 md:p-6 lg:p-8 min-w-0">
          {permissionDenied ? (
            <div className="max-w-lg mx-auto mt-16 p-8 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-white dark:bg-slate-900 shadow-lg text-center space-y-4">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center text-amber-600">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white">
                Module Access Restricted
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Your employee account does not currently have rights to access this section. Please contact your Administrator if you need permission.
              </p>
              <button
                type="button"
                onClick={() => router.push("/admin")}
                className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-spd-red hover:bg-spd-redHover text-white font-bold text-xs shadow-md"
              >
                Return to Dashboard
              </button>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
      <AiCopilotWidget />
    </div>
  );
}
