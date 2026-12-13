"use client";

import { useState } from "react";
import { Users, Check, Play, Link2, Trash2 } from "lucide-react";
import { Language } from "@/lib/types";
import { SavedGroup } from "@/lib/groupsStorage";
import { SocialData } from "@/lib/socialApi";

interface GroupsTabProps {
  lang: Language;
  userEmail: string | null;
  groups: SavedGroup[];
  social: SocialData | null;
  onCreateSharedGroup: (name: string, extraMembers: string[], friendUserIds: string[]) => Promise<void>;
  onAddLocalGroup: (name: string, members: string[]) => void;
  onDeleteLocalGroup: (id: string) => void;
  onStartBillWithGroup: (group: SavedGroup) => void;
}

export default function GroupsTab({
  lang,
  userEmail,
  groups,
  social,
  onCreateSharedGroup,
  onAddLocalGroup,
  onDeleteLocalGroup,
  onStartBillWithGroup,
}: GroupsTabProps) {
  const [groupName, setGroupName] = useState("");
  const [groupMembersInput, setGroupMembersInput] = useState("");
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  const toggleFriendInGroup = (uid: string) => {
    setSelectedFriendIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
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
      onAddLocalGroup(groupName.trim(), extraMembers);
    }
    setGroupName("");
    setGroupMembersInput("");
    setSelectedFriendIds([]);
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
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#E85D04]" />
          <h2 className="text-sm font-bold text-[#1C1917]">
            {lang === "ar"
              ? `الجروبات (${displayedGroups.length})`
              : `My Groups (${displayedGroups.length})`}
          </h2>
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
              placeholder={lang === "ar" ? "أسماء الأعضاء بفاصلة" : "Members: Ahmed, Tamer, Mohamed, Youssef"}
              className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
          </div>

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
            className="w-full rounded-xl bg-[#1C1917] py-2.5 text-xs font-bold text-white hover:bg-[#292524] disabled:opacity-40 transition"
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
                    onClick={() => onDeleteLocalGroup(g.id)}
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
