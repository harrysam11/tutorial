-- Add service-role-only RLS policies and covering indexes for scheduled Telegram tables.
create index if not exists telegram_summary_schedules_user_id_idx
  on public.telegram_summary_schedules(user_id);
create index if not exists telegram_summary_deliveries_schedule_id_idx
  on public.telegram_summary_deliveries(schedule_id);
drop policy if exists telegram_summary_schedules_service_role on public.telegram_summary_schedules;
create policy telegram_summary_schedules_service_role
  on public.telegram_summary_schedules for all to service_role
  using (true) with check (true);
drop policy if exists telegram_summary_deliveries_service_role on public.telegram_summary_deliveries;
create policy telegram_summary_deliveries_service_role
  on public.telegram_summary_deliveries for all to service_role
  using (true) with check (true);
