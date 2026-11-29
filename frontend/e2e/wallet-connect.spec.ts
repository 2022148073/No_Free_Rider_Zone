// S1 real wallet connection flow. To test without an extension, a fake wallet ("E2E Wallet") is registered on the page per the Wallet Standard.
// To wallet-adapter it connects through the same path as a real wallet like Phantom (modal → select → standard:connect).
import { PublicKey } from "@solana/web3.js";
import { expect, test, type Page } from "@playwright/test";

const KEY_BYTES = Array.from({ length: 32 }, (_, i) => i + 1);
const ADDRESS = new PublicKey(Uint8Array.from(KEY_BYTES)).toBase58();
const SHORT = `${ADDRESS.slice(0, 4)}...${ADDRESS.slice(-3)}`;

/** Registers a Wallet Standard wallet. reject=true rejects connection requests */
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
        // Optional in the Wallet Standard. Checks whether it is used as the default display name
        label: "E2E Account",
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
      // Handle used to simulate "disconnecting from the wallet app" in tests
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

/** Display name prompt for a wallet connecting for the first time */
async function setDisplayName(page: Page, name: string) {
  const dialog = page.getByRole("dialog", { name: "What should your team call you?" });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await dialog.getByLabel("Display name").fill(name);
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog).toBeHidden();
}

const sidebar = (page: Page) => page.getByRole("complementary").first();

test("connects a Solana wallet from S1 and starts the session with its address", async ({ page }) => {
  await installFakeWallet(page);
  await freshStart(page);
  await connectFromS1(page);
  await expect(page).toHaveURL(/\/projects$/, { timeout: 30_000 });
  await setDisplayName(page, "Cheolwoo");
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
  await setDisplayName(page, "Cheolwoo");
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
  await setDisplayName(page, "Cheolwoo");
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
  await setDisplayName(page, "Cheolwoo");
  await page.evaluate(() => (window as unknown as { __e2eWallet: { disconnect: () => Promise<void> } }).__e2eWallet.disconnect());
  await expect(page).toHaveURL(/\/$/);
});

test("the demo wallet works without any wallet installed", async ({ page }) => {
  await freshStart(page);
  await page.getByRole("button", { name: "Explore without a wallet" }).click();
  await expect(page).toHaveURL(/\/projects$/, { timeout: 30_000 });
  await expect(sidebar(page).getByText("Guest")).toBeVisible();
});

test("a new wallet is asked for a name, prefilled from the wallet account label", async ({ page }) => {
  await installFakeWallet(page);
  await freshStart(page);
  await connectFromS1(page);
  const dialog = page.getByRole("dialog", { name: "What should your team call you?" });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByLabel("Display name")).toHaveValue("E2E Account");
  await dialog.getByLabel("Display name").fill("");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Enter a name your teammates will recognize.");
  await dialog.getByLabel("Display name").fill("Cheolwoo");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("session-name")).toHaveText("Cheolwoo");
  await expect(page.getByRole("banner").getByText("Cheolwoo")).toBeVisible();
});

test("a wallet that already has a name is not asked again", async ({ page }) => {
  await installFakeWallet(page);
  await freshStart(page);
  await connectFromS1(page);
  await setDisplayName(page, "Cheolwoo");
  await sidebar(page).getByRole("button", { name: /Connected · E2E Wallet/ }).click();
  await sidebar(page).getByRole("button", { name: "Disconnect" }).click();
  await expect(page).toHaveURL(/\/$/);
  await connectFromS1(page);
  await expect(page).toHaveURL(/\/projects$/, { timeout: 30_000 });
  await expect(page.getByTestId("session-name")).toHaveText("Cheolwoo");
  await expect(page.getByRole("dialog", { name: "What should your team call you?" })).toHaveCount(0);
});
