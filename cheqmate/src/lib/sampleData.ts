import { ReceiptData } from "./types";

export const SAMPLE_RECEIPT: ReceiptData = {
  restaurantName: "Bistro Nile Grill",
  currency: "EGP",
  items: [
    { id: "item-1", name: "Truffle Fries", quantity: 1, price: 140, assignedTo: [] },
    { id: "item-2", name: "Margherita Pizza", quantity: 1, price: 260, assignedTo: [] },
    { id: "item-3", name: "Smoked Smash Burger", quantity: 1, price: 295, assignedTo: [] },
    { id: "item-4", name: "Grilled Chicken Alfredo", quantity: 1, price: 320, assignedTo: [] },
    { id: "item-5", name: "Fresh Mango Juice", quantity: 1, price: 75, assignedTo: [] },
    { id: "item-6", name: "Iced Cola", quantity: 2, price: 90, assignedTo: [] },
    { id: "item-7", name: "Sparkling Water (Large)", quantity: 1, price: 60, assignedTo: [] },
  ],
  tax: 173.6, // 14% VAT
  serviceCharge: 148.8, // 12% service
  tip: 0,
  discount: 0,
};

export const SAMPLE_ASSIGNMENT_TEXT =
  "Ahmed had the smash burger and mango juice. Sara had the chicken alfredo. Omar and Sara shared the margherita pizza. Ahmed and Omar split the truffle fries and iced cola. Everyone shared the sparkling water.";
