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
} from "lucide-react";
import { Language } from "@/lib/types";
import { LocalProfile, SavedFriend, SavedGroup } from "@/lib/groupsStorage";

interface GroupsViewProps {
  lang: Language;
  userEmail: string | null;
  profile: LocalProfile;
  friends: SavedFriend[];
  groups: SavedGroup[];
  onSaveProfile: (p: LocalProfile) => void;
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
  onSaveProfile,
  onAddFriend,
  onDeleteFriend,
  onAddGroup,
  onDeleteGroup,
  onStartBillWithGroup,
  onOpenAuth,
  onSignOut,
}: GroupsViewProps) {
  const [friendName, setFriendName] = useState("");
  const [friendInstapay, setFriendInstapay] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupMembersInput, setGroupMembersInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);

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

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    const members = groupMembersInput
      .split(/[,،]+/)
      .map((m) => m.trim())
      .filter(Boolean);
    onAddGroup(groupName.trim(), members);
    setGroupName("");
    setGroupMembersInput("");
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

  return (
    <div className="space-y-4 pb-16">
      {/* User Profile & Account Card */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFEDD5] text-[#E85D04]">
              <User className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1C1917]">
                {profile.fullName || (lang === "ar" ? "ملفك الشخصي" : "Your Profile")}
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

      {/* Saved Groups with Invite Links */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#E85D04]" />
          <h3 className="text-sm font-bold text-[#1C1917]">
            {lang === "ar" ? `الجروبات المحفوظة (${groups.length})` : `Saved Groups (${groups.length})`}
          </h3>
        </div>

        <form onSubmit={handleCreateGroup} className="space-y-2">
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
              placeholder={lang === "ar" ? "الأعضاء بفاصلة: أحمد، سارة، عمر" : "Members: Ahmed, Sara, Omar"}
              className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!groupName.trim()}
            className="w-full rounded-xl bg-[#1C1917] py-2 text-xs font-bold text-white hover:bg-[#292524] disabled:opacity-40 transition"
          >
            {lang === "ar" ? "+ إنشاء جروب جديد" : "+ Create Group"}
          </button>
        </form>

        <div className="space-y-2">
          {groups.map((g) => (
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
                  title="Start Bill"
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
                <button
                  type="button"
                  onClick={() => onDeleteGroup(g.id)}
                  className="rounded-xl border border-[#E7DFD3] bg-white p-1.5 text-[#78716C] hover:text-rose-600"
                  title="Delete Group"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Saved Friends / Contacts */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-[#E85D04]" />
          <h3 className="text-sm font-bold text-[#1C1917]">
            {lang === "ar" ? `الأصدقاء المحفوظين (${friends.length})` : `Saved Friends (${friends.length})`}
          </h3>
        </div>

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
          {friends.map((f) => (
            <span
              key={f.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEDD5] px-3 py-1 text-xs font-bold text-[#9A3412]"
            >
              {f.name}
              <button
                type="button"
                onClick={() => onDeleteFriend(f.id)}
                className="text-[#9A3412]/70 hover:text-rose-600"
                aria-label="Remove friend"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
