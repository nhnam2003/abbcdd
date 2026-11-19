# May Guitar Center — quản lý trung tâm guitar đa tổ chức

Frontend Next.js 16 + React 19 + Tailwind v4, backend NestJS + Firebase Admin.
Dữ liệu vẫn nằm trên Firebase (Auth, Firestore, Storage), cách ly theo `orgId`.
Toàn bộ API quản trị/portal/lead do NestJS xử lý; frontend không còn API routes
hay Firebase Admin SDK phía server.

```
.
├── src/        # Next.js frontend (http://localhost:3000)
├── backend/    # NestJS API (http://localhost:4000/v1, Swagger /docs)
└── scripts/    # seed / migrate / kiểm tra dữ liệu (Firebase Admin)
```

## Yêu cầu

- Node.js 22+
- Firebase project đã bật Auth + Firestore
- Service account Firebase (cho backend + scripts)

## Chạy nhanh

### 1. Backend NestJS

```bash
cd backend
npm install
cp .env.example .env       # điền FIREBASE_PROJECT_ID/CLIENT_EMAIL/PRIVATE_KEY
npm run start:dev          # http://localhost:4000/v1
```

Swagger UI: http://localhost:4000/docs

### 2. Frontend Next.js

```bash
npm install
cp .env.example .env.local # điền key Firebase client + NEXT_PUBLIC_API_BASE_URL
npm run dev                # http://localhost:3000
```

`NEXT_PUBLIC_API_BASE_URL` mặc định là `http://localhost:4000/v1`. Nếu backend
chạy máy/port khác thì đổi biến này (nhớ restart dev server).

Thứ tự chạy: **backend trước**, frontend sau. Thiếu backend thì các trang
thành viên, tổ chức, portal, lead, thông báo sẽ báo lỗi kết nối.

## Docker

Dockerfile/compose hiện chỉ đóng gói frontend. Backend phải chạy riêng và
`NEXT_PUBLIC_API_BASE_URL` phải là URL trình duyệt truy cập được:

```bash
# .env (dùng cho compose)
NEXT_PUBLIC_API_BASE_URL=https://api.example.com/v1

docker compose up --build    # http://localhost:3000
```

`NEXT_PUBLIC_*` được inline lúc build nên đổi URL/API key phải rebuild image.

## Lệnh

### Frontend (thư mục gốc)

| Lệnh | Để làm gì |
|---|---|
| `npm run dev` / `build` / `start` / `lint` | dev / build / chạy prod / lint |
| `npm test` | test logic frontend (vitest) |
| `npm run migrate` | đẩy seed demo lên Firestore (idempotent) |
| `npm run seed:users` | tạo 5 user demo + gán role |
| `npm run backfill:org` | gán org cho data cũ (chạy 1 lần trước khi siết rules) |
| `npm run check:orphans` | quét rác quan hệ (0 mới pass) |
| `npm run verify:org` | kiểm tra cách ly 2 org (6 case) |
| `npm run reset:demo -- --yes --org <orgId>` | xóa data demo của 1 org + seed lại |

### Backend (thư mục `backend/`)

| Lệnh | Để làm gì |
|---|---|
| `npm run start:dev` | dev có watch, cổng 4000 |
| `npm run build` / `start` | build webpack + chạy production |
| `npm test` | test domain thuần (vitest) |
| `npm run lint` | eslint backend |

## API

- Prefix: `/v1` — xem đầy đủ ở `backend/docs/API_PLAN.md`.
- Auth: `Authorization: Bearer <Firebase ID token>`.
- Lỗi thống nhất: `{ error, statusCode, path, timestamp }`.
- Swagger: `GET /docs`, JSON: `GET /docs-json`.

Frontend gọi API qua `src/lib/api-client.ts` (tự gắn ID token). Các danh sách
realtime (điểm danh, hóa đơn, lớp, lead...) vẫn đọc Firestore bằng client SDK
để giữ `onSnapshot`; phần ghi/quản trị đi qua NestJS.

## Phân quyền

| Trang | Chủ | Admin | GV | HV | Tổng |
|---|---|---|---|---|---|
| Tổng quan, Lịch học | x | x | x | x | |
| Lớp học, Học viên, Thành viên | x | x | | | |
| Điểm danh | x | x | x | | |
| Học phí | x | x | | x | |
| `/superadmin` (cấp org + tài khoản) | | | | | x |

Tài khoản do cấp trên tạo (không tự đăng ký). Docs chi tiết:
`docs/TODO.md` (list task), `docs/architecture.md` (kiến trúc),
`docs/huong-dan-su-dung.md` (hướng dẫn dùng), `docs/phases/M0.md` (đa tổ chức).
