import { getSupabaseClient } from "./supabase";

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
