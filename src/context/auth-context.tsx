"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { AuthService, UserProfile } from "@/services/auth.service";
import { identityGetOrg } from "@/modules/identity/container";
import type { OrgProfile } from "@/modules/identity/domain";

interface AuthContextType {
  user: UserProfile | null;
  // M0: thông tin org (logo/banner/tên) lấy từ DB theo org của user, fetch 1 lần/session.
  org: OrgProfile | null;
  loading: boolean;
  logout: () => Promise<void>;
  refreshOrg: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  org: null,
  loading: true,
  logout: async () => {},
  refreshOrg: async () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [org, setOrg] = useState<OrgProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = AuthService.subscribeAuth((profile) => {
      setUser(profile);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Fetch org khi đã biết orgId (sau login). Superadmin không thuộc org nào → null.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!user?.orgId) {
        if (!cancelled) setOrg(null);
        return;
      }
      try {
        const o = await identityGetOrg(user.orgId);
        if (!cancelled) setOrg(o);
      } catch {
        if (!cancelled) setOrg(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.orgId]);

  const logout = async () => {
    setLoading(true);
    try {
      await AuthService.signOut();
      setUser(null);
      setOrg(null);
    } finally {
      setLoading(false);
    }
  };

  const refreshOrg = async () => {
    if (!user?.orgId) return;
    try {
      setOrg(await identityGetOrg(user.orgId));
    } catch {}
  };

  return (
    <AuthContext.Provider value={{ user, org, loading, logout, refreshOrg }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
