# May Guitar Center — Backend (NestJS monorepo)

REST backend tách ra từ Next.js app, dùng Firebase Admin SDK (Firestore + Auth).

## Chạy

```bash
cd backend
npm install
cp .env.example .env        # điền Firebase service account
npm run start:dev           # http://localhost:4000/v1
```

Swagger UI: http://localhost:4000/docs

## Cấu trúc

```
apps/api/src/modules   # orgs, members, students, teachers, classes, enrollments,
                       # attendance, billing, packages, payroll, notifications,
                       # leads, portal, materials
libs/common            # DomainError + HTTP filter
libs/auth              # FirebaseAuthGuard, @Roles, @Public, @CurrentUser
libs/firebase          # Firebase Admin provider
libs/domain            # domain thuần, không phụ thuộc framework
```

## Env

| Biến | Ý nghĩa |
|---|---|
| `PORT` | cổng HTTP (mặc định 4000) |
| `FIREBASE_PROJECT_ID` | project id |
| `FIREBASE_CLIENT_EMAIL` | service account email |
| `FIREBASE_PRIVATE_KEY` | private key (dùng `\n` để xuống dòng) |
| `CORS_ORIGINS` | danh sách origin, phân tách bằng dấu phẩy |

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run build` | build `apps/api` |
| `npm run start:dev` | chạy watch |
| `npm test` | unit test domain (vitest) |
| `npm run lint` | eslint |

Xem danh sách API đầy đủ tại [`docs/API_PLAN.md`](docs/API_PLAN.md).
