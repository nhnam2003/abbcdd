# May Guitar Center — quản lý trung tâm guitar đa tổ chức

Next.js 16 + React 19 + Tailwind v4 + Firebase (Auth, Firestore, Storage).
Mỗi chủ quán 1 organization, chung 1 app + 1 DB, cách ly theo `orgId`.

## Chạy nhanh

```bash
npm install
cp .env.example .env.local   # điền key Firebase rồi mới chạy được
npm run dev                  # http://localhost:3000
```

Docker (key build từ file `.env`, xong rebuild khi đổi key):

```bash
docker compose up --build    # http://localhost:3000
```

## Lệnh

| Lệnh | Để làm gì |
|---|---|
| `npm run dev` / `build` / `start` / `lint` | dev / build / chạy prod / lint |
| `npm test` | test logic (vitest, ≥40 case) |
| `npm run migrate` | đẩy seed demo lên Firestore (idempotent) |
| `npm run seed:users` | tạo 5 user demo + gán role |
| `npm run backfill:org` | gán org cho data cũ (chạy 1 lần trước khi siết rules) |
| `npm run check:orphans` | quét rác quan hệ (0 mới pass) |
| `npm run verify:org` | kiểm tra cách ly 2 org (6 case) |
| `npm run reset:demo -- --yes --org <orgId>` | xóa data demo của 1 org + seed lại |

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
