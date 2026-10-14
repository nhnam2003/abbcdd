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

## Tạo lại / tạo cho org khác (không hardcode)

```bash
# Xem org có thật trong DB
node scripts/seed-four-roles.mjs --list-orgs

# Seed (mọi giá trị truyền tham số, thiếu là báo lỗi, không dùng mặc định ngầm)
node scripts/seed-four-roles.mjs --org <orgId> \
  --admin-email a@x --teacher-email b@x --student-email c@x --parent-email d@x \
  --student-phone 09xxxxxxxx --teacher-phone 09xxxxxxxx \
  --class-name "Tên lớp" --tuition 800000 \
  --schedule-day "Thứ 2" --schedule-time "18:00 - 19:30"
```

Script idempotent: email đã tồn tại thì chỉ đảm bảo đúng role/org/link, không đổi password.
User mới **phải đổi mật khẩu** ở `/dashboard/profile` sau lần login đầu.
