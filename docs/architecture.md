# Architecture — Modular Monolith + Clean + DDD-lite + Repository + DI

> Status: **đã chuyển sang Supabase (21/11/2026)**. Các mục 1/4/6/7 mô tả
> kiến trúc Firebase/NestJS cũ, chỉ giữ để tham khảo lịch sử. Nguồn chuẩn
> hiện tại: `README.md` + `supabase/migrations/*.sql`.
>
> Nguyên tắc vẫn áp dụng: Clean/DDD-lite/Repository/DI thủ công; domain không
> import SDK. Adapter giờ là `Supabase*Repository` + Edge Function/RPC.
>
> Nguồn cũ: `docs/03-can-lam.md` (P0→P3), `docs/phases/P3.md`,
> Next.js 16 docs `node_modules/next/dist/docs/01-app/02-guides/{authentication,environment-variables,offline-support}.md`,
> Firebase skills `firebase-basics / firebase-auth-basics / firebase-firestore`.

## 1. Vì sao chốt stack này

- App là monolith Next.js 16 App Router, deploy 1 nơi (standalone/Docker + App Hosting).
  Tách microservice lúc này là overkill. Chia theo **bounded context** trong cùng repo là đủ.
- Code cũ nhét Firestore + localStorage + validate + nghiệp vụ vào 1 file
  `src/services/*.service.ts` → vi phạm SRP, khó test, khó đổi datasource.
- Firebase là infra chi tiết, phải đảo phụ thuộc: domain không import `firebase/*`.

## 2. Modules (bounded contexts)

| Module | Trách nhiệm | Collections | Không được làm |
|---|---|---|---|
| `identity` | Auth email/Google, `users/{uid}`, role | `users` | Không query students/invoices trực tiếp |
| `enrollment` | HV + lớp + enroll/unenroll, sĩ số, trùng lịch GV | `students`, `classes` | Không tự tạo invoice |
| `billing` | Invoice, `month/monthKey`, batch tháng, chống trùng | `invoices` | Không sửa `studentIds` |
| `attendance` | Sheet `{classId_date}`, thống kê %, lịch sử | `attendance_sheets` | Không fallback lấy cả trường khi lớp rỗng |
| `shared/kernel` | `Result`, `DomainError`, VO base, validators thuần | — | Không import firebase/next |
| `shared/infra` | Firebase singleton, queue offline, storage, sync đa tab | — | Không chứa nghiệp vụ |

Quy tắc biên: `enrollment` expose `getClassStudentIds()` cho `billing/attendance` dùng,
không cho đọc collection chéo trực tiếp.

## 3. Layers (Clean, phụ thuộc 1 chiều)

```
presentation (app/, components/, context/)
  → application (use-cases + ports)
    → domain (entities, VO, policies)
  infrastructure implements ports → domain
```

- `domain/`: thuần TS, không `import` từ `firebase`, `next`, `react`.
  Gồm entity + value object + policy. VD `StudentPhone`, `InvoiceMonth`, `ClassCapacityPolicy`.
- `application/ports/`: interface repository. VD `IStudentRepository`.
- `application/use-cases/`: hàm nghiệp vụ, nhận ports qua tham số (DI thủ công).
  VD `createStudent(repo, input)`, `enrollStudent(classRepo, ...)`.
- `infrastructure/`: `Firestore*Repository`, `Local*Cache`, `Cached*Repository` (decorator).
- `presentation/`: page/server action chỉ gọi `container.getXxxUseCase()` + `toUserMessage()`.
  Không `collection(db, ...)` trực tiếp ở component.
- `container.ts` mỗi module: factory chọn impl theo `isFirebaseConfigured()`.
  Đây là DI lite, không dùng NestJS để giữ Turbopack build nhanh.

```
UI → container → use-case → port (interface) → Firestore | Local (adapter)
```

Patterns dùng: Singleton (firebase init), Repository, Adapter (Firestore/Local),
Strategy (chọn datasource), Decorator (Cached repo + queue), Observer (`onSnapshot`),
Facade (giữ `src/services/*` cũ làm mặt nạ trong thời gian strangler), Factory (container).

## 4. Cấu trúc thư mục chuẩn

