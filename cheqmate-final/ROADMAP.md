# CheqMate — Finalized Phase 3 Roadmap (Egypt-First)

## 1. Multi-Bill Group Ledger & "Calculate Group Expenses" ("Sahel Vibes" Mode)
- Inside any group, add multiple receipts/bills—each receipt is handled singly with its own full CheqMate breakdown (AI scan / Egyptian voice / who paid / who owes whom), plus optional quick 1-line expenses (gas, chalet rent, etc.).
- Any member of a shared cloud group can add receipts to the group.
- **"Calculate Group Expenses"** button combines all receipts in the group, cancels out mutual debts, and displays:
  - Who is owed money vs. who still owes money
  - Minimum simplified transfers ("who pays whom") with 1-tap **InstaPay**, **Vodafone Cash**, and **Paid / Unpaid** settlement tracking.

## 2. Cloud-Synced Expense History & Personal Spending Analytics (Supabase)
- Sync saved bills (lightweight extracted data only, ~1–2 KB/bill — no heavy photos) to Supabase `bills` & `bill_items` with RLS so history persists across phone and laptop.
- Store pre-calculated `total` and `my_share` on save; compute monthly spending analytics client-side (zero heavy DB load).
- Display **Your Personal Share** as the main monthly spending metric, with **Total Group Bills** as a secondary stat.

## 3. Targeted 1-Tap WhatsApp Payment Reminders & WhatsApp Number on Sign-Up
- Add Egyptian **WhatsApp Phone Number** (`01XXXXXXXXX`) to Sign Up, **My Info**, and **Saved Contacts**.
- **Strict Visibility:** If Mohamed paid for Youssef (while others paid their own), the **"Remind on WhatsApp"** button appears **ONLY for Mohamed** and **ONLY next to Youssef**.
- Clicking it opens Youssef's WhatsApp chat directly (`wa.me/201...`) with a polite Egyptian Arabic / English reminder showing the exact amount owed + restaurant/trip name + **only the payment details Mohamed actually saved** (both InstaPay & Vodafone Cash, or only InstaPay, or only Vodafone Cash).

## 4. Delivery App Screenshot Mode (Talabat / Breadfast / Rabbit / Elmenus)
- Dedicated quick mode on Step 1 tuned for Egyptian delivery app screenshots (keeps add-ons attached to their main meal, extracts Delivery Fee, Service/Small Order Fee, and Promo/Voucher Discount).
- **Delivery Fee:** Flexible — assigned by **Voice/Chat AI** (*"أحمد هيشيل الدليفري كله"*) OR manually on screen to 1 specific person, selected people, equal, or proportional.
- **Promo / Voucher Discount:** Automatically applied **proportionally** to each person's ordered subtotal so the final shares match the exact discounted total.

*(Multi-currency support intentionally excluded — focusing 100% on Egyptian users and EGP.)*
