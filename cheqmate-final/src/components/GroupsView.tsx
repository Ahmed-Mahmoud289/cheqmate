"use client";

import { useState } from "react";
import {
  User,
  Users,
  UserPlus,
  Trash2,
  Link2,
  Check,
  Play,
  LogIn,
  LogOut,
  ShieldCheck,
  Bell,
  X,
  AtSign,
  ExternalLink,
  Clock,
} from "lucide-react";
import { Language } from "@/lib/types";
import { LocalProfile, SavedFriend, SavedGroup } from "@/lib/groupsStorage";
import { SocialData } from "@/lib/socialApi";
import { buildInstaPayUrl } from "@/lib/splitMath";

interface GroupsViewProps {
  lang: Language;
  userEmail: string | null;
  profile: LocalProfile;
  friends: SavedFriend[];
  groups: SavedGroup[];
  social: SocialData | null;
  onSaveProfile: (p: LocalProfile) => void;
  onClaimUsername: (username: string) => Promise<{ ok: boolean; error?: string }>;
  onSendFriendRequest: (username: string) => Promise<{ ok: boolean; targetName?: string; error?: string }>;
  onRespondFriendRequest: (requestId: string, accept: boolean) => Promise<void>;
  onCreateSharedGroup: (name: string, extraMembers: string[], friendUserIds: string[]) => Promise<void>;
  onAddFriend: (f: Omit<SavedFriend, "id">) => void;
  onDeleteFriend: (id: string) => void;
  onAddGroup: (name: string, members: string[]) => void;
  onDeleteGroup: (id: string) => void;
  onStartBillWithGroup: (group: SavedGroup) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

export default function GroupsView({
  lang,
  userEmail,
  profile,
  friends,
  groups,
  social,
  onSaveProfile,
  onClaimUsername,
  onSendFriendRequest,
  onRespondFriendRequest,
  onCreateSharedGroup,
  onAddFriend,
  onDeleteFriend,
  onAddGroup,
  onDeleteGroup,
  onStartBillWithGroup,
  onOpenAuth,
  onSignOut,
}: GroupsViewProps) {
  const [usernameInput, setUsernameInput] = useState(social?.profile?.username || "");
  const [usernameMsg, setUsernameMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [reqUsername, setReqUsername] = useState("");
  const [reqMsg, setReqMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [friendName, setFriendName] = useState("");
  const [friendInstapay, setFriendInstapay] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupMembersInput, setGroupMembersInput] = useState("");
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) return;
    setUsernameMsg(null);
    const res = await onClaimUsername(usernameInput.trim());
    if (res.ok) {
      setUsernameMsg({
        ok: true,
        text: lang === "ar" ? "تم حفظ اسم المستخدم بنجاح ✓" : "Username saved ✓",
      });
    } else if (res.error === "USERNAME_TAKEN") {
      setUsernameMsg({
        ok: false,
        text:
          lang === "ar"
            ? "الاسم ده مستخدم بالفعل — اختار اسم تاني."
            : "This name is taken — please choose another name.",
      });
    } else {
      setUsernameMsg({ ok: false, text: res.error || "Could not save username." });
    }
  };

