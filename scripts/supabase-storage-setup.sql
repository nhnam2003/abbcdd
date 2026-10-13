-- Supabase Storage cho ảnh (P3-06 bản Supabase).
-- Backend chính vẫn Firebase (Auth + Firestore). File này chỉ lo kho ảnh.
-- Chạy 1 lần trong Supabase Dashboard > SQL Editor > New query > Run.
--
-- Buckets:
--   avatars        : avatar học viên  avatars/{studentId}.jpg  (public read)
--   org-assets     : logo/banner quán org-assets/{orgId}/logo.jpg|banner.jpg (public read)
--   payment-proofs : biên lai CK payment-proofs/{invoiceId}/{timestamp}.jpg (public read,
--                    ai có link mới xem được; F2-02)
--
-- Lưu ý: public read để <img>/next/image hiển thị trực tiếp không cần signed URL.
-- Ghi (upload/xóa) hiện mở public để đơn giản vì auth đang ở Firebase, không phải
-- Supabase Auth. Khi nào cần siết, chuyển sang signed upload qua API route server
-- dùng SUPABASE_SECRET_KEY (service-role, không bao giờ để lộ ra browser).

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true),
       ('org-assets', 'org-assets', true),
       ('payment-proofs', 'payment-proofs', true)
on conflict (id) do update set public = true;

-- Public read 3 buckets
drop policy if exists "Public read avatars" on storage.objects;
create policy "Public read avatars"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "Public read org-assets" on storage.objects;
create policy "Public read org-assets"
  on storage.objects for select
  using (bucket_id = 'org-assets');

drop policy if exists "Public read payment-proofs" on storage.objects;
create policy "Public read payment-proofs"
  on storage.objects for select
  using (bucket_id = 'payment-proofs');

-- Cho phép upload/update/delete (app hiện upload trực tiếp từ browser bằng anon key).
-- Nếu muốn siết: xóa 4 policy insert/update/delete bên dưới và upload qua API server.
drop policy if exists "Allow upload avatars" on storage.objects;
create policy "Allow upload avatars"
  on storage.objects for insert
  with check (bucket_id = 'avatars');

drop policy if exists "Allow update avatars" on storage.objects;
create policy "Allow update avatars"
  on storage.objects for update
  using (bucket_id = 'avatars');

drop policy if exists "Allow delete avatars" on storage.objects;
create policy "Allow delete avatars"
  on storage.objects for delete
  using (bucket_id = 'avatars');

drop policy if exists "Allow upload org-assets" on storage.objects;
create policy "Allow upload org-assets"
  on storage.objects for insert
  with check (bucket_id = 'org-assets');

drop policy if exists "Allow update org-assets" on storage.objects;
create policy "Allow update org-assets"
  on storage.objects for update
  using (bucket_id = 'org-assets');

drop policy if exists "Allow delete org-assets" on storage.objects;
create policy "Allow delete org-assets"
  on storage.objects for delete
  using (bucket_id = 'org-assets');

drop policy if exists "Allow upload payment-proofs" on storage.objects;
create policy "Allow upload payment-proofs"
  on storage.objects for insert
  with check (bucket_id = 'payment-proofs');

drop policy if exists "Allow update payment-proofs" on storage.objects;
create policy "Allow update payment-proofs"
  on storage.objects for update
  using (bucket_id = 'payment-proofs');

drop policy if exists "Allow delete payment-proofs" on storage.objects;
create policy "Allow delete payment-proofs"
  on storage.objects for delete
  using (bucket_id = 'payment-proofs');
