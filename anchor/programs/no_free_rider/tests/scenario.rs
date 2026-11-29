// LiteSVM on-chain scenarios: deposit → agreement → approval refunds → takeover → settlement and claims + required fund-safety checks.
// Needs the SBF build first: `anchor build` (or ../scripts/build-program.sh) → target/deploy/no_free_rider.so
// Run: cargo test -p no_free_rider --test scenario

use anchor_lang::{AccountDeserialize, InstructionData, ToAccountMetas};
use litesvm::LiteSVM;
use no_free_rider::errors::NfrError;
use no_free_rider::state::{Project, ProjectStatus, Task, TaskStatus};
use solana_address::Address;
use solana_clock::Clock;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_signer::Signer;
use solana_transaction::Transaction;

const SOL: u64 = 1_000_000_000;
const DEPOSIT: u64 = SOL;

type Pk = anchor_lang::prelude::Pubkey;

fn pk(a: &Address) -> Pk {
    Pk::new_from_array(a.to_bytes())
}
fn addr(p: &Pk) -> Address {
    Address::new_from_array(p.to_bytes())
}
fn program_id() -> Pk {
    no_free_rider::ID
}
fn system_program() -> Pk {
    Pk::new_from_array([0; 32])
}

struct Env {
    svm: LiteSVM,
}

impl Env {
    fn new() -> Self {
        let so = concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/no_free_rider.so");
        assert!(std::path::Path::new(so).exists(), "SBF build missing. Run `anchor build` first: {so}");
        let mut svm = LiteSVM::new();
        svm.add_program_from_file(addr(&program_id()), so).unwrap();
        Self { svm }
    }

    fn user(&mut self) -> Keypair {
        let k = Keypair::new();
        self.svm.airdrop(&k.pubkey(), 10 * SOL).unwrap();
        k
    }

    /// Ok on success, Err(error string) on failure
    fn send(&mut self, signer: &Keypair, data: Vec<u8>, metas: Vec<anchor_lang::prelude::AccountMeta>) -> Result<(), String> {
        let ix = Instruction {
            program_id: addr(&program_id()),
            accounts: metas
                .into_iter()
                .map(|m| AccountMeta { pubkey: addr(&m.pubkey), is_signer: m.is_signer, is_writable: m.is_writable })
                .collect(),
            data,
        };
        // Change the blockhash so sending the same transaction again is not blocked as a duplicate
        self.svm.expire_blockhash();
        let tx = Transaction::new_signed_with_payer(&[ix], Some(&signer.pubkey()), &[signer], self.svm.latest_blockhash());
        self.svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err))
    }

    fn balance(&self, k: &Address) -> u64 {
        self.svm.get_balance(k).unwrap_or(0)
    }

    fn project(&self, p: &Pk) -> Project {
        let acc = self.svm.get_account(&addr(p)).unwrap();
        Project::try_deserialize(&mut acc.data.as_slice()).unwrap()
    }

    fn task(&self, t: &Pk) -> Task {
        let acc = self.svm.get_account(&addr(t)).unwrap();
        Task::try_deserialize(&mut acc.data.as_slice()).unwrap()
    }

    fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    fn warp(&mut self, secs: i64) {
        let mut c = self.svm.get_sysvar::<Clock>();
        c.unix_timestamp += secs;
        self.svm.set_sysvar(&c);
    }
}

fn expect_err(r: Result<(), String>, e: NfrError) {
    let code = anchor_lang::error::ERROR_CODE_OFFSET + e as u32;
    let msg = r.expect_err("a transaction that should fail succeeded");
    assert!(msg.contains(&format!("Custom({code})")), "not the expected error {code}: {msg}");
}

fn project_pda(leader: &Pk, id: u64) -> Pk {
    Pk::find_program_address(&[b"project", leader.as_ref(), &id.to_le_bytes()], &program_id()).0
}
fn task_pda(project: &Pk, index: u32) -> Pk {
    Pk::find_program_address(&[b"task", project.as_ref(), &index.to_le_bytes()], &program_id()).0
}

fn member_call(env: &mut Env, who: &Keypair, project: Pk, data: Vec<u8>) -> Result<(), String> {
    let metas = no_free_rider::accounts::AgreementAction { member: pk(&who.pubkey()), project }.to_account_metas(None);
    env.send(who, data, metas)
}

fn submit(env: &mut Env, who: &Keypair, project: Pk, task: Pk) -> Result<(), String> {
    let data = no_free_rider::instruction::SubmitTask { submission_hash: [7; 32] }.data();
    let metas = no_free_rider::accounts::SubmitTask { assignee: pk(&who.pubkey()), project, task }.to_account_metas(None);
    env.send(who, data, metas)
}