  const handleSendReq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqUsername.trim()) return;
    setReqMsg(null);
    const res = await onSendFriendRequest(reqUsername.trim());
    if (res.ok) {
      setReqMsg({
        ok: true,
        text:
          lang === "ar"
            ? `تم إرسال طلب صداقة لـ @${res.targetName}!`
            : `Friend request sent to @${res.targetName}!`,
      });
      setReqUsername("");
    } else if (res.error === "USER_NOT_FOUND") {
      setReqMsg({
        ok: false,
        text: lang === "ar" ? "مفيش مستخدم بالاسم ده." : "No user found with that username.",
      });
    } else if (res.error === "CANNOT_ADD_SELF") {
      setReqMsg({
        ok: false,
        text: lang === "ar" ? "مينفعش تضيف نفسك!" : "You cannot add yourself!",
      });
    } else if (res.error === "ALREADY_EXISTS") {
      setReqMsg({
        ok: false,
        text:
          lang === "ar"
            ? "أنتوا أصدقاء بالفعل أو في طلب صداقة معلق."
            : "Already friends or a request is already pending.",
      });
    } else {
      setReqMsg({ ok: false, text: res.error || "Could not send request." });
    }
  };

  const handleCreateFriend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim()) return;
    onAddFriend({
      name: friendName.trim(),
      instapay: friendInstapay.trim() || undefined,
    });
    setFriendName("");
    setFriendInstapay("");
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    const extraMembers = groupMembersInput
      .split(/[,،]+/)
      .map((m) => m.trim())
      .filter(Boolean);

    if (userEmail && social) {
      await onCreateSharedGroup(groupName.trim(), extraMembers, selectedFriendIds);
    } else {
      onAddGroup(groupName.trim(), extraMembers);
    }
    setGroupName("");
    setGroupMembersInput("");
    setSelectedFriendIds([]);
  };

  const toggleFriendInGroup = (uid: string) => {
    setSelectedFriendIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const copyInviteLink = async (group: SavedGroup) => {
    const url = `${window.location.origin}/?joinGroup=${encodeURIComponent(group.name)}&members=${encodeURIComponent(group.members.join(","))}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(group.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  const incoming = social?.incomingRequests || [];
  const outgoing = social?.outgoingRequests || [];
  const mutualFriends = social?.mutualFriends || [];
  const displayedGroups: SavedGroup[] =
    userEmail && social
      ? social.sharedGroups.map((g) => ({
          id: g.id,
          name: g.name,
          members: g.members,
          inviteCode: g.inviteCode,
        }))
      : groups;

  return (
    <div className="space-y-4 pb-16">
      {/* Incoming Friend Requests Notification Banner */}
      {incoming.length > 0 && (
        <div className="rounded-3xl border-2 border-[#E85D04] bg-[#FFF7ED] p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#E85D04]" />
            <h3 className="text-sm font-bold text-[#9A3412]">
              {lang === "ar"
                ? `طلبات صداقة جديدة (${incoming.length})`
                : `Incoming Friend Requests (${incoming.length})`}
            </h3>
          </div>
          <div className="space-y-2">
            {incoming.map((req) => (
              <div
                key={req.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-[#FDBA74] bg-white p-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#1C1917] truncate">
                    {req.senderUsername ? `@${req.senderUsername}` : req.senderName}
                  </p>
                  <p className="text-[11px] text-[#78716C]">
                    {lang === "ar" ? "بعتلك طلب صداقة" : "sent you a friend request"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRespondFriendRequest(req.id, true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {lang === "ar" ? "قبول" : "Accept"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRespondFriendRequest(req.id, false)}
                    className="rounded-xl border border-[#E7DFD3] p-1.5 text-[#78716C] hover:text-rose-600"
                    aria-label="Decline"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* User Profile & Unique Username Card */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFEDD5] text-[#E85D04]">
              <User className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1C1917]">
                {profile.fullName || (lang === "ar" ? "ملفك الشخصي" : "Your Profile")}
                {social?.profile?.username && (
                  <span className="ms-1.5 font-mono text-xs text-[#E85D04]">
                    @{social.profile.username}
                  </span>
                )}
              </h2>
              <p className="text-xs text-[#78716C]">
                {userEmail || (lang === "ar" ? "وضع الضيف (محفوظ محلياً)" : "Guest Mode (saved locally)")}
              </p>
            </div>
          </div>

          {userEmail ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E7DFD3] px-3 py-1.5 text-xs font-bold text-[#57534E] hover:bg-[#F7F2EA]"
            >
              <LogOut className="h-3.5 w-3.5" />
              {lang === "ar" ? "خروج" : "Sign Out"}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#D45303]"
            >
              <LogIn className="h-3.5 w-3.5" />
              {lang === "ar" ? "تسجيل الدخول" : "Sign In"}
            </button>
          )}
        </div>

        {/* Claim / Edit Unique Username (when signed in) */}
        {userEmail && (
          <form onSubmit={handleSaveUsername} className="space-y-1.5 pt-1">
            <label className="text-[11px] font-bold text-[#78716C]">
              {lang === "ar"
                ? "اسم المستخدم الفريد بتاعك (عشان صحابك يضيفوك)"
                : "Your Unique Username (so friends can add you)"}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <AtSign className="h-3.5 w-3.5 text-[#78716C] absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="e.g. ahmed_99"
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 ps-8 pe-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#292524]"
              >
                {lang === "ar" ? "تأكيد" : "Set"}
              </button>
            </div>
            {usernameMsg && (
              <p className={`text-xs font-semibold ${usernameMsg.ok ? "text-emerald-700" : "text-rose-600"}`}>
                {usernameMsg.text}
              </p>
            )}
          </form>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          <input
            type="text"
            value={profile.fullName}
            onChange={(e) => onSaveProfile({ ...profile, fullName: e.target.value })}
            placeholder={lang === "ar" ? "اسمك" : "Your Name"}
            className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={profile.instapayHandle}
            onChange={(e) => onSaveProfile({ ...profile, instapayHandle: e.target.value })}
            placeholder="name@instapay"
            className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={profile.vodafoneCash}
            onChange={(e) => onSaveProfile({ ...profile, vodafoneCash: e.target.value })}
            placeholder={lang === "ar" ? "فودافون كاش" : "Vodafone Cash"}
            className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 font-mono text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#78716C]">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            {lang === "ar" ? "بيتملي تلقائياً في فواتيرك الجديدة" : "Auto-fills into your new bills"}
          </span>
          <button
            type="button"
            onClick={() => {
              onSaveProfile(profile);
              setProfileSaved(true);
              setTimeout(() => setProfileSaved(false), 1500);
            }}
            className="font-bold text-[#E85D04]"
          >
            {profileSaved ? (lang === "ar" ? "تم الحفظ ✓" : "Saved ✓") : lang === "ar" ? "حفظ" : "Save"}
          </button>
        </div>
      </div>

      {/* Mutual Friends & Friend Requests Card */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-[#E85D04]" />
          <h3 className="text-sm font-bold text-[#1C1917]">
            {userEmail
              ? lang === "ar"
                ? `الأصدقاء (${mutualFriends.length})`
                : `Friends (${mutualFriends.length})`
              : lang === "ar"
                ? `الأصدقاء المحفوظين (${friends.length})`
                : `Saved Friends (${friends.length})`}
          </h3>
        </div>

        {userEmail ? (
          <>
            <form onSubmit={handleSendReq} className="flex gap-2">
              <div className="relative flex-1">
                <AtSign className="h-3.5 w-3.5 text-[#78716C] absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={reqUsername}
                  onChange={(e) => setReqUsername(e.target.value)}
                  placeholder={
                    lang === "ar" ? "اكتب اسم مستخدم صاحبك لإرسال طلب صداقة" : "Type friend's username to send request"
                  }
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 ps-8 pe-3 py-2 text-xs text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!reqUsername.trim()}
                className="rounded-xl bg-[#E85D04] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#D45303] disabled:opacity-40"
              >
                {lang === "ar" ? "إرسال طلب" : "Add"}
              </button>
            </form>

            {reqMsg && (
              <p className={`text-xs font-semibold ${reqMsg.ok ? "text-emerald-700" : "text-rose-600"}`}>
                {reqMsg.text}
              </p>
            )}

            {/* Accepted Mutual Friends */}
            {mutualFriends.length > 0 && (
              <div className="space-y-1.5">
                {mutualFriends.map((f) => {
                  const ipUrl = f.instapay ? buildInstaPayUrl(f.instapay) : "";
                  return (
                    <div
                      key={f.userId}
                      className="flex items-center justify-between rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-[#1C1917]">{f.name}</span>
                        {f.username && (
                          <span className="ms-1.5 font-mono text-[#78716C]">@{f.username}</span>
                        )}
                      </div>
                      {ipUrl && (
                        <a
                          href={ipUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#FFEDD5] px-2.5 py-1 text-[11px] font-bold text-[#9A3412] hover:bg-[#FED7AA]"
                        >
                          ⚡ InstaPay
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Outgoing Pending Requests */}
            {outgoing.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {outgoing.map((o) => (
                  <span
                    key={o.id}
                    className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#D6CBB9] bg-[#F7F2EA] px-2.5 py-1 text-[11px] text-[#78716C]"
                  >
                    <Clock className="h-3 w-3" />
                    @{o.receiverUsername || o.receiverName} ({lang === "ar" ? "معلق" : "Pending"})
                  </span>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <form onSubmit={handleCreateFriend} className="flex gap-2">
              <input
                type="text"
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                placeholder={lang === "ar" ? "اسم صاحبك" : "Friend's name"}
                className="flex-1 rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
              />
              <input
                type="text"
                value={friendInstapay}
                onChange={(e) => setFriendInstapay(e.target.value)}
                placeholder="InstaPay (opt)"
                className="w-32 rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-2.5 py-2 text-xs text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={!friendName.trim()}
                className="rounded-xl bg-[#1C1917] px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                +
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {friends.map((f) => {
                const ipUrl = f.instapay ? buildInstaPayUrl(f.instapay) : "";
                return (
                  <span
                    key={f.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEDD5] px-3 py-1 text-xs font-bold text-[#9A3412]"
                  >
                    {f.name}
                    {ipUrl && (
                      <a
                        href={ipUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline text-[#E85D04]"
                        title="Pay via InstaPay"
                      >
                        ⚡
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteFriend(f.id)}
                      className="text-[#9A3412]/70 hover:text-rose-600"
                      aria-label="Remove friend"
                    >
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Shared Groups Card */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#E85D04]" />
          <h3 className="text-sm font-bold text-[#1C1917]">
            {lang === "ar"
              ? `الجروبات المشتركة (${displayedGroups.length})`
              : `Shared Groups (${displayedGroups.length})`}
          </h3>
        </div>

        <form onSubmit={handleCreateGroup} className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder={lang === "ar" ? "اسم الجروب (مثلاً: شلة الجامعة)" : "Group name (e.g. Friday Crew)"}
              className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={groupMembersInput}
              onChange={(e) => setGroupMembersInput(e.target.value)}
              placeholder={lang === "ar" ? "أسماء إضافية بفاصلة (اختياري)" : "Extra guest names (optional)"}
              className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Pick mutual friends so the group appears in BOTH accounts! */}
          {userEmail && mutualFriends.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-semibold text-[#78716C]">
                {lang === "ar"
                  ? "اختار أصدقاء للجروب (هيظهر عندهم تلقائياً):"
                  : "Tap friends to include (group appears in their account too):"}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {mutualFriends.map((f) => {
                  const active = selectedFriendIds.includes(f.userId);
                  return (
                    <button
                      key={f.userId}
                      type="button"
                      onClick={() => toggleFriendInGroup(f.userId)}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition ${
                        active
                          ? "bg-[#E85D04] text-white"
                          : "border border-[#E7DFD3] bg-[#F7F2EA] text-[#57534E]"
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      {f.username ? `@${f.username}` : f.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={!groupName.trim()}
            className="w-full rounded-xl bg-[#1C1917] py-2 text-xs font-bold text-white hover:bg-[#292524] disabled:opacity-40 transition"
          >
            {lang === "ar" ? "+ إنشاء جروب جديد" : "+ Create Group"}
          </button>
        </form>

        <div className="space-y-2">
          {displayedGroups.map((g) => (
            <div
              key={g.id}
              className="rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-3 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#1C1917] truncate">{g.name}</p>
                <p className="text-xs text-[#78716C] truncate">
                  {g.members.length > 0 ? g.members.join(", ") : lang === "ar" ? "بدون أعضاء" : "No members"}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onStartBillWithGroup(g)}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#D45303]"
                >
                  <Play className="h-3 w-3 fill-current" />
                  {lang === "ar" ? "ابدأ" : "Split"}
                </button>
                <button
                  type="button"
                  onClick={() => copyInviteLink(g)}
                  className="rounded-xl border border-[#E7DFD3] bg-white p-1.5 text-[#57534E] hover:text-[#E85D04]"
                  title="Copy Invite Link"
                >
                  {copiedId === g.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                </button>
                {!userEmail && (
                  <button
                    type="button"
                    onClick={() => onDeleteGroup(g.id)}
                    className="rounded-xl border border-[#E7DFD3] bg-white p-1.5 text-[#78716C] hover:text-rose-600"
                    title="Delete Group"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
