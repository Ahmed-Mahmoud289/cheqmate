"use client";

import { Plus, Trash2, ArrowRight, ArrowLeft, AlertTriangle } from "lucide-react";
import { CURRENCIES, FeeDistributionMode, Language, ReceiptData, ReceiptItem, TaxMethod } from "@/lib/types";
import {
  calculateSplit,
  formatMoney,
  getGrandTotal,
  getItemsSubtotal,
  updateReceiptItemQuantity,
} from "@/lib/splitMath";
import { t } from "@/lib/i18n";

interface StepReviewProps {
  lang: Language;
  receipt: ReceiptData;
  onChange: (updated: ReceiptData) => void;
  onBack: () => void;
  onNext: () => void;
}

export default function StepReview({ lang, receipt, onChange, onBack, onNext }: StepReviewProps) {
  const subtotal = getItemsSubtotal(receipt.items);
  const grandTotal = getGrandTotal(receipt);
  const { audit } = calculateSplit(receipt);

  const updateItem = (id: string, patch: Partial<ReceiptItem>) => {
    onChange({
      ...receipt,
      items: receipt.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  };

  const removeItem = (id: string) => {
    onChange({
      ...receipt,
      items: receipt.items.filter((item) => item.id !== id),
    });
  };

  const addItem = () => {
    const newItem: ReceiptItem = {
      id: `item-${Date.now()}`,
      name: "",
      quantity: 1,
      price: 0,
      assignedTo: [],
      splitMode: "equal",
    };
    onChange({ ...receipt, items: [...receipt.items, newItem] });
  };

  const applyQuickPercent = (field: "tax" | "serviceCharge" | "tip", pct: number) => {
    const base =
      field === "tax" && receipt.taxMethod === "compound"
        ? subtotal + (Number(receipt.serviceCharge) || 0)
        : subtotal;
    const amount = Math.round(((base * pct) / 100) * 100) / 100;
    onChange({ ...receipt, [field]: amount });
  };

  const validItemsCount = receipt.items.filter((i) => i.name.trim() && i.price > 0).length;

  return (
    <div className="space-y-4 pb-24">
      {/* Receipt Audit Warning */}
      {(audit.subtotalMismatch || audit.totalMismatch) && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] p-3.5 text-xs text-[#9A3412]">
          <AlertTriangle className="h-4 w-4 text-[#E85D04] shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">{t(lang, "receiptMismatchTitle")}</p>
            <p className="mt-0.5">{t(lang, "receiptMismatchDesc")}</p>
            {audit.totalMismatch && receipt.detectedTotal ? (
              <p className="mt-1 font-mono font-semibold">
                Printed: {formatMoney(receipt.detectedTotal, receipt.currency)} vs Calculated:{" "}
                {formatMoney(grandTotal, receipt.currency)}
              </p>
            ) : null}
          </div>
        </div>
      )}

      <div>
        <div className="rounded-t-3xl border border-b-0 border-[#E7DFD3] bg-[#FFFDF9] p-4 sm:p-5 space-y-5 shadow-sm">
          {/* Restaurant, Group, Currency */}
          <div className="space-y-2.5 border-b border-dashed border-[#DDD3C5] pb-4">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#78716C]">
                  {t(lang, "restaurantLabel")}
                </label>
                <input
                  type="text"
                  value={receipt.restaurantName}
                  onChange={(e) => onChange({ ...receipt, restaurantName: e.target.value })}
                  placeholder={lang === "ar" ? "مثلاً: مطعم النيل" : "e.g. Friday Dinner"}
                  className="mt-1 w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-sm font-semibold text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#78716C]">
                  {t(lang, "currencyLabel")}
                </label>
                <select
                  value={receipt.currency}
                  onChange={(e) => onChange({ ...receipt, currency: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-2.5 py-2 font-mono text-sm font-semibold text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#78716C]">
                {t(lang, "groupLabel")}
              </label>
              <input
                type="text"
                value={receipt.groupName || ""}
                onChange={(e) => onChange({ ...receipt, groupName: e.target.value })}
                placeholder={lang === "ar" ? "مثلاً: شلة الجامعة / العيلة" : "e.g. College Crew / Work Lunch"}
                className="mt-1 w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs font-medium text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#78716C]">
                {t(lang, "itemsHeading")} ({receipt.items.length})
              </h2>
              <button
                type="button"
                onClick={addItem}
                className="inline-flex items-center gap-1 rounded-xl bg-[#FFEDD5] px-3 py-1.5 text-xs font-bold text-[#9A3412] hover:bg-[#FED7AA] transition"
              >
                <Plus className="h-3.5 w-3.5" />
                {t(lang, "addItem")}
              </button>
            </div>

            <div className="space-y-2">
              {receipt.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2 rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-2"
                >
                  <input
                    type="number"
                    min={1}
                    value={item.quantity || ""}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isFinite(val) || val < 1) return;
                      onChange(updateReceiptItemQuantity(receipt, item.id, val));
                    }}
                    aria-label="Quantity"
                    className="w-10 rounded-lg border border-[#E7DFD3] bg-white px-1 py-1.5 text-center font-mono text-xs font-bold text-[#1C1917] focus:border-[#E85D04] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => updateItem(item.id, { name: e.target.value })}
                    placeholder={lang === "ar" ? "اسم الصنف" : "Item name"}
                    className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-1.5 text-sm font-medium text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E7DFD3] focus:bg-white focus:outline-none"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={item.price === 0 ? "" : item.price}
                    onChange={(e) =>
                      updateItem(item.id, { price: Math.max(0, Number(e.target.value) || 0) })
                    }
                    placeholder="0.00"
                    aria-label="Price"
                    className="w-24 rounded-lg border border-[#E7DFD3] bg-white px-2.5 py-1.5 text-end font-mono tabular-nums text-sm font-bold text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="rounded-lg p-1.5 text-[#A8A29E] hover:bg-rose-50 hover:text-rose-600 transition"
                    aria-label="Delete item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}

              {receipt.items.length === 0 && (
                <div className="rounded-2xl border border-dashed border-[#DDD3C5] py-8 text-center text-xs text-[#78716C]">
                  {t(lang, "noItemsYet")}
                </div>
              )}
            </div>
          </div>

          {/* Financial Charges & Methods */}
          <div className="border-t border-dashed border-[#DDD3C5] pt-4 space-y-3.5">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#78716C]">
              {t(lang, "extrasHeading")}
            </h2>

            <div className="grid grid-cols-2 gap-3">
              {/* Tax */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#57534E]">{t(lang, "taxLabel")}</label>
                  <button
                    type="button"
                    onClick={() => applyQuickPercent("tax", 14)}
                    className="rounded-md bg-[#FFEDD5] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9A3412] hover:bg-[#FED7AA]"
                  >
                    +14%
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={receipt.tax || ""}
                  onChange={(e) =>
                    onChange({ ...receipt, tax: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-end font-mono tabular-nums text-sm font-semibold text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Service */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#57534E]">{t(lang, "serviceLabel")}</label>
                  <button
                    type="button"
                    onClick={() => applyQuickPercent("serviceCharge", 12)}
                    className="rounded-md bg-[#FFEDD5] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9A3412] hover:bg-[#FED7AA]"
                  >
                    +12%
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={receipt.serviceCharge || ""}
                  onChange={(e) =>
                    onChange({
                      ...receipt,
                      serviceCharge: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-end font-mono tabular-nums text-sm font-semibold text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Delivery Fee */}
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#57534E]">
                  {t(lang, "deliveryLabel")}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={receipt.deliveryFee || ""}
                  onChange={(e) =>
                    onChange({ ...receipt, deliveryFee: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-end font-mono tabular-nums text-sm font-semibold text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Tip */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#57534E]">{t(lang, "tipLabel")}</label>
                  <button
                    type="button"
                    onClick={() => applyQuickPercent("tip", 10)}
                    className="rounded-md bg-[#FFEDD5] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9A3412] hover:bg-[#FED7AA]"
                  >
                    +10%
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={receipt.tip || ""}
                  onChange={(e) =>
                    onChange({ ...receipt, tip: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-end font-mono tabular-nums text-sm font-semibold text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Discount */}
              <div className="col-span-2 space-y-1">
                <label className="block text-xs font-medium text-[#57534E]">
                  {t(lang, "discountLabel")}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={receipt.discount || ""}
                  onChange={(e) =>
                    onChange({ ...receipt, discount: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-end font-mono tabular-nums text-sm font-semibold text-emerald-700 focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Fee distribution & Tax calculation methods */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div className="rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-2.5">
                <p className="text-[11px] font-bold text-[#78716C] mb-1.5">
                  {t(lang, "feeDistLabel")}
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {(["proportional", "equal"] as FeeDistributionMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChange({ ...receipt, feeDistribution: m })}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                        (receipt.feeDistribution || "proportional") === m
                          ? "bg-[#E85D04] text-white"
                          : "bg-white text-[#57534E] border border-[#E7DFD3]"
                      }`}
                    >
                      {m === "proportional" ? t(lang, "proportional") : t(lang, "equalSplit")}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-2.5">
                <p className="text-[11px] font-bold text-[#78716C] mb-1.5">
                  {t(lang, "taxMethodLabel")}
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {(["parallel", "compound"] as TaxMethod[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChange({ ...receipt, taxMethod: m })}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                        (receipt.taxMethod || "parallel") === m
                          ? "bg-[#1C1917] text-white"
                          : "bg-white text-[#57534E] border border-[#E7DFD3]"
                      }`}
                    >
                      {m === "parallel" ? t(lang, "taxParallel") : t(lang, "taxCompound")}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Totals Footer */}
            <div className="border-t border-dashed border-[#DDD3C5] pt-3 space-y-1 text-sm">
              <div className="flex justify-between text-[#78716C]">
                <span>{t(lang, "itemsSubtotal")}</span>
                <span className="font-mono tabular-nums font-medium">
                  {formatMoney(subtotal, receipt.currency)}
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-[#1C1917]">
                <span>{t(lang, "grandTotal")}</span>
                <span className="font-mono tabular-nums text-[#E85D04]">
                  {formatMoney(grandTotal, receipt.currency)}
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="receipt-zigzag" />
      </div>

      {/* Sticky Bottom Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E7DFD3] bg-[#F7F2EA]/95 backdrop-blur-md px-4 py-3">
        <div className="mx-auto flex max-w-lg items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] px-4 py-3 text-sm font-semibold text-[#57534E] hover:bg-white transition"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            {t(lang, "back")}
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={validItemsCount === 0}
            className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#E85D04] px-5 py-3 text-sm font-bold text-white hover:bg-[#D45303] disabled:opacity-40 active:scale-[0.99] transition shadow-sm"
          >
            {t(lang, "nextAssign")}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </button>
        </div>
      </div>
    </div>
  );
}
