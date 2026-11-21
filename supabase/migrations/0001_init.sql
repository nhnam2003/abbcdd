-- May Guitar Center — full Supabase schema (Auth + Postgres + RLS).
-- IDs của domain giữ dạng text để migrate nguyên ID Firestore.
-- users.id = auth.users.id (uuid), các bảng khác tham chiếu text.

create extension if not exists pgcrypto;

-- =========================================================
-- Enums
-- =========================================================
do $$ begin
  create type public.user_role as enum ('superadmin','owner','admin','teacher','student','parent');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.invoice_status as enum ('paid','pending');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.proof_status as enum ('none','submitted','approved','rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.enrollment_status as enum ('active','transferred','on-hold','dropped');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.package_status as enum ('active','depleted','expired');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payroll_status as enum ('draft','approved','paid');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.lead_status as enum ('new','contacted','trial','won','lost');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_type as enum ('overdue_fee','class_tomorrow','teacher_leave','payment_proof','auto_bill','new_lead');
exception when duplicate_object then null; end $$;

-- =========================================================
-- Helpers
-- =========================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- =========================================================
-- Core: organizations + users
-- =========================================================
create table if not exists public.organizations (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  active boolean not null default true,
  setup_completed boolean not null default false,
  logo_url text,
  banner_url text,
  address text,
  phone text,
  plan text default 'basic',
  owner_uid uuid,
  bank_bin text,
  account_number text,
  account_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role public.user_role not null default 'student',
  org_id text references public.organizations(id) on delete set null,
  linked_student_ids text[] not null default '{}',
  can_self_pay boolean not null default false,
  disabled boolean not null default false,
  phone_number text,
  created_at timestamptz not null default now()
);
create index if not exists users_org_idx on public.users(org_id);

alter table public.organizations
  drop constraint if exists organizations_owner_uid_fkey,
  add constraint organizations_owner_uid_fkey
    foreign key (owner_uid) references public.users(id) on delete set null;

-- Current caller helpers (security definer: đọc users không bị RLS chặn).
create or replace function public.current_user_role()
returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.users where id = auth.uid();
$$;

create or replace function public.current_org_id()
returns text
language sql stable security definer set search_path = public as $$
  select org_id from public.users where id = auth.uid();
$$;

create or replace function public.is_superadmin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_user_role() = 'superadmin', false);
$$;

create or replace function public.is_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_user_role() in ('owner','admin'), false);
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_user_role() in ('owner','admin','teacher'), false);
$$;

