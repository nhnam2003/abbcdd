-- 0006: chặn liệt kê (list) ảnh/biên lai công khai.
-- Object vẫn xem được qua public URL (bucket public), nhưng anon không list được
-- toàn bộ thư mục. Biên lai chỉ staff cùng org hoặc PH/HV được liên kết thấy.

drop policy if exists "Public read avatars" on storage.objects;
create policy "Auth read avatars" on storage.objects for select
  using (bucket_id = 'avatars' and auth.uid() is not null);

drop policy if exists "Public read org-assets" on storage.objects;
create policy "Auth read org-assets" on storage.objects for select
  using (bucket_id = 'org-assets' and auth.uid() is not null);

drop policy if exists "Public read payment-proofs" on storage.objects;
create policy "Scoped read payment-proofs" on storage.objects for select
  using (
    bucket_id = 'payment-proofs'
    and auth.uid() is not null
    and exists (
      select 1 from public.invoices i
      where i.id = (storage.foldername(name))[1]
        and (
          public.is_superadmin()
          or (
            i.org_id = public.current_org_id()
            and (public.is_staff() or public.linked_to_student(i.student_id))
          )
        )
    )
  );
