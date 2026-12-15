import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildInstaPayUrl,
  buildTargetedReminderText,
  buildWhatsAppDirectUrl,
  calculateGroupLedger,
  calculateSplit,
  findContactPayment,
  formatInstaPayDisplay,
  formatMoney,
  getGrandTotal,
  normalizeEgyptianWhatsApp,
  normalizeInstaPayInput,
  updateReceiptItemQuantity,
} from "../src/lib/splitMath.ts";
import {
  sanitizeAmount,
  sanitizeString,
  validateBase64Audio,
  validateBase64Image,
} from "../src/lib/security.ts";
import type { ReceiptData, SavedBill } from "../src/lib/types.ts";

describe("CheqMate — Financial Split & Egypt Tax Math", () => {
  it("calculates Cairo Bistro 12% service + 14% VAT with exact penny reconciliation", () => {
    const receipt: ReceiptData = {
      restaurantName: "Cairo Bistro & Grill",
      currency: "EGP",
      items: [
        { id: "1", name: "Smash Burger", quantity: 2, price: 420, assignedTo: ["Ahmed", "Tamer"], splitMode: "equal" },
        { id: "2", name: "Chicken Alfredo", quantity: 1, price: 245, assignedTo: ["Mohamed"], splitMode: "equal" },
        { id: "3", name: "Margherita Pizza", quantity: 1, price: 195, assignedTo: ["Youssef"], splitMode: "equal" },
        { id: "4", name: "Truffle Fries", quantity: 1, price: 90, assignedTo: ["Ahmed", "Tamer", "Mohamed", "Youssef"], splitMode: "equal" },
        { id: "5", name: "Mango Juice", quantity: 4, price: 200, assignedTo: ["Ahmed", "Tamer", "Mohamed", "Youssef"], splitMode: "equal" },
      ],
      serviceCharge: 138.0,
      tax: 180.32,
      deliveryFee: 0,
      tip: 0,
      discount: 0,
      detectedSubtotal: 1150,
      detectedTotal: 1468.32,
      feeDistribution: "proportional",
    };

    const split = calculateSplit(receipt, ["Ahmed", "Tamer", "Mohamed", "Youssef"]);
    assert.equal(split.itemsSubtotal, 1150);
    assert.equal(split.grandTotal, 1468.32);
    assert.equal(split.assignedGrandTotal, 1468.32);
    assert.equal(split.audit.subtotalMismatch, false);
    assert.equal(split.audit.totalMismatch, false);

    const byName = Object.fromEntries(split.people.map((p) => [p.name, p.total]));
    assert.equal(byName.Ahmed, 360.7);
    assert.equal(byName.Tamer, 360.7);
    assert.equal(byName.Mohamed, 405.38);
    assert.equal(byName.Youssef, 341.54);
  });

  it("supports custom percentage (60/40) and quantity (2/3 vs 1/3) item splits", () => {
    const receipt: ReceiptData = {
      restaurantName: "Test Cafe",
      currency: "EGP",
      items: [
        {
          id: "1",
          name: "Shared Fries",
          quantity: 1,
          price: 100,
          assignedTo: ["Ahmed", "Jomana"],
          splitMode: "percentage",
          percentages: { Ahmed: 60, Jomana: 40 },
        },
        {
          id: "2",
          name: "Iced Coffee",
          quantity: 3,
          price: 150,
          assignedTo: ["Ahmed", "Jomana"],
          splitMode: "quantity",
          quantities: { Ahmed: 2, Jomana: 1 },
        },
      ],
      tax: 0,
      serviceCharge: 0,
      deliveryFee: 0,
      tip: 0,
      discount: 0,
    };

    const split = calculateSplit(receipt, ["Ahmed", "Jomana"]);
    const byName = Object.fromEntries(split.people.map((p) => [p.name, p.total]));
    assert.equal(byName.Ahmed, 160);
    assert.equal(byName.Jomana, 90);
  });

  it("handles Delivery Mode: 1 person covers entire delivery fee & promo code splits proportionally", () => {
    const receipt: ReceiptData = {
      restaurantName: "Delivery Order",
      receiptMode: "delivery",
      currency: "EGP",
      items: [
        { id: "1", name: "Burger Meal", quantity: 1, price: 400, assignedTo: ["Ahmed"] },
        { id: "2", name: "Pasta", quantity: 1, price: 240, assignedTo: ["Tamer"] },
        { id: "3", name: "Salad", quantity: 1, price: 160, assignedTo: ["Jomana"] },
      ],
      tax: 0,
      serviceCharge: 0,
      deliveryFee: 50,
      deliveryFeePayers: ["Ahmed"],
      tip: 0,
      discount: 100, // 100 off 800 = 12.5% off each person's food
      feeDistribution: "equal",
    };

    const split = calculateSplit(receipt, ["Ahmed", "Tamer", "Jomana"]);
    const byName = Object.fromEntries(split.people.map((p) => [p.name, p]));
    assert.equal(byName.Ahmed.deliveryShare, 50);
    assert.equal(byName.Tamer.deliveryShare, 0);
    assert.equal(byName.Jomana.deliveryShare, 0);

    // Promo discount MUST be proportional to ordered subtotal (400->50, 240->30, 160->20)
    assert.equal(byName.Ahmed.discountShare, 50);
    assert.equal(byName.Tamer.discountShare, 30);
    assert.equal(byName.Jomana.discountShare, 20);
    assert.equal(byName.Ahmed.total, 400); // 400 - 50 promo + 50 delivery
    assert.equal(byName.Tamer.total, 210); // 240 - 30 promo
    assert.equal(byName.Jomana.total, 140); // 160 - 20 promo
    assert.equal(split.assignedGrandTotal, 750);
  });

  it("handles multi-payer & who-paid-for-whom settlement comments accurately", () => {
    const receipt: ReceiptData = {
      restaurantName: "Dinner",
      currency: "EGP",
      items: [
        { id: "1", name: "Meal", quantity: 4, price: 1200, assignedTo: ["Ahmed", "Tamer", "Mohamed", "Youssef"] },
      ],
      tax: 0,
      serviceCharge: 0,
      deliveryFee: 0,
      tip: 0,
      discount: 0,
      payment: {
        paidBy: "Ahmed",
        payers: ["Ahmed", "Tamer", "Mohamed"],
        coveredBy: { Youssef: "Mohamed" },
        instapayHandle: "",
        vodafoneCash: "",
        paidStatus: {},
      },
    };

    const split = calculateSplit(receipt, ["Ahmed", "Tamer", "Mohamed", "Youssef"]);
    assert.equal(split.transfers.length, 1);
    assert.deepEqual(split.transfers[0], {
      from: "Youssef",
      to: "Mohamed",
      amount: 300,
      isPaid: false,
    });
  });

  it("simplifies debts across multiple bills in a Group Ledger (Sahel Vibes mode)", () => {
    const makeBill = (id: string, total: number, payer: string): SavedBill => ({
      id,
      createdAt: "2026-12-13T12:00:00Z",
      groupId: "grp-sahel",
      grandTotal: total,
      people: ["Ahmed", "Tamer", "Jomana"],
      receipt: {
        id,
        groupId: "grp-sahel",
        groupName: "Sahel Vibes",
        restaurantName: id,
        currency: "EGP",
        items: [{ id: `i-${id}`, name: id, quantity: 1, price: total, assignedTo: ["Ahmed", "Tamer", "Jomana"] }],
        tax: 0,
        serviceCharge: 0,
        deliveryFee: 0,
        tip: 0,
        discount: 0,
        payment: { paidBy: payer, payers: [payer], coveredBy: {}, instapayHandle: "", vodafoneCash: "", paidStatus: {} },
      },
    });

    // Bill 1: Ahmed paid 900 (Tamer & Jomana each owe Ahmed 300)
    // Bill 2: Tamer paid 300 (Ahmed & Jomana each owe Tamer 100)
    // Net: Ahmed is owed +500, Tamer owes -100, Jomana owes -400 -> just 2 simplified transfers!
    const ledger = calculateGroupLedger([makeBill("Dinner", 900, "Ahmed"), makeBill("Gas", 300, "Tamer")]);
    assert.equal(ledger.totalTripSpend, 1200);
    assert.equal(ledger.billsCount, 2);
    assert.equal(ledger.simplifiedTransfers.length, 2);
    assert.deepEqual(ledger.simplifiedTransfers, [
      { from: "Tamer", to: "Ahmed", amount: 100 },
      { from: "Jomana", to: "Ahmed", amount: 400 },
    ]);
  });

  it("detects receipt total mismatch in audit", () => {
    const receipt: ReceiptData = {
      restaurantName: "Mismatch Check",
      currency: "EGP",
      items: [{ id: "1", name: "Pizza", quantity: 1, price: 200, assignedTo: ["Ahmed"] }],
      tax: 0,
      serviceCharge: 0,
      deliveryFee: 0,
      tip: 0,
      discount: 0,
      detectedTotal: 250,
    };
    const split = calculateSplit(receipt, ["Ahmed"]);
    assert.equal(split.audit.totalMismatch, true);
    assert.equal(split.audit.totalDiff, -50);
  });

  it("auto-recalculates item price, service charge, VAT, and grand total when item quantity changes", () => {
    const receipt: ReceiptData = {
      restaurantName: "Supermarket / Bistro",
      currency: "EGP",
      items: [
        { id: "1", name: "Item A", quantity: 2, price: 400, assignedTo: ["Ahmed"] },
        { id: "2", name: "Item B", quantity: 1, price: 100, assignedTo: ["Tamer"] },
      ],
      serviceCharge: 60, // 12% of 500
      tax: 70, // 14% of 500
      deliveryFee: 50,
      tip: 0,
      discount: 20,
      detectedTotal: 660,
    };
    // Change Item A qty from 2 -> 3 (unit price 200 -> new line price 600, new subtotal 700)
    const updated = updateReceiptItemQuantity(receipt, "1", 3);
    assert.equal(updated.items[0].quantity, 3);
    assert.equal(updated.items[0].price, 600);
    assert.equal(updated.serviceCharge, 84); // 12% of 700
    assert.equal(updated.tax, 98); // 14% of 700
    assert.equal(updated.deliveryFee, 50); // flat fee preserved
    assert.equal(updated.discount, 20); // flat voucher preserved
    assert.equal(getGrandTotal(updated), 912); // 700 + 84 + 98 + 50 - 20
    assert.equal(updated.detectedTotal, undefined);
  });
});