fn review(env: &mut Env, who: &Keypair, project: Pk, task: Pk, assignee: Pk, approve: bool) -> Result<(), String> {
    let data = no_free_rider::instruction::ReviewTask { approve }.data();
    let metas = no_free_rider::accounts::ReviewTask { reviewer: pk(&who.pubkey()), project, task, assignee }.to_account_metas(None);
    env.send(who, data, metas)
}

fn clock_call(env: &mut Env, who: &Keypair, project: Pk, data: Vec<u8>) -> Result<(), String> {
    let metas = no_free_rider::accounts::ProjectClock { caller: pk(&who.pubkey()), project }.to_account_metas(None);
    env.send(who, data, metas)
}

fn claim(env: &mut Env, who: &Keypair, project: Pk) -> Result<(), String> {
    let data = no_free_rider::instruction::ClaimSettlement {}.data();
    let metas = no_free_rider::accounts::ClaimSettlement { member: pk(&who.pubkey()), project }.to_account_metas(None);
    env.send(who, data, metas)
}

fn cancel(env: &mut Env, who: &Keypair, project: Pk) -> Result<(), String> {
    clock_call(env, who, project, no_free_rider::instruction::CancelProject {}.data())
}

fn withdraw(env: &mut Env, who: &Keypair, project: Pk) -> Result<(), String> {
    let data = no_free_rider::instruction::WithdrawDeposit {}.data();
    let metas = no_free_rider::accounts::ClaimSettlement { member: pk(&who.pubkey()), project }.to_account_metas(None);
    env.send(who, data, metas)
}

fn join(env: &mut Env, who: &Keypair, project: Pk) -> Result<(), String> {
    let metas = no_free_rider::accounts::JoinProject { member: pk(&who.pubkey()), project, system_program: system_program() }.to_account_metas(None);
    env.send(who, no_free_rider::instruction::JoinProject {}.data(), metas)
}

/// Creates a project (deposit and work deadlines in seconds from now)
fn create(env: &mut Env, leader: &Keypair, id: u64, team_size: u8, deposit_in: i64, deadline_in: i64) -> Pk {
    let now = env.now();
    let project = project_pda(&pk(&leader.pubkey()), id);
    let data = no_free_rider::instruction::CreateProject {
        project_id: id,
        meta_hash: [1; 32],
        deposit_lamports: DEPOSIT,
        team_size,
        deposit_deadline: now + deposit_in,
        deadline: now + deadline_in,
        cleanup_period: 60,
    }
    .data();
    let metas = no_free_rider::accounts::CreateProject { leader: pk(&leader.pubkey()), project, system_program: system_program() }.to_account_metas(None);
    env.send(leader, data, metas).unwrap();
    project
}

/// After all withdrawals the vault holds only the rent-exempt minimum and total returned = total deposited
fn assert_vault_emptied(env: &Env, project: Pk, deposits: u64) {
    let p = env.project(&project);
    assert_eq!((p.pool, p.paid_out), (deposits, deposits));
    let vault = env.svm.get_account(&addr(&project)).unwrap();
    assert_eq!(vault.lamports, env.svm.minimum_balance_for_rent_exemption(vault.data.len()));
}

#[test]
fn recruiting_shortfall_cancel_and_withdraw() {
    let mut env = Env::new();
    let [a, b, c, x] = [env.user(), env.user(), env.user(), env.user()];
    let project = create(&mut env, &a, 2, 3, 100, 1_000);
    join(&mut env, &b, project).unwrap();

    // No cancel before the deposit deadline, no withdrawal before cancelling
    expect_err(cancel(&mut env, &x, project), NfrError::NotCancellable);
    expect_err(withdraw(&mut env, &b, project), NfrError::InvalidStatus);

    // Short of members after the deposit deadline: anyone (even an outsider) can cancel
    env.warp(101);
    cancel(&mut env, &x, project).unwrap();
    let p = env.project(&project);
    assert_eq!((p.status, p.pool), (ProjectStatus::Cancelled, 2 * DEPOSIT)); // unlocked pool while recruiting → fixed to actual deposits
    expect_err(cancel(&mut env, &x, project), NfrError::NotCancellable);
    expect_err(join(&mut env, &c, project), NfrError::InvalidStatus); // joining blocked after cancel

    // Depositors only, once, exactly their deposit
    expect_err(withdraw(&mut env, &x, project), NfrError::NotMember);
    let before = env.balance(&b.pubkey());
    withdraw(&mut env, &b, project).unwrap();
    assert_eq!(env.balance(&b.pubkey()) - before, DEPOSIT - 5_000); // 5000-lamport fee
    expect_err(withdraw(&mut env, &b, project), NfrError::AlreadyClaimed);
    withdraw(&mut env, &a, project).unwrap();
    assert_vault_emptied(&env, project, 2 * DEPOSIT);
}

