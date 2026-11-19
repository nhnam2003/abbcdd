# Backend Plan — NestJS Monorepo

Mục tiêu: tách toàn bộ nghiệp vụ phía server của May Guitar Center ra backend
NestJS riêng, dùng Firebase Admin SDK làm lớp lưu trữ (giữ nguyên Firestore/Auth
đang chạy) và cung cấp REST API có version cho web Next.js.

## Kiến trúc

```
backend/
  apps/api                 # entrypoint HTTP (Nest + Express)
    src/main.ts            # bootstrap, Swagger, global pipes/filters
    src/app.module.ts      # gắn các feature module
    src/modules/<feature>  # controller + service + dto theo bounded context
  libs/common              # DomainError, HTTP exception filter, helpers
  libs/auth                # Firebase guard, @Roles, @Public, @CurrentUser
  libs/firebase            # Firebase Admin provider (Firestore + Auth)
  libs/domain              # domain thuần (không phụ thuộc Nest/Firebase)
```

- Prefix toàn bộ API: `/v1`.
- Auth: Bearer Firebase ID token → `FirebaseAuthGuard` → `users/{uid}` → `role/orgId`.
- Cách ly đa tổ chức: mọi truy vấn gắn `orgId` của caller; `superadmin` được truyền `orgId`.
- Domain thuần được port nguyên từ `src/modules/*` để giữ đúng policy đã test.
- Swagger UI: `GET /docs` (JSON tại `/docs-json`).
- Build production dùng webpack (`nest build api` → `dist/apps/api/main.js`) để
  bundle path alias `@app/*` và tránh lỗi resolve khi chạy Node.

## Chạy local

```bash
cd backend
npm install
cp .env.example .env        # điền FIREBASE_PROJECT_ID/CLIENT_EMAIL/PRIVATE_KEY
npm run start:dev           # http://localhost:4000/v1, docs tại /docs
npm run build && npm start  # bản production
npm test                    # vitest cho libs/domain
npm run lint
```

Thiếu cấu hình Firebase thì app vẫn khởi động; `/v1/health` trả
`firebaseConfigured: false` và các API cần dữ liệu trả 503.

## Trạng thái

Đã triển khai đủ 12 nhóm module trong bảng dưới đây. `npm run build`,
`npm run lint` và `npm test` (11 test domain) đều pass; khởi động thật đã smoke
test `/v1/health`.

## Danh sách API

### Health / Identity
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/health` | public | Liveness + cấu hình Firebase |
| GET | `/v1/me` | đăng nhập | Hồ sơ người gọi |

### Orgs (superadmin)
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/orgs` | superadmin | List tổ chức + số thành viên |
| POST | `/v1/orgs` | superadmin | Tạo tổ chức |
| PATCH | `/v1/orgs/:id` | superadmin | Bật/tắt hoặc cập nhật |
| GET | `/v1/orgs/current` | owner/admin/teacher | Org của caller |
| PATCH | `/v1/orgs/current` | owner/admin | Cập nhật org mình (logo, bank...) |

### Members (tài khoản)
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/members?orgId=` | owner/admin/superadmin | List tài khoản trong org |
| POST | `/v1/members` | owner/admin/superadmin | Cấp tài khoản (Firebase Auth + users) |
| PATCH | `/v1/members/:uid` | owner/admin/superadmin | Khóa/mở tài khoản |
| GET | `/v1/members/students` | owner/admin/teacher | Tài khoản HV + lớp + canSelfPay |
| PATCH | `/v1/members/students/:uid/self-pay` | owner/admin/teacher | Cấp/thu quyền tự đóng phí |

### Students
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/students` | owner/admin/teacher | List HV trong org |
| GET | `/v1/students/:id` | owner/admin/teacher | Chi tiết HV |
| POST | `/v1/students` | owner/admin | Tạo HV (chặn trùng SĐT) |
| PATCH | `/v1/students/:id` | owner/admin | Cập nhật HV |
| DELETE | `/v1/students/:id` | owner/admin | Xóa HV + cascade invoice |
| GET | `/v1/students/:id/stats` | owner/admin/teacher | Thống kê điểm danh |

### Teachers
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/teachers` | owner/admin | List giáo viên |
| GET | `/v1/teachers/:id` | owner/admin | Chi tiết GV |
| POST | `/v1/teachers` | owner/admin | Tạo GV |
| PATCH | `/v1/teachers/:id` | owner/admin | Cập nhật GV |
| DELETE | `/v1/teachers/:id` | owner/admin | Xóa GV |

### Classes + Enrollments
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/classes` | đăng nhập | List lớp (teacher thấy lớp mình) |
| GET | `/v1/classes/:id` | đăng nhập | Chi tiết lớp |
| POST | `/v1/classes` | owner/admin | Tạo lớp (check sĩ số + trùng lịch GV) |
| PATCH | `/v1/classes/:id` | owner/admin | Cập nhật lớp |
| DELETE | `/v1/classes/:id` | owner/admin | Xóa lớp |
| POST | `/v1/classes/:id/students/:studentId` | owner/admin | Xếp HV vào lớp |
| DELETE | `/v1/classes/:id/students/:studentId` | owner/admin | Gỡ HV khỏi lớp |
| GET | `/v1/enrollments?studentId=&classId=` | owner/admin | Lịch sử ghi danh |
| POST | `/v1/enrollments/transfer` | owner/admin | Chuyển lớp |
| POST | `/v1/enrollments/hold` | owner/admin | Bảo lưu |
| GET | `/v1/enrollments/suggest/:studentId` | owner/admin | Gợi ý lớp phù hợp |

