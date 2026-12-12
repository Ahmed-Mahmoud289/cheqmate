import { PersonSummary, ReceiptData, ReceiptItem, SplitResult } from "./types";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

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
      (Number(receipt.tip) || 0) -
      (Number(receipt.discount) || 0)
  );
}

/**
 * Calculates exact proportional shares for every person, including tax,
 * service charge, tip, and discount. Adjusts rounding cents on the largest
 * share so the sum matches the assigned grand total to the penny.
 */
export function calculateSplit(receipt: ReceiptData): SplitResult {
  const itemsSubtotal = getItemsSubtotal(receipt.items);
  const grandTotal = getGrandTotal(receipt);

  const personMap = new Map<
    string,
    {
      name: string;
      items: { itemId: string; itemName: string; shareAmount: number; sharedWithCount: number }[];
      itemsSubtotal: number;
    }
  >();

  const unassignedItems: ReceiptItem[] = [];
  let unassignedItemsSum = 0;

  for (const item of receipt.items) {
    const people = item.assignedTo.map((p) => p.trim()).filter(Boolean);
    if (people.length === 0) {
      unassignedItems.push(item);
      unassignedItemsSum += item.price;
      continue;
    }

    const share = item.price / people.length;
    for (const person of people) {
      const existing = personMap.get(person) ?? {
        name: person,
        items: [],
        itemsSubtotal: 0,
      };
      existing.items.push({
        itemId: item.id,
        itemName: item.name,
        shareAmount: round2(share),
        sharedWithCount: people.length,
      });
      existing.itemsSubtotal += share;
      personMap.set(person, existing);
    }
  }

  const tax = Number(receipt.tax) || 0;
  const service = Number(receipt.serviceCharge) || 0;
  const tip = Number(receipt.tip) || 0;
  const discount = Number(receipt.discount) || 0;

  const peopleList: PersonSummary[] = Array.from(personMap.values()).map((entry) => {
    const ratio = itemsSubtotal > 0 ? entry.itemsSubtotal / itemsSubtotal : 0;
    const taxShare = round2(tax * ratio);
    const serviceShare = round2(service * ratio);
    const tipShare = round2(tip * ratio);
    const discountShare = round2(discount * ratio);
    const itemsSub = round2(entry.itemsSubtotal);
    const total = round2(itemsSub + taxShare + serviceShare + tipShare - discountShare);

    return {
      name: entry.name,
      items: entry.items,
      itemsSubtotal: itemsSub,
      taxShare,
      serviceShare,
      tipShare,
      discountShare,
      total,
    };
  });

  // Sort alphabetically for stable display
  peopleList.sort((a, b) => a.name.localeCompare(b.name));

  // If every item is assigned, reconcile any 1-2 cent rounding drift
  if (unassignedItems.length === 0 && peopleList.length > 0) {
    const sumTotals = round2(peopleList.reduce((acc, p) => acc + p.total, 0));
    const diff = round2(grandTotal - sumTotals);
    if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.1) {
      // Apply penny adjustment to the person with the highest subtotal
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
    unassignedItemsSum + (tax + service + tip - discount) * unassignedRatio
  );

  return {
    people: peopleList,
    unassignedItems,
    unassignedTotal,
    itemsSubtotal,
    grandTotal,
    assignedGrandTotal,
  };
}

export function buildShareText(receipt: ReceiptData, split: SplitResult): string {
  const lines: string[] = [];
  const title = receipt.restaurantName.trim() || "Dinner Split";
  lines.push(`🧾 *CheqMate — ${title}*`);
  lines.push(`Total Bill: ${formatMoney(split.grandTotal, receipt.currency)}`);
  lines.push("");

  for (const person of split.people) {
    lines.push(`👤 *${person.name}*: *${formatMoney(person.total, receipt.currency)}*`);
    for (const item of person.items) {
      const shareTag = item.sharedWithCount > 1 ? ` (1/${item.sharedWithCount})` : "";
      lines.push(`   • ${item.itemName}${shareTag} — ${formatMoney(item.shareAmount, receipt.currency)}`);
    }
    const extras = round2(person.taxShare + person.serviceShare + person.tipShare - person.discountShare);
    if (extras !== 0) {
      lines.push(`   • Tax/Service/Extras: ${extras >= 0 ? "+" : ""}${formatMoney(extras, receipt.currency)}`);
    }
    lines.push("");
  }

  if (split.unassignedItems.length > 0) {
    lines.push(`⚠️ Unassigned items: ${formatMoney(split.unassignedTotal, receipt.currency)}`);
    lines.push("");
  }

  lines.push("Split fairly with CheqMate ♟️");
  return lines.join("\n");
}
