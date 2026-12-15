"use client";

import { useMemo, useState } from "react";
import { Search, Trash2, ExternalLink, TrendingUp, Utensils, Users, Receipt } from "lucide-react";
import { Language, SavedBill } from "@/lib/types";
import { formatMoney } from "@/lib/splitMath";
import { t } from "@/lib/i18n";

interface HistoryViewProps {
  lang: Language;
  bills: SavedBill[];
  onOpenBill: (bill: SavedBill) => void;
  onDeleteBill: (id: string) => void;
}

export default function HistoryView({ lang, bills, onOpenBill, onDeleteBill }: HistoryViewProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return bills;
    return bills.filter((b) => {
      const place = (b.receipt.restaurantName || "").toLowerCase();
      const group = (b.receipt.groupName || "").toLowerCase();
      const friends = b.people.join(" ").toLowerCase();
      return place.includes(q) || group.includes(q) || friends.includes(q);
    });
  }, [bills, query]);

  const analytics = useMemo(() => {
    const now = new Date();
    const curMonth = now.getMonth();
    const curYear = now.getFullYear();

    let totalAll = 0;
    let totalMonth = 0;
    let myMonthShare = 0;
    let myTotalShare = 0;
    const byPlace = new Map<string, number>();
    const byGroup = new Map<string, number>();

    for (const b of bills) {
      totalAll += b.grandTotal;
      const personal =
        typeof b.myShare === "number" && b.myShare > 0
          ? b.myShare
          : b.people.length > 0
            ? b.grandTotal / b.people.length
            : b.grandTotal;
      myTotalShare += personal;

      const d = new Date(b.createdAt);
      if (d.getMonth() === curMonth && d.getFullYear() === curYear) {
        totalMonth += b.grandTotal;
        myMonthShare += personal;
      }
      const place = b.receipt.restaurantName.trim() || "Other";
      byPlace.set(place, (byPlace.get(place) || 0) + b.grandTotal);

      const grp = b.receipt.groupName?.trim() || (lang === "ar" ? "عام" : "General");
      byGroup.set(grp, (byGroup.get(grp) || 0) + b.grandTotal);
    }

    const topPlaces = Array.from(byPlace.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const topGroups = Array.from(byGroup.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const primaryCurrency = bills[0]?.receipt.currency || "EGP";

    return {
      totalAll,
      totalMonth,
      myMonthShare,
      myTotalShare,
      avg: bills.length > 0 ? myTotalShare / bills.length : 0,
      topPlaces,
      topGroups,
      currency: primaryCurrency,
    };
  }, [bills, lang]);

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-center gap-2">
        <TrendingUp className="h-5 w-5 text-[#E85D04]" />
        <h1 className="text-lg font-bold text-[#1C1917]">{t(lang, "historyTitle")}</h1>
      </div>

      {/* KPI Cards — Personal Share Primary + Total Group Bills Secondary */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold text-[#78716C]">
            {lang === "ar" ? "مصروفك الشخصي الشهر ده" : "Your Share This Month"}
          </p>
          <p className="mt-1 font-mono text-lg font-bold text-[#E85D04]">
            {formatMoney(analytics.myMonthShare, analytics.currency)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#A8A29E]">
            {lang === "ar" ? "فواتير الجروبات:" : "Group bills:"}{" "}
            {formatMoney(analytics.totalMonth, analytics.currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold text-[#78716C]">
            {lang === "ar" ? "إجمالي مصروفك الشخصي" : "Your Total Personal Spend"}
          </p>
          <p className="mt-1 font-mono text-lg font-bold text-[#1C1917]">
            {formatMoney(analytics.myTotalShare, analytics.currency)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#A8A29E]">
            {lang === "ar" ? "إجمالي الجروبات:" : "Group total:"}{" "}
            {formatMoney(analytics.totalAll, analytics.currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold text-[#78716C]">{t(lang, "avgOuting")}</p>
          <p className="mt-1 font-mono text-base font-bold text-[#1C1917]">
            {formatMoney(analytics.avg, analytics.currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold text-[#78716C]">{t(lang, "billsCount")}</p>
          <p className="mt-1 font-mono text-base font-bold text-[#1C1917]">{bills.length}</p>
        </div>
      </div>

      {/* Top Restaurants & Group Charts */}
      {bills.length > 0 && (
        <div className="grid grid-cols-1 gap-3">
          <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-2.5 shadow-sm">
            <div className="flex items-center gap-2">
              <Utensils className="h-4 w-4 text-[#E85D04]" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#78716C]">
                {t(lang, "topPlaces")}
              </h2>
            </div>
            <div className="space-y-2">
              {analytics.topPlaces.map(([name, amt]) => {
                const maxAmt = analytics.topPlaces[0]?.[1] || 1;
                const pct = Math.max(8, Math.round((amt / maxAmt) * 100));
                return (
                  <div key={name} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-[#1C1917]">{name}</span>
                      <span className="font-mono text-[#E85D04]">
                        {formatMoney(amt, analytics.currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#F7F2EA] overflow-hidden">
                      <div className="h-full rounded-full bg-[#E85D04]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-2.5 shadow-sm">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#E85D04]" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#78716C]">
                {t(lang, "groupStats")}
              </h2>
            </div>
            <div className="space-y-2">
              {analytics.topGroups.map(([name, amt]) => {
                const maxAmt = analytics.topGroups[0]?.[1] || 1;
                const pct = Math.max(8, Math.round((amt / maxAmt) * 100));
                return (
                  <div key={name} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-[#1C1917]">{name}</span>
                      <span className="font-mono text-[#1C1917]">
                        {formatMoney(amt, analytics.currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#F7F2EA] overflow-hidden">
                      <div className="h-full rounded-full bg-[#1C1917]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="h-4 w-4 text-[#78716C] absolute start-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t(lang, "searchPlaceholder")}
          className="w-full rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] ps-10 pe-4 py-2.5 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:outline-none"
        />
      </div>

      {/* Saved Bills List */}
      <div className="space-y-2.5">
        <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#78716C]">
          {t(lang, "pastBills")} ({filtered.length})
        </h2>

        {filtered.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#DDD3C5] bg-[#FFFDF9] py-10 px-4 text-center space-y-2">
            <Receipt className="h-8 w-8 text-[#A8A29E] mx-auto" />
            <p className="text-xs text-[#78716C]">{t(lang, "noBillsYet")}</p>
          </div>
        ) : (
          filtered.map((bill) => (
            <div
              key={bill.id}
              className="rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 shadow-sm flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#1C1917] truncate">
                  {bill.receipt.restaurantName || "Dinner Split"}
                </p>
                <p className="text-xs text-[#78716C] mt-0.5 truncate">
                  {new Date(bill.createdAt).toLocaleDateString()} • {bill.people.join(", ") || "—"}
                </p>
                {bill.receipt.groupName && (
                  <span className="inline-block mt-1 rounded-full bg-[#FFEDD5] px-2 py-0.5 text-[10px] font-bold text-[#9A3412]">
                    {bill.receipt.groupName}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-sm font-bold text-[#E85D04]">
                  {formatMoney(bill.grandTotal, bill.receipt.currency)}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenBill(bill)}
                  className="rounded-xl bg-[#1C1917] p-2 text-white hover:bg-[#292524] transition"
                  title={t(lang, "openBill")}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteBill(bill.id)}
                  className="rounded-xl border border-[#E7DFD3] p-2 text-[#78716C] hover:bg-rose-50 hover:text-rose-600 transition"
                  title={t(lang, "deleteBill")}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
