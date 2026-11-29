-- No Free Rider Zone 오프체인 DB (Supabase PostgreSQL). 소유자: C
-- 적용: Supabase 대시보드 → SQL Editor에 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 된다 (IF NOT EXISTS).
--
-- 원칙
-- 1. 금전·상태 데이터(보증금, 프로젝트 상태, 포인트, 담당자, 서명, 승인, 환급, 정산)는 온체인이 원본이다. 여기에 저장하거나 계산하지 않는다.
--    (예외: ai_drafts.tasks와 agreements.content는 "제안/스냅샷"이다. 합의서 해시 계산용이며 상태의 근거로 쓰지 않는다.)
-- 2. 오프체인 레코드는 Project PDA / Task PDA로 온체인과 연결한다. 트랜잭션 전에는 PDA·index가 비어 있을 수 있다.
-- 3. 해시를 온체인에 올리는 레코드는 sync_status로 상태를 관리한다.
--      draft     : DB에만 있다 (트랜잭션 전). 수정 가능
--      pending   : 트랜잭션을 보냈다 (tx_signature). 확인 전. 수정 불가
--      confirmed : 온체인에서 해시를 확인했다. 수정 불가 (트리거로 막는다)
--      failed    : 트랜잭션 실패. 다시 수정·재시도 가능
-- 4. 서버(Next.js Route Handler)만 DATABASE_URL로 접근한다. 모든 테이블에 RLS를 켜고 정책을 두지 않아
--    Supabase anon/authenticated 키로는 아무것도 읽고 쓸 수 없다.

-- gen_random_uuid()는 PostgreSQL 13+ 기본 함수 (확장 불필요)

do $$ begin
  create type sync_status as enum ('draft', 'pending', 'confirmed', 'failed');
exception when duplicate_object then null; end $$;

-- 지갑별 사용자 (표시 이름)
create table if not exists users (
  wallet        text primary key check (wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  display_name  text not null check (char_length(display_name) between 1 and 20),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- 지갑 서명 로그인용 일회용 nonce
create table if not exists auth_nonces (
  nonce       text primary key,
  wallet      text not null,
  message     text not null,          -- 서버가 만든 서명 대상 문장 (클라이언트가 바꿀 수 없다)
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists auth_nonces_expires_idx on auth_nonces (expires_at);

-- 프로젝트 (이름·설명 = meta_hash의 원문)
create table if not exists projects (
  id                 uuid primary key default gen_random_uuid(),
  leader_wallet      text not null references users (wallet),
  onchain_project_id numeric(20, 0) not null,   -- create_project의 project_id (u64). PDA 시드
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

-- 오프체인 데이터 접근 목록 (초대 링크로 들어온 사람). 입금·온체인 멤버 여부와는 별개다.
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

-- 프로젝트별 팀원 작업 성향 (S6)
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

-- 태스크 오프체인 내용 (content_hash의 원문). 담당자·포인트·상태는 온체인 Task 계정이 원본이라 두지 않는다.
-- 확정(confirmed)된 내용은 바꾸지 않고, 합의 단계의 update_task는 pending_* 에 새 내용을 두었다가 확인되면 올린다.
create table if not exists tasks (
  id              uuid primary key,             -- 클라이언트가 만든 uuid (재시도 시 같은 id로 멱등)
  project_id      uuid not null references projects (id) on delete cascade,
  task_index      int,                          -- 온체인 index (create_task 후)
  task_pda        text unique,                  -- ["task", project, index]
  title           text not null check (char_length(title) between 1 and 120),
  description     text not null default '' check (char_length(description) <= 2000),
  criteria        jsonb not null default '[]',
  due             date not null,
  content_hash    text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  hours           numeric(6, 1),                -- 예상 작업 시간 (해시 밖)
  why             text,                         -- AI 배정 이유 (해시 밖)
  pending_content jsonb,                        -- 확정 후 수정안 {title, description, criteria, due}
  pending_hash    text check (pending_hash ~ '^[0-9a-f]{64}$'),
  pending_tx      text,                         -- 수정안을 올린 update_task 트랜잭션
  sync_status     sync_status not null default 'draft',
  tx_signature    text,
  confirmed_at    timestamptz,
  created_by      text not null references users (wallet),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (project_id, task_index)
);
create index if not exists tasks_project_idx on tasks (project_id);
-- 담당자가 작업을 시작했다는 표시 (온체인에는 Todo 하나뿐이라 팀원 화면 동기화용. 금전과 무관)
alter table tasks add column if not exists started_at timestamptz;

-- AI 초안 (제안일 뿐이다. 적용해도 온체인 등록·합의를 대신하지 않는다)
create table if not exists ai_drafts (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references projects (id) on delete cascade,
  created_by         text not null references users (wallet),
  brief              text not null check (char_length(brief) <= 10000),
  task_count         int not null check (task_count between 1 and 32),
  approach           text not null check (approach in ('even', 'strengths')),
  tasks              jsonb not null,            -- 제안 태스크 [{id,title,...,assignee,points,why}]
  model              text,                      -- 생성한 모델 (수동 편집 후에도 유지)
  edited             boolean not null default false,
  regenerations_left int not null default 2,
  status             text not null default 'draft' check (status in ('draft', 'applied', 'discarded')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists ai_drafts_project_idx on ai_drafts (project_id, created_at desc);

-- 팀 합의서 오프체인 상세 (agreement_hash의 원문). 제안할 때마다 버전이 하나 늘어난다.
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

-- 제출 증빙 (submission_hash의 원문). 재제출하면 행이 하나 더 생긴다.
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

-- 제출 첨부 파일 (최대 5MB, 제출 하나에 하나). 원본 바이트는 DB에, 받는 것은 프로젝트 멤버만
create table if not exists submission_files (
  submission_id  uuid primary key references submissions (id) on delete cascade,
  file_name      text not null check (char_length(file_name) between 1 and 200),
  content_type   text not null default 'application/octet-stream',
  size           int not null check (size between 1 and 5242880),
  sha256         text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  data           bytea not null,
  created_at     timestamptz not null default now()
);

-- 검토 사유 (승인/반려 투표 자체는 온체인 review_task). 제출 하나에 검토자당 한 번.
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

-- 확정(confirmed)된 해시 원문은 바꾸지 못하게 막는다 (API 버그가 있어도 DB에서 거부)
create or replace function nfrz_lock_confirmed() returns trigger language plpgsql as $$
begin
  if old.sync_status = 'confirmed' then
    -- 테이블마다 컬럼이 달라 조건을 IF로 나눈다 (한 식에 섞으면 없는 컬럼 참조로 실패)
    if tg_table_name = 'projects' then
      if (new.name, new.description, new.meta_hash) is distinct from (old.name, old.description, old.meta_hash) then
        raise exception 'confirmed project meta is immutable';
      end if;
    elsif tg_table_name = 'tasks' then
      -- 확인된 수정안(pending_*)을 올리는 경우(new.content_hash = old.pending_hash)만 허용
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

-- RLS: 정책 없이 켜서 Supabase 공개 API(anon key)로는 접근할 수 없게 한다. 서버는 테이블 소유 역할로 접속한다.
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
