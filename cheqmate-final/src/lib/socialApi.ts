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

export async function saveMyCloudProfile(p: {
  fullName: string;
  instapayHandle: string;
  vodafoneCash: string;
  whatsappPhone?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { data, error } = await supabase.rpc("save_my_profile", {
    p_full_name: p.fullName || "",
    p_instapay: p.instapayHandle || "",
    p_vodafone: p.vodafoneCash || "",
    p_whatsapp: p.whatsappPhone || "",
  });
  if (error) return { ok: false, error: error.message };
  return (data as { ok: boolean; error?: string }) || { ok: true };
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
// Phase 3: Cloud-Synced Saved Bills, Group Ledger & Saved Contacts (Supabase)
// Uses SECURITY DEFINER RPCs so EVERY group member sees EVERY bill cleanly!
// ============================================================================
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchCloudBills(): Promise<SavedBill[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("get_my_bills");
  if (error || !Array.isArray(data)) return [];
  return data
    .filter((row: { receipt?: { items?: unknown[] } }) => row.receipt && Array.isArray(row.receipt.items))
    .map(
      (row: {
        id: string;
        groupId?: string | null;
        grandTotal?: number;
        myShare?: number;
        people?: string[];
        receipt: SavedBill["receipt"];
        createdAt: string;
      }) => ({
        id: String(row.id),
        createdAt: String(row.createdAt),
        groupId: row.groupId ? String(row.groupId) : undefined,
        grandTotal: Number(row.grandTotal) || 0,
        myShare: Number(row.myShare) || 0,
        people: Array.isArray(row.people) ? row.people : [],
        receipt: {
          ...row.receipt,
          id: String(row.id),
          groupId: row.groupId ? String(row.groupId) : row.receipt.groupId,
        },
      })
    );
}

export async function upsertCloudBill(bill: SavedBill): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  const validGroupId =
    bill.groupId && UUID_RE.test(bill.groupId)
      ? bill.groupId
      : bill.receipt.groupId && UUID_RE.test(bill.receipt.groupId)
        ? bill.receipt.groupId
        : null;

  const { data, error } = await supabase.rpc("save_cloud_bill", {
    p_id: bill.id,
    p_group_id: validGroupId,
    p_group_name: (bill.receipt.groupName || "").slice(0, 100),
    p_restaurant_name: (bill.receipt.restaurantName || "Dinner Split").slice(0, 120),
    p_grand_total: Number(bill.grandTotal) || 0,
    p_my_share: Number(bill.myShare) || 0,
    p_people: bill.people,
    p_receipt_json: bill.receipt,
    p_created_at: bill.createdAt,
  });
  return !error && Boolean((data as { ok?: boolean } | null)?.ok);
}

export async function deleteCloudBill(billId: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;
  const { error } = await supabase.rpc("delete_cloud_bill", { p_id: billId });
  return !error;
}

export interface CloudSavedContact {
  id: string;
  name: string;
  phone?: string;
  instapay?: string;
}

export async function fetchCloudContacts(): Promise<CloudSavedContact[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("friends")
    .select("id, display_name, phone, instapay_handle")
    .order("created_at", { ascending: false });
  if (error || !Array.isArray(data)) return [];
  return data.map((row) => ({
    id: String(row.id),
    name: String(row.display_name || ""),
    phone: row.phone ? String(row.phone) : undefined,
    instapay: row.instapay_handle ? String(row.instapay_handle) : undefined,
  }));
}

export async function upsertCloudContact(contact: {
  name: string;
  phone?: string;
  instapay?: string;
}): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("friends")
    .insert({
      owner_id: user.id,
      display_name: contact.name.trim().slice(0, 60),
      phone: contact.phone?.trim().slice(0, 30) || null,
      instapay_handle: contact.instapay?.trim().slice(0, 80) || null,
    })
    .select("id")
    .single();
  if (error || !data) return null;
  return String(data.id);
}

export async function deleteCloudContact(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || !UUID_RE.test(id)) return;
  await supabase.from("friends").delete().eq("id", id);
}
