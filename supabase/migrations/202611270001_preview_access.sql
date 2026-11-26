insert into storage.buckets (id,name,public)
values ('shotmarket-previews','shotmarket-previews',false) on conflict (id) do nothing;
update storage.buckets set public=false where id='shotmarket-photos';
create policy "Owners manage preview files" on storage.objects for all to authenticated
using (bucket_id='shotmarket-previews' and (storage.foldername(name))[1]=auth.uid()::text)
with check (bucket_id='shotmarket-previews' and (storage.foldername(name))[1]=auth.uid()::text and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false));
create policy "Owners read original files" on storage.objects for select to authenticated
using (bucket_id='shotmarket-private' and (storage.foldername(name))[1]=auth.uid()::text);
revoke insert on public.payments from anon, authenticated;
revoke update on public.payments from anon, authenticated;
grant update(status, updated_at) on public.payments to authenticated;
