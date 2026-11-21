-- 0002: Supabase RPC + policy fixes cho các luồng nhiều bước.
-- Chạy sau 0001_init.sql: supabase db push / supabase migration up.

-- =========================================================
-- Policy fixes
-- =========================================================
-- GV cần đọc danh sách tài khoản HV lớp mình dạy (trang "Học viên của tôi").
drop policy if exists users_select on public.users;
create policy users_select on public.users for select
  using (
    id = auth.uid()
    or public.is_superadmin()
    or (org_id = public.current_org_id() and public.is_staff())
  );

-- GV được cấp/thu hồi quyền tự quản lý phí của tài khoản HV cùng org.
drop policy if exists users_update_staff_student on public.users;
create policy users_update_staff_student on public.users for update
  using (
    org_id = public.current_org_id()
    and public.is_staff()
    and role = 'student'
  )
  with check (
    org_id = public.current_org_id()
    and public.is_staff()
    and role = 'student'
  );

-- Đánh dấu tháng đã auto-bill (thay field Firestore autoInvoiceMonth).
alter table public.organizations
  add column if not exists auto_invoice_month text;

-- =========================================================
-- Landing lead công khai (anon không đọc được leads / users)
-- =========================================================
create or replace function public.submit_lead(
  p_name text,
  p_phone text,
  p_course text,
  p_note text default null,
  p_org text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org text;
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[\s.\-]', '', 'g');
  v_course text := btrim(coalesce(p_course, ''));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_lead_id text;
  v_staff record;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'Vui lòng nhập họ tên (2-80 ký tự).';
  end if;
  if v_phone !~ '^[0-9]{9,12}$' then
    raise exception 'Số điện thoại không hợp lệ.';
  end if;
  if v_course = '' then
    raise exception 'Vui lòng chọn khóa học quan tâm.';
  end if;

  if p_org is not null and p_org <> '' then
    select id into v_org from public.organizations where id = p_org and active = true;
    if v_org is null then
      raise exception 'Trung tâm không tồn tại hoặc tạm ngưng nhận đăng ký.';
    end if;
  else
    select id into v_org from public.organizations where active = true order by created_at limit 1;
    if v_org is null then
      raise exception 'Trung tâm chưa sẵn sàng nhận đăng ký.';
    end if;
  end if;

  -- Chống spam: cùng SĐT trong 10 phút, hoặc đã chốt.
  if exists (
    select 1 from public.leads
    where org_id = v_org and phone = v_phone
      and (status = 'won' or created_at > now() - interval '10 minutes')
  ) then
    return jsonb_build_object('ok', true, 'message', 'Bạn vừa đăng ký. Chúng tôi sẽ liên hệ trong thời gian sớm nhất.');
  end if;

  insert into public.leads (org_id, name, phone, course, note, status, source, created_month)
  values (v_org, v_name, v_phone, v_course, v_note, 'new', 'landing', to_char(now(), 'YYYY-MM'))
  returning id into v_lead_id;

  for v_staff in
    select id from public.users where org_id = v_org and role in ('owner', 'admin')
  loop
    insert into public.notifications (org_id, uid, type, title, body, link, dedup_key)
    values (
      v_org, v_staff.id, 'new_lead',
      'Đăng ký học thử mới',
      format('%s quan tâm %s. Gọi lại sớm nhé.', v_name, v_course),
      '/dashboard/leads',
      format('new_lead|%s|%s', v_lead_id, v_staff.id)
    )
    on conflict (dedup_key) do nothing;
  end loop;

  return jsonb_build_object('ok', true, 'message', 'Đã nhận đăng ký học thử! Chúng tôi sẽ liên hệ với bạn sớm nhất.');
end $$;

grant execute on function public.submit_lead(text, text, text, text, text) to anon, authenticated;

-- =========================================================
-- Chốt lead → học viên (+ xếp lớp)
-- =========================================================
create or replace function public.convert_lead(
  p_lead_id text,
  p_name text,
  p_parent_name text,
  p_phone text,
  p_level text default null,
  p_join_date date default null,
  p_class_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org text;
  v_lead public.leads%rowtype;
  v_student_id text;
  v_class public.classes%rowtype;
  v_level text := coalesce(nullif(btrim(p_level), ''), 'Beginner');
  v_join date := coalesce(p_join_date, current_date);
begin
  select org_id into v_org from public.users where id = v_uid;
  if v_org is null or not public.is_manager() then
    raise exception 'Chỉ chủ/admin được chốt lead.';
  end if;

  select * into v_lead from public.leads where id = p_lead_id;
  if not found then raise exception 'Lead không tồn tại.'; end if;
  if v_lead.org_id <> v_org then raise exception 'Không có quyền.'; end if;
  if v_lead.status = 'won' or v_lead.student_id is not null then
    raise exception 'Lead này đã chuyển thành học viên rồi.';
  end if;
  if btrim(coalesce(p_parent_name, '')) = '' then
    raise exception 'Nhập tên phụ huynh (hoặc người liên hệ) để tạo hồ sơ.';
  end if;

  insert into public.students (org_id, name, parent_name, phone_number, guitar_level, join_date)
  values (
    v_org,
    btrim(coalesce(nullif(p_name, ''), v_lead.name)),
    btrim(p_parent_name),
    btrim(coalesce(nullif(p_phone, ''), v_lead.phone)),
    v_level,
    v_join
  )
  returning id into v_student_id;

  if p_class_id is not null and p_class_id <> '' then
    select * into v_class from public.classes where id = p_class_id for update;
    if not found then raise exception 'Không tìm thấy lớp đích.'; end if;
    if v_class.org_id <> v_org then raise exception 'Không có quyền.'; end if;
    if not v_class.active then raise exception 'Lớp đã ngừng hoạt động.'; end if;
    if coalesce(array_length(v_class.student_ids, 1), 0) >= coalesce(v_class.max_students, 12) then
      raise exception 'Lớp đích đã đầy.';
    end if;
    update public.classes
    set student_ids = array_append(student_ids, v_student_id), updated_at = now()
    where id = p_class_id and not (v_student_id = any(student_ids));

    insert into public.enrollments (org_id, student_id, student_name, class_id, class_name, status, from_date)
    values (v_org, v_student_id, btrim(coalesce(nullif(p_name, ''), v_lead.name)), p_class_id, v_class.name, 'active', v_join);
  end if;

  update public.leads
  set status = 'won', student_id = v_student_id,
      name = btrim(coalesce(nullif(p_name, ''), name)),
      consultant_uid = v_uid, updated_at = now()
  where id = p_lead_id;

  return jsonb_build_object('studentId', v_student_id, 'classId', p_class_id);
end $$;

grant execute on function public.convert_lead(text, text, text, text, text, date, text) to authenticated;

-- =========================================================
-- PH/HV nộp biên lai chuyển khoản
-- =========================================================
create or replace function public.submit_payment_proof(
  p_invoice_id text,
  p_proof_url text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org text;
  v_inv public.invoices%rowtype;
  v_linked boolean;
  v_class_teacher text;
  v_staff record;
begin
  select org_id into v_org from public.users where id = v_uid;
  if v_org is null then raise exception 'Chưa đăng nhập.'; end if;

  select * into v_inv from public.invoices where id = p_invoice_id;
  if not found then raise exception 'Hóa đơn không tồn tại.'; end if;
  if v_inv.org_id <> v_org then raise exception 'Không có quyền.'; end if;
  if v_inv.owner_checked is false then raise exception 'Bill tháng này chủ quán chưa duyệt.'; end if;
  if v_inv.status <> 'pending' then raise exception 'Hóa đơn đã thanh toán.'; end if;

  select exists (
    select 1 from public.users
    where id = v_uid and v_inv.student_id = any(linked_student_ids)
  ) into v_linked;
  if not v_linked then raise exception 'Bạn không liên kết với học viên này.'; end if;
  if btrim(coalesce(p_proof_url, '')) = '' then raise exception 'Thiếu ảnh biên lai.'; end if;

  update public.invoices
  set proof_url = p_proof_url,
      proof_status = 'submitted',
      proof_submitted_at = now(),
      updated_at = now()
  where id = p_invoice_id;

  select teacher_id into v_class_teacher from public.classes where id = v_inv.class_id;

  for v_staff in
    select id from public.users
    where org_id = v_org
      and (
        role in ('owner', 'admin')
        or (role = 'teacher' and id::text = v_class_teacher)
      )
  loop
    insert into public.notifications (org_id, uid, type, title, body, link, dedup_key)
    values (
      v_org, v_staff.id, 'payment_proof',
      'Biên lai chờ duyệt',
      format('%s đã nộp biên lai tháng %s (%s đ).', v_inv.student_name, v_inv.month, to_char(v_inv.amount, 'FM999G999G999G999')),
      '/dashboard/billing',
      format('payment_proof|submitted|%s|%s|%s', p_invoice_id, v_staff.id, extract(epoch from now())::bigint)
    )
    on conflict (dedup_key) do nothing;
  end loop;

  return jsonb_build_object('ok', true);
end $$;

grant execute on function public.submit_payment_proof(text, text) to authenticated;

-- =========================================================
-- Duyệt đơn xin nghỉ + tự đánh dấu nghỉ có phép
-- =========================================================
create or replace function public.review_leave_request(
  p_leave_id text,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org text;
  v_leave public.leave_requests%rowtype;
begin
  select org_id into v_org from public.users where id = auth.uid();
  if v_org is null or not public.is_staff() then
    raise exception 'Chỉ giáo viên/quản lý được duyệt đơn.';
  end if;
  if p_status not in ('approved', 'rejected') then
    raise exception 'Trạng thái duyệt không hợp lệ.';
  end if;

  select * into v_leave from public.leave_requests where id = p_leave_id;
  if not found then raise exception 'Đơn không tồn tại.'; end if;
  if v_leave.org_id <> v_org then raise exception 'Không có quyền.'; end if;

  update public.leave_requests set status = p_status where id = p_leave_id;

  if p_status = 'approved' and v_leave.class_id is not null then
    update public.attendance_sheets s
    set records = (
      select coalesce(jsonb_agg(
        case
          when rec->>'studentId' = v_leave.student_id then jsonb_set(rec, '{status}', '"excused"')
          else rec
        end
      ), '[]'::jsonb)
      from jsonb_array_elements(s.records) rec
    ), updated_at = now()
    where s.org_id = v_org
      and s.class_id = v_leave.class_id
      and s.date between v_leave.date_from and v_leave.date_to;
  end if;

  return jsonb_build_object('ok', true, 'status', p_status);
end $$;

grant execute on function public.review_leave_request(text, text) to authenticated;

-- =========================================================
-- Siết quyền đọc dữ liệu học viên: PH/HV chỉ thấy con mình
-- =========================================================
drop policy if exists students_select on public.students;
create policy students_select on public.students for select
  using (
    public.is_superadmin()
    or (public.same_org(org_id) and (public.is_staff() or public.linked_to_student(id)))
  );

drop policy if exists classes_select on public.classes;
create policy classes_select on public.classes for select
  using (
    public.is_superadmin()
    or (
      public.same_org(org_id)
      and (
        public.is_staff()
        or exists (
          select 1 from unnest(student_ids) sid
          where public.linked_to_student(sid)
        )
      )
    )
  );

drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select
  using (
    public.is_superadmin()
    or (public.same_org(org_id) and (public.is_staff() or public.linked_to_student(student_id)))
  );
