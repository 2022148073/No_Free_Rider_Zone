// S1 실제 지갑 연결 흐름. 확장 프로그램 없이 검증하려고 Wallet Standard 규약대로 가짜 지갑("E2E Wallet")을 페이지에 등록한다.
// wallet-adapter 입장에서는 Phantom 같은 실제 지갑과 같은 경로(모달 → 선택 → standard:connect)로 연결된다.
import { PublicKey } from "@solana/web3.js";
import { expect, test, type Page } from "@playwright/test";

const KEY_BYTES = Array.from({ length: 32 }, (_, i) => i + 1);
const ADDRESS = new PublicKey(Uint8Array.from(KEY_BYTES)).toBase58();
const SHORT = `${ADDRESS.slice(0, 4)}...${ADDRESS.slice(-3)}`;

/** Wallet Standard 지갑 등록. reject=true면 연결 요청을 거절한다 */
async function installFakeWallet(page: Page, reject = false) {
  await page.addInitScript(
    ({ bytes, address, reject }) => {
      type Listener = (props: { accounts: unknown[] }) => void;
      const listeners = new Set<Listener>();
      const account = {
        address,
        publicKey: new Uint8Array(bytes),
        chains: ["solana:devnet", "solana:testnet", "solana:mainnet", "solana:localnet"],
        features: ["solana:signTransaction"],
      };
      let accounts: (typeof account)[] = [];
      const emit = () => listeners.forEach((l) => l({ accounts }));
      const wallet = {
        version: "1.0.0",
        name: "E2E Wallet",
        icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnLz4=",
        chains: account.chains,
        get accounts() {
          return accounts;
        },
        features: {
          "standard:connect": {
            version: "1.0.0",
            connect: async () => {
              if (reject) throw new Error("User rejected the request.");
              accounts = [account];
              emit();
              return { accounts };
            },
          },
          "standard:disconnect": {
            version: "1.0.0",
            disconnect: async () => {
              accounts = [];
              emit();
            },
          },
          "standard:events": {
            version: "1.0.0",
            on: (_event: string, listener: Listener) => {
              listeners.add(listener);
              return () => listeners.delete(listener);
            },
          },
          "solana:signTransaction": {
            version: "1.0.0",
            supportedTransactionVersions: ["legacy", 0],
            signTransaction: async (...inputs: { transaction: Uint8Array }[]) => inputs.map((i) => ({ signedTransaction: i.transaction })),
          },
        },
      };
      // 테스트에서 "지갑 앱 쪽에서 연결 끊기"를 흉내 내기 위한 핸들
      (window as unknown as { __e2eWallet: { disconnect: () => Promise<void> } }).__e2eWallet = {
        disconnect: () => wallet.features["standard:disconnect"].disconnect(),
      };
      const callback = ({ register }: { register: (w: unknown) => void }) => register(wallet);
      window.addEventListener("wallet-standard:app-ready", (e) => callback((e as CustomEvent).detail));
      window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: callback }));
    },
    { bytes: KEY_BYTES, address: ADDRESS, reject },
  );
}

async function freshStart(page: Page) {
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
}

async function connectFromS1(page: Page) {
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: /E2E Wallet/ }).click();
}

const sidebar = (page: Page) => page.getByRole("complementary").first();

test("connects a Solana wallet from S1 and starts the session with its address", async ({ page }) => {
  await installFakeWallet(page);
  await freshStart(page);
  await connectFromS1(page);
  await expect(page).toHaveURL(/\/projects$/, { timeout: 30_000 });
  await expect(sidebar(page).getByText("Connected · E2E Wallet")).toBeVisible();
  await expect(sidebar(page).getByText(SHORT)).toBeVisible();
  await expect(page.getByRole("banner").getByText(SHORT)).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(window.localStorage.getItem("nfrz-demo-state") ?? "{}").wallet);
  expect(stored).toBe(ADDRESS);
});

test("reconnects automatically after a reload", async ({ page }) => {
  await installFakeWallet(page);
  await freshStart(page);
  await connectFromS1(page);
  await expect(page).toHaveURL(/\/projects$/, { timeout: 30_000 });
  await page.reload();
  await expect(page).toHaveURL(/\/projects$/, { timeout: 30_000 });
  await expect(sidebar(page).getByText("Connected · E2E Wallet")).toBeVisible();
});

test("a rejected connection stays on S1 and shows a message", async ({ page }) => {
  await installFakeWallet(page, true);
  await freshStart(page);
  await connectFromS1(page);
  await expect(page.getByText("Wallet connection was cancelled.")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test("disconnect from the sidebar menu returns to S1", async ({ page }) => {
  await installFakeWallet(page);
  await freshStart(page);
  await connectFromS1(page);
  await expect(page).toHaveURL(/\/projects$/, { timeout: 30_000 });
  await sidebar(page).getByRole("button", { name: /Connected · E2E Wallet/ }).click();
  await sidebar(page).getByRole("button", { name: "Disconnect" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
});

test("disconnecting inside the wallet ends the session", async ({ page }) => {
  await installFakeWallet(page);
  await freshStart(page);
  await connectFromS1(page);
  await expect(page).toHaveURL(/\/projects$/, { timeout: 30_000 });
  await page.evaluate(() => (window as unknown as { __e2eWallet: { disconnect: () => Promise<void> } }).__e2eWallet.disconnect());
  await expect(page).toHaveURL(/\/$/);
});

test("the demo wallet works without any wallet installed", async ({ page }) => {
  await freshStart(page);
  await page.getByRole("button", { name: "Explore with a demo wallet" }).click();
  await expect(page).toHaveURL(/\/projects$/, { timeout: 30_000 });
  await expect(sidebar(page).getByText("Demo wallet")).toBeVisible();
});
