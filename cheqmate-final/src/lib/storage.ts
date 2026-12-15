import { ReceiptData, SavedBill } from "./types";
import { getGrandTotal } from "./splitMath";

const HISTORY_KEY = "cheqmate_saved_bills_v1";

export function loadSavedBills(): SavedBill[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveBillToHistory(
  receipt: ReceiptData,
  people: string[],
  myShare?: number
): SavedBill {
  const existing = loadSavedBills();
  const id = receipt.id || `bill-${Date.now()}`;
  const createdAt = receipt.createdAt || new Date().toISOString();
  const grandTotal = getGrandTotal(receipt);

  const entry: SavedBill = {
    id,
    createdAt,
    groupId: receipt.groupId,
    receipt: { ...receipt, id, createdAt },
    people: Array.from(new Set(people)),
    grandTotal,
    myShare: typeof myShare === "number" ? myShare : undefined,
  };

  const filtered = existing.filter((b) => b.id !== id);
  const updated = [entry, ...filtered].slice(0, 100);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
  return entry;
}

export function mergeBillsList(localBills: SavedBill[], cloudBills: SavedBill[]): SavedBill[] {
  const map = new Map<string, SavedBill>();
  for (const b of localBills) map.set(b.id, b);
  for (const b of cloudBills) map.set(b.id, b);
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function deleteSavedBill(id: string): SavedBill[] {
  const updated = loadSavedBills().filter((b) => b.id !== id);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

/**
 * Encodes a receipt into a shareable URL hash (#bill=...) so friends can open
 * a read-only link immediately, even before Supabase cloud sync is enabled.
 */
export function encodeShareableBillUrl(receipt: ReceiptData, people: string[]): string {
  if (typeof window === "undefined") return "";
  const payload = JSON.stringify({ receipt, people });
  const bytes = new TextEncoder().encode(payload);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  const encoded = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${window.location.origin}${window.location.pathname}#bill=${encoded}`;
}

export function decodeShareableBillFromHash(): { receipt: ReceiptData; people: string[] } | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash;
  if (!hash.startsWith("#bill=")) return null;
  try {
    const b64 = hash.slice(6).replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (parsed?.receipt && Array.isArray(parsed.receipt.items)) {
      return {
        receipt: parsed.receipt as ReceiptData,
        people: Array.isArray(parsed.people) ? parsed.people : [],
      };
    }
    return null;
  } catch {
    return null;
  }
}
