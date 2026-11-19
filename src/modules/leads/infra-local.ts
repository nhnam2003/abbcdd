// Module leads — INFRA LocalStorage (dev không Firebase / offline xem cache).
import { identityGetOrgId } from "@/modules/identity/container";
import type { Lead } from "./domain";
import type { ILeadRepository } from "./ports";

const KEY = "may_guitar_leads";

function readAll(): Lead[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Lead[];
  } catch {
    return [];
  }
}

function writeAll(list: Lead[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {}
}

function scoped(list: Lead[]): Lead[] {
  const orgId = identityGetOrgId();
  if (!orgId) return [];
  return list.filter((l) => l.orgId === orgId);
}

export class LocalLeadRepo implements ILeadRepository {
  async list(): Promise<Lead[]> {
    return scoped(readAll()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async update(id: string, patch: Partial<Omit<Lead, "id">>): Promise<void> {
    writeAll(
      readAll().map((l) =>
        l.id === id ? { ...l, ...patch, updatedAt: new Date().toISOString() } : l
      )
    );
  }
  subscribe(cb: (list: Lead[]) => void): () => void {
    void this.list().then(cb);
    return () => {};
  }
}
