# 01. Chức năng hiện có

Stack: Next.js 16 + React 19 + Tailwind v4 + TypeScript. Dữ liệu hiện tại lưu ở localStorage, chưa có backend thật.

## Route

| Route | Chức năng |
|---|---|
| `/` | Landing page: hero, khóa học, giảng viên, liên hệ, footer |
| `/login` | Đăng nhập mock, 3 tài khoản demo 1-click |
| `/dashboard` | Tổng quan: KPI lớp, học viên, đã thu, cần thu, lịch sắp tới, chờ đóng phí |
| `/dashboard/schedule` | Lịch kiểu Google Calendar: ngày/tuần/tháng, tạo/sửa/xóa, kéo thả đổi giờ |
| `/dashboard/classes` | CRUD lớp học: tên, giảng viên, thứ, giờ, học phí, active |
| `/dashboard/students` | CRUD học viên: tên, phụ huynh, SĐT, trình độ, email, ngày nhập học |
| `/dashboard/billing` | Hóa đơn: tổng đã thu/chưa đóng, lọc, tạo mới, toggle đã đóng/chưa đóng |
| `/dashboard/attendance` | Điểm danh theo lớp + ngày: Có mặt/Có phép/Vắng + nhận xét, lưu theo buổi |

## Auth và phân quyền

- 5 tài khoản mock: admin, 2 teacher, 2 student
- Session lưu localStorage key `may_guitar_session`
- Sidebar lọc menu theo role, nhưng chưa chặn URL trực tiếp

| Menu | admin | teacher | student |
|---|---|---|---|
| Tổng quan | x | x | x |
| Lịch học | x | x | x |
| Lớp học | x | | |
| Học viên | x | | |
| Điểm danh | x | x | |
| Học phí | x | | x |

## Component

- UI kit: Button, Card, Input, Select, Modal, Table, Badge, Spinner, Loading, EmptyState
- Calendar: Header, MiniCalendar, MonthView, TimeGridView, MobileWeekView, EventPopover, ClassDialog
- PWA: ServiceWorkerRegister, OfflineBanner, InstallPrompt
- Shell: Sidebar, Navbar, ProtectedRoute, ThemeToggle, LandingImage
- Theme sáng/tối, responsive mobile + desktop

## Service

| Service | Key localStorage | Seed | CRUD |
|---|---|---|---|
| Auth | `may_guitar_session` | 5 user | signIn, signOut, getCurrentUser, subscribe |
| Student | `may_guitar_students` | 7 học viên | getAll, create, update, delete |
| Class | `may_guitar_classes` | 5 lớp | getAll, create, update, delete |
| Billing | `may_guitar_invoices` | 12 hóa đơn | getAll, create, updateStatus |
| Attendance | `may_guitar_attendance` | 4 buổi | getSheet, saveSheet |

## PWA và vận hành

- Manifest tiếng Việt, start_url `/dashboard`, standalone, icons 192/512/maskable
- sw.js cache app shell, offline fallback `/login`
- Docker multi-stage standalone, healthcheck, non-root, compose giới hạn RAM/log
- `output: standalone` đã bật
