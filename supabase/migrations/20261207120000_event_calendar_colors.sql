begin;

alter table public.events
  add column if not exists calendar_color text
    check (calendar_color in ('blue', 'teal', 'violet', 'amber', 'red'));

notify pgrst, 'reload schema';
commit;
