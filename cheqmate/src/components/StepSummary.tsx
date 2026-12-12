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
} from "lucide-react";
import { ReceiptData } from "@/lib/types";
import { buildShareText, calculateSplit, formatMoney } from "@/lib/splitMath";

interface StepSummaryProps {
  receipt: ReceiptData;
  onBack: () => void;
  onStartOver: () => void;
}

export default function StepSummary({ receipt, onBack, onStartOver }: StepSummaryProps) {
  const split = calculateSplit(receipt);
  const [paidPeople, setPaidPeople] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const togglePaid = (name: string) => {
    setPaidPeople((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const toggleExpand = (name: string) => {
    setExpanded((prev) => ({ ...prev, [name]: !(prev[name] ?? true) }));
  };

  const shareText = buildShareText(receipt, split);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleWhatsAppShare = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const paidCount = split.people.filter((p) => paidPeople[p.name]).length;

  return (
    <div className="space-y-4 pb-28">
      {/* Paper Receipt Total Header Card */}
      <div>
        <div className="rounded-t-3xl border border-b-0 border-[#E7DFD3] bg-[#FFFDF9] p-5 shadow-sm">
          <div className="flex items-start justify-between border-b border-dashed border-[#DDD3C5] pb-4">
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#78716C]">
                {receipt.restaurantName.trim() || "FINAL SPLIT"}
              </p>
              <h2 className="mt-1 font-mono tabular-nums text-3xl font-bold tracking-tight text-[#1C1917]">
                {formatMoney(split.grandTotal, receipt.currency)}
              </h2>
              <p className="mt-1 text-xs text-[#78716C]">
                {split.people.length} {split.people.length === 1 ? "person" : "people"} • Tax &amp;
                service split proportionally
              </p>
            </div>
            <div className="rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA] px-3 py-2 text-right">
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#78716C]">
                Settled
              </p>
              <p className="font-mono text-sm font-bold text-[#E85D04]">
                {paidCount}/{split.people.length}
              </p>
            </div>
          </div>

          {/* Share Buttons */}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center justify-center gap-2 rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA] px-4 py-2.5 text-xs font-bold text-[#1C1917] hover:bg-[#EFE7DB] active:scale-[0.98] transition"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-[#78716C]" />
                  Copy List
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="flex items-center justify-center gap-2 rounded-2xl bg-[#E85D04] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#D45303] active:scale-[0.98] transition shadow-sm"
            >
              <Share2 className="h-4 w-4" />
              Share WhatsApp
            </button>
          </div>
        </div>
        <div className="receipt-zigzag" />
      </div>

      {/* Unassigned Warning */}
      {split.unassignedItems.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] p-3.5 text-xs text-[#9A3412]">
          <AlertTriangle className="h-4 w-4 text-[#E85D04] shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              {split.unassignedItems.length} unassigned item(s) (
              {formatMoney(split.unassignedTotal, receipt.currency)} with extras)
            </p>
            <p className="mt-0.5 text-[#9A3412]/80">
              Go back to assign: {split.unassignedItems.map((i) => i.name).join(", ")}
            </p>
          </div>
        </div>
      )}

      {/* Per-Person Receipt Stubs */}
      <div className="space-y-3">
        {split.people.map((person) => {
          const isPaid = Boolean(paidPeople[person.name]);
          const isOpen = expanded[person.name] ?? true;

          return (
            <div
              key={person.name}
              className={`rounded-3xl border transition shadow-sm ${
                isPaid
                  ? "border-emerald-300 bg-emerald-50/70"
                  : "border-[#E7DFD3] bg-[#FFFDF9]"
              }`}
            >
              <div className="flex items-center justify-between gap-3 p-4">
                <button
                  type="button"
                  onClick={() => togglePaid(person.name)}
                  className="flex items-center gap-3 text-left"
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl text-sm font-bold transition ${
                      isPaid
                        ? "bg-emerald-600 text-white"
                        : "bg-[#FFEDD5] text-[#9A3412]"
                    }`}
                  >
                    {isPaid ? (
                      <Check className="h-5 w-5 stroke-[3]" />
                    ) : (
                      person.name.charAt(0).toUpperCase()
                    )}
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
                          Paid
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#78716C]">
                      {person.items.length} {person.items.length === 1 ? "item" : "items"} • Tap to
                      mark {isPaid ? "unpaid" : "paid"}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => toggleExpand(person.name)}
                  className="flex items-center gap-2 text-right"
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
                        {item.sharedWithCount > 1 && (
                          <span className="ml-1.5 rounded bg-[#FFEDD5] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9A3412]">
                            1/{item.sharedWithCount}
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
                    <span>Items Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(person.itemsSubtotal, receipt.currency)}
                    </span>
                  </div>
                  {person.taxShare > 0 && (
                    <div className="flex justify-between text-[#78716C]">
                      <span>Tax Share</span>
                      <span className="font-mono tabular-nums">
                        +{formatMoney(person.taxShare, receipt.currency)}
                      </span>
                    </div>
                  )}
                  {person.serviceShare > 0 && (
                    <div className="flex justify-between text-[#78716C]">
                      <span>Service Share</span>
                      <span className="font-mono tabular-nums">
                        +{formatMoney(person.serviceShare, receipt.currency)}
                      </span>
                    </div>
                  )}
                  {person.tipShare > 0 && (
                    <div className="flex justify-between text-[#78716C]">
                      <span>Tip Share</span>
                      <span className="font-mono tabular-nums">
                        +{formatMoney(person.tipShare, receipt.currency)}
                      </span>
                    </div>
                  )}
                  {person.discountShare > 0 && (
                    <div className="flex justify-between text-emerald-700 font-medium">
                      <span>Discount Share</span>
                      <span className="font-mono tabular-nums">
                        -{formatMoney(person.discountShare, receipt.currency)}
                      </span>
                    </div>
                  )}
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
            Shares sum to{" "}
            <strong className="font-mono text-[#1C1917]">
              {formatMoney(split.assignedGrandTotal, receipt.currency)}
            </strong>{" "}
            — exact match!
          </span>
        </div>
      )}

      {/* Sticky Bottom Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E7DFD3] bg-[#F7F2EA]/95 backdrop-blur-md px-4 py-3">
        <div className="mx-auto flex max-w-lg items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] px-4 py-3 text-sm font-semibold text-[#57534E] hover:bg-white transition"
          >
            <ArrowLeft className="h-4 w-4" />
            Edit Split
          </button>
          <button
            type="button"
            onClick={onStartOver}
            className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#1C1917] px-5 py-3 text-sm font-bold text-white hover:bg-[#292524] transition"
          >
            <RotateCcw className="h-4 w-4" />
            New Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
