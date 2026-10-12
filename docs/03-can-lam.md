# 03. Cần làm gì

Ưu tiên từ dễ đến khó, làm theo thứ tự.

## P0. Chặn lỗi nghiêm trọng

- [ ] Bật `allowedRoles` cho từng page dashboard, chặn URL trực tiếp
- [ ] Sửa điểm danh: lớp rỗng thì báo trống, không fallback lấy tất cả học viên
- [ ] Sửa sort tháng billing: lưu thêm `YYYY-MM`, sort theo đó
- [ ] Chặn học phí âm, validate SĐT và email cơ bản
- [ ] Thay `confirm()` bằng Modal xác nhận thống nhất

## P1. Hoàn thiện CRUD còn dở

- [ ] Billing: thêm sửa full và xóa invoice
- [ ] Billing: tạo hàng loạt theo tháng, ví dụ Tạo phí tháng 9
- [ ] Class: enroll và unenroll học viên, check sĩ số tối đa
- [ ] Class: check trùng lịch giáo viên khi tạo và sửa
- [ ] Student: search theo tên và SĐT, filter theo trình độ, paginate
- [ ] Student: chặn trùng SĐT, thêm getById
- [ ] Attendance: xem lịch sử theo lớp và tháng, thống kê % có mặt

## P2. Dữ liệu và kỹ thuật

- [ ] Viết README thật, script reset seed data
- [ ] Thêm toast lỗi, loading skeleton, empty state thống nhất
- [ ] Nâng `lucide-react` lên bản mới, bỏ API experimental rủi ro
- [ ] Thêm test cơ bản cho service và validate
- [ ] Thay ảnh Unsplash bằng ảnh thật trung tâm

## P3. Lên backend thật

- [ ] Điền key Firebase thật vào `.env.local`
- [ ] Chuyển Auth sang Firebase Auth email và Google
- [ ] Tạo Firestore collections: users, students, classes, invoices, attendance_sheets
- [ ] Viết Security Rules theo role
- [ ] Giữ localStorage làm cache offline
- [ ] Storage cho avatar và logo
- [ ] Cloud Function tự tạo invoice hàng tháng

## Tiêu chí xong

- Gõ URL sai role bị đá về login hoặc 403
- 300 học viên vẫn tìm kiếm nhanh
- Xóa học viên và lớp không để lại rác liên quan
- Mất mạng vẫn xem được, có mạng sync lại
