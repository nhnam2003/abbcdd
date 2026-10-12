# Quy tắc commit

## Format (bắt buộc)

```text
<type>(<scope>): <mô tả ngắn, chữ thường, không dấu chấm cuối>
```

- `scope` = mã task docs (VD `F1-01`, `P0-04`) hoặc tên module (VD `auth`, `billing`).
  Task F1-01 commit mẫu:

```text
feat(F1-01): teacher module domain and repository
feat(F1-01): teacher CRUD page with contract alerts
feat(F1-01): pick teacher from list when creating class
```

Ví dụ đúng (lấy từ lịch sử repo):

```text
feat: update package.json and Dockerfile
refactor: migrate services to use new modules and improve structure
feat: setup firebase
chore: remove dead files (unused lib shims, helper, template svgs)
```

## Type dùng trong repo

| Type | Khi nào dùng |
|---|---|
| `feat` | Tính năng mới, thêm file/module mới |
| `fix` | Sửa bug (ghi rõ mã task docs nếu có, VD `fix P3-02: ...`) |
| `refactor` | Chuyển code không đổi hành vi |
| `chore` | Xóa file thừa, nâng version, config build/lint |
| `docs` | Chỉ sửa tài liệu |
| `test` | Thêm/sửa test |

## Quy tắc

1. Mô tả bằng tiếng Anh ngắn gọn; chi tiết dài viết ở docs task, không nhét vào message.
2. 1 commit = 1 việc. Không gộp refactor + fix bug + xóa file vào 1 commit.
3. Không commit: `.env`, `.env.local` (đã ignore), password/mật khẩu tạm, file trong `docs/` local (đang ignore — muốn lên git thì bỏ `/docs` khỏi `.gitignore` trước).
4. Bug từ test tay: message ghi scope là mã task để truy vết, VD `fix(P0-04): chặn SĐT thiếu đầu số`.
5. Không amend commit đã push, không force-push `main`. Lỡ sai thì commit sửa mới.
6. Trước khi commit: `git status` + `git diff` kiểm tra đúng file định đưa lên; `npm run build` xanh.