create or replace function public.same_org(p_org text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_org is not null and p_org = public.current_org_id();
$$;

create or replace function public.linked_to_student(p_student text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.users
    where id = auth.uid() and p_student = any(linked_student_ids)
  );
$$;

-- =========================================================
-- Enrollment: students, teachers, classes, enrollments
-- =========================================================
create table if not exists public.students (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  name text not null,
  parent_name text not null,
  phone_number text not null,
  guitar_level text not null,
  join_date date not null,
  email text,
  birth_date date,
  address text,
  note text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists students_org_phone_uidx on public.students(org_id, phone_number);
create index if not exists students_org_idx on public.students(org_id);

create table if not exists public.teachers (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  name text not null,
  phone text not null,
  email text,
  specialties text[] not null default '{}',
  contract jsonb not null default '{}'::jsonb,
  availability jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists teachers_org_idx on public.teachers(org_id);

create table if not exists public.classes (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  name text not null,
  teacher_id text not null,
  teacher_name text not null default '',
  student_ids text[] not null default '{}',
  schedule_day_of_week text not null default '',
  schedule_time text not null default '',
  tuition_rate numeric not null default 0,
  active boolean not null default true,
  max_students int,
  branch_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists classes_org_idx on public.classes(org_id);
create index if not exists classes_org_teacher_idx on public.classes(org_id, teacher_id);

create table if not exists public.enrollments (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  student_name text not null default '',
  class_id text not null references public.classes(id) on delete cascade,
  class_name text not null default '',
  status public.enrollment_status not null default 'active',
  from_date date not null,
  to_date date,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists enrollments_org_idx on public.enrollments(org_id);
create index if not exists enrollments_student_idx on public.enrollments(student_id);
create index if not exists enrollments_class_idx on public.enrollments(class_id);

-- =========================================================
-- Attendance + packages
-- =========================================================
create table if not exists public.attendance_sheets (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  class_id text not null references public.classes(id) on delete cascade,
  date date not null,
  month_key text not null,
  records jsonb not null default '[]'::jsonb,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, date)
);
create index if not exists attendance_org_idx on public.attendance_sheets(org_id);
create index if not exists attendance_class_month_idx on public.attendance_sheets(class_id, month_key);

create table if not exists public.packages (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  student_name text not null default '',
  class_id text references public.classes(id) on delete set null,
  total_sessions int not null,
  used_sessions int not null default 0,
  price numeric not null default 0,
  start_date date not null,
  expiry_date date not null,
  created_at timestamptz not null default now()
);
create index if not exists packages_org_idx on public.packages(org_id);
create index if not exists packages_student_idx on public.packages(student_id);

create table if not exists public.package_ledger (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  package_id text references public.packages(id) on delete cascade,
  student_id text not null,
  sheet_id text,
  date date not null,
  deducted int not null default 0,
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists ledger_org_idx on public.package_ledger(org_id);

-- =========================================================
-- Billing
-- =========================================================
create table if not exists public.invoices (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  student_name text not null default '',
  class_id text not null references public.classes(id) on delete cascade,
  class_name text not null default '',
  month text not null,
  month_key text not null,
  amount numeric not null default 0,
  discount numeric,
  payment_method text,
  status public.invoice_status not null default 'pending',
  paid_at timestamptz,
  created_by_uid uuid,
  owner_checked boolean,
  proof_url text,
  proof_status public.proof_status not null default 'none',
  proof_submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, class_id, month_key)
);
create index if not exists invoices_org_idx on public.invoices(org_id);
create index if not exists invoices_student_idx on public.invoices(student_id);
create index if not exists invoices_org_month_idx on public.invoices(org_id, month_key desc);

create table if not exists public.print_logs (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  invoice_id text references public.invoices(id) on delete cascade,
  by_uid uuid,
  created_at timestamptz not null default now()
);

-- =========================================================
-- Payroll
-- =========================================================
create table if not exists public.payrolls (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  teacher_id text not null references public.teachers(id) on delete cascade,
  teacher_name text not null default '',
  month_key text not null,
  sessions int not null default 0,
  expected_sessions int not null default 0,
  missing_sessions int not null default 0,
  hourly_rate numeric not null default 0,
  session_hours numeric not null default 1.5,
  base_pay numeric not null default 0,
  bonus numeric not null default 0,
  advances numeric not null default 0,
  advance_ids text[] not null default '{}',
  total numeric not null default 0,
  status public.payroll_status not null default 'draft',
  approved_by uuid,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, month_key)
);
create index if not exists payrolls_org_month_idx on public.payrolls(org_id, month_key);

create table if not exists public.advances (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  teacher_id text not null references public.teachers(id) on delete cascade,
  teacher_name text not null default '',
  amount numeric not null default 0,
  date date not null,
  note text not null default '',
  deducted boolean not null default false,
  deducted_in text,
  created_at timestamptz not null default now()
);
create index if not exists advances_org_idx on public.advances(org_id);
create index if not exists advances_teacher_idx on public.advances(teacher_id);

-- =========================================================
-- Notifications
-- =========================================================
create table if not exists public.notifications (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  uid uuid not null references public.users(id) on delete cascade,
  type public.notification_type not null,
  title text not null,
  body text not null,
  link text,
  dedup_key text not null unique,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_uid_idx on public.notifications(uid, created_at desc);

create table if not exists public.notification_prefs (
  uid uuid primary key references public.users(id) on delete cascade,
  org_id text not null references public.organizations(id) on delete cascade,
  overdue_fee boolean not null default true,
  class_tomorrow boolean not null default true,
  teacher_leave boolean not null default true,
  payment_proof boolean not null default true,
  auto_bill boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.class_notices (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  class_id text not null references public.classes(id) on delete cascade,
  class_name text not null default '',
  date date not null,
  makeup_date date,
  reason text not null default '',
  by_uid uuid,
  by_name text not null default '',
  fanned_out boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notices_org_idx on public.class_notices(org_id, created_at desc);

create table if not exists public.leave_requests (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  class_id text references public.classes(id) on delete set null,
  date_from date not null,
  date_to date not null,
  reason text not null default '',
  status text not null default 'pending',
  by_uid uuid,
  created_at timestamptz not null default now()
);
create index if not exists leaves_org_idx on public.leave_requests(org_id, status);

-- =========================================================
-- Leads + materials
-- =========================================================
create table if not exists public.leads (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  name text not null,
  phone text not null,
  course text not null,
  note text,
  status public.lead_status not null default 'new',
  consultant_uid uuid,
  consultant_name text,
  trial_date date,
  student_id text references public.students(id) on delete set null,
  source text not null default 'landing',
  created_month text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_org_idx on public.leads(org_id, created_at desc);
create index if not exists leads_org_phone_idx on public.leads(org_id, phone);

create table if not exists public.materials (
  id text primary key default gen_random_uuid()::text,
  org_id text not null references public.organizations(id) on delete cascade,
  title text not null,
  url text not null,
  created_at timestamptz not null default now()
);
create index if not exists materials_org_idx on public.materials(org_id);

-- =========================================================
-- updated_at triggers
-- =========================================================
do $$
declare t text;
begin
  foreach t in array array['students','teachers','classes','enrollments','attendance_sheets','invoices','payrolls','leads']
  loop
    execute format('drop trigger if exists %I_set_updated_at on public.%I', t, t);
    execute format('create trigger %I_set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- =========================================================
-- RLS
-- =========================================================
alter table public.organizations enable row level security;
alter table public.users enable row level security;
alter table public.students enable row level security;
alter table public.teachers enable row level security;
alter table public.classes enable row level security;
alter table public.enrollments enable row level security;
alter table public.attendance_sheets enable row level security;
alter table public.packages enable row level security;
alter table public.package_ledger enable row level security;
alter table public.invoices enable row level security;
alter table public.print_logs enable row level security;
alter table public.payrolls enable row level security;
alter table public.advances enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.class_notices enable row level security;
alter table public.leave_requests enable row level security;
alter table public.leads enable row level security;
alter table public.materials enable row level security;

-- organizations
drop policy if exists org_select on public.organizations;
create policy org_select on public.organizations for select
  using (public.is_superadmin() or id = public.current_org_id() or active = true);

drop policy if exists org_insert on public.organizations;
create policy org_insert on public.organizations for insert
  with check (public.is_superadmin());

drop policy if exists org_update on public.organizations;
create policy org_update on public.organizations for update
  using (public.is_superadmin() or (id = public.current_org_id() and public.is_manager()))
  with check (public.is_superadmin() or (id = public.current_org_id() and public.is_manager()));

-- users
drop policy if exists users_select on public.users;
create policy users_select on public.users for select
  using (id = auth.uid() or public.is_superadmin() or (org_id = public.current_org_id() and public.is_manager()));

drop policy if exists users_update on public.users;
create policy users_update on public.users for update
  using (id = auth.uid() or public.is_superadmin() or (org_id = public.current_org_id() and public.is_manager()))
  with check (id = auth.uid() or public.is_superadmin() or (org_id = public.current_org_id() and public.is_manager()));

drop policy if exists users_insert on public.users;
create policy users_insert on public.users for insert
  with check (id = auth.uid() or public.is_superadmin() or (org_id = public.current_org_id() and public.is_manager()));

-- Generic org-member tables: students/teachers/classes/enrollments/materials/packages
do $$
declare t text;
begin
  foreach t in array array['students','teachers','classes','enrollments','materials','packages','package_ledger','print_logs','advances','payrolls']
  loop
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format('create policy %I_select on public.%I for select using (public.is_superadmin() or public.same_org(org_id))', t, t);
    execute format('drop policy if exists %I_write on public.%I', t, t);
    execute format('create policy %I_write on public.%I for all using (public.is_superadmin() or (public.same_org(org_id) and public.is_manager())) with check (public.is_superadmin() or (public.same_org(org_id) and public.is_manager()))', t, t);
  end loop;
end $$;

-- attendance: staff ghi, manager xoá
drop policy if exists attendance_select on public.attendance_sheets;
create policy attendance_select on public.attendance_sheets for select using (public.is_superadmin() or public.same_org(org_id));
drop policy if exists attendance_insert on public.attendance_sheets;
create policy attendance_insert on public.attendance_sheets for insert with check (public.is_superadmin() or (public.same_org(org_id) and public.is_staff()));
drop policy if exists attendance_update on public.attendance_sheets;
create policy attendance_update on public.attendance_sheets for update using (public.is_superadmin() or (public.same_org(org_id) and public.is_staff())) with check (public.is_superadmin() or (public.same_org(org_id) and public.is_staff()));
drop policy if exists attendance_delete on public.attendance_sheets;
create policy attendance_delete on public.attendance_sheets for delete using (public.is_superadmin() or (public.same_org(org_id) and public.is_manager()));

-- invoices: staff đọc/sửa (GV duyệt biên lai), manager tạo/xoá
drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select using (public.is_superadmin() or public.same_org(org_id));
drop policy if exists invoices_insert on public.invoices;
create policy invoices_insert on public.invoices for insert with check (public.is_superadmin() or (public.same_org(org_id) and public.is_manager()));
drop policy if exists invoices_update on public.invoices;
create policy invoices_update on public.invoices for update using (public.is_superadmin() or (public.same_org(org_id) and public.is_staff())) with check (public.is_superadmin() or (public.same_org(org_id) and public.is_staff()));
drop policy if exists invoices_delete on public.invoices;
create policy invoices_delete on public.invoices for delete using (public.is_superadmin() or (public.same_org(org_id) and public.is_manager()));

-- notifications: chỉ chủ sở hữu
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select using (uid = auth.uid());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update using (uid = auth.uid()) with check (uid = auth.uid());
drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications for insert with check (public.is_superadmin() or (public.same_org(org_id) and public.is_staff()));

drop policy if exists prefs_all on public.notification_prefs;
create policy prefs_all on public.notification_prefs for all using (uid = auth.uid()) with check (uid = auth.uid());

-- class notices
drop policy if exists notices_select on public.class_notices;
create policy notices_select on public.class_notices for select using (public.is_superadmin() or public.same_org(org_id));
drop policy if exists notices_insert on public.class_notices;
create policy notices_insert on public.class_notices for insert with check (public.is_superadmin() or (public.same_org(org_id) and public.is_staff()));
drop policy if exists notices_update on public.class_notices;
create policy notices_update on public.class_notices for update using (public.is_superadmin() or (public.same_org(org_id) and public.is_staff())) with check (public.is_superadmin() or (public.same_org(org_id) and public.is_staff()));

-- leave requests: PH/HV thấy đơn của con, staff thấy org
drop policy if exists leaves_select on public.leave_requests;
create policy leaves_select on public.leave_requests for select
  using (public.is_superadmin() or (public.same_org(org_id) and (public.is_staff() or public.linked_to_student(student_id))));
drop policy if exists leaves_insert on public.leave_requests;
create policy leaves_insert on public.leave_requests for insert
  with check (public.is_superadmin() or (public.same_org(org_id) and public.linked_to_student(student_id)));
drop policy if exists leaves_update on public.leave_requests;
create policy leaves_update on public.leave_requests for update
  using (public.is_superadmin() or (public.same_org(org_id) and public.is_staff()))
  with check (public.is_superadmin() or (public.same_org(org_id) and public.is_staff()));

-- leads: manager đọc/sửa, landing được insert công khai
drop policy if exists leads_select on public.leads;
create policy leads_select on public.leads for select using (public.is_superadmin() or (public.same_org(org_id) and public.is_manager()));
drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update using (public.is_superadmin() or (public.same_org(org_id) and public.is_manager())) with check (public.is_superadmin() or (public.same_org(org_id) and public.is_manager()));
drop policy if exists leads_insert_public on public.leads;
create policy leads_insert_public on public.leads for insert with check (true);

-- =========================================================
-- Grants
-- =========================================================
grant usage on schema public to anon, authenticated;
grant select on public.organizations to anon;
grant insert on public.leads to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.leads to authenticated;
