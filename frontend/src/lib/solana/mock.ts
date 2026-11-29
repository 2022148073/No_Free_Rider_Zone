// NfrzApi placeholder used when NEXT_PUBLIC_USE_MOCK=true. Owner: C
// Guest-mode screens use the @/lib/app store; this stub only satisfies the NfrzApi type.
// useNfrz().api returns it when NEXT_PUBLIC_USE_MOCK=true.

import { unimplementedApi } from "./program";
import type { NfrzApi } from "./types";

export function createMockApi(wallet: string | null): NfrzApi {
  void wallet;
  return unimplementedApi("This API is not available with sample data. Use the @/lib/app store.");
}
