# TODO — 1 list duy nhất, làm tới đâu tick tới đó (cập nhật 2026-10-05)

Ký hiệu: `[x]` xong code + build xanh · `[~]` đang dở · `[ ]` chưa làm.
Ghi chú trong ngoặc = việc còn lại. Chi tiết mở file phase tương ứng (`docs/phases/P0.md`…).
Quy tắc tick: tick cả dòng này + header `Status` trong task. Không tick nếu còn việc code.
Quy ước P = sửa/ổn định (làm trước), F = tính năng mới (làm sau). Thứ tự: P0 → P1 → P2 → P3 → M0 → F1 → F2 → F3 → F4.

Tiến độ code: **37 xong · 1 dở · 10 chưa** (test tay Console không tính vào tick).

## Block A — Sửa + lên backend (làm trước)

### P0. Chặn lỗi nghiêm trọng (5/5 code xong)
- [x] P0-01 Bật allowedRoles chặn URL — [task](phases/P0.md#p0-01) (còn test tay 18 case)
- [x] P0-02 Lớp rỗng báo trống, không fallback HV — [task](phases/P0.md#p0-02) (còn test tay)
- [x] P0-03 Sort tháng billing theo YYYY-MM — [task](phases/P0.md#p0-03) (còn test tay)
- [x] P0-04 Validate học phí/SĐT/email — [task](phases/P0.md#p0-04) (còn test tay)
- [x] P0-05 Modal xác nhận thay confirm() — [task](phases/P0.md#p0-05) (xong hẳn, grep = 0)

### P1. Hoàn thiện CRUD (8/8 code xong 06/10 — xem [P1.md](phases/P1.md), còn test tay)
- [x] P1-01 Billing sửa full + xóa invoice — [task](phases/P1.md#p1-01) (modal sửa + dialog xóa, chỉ admin)
- [x] P1-02 Billing tạo hàng loạt theo tháng — [task](phases/P1.md#p1-02) (nút tạo phí tháng + preview, chỉ admin)
- [x] P1-03 Class enroll/unenroll + sĩ số — [task](phases/P1.md#p1-03) (modal sĩ số thêm/gỡ + đếm)
- [x] P1-04 Check trùng lịch giáo viên — [task](phases/P1.md#p1-04) (lỗi inline + gợi ý ngày trống, check giờ giao nhau)
- [x] P1-05 Student search/filter/paginate — [task](phases/P1.md#p1-05) (search không dấu/SĐT + lọc trình độ + 20/trang)
- [x] P1-06 Chặn trùng SĐT + getById — [task](phases/P1.md#p1-06) (service chặn trùng + form báo inline (find trên list đã tải là chủ ý))
- [x] P1-07 Attendance lịch sử/thống kê/xóa buổi — [task](phases/P1.md#p1-07) (tab lịch sử theo lớp/tháng + % + xóa buổi)
- [x] P1-08 Cascade xóa HV/lớp — [task](phases/P1.md#p1-08) (dialog đếm số + script quét rác (chạy thật: 0 rác))

### P2. Dữ liệu + kỹ thuật (0/5)
- [x] P2-01 Toast/skeleton/empty-state thống nhất — [task](phases/P2.md#p2-01) (toast + skeleton + empty-state có action, gắn 4 trang)
- [x] P2-02 README thật + reset seed — [task](phases/P2.md#p2-02) (README thật + reset:demo theo org)
- [x] P2-03 Nâng lucide, bỏ experimental rủi ro — [task](phases/P2.md#p2-03) (lucide 1.31→1.55, 0 deprecated (experimental useOffline giữ vì là API offline chính thức))
- [x] P2-04 Test cơ bản service + validate — [task](phases/P2.md#p2-04) (vitest 42 case, npm test xanh)
- [ ] P2-05 Ảnh thật + deploy Vercel + test PWA — [task](phases/P2.md#p2-05)

### P3. Backend Firebase (5/7 code xong)
- [x] P3-01 Key + config client — [task](phases/P3.md#p3-01) (còn env Vercel)
- [x] P3-02 Auth email + Google, bỏ mock — [task](phases/P3.md#p3-02) (đã deploy + seed 5 user; còn login thử)
- [x] P3-03 Collections + schema + migrate — [task](phases/P3.md#p3-03) (đếm 7/5/12/4 ok; còn reload máy khác)
- [x] P3-04 Security Rules theo role — [task](phases/P3.md#p3-04) (đã deploy; còn test emulator)
- [x] P3-05 Cache offline + sync đa tab — [task](phases/P3.md#p3-05) (còn test tắt mạng + 2 tab)
- [x] P3-06 Storage ảnh Supabase — [task](phases/P3.md#p3-06) (code xong 13/10; rules đã deploy + buckets tạo qua API 14/10; SQL policies chạy xong + verify upload anon 200 14/10; còn test tay trên app)
- [~] P3-07 Function invoice tháng + backup — [task](phases/P3.md#p3-07) (xong code; kẹt: cần Blaze + deploy riêng)

## Block B — Tính năng mới (chỉ làm khi Block A xong)

### M0. Nền đa tổ chức (0/4 — MỚI, làm trước F1 vì đụng toàn bộ data/rules)
- [x] M0-01 Schema org + orgId bắt buộc + role superadmin — [task](phases/M0.md#m0-01) (roles owner/superadmin + orgId + lọc container)
- [x] M0-02 Rules chặn chéo org — [task](phases/M0.md#m0-02) (đã deploy; query list bắt buộc ràng buộc orgId)
- [x] M0-03 Superadmin cấp org + wizard setup lần đầu — [task](phases/M0.md#m0-03) (/superadmin + /dashboard/members + /onboarding + bỏ signup + backfill 0 thiếu)
- [x] M0-04 Hóa đơn tháng + cài đặt theo org + verify cách ly — [task](phases/M0.md#m0-04) (function per-org + verify cách ly 6/6 (deploy function cần Blaze))

Từ F1 trở đi mọi tính năng mặc định trong phạm vi 1 org (không đọc chéo).

### F1. Nghiệp vụ lõi (0/6)
- [x] F1-01 Quản lý giáo viên — [task](phases/F1.md#f1-01) (CRUD + hợp đồng + lịch rảnh; form lớp chọn GV + cảnh báo ngoài giờ)
- [x] F1-02 Lương/chấm công/ứng lương — [task](phases/F1.md#f1-02) (chấm từ sheets, thiếu không tính khống, duyệt/chi/khóa, rules đã deploy)
- [x] F1-03 Gói buổi trừ dần — [task](phases/F1.md#f1-03) (trừ khi chấm, có phép không trừ, hết/hết hạn chặn, loại khỏi phí tháng, rules đã deploy)
- [x] F1-04 Chuyển lớp/bảo lưu/xếp lớp — [task](phases/F1.md#f1-04) (giữ lịch sử, bảo lưu skip phí tháng, gợi ý không trùng, rules đã deploy)
- [x] F1-05 Biên lai PDF + QR VietQR — [task](phases/F1.md#f1-05) (in HTML + số thành chữ + QR + cài đặt NH + log in, rules đã deploy)
- [x] F1-06 Báo cáo doanh thu — [task](phases/F1.md#f1-06) (12 tháng + theo GV/lớp + top nợ + CSV, test khớp số)

### F2. Portal + thanh toán (3/4)
- [x] F2-01 Portal phụ huynh/học viên — [task](phases/F2.md#f2-01) (portal riêng + xin nghỉ + duyệt tự excused + smoke e2e 9/9)
- [x] F2-02 Bill thủ công GV tạo/HV nộp/GV duyệt — [task](phases/F2.md#f2-02) (code xong 13/10; rules đã deploy + buckets/policies Supabase verify 200 14/10; còn test tay full flow trên app)
- [x] F2-03 Nhắc phí/nhắc lịch — [task](phases/F2.md#f2-03) (code xong 13/10; rules + indexes đã deploy 14/10; còn test tay sweep/notice)
- [x] F2-04 Landing lead/học thử — [task](phases/F2.md#f2-04) (form landing → pipeline + chống spam SĐT + 1 click chốt→HV + xếp lớp; test 14 case; còn deploy rules+indexes + test tay)

### F3. Đa chi nhánh (0/5)
- [ ] F3-01 Chi nhánh/phòng học/sức chứa — [task](phases/F3.md#f3-01)
- [ ] F3-02 Kho nhạc cụ — [task](phases/F3.md#f3-02)
- [ ] F3-03 Ca trực/chi phí/sự kiện — [task](phases/F3.md#f3-03)
- [ ] F3-04 RBAC server + audit log — [task](phases/F3.md#f3-04)
- [ ] F3-05 Upload hồ sơ/chính sách — [task](phases/F3.md#f3-05)

### F4. Scale (0/4)
- [ ] F4-01 BI dashboard + Excel — [task](phases/F4.md#f4-01)
- [ ] F4-02 CRM/feedback/khiếu nại — [task](phases/F4.md#f4-02)
- [ ] F4-03 App riêng học viên — [task](phases/F4.md#f4-03)
- [ ] F4-04 CI/CD + backup + E2E — [task](phases/F4.md#f4-04)

---

## Tiêu chí xong toàn bộ (từ `03-can-lam.md`)

- [x] Gõ URL sai role bị đá về login hoặc 403 (code xong; còn test tay)
- [ ] 300 học viên vẫn tìm kiếm nhanh (P1)
- [x] Xóa học viên và lớp không để lại rác liên quan
- [x] Mất mạng vẫn xem được, có mạng sync lại (code xong; còn test tay)

## Mẫu task mới (giữ ngắn, copy khi cần — chỉ yêu cầu + nghiệm thu, không ghi file/code)

```md
- Status: [ ] Todo
- Done date: —
- Verified by: —
## Yêu cầu (hành vi cần đạt, không tên file)
## Xong khi nào (tick từng dòng, đo được)
## Còn lại (việc tay/test tay)
```