#[test]
fn signing_expired_cancel_and_withdraw() {
    let mut env = Env::new();
    let [a, b] = [env.user(), env.user()];
    let (ak, bk) = (pk(&a.pubkey()), pk(&b.pubkey()));
    let project = create(&mut env, &a, 3, 2, 100, 1_000);
    join(&mut env, &b, project).unwrap();
    let metas = no_free_rider::accounts::LockMembers { leader: ak, project }.to_account_metas(None);
    env.send(&a, no_free_rider::instruction::LockMembers {}.data(), metas).unwrap();
    for (i, who) in [ak, bk].iter().enumerate() {
        let data = no_free_rider::instruction::CreateTask { assignee: *who, points: 50, content_hash: [i as u8; 32] }.data();
        let metas = no_free_rider::accounts::CreateTask { author: ak, project, task: task_pda(&project, i as u32), system_program: system_program() }.to_account_metas(None);
        env.send(&a, data, metas).unwrap();
    }
    member_call(&mut env, &a, project, no_free_rider::instruction::ProposeAgreement { agreement_hash: [9; 32] }.data()).unwrap();
    assert_eq!(env.project(&project).status, ProjectStatus::Signing);

    // No cancel before the work deadline → once it passes without all signatures, cancel and withdraw
    expect_err(cancel(&mut env, &b, project), NfrError::NotCancellable);
    env.warp(1_000);
    cancel(&mut env, &b, project).unwrap();
    expect_err(member_call(&mut env, &b, project, no_free_rider::instruction::SignAgreement { agreement_hash: [9; 32] }.data()), NfrError::InvalidStatus);
    withdraw(&mut env, &a, project).unwrap();
    withdraw(&mut env, &b, project).unwrap();
    assert_eq!(env.project(&project).members.iter().map(|m| m.refunded).sum::<u64>(), 2 * DEPOSIT);
    assert_vault_emptied(&env, project, 2 * DEPOSIT);
}