describe("CheqMate — InstaPay, Direct WhatsApp & Contact Lookup", () => {
  it("validates official InstaPay Egypt payment links and blocks broken synthetic links", () => {
    assert.equal(
      buildInstaPayUrl("https://ipn.eg/S/ahmed/instapay/Ab12Cd"),
      "https://ipn.eg/S/ahmed/instapay/Ab12Cd"
    );
    assert.equal(
      buildInstaPayUrl("ipn.eg/S/ahmed/instapay/Ab12Cd"),
      "https://ipn.eg/S/ahmed/instapay/Ab12Cd"
    );
    assert.equal(
      buildInstaPayUrl("https://ipn.eg/instapay/Ab12Cd?lang=en"),
      "https://ipn.eg/instapay/Ab12Cd?lang=en"
    );
    assert.equal(
      buildInstaPayUrl("حول لي على إنستاباي https://ipn.eg/S/jomana/instapay/9xYz12"),
      "https://ipn.eg/S/jomana/instapay/9xYz12"
    );
    assert.equal(
      normalizeInstaPayInput("Pay me: https://ipn.eg/S/tamer/instapay/Qk77Mn."),
      "https://ipn.eg/S/tamer/instapay/Qk77Mn"
    );
    assert.equal(formatInstaPayDisplay("https://ipn.eg/S/ahmed/instapay/Ab12Cd"), "ahmed@instapay");
    assert.equal(buildInstaPayUrl("ahmed@instapay"), "");
    assert.equal(buildInstaPayUrl("https://ipn.eg/S/ahmed/instapay/"), "");
    assert.equal(buildInstaPayUrl(""), "");
  });

  it("normalizes Egyptian WhatsApp numbers and builds direct chat URLs", () => {
    assert.equal(normalizeEgyptianWhatsApp("01012345678"), "201012345678");
    assert.equal(normalizeEgyptianWhatsApp("+20 111-222-3333"), "201112223333");
    assert.equal(buildWhatsAppDirectUrl("01012345678"), "https://api.whatsapp.com/send?phone=201012345678");
    const url = buildWhatsAppDirectUrl("01012345678", "Hello");
    assert.ok(url.startsWith("https://api.whatsapp.com/send?phone=201012345678&text="));
  });

  it("matches contacts by @username or first name and formats targeted reminders", () => {
    const lookup = {
      "jomana abo hagag": { instapay: "jomana@instapay", whatsappPhone: "01099887766" },
      ahmednasr223: { instapay: "https://ipn.eg/S/ahmed/instapay/Ab12Cd", vodafoneCash: "01012345678" },
    };
    assert.equal(findContactPayment("Jomana", lookup)?.whatsappPhone, "01099887766");
    assert.equal(
      findContactPayment("@ahmednasr223", lookup)?.instapay,
      "https://ipn.eg/S/ahmed/instapay/Ab12Cd"
    );

    const msgOnlyInsta = buildTargetedReminderText({
      fromName: "Jomana",
      toName: "Ahmed",
      amount: 300,
      currency: "EGP",
      title: "Cairo Bistro",
      payerInstapay: "https://ipn.eg/S/ahmed/instapay/Ab12Cd",
      lang: "ar",
    });
    assert.ok(msgOnlyInsta.includes("https://ipn.eg/S/ahmed/instapay/Ab12Cd"));
    assert.ok(msgOnlyInsta.includes("ahmed@instapay"));
    assert.ok(!msgOnlyInsta.includes("Vodafone Cash"));
    assert.equal(formatMoney(300, "EGP"), "300.00 EGP");
  });
});

