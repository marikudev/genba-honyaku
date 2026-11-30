"use client";

import { useCallback, useEffect, useState } from "react";

import {
  clearAllDecks,
  loadAllDecks,
  notifyDecksChanged,
  saveAllDecks,
  subscribeDecksChanged,
} from "@/lib/deck-store";
import type { Deck } from "@/lib/decks";

// Deck state for 教育 (KYO-03): the decks load from the
// browser database once on mount; every mutation commits the
// whole list through the store and nudges other tabs, which
// re-read and follow. The commit path mirrors useCards —
// one writer function, storage errors surfaced, never hidden.
export function useDecks() {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);

  const reload = useCallback(async () => {
    const loaded = await loadAllDecks();
    setDecks(loaded);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await reload();
      if (!cancelled) {
        setReady(true);
      }
    })();
    const unsubscribe = subscribeDecksChanged(() => {
      void reload();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [reload]);

  // The single commit path: update memory, persist, and let
  // other tabs know. A failed persist keeps the in-memory
  // state (the operator's work is not thrown away) and raises
  // the storage error flag.
  const commit = useCallback((next: Deck[]) => {
    setDecks(next);
    void saveAllDecks(next).then((persisted) => {
      if (!persisted) {
        setStorageError(true);
      }
    });
    notifyDecksChanged();
  }, []);

  const replaceAll = useCallback(
    (next: Deck[]) => {
      commit(next);
    },
    [commit],
  );

  // Session-delete support (GC-04): forget every deck here
  // and in the database, in every tab.
  const reset = useCallback(() => {
    setDecks([]);
    void clearAllDecks();
  }, []);

  return { decks, ready, storageError, replaceAll, reset };
}
