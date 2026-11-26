alter table public.payments
  add column if not exists customer_id uuid references auth.users(id) on delete set null,
  add column if not exists receipt_type text,
  add column if not exists receipt_data text;

create policy "Customers can read their submitted transfers"
  on public.payments for select to authenticated using (customer_id = (select auth.uid()));
