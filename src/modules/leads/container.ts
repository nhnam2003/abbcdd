// Module leads — CONTAINER (DI thủ công) + decorator cached (offline đọc cache).
import { getFirebaseDb, isFirebaseConfigured } from "@/lib/firebase-client";
import { FirestoreLeadRepo } from "./infra-firestore";
import { LocalLeadRepo } from "./infra-local";
import type { ILeadRepository } from "./ports";
import type { Lead } from "./domain";

function isCloudEnabled(): boolean {
  return isFirebaseConfigured() && getFirebaseDb() !== null;
}

let repo: ILeadRepository | null = null;

export function getLeadRepo(): ILeadRepository {
  if (repo) return repo;
  if (!isCloudEnabled()) {
    repo = new LocalLeadRepo();
    return repo;
  }
  const cloud = new FirestoreLeadRepo();
  const local = new LocalLeadRepo();
  repo = {
    async list() {
      try {
        const l = await cloud.list();
        try {
          localStorage.setItem("may_guitar_leads", JSON.stringify(l));
        } catch {}
        return l;
      } catch {
        return local.list();
      }
    },
    update: (id, patch) => cloud.update(id, patch),
    subscribe(cb: (list: Lead[]) => void) {
      try {
        return cloud.subscribe((l) => {
          try {
            localStorage.setItem("may_guitar_leads", JSON.stringify(l));
          } catch {}
          cb(l);
        });
      } catch {
        return local.subscribe(cb);
      }
    },
  };
  return repo;
}

export type { Lead };
