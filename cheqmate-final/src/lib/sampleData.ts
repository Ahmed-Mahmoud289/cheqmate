import { ReceiptData } from "./types";

export const SAMPLE_RECEIPT: ReceiptData = {
  restaurantName: "Bistro Nile Grill",
  groupName: "Friday Friends",
  currency: "EGP",
  items: [
    { id: "item-1", name: "Truffle Fries", quantity: 1, price: 140, assignedTo: [], splitMode: "equal" },
    { id: "item-2", name: "Margherita Pizza", quantity: 1, price: 260, assignedTo: [], splitMode: "equal" },
    { id: "item-3", name: "Smoked Smash Burger", quantity: 1, price: 295, assignedTo: [], splitMode: "equal" },
    { id: "item-4", name: "Grilled Chicken Alfredo", quantity: 1, price: 320, assignedTo: [], splitMode: "equal" },
    { id: "item-5", name: "Fresh Mango Juice", quantity: 1, price: 75, assignedTo: [], splitMode: "equal" },
    { id: "item-6", name: "Iced Cola", quantity: 2, price: 90, assignedTo: [], splitMode: "equal" },
    { id: "item-7", name: "Sparkling Water (Large)", quantity: 1, price: 60, assignedTo: [], splitMode: "equal" },
  ],
  tax: 173.6,
  serviceCharge: 148.8,
  deliveryFee: 0,
  tip: 0,
  discount: 0,
  detectedSubtotal: 1240,
  detectedTotal: 1562.4,
  feeDistribution: "proportional",
  taxMethod: "parallel",
  splitBillEqually: false,
  payment: {
    paidBy: "Ahmed",
    instapayHandle: "",
    vodafoneCash: "",
    paidStatus: {},
  },
};

export const SAMPLE_ASSIGNMENT_TEXT =
  "Ahmed had the smash burger and mango juice. Tamer had the chicken alfredo. Jomana and Tamer shared the margherita pizza. Ahmed and Jomana split the truffle fries and iced cola. Everyone shared the sparkling water.";
