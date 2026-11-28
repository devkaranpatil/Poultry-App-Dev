-- Messages sent from the app's "Send feedback" form, read by the owner on the admin page. A signed-in person's
-- message is linked to their profile (and removed with it); a visitor's has no user and may carry a reply address.
-- No IP address or device data is kept. Written and read only by the API; no client role has access.

create table if not exists public.app_feedback (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        references public.app_users (id) on delete cascade,
  kind       text        not null check (kind in ('problem', 'idea', 'praise', 'other')),
  message    text        not null check (char_length(message) between 1 and 2000),
  page       text        check (char_length(page) <= 200),
  contact    text        check (char_length(contact) <= 254),
  created_at timestamptz not null default now()
);

create index if not exists app_feedback_recent on public.app_feedback (created_at desc);
create index if not exists app_feedback_user on public.app_feedback (user_id) where user_id is not null;

alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from anon, authenticated;
