export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  /** Total line price for this item (unit price * quantity) */
  price: number;
  /** Names of people sharing this item equally */
  assignedTo: string[];
}

export interface ReceiptData {
  restaurantName: string;
  currency: string;
  items: ReceiptItem[];
  tax: number;
  serviceCharge: number;
  tip: number;
  discount: number;
}

export interface PersonItemShare {
  itemId: string;
  itemName: string;
  shareAmount: number;
  sharedWithCount: number;
}

export interface PersonSummary {
  name: string;
  items: PersonItemShare[];
  itemsSubtotal: number;
  taxShare: number;
  serviceShare: number;
  tipShare: number;
  discountShare: number;
  total: number;
}

export interface SplitResult {
  people: PersonSummary[];
  unassignedItems: ReceiptItem[];
  unassignedTotal: number;
  itemsSubtotal: number;
  grandTotal: number;
  assignedGrandTotal: number;
}

export const CURRENCIES = [
  { code: "EGP", symbol: "EGP", label: "EGP (Egyptian Pound)" },
  { code: "USD", symbol: "$", label: "USD ($)" },
  { code: "SAR", symbol: "SAR", label: "SAR (Saudi Riyal)" },
  { code: "AED", symbol: "AED", label: "AED (UAE Dirham)" },
  { code: "EUR", symbol: "€", label: "EUR (€)" },
  { code: "GBP", symbol: "£", label: "GBP (£)" },
];
