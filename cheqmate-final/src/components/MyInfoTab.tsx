"use client";

import { useEffect, useMemo, useState } from "react";
import {
  User,
  LogIn,
  LogOut,
  AtSign,
  ShieldCheck,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Bell,
  ExternalLink,
  Phone,
  Copy,
} from "lucide-react";
import { Language, SavedBill } from "@/lib/types";
import { LocalProfile } from "@/lib/groupsStorage";
import { SocialData } from "@/lib/socialApi";
import {
  buildInstaPayUrl,
  buildTargetedReminderText,
  buildWhatsAppDirectUrl,
  calculateSplit,
  ContactPaymentLookup,
  findContactPayment,
  formatInstaPayDisplay,
  formatMoney,
  normalizeEgyptianWhatsApp,
  normalizeInstaPayInput,
} from "@/lib/splitMath";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import HistoryView from "@/components/HistoryView";

interface MyInfoTabProps {
  lang: Language;
  userEmail: string | null;
  profile: LocalProfile;
  social: SocialData | null;
  savedBills: SavedBill[];
  currentUserNames: string[];
  paymentLookup: Record<string, ContactPaymentLookup>;
  onSaveProfile: (p: LocalProfile) => void;
  onSaveContactPhone?: (name: string, phone: string) => void;
  onClaimUsername: (username: string) => Promise<{ ok: boolean; error?: string }>;
  onMarkTransferPaid: (billId: string, debtorName: string) => void;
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
  currentUserNames,
  paymentLookup,
  onSaveProfile,
  onSaveContactPhone,
  onClaimUsername,
  onMarkTransferPaid,
  onOpenAuth,
  onSignOut,
  onOpenBill,
  onDeleteBill,
}: MyInfoTabProps) {
  const [usernameInput, setUsernameInput] = useState(social?.profile?.username || "");
  const [usernameMsg, setUsernameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [draft, setDraft] = useState<LocalProfile>(profile);
  const [profileSaved, setProfileSaved] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);
  const [phonePromptKey, setPhonePromptKey] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState("");

  useEffect(() => {
    setDraft(profile);
  }, [profile.fullName, profile.instapayHandle, profile.vodafoneCash, profile.whatsappPhone]);

  // Compute live "People Who Owe Me" & "People I Owe" across ALL saved & shared group bills
  const { owedToMe, iOwe, totalOwedToMe, totalIOwe } = useMemo(() => {
    const meSet = new Set(currentUserNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
    const owedList: Array<{
      bill: SavedBill;
      billId: string;
      title: string;
      groupName: string;
      dateLabel: string;
      itemsSummary: string;
      currency: string;
      person: string;
      payer: string;
      amount: number;
    }> = [];
    const oweList: Array<{
      bill: SavedBill;
      billId: string;
      title: string;
      groupName: string;
      dateLabel: string;
      itemsSummary: string;
      currency: string;
      person: string;
      debtor: string;
      amount: number;
    }> = [];

    if (meSet.size > 0) {
      for (const bill of savedBills) {
        const sp = calculateSplit(bill.receipt, bill.people);
        const title =
          bill.receipt.restaurantName.trim() ||
          (lang === "ar" ? "فاتورة خروجة" : "Outing Receipt");
        const groupName = bill.receipt.groupName?.trim() || "";
        const dateLabel = new Date(bill.createdAt).toLocaleDateString(
          lang === "ar" ? "ar-EG" : "en-GB",
          { day: "numeric", month: "short", year: "numeric" }
        );

        for (const tr of sp.transfers) {
          if (tr.isPaid || tr.amount <= 0) continue;
          const fromLc = tr.from.trim().toLowerCase();
          const toLc = tr.to.trim().toLowerCase();
          const debtorSummary = sp.people.find((p) => p.name === tr.from);
          const itemsSummary = debtorSummary
            ? debtorSummary.items.map((it) => it.itemName).filter(Boolean).slice(0, 4).join("، ")
            : "";

          if (meSet.has(toLc) && !meSet.has(fromLc)) {
            owedList.push({
              bill,
              billId: bill.id,
              title,
              groupName,
              dateLabel,
              itemsSummary,
              currency: bill.receipt.currency || "EGP",
              person: tr.from,
              payer: tr.to,
              amount: tr.amount,
            });
          } else if (meSet.has(fromLc) && !meSet.has(toLc)) {
            oweList.push({
              bill,
              billId: bill.id,
              title,
              groupName,
              dateLabel,
              itemsSummary,
              currency: bill.receipt.currency || "EGP",
              person: tr.to,
              debtor: tr.from,
              amount: tr.amount,
            });
          }
        }
      }
    }

    return {
      owedToMe: owedList,
      iOwe: oweList,
      totalOwedToMe: owedList.reduce((s, x) => s + x.amount, 0),
      totalIOwe: oweList.reduce((s, x) => s + x.amount, 0),
    };
  }, [savedBills, currentUserNames, lang]);

  const copyPhone = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedPhone(num);
      setTimeout(() => setCopiedPhone(null), 1800);
    } catch {
      // ignore
    }
  };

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
            value={draft.fullName}
            onChange={(e) => setDraft((prev) => ({ ...prev, fullName: e.target.value }))}
            placeholder={lang === "ar" ? "اسمك الحقيقي (بيظهر لصحابك)" : "Real Name (shown to friends)"}
            className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
          <input
            type="tel"
            value={draft.whatsappPhone || ""}
            onChange={(e) => setDraft((prev) => ({ ...prev, whatsappPhone: e.target.value }))}
            placeholder={lang === "ar" ? "رقم الواتساب (010...)" : "WhatsApp Number (010...)"}
            className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 font-mono text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={draft.instapayHandle}
            onChange={(e) => setDraft((prev) => ({ ...prev, instapayHandle: e.target.value }))}
            placeholder={
              lang === "ar"
                ? "رابط InstaPay (ipn.eg/S/...) أو name@instapay"
                : "InstaPay Link (ipn.eg/S/...) or name@instapay"
            }
            className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={draft.vodafoneCash}
            onChange={(e) => setDraft((prev) => ({ ...prev, vodafoneCash: e.target.value }))}
            placeholder={lang === "ar" ? "فودافون كاش (010...)" : "Vodafone Cash (010...)"}
            className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 font-mono text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#78716C]">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            {lang === "ar"
              ? "للتحويل المباشر على إنستاباي: الصق رابطك من (إنستاباي ← مشاركة الرابط ipn.eg/S/...)"
              : "For 1-tap InstaPay transfer: paste your link from InstaPay → Share Link (ipn.eg/S/...)"}
          </span>
          <button
            type="button"
            onClick={() => {
              const cleaned = {
                ...draft,
                instapayHandle: normalizeInstaPayInput(draft.instapayHandle),
              };
              setDraft(cleaned);
              onSaveProfile(cleaned);
              setProfileSaved(true);
              setTimeout(() => setProfileSaved(false), 1800);
            }}
            className="rounded-xl bg-[#E85D04] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#D45303] shrink-0 ms-2 shadow-sm"
          >
            {profileSaved ? (lang === "ar" ? "تم الحفظ ✓" : "Saved ✓") : lang === "ar" ? "حفظ" : "Save"}
          </button>
        </div>
      </div>

      {/* Live Personal Balances: People Who Owe Me & People I Owe */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3.5 shadow-sm">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">
            <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-800">
              <ArrowDownLeft className="h-3.5 w-3.5" />
              {lang === "ar" ? "ليا عند الناس" : "Owed to Me"}
            </div>
            <p className="mt-1 font-mono text-base font-bold text-emerald-700">
              {formatMoney(totalOwedToMe, "EGP")}
            </p>
          </div>
          <div className="rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] p-3">
            <div className="flex items-center gap-1 text-[11px] font-bold text-[#9A3412]">
              <ArrowUpRight className="h-3.5 w-3.5" />
              {lang === "ar" ? "عليا للناس" : "I Owe"}
            </div>
            <p className="mt-1 font-mono text-base font-bold text-[#E85D04]">
              {formatMoney(totalIOwe, "EGP")}
            </p>
          </div>
        </div>

        {/* People Who Owe Me */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800">
            {lang === "ar"
              ? `ناس عليهم ليا فلوس (${owedToMe.length})`
              : `People Who Owe Me (${owedToMe.length})`}
          </h3>
          {owedToMe.length === 0 ? (
            <p className="text-xs text-[#A8A29E]">
              {lang === "ar" ? "محدش عليه ليك فلوس دلوقتي ✓" : "Nobody owes you money right now ✓"}
            </p>
          ) : (
            owedToMe.map((item) => {
              const debInfo = findContactPayment(item.person, paymentLookup);
              const remMsg = buildTargetedReminderText({
                fromName: item.person,
                toName: item.payer,
                amount: item.amount,
                currency: item.currency,
                title: item.title,
                payerInstapay: profile.instapayHandle || social?.profile?.instapay_handle || "",
                payerVodafone: profile.vodafoneCash || social?.profile?.vodafone_cash || "",
                lang,
              });
              const remUrl = buildWhatsAppDirectUrl(debInfo?.whatsappPhone, remMsg);

              return (
                <div
                  key={`${item.billId}-${item.person}`}
                  className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-[#1C1917] truncate">{item.person}</p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#57534E]">
                        <span className="font-semibold">🧾 {item.title}</span>
                        {item.groupName && (
                          <span className="rounded-full bg-[#FFEDD5] px-2 py-0.5 text-[10px] font-bold text-[#9A3412]">
                            {item.groupName}
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-[#78716C]">📅 {item.dateLabel}</span>
                      </div>
                      {item.itemsSummary && (
                        <p className="text-[11px] text-[#78716C] truncate">{item.itemsSummary}</p>
                      )}
                    </div>
                    <span className="font-mono text-sm font-bold text-emerald-700 shrink-0">
                      +{formatMoney(item.amount, item.currency)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onMarkTransferPaid(item.billId, item.person)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                      {lang === "ar" ? "استلمت الفلوس ✓" : "They Paid Me ✓"}
                    </button>
                    {normalizeEgyptianWhatsApp(debInfo?.whatsappPhone || "").length >= 10 ? (
                      <a
                        href={remUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border border-[#25D366]/50 bg-white px-2.5 py-1 text-[11px] font-bold text-[#128C7E] hover:bg-[#25D366]/10"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5 text-[#25D366]" />
                        {lang === "ar" ? "تذكير واتساب" : "Remind"}
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const k = `${item.billId}-${item.person}`;
                          setPhonePromptKey(phonePromptKey === k ? null : k);
                          setPhoneDraft("");
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#25D366]/50 bg-white px-2.5 py-1 text-[11px] font-bold text-[#128C7E] hover:bg-[#25D366]/10"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5 text-[#25D366]" />
                        {lang === "ar" ? "تذكير واتساب" : "Remind"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenBill(item.bill)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E7DFD3] bg-white px-2.5 py-1 text-[11px] font-bold text-[#57534E] hover:text-[#1C1917]"
                    >
                      {lang === "ar" ? "عرض الفاتورة" : "View Receipt"}
                    </button>
                  </div>
                  {phonePromptKey === `${item.billId}-${item.person}` && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (normalizeEgyptianWhatsApp(phoneDraft).length < 10) return;
                        onSaveContactPhone?.(item.person, phoneDraft.trim());
                        setPhonePromptKey(null);
                        setPhoneDraft("");
                        window.open(
                          buildWhatsAppDirectUrl(phoneDraft.trim(), remMsg),
                          "_blank",
                          "noopener,noreferrer"
                        );
                      }}
                      className="flex items-center gap-1.5 pt-1"
                    >
                      <input
                        type="tel"
                        required
                        value={phoneDraft}
                        onChange={(e) => setPhoneDraft(e.target.value)}
                        placeholder={
                          lang === "ar"
                            ? `رقم واتساب ${item.person} (010...)`
                            : `${item.person}'s WhatsApp # (010...)`
                        }
                        className="flex-1 rounded-xl border border-emerald-300 bg-white px-2.5 py-1.5 font-mono text-xs text-[#1C1917] focus:border-emerald-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                      >
                        {lang === "ar" ? "ابعت مباشر" : "Send Direct"}
                      </button>
                    </form>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* People I Owe Money To */}
        <div className="space-y-2 border-t border-dashed border-[#E7DFD3] pt-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#9A3412]">
            {lang === "ar"
              ? `ناس ليهم عندي فلوس (${iOwe.length})`
              : `People I Owe (${iOwe.length})`}
          </h3>
          {iOwe.length === 0 ? (
            <p className="text-xs text-[#A8A29E]">
              {lang === "ar" ? "معليكش فلوس لحد دلوقتي ✓" : "You don't owe anyone money right now ✓"}
            </p>
          ) : (
            iOwe.map((item) => {
              const recInfo = findContactPayment(item.person, paymentLookup);
              const ipUrl = recInfo?.instapay ? buildInstaPayUrl(recInfo.instapay) : "";
              return (
                <div
                  key={`${item.billId}-${item.person}`}
                  className="rounded-2xl border border-[#FDBA74] bg-[#FFF7ED]/70 p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-[#1C1917] truncate">{item.person}</p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#57534E]">
                        <span className="font-semibold">🧾 {item.title}</span>
                        {item.groupName && (
                          <span className="rounded-full bg-[#FFEDD5] px-2 py-0.5 text-[10px] font-bold text-[#9A3412]">
                            {item.groupName}
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-[#78716C]">📅 {item.dateLabel}</span>
                      </div>
                      {item.itemsSummary && (
                        <p className="text-[11px] text-[#78716C] truncate">{item.itemsSummary}</p>
                      )}
                    </div>
                    <span className="font-mono text-sm font-bold text-[#E85D04] shrink-0">
                      -{formatMoney(item.amount, item.currency)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ipUrl ? (
                      <a
                        href={ipUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D45303]"
                      >
                        ⚡ InstaPay
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : recInfo?.instapay ? (
                      <button
                        type="button"
                        onClick={() => copyPhone(formatInstaPayDisplay(recInfo.instapay!))}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D45303]"
                      >
                        ⚡ {formatInstaPayDisplay(recInfo.instapay)}
                        {copiedPhone === formatInstaPayDisplay(recInfo.instapay) ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    ) : null}
                    {recInfo?.vodafoneCash && (
                      <button
                        type="button"
                        onClick={() => copyPhone(recInfo.vodafoneCash!)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#E7DFD3] bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-[#1C1917]"
                      >
                        <Phone className="h-3 w-3 text-[#E85D04]" />
                        {recInfo.vodafoneCash}
                        {copiedPhone === recInfo.vodafoneCash ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3 text-[#78716C]" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenBill(item.bill)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E7DFD3] bg-white px-2.5 py-1 text-[11px] font-bold text-[#57534E] hover:text-[#1C1917]"
                    >
                      {lang === "ar" ? "عرض الفاتورة" : "View Receipt"}
                    </button>
                  </div>
                </div>
              );
            })
          )}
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
