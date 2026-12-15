"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  Share2,
  ArrowLeft,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Link2,
  Bell,
  BookmarkCheck,
  Bookmark,
  Wallet,
  ExternalLink,
  Phone,
  MessageCircle,
} from "lucide-react";
import { Language, ReceiptData, SplitResult } from "@/lib/types";
import {
  buildInstaPayUrl,
  buildPersonSummaryText,
  buildShareText,
  buildTargetedReminderText,
  buildWhatsAppDirectUrl,
  calculateSplit,
  ContactPaymentLookup,
  findContactPayment,
  formatInstaPayDisplay,
  formatMoney,
  normalizeEgyptianWhatsApp,
} from "@/lib/splitMath";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { encodeShareableBillUrl } from "@/lib/storage";
import { t } from "@/lib/i18n";

interface StepSummaryProps {
  lang: Language;
  receipt: ReceiptData;
  people: string[];
  paymentLookup: Record<string, ContactPaymentLookup>;
  currentUserNames?: string[];
  onChangeReceipt: (updated: ReceiptData) => void;
  onSaveHistory: () => void;
  onSaveContactPhone?: (name: string, phone: string) => void;
  onBack: () => void;
  onStartOver: () => void;
}

function downloadSummaryAsPng(receipt: ReceiptData, split: SplitResult) {
  const width = 760;
  const rowHeight = 32;
  let estLines = 10;
  for (const p of split.people) estLines += 2 + p.items.length + 1;
  if (split.transfers.length > 0) estLines += 2 + split.transfers.length;

  const height = Math.max(540, estLines * rowHeight + 110);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#F7F2EA";
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#FFFDF9";
  ctx.strokeStyle = "#E7DFD3";
  ctx.lineWidth = 2;
  ctx.fillRect(36, 32, width - 72, height - 64);
  ctx.strokeRect(36, 32, width - 72, height - 64);

  let y = 84;
  ctx.fillStyle = "#E85D04";
  ctx.font = "bold 16px monospace";
  ctx.fillText("★ CHEQMATE — FINAL SPLIT ★", 64, y);

  y += 38;
  ctx.fillStyle = "#1C1917";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText(receipt.restaurantName.trim() || "Dinner Split", 64, y);

  ctx.fillStyle = "#E85D04";
  ctx.font = "bold 26px monospace";
  const totalStr = formatMoney(split.grandTotal, receipt.currency);
  ctx.fillText(totalStr, width - 64 - ctx.measureText(totalStr).width, y);

  y += 22;
  ctx.strokeStyle = "#DDD3C5";
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(64, y);
  ctx.lineTo(width - 64, y);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const person of split.people) {
    y += 40;
    ctx.fillStyle = "#1C1917";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText(person.name, 64, y);

    ctx.fillStyle = "#E85D04";
    ctx.font = "bold 20px monospace";
    const pTotal = formatMoney(person.total, receipt.currency);
    ctx.fillText(pTotal, width - 64 - ctx.measureText(pTotal).width, y);

    ctx.font = "15px sans-serif";
    ctx.fillStyle = "#57534E";
    for (const item of person.items) {
      y += 26;
      const label = item.shareLabel ? ` (${item.shareLabel})` : "";
      ctx.fillText(`• ${item.itemName}${label}`, 82, y);
      const amt = formatMoney(item.shareAmount, receipt.currency);
      ctx.fillText(amt, width - 64 - ctx.measureText(amt).width, y);
    }
  }

  // Settlement comments at bottom of PNG receipt
  if (split.transfers.length > 0) {
    y += 38;
    ctx.fillStyle = "#9A3412";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText("Settlement Notes:", 64, y);
    ctx.font = "15px sans-serif";
    for (const tr of split.transfers) {
      y += 26;
      ctx.fillText(
        `• ${tr.from} owes ${tr.to} ${formatMoney(tr.amount, receipt.currency)} (${tr.to} paid for ${tr.from})`,
        64,
        y
      );
    }
  }

  const link = document.createElement("a");
  link.download = `CheqMate-${(receipt.restaurantName || "Split").replace(/\s+/g, "-")}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export default function StepSummary({
  lang,
  receipt,
  people,
  paymentLookup,
  currentUserNames = [],
  onChangeReceipt,
  onSaveHistory,
  onSaveContactPhone,
  onBack,
  onStartOver,
}: StepSummaryProps) {
  const split = calculateSplit(receipt, people);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [phonePromptFor, setPhonePromptFor] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState("");

  const payment = receipt.payment || {
    paidBy: "",
    payers: [],
    coveredBy: {},
    instapayHandle: "",
    vodafoneCash: "",
    paidStatus: {},
  };

  const tableNames = new Set(split.people.map((p) => p.name));
  const rawPayers =
    payment.payers && payment.payers.length > 0
      ? payment.payers
      : payment.paidBy
        ? [payment.paidBy]
        : [];
  const activePayers = rawPayers.filter((p) => tableNames.has(p));
  const coveredBy = payment.coveredBy || {};

  const updatePayment = (patch: Partial<typeof payment>) => {
    onChangeReceipt({
      ...receipt,
      payment: { ...payment, ...patch },
    });
  };

  const togglePayer = (name: string) => {
    const exists = activePayers.includes(name);
    const nextPayers = exists
      ? activePayers.filter((p) => p !== name)
      : [...activePayers, name];
    const nextCovered = { ...coveredBy };
    if (!exists) {
      delete nextCovered[name];
    }
    updatePayment({
      payers: nextPayers,
      paidBy: nextPayers[0] || "",
      coveredBy: nextCovered,
    });
  };

  const markAllPaid = () => {
    const allNames = split.people.map((p) => p.name);
    updatePayment({
      payers: allNames,
      paidBy: allNames[0] || "",
      coveredBy: {},
    });
  };

  const setCoveredByFor = (unpaidPerson: string, payerName: string) => {
    const nextPayers =
      payerName && !activePayers.includes(payerName)
        ? [...activePayers, payerName]
        : activePayers;
    updatePayment({
      payers: nextPayers,
      paidBy: nextPayers[0] || "",
      coveredBy: { ...coveredBy, [unpaidPerson]: payerName },
    });
  };

  const toggleSettled = (name: string) => {
    updatePayment({
      paidStatus: { ...payment.paidStatus, [name]: !payment.paidStatus[name] },
    });
  };

  const toggleExpand = (name: string) => {
    setExpanded((prev) => ({ ...prev, [name]: !(prev[name] ?? true) }));
  };

  const shareText = buildShareText(receipt, split, lang, paymentLookup);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyShareLink = async () => {
    try {
      const url = encodeShareableBillUrl(receipt, people);
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyPhone = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedPhone(num);
      setTimeout(() => setCopiedPhone(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleWhatsAppShare = (customText?: string, targetPersonName?: string) => {
    const info = targetPersonName ? findContactPayment(targetPersonName, paymentLookup) : undefined;
    const url = buildWhatsAppDirectUrl(info?.whatsappPhone, customText || shareText);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleSave = () => {
    onSaveHistory();
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const unpaidAtTable = split.people.filter((p) => !activePayers.includes(p.name));
  const settledCount = split.people.filter(
    (p) => activePayers.includes(p.name) || payment.paidStatus[p.name]
  ).length;

  return (
    <div className="space-y-4 pb-28">
      {/* Paper Receipt Total Header Card */}
      <div>
        <div className="rounded-t-3xl border border-b-0 border-[#E7DFD3] bg-[#FFFDF9] p-5 shadow-sm">
          <div className="flex items-start justify-between border-b border-dashed border-[#DDD3C5] pb-4">
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#78716C]">
                {receipt.restaurantName.trim() || t(lang, "finalSplit")}
              </p>
              <h2 className="mt-1 font-mono tabular-nums text-3xl font-bold tracking-tight text-[#1C1917]">
                {formatMoney(split.grandTotal, receipt.currency)}
              </h2>
              <p className="mt-1 text-xs text-[#78716C]">
                {split.people.length}{" "}
                {lang === "ar" ? "أشخاص" : split.people.length === 1 ? "person" : "people"}
                {receipt.groupName ? ` • ${receipt.groupName}` : ""}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA] px-3 py-2 text-end">
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#78716C]">
                {t(lang, "settled")}
              </p>
              <p className="font-mono text-sm font-bold text-[#E85D04]">
                {settledCount}/{split.people.length}
              </p>
            </div>
          </div>

          {/* Primary Share Row */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA] px-3 py-2.5 text-xs font-bold text-[#1C1917] hover:bg-[#EFE7DB] active:scale-[0.98] transition"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4 text-[#78716C]" />}
              {copied ? t(lang, "copied") : t(lang, "copyList")}
            </button>

            <button
              type="button"
              onClick={() => handleWhatsAppShare()}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#E85D04] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#D45303] active:scale-[0.98] transition shadow-sm"
            >
              <Share2 className="h-4 w-4" />
              {t(lang, "shareWhatsApp")}
            </button>
          </div>

          {/* Export Row */}
          <div className="mt-2 grid grid-cols-3 gap-2 print:hidden">
            <button
              type="button"
              onClick={() => downloadSummaryAsPng(receipt, split)}
              className="flex items-center justify-center gap-1 rounded-xl border border-[#E7DFD3] bg-white py-2 text-[11px] font-bold text-[#57534E] hover:bg-[#FAF6F0] transition"
            >
              <Download className="h-3.5 w-3.5 text-[#E85D04]" />
              {t(lang, "saveImage")}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center justify-center gap-1 rounded-xl border border-[#E7DFD3] bg-white py-2 text-[11px] font-bold text-[#57534E] hover:bg-[#FAF6F0] transition"
            >
              <FileText className="h-3.5 w-3.5 text-[#E85D04]" />
              {t(lang, "savePdf")}
            </button>
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="flex items-center justify-center gap-1 rounded-xl border border-[#E7DFD3] bg-white py-2 text-[11px] font-bold text-[#57534E] hover:bg-[#FAF6F0] transition"
            >
              <Link2 className="h-3.5 w-3.5 text-[#E85D04]" />
              {linkCopied ? t(lang, "linkCopied") : t(lang, "copyLink")}
            </button>
          </div>

          <button
            type="button"
            onClick={handleSave}
            className="mt-2.5 w-full flex items-center justify-center gap-2 rounded-2xl border border-[#1C1917] bg-[#1C1917] py-2.5 text-xs font-bold text-white hover:bg-[#292524] transition print:hidden"
          >
            {saved ? (
              <>
                <BookmarkCheck className="h-4 w-4 text-emerald-400" />
                {t(lang, "savedToHistory")}
              </>
            ) : (
              <>
                <Bookmark className="h-4 w-4 text-[#FDBA74]" />
                {t(lang, "saveToHistory")}
              </>
            )}
          </button>
        </div>
        <div className="receipt-zigzag" />
      </div>

      {/* Multi-Payer & "Who Paid For Whom" Module */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#E85D04]" />
            <h3 className="text-sm font-bold text-[#1C1917]">
              {lang === "ar" ? "مين دفع الفاتورة؟" : "Who Paid the Bill?"}
            </h3>
          </div>
          {split.people.length > 0 && (
            <button
              type="button"
              onClick={markAllPaid}
              className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-200 transition"
            >
              {lang === "ar" ? "الكل دفع ✓" : "All Paid ✓"}
            </button>
          )}
        </div>

        <p className="text-xs text-[#78716C]">
          {lang === "ar"
            ? "اختار كل اللي دفعوا (واحد، اتنين، تلاتة، أو الكل). وأي حد مدفعش، اختار مين دفع مكانه:"
            : "Select everyone who paid (1, 2, 3, or all). For anyone who didn't pay, select who paid for them:"}
        </p>

        {/* Multi-select Payer Chips */}
        <div className="flex flex-wrap gap-1.5">
          {split.people.map((p) => {
            const isPayer = activePayers.includes(p.name);
            return (
              <button
                key={p.name}
                type="button"
                onClick={() => togglePayer(p.name)}
                className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                  isPayer
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "border border-[#E7DFD3] bg-[#F7F2EA] text-[#57534E] hover:border-[#E85D04]"
                }`}
              >
                {isPayer && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                {p.name}
              </button>
            );
          })}
        </div>

        {/* For each person who did NOT pay, choose who covered them */}
        {activePayers.length > 0 && unpaidAtTable.length > 0 && (
          <div className="space-y-2 border-t border-dashed border-[#E7DFD3] pt-3">
            {unpaidAtTable.map((u) => {
              const selectedCover =
                (coveredBy[u.name] && activePayers.includes(coveredBy[u.name])
                  ? coveredBy[u.name]
                  : "") || (activePayers.length === 1 ? activePayers[0] : "");
              return (
                <div
                  key={u.name}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] px-3 py-2 text-xs"
                >
                  <span className="font-bold text-[#9A3412]">
                    {lang === "ar" ? `مين دفع مكان ${u.name}؟` : `Who paid for ${u.name}?`}
                  </span>
                  <select
                    value={selectedCover}
                    onChange={(e) => setCoveredByFor(u.name, e.target.value)}
                    className="rounded-xl border border-[#FDBA74] bg-white px-2.5 py-1.5 text-xs font-bold text-[#1C1917] focus:border-[#E85D04] focus:outline-none"
                  >
                    <option value="">{lang === "ar" ? "اختار..." : "Select payer..."}</option>
                    {(activePayers.length > 0
                      ? activePayers
                      : split.people.map((p) => p.name).filter((n) => n !== u.name)
                    ).map((payer) => (
                      <option key={payer} value={payer}>
                        {payer}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        )}

        {/* Receipt Settlement Comments Box (e.g. "Youssef owes Mohamed 384.30 EGP") */}
        {split.transfers.length > 0 && (
          <div className="space-y-2.5 border-t border-dashed border-[#E7DFD3] pt-3">
            <div className="flex items-center gap-1.5">
              <MessageCircle className="h-4 w-4 text-[#E85D04]" />
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#9A3412]">
                {lang === "ar" ? "ملاحظات الحساب في آخر الريسيت" : "Receipt Settlement Comments"}
              </p>
            </div>

            {split.transfers.map((tr) => {
              const receiverInfo = findContactPayment(tr.to, paymentLookup);
              const debtorInfo = findContactPayment(tr.from, paymentLookup);
              const ipHandle =
                receiverInfo?.instapay || (activePayers.length === 1 ? payment.instapayHandle : "");
              const vfNum =
                receiverInfo?.vodafoneCash || (activePayers.length === 1 ? payment.vodafoneCash : "");
              const ipUrl = ipHandle ? buildInstaPayUrl(ipHandle) : "";

              // Role-based button visibility:
              // - Payer (tr.to): sees ONLY "Remind on WhatsApp" (never "Pay yourself via InstaPay")
              // - Debtor (tr.from): sees ONLY "Pay via InstaPay" + Vodafone Cash (never "Remind")
              const normalizedMe = currentUserNames.map((n) => n.trim().toLowerCase()).filter(Boolean);
              const isCurrentUserThePayer =
                normalizedMe.length === 0 || normalizedMe.includes(tr.to.trim().toLowerCase());
              const isCurrentUserTheDebtor =
                normalizedMe.length === 0 || normalizedMe.includes(tr.from.trim().toLowerCase());
              const showPayButtons =
                normalizedMe.length === 0 || (isCurrentUserTheDebtor && !isCurrentUserThePayer);
              const reminderMsg = buildTargetedReminderText({
                fromName: tr.from,
                toName: tr.to,
                amount: tr.amount,
                currency: receipt.currency,
                title: receipt.restaurantName.trim() || receipt.groupName?.trim() || (lang === "ar" ? "الخروجة" : "Outing"),
                payerInstapay: ipHandle,
                payerVodafone: vfNum,
                lang,
              });
              const reminderWaUrl = buildWhatsAppDirectUrl(debtorInfo?.whatsappPhone, reminderMsg);

              return (
                <div
                  key={`${tr.from}-${tr.to}`}
                  className={`rounded-2xl border p-3 space-y-2 text-xs ${
                    tr.isPaid
                      ? "border-emerald-300 bg-emerald-50/70"
                      : "border-[#EFE7DB] bg-[#FAF6F0]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-[#1C1917] leading-relaxed">
                      {lang === "ar"
                        ? `${tr.from} عليه لـ ${tr.to} مبلغ ${formatMoney(tr.amount, receipt.currency)} (${tr.to} دفع مكان ${tr.from})`
                        : `${tr.from} owes ${tr.to} ${formatMoney(tr.amount, receipt.currency)} (${tr.to} paid for ${tr.from})`}
                    </p>
                    {isCurrentUserThePayer && (
                      <button
                        type="button"
                        onClick={() => toggleSettled(tr.from)}
                        className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold ${
                          tr.isPaid
                            ? "bg-emerald-600 text-white"
                            : "border border-[#E7DFD3] bg-white text-[#57534E]"
                        }`}
                      >
                        {tr.isPaid ? (lang === "ar" ? "تم الدفع ✓" : "Paid ✓") : lang === "ar" ? "تأكيد الدفع" : "Mark Paid"}
                      </button>
                    )}
                  </div>

                  {/* Role-based Actions: Debtor sees Pay InstaPay & Vodafone Cash; Payer sees Remind on WhatsApp */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {showPayButtons && ipUrl ? (
                      <a
                        href={ipUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D45303]"
                      >
                        ⚡ {lang === "ar" ? `حوّل لـ ${tr.to} على InstaPay` : `Pay ${tr.to} via InstaPay`}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : showPayButtons && ipHandle ? (
                      <button
                        type="button"
                        onClick={() => handleCopyPhone(formatInstaPayDisplay(ipHandle))}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D45303]"
                      >
                        ⚡ {formatInstaPayDisplay(ipHandle)}
                        {copiedPhone === formatInstaPayDisplay(ipHandle) ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    ) : null}
                    {showPayButtons && vfNum && (
                      <button
                        type="button"
                        onClick={() => handleCopyPhone(vfNum)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#E7DFD3] bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-[#1C1917]"
                      >
                        <Phone className="h-3 w-3 text-[#E85D04]" />
                        {vfNum}
                        {copiedPhone === vfNum ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3 text-[#78716C]" />
                        )}
                      </button>
                    )}
                    {!tr.isPaid && isCurrentUserThePayer && (
                      normalizeEgyptianWhatsApp(debtorInfo?.whatsappPhone || "").length >= 10 ? (
                        <a
                          href={reminderWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-[#25D366] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1FB858] shadow-sm"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" />
                          {lang === "ar" ? `تذكير ${tr.from} واتساب` : `Remind ${tr.from} on WhatsApp`}
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPhonePromptFor(phonePromptFor === tr.from ? null : tr.from);
                            setPhoneDraft("");
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#25D366] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1FB858] shadow-sm"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" />
                          {lang === "ar" ? `تذكير ${tr.from} واتساب` : `Remind ${tr.from} on WhatsApp`}
                        </button>
                      )
                    )}
                  </div>

                  {/* Inline WhatsApp # prompt when friend hasn't saved their number yet -> opens direct chat! */}
                  {phonePromptFor === tr.from && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const norm = normalizeEgyptianWhatsApp(phoneDraft);
                        if (norm.length < 10) return;
                        onSaveContactPhone?.(tr.from, phoneDraft.trim());
                        setPhonePromptFor(null);
                        setPhoneDraft("");
                        window.open(
                          buildWhatsAppDirectUrl(phoneDraft.trim(), reminderMsg),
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
                            ? `رقم واتساب ${tr.from} (010...)`
                            : `${tr.from}'s WhatsApp # (010...)`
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
            })}
          </div>
        )}
      </div>

      {/* Unassigned Warning */}
      {split.unassignedItems.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] p-3.5 text-xs text-[#9A3412]">
          <AlertTriangle className="h-4 w-4 text-[#E85D04] shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              {split.unassignedItems.length} unassigned item(s) (
              {formatMoney(split.unassignedTotal, receipt.currency)})
            </p>
            <p className="mt-0.5">{split.unassignedItems.map((i) => i.name).join(", ")}</p>
          </div>
        </div>
      )}

      {/* Per-Person Cards */}
      <div className="space-y-3">
        {split.people.map((person) => {
          const isPaid = activePayers.includes(person.name) || Boolean(payment.paidStatus[person.name]);
          const isOpen = expanded[person.name] ?? true;

          return (
            <div
              key={person.name}
              className={`rounded-3xl border transition shadow-sm ${
                isPaid ? "border-emerald-300 bg-emerald-50/70" : "border-[#E7DFD3] bg-[#FFFDF9]"
              }`}
            >
              <div className="flex items-center justify-between gap-3 p-4">
                <button
                  type="button"
                  onClick={() => toggleSettled(person.name)}
                  className="flex items-center gap-3 text-start"
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl text-sm font-bold transition ${
                      isPaid ? "bg-emerald-600 text-white" : "bg-[#FFEDD5] text-[#9A3412]"
                    }`}
                  >
                    {isPaid ? <Check className="h-5 w-5 stroke-[3]" /> : person.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p
                        className={`text-base font-bold ${
                          isPaid ? "line-through text-[#78716C]" : "text-[#1C1917]"
                        }`}
                      >
                        {person.name}
                      </p>
                      {isPaid && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          {t(lang, "paidBadge")}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#78716C]">
                      {isPaid ? t(lang, "markUnpaidHint") : t(lang, "markPaidHint")}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => toggleExpand(person.name)}
                  className="flex items-center gap-2 text-end"
                >
                  <p className="font-mono tabular-nums text-lg font-bold text-[#E85D04]">
                    {formatMoney(person.total, receipt.currency)}
                  </p>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 text-[#A8A29E]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#A8A29E]" />
                  )}
                </button>
              </div>

              {isOpen && (
                <div className="border-t border-dashed border-[#E7DFD3] px-4 py-3 space-y-1.5 text-xs">
                  {person.items.map((item) => (
                    <div
                      key={`${person.name}-${item.itemId}`}
                      className="flex justify-between text-[#57534E]"
                    >
                      <span>
                        {item.itemName}
                        {item.shareLabel && (
                          <span className="ms-1.5 rounded bg-[#FFEDD5] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9A3412]">
                            {item.shareLabel}
                          </span>
                        )}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#1C1917]">
                        {formatMoney(item.shareAmount, receipt.currency)}
                      </span>
                    </div>
                  ))}

                  <div className="my-2 border-t border-dashed border-[#E7DFD3]" />

                  <div className="flex justify-between text-[#78716C]">
                    <span>{t(lang, "itemsSubtotal")}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(person.itemsSubtotal, receipt.currency)}
                    </span>
                  </div>
                  {person.taxShare > 0 && (
                    <div className="flex justify-between text-[#78716C]">
                      <span>{t(lang, "taxLabel")}</span>
                      <span className="font-mono tabular-nums">
                        +{formatMoney(person.taxShare, receipt.currency)}
                      </span>
                    </div>
                  )}
                  {person.serviceShare > 0 && (
                    <div className="flex justify-between text-[#78716C]">
                      <span>{t(lang, "serviceLabel")}</span>
                      <span className="font-mono tabular-nums">
                        +{formatMoney(person.serviceShare, receipt.currency)}
                      </span>
                    </div>
                  )}
                  {person.deliveryShare > 0 && (
                    <div className="flex justify-between text-[#78716C]">
                      <span>{t(lang, "deliveryLabel")}</span>
                      <span className="font-mono tabular-nums">
                        +{formatMoney(person.deliveryShare, receipt.currency)}
                      </span>
                    </div>
                  )}
                  {person.tipShare > 0 && (
                    <div className="flex justify-between text-[#78716C]">
                      <span>{t(lang, "tipLabel")}</span>
                      <span className="font-mono tabular-nums">
                        +{formatMoney(person.tipShare, receipt.currency)}
                      </span>
                    </div>
                  )}
                  {person.discountShare > 0 && (
                    <div className="flex justify-between text-emerald-700 font-medium">
                      <span>{t(lang, "discountLabel")}</span>
                      <span className="font-mono tabular-nums">
                        -{formatMoney(person.discountShare, receipt.currency)}
                      </span>
                    </div>
                  )}

                  <div className="pt-2 flex gap-2 print:hidden">
                    <button
                      type="button"
                      onClick={() =>
                        handleWhatsAppShare(buildPersonSummaryText(receipt, person, lang, false), person.name)
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl border border-[#E7DFD3] bg-[#F7F2EA] py-1.5 text-[11px] font-bold text-[#1C1917] hover:bg-[#EFE7DB]"
                    >
                      <Share2 className="h-3 w-3 text-[#E85D04]" />
                      {t(lang, "copyPersonBtn")}
                    </button>
                    {!isPaid && (
                      <button
                        type="button"
                        onClick={() =>
                          handleWhatsAppShare(buildPersonSummaryText(receipt, person, lang, true), person.name)
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#FFEDD5] py-1.5 text-[11px] font-bold text-[#9A3412] hover:bg-[#FED7AA]"
                      >
                        <Bell className="h-3 w-3" />
                        {t(lang, "remindBtn")}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Exact Reconciliation Badge */}
      {split.unassignedItems.length === 0 && split.people.length > 0 && (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] py-2.5 text-xs text-[#57534E]">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>
            {t(lang, "sharesSumTo")}{" "}
            <strong className="font-mono text-[#1C1917]">
              {formatMoney(split.assignedGrandTotal, receipt.currency)}
            </strong>{" "}
            — {t(lang, "exactMatch")}
          </span>
        </div>
      )}

      {/* Sticky Bottom Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E7DFD3] bg-[#F7F2EA]/95 backdrop-blur-md px-4 py-3 print:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] px-4 py-3 text-sm font-semibold text-[#57534E] hover:bg-white transition"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            {t(lang, "editSplit")}
          </button>
          <button
            type="button"
            onClick={onStartOver}
            className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#1C1917] px-5 py-3 text-sm font-bold text-white hover:bg-[#292524] transition"
          >
            <RotateCcw className="h-4 w-4" />
            {t(lang, "newReceipt")}
          </button>
        </div>
      </div>
    </div>
  );
}