### Attendance
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/attendance?classId=&date=` | owner/admin/teacher | Sheet 1 buổi |
| GET | `/v1/attendance/by-class/:classId?month=` | owner/admin/teacher | Sheets theo lớp/tháng |
| PUT | `/v1/attendance` | owner/admin/teacher | Lưu sheet + trừ gói buổi |
| DELETE | `/v1/attendance?classId=&date=` | owner/admin | Xóa sheet |

### Billing
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/invoices` | owner/admin/teacher | List hóa đơn org (GV lọc lớp mình) |
| GET | `/v1/invoices/:id` | owner/admin/teacher | Chi tiết hóa đơn |
| GET | `/v1/invoices/by-student/:studentId` | owner/admin/teacher | Hóa đơn của HV |
| POST | `/v1/invoices` | owner/admin | Tạo hóa đơn |
| PATCH | `/v1/invoices/:id` | owner/admin | Sửa hóa đơn |
| PATCH | `/v1/invoices/:id/status` | owner/admin | Đổi trạng thái |
| DELETE | `/v1/invoices/:id` | owner/admin | Xóa hóa đơn |
| POST | `/v1/invoices/monthly` | owner/admin | Tạo hàng loạt theo tháng |
| POST | `/v1/invoices/:id/print-log` | owner/admin/teacher | Ghi log in biên lai |
| GET | `/v1/reports/revenue` | owner/admin | Doanh thu 12 tháng + công nợ |
| GET | `/v1/invoices/:id/receipt` | owner/admin/teacher | Số tiền bằng chữ + VietQR |

### Packages
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/packages/by-student/:studentId` | owner/admin/teacher | Gói của HV |
| POST | `/v1/packages` | owner/admin | Bán gói buổi |
| PATCH | `/v1/packages/:id` | owner/admin | Gia hạn/điều chỉnh gói |

### Payroll
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/payroll?month=` | owner/admin | Bảng lương tháng |
| PATCH | `/v1/payroll/:teacherId/:month/bonus` | owner/admin | Đặt thưởng |
| POST | `/v1/payroll/:teacherId/:month/approve` | owner/admin | Duyệt |
| POST | `/v1/payroll/:teacherId/:month/pay` | owner/admin | Chi lương |
| POST | `/v1/payroll/:teacherId/:month/unlock` | owner/admin | Mở khóa về nháp |
| GET | `/v1/advances?teacherId=` | owner/admin | Ứng lương |
| POST | `/v1/advances` | owner/admin | Tạo ứng lương |
| DELETE | `/v1/advances/:id` | owner/admin | Xóa ứng lương |

### Notifications
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/notifications` | đăng nhập | Thông báo của tôi (limit 100) |
| GET | `/v1/notifications/unread-count` | đăng nhập | Số chưa đọc |
| PATCH | `/v1/notifications/:id/read` | đăng nhập | Đánh dấu đã đọc |
| PATCH | `/v1/notifications/read-all` | đăng nhập | Đọc tất cả |
| GET | `/v1/notifications/prefs` | đăng nhập | Tùy chọn nhận |
| PUT | `/v1/notifications/prefs` | đăng nhập | Lưu tùy chọn |
| POST | `/v1/notifications/sweep` | owner/admin | Quét nợ/lịch mai/báo nghỉ + auto bill |
| POST | `/v1/notifications/notice` | owner/admin/teacher | Báo nghỉ 1 buổi |
| POST | `/v1/notifications/review` | owner/admin/teacher | Duyệt/từ chối biên lai |

### Leads
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| POST | `/v1/leads` | public | Nhận lead landing (chống spam) |
| GET | `/v1/leads` | owner/admin | Pipeline lead |
| PATCH | `/v1/leads/:id` | owner/admin | Cập nhật trạng thái/tư vấn |
| POST | `/v1/leads/convert` | owner/admin | Chốt lead → học viên (+xếp lớp) |

### Portal + Materials
| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/v1/portal/summary` | parent/student | Lịch, điểm danh, phí, tài liệu, đơn nghỉ |
| POST | `/v1/portal/leaves` | parent/student(canSelfPay) | Tạo đơn nghỉ |
| PATCH | `/v1/portal/leaves/:id` | owner/admin/teacher | Duyệt/từ chối đơn nghỉ |
| GET | `/v1/portal/leaves` | owner/admin/teacher | Đơn nghỉ chờ duyệt |
| POST | `/v1/portal/payment-proof` | parent/student | Nộp biên lai CK |
| GET | `/v1/materials` | đăng nhập | Tài liệu lớp |
| POST | `/v1/materials` | owner/admin | Thêm tài liệu |
| DELETE | `/v1/materials/:id` | owner/admin | Xóa tài liệu |

## Thứ tự triển khai / commit

Tất cả các bước dưới đây đã hoàn tất trên nhánh `main`.

1. `chore(backend): scaffold NestJS monorepo + API plan`
2. `feat(backend-core): firebase admin, auth guard, errors, swagger`
3. `feat(backend-domain): port pure domain logic`
4. `feat(backend-orgs): organizations + members`
5. `feat(backend-students): students + teachers`
6. `feat(backend-classes): classes + enrollments`
7. `feat(backend-attendance): attendance sheets`
8. `feat(backend-billing): invoices + packages + reports`
9. `feat(backend-payroll): payroll + advances`
10. `feat(backend-notifications): in-app notifications + sweep`
11. `feat(backend-leads): landing leads + convert`
12. `feat(backend-portal): portal + materials`

## Ghi chú tích hợp

- Frontend Next.js vẫn chạy độc lập; backend đọc/ghi cùng Firestore nên dữ liệu
  dùng chung. Có thể chuyển dần `src/services/*` sang gọi REST (`NEXT_PUBLIC_API_BASE_URL`).
- Realtime `onSnapshot` phía client chưa thay thế; REST phục vụ CRUD + tác vụ server.
- Không đổi schema Firestore, không đổi security rules.
