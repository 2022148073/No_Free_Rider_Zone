// LiteSVM 온체인 시나리오: 입금 → 합의 → 승인 환급 → 인수 → 정산·수령 + 자금 안전성 필수 검사.
// 실행 전 SBF 빌드가 필요하다: `anchor build` (또는 ../scripts/build-program.sh) → target/deploy/no_free_rider.so
// 실행: cargo test -p no_free_rider --test scenario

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
        assert!(std::path::Path::new(so).exists(), "SBF 빌드가 없습니다. 먼저 `anchor build`를 실행하세요: {so}");
        let mut svm = LiteSVM::new();
        svm.add_program_from_file(addr(&program_id()), so).unwrap();
        Self { svm }
    }

    fn user(&mut self) -> Keypair {
        let k = Keypair::new();
        self.svm.airdrop(&k.pubkey(), 10 * SOL).unwrap();
        k
    }

    /// 성공하면 Ok, 실패하면 Err(에러 문자열)
    fn send(&mut self, signer: &Keypair, data: Vec<u8>, metas: Vec<anchor_lang::prelude::AccountMeta>) -> Result<(), String> {
        let ix = Instruction {
            program_id: addr(&program_id()),
            accounts: metas
                .into_iter()
                .map(|m| AccountMeta { pubkey: addr(&m.pubkey), is_signer: m.is_signer, is_writable: m.is_writable })
                .collect(),
            data,
        };
        // 같은 내용의 트랜잭션을 다시 보내도 중복 처리로 막히지 않게 blockhash를 바꾼다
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
    let msg = r.expect_err("실패해야 하는 트랜잭션이 성공했습니다");
    assert!(msg.contains(&format!("Custom({code})")), "기대한 에러 {code}가 아닙니다: {msg}");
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

#[test]
fn deposit_approve_refund_takeover_settle() {
    let mut env = Env::new();
    let [a, b, c, d] = [env.user(), env.user(), env.user(), env.user()];
    let (ak, bk, ck, dk) = (pk(&a.pubkey()), pk(&b.pubkey()), pk(&c.pubkey()), pk(&d.pubkey()));
    let now = env.now();
    let project = project_pda(&ak, 1);

    // 1. 생성 + 팀장 입금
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

    // 2. 팀원 참여 + 입금 (중복 참여 거부)
    for who in [&b, &c, &d] {
        let metas = no_free_rider::accounts::JoinProject { member: pk(&who.pubkey()), project, system_program: system_program() }.to_account_metas(None);
        env.send(who, no_free_rider::instruction::JoinProject {}.data(), metas).unwrap();
    }
    let metas = no_free_rider::accounts::JoinProject { member: bk, project, system_program: system_program() }.to_account_metas(None);
    expect_err(env.send(&b, no_free_rider::instruction::JoinProject {}.data(), metas), NfrError::AlreadyMember);

    // 3. 멤버 확정: 팀장만
    let lock = |who: &Keypair| (no_free_rider::instruction::LockMembers {}.data(), no_free_rider::accounts::LockMembers { leader: pk(&who.pubkey()), project }.to_account_metas(None));
    let (dt, mt) = lock(&b);
    expect_err(env.send(&b, dt, mt), NfrError::NotLeader);
    let (dt, mt) = lock(&a);
    env.send(&a, dt, mt).unwrap();
    let p = env.project(&project);
    assert_eq!(p.status, ProjectStatus::Agreement);
    assert_eq!(p.pool, 4 * DEPOSIT);

    // 4. 태스크 4개 × 25점 (담당 A, B, C, D)
    let tasks: Vec<Pk> = (0..4).map(|i| task_pda(&project, i)).collect();
    for (i, who) in [ak, bk, ck, dk].iter().enumerate() {
        let data = no_free_rider::instruction::CreateTask { assignee: *who, points: 25, content_hash: [i as u8; 32] }.data();
        let metas = no_free_rider::accounts::CreateTask { author: ak, project, task: tasks[i], system_program: system_program() }.to_account_metas(None);
        env.send(&a, data, metas).unwrap();
    }

    // 5. 합의서 제안·서명 (다른 해시 거부) → 전원 서명 시 Active
    let hash = [9u8; 32];
    member_call(&mut env, &a, project, no_free_rider::instruction::ProposeAgreement { agreement_hash: hash }.data()).unwrap();
    expect_err(member_call(&mut env, &b, project, no_free_rider::instruction::SignAgreement { agreement_hash: [8; 32] }.data()), NfrError::AgreementHashMismatch);
    for who in [&a, &b, &c, &d] {
        member_call(&mut env, who, project, no_free_rider::instruction::SignAgreement { agreement_hash: hash }.data()).unwrap();
    }
    assert_eq!(env.project(&project).status, ProjectStatus::Active);

    // 합의 후에는 금전 규칙(담당자·포인트) 변경 불가
    let data = no_free_rider::instruction::UpdateTask { assignee: ak, points: 100, content_hash: [0; 32] }.data();
    let metas = no_free_rider::accounts::UpdateTask { author: ak, project, task: tasks[1] }.to_account_metas(None);
    expect_err(env.send(&a, data, metas), NfrError::InvalidStatus);

    // 6. B 제출 → 셀프 승인 거부, 중복 승인 거부, 다른 지갑으로 환급 거부 → 2/3(2명) 승인 시 B에게 1 SOL 환급
    submit(&mut env, &b, project, tasks[1]).unwrap();
    expect_err(review(&mut env, &b, project, tasks[1], bk, true), NfrError::SelfReview);
    review(&mut env, &a, project, tasks[1], bk, true).unwrap();
    expect_err(review(&mut env, &a, project, tasks[1], bk, true), NfrError::AlreadyVoted);
    expect_err(review(&mut env, &c, project, tasks[1], ck, true), NfrError::AccountMismatch);
    let before = env.balance(&b.pubkey());
    review(&mut env, &c, project, tasks[1], bk, true).unwrap();
    assert_eq!(env.balance(&b.pubkey()) - before, DEPOSIT, "25점 = 풀 4 SOL × 25%");
    assert_eq!(env.task(&tasks[1]).status, TaskStatus::Done);
    // 이미 완료된 태스크는 다시 승인·환급되지 않는다
    expect_err(review(&mut env, &d, project, tasks[1], bk, true), NfrError::InvalidTaskStatus);

    // A, C도 완료 (D는 아무것도 하지 않음)
    for (who, t, k, reviewers) in [(&a, tasks[0], ak, [&b, &c]), (&c, tasks[2], ck, [&a, &b])] {
        submit(&mut env, who, project, t).unwrap();
        for r in reviewers {
            review(&mut env, r, project, t, k, true).unwrap();
        }
    }

    // 7. 마감 → 정리 기간. B가 D의 태스크를 인수하지만 끝내지 못한다
    let metas_err = clock_call(&mut env, &a, project, no_free_rider::instruction::EndWorkPeriod {}.data());
    expect_err(metas_err, NfrError::DeadlineNotReached);
    env.warp(1_001);
    clock_call(&mut env, &a, project, no_free_rider::instruction::EndWorkPeriod {}.data()).unwrap();
    let metas = no_free_rider::accounts::TakeOverTask { member: bk, project, task: tasks[3] }.to_account_metas(None);
    env.send(&b, no_free_rider::instruction::TakeOverTask {}.data(), metas).unwrap();
    let t3 = env.task(&tasks[3]);
    assert_eq!((t3.assignee, t3.original_assignee), (bk, Some(dk)));

    // 8. 정리 종료 → 정산: 남은 1 SOL을 완료자 A, B, C가 나눈다 (마지막 수령자가 나머지)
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
        // 지갑 증가분 = 정산금 − 본인이 낸 tx 수수료(서명 1개 = 5000 lamports)
        let share = env.project(&project).members[i].settlement;
        assert_eq!(env.balance(&who.pubkey()) - before, share - 5_000);
        received += share;
    }
    expect_err(claim(&mut env, &a, project), NfrError::AlreadyClaimed);
    assert_eq!(received, DEPOSIT, "정산금 합계 = 남은 풀 (나머지 포함)");

    // 9. 금고: 지급 총액 = 예치 총액, rent-exempt 최소액만 남는다
    let p = env.project(&project);
    assert_eq!(p.paid_out, p.pool);
    let vault = env.svm.get_account(&addr(&project)).unwrap();
    assert_eq!(vault.lamports, env.svm.minimum_balance_for_rent_exemption(vault.data.len()));
}
