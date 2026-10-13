"use client";

import Sidebar from "@/components/sidebar";
import Navbar from "@/components/navbar";
import ProtectedRoute from "@/components/protected-route";
import OfflineBanner from "@/components/pwa/offline-banner";
import InstallPrompt from "@/components/pwa/install-prompt";
import AutoSweep from "@/components/reminders/auto-sweep";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X } from "lucide-react";
import { rolesForPath } from "@/lib/role-routes";
import { useAuth } from "@/context/auth-context";
import { identityGetOrg } from "@/modules/identity/container";

// P0-01: chặn URL trực tiếp theo role (docs/01). Map role nằm ở lib/role-routes.ts,
// ProtectedRoute chặn 403 ở client. Rules Firestore chặn secure ở server (P3-04).

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();

  // M0-03: chủ quán chưa setup xong → đá về wizard.
  useEffect(() => {
    if (loading || !user) return;
    if ((user.role !== "owner" && user.role !== "admin") || !user.orgId) return;
    (async () => {
      try {
        const org = await identityGetOrg(user.orgId!);
        if (org && !org.setupCompleted) router.replace("/onboarding");
      } catch {}
    })();
  }, [user, loading, router]);

  useEffect(() => {
    if (!sidebarOpen) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [sidebarOpen]);

  return (
    <ProtectedRoute allowedRoles={rolesForPath(pathname ?? "/dashboard", user?.role)}>
      <div className="flex h-dvh w-full overflow-hidden bg-neutral-50 dark:bg-neutral-950">
        <OfflineBanner />
        <InstallPrompt />
        <AutoSweep />
        <Sidebar className="hidden lg:flex" />

        {sidebarOpen && (
          <div
            className="fade-in-fast fixed inset-0 z-50 bg-neutral-900/50 backdrop-blur-sm lg:hidden"
            onClick={() => setSidebarOpen(false)}
          >
            <div
              className="slide-in-left relative h-full w-72 max-w-[85vw] bg-white dark:bg-neutral-950"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                aria-label="Đóng menu"
                className="absolute -right-3 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 shadow-md transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                onClick={() => setSidebarOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
              <Sidebar className="w-full" onNavigate={() => setSidebarOpen(false)} />
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center">
            <button
              type="button"
              aria-label="Mở menu"
              className="flex h-16 w-14 shrink-0 items-center justify-center border-b border-neutral-200 bg-white/70 text-neutral-500 backdrop-blur-md focus:outline-none lg:hidden dark:border-neutral-800 dark:bg-neutral-950/70 dark:text-neutral-400"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0 flex-1">
              <Navbar />
            </div>
          </div>

          <main className="no-scrollbar flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
            <div className="fade-in mx-auto max-w-7xl">
              {children}
            </div>
          </main>
        </div>
      </div>
    </ProtectedRoute>
  );
}
