# CheqMate ♟️ — Smart Receipt & Bill Splitter

Snap a photo of your dinner receipt, speak or type who ordered what, and get an exact per-person breakdown with **proportional tax, service charge, tip, and discounts**.

Works as a mobile-first **PWA** — installable directly on both iPhone ("Add to Home Screen") and Android ("Install App").

## Features
- **Photo Receipt Scanning (Live AI Mode):** Uses Gemini (`gemini-3.5-flash-lite`) to extract line items, quantities, prices, tax, service fee, tip, and discounts.
- **Voice & Text Assignment:** Record a voice note (English, Arabic, or mixed) or type naturally (*"Ahmed had the burger, Sara and Omar shared the pizza, everyone splits the water"*).
- **Demo / Manual Mode (No Key Needed):** Try a built-in sample receipt immediately, edit any item/price manually, or tap friend chips to fine-tune.
- **Exact Proportional Math:** Tax, service, tip, and discounts are divided strictly by each person's share of the subtotal, with penny-exact rounding reconciliation.
- **One-Tap Sharing:** Copy the formatted list or send it straight to WhatsApp, plus track who has already paid.

## Getting Started

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Enable Live AI Mode (Free Tier)
1. Get a free API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. Either:
   - Copy `.env.example` to `.env.local` and set `GEMINI_API_KEY=your_key_here` (recommended for deployment), **or**
   - Click **Demo Mode → Settings** inside the app and paste your key for quick local testing.

## Deploy for Friends (Free)
Push this folder to GitHub and import it on [Vercel](https://vercel.com), adding `GEMINI_API_KEY` in Vercel Environment Variables. Share the link with friends so they can add **CheqMate** to their home screen!