```
src/
  shared/
    kernel/
      result.ts            # Result<T> thay throw lung tung
      domain-error.ts      # ValidationError, PermissionError, NotFoundError
      value-object.ts      # base + StudentPhone, Email, Amount, InvoiceMonth
      validators.ts        # hàm thuần, không firebase
    infra/
      firebase/
        firebase-client.ts # singleton, persistentLocalCache multi-tab (P3-01/05)
        firebase-admin.ts  # server only (P3-07, migrate)
        converters.ts      # fromDoc/toDoc, monthKey utils
      cache/
        offline-queue.ts   # pending queue write offline (P3-05)
        multi-tab-sync.ts  # BroadcastChannel + storage event (P3-05)
      storage/
        storage-upload.ts  # resize + upload avatar/logo (P3-06)
  modules/
    identity/
      domain.ts            # UserRole, UserProfile, role policy, toVietnameseAuthError
      ports.ts             # IAuthProvider, IUserProfileRepository, IProfileCache
      use-cases.ts         # signIn/Google/signUp/reset/change/signOut/subscribe
      infra-auth-provider.ts  # adapter firebase/auth duy nhất
      infra-profile-repo.ts   # adapter users/{uid} Firestore
      infra-profile-cache.ts  # cache localStorage + event (offline P3-05)
      container.ts         # DI singletons
    enrollment/
      domain.ts            # Student, GuitarClass, capacity + schedule policy
      ports.ts             # IStudentRepository, IClassRepository
      use-cases.ts         # CRUD + enroll + cascade delete
      infra-firestore.ts   # Firestore adapters
      infra-local.ts       # LocalStorage adapters (seed + cache)
      container.ts         # DI + Cached decorator
    billing/
      domain.ts            # Invoice + InvoiceMonth VO (month/monthKey)
      ports.ts
      use-cases.ts         # create, batch monthly chống trùng, updateStatus
      infra-firestore.ts
      infra-local.ts
      container.ts
    attendance/
      domain.ts            # Sheet id = classId_date, monthKey, stats
      ports.ts
      use-cases.ts
      infra-firestore.ts
      infra-local.ts
      container.ts
  services/                # FACADE tạm (strangler), delegate sang modules/*. Không thêm logic mới ở đây.
  app/dashboard/*/page.tsx # presentation, chỉ gọi services facade hoặc container
```

Luật import (sẽ check bằng eslint custom sau):
`domain` ← không import gì ngoài `shared/kernel`.
`application` ← chỉ import `domain` + `ports`.
`infrastructure` ← được import `firebase`, `shared/infra`.
`presentation` ← chỉ import `container`/`use-cases`, cấm `firebase/firestore` trực tiếp.

## 5. DDD-lite (không full DDD)

- Entity: `Student`, `GuitarClass`, `Invoice`, `AttendanceSheet` (có `id`).
- Value Object: `StudentPhone` (normalize + validate VN), `Email` (optional),
  `AmountVND (>=0)`, `InvoiceMonth {month, monthKey}`, `SheetId {classId_date}`.
- Policy (domain service): `canEnroll(capacity)`, `teacherScheduleConflict()`,
  `invoiceUniqueness(studentId, classId, monthKey)`.
- Không làm: Aggregate root phức tạp, Event Sourcing, CQRS. `updatedAt` + last-write-wins
  cho xung đột đa tab (log để F3 audit log dùng).

## 6. Firebase mapping

- Client: `firebase-client.ts` singleton `getApps()/getApp()`, config từ
  `NEXT_PUBLIC_*` (inline lúc build theo Next env guide). Bật
  `persistentLocalCache + persistentMultipleTabManager` cho read offline.
- Auth: Firebase Auth làm session thật (`onAuthStateChanged`), role từ
  `users/{uid}`. Không chế session localStorage nữa. Cache profile nhẹ cho offline.
- Converters: mọi `fromDoc` ép kiểu + default (`studentIds ?? []`, `monthKey ?? toMonthKey(month)`).
- Query nào phải có index nấy (`invoices: monthKey desc`, `studentId+monthKey`,
  `classId+monthKey`, `attendance: classId+monthKey`). Xem `firestore.indexes.json`.
- Rules (`firestore.rules`) mirror policy domain: admin full; teacher read HV/lớp +
  write sheet; student read lịch/nợ; chưa login deny hết. Lỗi `permission-denied`
  map thành “Bạn không có quyền” ở presentation, không crash.
- Storage (`storage.rules`): `avatars/{id}.jpg` login mới đọc; `branding/logo.png` public.
  Resize client <500KB trước upload (P3-06).

## 7. Offline + đa tab (P3-05)

- Read offline: Firestore `persistentLocalCache` + localStorage snapshot dự phòng.
- Write offline: `saveAttendance/createInvoice` khi `unavailable` → `enqueue*` vào
  `offline-queue.ts`, `OfflineBanner` hiện badge “Chưa đồng bộ (n)”, online flush tuần tự.
