# No Free Rider Zone

**Team projects where free riding costs you your deposit.** Everyone stakes the same SOL deposit, the team agrees on a point-weighted task plan, and each member earns their deposit back only as teammates approve their work. Deposits for unfinished work go to the members who finished theirs.

Built on Solana (devnet) with an Anchor program, a Next.js app that doubles as the API server, Supabase PostgreSQL for off-chain content, and an LLM (NVIDIA NIM) that drafts the task plan.

**Live demo: [no-free-rider-zone.vercel.app](https://no-free-rider-zone.vercel.app)** (use a wallet set to devnet, or *Explore without a wallet*)

| | |
|---|---|
| App | [https://no-free-rider-zone.vercel.app](https://no-free-rider-zone.vercel.app) (Vercel) |
| Network | Solana **devnet** |
| Program ID | [`2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK`](https://explorer.solana.com/address/2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK?cluster=devnet) |
| Interface | v0.3 — [docs/INTERFACE.md](docs/INTERFACE.md) |
| Deployment record | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |

---

## The problem

In group assignments, one or two people often carry the work while others coast and still receive the same grade. Peer evaluations come too late and are easy to game. There is no cost to free riding.

## How it works

1. **Deposit.** The leader creates a project (team size 2–6, deposit per person, deadlines) and shares an invite link. Every member joins by depositing the same amount of SOL into the project vault (a program-owned PDA).
2. **Agree.** The team splits the work into tasks worth points that sum to **100**, assigns every member at least one task, and signs the agreement. Everyone must sign before work starts. An AI assistant can draft the task plan from the assignment brief and each member's working style; the team edits and signs it.
3. **Submit and review.** Members submit evidence (link, note, file). A task is approved when **2/3 of the other members** approve it. On approval the program **immediately refunds** that task's share of the pool (`pool × points / 100`) to the assignee.
4. **Clean up.** After the work deadline, a cleanup period opens. Anyone may take over an unfinished task; finishing it pays the taker.
5. **Settle.** Whatever is still in the pool (unfinished work plus rounding remainders) is split among members who completed all of their own tasks (or among everyone if nobody did). Each eligible member claims their share once; the last claimant receives the remainder, so payouts always sum to the pool.

If a project never starts — the team is not full by the deposit deadline, or the agreement is not signed by the work deadline — **anyone** can cancel it and every depositor withdraws exactly what they deposited.

### Money rules enforced on-chain

- The vault only pays out through one function that checks `paid_out ≤ pool` and keeps the account rent-exempt.
- Refunds happen only on the `InReview → Done` transition, once per task; reviewers cannot approve their own work or vote twice.
- Settlement and deposit withdrawals are one-time per member.
- Task values use integer math (`u128` intermediate, floor); remainders flow into settlement, never lost.

---

## Architecture

```
Browser (Next.js app, wallet adapter)
 ├─ signs transactions with the user's wallet ──► Solana devnet: no_free_rider program
 │                                                 Project PDA = deposit vault + state
 │                                                 Task PDA    = assignee, points, review state
 └─ fetch /api/* (session cookie) ─────────────► Next.js Route Handlers (server)
                                                  ├─ Supabase PostgreSQL (off-chain content)
                                                  ├─ Solana RPC (verifies transactions and hashes)
                                                  └─ NVIDIA NIM (AI task drafts)
```

**On-chain (source of truth for money and state):** deposits, pool, project status and deadlines, members, signatures, task assignee/points/status, approvals, refunds, settlement.

**Off-chain (Supabase):** display names, project name/description, working styles, task titles/descriptions/criteria/due dates, AI drafts, agreement details, submission links/notes/files, review reasons, invites, notifications.

The two are linked by PDA addresses and **sha256 hashes**: the program stores `meta_hash`, `content_hash`, `submission_hash` and `agreement_hash`; the server recomputes them from the stored content ([frontend/src/lib/solana/hash.ts](frontend/src/lib/solana/hash.ts)). A record is only marked **confirmed** after the server reads the transaction from the RPC and checks the program ID, instruction, target PDA, signer, arguments, execution result and the account's current hash. Confirmed content cannot be changed (enforced by a database trigger).

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Program instructions (v0.3)

| Stage | Instructions |
|---|---|
| Recruiting | `create_project`, `join_project`, `lock_members` (leader) |
| Agreement | `create_task`, `update_task`, `remove_task`, `propose_agreement`, `sign_agreement`, `request_changes` |
| Active | `submit_task`, `review_task`, `end_work_period` |
| Cleanup | `take_over_task`, `settle_project` |
| Settled | `claim_settlement` |
| Before start | `cancel_project` (anyone, after deadlines), `withdraw_deposit` |

### Sign-in and access control

- Wallet sign-in: the server issues a one-time nonce (5-minute expiry) inside a Sign-In-With-Solana style message; the wallet signs it; the server verifies the ed25519 signature and sets an HMAC-signed, httpOnly session cookie. The client never tells the server which wallet it is.
- Project data is readable only by members who joined through an invite link. Money-related actions (submitting, reviewing, proposing) are additionally checked against on-chain membership.
- All tables have row-level security enabled with no policies, so the public Supabase API cannot read them; only the server connects to the database.

### AI task drafts

`POST /api/ai/draft` calls NVIDIA NIM's OpenAI-compatible Chat Completions API (default model `nvidia/nemotron-3.5-lightning-30b-a3b`). Team members are sent only as anonymous aliases (`m1`…`m6`) with their working styles — never names or wallet addresses. The server validates the response (points sum to 100, 1–100 each, only real members, everyone gets a task, due dates before the deadline, requested task count) and retries once with the violations listed. A failed AI call is shown as an error; it is never replaced with a template result.

---

## Repository layout

```
anchor/                     Anchor workspace (anchor-lang 1.2.2)
  programs/no_free_rider/   program source, unit tests, LiteSVM scenario tests
frontend/                   Next.js 16 app (UI + API server)
  db/schema.sql             Supabase schema (tables, triggers, RLS)
  src/app/                  routes (screens) and src/app/api/** (server API)
  src/components/           screens S01–S16, shell, UI
  src/lib/app/              app state, rules, chain/off-chain merge
  src/lib/solana/           Anchor client (program.ts), PDAs, hashes, IDL
  src/lib/backend/          API client, wallet sign-in
  src/server/               auth, repository, chain verification, AI
docs/                       INTERFACE, ARCHITECTURE, DEPLOYMENT, DECISIONS
scripts/                    build, IDL sync, devnet deploy
```

## Running locally

Requirements: Node 22, pnpm 10, a Solana wallet extension (e.g. Phantom) set to **devnet**.

```bash
cd frontend
pnpm install
cp .env.example .env.local      # then fill in the values below
pnpm build && pnpm start        # http://localhost:3000
```

`frontend/.env.local`:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_CLUSTER` | `devnet` |
| `NEXT_PUBLIC_RPC_URL` | `https://api.devnet.solana.com` |
| `NEXT_PUBLIC_PROGRAM_ID` | `2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK` |
| `NEXT_PUBLIC_USE_MOCK` | `false` (use the real program and server) |
| `SOLANA_RPC_URL` | same devnet RPC (used by the server to verify transactions) |
| `SESSION_SECRET` | 32+ random characters, e.g. `openssl rand -base64 48` |
| `DATABASE_URL` | Supabase **Transaction pooler** connection string (`postgresql://…:6543/postgres`) |
| `NVIDIA_API_KEY` | NVIDIA API key (build.nvidia.com) |
| `AI_TIMEOUT_MS` | `90000` recommended |

Server-only values must not use the `NEXT_PUBLIC_` prefix. `NEXT_PUBLIC_*` values are inlined at build time, so rebuild after changing them.

Database: run [frontend/db/schema.sql](frontend/db/schema.sql) once in the Supabase SQL Editor (it is safe to re-run).

Without a wallet, **Explore without a wallet** opens a guest workspace with sample projects at every stage (no network calls).

### Trying the full flow on devnet

1. Use two browsers (or profiles) with two wallets, each holding ~0.1 devnet SOL ([faucet.solana.com](https://faucet.solana.com)).
2. Wallet A: connect, sign the message, choose a display name, create a project. Enable **Custom timing (minutes)** for short deadlines (e.g. 2 members, 0.01 SOL, 3 / 10 / 2 minutes). Copy the invite link.
3. Wallet B: open the invite link, sign in, join, then **Deposit & join**.
4. A: **Write team agreement**, add tasks (or **Draft with AI**), **Send signature request**. Both members sign; the project starts.
5. B: submit a task with evidence. A: approve it — B's share is refunded immediately.
6. After the deadline: end the work period, wait for cleanup, settle, and claim.

Screens follow the project's on-chain stage automatically and refresh every few seconds, so each member lands on the step that needs them.

## Testing

```bash
# program (from anchor/)
cargo test -p no_free_rider --lib                 # unit tests
anchor build && cargo test -p no_free_rider --test scenario   # LiteSVM scenarios against the SBF build

# app (from frontend/)
pnpm test        # Vitest: rules, state, server (pglite in-memory Postgres), AI validation, tx checks
pnpm lint && pnpm build
```

The deployed program was also exercised on devnet end to end — both directly and through the server and database — including rejection cases (wrong signer, reused transactions, self-review, double claims, cancelling an active project). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Deploying the program

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the exact commands. In short: set the CLI to devnet, fund the deploy wallet (~2.7 SOL during deployment, ~1.36 SOL kept as rent), and run `solana program deploy` with the program keypair. Keypairs are never committed.

## Limitations and future work

- The program cannot judge the quality of submitted work; colluding reviewers can approve weak work (approvals and evidence hashes are public).
- A project that finishes early stays "active" on-chain until its deadline; the app shows it as done and opens the report.
- The 32-task limit counts deleted tasks (task indexes are never reused).
- Account rent for projects and tasks is not reclaimed after settlement or cancellation.
- Invite codes are kept in the leader's browser; the leader can issue a new link at any time.
- Deposits are in SOL; SPL-token (e.g. USDC) deposits are not supported yet.
