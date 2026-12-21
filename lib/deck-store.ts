import { sanitizeDecks, type Deck } from "@/lib/decks";

// Deck persistence (KYO-03). Decks live only in the
// operator's browser, in IndexedDB — slide images outgrow
// key-value web storage. Nothing is ever sent to a server
// for storage. Tabs stay in sync through a BroadcastChannel
// nudge: after any write, other tabs re-read the database
// (the decks' equivalent of the cards' storage event).
//
// Where IndexedDB is unavailable (older embedded browsers,
// some test environments), the store falls back to memory
// for the session: the product still works, the decks simply
// do not survive a reload. The fallback is a capability
// degradation, never a silent data promise.

const DB_NAME = "genba-honyaku";
const DB_VERSION = 1;
const STORE_NAME = "decks";
const CHANNEL_NAME = "genba-honyaku-decks-v1";

let memoryFallback: Deck[] | null = null;
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  dbPromise ??= new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      resolve(null);
    };
  });
  return dbPromise;
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("IndexedDB request failed"));
    };
  });
}

export async function loadAllDecks(): Promise<Deck[]> {
  const db = await openDatabase();
  if (db === null) {
    return memoryFallback ?? [];
  }
  try {
    const tx = db.transaction(STORE_NAME, "readonly");
    const all = await idbRequest(
      tx.objectStore(STORE_NAME).getAll() as IDBRequest<unknown[]>,
    );
    return sanitizeDecks(all);
  } catch {
    return memoryFallback ?? [];
  }
}

export async function saveAllDecks(decks: Deck[]): Promise<boolean> {
  memoryFallback = decks;
  const db = await openDatabase();
  if (db === null) {
    return false;
  }
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    await idbRequest(store.clear());
    for (const deck of decks) {
      store.put(deck);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error("IndexedDB transaction failed"));
      };
    });
    return true;
  } catch {
    return false;
  }
}

// Session delete (GC-04): every deck goes, in every tab.
export async function clearAllDecks(): Promise<void> {
  memoryFallback = [];
  const db = await openDatabase();
  if (db !== null) {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      await idbRequest(tx.objectStore(STORE_NAME).clear());
    } catch {
      // The in-memory copy is already cleared; a failed
      // database clear surfaces on the next load's sanitize.
    }
  }
  notifyDecksChanged();
}

// Cross-tab sync: a change in one tab nudges the others to
// re-read. The channel carries no deck data itself.
export function notifyDecksChanged(): void {
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ type: "decks-changed" });
    channel.close();
  } catch {
    // BroadcastChannel unsupported: tabs simply do not sync
    // live; each tab still has its own consistent copy.
  }
}

export function subscribeDecksChanged(onChange: () => void): () => void {
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = () => {
      onChange();
    };
  } catch {
    channel = null;
  }
  return () => {
    channel?.close();
  };
}
