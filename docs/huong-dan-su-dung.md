# Hướng dẫn sử dụng (cho người dùng cuối — cập nhật 06/10)

Mở app ở địa chỉ đã deploy (local: `http://localhost:3000`). Tài khoản do cấp trên
cấp, **không tự đăng ký**. Quên mật khẩu thì bấm "Quên mật khẩu?" ở trang đăng nhập.

## 1. Đăng nhập + đổi mật khẩu

1. Vào `/login`, nhập email + mật khẩu tạm (hoặc nút Google nếu email đã liên kết).
2. Lần đầu bắt buộc đổi mật khẩu ở `/dashboard/profile` → mục Đổi mật khẩu.
3. Sai email/MK → báo "Email hoặc mật khẩu không đúng". Hiện "Tài khoản chưa thuộc
   tổ chức" → liên hệ quản trị quán. Hiện "Tổ chức đã bị khóa" → quán đang bị tắt.

## 2. Chủ quán (lần đầu)

1. Đăng nhập → tự vào trang thiết lập 4 bước: logo → banner/ảnh (bỏ qua được) →
   thông tin quán → khóa học đầu tiên. Xong mới vào được trang chính.
2. Vào **Thành viên** tạo tài khoản giáo viên/học viên (email + mật khẩu tạm, báo họ đổi ngay).
3. Vào **Lớp học** tạo lớp → **Sĩ số** thêm học viên vào lớp.
4. Vào **Học phí** bấm **Tạo phí tháng**, kiểm tra số "sẽ tạo/bỏ qua" rồi xác nhận.
5. Logo/banner tải ở bước thiết lập; đổi sau thì báo quản trị (chưa có trang sửa).

## 3. Quản trị tổng (superadmin)

1. Đăng nhập → vào `/superadmin` (gõ tay địa chỉ, không có trong menu).
2. **Tạo tổ chức mới** → sang **Cấp tài khoản chủ quán** (chọn org vừa tạo, đặt mật khẩu tạm).
3. Bật/tắt quán ở danh sách (tắt → cả quán không login được). Không đọc được dữ liệu trong quán.

## 4. Công việc hằng ngày

| Việc | Ai | Ở đâu |
|---|---|---|
| Điểm danh buổi học | GV, chủ, quản trị | Điểm danh → chọn lớp + ngày → Lưu |
| Xem lịch sử + % chuyên cần, xóa buổi chấm nhầm | GV, chủ, quản trị | Điểm danh → tab Lịch sử & Thống kê |
| Tạo/sửa/xóa hóa đơn lẻ | Chủ, quản trị | Học phí (học viên chỉ xem) |
| Tạo phí cả tháng | Chủ, quản trị | Học phí → Tạo phí tháng |
| Thêm/bớt HV trong lớp | Chủ, quản trị | Lớp học → icon Sĩ số |
| Tìm HV (tên không dấu/SĐT), lọc trình độ | Chủ, quản trị | Học viên (20/trang) |
| Khóa/mở tài khoản thành viên | Chủ, quản trị | Thành viên |

## 5. Mất mạng / 2 tab cùng mở

- Mất mạng vẫn xem + chấm được (banner vàng hiện số "Chưa đồng bộ"). Có mạng tự đồng bộ, không bấm gì thêm.
- 2 tab cùng mở: tab kia sửa → tab này báo "Dữ liệu vừa được cập nhật". Bản ghi sau cùng thắng khi trùng.

## 6. Lỗi thường gặp

| Báo gì | Nghĩa là gì / làm sao |
|---|---|
| Truy cập bị từ chối + tên vai trò | Role của bạn không được vào trang đó |
| Bạn không có quyền... | Server chặn (thiếu role hoặc khác tổ chức), liên hệ quản trị |
| Số điện thoại đã tồn tại | Mỗi HV 1 SĐT riêng, tìm HV cũ thay vì tạo mới |
| Lớp đã đầy (n/m) | Lớp đủ sĩ số, không thêm được |
| Giáo viên đã có lớp... + gợi ý thứ | Trùng lịch dạy, đổi thứ/giờ theo gợi ý |
| Đã có hóa đơn tháng... | Tháng đó đã tạo rồi, khỏi tạo lại |
| Tài khoản tạm khóa... | Nhập sai nhiều lần, đợi rồi thử lại |
