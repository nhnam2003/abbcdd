-- Supabase Storage cho ảnh — bản chạy tay cho project hosted.
-- Local/hosted đã tự chạy qua supabase/migrations/0005_storage.sql.
--
-- Buckets:
--   avatars        : avatar học viên  avatars/{studentId}.jpg  (public read)
--   org-assets     : logo/banner quán org-assets/{orgId}/logo.jpg|banner.jpg (public read)
--   payment-proofs : biên lai CK payment-proofs/{invoiceId}/{timestamp}.jpg (public read)
--
-- Public read để <img>/next/image hiển thị trực tiếp. Ghi yêu cầu đăng nhập:
--   - avatars/org-assets: staff/manager cùng org (org-assets kiểm tra thư mục đầu = org_id)
--   - payment-proofs: mọi user đã đăng nhập được nộp; chỉ manager xoá.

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

-- avatars: staff được upload/sửa/xoá
drop policy if exists "Staff write avatars" on storage.objects;
create policy "Staff write avatars"
  on storage.objects for all
  using (bucket_id = 'avatars' and public.is_staff())
  with check (bucket_id = 'avatars' and public.is_staff());

-- org-assets: manager upload vào đúng org của mình
drop policy if exists "Manager write org-assets" on storage.objects;
create policy "Manager write org-assets"
  on storage.objects for all
  using (
    bucket_id = 'org-assets'
    and public.is_manager()
    and (storage.foldername(name))[1] = public.current_org_id()
  )
  with check (
    bucket_id = 'org-assets'
    and public.is_manager()
    and (storage.foldername(name))[1] = public.current_org_id()
  );

-- payment-proofs: user đăng nhập được nộp; manager được xoá
drop policy if exists "Auth upload payment-proofs" on storage.objects;
create policy "Auth upload payment-proofs"
  on storage.objects for insert
  with check (bucket_id = 'payment-proofs' and auth.uid() is not null);

drop policy if exists "Auth update payment-proofs" on storage.objects;
create policy "Auth update payment-proofs"
  on storage.objects for update
  using (bucket_id = 'payment-proofs' and auth.uid() is not null)
  with check (bucket_id = 'payment-proofs' and auth.uid() is not null);

drop policy if exists "Manager delete payment-proofs" on storage.objects;
create policy "Manager delete payment-proofs"
  on storage.objects for delete
  using (bucket_id = 'payment-proofs' and public.is_manager());
