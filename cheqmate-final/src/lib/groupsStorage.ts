import { getSupabaseClient } from "./supabase";
import { ReceiptData } from "./types";
import { getGrandTotal } from "./splitMath";

export interface SavedFriend {
  id: string;
  name: string;
  phone?: string;
  vodafoneCash?: string;
  instapay?: string;
}

export interface SavedGroup {
  id: string;
  name: string;
  members: string[];
  inviteCode: string;
}

export interface LocalProfile {
  fullName: string;
  instapayHandle: string;
  vodafoneCash: string;
  whatsappPhone?: string;
}

const FRIENDS_KEY = "cheqmate_friends_v1";
const GROUPS_KEY = "cheqmate_groups_v1";
const PROFILE_KEY = "cheqmate_profile_v1";

export function loadLocalFriends(): SavedFriend[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(FRIENDS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalFriends(friends: SavedFriend[]) {
  try {
    localStorage.setItem(FRIENDS_KEY, JSON.stringify(friends));
  } catch {
    // ignore
  }
}

export function loadLocalGroups(): SavedGroup[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(GROUPS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalGroups(groups: SavedGroup[]) {
  try {
    localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
  } catch {
    // ignore
  }
}

export function loadLocalProfile(): LocalProfile {
  if (typeof window === "undefined") {
    return { fullName: "", instapayHandle: "", vodafoneCash: "" };
  }
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? JSON.parse(raw) : { fullName: "", instapayHandle: "", vodafoneCash: "" };
  } catch {
    return { fullName: "", instapayHandle: "", vodafoneCash: "" };
  }
}

export function saveLocalProfile(profile: LocalProfile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
}

/**
 * Publishes a bill to Supabase for Real-Time Multi-Phone Collaboration
 * and returns its shareCode for /bill/[shareCode].
 */
export async function publishBillToSupabase(
  receipt: ReceiptData,
  people: string[]
): Promise<{ shareCode: string } | { error: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { error: "Supabase is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL & ANON_KEY." };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Please sign in first to start a live collaborative room." };
  }

  const grandTotal = getGrandTotal(receipt);
  const { data: billRow, error: billErr } = await supabase
    .from("bills")
    .insert({
      created_by: user.id,
      restaurant_name: receipt.restaurantName || "Dinner Split",
      currency: receipt.currency,
      tax: receipt.tax,
      service_charge: receipt.serviceCharge,
      delivery_fee: receipt.deliveryFee || 0,
      tip: receipt.tip,
      discount: receipt.discount,
      fee_distribution: receipt.feeDistribution || "proportional",
      tax_method: receipt.taxMethod || "parallel",
      split_equally: Boolean(receipt.splitBillEqually),
      paid_by_name: receipt.payment?.paidBy || "",
      instapay_handle: receipt.payment?.instapayHandle || "",
      vodafone_cash: receipt.payment?.vodafoneCash || "",
      participants: people,
      paid_status: receipt.payment?.paidStatus || {},
      grand_total: grandTotal,
    })
    .select("id, share_code")
    .single();

  if (billErr || !billRow) {
    return { error: billErr?.message || "Could not create live room." };
  }

  const itemRows = receipt.items.map((item, idx) => ({
    bill_id: billRow.id,
    name: item.name,
    quantity: item.quantity,
    price: item.price,
    split_mode: item.splitMode || "equal",
    assigned_to: item.assignedTo || [],
    percentages: item.percentages || {},
    quantities: item.quantities || {},
    sort_order: idx,
  }));

  if (itemRows.length > 0) {
    const { error: itemsErr } = await supabase.from("bill_items").insert(itemRows);
    if (itemsErr) {
      return { error: itemsErr.message };
    }
  }

  return { shareCode: billRow.share_code };
}
