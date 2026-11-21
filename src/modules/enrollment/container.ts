// Module enrollment — CONTAINER (DI thủ công).
// Chọn Supabase khi đã cấu hình, fallback Local. Decorator Cached:
// list() thử cloud, fail thì dùng cache; đồng thời snapshot cloud về local.

import { isSupabaseConfigured, getSupabaseClient } from "@/lib/supabase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import { PermissionError } from "@/shared/kernel/result";
import { SupabaseStudentRepository, SupabaseClassRepository } from "./infra-supabase";
import { LocalStudentRepository, LocalClassRepository } from "./infra-local";
import type { IStudentRepository, IClassRepository } from "./ports";
import type { Student, GuitarClass } from "./domain";

function isCloudEnabled(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

// M0: mọi read lọc theo org của người login; write gắn + kiểm tra org.
// Doc chưa có orgId (trước backfill) vẫn hiện để không trắng app trong lúc chuyển đổi.
function inOrg<T extends { orgId?: string }>(list: T[]): T[] {
  const orgId = identityGetOrgId();
  if (!orgId) return [];
  return list.filter((d) => d.orgId === undefined || d.orgId === orgId);
}

function requireOrgDoc<T extends { orgId?: string }>(doc: T | null): T {
  const orgId = identityGetOrgId();
  if (!doc || (doc.orgId !== undefined && doc.orgId !== orgId)) {
    throw new PermissionError();
  }
  return doc;
}

function withOrg<T extends { orgId?: string }>(input: T): T {
  const orgId = identityGetOrgId();
  if (!orgId) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
  return { ...input, orgId };
}

class CachedStudentRepo implements IStudentRepository {
  constructor(private cloud: IStudentRepository, private local: LocalStudentRepository) {}
  async list() {
    try {
      const list = await this.cloud.list();
      LocalStudentRepository.cacheList(list);
      return inOrg(list);
    } catch {
      return this.local.list();
    }
  }
  async getById(id: string) {
    const doc = await this.cloud.getById(id).catch(() => this.local.getById(id));
    if (!doc) return null;
    try {
      return requireOrgDoc(doc);
    } catch {
      return null;
    }
  }
  async findByPhone(phone: string) {
    const doc = await this.cloud.findByPhone(phone).catch(() => this.local.findByPhone(phone));
    if (!doc) return null;
    try {
      return requireOrgDoc(doc);
    } catch {
      return null;
    }
  }
  create(input: Omit<Student, "id">) {
    return this.cloud.create(withOrg(input));
  }
  async update(id: string, patch: Partial<Omit<Student, "id">>) {
    requireOrgDoc(await this.getById(id));
    return this.cloud.update(id, patch);
  }
  async delete(id: string) {
    requireOrgDoc(await this.getById(id));
    // Cascade ở đây để use-case mỏng: xóa invoice + gỡ khỏi lớp + attendance + avatar.
    const { getInvoiceRepo } = await import("@/modules/billing/container");
    const { getClassRepo } = await import("@/modules/enrollment/container");
    const { getSheetRepo } = await import("@/modules/attendance/container");
    try {
      const invRepo = getInvoiceRepo();
      const invs = await invRepo.list().catch(() => []);
      await Promise.all(invs.filter((i) => i.studentId === id).map((i) => invRepo.delete(i.id).catch(() => {})));
    } catch {}
    try {
      const classRepo: IClassRepository = getClassRepo();
      const classes = await classRepo.list().catch(() => []);
      await Promise.all(
        classes
          .filter((c) => c.studentIds.includes(id))
          .map((c) => classRepo.update(c.id, { studentIds: c.studentIds.filter((s) => s !== id) }).catch(() => {}))
      );
    } catch {}
    try {
      const sheetRepo = getSheetRepo();
      const sheets = await sheetRepo.listAll().catch(() => []);
      await Promise.all(
        sheets.map((s) => {
          if (!s.records.some((r) => r.studentId === id)) return Promise.resolve();
          return sheetRepo
            .save({ ...s, records: s.records.filter((r) => r.studentId !== id) })
            .catch(() => {});
        })
      );
    } catch {}
    try {
      const { deleteStudentAvatar } = await import("@/shared/infra/storage/supabase-upload");
      await deleteStudentAvatar(id);
    } catch {}
    return this.cloud.delete(id);
  }
  subscribe(cb: (list: Student[]) => void) {
    try {
      return this.cloud.subscribe((list) => {
        LocalStudentRepository.cacheList(list);
        cb(inOrg(list));
      });
    } catch {
      return this.local.subscribe(cb);
    }
  }
}

class CachedClassRepo implements IClassRepository {
  constructor(private cloud: IClassRepository, private local: LocalClassRepository) {}
  async list() {
    try {
      const list = await this.cloud.list();
      LocalClassRepository.cacheList(list);
      return inOrg(list);
    } catch {
      return this.local.list();
    }
  }
  async getById(id: string) {
    const doc = await this.cloud.getById(id).catch(() => this.local.getById(id));
    if (!doc) return null;
    try {
      return requireOrgDoc(doc);
    } catch {
      return null;
    }
  }
  async listActiveByTeacher(t: string) {
    const list = await this.cloud.listActiveByTeacher(t).catch(() => this.local.listActiveByTeacher(t));
    return inOrg(list);
  }
  create(input: Omit<GuitarClass, "id">) {
    return this.cloud.create(withOrg(input));
  }
  async update(id: string, patch: Partial<Omit<GuitarClass, "id">>) {
    requireOrgDoc(await this.getById(id));
    return this.cloud.update(id, patch);
  }
  async delete(id: string) {
    requireOrgDoc(await this.getById(id));
    try {
      const { getInvoiceRepo } = await import("@/modules/billing/container");
      const invRepo = getInvoiceRepo();
      const invs = await invRepo.list().catch(() => []);
      await Promise.all(invs.filter((i) => i.classId === id).map((i) => invRepo.delete(i.id).catch(() => {})));
    } catch {}
    try {
      const { getSheetRepo } = await import("@/modules/attendance/container");
      const sheetRepo = getSheetRepo();
      const sheets = await sheetRepo.listByClass(id).catch(() => []);
      await Promise.all(sheets.map((s) => sheetRepo.delete(s.classId, s.date).catch(() => {})));
    } catch {}
    return this.cloud.delete(id);
  }
  subscribe(cb: (list: GuitarClass[]) => void) {
    try {
      return this.cloud.subscribe((list) => {
        LocalClassRepository.cacheList(list);
        cb(list);
      });
    } catch {
      return this.local.subscribe(cb);
    }
  }
}

let studentRepo: IStudentRepository | null = null;
let classRepo: IClassRepository | null = null;

export function getStudentRepo(): IStudentRepository {
  if (studentRepo) return studentRepo;
  studentRepo = isCloudEnabled()
    ? new CachedStudentRepo(new SupabaseStudentRepository(), new LocalStudentRepository())
    : new LocalStudentRepository();
  return studentRepo;
}

export function getClassRepo(): IClassRepository {
  if (classRepo) return classRepo;
  classRepo = isCloudEnabled()
    ? new CachedClassRepo(new SupabaseClassRepository(), new LocalClassRepository())
    : new LocalClassRepository();
  return classRepo;
}
