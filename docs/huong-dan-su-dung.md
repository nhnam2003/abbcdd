# Hướng dẫn sử dụng web (cho người dùng cuối — cập nhật 20/10)

Tài khoản do cấp trên cấp, **không tự đăng ký**. Quên mật khẩu → bấm "Quên mật khẩu?" ở trang đăng nhập.

## 0. Link đầy đủ

Máy chạy app (local): `http://localhost:3000`. Khi đã deploy Vercel thì dùng URL public của quán.

| Trang | Địa chỉ | Ai vào được |
|---|---|---|
| Trang chủ | `/` | Ai cũng được |
| Đăng nhập | `/login` | Ai cũng được |
| Tổng quan | `/dashboard` | Chủ, quản trị, GV, HV |
| Lịch học | `/dashboard/schedule` | Chủ, quản trị, GV, HV |
| Lớp học | `/dashboard/classes` | Chủ, quản trị |
| Học viên | `/dashboard/students` | Chủ, quản trị |
| Giáo viên | `/dashboard/teachers` | Chủ, quản trị |
| Chấm lương GV | `/dashboard/payroll` | Chủ, quản trị |
| Báo cáo doanh thu | `/dashboard/reports` | Chủ, quản trị |
| Cài đặt quán | `/dashboard/settings` | Chủ, quản trị |
| Thành viên | `/dashboard/members` | Chủ, quản trị |
| Điểm danh | `/dashboard/attendance` | Chủ, quản trị, GV |
| Học phí & Hóa đơn | `/dashboard/billing` | Chủ, quản trị, GV, HV |
| Thông báo | `/dashboard/notifications` | Chủ, quản trị, GV, HV |
| Báo nghỉ | `/dashboard/notices` | Chủ, quản trị, GV |
| Lead học thử (pipeline tư vấn) | `/dashboard/leads` | Chủ, quản trị |
| Học viên của tôi | `/dashboard/my-students` | Chủ, quản trị, GV |
| Hồ sơ + đổi MK + bật/tắt nhắc | `/dashboard/profile` | Chủ, quản trị, GV, HV |
| Cổng phụ huynh/HV | `/portal` | Phụ huynh, HV |
| Thiết lập quán lần đầu | `/onboarding` | Chủ quán (tự mở sau login) |
| Quản trị tổng | `/superadmin` | Superadmin (gõ tay, không có trong menu) |

Trang quản trị hệ thống (không phải người dùng cuối): Firebase Console `console.firebase.google.com` (project `maycente`),
Supabase Dashboard `supabase.com/dashboard` (kho ảnh), Vercel (URL public).

## 1. Đăng nhập + đổi mật khẩu

1. Vào `/login`, nhập email + mật khẩu tạm (hoặc nút Google nếu email đã liên kết).
2. Lần đầu đổi ngay mật khẩu ở `/dashboard/profile` → mục Đổi mật khẩu.
3. Báo "Tài khoản chưa thuộc tổ chức" → liên hệ quản trị quán. Báo "Tổ chức đã bị khóa" → quán đang bị tắt.

## 2. Quản trị tổng (superadmin, lần đầu dựng quán mới)

1. Đăng nhập → gõ tay `/superadmin`.
2. **Tạo tổ chức mới** → sang **Cấp tài khoản chủ quán** (chọn org vừa tạo, đặt mật khẩu tạm, báo chủ quán).
3. Bật/tắt quán ở danh sách (tắt → cả quán không login được). Không đọc được dữ liệu trong quán.

## 3. Chủ quán (lần đầu)

1. Đăng nhập → tự vào trang thiết lập 4 bước: logo → banner/ảnh (bỏ qua được) → thông tin quán → khóa học đầu tiên. Xong mới vào được trang chính.
2. Vào **Cài đặt quán** điền tên/địa chỉ/SĐT + **mã ngân hàng (BIN), số tài khoản, tên chủ TK** — 3 mục này để hiện QR chuyển khoản cho phụ huynh. Đổi logo/banner ở đây.
3. Vào **Thành viên** tạo tài khoản: giáo viên (role GV), học viên (role HV), phụ huynh (role PH, nhớ **liên kết con** ở cột liên kết để PH xem được đúng con).
4. Vào **Lớp học** tạo lớp → icon **Sĩ số** thêm học viên vào lớp.
5. Vào **Học phí** bấm **Tạo phí tháng**, kiểm tra số "sẽ tạo/bỏ qua" rồi xác nhận.

## 4. Học phí: GV tạo bill, phụ huynh chuyển khoản + nộp biên lai, GV duyệt

1. **GV tạo bill**: Học phí → **Tạo hóa đơn học phí**, chọn HV + lớp mình dạy + tháng + số tiền → bill ở trạng thái Chưa đóng. Tháng đầu tiên của HV làm tay bước này.
2. **Các tháng sau máy tự soạn**: sang tháng mới, lần đầu chủ/quản trị mở app, hệ tự tạo bill pending cho lớp đang hoạt động (bỏ HV gói buổi + bảo lưu) → Học phí hiện banner **bill chờ chủ duyệt** → chủ kiểm tra bấm **Duyệt** thì phụ huynh mới thấy để đóng. GV không duyệt thay.
2. **Phụ huynh đóng**: vào `/portal` → mục Hóa đơn → bấm **QR chuyển khoản** (quét app ngân hàng, nội dung đã điền sẵn) → chuyển xong bấm **Nộp biên lai**, chọn ảnh chụp màn hình giao dịch.
3. **GV kiểm tra**: Học phí → cột **Biên lai** bấm **Xem ảnh** đối chiếu tiền về → **Duyệt bill** (hóa đơn sang Đã đóng, PH nhận báo) hoặc **Từ chối** (PH nộp lại ảnh rõ hơn).
4. Trạng thái ở portal: Chưa đóng → Chờ GV duyệt → Đã đóng; Bị từ chối thì nộp lại. Đang chờ duyệt không nộp đè được.
5. Hóa đơn đã Đã đóng: chủ/quản trị bấm icon máy in để **in biên lai** (có QR + số tiền bằng chữ).

