"use client";

import { useEffect, useState } from "react";
import { User, LogIn, LogOut, AtSign, ShieldCheck } from "lucide-react";
import { Language, SavedBill } from "@/lib/types";
import { LocalProfile } from "@/lib/groupsStorage";
import { SocialData } from "@/lib/socialApi";
import HistoryView from "@/components/HistoryView";

interface MyInfoTabProps {
  lang: Language;
  userEmail: string | null;
  profile: LocalProfile;
  social: SocialData | null;
  savedBills: SavedBill[];
  onSaveProfile: (p: LocalProfile) => void;
  onClaimUsername: (username: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onOpenBill: (bill: SavedBill) => void;
  onDeleteBill: (id: string) => void;
}

export default function MyInfoTab({
  lang,
  userEmail,
  profile,
  social,
  savedBills,
  onSaveProfile,
  onClaimUsername,
  onOpenAuth,
  onSignOut,
  onOpenBill,
  onDeleteBill,
}: MyInfoTabProps) {
  const [usernameInput, setUsernameInput] = useState(social?.profile?.username || "");
  const [usernameMsg, setUsernameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    if (social?.profile?.username) {
      setUsernameInput(social.profile.username);
    }
  }, [social?.profile?.username]);

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) return;
    setUsernameMsg(null);
    const res = await onClaimUsername(usernameInput.trim());
    if (res.ok) {
      setUsernameMsg({
        ok: true,
        text: lang === "ar" ? "تم حفظ اسم المستخدم ✓" : "Username saved ✓",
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

  return (
    <div className="space-y-5 pb-16">
      {/* My Info & Payment Profile Card */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFEDD5] text-[#E85D04]">
              <User className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1C1917]">
                {profile.fullName || (lang === "ar" ? "بياناتي" : "My Info")}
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

        {userEmail && (
          <form onSubmit={handleSaveUsername} className="space-y-1.5 pt-1">
            <label className="text-[11px] font-bold text-[#78716C]">
              {lang === "ar"
                ? "اسم المستخدم الفريد (عشان صحابك يضيفوك)"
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <input
            type="text"
            value={profile.fullName}
            onChange={(e) => onSaveProfile({ ...profile, fullName: e.target.value })}
            placeholder={lang === "ar" ? "اسمك الحقيقي (بيظهر لصحابك)" : "Real Name (shown to friends)"}
            className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
          <input
            type="tel"
            value={profile.whatsappPhone || ""}
            onChange={(e) => onSaveProfile({ ...profile, whatsappPhone: e.target.value })}
            placeholder={lang === "ar" ? "رقم الواتساب (010...)" : "WhatsApp Number (010...)"}
            className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 font-mono text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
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
            placeholder={lang === "ar" ? "فودافون كاش (010...)" : "Vodafone Cash (010...)"}
            className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 font-mono text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#78716C]">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            {lang === "ar"
              ? "صحابك هيشوفوا InstaPay وفودافون كاش بتوعك عشان يحولولك"
              : "Friends see your InstaPay & Vodafone Cash to pay you directly"}
          </span>
          <button
            type="button"
            onClick={() => {
              onSaveProfile(profile);
              setProfileSaved(true);
              setTimeout(() => setProfileSaved(false), 1500);
            }}
            className="font-bold text-[#E85D04] shrink-0 ms-2"
          >
            {profileSaved ? (lang === "ar" ? "تم الحفظ ✓" : "Saved ✓") : lang === "ar" ? "حفظ" : "Save"}
          </button>
        </div>
      </div>

      {/* Embedded Expense History & Analytics */}
      <HistoryView
        lang={lang}
        bills={savedBills}
        onOpenBill={onOpenBill}
        onDeleteBill={onDeleteBill}
      />
    </div>
  );
}