- Đa tab: `BroadcastChannel('may-guitar-sync')` + `storage` event cho auth + queue.
  Tab B toast “Dữ liệu vừa cập nhật ở tab khác”.
- Xung đột: last-write-wins theo `updatedAt`. Không tự merge records.

## 8. Next.js 16 specifics

- Env: `.env*` ở root, `NEXT_PUBLIC_` mới ra browser. `.env.local` override `.env`
  (đã fix P3-01: `.env.local` sync từ `.env`, xóa snippet JS). `.env.example` được
  commit (`!.env.example` trong `.gitignore`).
- Auth presentation theo `authentication.md`: DAL `verifySession` + DTO chỉ trả
  field cần thiết, `proxy.ts` (không dùng `middleware` cũ) chặn optimistic,
  Rules chặn secure ở server.
- Offline: giữ `experimental.useOffline: true` + `useOffline()` trong
  `OfflineBanner`. Không tự chế retry cho Server Action.
- Không dùng `next lint` (đã remove ở v16), dùng `eslint` trực tiếp. Không dùng
  `images.domains`, dùng `remotePatterns` (đã thêm `firebasestorage.googleapis.com`).

## 9. Quy ước code (chống code bừa)

1. Không thêm logic vào `src/services/*`. File đó chỉ delegate sang `modules/*/container`.
2. Không `import { collection, ... } from "firebase/firestore"` trong `app/` hay `components/`.
3. Mọi validate input vào VO (`StudentPhone.create()`, `AmountVND.create()`), không validate rải rác.
4. Mọi lỗi user-facing qua `toUserMessage()` (tiếng Việt), service không `console.log` rồi im.
5. Mọi docId tổng hợp (`sheetId`, `monthKey`) nằm ở `domain`, không nối chuỗi ở UI.
6. Xóa phải cascade ở use-case (xóa HV → xóa invoice + gỡ khỏi lớp + xóa avatar), không để UI tự lo.

## 10. Migration + phases tiếp theo

- Strangler hiện tại: UI vẫn gọi `StudentService.*`, ruột đã delegate sang
  `enrollment/container`. Khi 4 modules ổn, đổi UI sang gọi container trực tiếp rồi xóa `services/`.
- P3-01 DONE (client singleton + env), P3-02 DONE (Auth Firebase, xóa mock password),
  P3-03 DONE (schema + services Firestore + migrate script),
  P3-04 DONE (rules prototype + indexes) — cần deploy + test emulator.
- Tiếp theo: P3-05 (queue + sync đã dựng khung, cần flush + banner count),
  P3-06 (storage-upload + rules), P3-07 (function monthly + runbook restore),
  rồi quay lại P0 (chặn URL sai role, fix attendance rỗng, sort monthKey, chặn học phí âm, modal xác nhận).

## 11. Đa tổ chức (M0, chung DB + orgId)

- Mọi doc nghiệp vụ có `orgId` bất biến; thêm `organizations/{orgId}` (tên, chủ, gói,
  logo/banner/ảnh, cài đặt, trạng thái setup).
- Phân cấp: superadmin (nền tảng, cấp phát, ngoài mọi org) > chủ > admin > GV > HV.
- Rules: mọi read/write thêm điều kiện cùng org (so `resource.data.orgId` với org của
  `request.auth.uid` đọc từ `users/{uid}`); superadmin chỉ ngoại lệ cấp phát;
  storage lồng `orgs/{orgId}/...`.
- Cấp phát: trang superadmin ở route riêng (tạo org + tài khoản chủ quán, bật/tắt org,
  thu hồi); chủ quán login lần đầu qua wizard (logo → banner/ảnh → thông tin → khóa học
  đầu tiên) xong mới vào dashboard; bỏ đăng ký public (P3-02) khi M0 lên;
  trong org tự thêm GV/HV, không đăng ký tự do.
- Ánh xạ lúc backfill: `admin@mayguitar.com` → chủ org May Guitar, 4 user còn lại giữ role;
  superadmin là tài khoản mới tạo riêng trên Console. May Guitar chỉ là 1 org trong nhiều
  org — không hardcode mã org nào trong code.
- App lọc mọi query theo org của user; function hóa đơn tháng + logo/cài đặt theo từng org.
- Thứ tự triển khai bắt buộc: backfill `orgId` vào data + user TRƯỚC, deploy rules SAU.
- Function hóa đơn tháng + cài đặt/logo chạy theo từng org.
