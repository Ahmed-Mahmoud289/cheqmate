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
} from "lucide-react";
import { Language, ReceiptData, SplitResult } from "@/lib/types";
import {
  buildInstaPayUrl,
  buildPersonSummaryText,
  buildShareText,
  calculateSplit,
  formatMoney,
} from "@/lib/splitMath";
import { encodeShareableBillUrl } from "@/lib/storage";
import { t } from "@/lib/i18n";

interface StepSummaryProps {
  lang: Language;
  receipt: ReceiptData;
  people: string[];
  onChangeReceipt: (updated: ReceiptData) => void;
  onSaveHistory: () => void;
  onBack: () => void;
  onStartOver: () => void;
}

function downloadSummaryAsPng(receipt: ReceiptData, split: SplitResult) {
  const width = 760;
  const rowHeight = 32;
  let estLines = 9;
  for (const p of split.people) {
    estLines += 2 + p.items.length + 1;
  }
  if (receipt.payment?.instapayHandle) estLines += 1;
  if (receipt.payment?.vodafoneCash) estLines += 1;

  const height = Math.max(520, estLines * rowHeight + 110);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Warm cream Bistro Paper background
  ctx.fillStyle = "#F7F2EA";
  ctx.fillRect(0, 0, width, height);

  // Paper receipt card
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
  const totalW = ctx.measureText(totalStr).width;
  ctx.fillText(totalStr, width - 64 - totalW, y);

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
    const paidMark = receipt.payment?.paidStatus?.[person.name] ? " [PAID]" : "";
    ctx.fillText(`${person.name}${paidMark}`, 64, y);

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

    const extras =
      Math.round(
        (person.taxShare +
          person.serviceShare +
          person.deliveryShare +
          person.tipShare -
          person.discountShare) *
          100
      ) / 100;
    if (extras !== 0) {
      y += 24;
      ctx.fillStyle = "#78716C";
      ctx.fillText("• Tax / Service / Extras", 82, y);
      const eStr = `${extras >= 0 ? "+" : ""}${formatMoney(extras, receipt.currency)}`;
      ctx.fillText(eStr, width - 64 - ctx.measureText(eStr).width, y);
    }
  }

  if (receipt.payment?.instapayHandle || receipt.payment?.vodafoneCash) {
    y += 38;
    ctx.fillStyle = "#9A3412";
    ctx.font = "bold 15px monospace";
    if (receipt.payment.instapayHandle) {
      ctx.fillText(`InstaPay: ${receipt.payment.instapayHandle}`, 64, y);
      y += 24;
    }
    if (receipt.payment.vodafoneCash) {
      ctx.fillText(`Vodafone Cash: ${receipt.payment.vodafoneCash}`, 64, y);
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
  onChangeReceipt,
  onSaveHistory,
  onBack,
  onStartOver,
}: StepSummaryProps) {
  const split = calculateSplit(receipt, people);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  const payment = receipt.payment || {
    paidBy: "",
    instapayHandle: "",
    vodafoneCash: "",
    paidStatus: {},
  };

  const updatePayment = (patch: Partial<typeof payment>) => {
    onChangeReceipt({
      ...receipt,
      payment: { ...payment, ...patch },
    });
  };

  const togglePaid = (name: string) => {
    updatePayment({
      paidStatus: { ...payment.paidStatus, [name]: !payment.paidStatus[name] },
    });
  };

  const toggleExpand = (name: string) => {
    setExpanded((prev) => ({ ...prev, [name]: !(prev[name] ?? true) }));
  };

  const shareText = buildShareText(receipt, split, lang);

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

  const handleWhatsAppShare = (customText?: string) => {
    const url = `https://wa.me/?text=${encodeURIComponent(customText || shareText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleSave = () => {
    onSaveHistory();
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const paidCount = split.people.filter(
    (p) => payment.paidStatus[p.name] || p.name === payment.paidBy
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
                {paidCount}/{split.people.length}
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

          {/* Export Row: PNG Image, PDF Print, Shareable Link */}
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

          {/* Save to History */}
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

      {/* Who Paid & InstaPay / Vodafone Cash Settlement Module */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-[#E85D04]" />
          <h3 className="text-sm font-bold text-[#1C1917]">{t(lang, "whoPaidHeading")}</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="text-[11px] font-semibold text-[#78716C]">{t(lang, "paidByLabel")}</label>
            <select
              value={payment.paidBy}
              onChange={(e) => updatePayment({ paidBy: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-2.5 py-2 text-xs font-bold text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            >
              <option value="">{t(lang, "selectPayer")}</option>
              {split.people.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-[#78716C]">
              {t(lang, "instapayLabel")}
            </label>
            <input
              type="text"
              value={payment.instapayHandle}
              onChange={(e) => updatePayment({ instapayHandle: e.target.value })}
              placeholder="name@instapay"
              className="mt-1 w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-2.5 py-2 text-xs font-medium text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
            {payment.instapayHandle.trim() && buildInstaPayUrl(payment.instapayHandle) && (
              <a
                href={buildInstaPayUrl(payment.instapayHandle)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-[#FFEDD5] px-2.5 py-1 text-[11px] font-bold text-[#9A3412] hover:bg-[#FED7AA] transition"
              >
                ⚡ {lang === "ar" ? "افتح InstaPay للتحويل" : "Pay via InstaPay"}
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <div>
            <label className="text-[11px] font-semibold text-[#78716C]">
              {t(lang, "vodafoneLabel")}
            </label>
            <input
              type="text"
              value={payment.vodafoneCash}
              onChange={(e) => updatePayment({ vodafoneCash: e.target.value })}
              placeholder="010xxxxxxxx"
              className="mt-1 w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-2.5 py-2 font-mono text-xs font-medium text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Who Transfers to Whom */}
        {split.transfers.length > 0 && (
          <div className="border-t border-dashed border-[#E7DFD3] pt-3 space-y-2">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
              {t(lang, "transfersHeading")}
            </p>
            {split.transfers.map((tr) => {
              const personObj = split.people.find((p) => p.name === tr.from);
              return (
                <div
                  key={`${tr.from}-${tr.to}`}
                  className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs ${
                    tr.isPaid
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                      : "border-[#EFE7DB] bg-[#FAF6F0] text-[#1C1917]"
                  }`}
                >
                  <span className="font-semibold">
                    {tr.from} → {tr.to}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#E85D04]">
                      {formatMoney(tr.amount, receipt.currency)}
                    </span>
                    {!tr.isPaid && personObj && (
                      <button
                        type="button"
                        onClick={() =>
                          handleWhatsAppShare(buildPersonSummaryText(receipt, personObj, lang, true))
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#FFEDD5] px-2 py-1 text-[10px] font-bold text-[#9A3412] hover:bg-[#FED7AA]"
                      >
                        <Bell className="h-3 w-3" />
                        {t(lang, "remindBtn")}
                      </button>
                    )}
                  </div>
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
          const isPaid = Boolean(payment.paidStatus[person.name]) || person.name === payment.paidBy;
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
                  onClick={() => togglePaid(person.name)}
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

                  {/* Per-Person Individual Share / Remind Actions */}
                  <div className="pt-2 flex gap-2 print:hidden">
                    <button
                      type="button"
                      onClick={() =>
                        handleWhatsAppShare(buildPersonSummaryText(receipt, person, lang, false))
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
                          handleWhatsAppShare(buildPersonSummaryText(receipt, person, lang, true))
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
