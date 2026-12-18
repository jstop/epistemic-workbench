// One non-exportable Ed25519 key per browser profile and review room.
// No study code, author identity or external wallet is used as a signing key.
import * as api from "./api.js";

const bytes = new TextEncoder();
const hex = buffer => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, "0")).join("");

async function stored(room, pair) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("episteme-peer-keys", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("signers");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("signers", pair ? "readwrite" : "readonly");
      const store = transaction.objectStore("signers");
      const request = pair ? store.add(pair, room) : store.get(room);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function signer(room, create = false) {
  let pair = await stored(room);
  if (!pair && create) {
    pair = await crypto.subtle.generateKey("Ed25519", false, ["sign", "verify"]);
    await stored(room, pair);
  }
  if (!pair) return null;
  const key = hex(await crypto.subtle.exportKey("raw", pair.publicKey));
  async function sign(head, action) {
    const message = JSON.stringify({ purpose: "epist-peer/v1", room, key, head, action });
    const signature = hex(await crypto.subtle.sign("Ed25519", pair.privateKey, bytes.encode(message)));
    return { message, signature };
  }
  return {
    async join(code) {
      const info = await api.peerInfo();
      if (info.room !== room) throw new Error("Review room changed. Reload to continue.");
      const invite = hex(await crypto.subtle.digest("SHA-256", bytes.encode(code)));
      return api.signReview({ ...await sign(info.head, { type: "join", invite }), code });
    },
    async submit(head, action) {
      return api.signReview(await sign(head, action));
    },
    async read(head, seq = null, type = "read") {
      const { nonce } = await api.readNonce();
      return api.readReview({ ...await sign(head, { type, nonce, seq }), nonce });
    },
  };
}
