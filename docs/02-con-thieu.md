# 02. Còn thiếu gì

## Bảo mật và dữ liệu

- Auth giả, pass plain text trong bundle JS, ai biết email demo là vào được
- Không có đăng ký, quên mật khẩu, đổi mật khẩu, khóa tài khoản, JWT, hash
- Phân quyền chỉ ẩn menu, gõ URL trực tiếp vẫn vào được
- 100% localStorage: xóa cache là mất, mỗi máy 1 DB riêng, không dùng chung thu ngân và giáo viên
- Không backup, không sync đa tab, không mã hóa, giới hạn 5MB
- `.env.local` có key Firebase nhưng chưa dùng, toàn placeholder

## Nghiệp vụ rời rạc

- Xóa học viên không xóa invoice và điểm danh liên quan
- Xóa lớp không xóa invoice liên quan
- Tạo lớp mới luôn rỗng `studentIds`, chưa có enroll chọn học viên
- Điểm danh fallback lấy tất cả học viên khi lớp rỗng nên dễ chấm nhầm
- Lịch là lịch tuần lặp lại, chưa có nghỉ lễ, học bù, ca đột xuất, chấm công giáo viên
- Tháng lưu string `08/2026` nên sort sai, chưa có công nợ dồn, nhắc nợ, biên lai
- Billing thiếu sửa full và xóa, thiếu tạo hàng loạt theo tháng, giảm giá, hoàn tiền, phương thức thanh toán
- Attendance thiếu lịch sử theo học viên, thống kê %, báo cáo vắng, xóa buổi

## Validate và UX

- SĐT, email chưa check format và trùng
- Học phí nhập âm vẫn nhận
- Thiếu ngày sinh, địa chỉ, ghi chú sức khỏe, lịch sử học
- Xóa dùng `confirm()` trình duyệt, chưa có modal xác nhận đẹp
- Chưa có search, sort, paginate, 300 học viên thật sẽ lag
- Chưa có toast lỗi, loading skeleton
- Chưa xuất Excel, PDF

## Vận hành trung tâm thật

- Chưa có quản lý giáo viên, hợp đồng, lương theo giờ, chấm công, ứng lương
- Chưa có chi nhánh, phòng học, sức chứa, chống trùng phòng
- Chưa có CRM lead, pipeline tư vấn, học thử, chuyển thành học viên chính thức
- Chưa có xếp lớp theo trình độ, chuyển lớp, bảo lưu, gói buổi trừ dần
- Chưa có portal phụ huynh và học viên xem lịch, nợ phí, xin nghỉ
- Chưa có thông báo push, SMS, Zalo OA, email nhắc phí và nghỉ học
- Chưa có thanh toán online MoMo, ZaloPay, VNPay, QR VietQR
- Chưa có kho đàn, bán và cho thuê nhạc cụ, tồn kho
- Chưa có báo cáo doanh thu, lấp đầy, retention, chuyên cần
- Chưa có audit log, RBAC server, upload hồ sơ
