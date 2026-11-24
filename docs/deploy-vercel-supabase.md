# Deploy: Vercel (frontend) + Supabase (backend)

Mô hình: Next.js chạy trên Vercel; Auth/Postgres/RLS/Storage/Edge Function chạy trên Supabase.
Vercel Hobby miễn phí cho mục đích cá nhân/phi thương mại. Nếu thu phí dịch vụ, dùng Vercel Pro.

## 0. Chuẩn bị

- Tài khoản Supabase + Vercel.
- Supabase CLI: `npx supabase --version`
- Vercel CLI: `npx vercel whoami`
- Đăng nhập Supabase: `npx supabase login`

## 1. Tạo Supabase project

1. https://supabase.com/dashboard → **New project**.
2. Chọn organization, tên project, region **Southeast Asia (Singapore)**, đặt DB password mạnh.
3. Ghi lại:
   - Project URL: `https://<ref>.supabase.co`
   - Publishable key (hoặc anon key)
   - Service role key (chỉ dùng cho migrate/script, KHÔNG đưa vào Vercel)

## 2. Link + đẩy schema/function

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push
npx supabase functions deploy admin-users
```

`db push` chạy toàn bộ `supabase/migrations/0001..0006` (schema, RLS, RPC, storage).
`admin-users` là Edge Function tạo/khoá tài khoản, đã cấu hình `verify_jwt = false`
nhưng tự kiểm tra JWT + role bên trong.

## 3. Cấu hình Auth URL

Supabase Dashboard → **Authentication → URL Configuration**:

- Site URL: `https://<domain>` (domain Vercel, ví dụ `https://may-guitar.vercel.app`)
- Redirect URLs:
  - `https://<domain>`
  - `https://<domain>/**`
  - `http://localhost:3000/**` (để dev local vẫn dùng được)

Nếu dùng Google login: **Authentication → Providers → Google**, điền Client ID/Secret,
thêm `https://<ref>.supabase.co/auth/v1/callback` vào Authorized redirect URI của Google
Cloud Console.

Email đặt lại mật khẩu: cấu hình **Authentication → Emails/SMTP**.
Project free có giới hạn email/giờ; production nên dùng SMTP riêng (Resend/SendGrid...).

## 4. Tạo superadmin đầu tiên

Cách nhanh: Dashboard → **Authentication → Users → Add user** (email + password, Auto Confirm).
Sau đó SQL Editor:

```sql
update public.users
set role = 'superadmin'
where email = 'owner@example.com';
```

Đăng nhập `/login` → `/superadmin` tạo tổ chức → cấp tài khoản owner.
Owner vào `/dashboard/members` tạo admin/GV/HV/PH.

## 5. Deploy Vercel

```bash
npx vercel link          # tạo/link project
npx vercel env add NEXT_PUBLIC_SUPABASE_URL production
npx vercel env add NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY production
# thêm cả Preview nếu muốn test preview
npx vercel --prod
```

Hoặc nhập env trong Vercel Dashboard → Project → Settings → Environment Variables:

| Biến | Giá trị |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable/anon key |
| `NEXT_PUBLIC_COLOR_*` | (tuỳ chọn) màu thương hiệu |

**Không** đặt `SUPABASE_SERVICE_ROLE_KEY` trên Vercel frontend.
Sau khi thêm env phải **Redeploy** thì Next mới nhúng biến `NEXT_PUBLIC_*` vào build.

## 6. Migrate dữ liệu Firebase (nếu cần)

Chạy một lần từ máy local, trỏ vào Supabase hosted:

```bash
# PowerShell
$env:NEXT_PUBLIC_SUPABASE_URL="https://<ref>.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="<service_role>"
npm run migrate:supabase
```

```bash
# Git Bash/macOS/Linux
NEXT_PUBLIC_SUPABASE_URL="https://<ref>.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="<service_role>" \
npm run migrate:supabase
```

Script idempotent; user mới nhận mật khẩu tạm in ra console. Sau khi xong, đổi mật khẩu
và cập nhật `classes.teacher_id` nếu dữ liệu cũ dùng Firebase UID (script đã tự map).

## 7. Checklist trước khi giao cho bạn

- [ ] `npm run lint && npm test && npm run build` pass.
- [ ] `npx supabase db push` không còn migration pending.
- [ ] `admin-users` deploy thành công.
- [ ] Auth Site URL + Redirect URLs đúng domain.
- [ ] Tạo superadmin, đăng nhập được `/superadmin`.
- [ ] Tạo org + owner, owner đăng nhập được.
- [ ] Tạo thử GV/HV/PH ở `/dashboard/members`.
- [ ] Upload logo ở `/dashboard/settings`, kiểm tra ảnh hiển thị.
- [ ] Nộp thử biên lai ở portal (nếu có hóa đơn).
- [ ] Backup: Supabase Dashboard → Database → Backups (free tier có giới hạn).
- [ ] Ghi chú tài khoản superadmin vào nơi an toàn (không commit).
