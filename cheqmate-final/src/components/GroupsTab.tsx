"use client";

import { useMemo, useState } from "react";
import {
  Users,
  Check,
  Play,
  Link2,
  Trash2,
  ArrowLeft,
  Calculator,
  Receipt,
  Plus,
  ExternalLink,
  Phone,
  Copy,
  Bell,
  Share2,
} from "lucide-react";
import { Language, SavedBill } from "@/lib/types";
import { SavedGroup } from "@/lib/groupsStorage";
import { SocialData } from "@/lib/socialApi";
import {
  buildGroupSettlementShareText,
  buildInstaPayUrl,
  buildTargetedReminderText,
  buildWhatsAppDirectUrl,
  calculateGroupLedger,
  calculateSplit,
  ContactPaymentLookup,
  findContactPayment,
  formatInstaPayDisplay,
  formatMoney,
} from "@/lib/splitMath";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";

interface GroupsTabProps {
  lang: Language;
  userEmail: string | null;
  groups: SavedGroup[];
  social: SocialData | null;
  savedBills: SavedBill[];
  paymentLookup: Record<string, ContactPaymentLookup>;
  currentUserNames: string[];
  onCreateSharedGroup: (name: string, extraMembers: string[], friendUserIds: string[]) => Promise<void>;
  onAddLocalGroup: (name: string, members: string[]) => void;
  onDeleteLocalGroup: (id: string) => void;
  onStartBillWithGroup: (group: SavedGroup) => void;
  onQuickAddGroupExpense: (group: SavedGroup, title: string, amount: number, paidBy: string) => void;
  onOpenBill: (bill: SavedBill) => void;
}

