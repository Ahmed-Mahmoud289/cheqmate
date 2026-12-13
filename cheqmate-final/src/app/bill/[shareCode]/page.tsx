"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { Check, Radio, ArrowLeft, Loader2, AlertCircle } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import { calculateSplit, formatMoney } from "@/lib/splitMath";
import { ReceiptData } from "@/lib/types";
import CheqMateLogo from "@/components/Logo";

interface SharedItemRow {
  id: string;
  name: string;
  quantity: number;
  price: number;
  split_mode: "equal" | "percentage" | "quantity";
  assigned_to: string[];
}

export default function SharedBillRoomPage({
  params,
}: {
  params: Promise<{ shareCode: string }>;
}) {
  const { shareCode } = use(params);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [people, setPeople] = useState<string[]>([]);
  const [myName, setMyName] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const loadBill = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Supabase is not configured on this deployment.");
      setLoading(false);
      return;
    }

    const { data, error: rpcErr } = await supabase.rpc("get_shared_bill", {
      p_share_code: shareCode,
    });

    if (rpcErr || !data?.bill) {
      setError("This shared bill room was not found or has expired.");
      setLoading(false);
      return;
    }

    const b = data.bill;
    const rows: SharedItemRow[] = Array.isArray(data.items) ? data.items : [];

    setReceipt({
      id: b.id,
      restaurantName: b.restaurant_name,
      currency: b.currency,
      tax: Number(b.tax) || 0,
      serviceCharge: Number(b.service_charge) || 0,
      deliveryFee: Number(b.delivery_fee) || 0,
      tip: Number(b.tip) || 0,
      discount: Number(b.discount) || 0,
      feeDistribution: b.fee_distribution || "proportional",
      taxMethod: b.tax_method || "parallel",
      splitBillEqually: Boolean(b.split_equally),
      payment: {
        paidBy: b.paid_by_name || "",
        instapayHandle: b.instapay_handle || "",
        vodafoneCash: b.vodafone_cash || "",
        paidStatus: b.paid_status || {},
      },
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        quantity: r.quantity,
        price: Number(r.price) || 0,
        splitMode: r.split_mode || "equal",
        assignedTo: Array.isArray(r.assigned_to) ? r.assigned_to : [],
      })),
    });
    setPeople(Array.isArray(b.participants) ? b.participants : []);
    setLoading(false);
  };

  useEffect(() => {
    loadBill();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`bill-room-${shareCode}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "bill_items" }, () => {
        setToast("Bill updated live!");
        setTimeout(() => setToast(null), 2000);
        loadBill();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareCode]);

  const handleToggleMyItem = async (itemId: string) => {
    const name = myName.trim();
    if (!name) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    await supabase.rpc("toggle_shared_item_person", {
      p_share_code: shareCode,
      p_item_id: itemId,
      p_person_name: name,
    });
    await loadBill();
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-[#F7F2EA] flex items-center justify-center p-6">
        <Loader2 className="h-8 w-8 animate-spin text-[#E85D04]" />
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="min-h-dvh bg-[#F7F2EA] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <AlertCircle className="h-10 w-10 text-[#E85D04]" />
        <p className="text-sm font-bold text-[#1C1917]">{error}</p>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-2xl bg-[#E85D04] px-5 py-2.5 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to CheqMate
        </Link>
      </div>
    );
  }

  const split = calculateSplit(receipt, people);

  return (
    <div className="min-h-dvh bg-[#F7F2EA] text-[#1C1917] pb-16">
      <header className="sticky top-0 z-20 border-b border-[#E7DFD3] bg-[#F7F2EA]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-2">
            <CheqMateLogo className="h-8 w-8" />
            <span className="font-bold text-sm">
              Cheq<span className="text-[#E85D04]">Mate</span> Live
            </span>
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800">
            <Radio className="h-3 w-3 animate-pulse" />
            Real-Time Room
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 pt-5 space-y-4">
        {toast && (
          <div className="rounded-2xl bg-[#1C1917] px-4 py-2 text-center text-xs font-bold text-white">
            {toast}
          </div>
        )}

        <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
          <div className="flex justify-between items-center">
            <h1 className="text-lg font-bold">{receipt.restaurantName}</h1>
            <span className="font-mono text-lg font-bold text-[#E85D04]">
              {formatMoney(split.grandTotal, receipt.currency)}
            </span>
          </div>
          <div>
            <label className="text-xs font-bold text-[#78716C]">
              Enter your name to tap your own items:
            </label>
            <input
              type="text"
              value={myName}
              onChange={(e) => setMyName(e.target.value)}
              placeholder="e.g. Sara"
              className="mt-1 w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA] px-3 py-2 text-sm font-semibold focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Collaborative Items */}
        <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 divide-y divide-dashed divide-[#E7DFD3] shadow-sm">
          {receipt.items.map((item) => {
            const mine = myName.trim() !== "" && item.assignedTo.includes(myName.trim());
            return (
              <div key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold">{item.name}</p>
                  <p className="text-xs text-[#78716C]">
                    {item.assignedTo.length > 0 ? item.assignedTo.join(", ") : "Unassigned"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold">
                    {formatMoney(item.price, receipt.currency)}
                  </span>
                  <button
                    type="button"
                    disabled={!myName.trim()}
                    onClick={() => handleToggleMyItem(item.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                      mine
                        ? "bg-[#E85D04] text-white"
                        : "border border-[#E7DFD3] bg-[#F7F2EA] text-[#1C1917]"
                    }`}
                  >
                    {mine ? <Check className="h-4 w-4" /> : "Mine"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Totals */}
        <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-2 shadow-sm">
          <h2 className="font-mono text-xs font-bold uppercase text-[#78716C]">Live Split Totals</h2>
          {split.people.map((p) => (
            <div key={p.name} className="flex justify-between text-sm font-bold">
              <span>{p.name}</span>
              <span className="font-mono text-[#E85D04]">
                {formatMoney(p.total, receipt.currency)}
              </span>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
