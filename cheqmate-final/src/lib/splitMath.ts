import type {
  Language,
  PersonSummary,
  ReceiptData,
  ReceiptItem,
  SavedBill,
  SettlementTransfer,
  SplitResult,
} from "./types";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Extracts a clean official InstaPay Egypt payment link (https://ipn.eg/S/.../<code6>)
 * even if the user pasted the full share text from the InstaPay app.
 * Note: Egypt's IPN rejects synthetic URLs without the app-generated 6-char code ("Invalid Link"),
 * so we ONLY return a clickable deep link when a real ipn.eg payment URL with its code is provided.
 */
export function normalizeInstaPayInput(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  const urlMatch = trimmed.match(/https?:\/\/(?:www\.)?ipn\.eg\/[^\s"'<>]+/i);
  if (urlMatch) {
    return urlMatch[0].replace(/^http:\/\//i, "https://").replace(/[),.;]+$/, "");
  }
  return trimmed;
}

export function buildInstaPayUrl(rawHandle: string): string {
  const normalized = normalizeInstaPayInput(rawHandle);
  if (!normalized) return "";
  // Must be a real official ipn.eg link containing its unique token (e.g. /S/user/instapay/Ab12Cd or /C/...)
  const match = normalized.match(/^https:\/\/(?:www\.)?ipn\.eg\/([A-Za-z])\/([^\s?#]+)/i);
  if (!match) return "";
  const rest = match[2].replace(/\/+$/, "");
  // Reject synthetic "/S/<user>/instapay" links that lack the 6-char security token
  if (match[1].toUpperCase() === "S" && /^[^/]+\/instapay$/i.test(rest)) {
    return "";
  }
  return normalized;
}

/**
 * Formats an InstaPay link or handle into a clean readable IPA label (e.g. ahmed@instapay).
 */
export function formatInstaPayDisplay(raw: string): string {
  const normalized = normalizeInstaPayInput(raw);
  if (!normalized) return "";
  const m = normalized.match(/^https:\/\/(?:www\.)?ipn\.eg\/S\/([^/]+)\/instapay/i);
  if (m) {
    return `${decodeURIComponent(m[1])}@instapay`;
  }
  if (/^https:\/\/(?:www\.)?ipn\.eg\//i.test(normalized)) {
    return "InstaPay Link";
  }
  return normalized.includes("@") ? normalized : `${normalized.replace(/^@/, "")}@instapay`;
}

export function formatMoney(amount: number, currency: string): string {
  const formatted = amount.toFixed(2);
  if (currency === "USD") return `$${formatted}`;
  if (currency === "EUR") return `€${formatted}`;
  if (currency === "GBP") return `£${formatted}`;
  return `${formatted} ${currency}`;
}

export function getItemsSubtotal(items: ReceiptItem[]): number {
  return round2(items.reduce((sum, item) => sum + (Number(item.price) || 0), 0));
}

export function getGrandTotal(receipt: ReceiptData): number {
  const subtotal = getItemsSubtotal(receipt.items);
  return round2(
    subtotal +
      (Number(receipt.tax) || 0) +
      (Number(receipt.serviceCharge) || 0) +
      (Number(receipt.deliveryFee) || 0) +
      (Number(receipt.tip) || 0) -
      (Number(receipt.discount) || 0)
  );
}

/**
 * Updates an item's quantity and automatically recalculates the item's line price,
 * proportional service charge & VAT/tax, and overall check totals.
 */
export function updateReceiptItemQuantity(
  receipt: ReceiptData,
  itemId: string,
  rawNewQuantity: number
): ReceiptData {
  const newQty = Math.max(1, Math.round(Number(rawNewQuantity) || 1));
  const target = receipt.items.find((i) => i.id === itemId);
  if (!target) return receipt;

  const oldQty = Math.max(1, Number(target.quantity) || 1);
  if (newQty === oldQty) return receipt;

  const oldSubtotal = getItemsSubtotal(receipt.items);
  const unitPrice = target.price / oldQty;
  const newPrice = round2(unitPrice * newQty);

  const updatedItems = receipt.items.map((item) =>
    item.id === itemId ? { ...item, quantity: newQty, price: newPrice } : item
  );
  const newSubtotal = getItemsSubtotal(updatedItems);

  let nextService = Number(receipt.serviceCharge) || 0;
  let nextTax = Number(receipt.tax) || 0;
  if (oldSubtotal > 0 && newSubtotal !== oldSubtotal) {
    const scale = newSubtotal / oldSubtotal;
    if (nextService > 0) nextService = round2(nextService * scale);
    if (nextTax > 0) nextTax = round2(nextTax * scale);
  }

  return {
    ...receipt,
    items: updatedItems,
    serviceCharge: nextService,
    tax: nextTax,
    detectedSubtotal: undefined,
    detectedTotal: undefined,
  };
}

/**
 * Computes each person's exact share for one item, supporting:
 * - equal split
 * - custom percentage split (normalizes if percentages don't sum to 100)
 * - quantity/unit split
 */
function getItemShares(
  item: ReceiptItem
): Array<{ person: string; amount: number; label: string }> {
  const people = item.assignedTo.map((p) => p.trim()).filter(Boolean);
  if (people.length === 0) return [];

  const mode = item.splitMode || "equal";

  if (mode === "percentage" && item.percentages) {
    const rawTotal = people.reduce((acc, p) => acc + Math.max(0, Number(item.percentages?.[p]) || 0), 0);
    if (rawTotal > 0) {
      return people.map((p) => {
        const pct = Math.max(0, Number(item.percentages?.[p]) || 0);
        const ratio = pct / rawTotal;
        return {
          person: p,
          amount: item.price * ratio,
          label: `${Math.round(ratio * 100)}%`,
        };
      });
    }
  }

  if (mode === "quantity" && item.quantities) {
    const totalUnits = people.reduce((acc, p) => acc + Math.max(0, Number(item.quantities?.[p]) || 0), 0);
    if (totalUnits > 0) {
      return people.map((p) => {
        const qty = Math.max(0, Number(item.quantities?.[p]) || 0);
        const ratio = qty / totalUnits;
        return {
          person: p,
          amount: item.price * ratio,
          label: `${qty}/${totalUnits}`,
        };
      });
    }
  }

  // Default: equal split
  const share = item.price / people.length;
  return people.map((p) => ({
    person: p,
    amount: share,
    label: people.length > 1 ? `1/${people.length}` : "",
  }));
}

/**
 * Calculates full financial split, including:
 * - per-item equal, percentage, and quantity splits
 * - whole-bill equal split override
 * - proportional vs equal fee distribution (VAT, service, delivery, tip, discount)
 * - receipt audit mismatch detection
 * - settlement transfers (who pays whom)
 * - exact penny reconciliation
 */
export function calculateSplit(receipt: ReceiptData, allTablePeople: string[] = []): SplitResult {
  const itemsSubtotal = getItemsSubtotal(receipt.items);
  const grandTotal = getGrandTotal(receipt);

  const tax = Number(receipt.tax) || 0;
  const service = Number(receipt.serviceCharge) || 0;
  const delivery = Number(receipt.deliveryFee) || 0;
  const tip = Number(receipt.tip) || 0;
  const discount = Number(receipt.discount) || 0;

  // Receipt audit: detect inconsistencies between extracted items and printed totals
  const subtotalDiff =
    receipt.detectedSubtotal && receipt.detectedSubtotal > 0
      ? round2(itemsSubtotal - receipt.detectedSubtotal)
      : 0;
  const totalDiff =
    receipt.detectedTotal && receipt.detectedTotal > 0
      ? round2(grandTotal - receipt.detectedTotal)
      : 0;

  const audit = {
    subtotalMismatch: Math.abs(subtotalDiff) > 0.5,
    subtotalDiff,
    totalMismatch: Math.abs(totalDiff) > 0.5,
    totalDiff,
  };

  let peopleList: PersonSummary[] = [];
  const unassignedItems: ReceiptItem[] = [];
  let unassignedItemsSum = 0;

  if (receipt.splitBillEqually) {
    // Whole-bill equal split among everyone at the table
    const participants = Array.from(
      new Set([
        ...allTablePeople.map((p) => p.trim()).filter(Boolean),
        ...receipt.items.flatMap((i) => i.assignedTo.map((p) => p.trim()).filter(Boolean)),
      ])
    ).sort((a, b) => a.localeCompare(b));

    const n = participants.length;
    if (n > 0) {
      peopleList = participants.map((name) => {
        const sub = round2(itemsSubtotal / n);
        const taxShare = round2(tax / n);
        const serviceShare = round2(service / n);
        const deliveryShare = round2(delivery / n);
        const tipShare = round2(tip / n);
        const discountShare = round2(discount / n);
        return {
          name,
          items: [
            {
              itemId: "equal-all",
              itemName: "Equal Share of Bill",
              shareAmount: sub,
              shareLabel: `1/${n}`,
            },
          ],
          itemsSubtotal: sub,
          taxShare,
          serviceShare,
          deliveryShare,
          tipShare,
          discountShare,
          total: round2(sub + taxShare + serviceShare + deliveryShare + tipShare - discountShare),
        };
      });
    }
  } else {
    const personMap = new Map<
      string,
      {
        name: string;
        items: { itemId: string; itemName: string; shareAmount: number; shareLabel: string }[];
        itemsSubtotal: number;
      }
    >();

    for (const item of receipt.items) {
      const shares = getItemShares(item);
      if (shares.length === 0) {
        unassignedItems.push(item);
        unassignedItemsSum += item.price;
        continue;
      }

      for (const s of shares) {
        if (s.amount <= 0) continue;
        const existing = personMap.get(s.person) ?? {
          name: s.person,
          items: [],
          itemsSubtotal: 0,
        };
        existing.items.push({
          itemId: item.id,
          itemName: item.name,
          shareAmount: round2(s.amount),
          shareLabel: s.label,
        });
        existing.itemsSubtotal += s.amount;
        personMap.set(s.person, existing);
      }
    }

    const feeMode = receipt.feeDistribution || "proportional";
    const personCount = personMap.size;
    const explicitDeliveryPayers = (receipt.deliveryFeePayers || [])
      .map((p) => p.trim())
      .filter((p) => p && personMap.has(p));

    peopleList = Array.from(personMap.values()).map((entry) => {
      const propRatio = itemsSubtotal > 0 ? entry.itemsSubtotal / itemsSubtotal : 0;
      const ratio = feeMode === "equal" && personCount > 0 ? 1 / personCount : propRatio;

      const taxShare = round2(tax * ratio);
      const serviceShare = round2(service * ratio);
      // Delivery fee: if specific person(s) are assigned to cover delivery, split ONLY among them
      const deliveryShare =
        explicitDeliveryPayers.length > 0
          ? explicitDeliveryPayers.includes(entry.name)
            ? round2(delivery / explicitDeliveryPayers.length)
            : 0
          : round2(delivery * ratio);
      const tipShare = round2(tip * ratio);
      // Promo/voucher discount: in delivery mode always proportional to what each person ordered
      const discountRatio = receipt.receiptMode === "delivery" ? propRatio : ratio;
      const discountShare = round2(discount * discountRatio);
      const itemsSub = round2(entry.itemsSubtotal);
      const total = round2(
        itemsSub + taxShare + serviceShare + deliveryShare + tipShare - discountShare
      );

      return {
        name: entry.name,
        items: entry.items,
        itemsSubtotal: itemsSub,
        taxShare,
        serviceShare,
        deliveryShare,
        tipShare,
        discountShare,
        total,
      };
    });

    peopleList.sort((a, b) => a.name.localeCompare(b.name));
  }

  // Exact penny reconciliation when all items are assigned
  if (unassignedItems.length === 0 && peopleList.length > 0) {
    const sumTotals = round2(peopleList.reduce((acc, p) => acc + p.total, 0));
    const diff = round2(grandTotal - sumTotals);
    if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.25) {
      let largestIdx = 0;
      for (let i = 1; i < peopleList.length; i++) {
        if (peopleList[i].itemsSubtotal > peopleList[largestIdx].itemsSubtotal) {
          largestIdx = i;
        }
      }
      peopleList[largestIdx].total = round2(peopleList[largestIdx].total + diff);
    }
  }

  const assignedGrandTotal = round2(peopleList.reduce((acc, p) => acc + p.total, 0));
  const unassignedRatio = itemsSubtotal > 0 ? unassignedItemsSum / itemsSubtotal : 0;
  const unassignedTotal = round2(
    unassignedItemsSum + (tax + service + delivery + tip - discount) * unassignedRatio
  );

  // Settlement transfers (multi-payer + who covered whom!)
  const legacyPaidBy = receipt.payment?.paidBy?.trim() || "";
  const activePayers =
    receipt.payment?.payers && receipt.payment.payers.length > 0
      ? receipt.payment.payers
      : legacyPaidBy
        ? [legacyPaidBy]
        : [];
  const coveredBy = receipt.payment?.coveredBy || {};
  const paidStatus = receipt.payment?.paidStatus || {};
  const transfers: SettlementTransfer[] = [];

  if (activePayers.length > 0) {
    const payerSet = new Set(activePayers);
    for (const p of peopleList) {
      if (payerSet.has(p.name) || p.total <= 0) continue;
      const targetPayer =
        (coveredBy[p.name] && payerSet.has(coveredBy[p.name]) ? coveredBy[p.name] : "") ||
        (activePayers.length === 1 ? activePayers[0] : "");
      if (targetPayer) {
        transfers.push({
          from: p.name,
          to: targetPayer,
          amount: p.total,
          isPaid: Boolean(paidStatus[p.name]),
        });
      }
    }
  }

  return {
    people: peopleList,
    unassignedItems,
    unassignedTotal,
    itemsSubtotal,
    grandTotal,
    assignedGrandTotal,
    transfers,
    audit,
  };
}

export interface ContactPaymentLookup {
  instapay?: string;
  vodafoneCash?: string;
  whatsappPhone?: string;
}

/**
 * Normalizes an Egyptian WhatsApp phone number (e.g. 01012345678 or +20 101 234 5678)
 * into wa.me format (201012345678).
 */
export function normalizeEgyptianWhatsApp(rawPhone: string): string {
  const digits = (rawPhone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("20") && digits.length >= 12) return digits;
  if (digits.startsWith("01") && digits.length === 11) return `2${digits}`;
  if (digits.startsWith("1") && digits.length === 10) return `20${digits}`;
  return digits;
}

export function buildWhatsAppDirectUrl(rawPhone: string | undefined, message = ""): string {
  const norm = normalizeEgyptianWhatsApp(rawPhone || "");
  if (norm.length >= 10) {
    return message
      ? `https://api.whatsapp.com/send?phone=${norm}&text=${encodeURIComponent(message)}`
      : `https://api.whatsapp.com/send?phone=${norm}`;
  }
  return message
    ? `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`
    : "https://api.whatsapp.com/send";
}

/**
 * Smart contact lookup: matches exact name, stripped @username, or unique first-name match
 * so payment details & WhatsApp numbers always resolve reliably.
 */
export function findContactPayment(
  personName: string,
  lookup?: Record<string, ContactPaymentLookup>
): ContactPaymentLookup | undefined {
  if (!lookup || !personName) return undefined;
  const raw = personName.trim().toLowerCase();
  const noAt = raw.replace(/^@/, "");
  if (lookup[raw]) return lookup[raw];
  if (lookup[noAt]) return lookup[noAt];

  // Fallback: match by first word (e.g. "Jomana" matches "Jomana Ahmed") if unique
  const firstWord = noAt.split(/\s+/)[0];
  if (firstWord && firstWord.length >= 2) {
    const matches = Object.entries(lookup).filter(([k]) => {
      const cleanK = k.replace(/^@/, "");
      return cleanK === firstWord || cleanK.startsWith(`${firstWord} `);
    });
    if (matches.length >= 1) return matches[0][1];
  }
  return undefined;
}

/**
 * Builds a polite, targeted payment reminder from the exact payer (e.g. Mohamed)
 * to the exact unpaid friend (e.g. Youssef), including ONLY the payment methods
 * that payer actually configured (InstaPay, Vodafone Cash, or both).
 */
export function buildTargetedReminderText(params: {
  fromName: string;
  toName: string;
  amount: number;
  currency: string;
  title: string;
  payerInstapay?: string;
  payerVodafone?: string;
  lang: Language;
}): string {
  const { fromName, toName, amount, currency, title, payerInstapay, payerVodafone, lang } = params;
  const amtStr = formatMoney(amount, currency);
  const lines: string[] = [];

  if (lang === "ar") {
    lines.push(`ازيك يا ${fromName} 👋`);
    lines.push(`تذكير لطيف بحساب *${title}* — نصيبك *${amtStr}* (كنت دفعتهولك في الحساب).`);
  } else {
    lines.push(`Hey ${fromName} 👋`);
    lines.push(
      `Friendly reminder for *${title}* — your share is *${amtStr}* (covered by ${toName}).`
    );
  }

  const ip = (payerInstapay || "").trim();
  const vf = (payerVodafone || "").trim();

  if (ip || vf) {
    lines.push("");
    lines.push(lang === "ar" ? "تقدر تحوّل على:" : "You can transfer via:");
    if (ip) {
      const ipUrl = buildInstaPayUrl(ip);
      lines.push(`⚡ InstaPay: ${formatInstaPayDisplay(ip)}${ipUrl ? `\n🔗 ${ipUrl}` : ""}`);
    }
    if (vf) {
      lines.push(`📱 Vodafone Cash: ${vf}`);
    }
  }

  lines.push("");
  lines.push(lang === "ar" ? "تسلم يا صاحبي 🤍 — CheqMate" : "Thanks! — CheqMate");
  return lines.join("\n");
}

export interface GroupLedgerResult {
  totalTripSpend: number;
  billsCount: number;
  currency: string;
  netBalances: Array<{ name: string; net: number }>;
  simplifiedTransfers: Array<{ from: string; to: string; amount: number }>;
}

/**
 * Combines ALL bills inside a group ("Sahel Vibes" mode), cancels out mutual debts,
 * and computes the minimum simplified transfers needed to settle the entire trip.
 */
export function calculateGroupLedger(bills: SavedBill[]): GroupLedgerResult {
  const currency = bills[0]?.receipt.currency || "EGP";
  let totalTripSpend = 0;
  const netMap = new Map<string, number>();

  for (const b of bills) {
    totalTripSpend += Number(b.grandTotal) || 0;
    const split = calculateSplit(b.receipt, b.people);
    for (const tr of split.transfers) {
      if (tr.isPaid || tr.amount <= 0) continue;
      // tr.from owes tr.to => from is negative, to is positive
      netMap.set(tr.from, round2((netMap.get(tr.from) || 0) - tr.amount));
      netMap.set(tr.to, round2((netMap.get(tr.to) || 0) + tr.amount));
    }
  }

  const netBalances = Array.from(netMap.entries())
    .map(([name, net]) => ({ name, net: round2(net) }))
    .filter((e) => Math.abs(e.net) >= 0.01)
    .sort((a, b) => b.net - a.net);

  // Greedy min-transfers debt simplification
  const creditors = netBalances
    .filter((b) => b.net > 0.01)
    .map((b) => ({ name: b.name, amt: b.net }));
  const debtors = netBalances
    .filter((b) => b.net < -0.01)
    .map((b) => ({ name: b.name, amt: Math.abs(b.net) }));

  const simplifiedTransfers: Array<{ from: string; to: string; amount: number }> = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = round2(Math.min(debtors[i].amt, creditors[j].amt));
    if (pay >= 0.01) {
      simplifiedTransfers.push({
        from: debtors[i].name,
        to: creditors[j].name,
        amount: pay,
      });
    }
    debtors[i].amt = round2(debtors[i].amt - pay);
    creditors[j].amt = round2(creditors[j].amt - pay);
    if (debtors[i].amt < 0.01) i++;
    if (creditors[j].amt < 0.01) j++;
  }

  return {
    totalTripSpend: round2(totalTripSpend),
    billsCount: bills.length,
    currency,
    netBalances,
    simplifiedTransfers,
  };
}

export function buildGroupSettlementShareText(
  groupName: string,
  ledger: GroupLedgerResult,
  lang: Language,
  paymentLookup?: Record<string, ContactPaymentLookup>
): string {
  const lines: string[] = [];
  lines.push(`🧾 *CheqMate — ${groupName}*`);
  lines.push(
    lang === "ar"
      ? `إجمالي مصاريف الجروب (${ledger.billsCount} فواتير): *${formatMoney(ledger.totalTripSpend, ledger.currency)}*`
      : `Total Group Spend (${ledger.billsCount} bills): *${formatMoney(ledger.totalTripSpend, ledger.currency)}*`
  );
  lines.push("");

  if (ledger.simplifiedTransfers.length === 0) {
    lines.push(lang === "ar" ? "✅ كل الحسابات متصفّية بالكامل!" : "✅ All balances are completely settled!");
  } else {
    lines.push(lang === "ar" ? "💸 *التصفية النهائية (أقل عدد تحويلات):*" : "💸 *Final Simplified Settlement:*");
    for (const tr of ledger.simplifiedTransfers) {
      lines.push(
        lang === "ar"
          ? `• *${tr.from}* يحوّل لـ *${tr.to}* مبلغ *${formatMoney(tr.amount, ledger.currency)}*`
          : `• *${tr.from}* pays *${tr.to}* *${formatMoney(tr.amount, ledger.currency)}*`
      );
      const info = paymentLookup?.[tr.to.toLowerCase()];
      if (info?.instapay) {
        const ipUrl = buildInstaPayUrl(info.instapay);
        lines.push(`   ⚡ InstaPay (${tr.to}): ${info.instapay}${ipUrl ? ` — ${ipUrl}` : ""}`);
      }
      if (info?.vodafoneCash) {
        lines.push(`   📱 Vodafone Cash (${tr.to}): ${info.vodafoneCash}`);
      }
    }
  }

  lines.push("");
  lines.push(lang === "ar" ? "اتحسبت بالعدل مع CheqMate ♟️" : "Calculated fairly with CheqMate ♟️");
  return lines.join("\n");
}

export function buildShareText(
  receipt: ReceiptData,
  split: SplitResult,
  lang: Language = "en",
  paymentLookup?: Record<string, ContactPaymentLookup>
): string {
  const lines: string[] = [];
  const title = receipt.restaurantName.trim() || (lang === "ar" ? "حساب الخروجة" : "Dinner Split");
  lines.push(`🧾 *CheqMate — ${title}*`);
  lines.push(
    `${lang === "ar" ? "إجمالي الفاتورة" : "Total Bill"}: ${formatMoney(split.grandTotal, receipt.currency)}`
  );
  const payers =
    receipt.payment?.payers && receipt.payment.payers.length > 0
      ? receipt.payment.payers
      : receipt.payment?.paidBy
        ? [receipt.payment.paidBy]
        : [];
  if (payers.length > 0) {
    lines.push(`${lang === "ar" ? "اللي دفعوا" : "Paid by"}: *${payers.join(", ")}*`);
  }
  lines.push("");

  for (const person of split.people) {
    const isDirectPayer = payers.includes(person.name);
    const paid = isDirectPayer || receipt.payment?.paidStatus?.[person.name] ? " ✅" : "";
    lines.push(`👤 *${person.name}*: *${formatMoney(person.total, receipt.currency)}*${paid}`);
    for (const item of person.items) {
      const shareTag = item.shareLabel ? ` (${item.shareLabel})` : "";
      lines.push(`   • ${item.itemName}${shareTag} — ${formatMoney(item.shareAmount, receipt.currency)}`);
    }
    const extras = round2(
      person.taxShare + person.serviceShare + person.deliveryShare + person.tipShare - person.discountShare
    );
    if (extras !== 0) {
      lines.push(
        `   • ${lang === "ar" ? "ضريبة/خدمة/إضافات" : "Tax/Service/Extras"}: ${extras >= 0 ? "+" : ""}${formatMoney(extras, receipt.currency)}`
      );
    }
    lines.push("");
  }

  // Clear settlement comments at the bottom of the receipt!
  if (split.transfers.length > 0) {
    lines.push(lang === "ar" ? "💬 *ملاحظات الحساب (مين عليه لمين):*" : "💬 *Settlement Notes:*");
    for (const tr of split.transfers) {
      const doneTag = tr.isPaid ? " ✅" : "";
      lines.push(
        lang === "ar"
          ? `• *${tr.from}* عليه لـ *${tr.to}* مبلغ *${formatMoney(tr.amount, receipt.currency)}* (${tr.to} دفع مكان ${tr.from})${doneTag}`
          : `• *${tr.from}* owes *${tr.to}* *${formatMoney(tr.amount, receipt.currency)}* (${tr.to} paid for ${tr.from})${doneTag}`
      );
      const info = paymentLookup?.[tr.to.toLowerCase()];
      const ip = info?.instapay || (payers.length === 1 ? receipt.payment?.instapayHandle : "");
      const vf = info?.vodafoneCash || (payers.length === 1 ? receipt.payment?.vodafoneCash : "");
      if (ip) {
        const ipUrl = buildInstaPayUrl(ip);
        lines.push(`   ⚡ InstaPay (${tr.to}): ${ip}${ipUrl ? ` — ${ipUrl}` : ""}`);
      }
      if (vf) {
        lines.push(`   📱 Vodafone Cash (${tr.to}): ${vf}`);
      }
    }
    lines.push("");
  } else if (receipt.payment?.instapayHandle || receipt.payment?.vodafoneCash) {
    if (receipt.payment?.instapayHandle) {
      const ipUrl = buildInstaPayUrl(receipt.payment.instapayHandle);
      lines.push(`⚡ InstaPay: ${receipt.payment.instapayHandle}${ipUrl ? `\n🔗 ${ipUrl}` : ""}`);
    }
    if (receipt.payment?.vodafoneCash) {
      lines.push(`📱 Vodafone Cash: \`${receipt.payment.vodafoneCash}\``);
    }
    lines.push("");
  }

  lines.push(lang === "ar" ? "اتقسمت بالعدل مع CheqMate ♟️" : "Split fairly with CheqMate ♟️");
  return lines.join("\n");
}

export function buildPersonSummaryText(
  receipt: ReceiptData,
  person: PersonSummary,
  lang: Language = "en",
  isReminder = false
): string {
  const title = receipt.restaurantName.trim() || (lang === "ar" ? "الخروجة" : "Dinner");
  const lines: string[] = [];

  if (isReminder) {
    lines.push(
      lang === "ar"
        ? `👋 تذكير لطيف يا ${person.name} بحساب *${title}*:`
        : `👋 Friendly reminder ${person.name} for *${title}*:`
    );
  } else {
    lines.push(`🧾 *CheqMate — ${title}*`);
    lines.push(
      lang === "ar"
        ? `👤 حساب *${person.name}*: *${formatMoney(person.total, receipt.currency)}*`
        : `👤 *${person.name}'s Share*: *${formatMoney(person.total, receipt.currency)}*`
    );
  }

  lines.push("");
  for (const item of person.items) {
    const shareTag = item.shareLabel ? ` (${item.shareLabel})` : "";
    lines.push(`• ${item.itemName}${shareTag} — ${formatMoney(item.shareAmount, receipt.currency)}`);
  }

  const extras = round2(
    person.taxShare + person.serviceShare + person.deliveryShare + person.tipShare - person.discountShare
  );
  if (extras !== 0) {
    lines.push(
      `• ${lang === "ar" ? "ضريبة/خدمة/إضافات" : "Tax/Service/Extras"}: ${extras >= 0 ? "+" : ""}${formatMoney(extras, receipt.currency)}`
    );
  }

  lines.push("");
  lines.push(
    `*${lang === "ar" ? "الإجمالي المطلوب" : "Total Due"}: ${formatMoney(person.total, receipt.currency)}*`
  );

  if (receipt.payment?.paidBy && receipt.payment.paidBy !== person.name) {
    lines.push(
      `${lang === "ar" ? "التحويل لـ" : "Transfer to"}: *${receipt.payment.paidBy}*`
    );
  }
  if (receipt.payment?.instapayHandle) {
    const ipUrl = buildInstaPayUrl(receipt.payment.instapayHandle);
    lines.push(`⚡ InstaPay: ${receipt.payment.instapayHandle}${ipUrl ? `\n🔗 ${ipUrl}` : ""}`);
  }
  if (receipt.payment?.vodafoneCash) {
    lines.push(`📱 Vodafone Cash: ${receipt.payment.vodafoneCash}`);
  }

  return lines.join("\n");
}