describe("CheqMate — Security Guards & Input Sanitization", () => {
  it("sanitizes strings, strips XSS tags/control chars, and clamps numeric amounts safely", () => {
    assert.equal(sanitizeString("  Hello\u0000World  ", 50), "Hello World");
    assert.equal(sanitizeString("<b>Ahmed</b>", 50), "bAhmed/b");
    assert.equal(sanitizeString("abcdef", 3), "abc");
    assert.equal(sanitizeAmount(-50), 0);
    assert.equal(sanitizeAmount(Number.NaN), 0);
    assert.equal(sanitizeAmount(1468.32), 1468.32);
  });

  it("validates uploaded image magic bytes & audio MIME types and blocks spoofed/SVG uploads", () => {
    const validJpegB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]).toString("base64");
    const spoofedB64 = Buffer.from("not-a-real-jpeg").toString("base64");
    assert.equal(validateBase64Image(validJpegB64, "image/jpeg").ok, true);
    assert.equal(validateBase64Image(spoofedB64, "image/jpeg").ok, false);
    assert.equal(validateBase64Image(validJpegB64, "image/svg+xml").ok, false);
    assert.equal(validateBase64Audio(spoofedB64, "audio/webm").ok, true);
    assert.equal(validateBase64Audio(spoofedB64, "application/javascript").ok, false);
  });
});
