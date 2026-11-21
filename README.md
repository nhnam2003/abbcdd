# May Guitar Center — quản lý trung tâm guitar đa tổ chức

Frontend Next.js 16 + React 19 + Tailwind v4. Toàn bộ backend là **Supabase**
(Auth + Postgres + RLS + Storage + Realtime), không còn NestJS/Firebase trong
luồng chạy. Cách ly dữ liệu theo `org_id` bằng Postgres RLS.

```
.
├── src/                  # Next.js frontend (http://localhost:3000)
├── supabase/
│   ├── migrations/       # 0001 schema, 0002 RPC + policy, ...
│   ├── functions/        # Edge Function admin-users (tạo/khoá tài khoản)
│   └── config.toml
└── scripts/              # migrate-to-supabase.mjs + script dữ liệu
```

## Yêu cầu

- Node.js 22+
- Docker Desktop (cho Supabase local)
- Supabase CLI (chạy qua `npx supabase`, không cần cài global)

## Chạy local

### 1. Khởi động Supabase

```bash
# Docker Desktop phải đang chạy
npx supabase start
```

Lần đầu sẽ tải image và tự áp `supabase/migrations/*.sql`.

Lấy URL + key:

```bash
npx supabase status
```

### 2. Cấu hình env

```bash
cp .env.example .env.local
```

Điền:

```env
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<anon key trong supabase status>
SUPABASE_SERVICE_ROLE_KEY=<service_role key trong supabase status>
```

### 3. Storage (một lần)

Mở **Supabase Studio** http://localhost:54323 → SQL Editor → chạy
`scripts/supabase-storage-setup.sql` (tạo bucket `avatars`, `org-assets`,
`payment-proofs` + policy theo Auth/org).

### 4. Edge Function tạo tài khoản

Terminal riêng:

```bash
npx supabase functions serve admin-users
```

Cần cho trang `/members` và `/superadmin` (tạo/khoá user Auth).

### 5. Chạy frontend

```bash
npm install
npm run dev        # http://localhost:3000
```

## Tài khoản đầu tiên

Đăng ký qua tab đăng ký ở `/login`, sau đó mở SQL Editor nâng quyền:

```sql
-- user vừa tạo
update public.users set role = 'superadmin' where email = 'ban@example.com';

-- tạo org đầu tiên (id tự sinh)
insert into public.organizations (name, active, setup_completed)
values ('Trung tâm Guitar', true, true)
returning id;

-- gán user vào org làm owner
update public.users set org_id = '<org_id>', role = 'owner'
where email = 'ban@example.com';
```

Sau đó vào `/superadmin` để tạo org khác và cấp tài khoản owner/admin/GV/HV/PH.

## Lệnh

| Lệnh | Để làm gì |
|---|---|
| `npm run dev` / `build` / `start` / `lint` | dev / build / chạy prod / lint |
| `npm test` | test logic (vitest) |
| `npx supabase start` / `stop` / `status` | Supabase local |
| `npx supabase db reset` | reset DB + chạy lại migration |
| `npx supabase functions serve admin-users` | Edge Function cấp tài khoản |
| `npm run migrate:supabase` | migrate toàn bộ dữ liệu Firebase cũ |

## Migrate dữ liệu Firebase cũ

Một lần duy nhất (giữ `firebase-admin` trong dependencies cho script này):

```bash
# .env.local cần thêm FIREBASE_PROJECT_ID/CLIENT_EMAIL/PRIVATE_KEY
npm run migrate:supabase
```

Script:

- khớp Auth theo email (user đã có thì giữ nguyên),
- tạo Auth user mới với mật khẩu tạm in ra console (mật khẩu Firebase không chuyển được),
- map Firebase UID → Supabase UUID cho mọi khoá ngoại,
- upsert toàn bộ collection, idempotent (chạy lại không nhân đôi).

## Bảo mật

- RLS bật toàn bộ bảng; helper `current_org_id()`, `is_staff()`, `is_manager()`,
  `linked_to_student(...)`.
- PH/HV chỉ đọc học viên/lớp/hóa đơn/đơn nghỉ liên kết với mình.
- Service-role chỉ dùng trong Edge Function `admin-users` và script migrate.
- Storage: đọc public cho ảnh; ghi yêu cầu đăng nhập + đúng org.

## Phân quyền

| Trang | Chủ | Admin | GV | HV/PH | Tổng |
|---|---|---|---|---|---|
| Tổng quan, Lịch học | x | x | x | | |
| Lớp học, Học viên, Thành viên | x | x | | | |
| Điểm danh | x | x | x | | |
| Học phí | x | x | x (duyệt bill lớp mình) | x (tự đóng) | |
| `/superadmin` | | | | | x |

Docs thêm: `docs/architecture.md`, `docs/TODO.md`, `docs/huong-dan-su-dung.md`.
