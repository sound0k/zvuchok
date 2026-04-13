create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null,
  display_name text not null,
  avatar_url text,
  plan text not null default 'free' check (plan in ('free', 'plus', 'family')),
  mood_vector jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.artists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete set null,
  slug text unique not null,
  name text not null,
  bio text,
  avatar_url text,
  cover_url text,
  monthly_listeners text default '0',
  tagline text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.albums (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists (id) on delete cascade,
  title text not null,
  cover_url text,
  release_type text not null default 'album' check (release_type in ('single', 'ep', 'album', 'podcast')),
  released_at date not null default current_date,
  accent_color text default '#ff7a59',
  created_at timestamptz not null default now()
);

create table if not exists public.tracks (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.albums (id) on delete cascade,
  title text not null,
  duration_seconds integer not null default 0,
  duration_label text not null default '0:00',
  audio_url text,
  preview_url text,
  cover_url text,
  genre text default 'mixed',
  mood text default 'neutral',
  lyrics text,
  is_explicit boolean not null default false,
  plays bigint not null default 0,
  rank_score numeric(10,2) not null default 0,
  accent_color text default '#ff7a59',
  released_at date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete set null,
  title text not null,
  description text,
  cover_url text,
  gradient text default 'linear-gradient(135deg, #ff7a59, #2ad1c9)',
  visibility text not null default 'public' check (visibility in ('public', 'private', 'collab')),
  is_editorial boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.playlist_tracks (
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  track_id uuid not null references public.tracks (id) on delete cascade,
  position integer not null,
  added_at timestamptz not null default now(),
  primary key (playlist_id, track_id)
);

create table if not exists public.follows (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  artist_id uuid not null references public.artists (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, artist_id)
);

create table if not exists public.likes (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  track_id uuid not null references public.tracks (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, track_id)
);

create table if not exists public.saved_tracks (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  track_ref text not null,
  created_at timestamptz not null default now(),
  primary key (profile_id, track_ref)
);

create table if not exists public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  host_name text not null,
  mood text not null,
  starts_at timestamptz not null default now(),
  stream_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.listening_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  track_id uuid not null references public.tracks (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  source text default 'pulse',
  device text default 'web'
);

create table if not exists public.user_playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text,
  cover_url text,
  gradient text default 'linear-gradient(135deg, #ff7a59, #2ad1c9)',
  created_at timestamptz not null default now()
);

create table if not exists public.user_playlist_tracks (
  playlist_id uuid not null references public.user_playlists (id) on delete cascade,
  track_ref text not null,
  position integer not null,
  added_at timestamptz not null default now(),
  primary key (playlist_id, track_ref)
);

create or replace view public.catalog_tracks as
select
  t.id,
  t.title,
  t.duration_label,
  t.genre,
  t.mood,
  t.plays,
  t.rank_score,
  t.preview_url,
  t.cover_url,
  t.accent_color,
  t.released_at,
  a.name as artist_name,
  al.title as album_title
from public.tracks t
join public.albums al on al.id = t.album_id
join public.artists a on a.id = al.artist_id;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('covers', 'covers', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('tracks', 'tracks', true, 52428800, array['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/flac', 'audio/aac', 'audio/mp4'])
on conflict (id) do nothing;

create or replace view public.artist_spotlight as
select
  id,
  name,
  monthly_listeners,
  tagline,
  avatar_url
from public.artists
order by created_at desc;

create or replace view public.editorial_playlists as
select
  p.id,
  p.title,
  p.description,
  p.cover_url,
  p.gradient,
  coalesce(
    json_agg(pt.track_id order by pt.position) filter (where pt.track_id is not null),
    '[]'::json
  ) as track_ids
from public.playlists p
left join public.playlist_tracks pt on pt.playlist_id = p.id
where p.is_editorial = true
group by p.id;

alter table public.artists enable row level security;
alter table public.albums enable row level security;
alter table public.tracks enable row level security;
alter table public.profiles enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;
alter table public.likes enable row level security;
alter table public.saved_tracks enable row level security;
alter table public.follows enable row level security;
alter table public.listening_sessions enable row level security;
alter table public.user_playlists enable row level security;
alter table public.user_playlist_tracks enable row level security;

drop policy if exists "profiles are readable by everyone" on public.profiles;
create policy "profiles are readable by everyone"
on public.profiles for select
using (true);

drop policy if exists "artists are readable by everyone" on public.artists;
create policy "artists are readable by everyone"
on public.artists for select
using (true);

drop policy if exists "creator manages own artist" on public.artists;
create policy "creator manages own artist"
on public.artists for all
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists "albums are readable by everyone" on public.albums;
create policy "albums are readable by everyone"
on public.albums for select
using (true);

drop policy if exists "creator manages own albums" on public.albums;
create policy "creator manages own albums"
on public.albums for all
using (
  exists (
    select 1
    from public.artists a
    where a.id = artist_id
      and a.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.artists a
    where a.id = artist_id
      and a.owner_id = auth.uid()
  )
);

drop policy if exists "tracks are readable by everyone" on public.tracks;
create policy "tracks are readable by everyone"
on public.tracks for select
using (true);

drop policy if exists "creator manages own tracks" on public.tracks;
create policy "creator manages own tracks"
on public.tracks for all
using (
  exists (
    select 1
    from public.albums al
    join public.artists a on a.id = al.artist_id
    where al.id = album_id
      and a.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.albums al
    join public.artists a on a.id = al.artist_id
    where al.id = album_id
      and a.owner_id = auth.uid()
  )
);

drop policy if exists "users manage own profile" on public.profiles;
create policy "users manage own profile"
on public.profiles for all
using (auth.uid() = id)
with check (auth.uid() = id);

drop policy if exists "public playlists readable by everyone" on public.playlists;
create policy "public playlists readable by everyone"
on public.playlists for select
using (visibility <> 'private' or owner_id = auth.uid());

drop policy if exists "users manage own playlists" on public.playlists;
create policy "users manage own playlists"
on public.playlists for all
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists "playlist tracks readable with playlist access" on public.playlist_tracks;
create policy "playlist tracks readable with playlist access"
on public.playlist_tracks for select
using (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_id
      and (p.visibility <> 'private' or p.owner_id = auth.uid())
  )
);

