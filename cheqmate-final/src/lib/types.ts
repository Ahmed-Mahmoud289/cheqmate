export type Language = "en" | "ar";

export type ItemSplitMode = "equal" | "percentage" | "quantity";
export type FeeDistributionMode = "proportional" | "equal";
export type TaxMethod = "parallel" | "compound"; // compound = VAT on (subtotal + service)

export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  /** Total line price for this item */
  price: number;
  /** Names of people sharing this item */
  assignedTo: string[];
  /** How this item is split among assignedTo */
  splitMode?: ItemSplitMode;
  /** Custom percentage per person (0-100) when splitMode === 'percentage' */
  percentages?: Record<string, number>;
  /** Custom quantity/units per person when splitMode === 'quantity' */
  quantities?: Record<string, number>;
}

export interface PaymentInfo {
  /** Legacy single payer fallback */
  paidBy: string;
  /** Multi-payer support: names of everyone who paid at the table */
  payers?: string[];
  /** Maps an unpaid person's name -> the payer who covered them (e.g. { Youssef: "Mohamed" }) */
  coveredBy?: Record<string, string>;
  instapayHandle: string;
  vodafoneCash: string;
  paidStatus: Record<string, boolean>;
}

export interface ReceiptData {
  id?: string;
  createdAt?: string;
  groupId?: string;
  groupName?: string;
  receiptMode?: "restaurant" | "delivery";
  restaurantName: string;
  currency: string;
  items: ReceiptItem[];
  tax: number;
  serviceCharge: number;
  deliveryFee: number;
  /** Optional: specific person(s) who pay the delivery fee (e.g. ["Ahmed"] takes the whole delivery) */
  deliveryFeePayers?: string[];
  tip: number;
  discount: number;
  /** Optional raw numbers extracted from the paper receipt for error/mismatch verification */
  detectedSubtotal?: number;
  detectedTotal?: number;
  /** Financial calculation preferences */
  feeDistribution?: FeeDistributionMode;
  taxMethod?: TaxMethod;
  splitBillEqually?: boolean;
  payment?: PaymentInfo;
}

export interface PersonItemShare {
  itemId: string;
  itemName: string;
  shareAmount: number;
  shareLabel: string; // e.g. "1/2", "60%", "2×"
}

export interface PersonSummary {
  name: string;
  items: PersonItemShare[];
  itemsSubtotal: number;
  taxShare: number;
  serviceShare: number;
  deliveryShare: number;
  tipShare: number;
  discountShare: number;
  total: number;
}

export interface SettlementTransfer {
  from: string;
  to: string;
  amount: number;
  isPaid: boolean;
}

export interface ReceiptAudit {
  subtotalMismatch: boolean;
  subtotalDiff: number;
  totalMismatch: boolean;
  totalDiff: number;
}

export interface SplitResult {
  people: PersonSummary[];
  unassignedItems: ReceiptItem[];
  unassignedTotal: number;
  itemsSubtotal: number;
  grandTotal: number;
  assignedGrandTotal: number;
  transfers: SettlementTransfer[];
  audit: ReceiptAudit;
}

export interface SavedBill {
  id: string;
  createdAt: string;
  groupId?: string;
  receipt: ReceiptData;
  people: string[];
  grandTotal: number;
  /** Pre-calculated personal share for zero-DB-load monthly analytics */
  myShare?: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  isClarification?: boolean;
}

export const CURRENCIES = [
  { code: "EGP", symbol: "EGP", label: "EGP (Egyptian Pound)" },
  { code: "USD", symbol: "$", label: "USD ($)" },
  { code: "SAR", symbol: "SAR", label: "SAR (Saudi Riyal)" },
  { code: "AED", symbol: "AED", label: "AED (UAE Dirham)" },
  { code: "EUR", symbol: "€", label: "EUR (€)" },
  { code: "GBP", symbol: "£", label: "GBP (£)" },
];
