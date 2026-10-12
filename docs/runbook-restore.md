# Runbook Restore Firestore (P3-07)

## Backup
- Bật PITR cho `default` (asia-southeast1) trong Console → Firestore → Disaster recovery.
- Export định kỳ ra bucket `backups/` giữ 30 ngày (Scheduled export). Kiểm tra file mới nhất mỗi sáng thứ 2.

## Restore 3 bước (chỉ admin)
1. Xác định thời điểm cần restore (VD `2026-10-01T00:00:00+07:00`). Dừng ghi mới: báo team không tạo/sửa invoice/điểm danh.
2. Console → Firestore → Import/Export → Import từ backup `backups/YYYY-MM-DD` vào database mới hoặc ghi đè collection lỗi (`invoices`, `attendance_sheets` trước).
3. Verify: đếm docs (`students` 7, `classes` 5...), mở app reload 2 máy thấy cùng data, check `monthKey` sort đúng. Ghi ngày restore vào task P3-07.

## Cảnh báo
- Backup fail → log Cloud Function + email admin (Trigger Email). Dashboard admin hiện toast khi `permission-denied`/backup trễ.
- Không restore đè `users/` nếu chỉ lỗi nghiệp vụ (tránh mất role mới gán).
