// PDA derivation. Matches INTERFACE.md "PDA". Owner: C

import { PublicKey } from "@solana/web3.js";

import { PROGRAM_ID } from "./config";

const programId = () => new PublicKey(PROGRAM_ID);
const encoder = new TextEncoder();

function u64le(value: bigint): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, value, true);
  return bytes;
}

function u32le(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
}

/** ["project", leader, project_id (u64 LE)] */
export function projectPda(leader: PublicKey, projectId: bigint): PublicKey {
  return PublicKey.findProgramAddressSync([encoder.encode("project"), leader.toBytes(), u64le(projectId)], programId())[0];
}

/** ["task", project, index (u32 LE)] */
export function taskPda(project: PublicKey, index: number): PublicKey {
  return PublicKey.findProgramAddressSync([encoder.encode("task"), project.toBytes(), u32le(index)], programId())[0];
}
