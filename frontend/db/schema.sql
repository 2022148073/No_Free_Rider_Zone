-- No Free Rider Zone off-chain database (Supabase PostgreSQL). Owner: C
-- Apply: Supabase dashboard → SQL Editor, paste this whole file and Run. Safe to run more than once (IF NOT EXISTS).
--
-- Principles
-- 1. Money and state (deposits, project status, points, assignees, signatures, approvals, refunds, settlement) live on-chain. Never stored or computed here.
--    (Exceptions: ai_drafts.tasks and agreements.content are proposals/snapshots used for the agreement hash, never as the source of state.)
-- 2. Off-chain records link to the chain by Project PDA / Task PDA. PDA and index may be empty before the transaction.
-- 3. Records whose hash goes on-chain track their state with sync_status:
--      draft     : DB only (before the transaction). Editable
--      pending   : transaction sent (tx_signature), not confirmed yet. Not editable
--      confirmed : hash verified on-chain. Not editable (blocked by a trigger)
--      failed    : transaction failed. Can be edited and retried
-- 4. Only the server (Next.js Route Handlers) connects, with DATABASE_URL. RLS is enabled on every table with no policies,
--    so the Supabase anon/authenticated keys cannot read or write anything.

-- gen_random_uuid() is built into PostgreSQL 13+ (no extension needed)

do $$ begin
  create type sync_status as enum ('draft', 'pending', 'confirmed', 'failed');
exception when duplicate_object then null; end $$;