#[test]
fn deposit_approve_refund_takeover_settle() {
    let mut env = Env::new();
    let [a, b, c, d] = [env.user(), env.user(), env.user(), env.user()];
    let (ak, bk, ck, dk) = (pk(&a.pubkey()), pk(&b.pubkey()), pk(&c.pubkey()), pk(&d.pubkey()));
    let now = env.now();
    let project = project_pda(&ak, 1);

    // 1. Create + leader deposit
    let data = no_free_rider::instruction::CreateProject {
        project_id: 1,
        meta_hash: [1; 32],
        deposit_lamports: DEPOSIT,
        team_size: 4,
        deposit_deadline: now + 100,
        deadline: now + 1_000,
        cleanup_period: 100,
    }
    .data();
    let metas = no_free_rider::accounts::CreateProject { leader: ak, project, system_program: system_program() }.to_account_metas(None);
    env.send(&a, data, metas).unwrap();

    // 2. Teammates join + deposit (duplicate joins rejected)
    for who in [&b, &c, &d] {
        let metas = no_free_rider::accounts::JoinProject { member: pk(&who.pubkey()), project, system_program: system_program() }.to_account_metas(None);
        env.send(who, no_free_rider::instruction::JoinProject {}.data(), metas).unwrap();
    }
    let metas = no_free_rider::accounts::JoinProject { member: bk, project, system_program: system_program() }.to_account_metas(None);
    expect_err(env.send(&b, no_free_rider::instruction::JoinProject {}.data(), metas), NfrError::AlreadyMember);

    // 3. Lock members: leader only
    let lock = |who: &Keypair| (no_free_rider::instruction::LockMembers {}.data(), no_free_rider::accounts::LockMembers { leader: pk(&who.pubkey()), project }.to_account_metas(None));
    let (dt, mt) = lock(&b);
    expect_err(env.send(&b, dt, mt), NfrError::NotLeader);
    let (dt, mt) = lock(&a);
    env.send(&a, dt, mt).unwrap();
    let p = env.project(&project);
    assert_eq!(p.status, ProjectStatus::Agreement);
    assert_eq!(p.pool, 4 * DEPOSIT);

    // 4. 4 tasks × 25 points (assigned to A, B, C, D)
    let tasks: Vec<Pk> = (0..4).map(|i| task_pda(&project, i)).collect();
    for (i, who) in [ak, bk, ck, dk].iter().enumerate() {
        let data = no_free_rider::instruction::CreateTask { assignee: *who, points: 25, content_hash: [i as u8; 32] }.data();
        let metas = no_free_rider::accounts::CreateTask { author: ak, project, task: tasks[i], system_program: system_program() }.to_account_metas(None);
        env.send(&a, data, metas).unwrap();
    }

    // 5. Propose and sign the agreement (a different hash is rejected) → Active once everyone signs
    let hash = [9u8; 32];
    member_call(&mut env, &a, project, no_free_rider::instruction::ProposeAgreement { agreement_hash: hash }.data()).unwrap();
    expect_err(member_call(&mut env, &b, project, no_free_rider::instruction::SignAgreement { agreement_hash: [8; 32] }.data()), NfrError::AgreementHashMismatch);
    for who in [&a, &b, &c, &d] {
        member_call(&mut env, who, project, no_free_rider::instruction::SignAgreement { agreement_hash: hash }.data()).unwrap();
    }
    assert_eq!(env.project(&project).status, ProjectStatus::Active);

    // After the agreement, money rules (assignees, points) cannot change
    let data = no_free_rider::instruction::UpdateTask { assignee: ak, points: 100, content_hash: [0; 32] }.data();
    let metas = no_free_rider::accounts::UpdateTask { author: ak, project, task: tasks[1] }.to_account_metas(None);
    expect_err(env.send(&a, data, metas), NfrError::InvalidStatus);

    // 6. B submits → self-approval, double approval and refunds to another wallet rejected → at 2/3 (2 members) B is refunded 1 SOL
    submit(&mut env, &b, project, tasks[1]).unwrap();
    expect_err(review(&mut env, &b, project, tasks[1], bk, true), NfrError::SelfReview);
    review(&mut env, &a, project, tasks[1], bk, true).unwrap();
    expect_err(review(&mut env, &a, project, tasks[1], bk, true), NfrError::AlreadyVoted);
    expect_err(review(&mut env, &c, project, tasks[1], ck, true), NfrError::AccountMismatch);
    let before = env.balance(&b.pubkey());
    review(&mut env, &c, project, tasks[1], bk, true).unwrap();
    assert_eq!(env.balance(&b.pubkey()) - before, DEPOSIT, "25 points = 4 SOL pool × 25%");
    assert_eq!(env.task(&tasks[1]).status, TaskStatus::Done);
    // A completed task is never approved or refunded again
    expect_err(review(&mut env, &d, project, tasks[1], bk, true), NfrError::InvalidTaskStatus);

    // A and C also complete (D does nothing)
    for (who, t, k, reviewers) in [(&a, tasks[0], ak, [&b, &c]), (&c, tasks[2], ck, [&a, &b])] {
        submit(&mut env, who, project, t).unwrap();
        for r in reviewers {
            review(&mut env, r, project, t, k, true).unwrap();
        }
    }

    // 7. Deadline → cleanup. B takes over D's task but does not finish it
    let metas_err = clock_call(&mut env, &a, project, no_free_rider::instruction::EndWorkPeriod {}.data());
    expect_err(metas_err, NfrError::DeadlineNotReached);
    env.warp(1_001);
    // An active project cannot be cancelled even after the deadline
    expect_err(cancel(&mut env, &d, project), NfrError::NotCancellable);
    clock_call(&mut env, &a, project, no_free_rider::instruction::EndWorkPeriod {}.data()).unwrap();
    let metas = no_free_rider::accounts::TakeOverTask { member: bk, project, task: tasks[3] }.to_account_metas(None);
    env.send(&b, no_free_rider::instruction::TakeOverTask {}.data(), metas).unwrap();
    let t3 = env.task(&tasks[3]);
    assert_eq!((t3.assignee, t3.original_assignee), (bk, Some(dk)));

    // 8. Cleanup ends → settlement: the remaining 1 SOL is split among completers A, B, C (the last claimant gets the remainder)
    expect_err(clock_call(&mut env, &a, project, no_free_rider::instruction::SettleProject {}.data()), NfrError::CleanupNotEnded);
    env.warp(101);
    clock_call(&mut env, &a, project, no_free_rider::instruction::SettleProject {}.data()).unwrap();
    let p = env.project(&project);
    assert_eq!((p.status, p.settlement_pool, p.recipients), (ProjectStatus::Settled, DEPOSIT, 3));

    expect_err(claim(&mut env, &d, project), NfrError::NothingToClaim);
    let mut received = 0;
    for (i, who) in [&a, &b, &c].into_iter().enumerate() {
        let before = env.balance(&who.pubkey());
        claim(&mut env, who, project).unwrap();
        // wallet increase = settlement − the claimant's own tx fee (one signature = 5000 lamports)
        let share = env.project(&project).members[i].settlement;
        assert_eq!(env.balance(&who.pubkey()) - before, share - 5_000);
        received += share;
    }
    expect_err(claim(&mut env, &a, project), NfrError::AlreadyClaimed);
    assert_eq!(received, DEPOSIT, "settlement total = remaining pool (including remainder)");

    // 9. Vault: total paid = total deposited; only the rent-exempt minimum remains
    let p = env.project(&project);
    assert_eq!(p.paid_out, p.pool);
    let vault = env.svm.get_account(&addr(&project)).unwrap();
    assert_eq!(vault.lamports, env.svm.minimum_balance_for_rent_exemption(vault.data.len()));
}