## 5. Thông báo nhắc tự động + báo nghỉ

- Hệ tự quét mỗi ngày: **hóa đơn quá hạn 7 ngày** báo PH, **tối hôm trước có lớp** báo PH + GV, GV báo nghỉ báo PH kèm ngày bù.
- Xem ở chuông góc phải, trang **Thông báo**, hoặc card Thông báo trong `/portal`.
- **Bật/tắt từng loại**: Hồ sơ → mục Nhắc tự động (3 công tắc + biên lai chuyển khoản).
- **GV báo nghỉ**: trang **Báo nghỉ** → chọn lớp + ngày nghỉ + ngày bù đề xuất + lý do → Gửi. PH thấy ngay ở portal, không chờ quét.
- Quản trị muốn quét ngay: trang Thông báo → **Quét nhắc ngay** (không gửi trùng).

## 5b. Lead học thử từ landing (trang chủ)

- Khách vào trang chủ → mục **Liên hệ** → form **Đăng ký học thử** (tên + SĐT + khóa quan tâm). Ai cũng gửi được, không cần đăng nhập.
- Lead hiện gần như ngay ở **Lead học thử** (`/dashboard/leads`) + chuông báo cho chủ/quản trị. Cùng SĐT đang chờ liên hệ hoặc gửi ≥2 lần trong 24h sẽ bị chặn (chống spam).
- Xử lý lead: bấm **Xử lý** → gán tư vấn viên + đặt lịch học thử + đổi trạng thái (Mới → Đã liên hệ → Học thử → Đã chốt / Không chốt).
- **Chốt → Tạo học viên**: điền tên phụhuynh (bắt buộc), kiểm tra SĐT/trình độ, chọn lớp thử (tùy chọn) → tạo hồ sơ HV + xếp lớp, lead sang Đã chốt.
- Trang hiện tỷ lệ lead → HV của tháng ở ngay đầu trang.

## 6. Công việc hằng ngày

| Việc | Ai | Ở đâu |
|---|---|---|
| Điểm danh buổi học | GV, chủ, quản trị | Điểm danh → chọn lớp + ngày → Lưu |
| Lịch sử + % chuyên cần, xóa buổi chấm nhầm | GV, chủ, quản trị | Điểm danh → tab Lịch sử & Thống kê |
| Tạo bill lẻ / tạo phí cả tháng | Chủ, quản trị (GV chỉ tạo bill lớp mình) | Học phí |
| Sửa/xóa hóa đơn | Chủ, quản trị | Học phí (icon sửa/xóa) |
| Thêm/bớt HV trong lớp | Chủ, quản trị | Lớp học → icon Sĩ số |
| Tìm HV (tên không dấu/SĐT), lọc trình độ | Chủ, quản trị | Học viên (20/trang) |
| Thêm ảnh HV | Chủ, quản trị | Học viên → sửa → chọn ảnh đại diện |
| Khóa/mở tài khoản, gán liên kết con cho PH | Chủ, quản trị | Thành viên |
| Xin nghỉ cho con | Phụ huynh (HV người lớn được GV cấp quyền thì tự xin) | Portal → form Xin nghỉ (GV duyệt → tự tính có phép) |
| Cấp quyền tự quản phí cho HV người lớn | GV (lớp mình dạy), chủ/quản trị | Học viên của tôi → Cấp quyền tự quản |
| Chấm công, duyệt lương/ứng lương GV | Chủ, quản trị | Lương GV |
| Bán/gia hạn gói buổi | Chủ, quản trị | Học viên → icon vé |
| Chuyển lớp / bảo lưu | Chủ, quản trị | Học viên → icon chuyển |

## 7. Mất mạng / 2 tab cùng mở

- Mất mạng vẫn xem + chấm được (banner vàng hiện số "Chưa đồng bộ"). Có mạng tự đồng bộ, không bấm gì thêm.
- 2 tab cùng mở: tab kia sửa → tab này báo "Dữ liệu vừa được cập nhật". Bản ghi sau cùng thắng khi trùng.

## 8. Lỗi thường gặp

| Báo gì | Nghĩa là gì / làm sao |
|---|---|
| Truy cập bị từ chối + tên vai trò | Role của bạn không được vào trang đó (xem bảng mục 0) |
| Bạn không có quyền... | Server chặn (thiếu role hoặc khác tổ chức), liên hệ quản trị |
| Số điện thoại đã tồn tại | Mỗi HV 1 SĐT riêng, tìm HV cũ thay vì tạo mới |
| Lớp đã đầy (n/m) | Lớp đủ sĩ số, không thêm được |
| Giáo viên đã có lớp... + gợi ý thứ | Trùng lịch dạy, đổi thứ/giờ theo gợi ý |
| Đã có hóa đơn tháng... | Tháng đó đã tạo rồi, khỏi tạo lại |
| Biên lai đang chờ duyệt... | Đợi GV xác nhận, đừng nộp thêm |
| Bạn chỉ được tạo bill lớp mình dạy | GV tạo nhầm lớp của GV khác |
| Bạn chỉ được duyệt bill lớp mình dạy | Bill đó không phải lớp bạn |
| Tài khoản tạm khóa... | Nhập sai nhiều lần, đợi rồi thử lại |
| Chưa cấu hình Supabase Storage... | Thiếu key ảnh ở server, báo kỹ thuật |
| Học phí nhập âm vẫn nhận | Hệ đã chặn số âm, kiểm tra lại số đã nhập |