drop policy if exists "users manage own playlist tracks" on public.playlist_tracks;
create policy "users manage own playlist tracks"
on public.playlist_tracks for all
using (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_id
      and p.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_id
      and p.owner_id = auth.uid()
  )
);

drop policy if exists "users manage own likes" on public.likes;
create policy "users manage own likes"
on public.likes for all
using (profile_id = auth.uid())
with check (profile_id = auth.uid());

drop policy if exists "users manage own saved tracks" on public.saved_tracks;
create policy "users manage own saved tracks"
on public.saved_tracks for all
using (profile_id = auth.uid())
with check (profile_id = auth.uid());

drop policy if exists "users manage own follows" on public.follows;
create policy "users manage own follows"
on public.follows for all
using (profile_id = auth.uid())
with check (profile_id = auth.uid());

drop policy if exists "users manage own sessions" on public.listening_sessions;
create policy "users manage own sessions"
on public.listening_sessions for all
using (profile_id = auth.uid())
with check (profile_id = auth.uid());

drop policy if exists "users manage own user playlists" on public.user_playlists;
create policy "users manage own user playlists"
on public.user_playlists for all
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists "users manage own user playlist tracks" on public.user_playlist_tracks;
create policy "users manage own user playlist tracks"
on public.user_playlist_tracks for all
using (
  exists (
    select 1
    from public.user_playlists p
    where p.id = playlist_id
      and p.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.user_playlists p
    where p.id = playlist_id
      and p.owner_id = auth.uid()
  )
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
  final_username text;
  suffix integer := 0;
begin
  base_username :=
    left(
      regexp_replace(
        lower(
          coalesce(
            nullif(new.raw_user_meta_data ->> 'username', ''),
            split_part(new.email, '@', 1),
            'zvuchok-user'
          )
        ),
        '[^a-z0-9а-яё_-]+',
        '-',
        'g'
      ),
      30
    );

  base_username := trim(both '-' from coalesce(nullif(base_username, ''), 'zvuchok-user'));
  final_username := base_username;

  while exists (
    select 1
    from public.profiles
    where username = final_username
      and id <> new.id
  ) loop
    suffix := suffix + 1;
    final_username := left(base_username, greatest(1, 30 - length(suffix::text) - 1)) || '-' || suffix::text;
  end loop;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    final_username,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'display_name', ''),
      nullif(new.raw_user_meta_data ->> 'username', ''),
      split_part(new.email, '@', 1),
      final_username
    )
  )
  on conflict (id) do update
    set username = public.profiles.username,
        display_name = excluded.display_name;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

drop policy if exists "public covers readable" on storage.objects;
create policy "public covers readable"
on storage.objects for select
using (bucket_id = 'covers');

drop policy if exists "authenticated upload covers" on storage.objects;
create policy "authenticated upload covers"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'covers'
  and owner = auth.uid()
);

drop policy if exists "owners update covers" on storage.objects;
create policy "owners update covers"
on storage.objects for update
to authenticated
using (
  bucket_id = 'covers'
  and owner = auth.uid()
)
with check (
  bucket_id = 'covers'
  and owner = auth.uid()
);

drop policy if exists "owners delete covers" on storage.objects;
create policy "owners delete covers"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'covers'
  and owner = auth.uid()
);

drop policy if exists "public tracks readable" on storage.objects;
create policy "public tracks readable"
on storage.objects for select
using (bucket_id = 'tracks');

drop policy if exists "authenticated upload tracks" on storage.objects;
create policy "authenticated upload tracks"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'tracks'
  and owner = auth.uid()
);

drop policy if exists "owners update tracks" on storage.objects;
create policy "owners update tracks"
on storage.objects for update
to authenticated
using (
  bucket_id = 'tracks'
  and owner = auth.uid()
)
with check (
  bucket_id = 'tracks'
  and owner = auth.uid()
);

drop policy if exists "owners delete tracks" on storage.objects;
create policy "owners delete tracks"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'tracks'
  and owner = auth.uid()
);