export default function GroupsTab({
  lang,
  userEmail,
  groups,
  social,
  savedBills,
  paymentLookup,
  currentUserNames,
  onCreateSharedGroup,
  onAddLocalGroup,
  onDeleteLocalGroup,
  onStartBillWithGroup,
  onQuickAddGroupExpense,
  onOpenBill,
}: GroupsTabProps) {
  const [groupName, setGroupName] = useState("");
  const [groupMembersInput, setGroupMembersInput] = useState("");
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);

  // Active Group Ledger ("Sahel Vibes" Multi-Bill Mode)
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [showSettlement, setShowSettlement] = useState(false);
  const [showQuickForm, setShowQuickForm] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickAmount, setQuickAmount] = useState("");
  const [quickPaidBy, setQuickPaidBy] = useState("");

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

  const activeGroup = useMemo(
    () => displayedGroups.find((g) => g.id === activeGroupId) || null,
    [displayedGroups, activeGroupId]
  );

  const getBillsForGroup = (g: SavedGroup) =>
    savedBills.filter(
      (b) =>
        b.groupId === g.id ||
        b.receipt.groupId === g.id ||
        (b.receipt.groupName &&
          b.receipt.groupName.trim().toLowerCase() === g.name.trim().toLowerCase())
    );

  const activeGroupBills = useMemo(
    () => (activeGroup ? getBillsForGroup(activeGroup) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeGroup, savedBills]
  );

  const activeLedger = useMemo(() => calculateGroupLedger(activeGroupBills), [activeGroupBills]);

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

  const copyPhone = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedPhone(num);
      setTimeout(() => setCopiedPhone(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleSubmitQuickExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    const amt = parseFloat(quickAmount);
    if (!quickTitle.trim() || isNaN(amt) || amt <= 0) return;
    const payer = quickPaidBy || activeGroup.members[0] || "Me";
    onQuickAddGroupExpense(activeGroup, quickTitle.trim(), amt, payer);
    setQuickTitle("");
    setQuickAmount("");
    setShowQuickForm(false);
  };

  // =========================================================================
  // OPEN GROUP LEDGER VIEW ("Sahel Vibes" Multi-Bill + Calculate Expenses)
  // =========================================================================
  if (activeGroup) {
    const normalizedMe = currentUserNames.map((n) => n.trim().toLowerCase()).filter(Boolean);
    const shareGroupMsg = buildGroupSettlementShareText(
      activeGroup.name,
      activeLedger,
      lang,
      paymentLookup
    );

    return (
      <div className="space-y-4 pb-16">
        <button
          type="button"
          onClick={() => {
            setActiveGroupId(null);
            setShowSettlement(false);
            setShowQuickForm(false);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#57534E] hover:text-[#1C1917]"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          {lang === "ar" ? "رجوع لكل الجروبات" : "Back to All Groups"}
        </button>

        {/* Group Header Card */}
        <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1C1917]">{activeGroup.name}</h2>
              <p className="text-xs text-[#78716C] mt-0.5">
                {activeGroup.members.join(", ") || (lang === "ar" ? "بدون أعضاء" : "No members")}
              </p>
            </div>
            <div className="text-end shrink-0">
              <p className="text-[10px] font-semibold uppercase text-[#78716C]">
                {lang === "ar" ? "إجمالي الجروب" : "Group Total"}
              </p>
              <p className="font-mono text-base font-bold text-[#E85D04]">
                {formatMoney(activeLedger.totalTripSpend, activeLedger.currency)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onStartBillWithGroup(activeGroup)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E85D04] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#D45303] shadow-sm"
            >
              <Receipt className="h-3.5 w-3.5" />
              {lang === "ar" ? "+ إضافة فاتورة" : "+ Add Receipt"}
            </button>
            <button
              type="button"
              onClick={() => {
                setQuickPaidBy(activeGroup.members[0] || "");
                setShowQuickForm((v) => !v);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E7DFD3] bg-[#F7F2EA] px-3 py-2.5 text-xs font-bold text-[#1C1917] hover:bg-[#EFE7DB]"
            >
              <Plus className="h-3.5 w-3.5 text-[#E85D04]" />
              {lang === "ar" ? "مصروف سريع" : "Quick Expense"}
            </button>
          </div>

          {showQuickForm && (
            <form
              onSubmit={handleSubmitQuickExpense}
              className="rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-3 space-y-2"
            >
              <p className="text-[11px] font-bold text-[#57534E]">
                {lang === "ar"
                  ? "مصروف سريع بدون فاتورة (مثلاً: بنزين أو شاليه — يتقسم بالتساوي)"
                  : "Quick expense without a receipt (e.g. Gas, Chalet — split equally)"}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder={lang === "ar" ? "البيان (بنزين...)" : "Title (Gas...)"}
                  className="rounded-xl border border-[#E7DFD3] bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#E85D04] focus:outline-none"
                />
                <input
                  type="number"
                  required
                  min="1"
                  step="0.5"
                  value={quickAmount}
                  onChange={(e) => setQuickAmount(e.target.value)}
                  placeholder={lang === "ar" ? "المبلغ (ج.م)" : "Amount (EGP)"}
                  className="rounded-xl border border-[#E7DFD3] bg-white px-3 py-2 font-mono text-xs font-bold text-[#1C1917] focus:border-[#E85D04] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={quickPaidBy}
                  onChange={(e) => setQuickPaidBy(e.target.value)}
                  className="flex-1 rounded-xl border border-[#E7DFD3] bg-white px-3 py-2 text-xs font-bold text-[#1C1917] focus:border-[#E85D04] focus:outline-none"
                >
                  {activeGroup.members.map((m) => (
                    <option key={m} value={m}>
                      {lang === "ar" ? `دفع: ${m}` : `Paid by: ${m}`}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="rounded-xl bg-[#1C1917] px-4 py-2 text-xs font-bold text-white hover:bg-[#292524]"
                >
                  {lang === "ar" ? "حفظ" : "Save"}
                </button>
              </div>
            </form>
          )}

          {/* Calculate All Group Expenses Button */}
          <button
            type="button"
            disabled={activeGroupBills.length === 0}
            onClick={() => setShowSettlement((v) => !v)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1C1917] py-3 text-xs font-bold text-white hover:bg-[#292524] disabled:opacity-40 transition shadow-sm"
          >
            <Calculator className="h-4 w-4 text-[#E85D04]" />
            {showSettlement
              ? lang === "ar"
                ? "إخفاء تصفية الجروب"
                : "Hide Group Settlement"
              : lang === "ar"
                ? `احسب مصاريف الجروب كله (${activeGroupBills.length} فواتير)`
                : `Calculate Group Expenses (${activeGroupBills.length} bills)`}
          </button>
        </div>

        {/* Simplified Group Settlement Panel */}
        {showSettlement && (
          <div className="rounded-3xl border-2 border-[#E85D04] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#1C1917]">
                💸 {lang === "ar" ? "التصفية النهائية للجروب" : "Final Group Settlement"}
              </h3>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareGroupMsg)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-xl bg-[#25D366] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1FB858]"
              >
                <WhatsAppIcon className="h-3.5 w-3.5" />
                {lang === "ar" ? "مشاركة واتساب" : "WhatsApp"}
              </a>
            </div>

            {/* Net Balances (Who is owed vs Who owes) */}
            {activeLedger.netBalances.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeLedger.netBalances.map((nb) => (
                  <span
                    key={nb.name}
                    className={`rounded-xl px-2.5 py-1 text-xs font-bold font-mono ${
                      nb.net > 0
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-amber-50 text-amber-800 border border-amber-200"
                    }`}
                  >
                    {nb.name}: {nb.net > 0 ? "+" : ""}
                    {formatMoney(nb.net, activeLedger.currency)}
                  </span>
                ))}
              </div>
            )}

            {activeLedger.simplifiedTransfers.length === 0 ? (
              <p className="text-xs font-semibold text-emerald-700">
                ✅{" "}
                {lang === "ar"
                  ? "كل الحسابات في الجروب متصفّية بالكامل!"
                  : "All balances in this group are completely settled!"}
              </p>
            ) : (
              <div className="space-y-2">
                {activeLedger.simplifiedTransfers.map((tr) => {
                  const recInfo = findContactPayment(tr.to, paymentLookup);
                  const debInfo = findContactPayment(tr.from, paymentLookup);
                  const ipUrl = recInfo?.instapay ? buildInstaPayUrl(recInfo.instapay) : "";
                  const isMeThePayer =
                    normalizedMe.length === 0 || normalizedMe.includes(tr.to.trim().toLowerCase());
                  const isMeTheDebtor =
                    normalizedMe.length === 0 || normalizedMe.includes(tr.from.trim().toLowerCase());
                  const showPayButtons =
                    normalizedMe.length === 0 || (isMeTheDebtor && !isMeThePayer);
                  const remMsg = buildTargetedReminderText({
                    fromName: tr.from,
                    toName: tr.to,
                    amount: tr.amount,
                    currency: activeLedger.currency,
                    title: activeGroup.name,
                    payerInstapay: recInfo?.instapay,
                    payerVodafone: recInfo?.vodafoneCash,
                    lang,
                  });
                  const remUrl = buildWhatsAppDirectUrl(debInfo?.whatsappPhone, remMsg);

                  return (
                    <div
                      key={`${tr.from}-${tr.to}`}
                      className="rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-3 space-y-2 text-xs"
                    >
                      <p className="font-bold text-[#1C1917]">
                        {lang === "ar"
                          ? `${tr.from} يحوّل لـ ${tr.to} مبلغ ${formatMoney(tr.amount, activeLedger.currency)}`
                          : `${tr.from} pays ${tr.to} ${formatMoney(tr.amount, activeLedger.currency)}`}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {showPayButtons && ipUrl ? (
                          <a
                            href={ipUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D45303]"
                          >
                            ⚡ InstaPay ({tr.to})
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : showPayButtons && recInfo?.instapay ? (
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
                        {showPayButtons && recInfo?.vodafoneCash && (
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
                        {isMeThePayer && (
                          <a
                            href={remUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-xl bg-[#25D366] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1FB858]"
                          >
                            <WhatsAppIcon className="h-3.5 w-3.5" />
                            {lang === "ar" ? `تذكير ${tr.from} واتساب` : `Remind ${tr.from}`}
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Group Receipts List (each receipt handled singly!) */}
        <div className="space-y-2">
          <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[#78716C]">
            {lang === "ar"
              ? `فواتير الجروب (${activeGroupBills.length})`
              : `Group Receipts (${activeGroupBills.length})`}
          </h3>
          {activeGroupBills.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#DDD3C5] bg-[#FFFDF9] py-8 px-4 text-center space-y-2">
              <Receipt className="h-7 w-7 text-[#A8A29E] mx-auto" />
              <p className="text-xs text-[#78716C]">
                {lang === "ar"
                  ? "مفيش فواتير في الجروب ده لسه — اضغط «+ إضافة فاتورة» عشان تبدأ."
                  : "No receipts in this group yet — tap '+ Add Receipt' to get started."}
              </p>
            </div>
          ) : (
            activeGroupBills.map((bill) => {
              const sp = calculateSplit(bill.receipt, bill.people);
              const unpaidCount = sp.transfers.filter((t) => !t.isPaid).length;
              return (
                <div
                  key={bill.id}
                  onClick={() => onOpenBill(bill)}
                  className="cursor-pointer rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] p-3.5 shadow-sm hover:border-[#E85D04] transition space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#1C1917] truncate">
                      {bill.receipt.restaurantName || "Receipt"}
                    </p>
                    <span className="font-mono text-sm font-bold text-[#E85D04] shrink-0">
                      {formatMoney(bill.grandTotal, bill.receipt.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#78716C]">
                    <span>
                      {new Date(bill.createdAt).toLocaleDateString()} •{" "}
                      {bill.receipt.payment?.paidBy
                        ? `${lang === "ar" ? "دفع:" : "Paid:"} ${bill.receipt.payment.paidBy}`
                        : bill.people.join(", ")}
                    </span>
                    <span
                      className={`font-bold ${
                        unpaidCount === 0 ? "text-emerald-600" : "text-[#9A3412]"
                      }`}
                    >
                      {unpaidCount === 0
                        ? lang === "ar"
                          ? "متصفّية ✓"
                          : "Settled ✓"
                        : lang === "ar"
                          ? `${unpaidCount} غير مدفوع`
                          : `${unpaidCount} unpaid`}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // ALL GROUPS LIST VIEW
  // =========================================================================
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
              placeholder={lang === "ar" ? "اسم الجروب (مثلاً: Sahel Vibes)" : "Group name (e.g. Sahel Vibes)"}
              className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={groupMembersInput}
              onChange={(e) => setGroupMembersInput(e.target.value)}
              placeholder={lang === "ar" ? "أسماء الأعضاء (مثلاً: أحمد، تامر، جومانا)" : "Members: Ahmed, Tamer, Jomana"}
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
              <div className="space-y-1.5">
                {mutualFriends.map((f) => {
                  const active = selectedFriendIds.includes(f.userId);
                  const ipUrl = f.instapay ? buildInstaPayUrl(f.instapay) : "";
                  const label = f.username ? `@${f.username}` : f.name;
                  return (
                    <div
                      key={f.userId}
                      className={`rounded-2xl border p-2.5 transition ${
                        active
                          ? "border-[#E85D04] bg-[#FFF7ED]"
                          : "border-[#E7DFD3] bg-[#F7F2EA]/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleFriendInGroup(f.userId)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1C1917]"
                        >
                          <span
                            className={`flex h-4 w-4 items-center justify-center rounded-md border ${
                              active
                                ? "border-[#E85D04] bg-[#E85D04] text-white"
                                : "border-[#D6CBB9] bg-white"
                            }`}
                          >
                            {active && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                          <span>{label}</span>
                        </button>
                        {ipUrl && (
                          <a
                            href={ipUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#E85D04] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#D45303]"
                          >
                            ⚡ InstaPay
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                      {(f.instapay || f.vodafoneCash) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 ps-5 text-[11px]">
                          {f.instapay && (
                            <a
                              href={ipUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-white border border-[#E85D04]/30 px-2 py-0.5 font-mono text-[10px] font-bold text-[#E85D04]"
                            >
                              ⚡ {f.instapay}
                            </a>
                          )}
                          {f.vodafoneCash && (
                            <button
                              type="button"
                              onClick={() => copyPhone(f.vodafoneCash!)}
                              className="inline-flex items-center gap-1 rounded-md bg-white border border-[#E7DFD3] px-2 py-0.5 font-mono text-[10px] font-bold text-[#1C1917]"
                            >
                              <Phone className="h-2.5 w-2.5 text-[#E85D04]" />
                              {f.vodafoneCash}
                              {copiedPhone === f.vodafoneCash ? (
                                <Check className="h-2.5 w-2.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-2.5 w-2.5 text-[#78716C]" />
                              )}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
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
          {displayedGroups.map((g) => {
            const gBills = getBillsForGroup(g);
            const gTotal = gBills.reduce((s, b) => s + (b.grandTotal || 0), 0);
            return (
              <div
                key={g.id}
                className="rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-3 flex items-center justify-between gap-2"
              >
                <div
                  className="min-w-0 flex-1 cursor-pointer"
                  onClick={() => setActiveGroupId(g.id)}
                >
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-[#1C1917] truncate">{g.name}</p>
                    {gBills.length > 0 && (
                      <span className="rounded-full bg-[#FFEDD5] px-2 py-0.5 font-mono text-[10px] font-bold text-[#9A3412] shrink-0">
                        {gBills.length} • {gTotal.toFixed(0)} EGP
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#78716C] truncate">
                    {g.members.length > 0 ? g.members.join(", ") : lang === "ar" ? "بدون أعضاء" : "No members"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveGroupId(g.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E7DFD3] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#1C1917] hover:border-[#E85D04]"
                  >
                    <Calculator className="h-3 w-3 text-[#E85D04]" />
                    {lang === "ar" ? "الحساب" : "Ledger"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartBillWithGroup(g)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#D45303]"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    {lang === "ar" ? "فاتورة" : "Split"}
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
            );
          })}
        </div>
      </div>
    </div>
  );
}
