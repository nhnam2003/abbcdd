-- 0004: siết quyền public — không lộ thông tin ngân hàng org, chặn insert leads trực tiếp.
-- Landing vẫn gửi lead qua RPC public.submit_lead (security definer, có validate/chống spam).

drop policy if exists org_select on public.organizations;
create policy org_select on public.organizations for select
  using (public.is_superadmin() or id = public.current_org_id());

revoke select on public.organizations from anon;

drop policy if exists leads_insert_public on public.leads;
revoke insert on public.leads from anon;