-- Users per wallet (display name)
create table if not exists users (
  wallet        text primary key check (wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  display_name  text not null check (char_length(display_name) between 1 and 20),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- One-time nonces for wallet sign-in
create table if not exists auth_nonces (
  nonce       text primary key,
  wallet      text not null,
  message     text not null,          -- message to sign, built by the server (the client cannot change it)
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists auth_nonces_expires_idx on auth_nonces (expires_at);

-- Projects (name and description = the input of meta_hash)
create table if not exists projects (
  id                 uuid primary key default gen_random_uuid(),
  leader_wallet      text not null references users (wallet),
  onchain_project_id numeric(20, 0) not null,   -- create_project project_id (u64). PDA seed
  project_pda        text not null unique,      -- ["project", leader, project_id]
  name               text not null check (char_length(name) between 1 and 100),
  description        text not null default '' check (char_length(description) <= 2000),
  meta_hash          text not null check (meta_hash ~ '^[0-9a-f]{64}$'),
  sync_status        sync_status not null default 'draft',
  tx_signature       text,
  confirmed_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (leader_wallet, onchain_project_id)
);

-- Off-chain access list (people who joined by invite). Separate from deposits and on-chain membership.
create table if not exists project_members (
  project_id   uuid not null references projects (id) on delete cascade,
  wallet       text not null references users (wallet),
  role         text not null check (role in ('leader', 'member')),
  invite_code  text,
  joined_at    timestamptz not null default now(),
  primary key (project_id, wallet)
);
create index if not exists project_members_wallet_idx on project_members (wallet);

create table if not exists invites (
  code        text primary key,
  project_id  uuid not null references projects (id) on delete cascade,
  created_by  text not null references users (wallet),
  expires_at  timestamptz not null,
  max_uses    int not null check (max_uses between 1 and 5),
  uses        int not null default 0,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now(),
  check (uses <= max_uses)
);

-- Each member's working style per project (S6)
create table if not exists working_styles (
  project_id  uuid not null,
  wallet      text not null,
  good        text[] not null default '{}',
  avoid       text[] not null default '{}',
  hours       int not null check (hours between 0 and 80),
  busy_start  date,
  busy_end    date,
  notes       text not null default '' check (char_length(notes) <= 500),
  updated_at  timestamptz not null default now(),
  primary key (project_id, wallet),
  foreign key (project_id, wallet) references project_members (project_id, wallet) on delete cascade
);

-- Off-chain task content (the input of content_hash). Assignee, points and status live in the on-chain Task account, not here.
-- Confirmed content never changes; an update_task in the agreement stage keeps the new content in pending_* until it is confirmed.
create table if not exists tasks (
  id              uuid primary key,             -- uuid created by the client (retries with the same id are idempotent)
  project_id      uuid not null references projects (id) on delete cascade,
  task_index      int,                          -- on-chain index (after create_task)
  task_pda        text unique,                  -- ["task", project, index]
  title           text not null check (char_length(title) between 1 and 120),
  description     text not null default '' check (char_length(description) <= 2000),
  criteria        jsonb not null default '[]',
  due             date not null,
  content_hash    text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  hours           numeric(6, 1),                -- estimated hours (not hashed)
  why             text,                         -- AI assignment reason (not hashed)
  pending_content jsonb,                        -- revision after confirmation {title, description, criteria, due}
  pending_hash    text check (pending_hash ~ '^[0-9a-f]{64}$'),
  pending_tx      text,                         -- update_task transaction that pushed the revision
  sync_status     sync_status not null default 'draft',
  tx_signature    text,
  confirmed_at    timestamptz,
  created_by      text not null references users (wallet),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (project_id, task_index)
);
create index if not exists tasks_project_idx on tasks (project_id);
-- Marks that the assignee started work (the chain only has Todo; used to sync teammates' screens. Not money-related)
alter table tasks add column if not exists started_at timestamptz;

-- AI drafts (proposals only. Applying one never replaces on-chain registration or the team's agreement)
create table if not exists ai_drafts (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references projects (id) on delete cascade,
  created_by         text not null references users (wallet),
  brief              text not null check (char_length(brief) <= 10000),
  task_count         int not null check (task_count between 1 and 32),
  approach           text not null check (approach in ('even', 'strengths')),
  tasks              jsonb not null,            -- proposed tasks [{id,title,...,assignee,points,why}]
  model              text,                      -- model that generated it (kept after manual edits)
  edited             boolean not null default false,
  regenerations_left int not null default 2,
  status             text not null default 'draft' check (status in ('draft', 'applied', 'discarded')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists ai_drafts_project_idx on ai_drafts (project_id, created_at desc);

-- Off-chain agreement details (the input of agreement_hash). Each proposal adds a version.
create table if not exists agreements (
  project_id      uuid not null references projects (id) on delete cascade,
  version         int not null,
  content         jsonb not null,
  agreement_hash  text not null check (agreement_hash ~ '^[0-9a-f]{64}$'),
  sync_status     sync_status not null default 'draft',
  tx_signature    text,
  confirmed_at    timestamptz,
  created_by      text not null references users (wallet),
  created_at      timestamptz not null default now(),
  primary key (project_id, version)
);

create table if not exists change_requests (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references projects (id) on delete cascade,
  author             text not null references users (wallet),
  note               text not null check (char_length(note) between 1 and 1000),
  agreement_version  int,
  created_at         timestamptz not null default now()
);

-- Submission evidence (the input of submission_hash). Resubmitting adds a row.
create table if not exists submissions (
  id               uuid primary key default gen_random_uuid(),
  task_id          uuid not null references tasks (id) on delete cascade,
  submitter        text not null references users (wallet),
  url              text not null default '' check (char_length(url) <= 500),
  note             text not null default '' check (char_length(note) <= 2000),
  file_name        text check (char_length(file_name) <= 200),
  checked          jsonb not null default '[]',
  submission_hash  text not null check (submission_hash ~ '^[0-9a-f]{64}$'),
  sync_status      sync_status not null default 'draft',
  tx_signature     text,
  confirmed_at     timestamptz,
  created_at       timestamptz not null default now()
);
create index if not exists submissions_task_idx on submissions (task_id, created_at desc);

-- Submission attachments (up to 4 MB, one per submission; Vercel caps request bodies at 4.5 MB). Bytes stored in the DB; only project members can download
create table if not exists submission_files (
  submission_id  uuid primary key references submissions (id) on delete cascade,
  file_name      text not null check (char_length(file_name) between 1 and 200),
  content_type   text not null default 'application/octet-stream',
  size           int not null check (size between 1 and 4194304),
  sha256         text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  data           bytea not null,
  created_at     timestamptz not null default now()
);

-- Review reasons (the approve/reject vote itself is the on-chain review_task). One per reviewer per submission.
create table if not exists reviews (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references submissions (id) on delete cascade,
  reviewer       text not null references users (wallet),
  decision       text not null check (decision in ('approved', 'rejected')),
  reason         text not null default '' check (char_length(reason) <= 1000),
  sync_status    sync_status not null default 'draft',
  tx_signature   text,
  confirmed_at   timestamptz,
  created_at     timestamptz not null default now(),
  unique (submission_id, reviewer)
);

create table if not exists notifications (
  id          uuid primary key default gen_random_uuid(),
  recipient   text not null references users (wallet),
  project_id  uuid references projects (id) on delete cascade,
  kind        text not null,      -- invite_accepted | change_requested | review_requested | submission_rejected
  payload     jsonb not null default '{}',
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_recipient_idx on notifications (recipient, created_at desc);

-- Confirmed hash inputs can never change (rejected by the DB even if the API has a bug)
create or replace function nfrz_lock_confirmed() returns trigger language plpgsql as $$
begin
  if old.sync_status = 'confirmed' then
    -- Conditions are split with IF per table because columns differ (mixing them in one expression fails on missing columns)
    if tg_table_name = 'projects' then
      if (new.name, new.description, new.meta_hash) is distinct from (old.name, old.description, old.meta_hash) then
        raise exception 'confirmed project meta is immutable';
      end if;
    elsif tg_table_name = 'tasks' then
      -- Only allowed when promoting the confirmed revision (pending_*) (new.content_hash = old.pending_hash)
      if (new.title, new.description, new.criteria, new.due, new.content_hash) is distinct from (old.title, old.description, old.criteria, old.due, old.content_hash)
         and new.content_hash is distinct from old.pending_hash then
        raise exception 'confirmed task content is immutable';
      end if;
    elsif tg_table_name = 'agreements' then
      if (new.content, new.agreement_hash) is distinct from (old.content, old.agreement_hash) then
        raise exception 'confirmed agreement is immutable';
      end if;
    elsif tg_table_name = 'submissions' then
      if (new.url, new.note, new.file_name, new.submission_hash) is distinct from (old.url, old.note, old.file_name, old.submission_hash) then
        raise exception 'confirmed submission is immutable';
      end if;
    end if;
    if new.sync_status <> 'confirmed' then
      raise exception 'confirmed record cannot go back to %', new.sync_status;
    end if;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['projects', 'tasks', 'agreements', 'submissions'] loop
    execute format('drop trigger if exists %I_lock_confirmed on %I', t, t);
    execute format('create trigger %I_lock_confirmed before update on %I for each row execute function nfrz_lock_confirmed()', t, t);
  end loop;
end $$;

-- RLS enabled with no policies so the public Supabase API (anon key) cannot access anything. The server connects as the table owner role.
alter table users enable row level security;
alter table auth_nonces enable row level security;
alter table projects enable row level security;
alter table project_members enable row level security;
alter table invites enable row level security;
alter table working_styles enable row level security;
alter table tasks enable row level security;
alter table ai_drafts enable row level security;
alter table agreements enable row level security;
alter table change_requests enable row level security;
alter table submissions enable row level security;
alter table reviews enable row level security;
alter table submission_files enable row level security;
alter table notifications enable row level security;
