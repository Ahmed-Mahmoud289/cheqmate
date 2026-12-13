import { getSupabaseClient } from "./supabase";
import { SavedBill } from "./types";

export interface IncomingFriendRequest {
  id: string;
  senderId: string;
  senderName: string;
  senderUsername: string | null;
  createdAt: string;
}

export interface OutgoingFriendRequest {
  id: string;
  receiverName: string;
  receiverUsername: string | null;
  createdAt: string;
}

export interface MutualFriend {
  userId: string;
  name: string;
  username: string | null;
  instapay?: string | null;
  vodafoneCash?: string | null;
  whatsappPhone?: string | null;
}

export interface CloudGroup {
  id: string;
  name: string;
  inviteCode: string;
  createdBy: string;
  members: string[];
}

export interface SocialData {
  profile: {
    id: string;
    full_name: string;
    username: string | null;
    instapay_handle: string | null;
    vodafone_cash: string | null;
    whatsapp_phone?: string | null;
  } | null;
  incomingRequests: IncomingFriendRequest[];
  outgoingRequests: OutgoingFriendRequest[];
  mutualFriends: MutualFriend[];
  sharedGroups: CloudGroup[];
}

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return true;
  const clean = username.trim().toLowerCase();
  if (clean.length < 3) return false;
  const { data, error } = await supabase.rpc("is_username_available", { p_username: clean });
  if (error) return true;
  return Boolean(data);
}

export async function setMyUsername(
  username: string
): Promise<{ ok: boolean; username?: string; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { data, error } = await supabase.rpc("set_my_username", { p_username: username });
  if (error) return { ok: false, error: error.message };
  return data as { ok: boolean; username?: string; error?: string };
}

export async function sendFriendRequest(
  targetUsername: string
): Promise<{ ok: boolean; targetName?: string; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { data, error } = await supabase.rpc("send_friend_request", {
    p_target_username: targetUsername,
  });
  if (error) return { ok: false, error: error.message };
  return data as { ok: boolean; targetName?: string; error?: string };
}

export async function respondFriendRequest(
  requestId: string,
  accept: boolean
): Promise<{ ok: boolean; status?: string; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { data, error } = await supabase.rpc("respond_friend_request", {
    p_request_id: requestId,
    p_accept: accept,
  });
  if (error) return { ok: false, error: error.message };
  return data as { ok: boolean; status?: string; error?: string };
}

export async function fetchSocialData(): Promise<SocialData | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("get_my_social_data");
  if (error || !data) return null;
  return data as SocialData;
}

export async function createSharedGroup(
  name: string,
  extraMemberNames: string[],
  friendUserIds: string[]
): Promise<{ ok: boolean; groupId?: string; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { data, error } = await supabase.rpc("create_shared_group", {
    p_name: name,
    p_member_names: extraMemberNames,
    p_friend_user_ids: friendUserIds,
  });
  if (error) return { ok: false, error: error.message };
  return data as { ok: boolean; groupId?: string; error?: string };
}

// ============================================================================
// Phase 3: Cloud-Synced Saved Bills & Multi-Bill Group Ledger (Supabase)
// Lightweight ~1-2 KB JSON rows (no images) for instant cross-device sync
// ============================================================================
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchCloudBills(): Promise<SavedBill[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("saved_bills")
    .select("id, group_id, grand_total, my_share, people, receipt_json, created_at")
    .order("created_at", { ascending: false })
    .limit(150);

  if (error || !Array.isArray(data)) return [];
  return data
    .filter((row) => row.receipt_json && Array.isArray(row.receipt_json.items))
    .map((row) => ({
      id: String(row.id),
      createdAt: String(row.created_at),
      groupId: row.group_id ? String(row.group_id) : undefined,
      grandTotal: Number(row.grand_total) || 0,
      myShare: Number(row.my_share) || 0,
      people: Array.isArray(row.people) ? row.people : [],
      receipt: {
        ...row.receipt_json,
        id: String(row.id),
        groupId: row.group_id ? String(row.group_id) : row.receipt_json.groupId,
      },
    }));
}

export async function upsertCloudBill(bill: SavedBill): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const validGroupId =
    bill.groupId && UUID_RE.test(bill.groupId)
      ? bill.groupId
      : bill.receipt.groupId && UUID_RE.test(bill.receipt.groupId)
        ? bill.receipt.groupId
        : null;

  const { error } = await supabase.from("saved_bills").upsert(
    {
      id: bill.id,
      owner_id: user.id,
      group_id: validGroupId,
      group_name: (bill.receipt.groupName || "").slice(0, 100),
      restaurant_name: (bill.receipt.restaurantName || "Dinner Split").slice(0, 120),
      grand_total: Number(bill.grandTotal) || 0,
      my_share: Number(bill.myShare) || 0,
      people: bill.people,
      receipt_json: bill.receipt,
      created_at: bill.createdAt,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  return !error;
}

export async function deleteCloudBill(billId: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  const { error } = await supabase.from("saved_bills").delete().eq("id", billId);
  return !error;
}
