# Tài khoản test (4 roles + dữ liệu demo)

File này mô tả bộ tài khoản test flow bill, **không chứa mật khẩu**
(mật khẩu tạm nằm ở `docs/tai-khoan-local.md` — file local, không commit).

## 4 tài khoản (org "abc")

| Vai trò | Email | Dùng để test gì |
|---|---|---|
| Quản trị | `admin.test@maycenter.local` | Duyệt bill, tạo phí tháng, quét nhắc |
| Giáo viên | `teacher.test@maycenter.local` | Tạo bill lớp Demo, duyệt/từ chối biên lai |
| Học viên | `student.test@maycenter.local` | Xem bill ở Học phí |
| Phụ huynh | `parent.test@maycenter.local` | Portal: QR chuyển khoản + nộp biên lai (đã link con) |

## Dữ liệu demo kèm theo

- 1 học viên "Học Viên Demo" (HV + PH đều link tới hồ sơ này)
- 1 giáo viên "Thầy Demo Guitar" (link `userId` tới acc GV)
- 1 lớp "Lớp Demo Guitar" (Thứ 2 18:00–19:30, 800k/tháng, do GV dạy, HV đã trong lớp)

## Tạo lại / tạo cho org khác

App đã chuyển sang Supabase, không còn script seed Firebase. Tạo trực tiếp:

1. Đăng nhập owner/admin → `/dashboard/members` → thêm giáo viên/học viên/phụ huynh
   (Edge Function `admin-users` tạo auth user + mật khẩu tạm).
2. Tạo hồ sơ học viên/giáo viên/lớp trong `/dashboard/students`, `/dashboard/teachers`,
   `/dashboard/classes`, rồi liên kết phụ huynh với học viên ở trang thành viên.
3. User mới **phải đổi mật khẩu** ở `/dashboard/profile` sau lần login đầu.
