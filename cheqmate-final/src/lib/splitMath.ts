import {
  Language,
  PersonSummary,
  ReceiptData,
  ReceiptItem,
  SettlementTransfer,
  SplitResult,
} from "./types";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Builds an active direct InstaPay Egypt payment link (https://ipn.eg/S/<handle>/instapay/)
 * that opens the InstaPay app directly to the recipient's account on mobile.
 */
export function buildInstaPayUrl(rawHandle: string): string {
  const trimmed = (rawHandle || "").trim();
  if (!trimmed) return "";
  if (/^https:\/\/ipn\.eg\//i.test(trimmed)) {
    return trimmed;
  }
  const cleanHandle = trimmed
    .replace(/^@/, "")
    .replace(/@instapay$/i, "")
    .replace(/[^a-zA-Z0-9._-]/g, "");
  if (!cleanHandle) return "";
  return `https://ipn.eg/S/${encodeURIComponent(cleanHandle)}/instapay/`;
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

    peopleList = Array.from(personMap.values()).map((entry) => {
      const ratio =
        feeMode === "equal" && personCount > 0
          ? 1 / personCount
          : itemsSubtotal > 0
            ? entry.itemsSubtotal / itemsSubtotal
            : 0;

      const taxShare = round2(tax * ratio);
      const serviceShare = round2(service * ratio);
      const deliveryShare = round2(delivery * ratio);
      const tipShare = round2(tip * ratio);
      const discountShare = round2(discount * ratio);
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
