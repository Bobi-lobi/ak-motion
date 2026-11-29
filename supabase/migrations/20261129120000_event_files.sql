begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-files', 'event-files', false, 5000000000, null)
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = null;

drop policy if exists "team reads event files" on storage.objects;
drop policy if exists "team uploads event files" on storage.objects;
drop policy if exists "team deletes event files" on storage.objects;

create policy "team reads event files" on storage.objects for select to authenticated
using (bucket_id = 'event-files' and exists (select 1 from public.profiles p where p.id = auth.uid()));

create policy "team uploads event files" on storage.objects for insert to authenticated
with check (
  bucket_id = 'event-files'
  and exists (select 1 from public.profiles p where p.id = auth.uid())
  and exists (select 1 from public.events e where e.id::text = split_part(name, '/', 1))
);

create policy "team deletes event files" on storage.objects for delete to authenticated
using (bucket_id = 'event-files' and exists (select 1 from public.profiles p where p.id = auth.uid()));

-- Existing request attachments may be shared with the original request.
-- Remove only their reference on this event, keeping the underlying file intact.
create or replace function public.detach_legacy_event_file(event_id uuid, file_name text, file_url text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid()) then
    raise exception 'Nur Teammitglieder dürfen Dateien entfernen.' using errcode = '42501';
  end if;
  update public.events e
  set presentation_files = (
    select coalesce(jsonb_agg(f.item order by f.position), '[]'::jsonb)
    from jsonb_array_elements(e.presentation_files) with ordinality f(item, position)
    where (f.item->>'name' = file_name and f.item->>'url' = file_url) is not true
  )
  where e.id = event_id and jsonb_typeof(e.presentation_files) = 'array';
end;
$$;
revoke all on function public.detach_legacy_event_file(uuid, text, text) from public, anon;
grant execute on function public.detach_legacy_event_file(uuid, text, text) to authenticated;
notify pgrst, 'reload schema';
commit;
