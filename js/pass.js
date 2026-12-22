// Member pass numbers: 8 hexadecimal digits, counted in order (0x00000001, 0x00000002, ...).
// Every number is saved in the "passes" collection and is never deleted, so a number is never given twice.
import { db } from "./firebase.js";
import { doc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

export function formatMemberNo(n) {
  return n.toString(16).toUpperCase().padStart(8, "0");
}

// Take the next free member pass number inside the caller's transaction.
// The transaction must not do any writes before this call. All reads happen here first.
// Returns the new number, for example "0000000A".
export async function allocateMemberNo(tx, uid) {
  const counterRef = doc(db, "meta", "counter");
  const counterSnap = await tx.get(counterRef);
  let next = (counterSnap.exists() ? counterSnap.data().last : 0) + 1;

  // Skip any number that already has a pass document (for example, after a deleted account).
  for (let i = 0; i < 2000; i++) {
    const code = formatMemberNo(next);
    const passSnap = await tx.get(doc(db, "passes", code));
    if (!passSnap.exists()) {
      tx.set(counterRef, { last: next });
      tx.set(doc(db, "passes", code), { uid, createdAt: serverTimestamp() });
      return code;
    }
    next++;
  }

  throw new Error("No free member pass number.");
}
