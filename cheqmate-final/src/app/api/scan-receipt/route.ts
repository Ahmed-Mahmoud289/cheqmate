import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import {
  checkDailySpendingCap,
  checkRateLimit,
  sanitizeAmount,
  sanitizeString,
  validateBase64Image,
  verifySameOrigin,
} from "@/lib/security";

export async function POST(req: NextRequest) {
  try {
    if (!verifySameOrigin(req)) {
      return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
    }

    const rate = checkRateLimit(req, "scan-receipt", 12, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many receipt scans. Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
      );
    }

    if (!checkDailySpendingCap("scan")) {
      return NextResponse.json(
        { error: "Daily AI scan limit reached. You can still enter items manually." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { imageBase64, mimeType, receiptMode, apiKey: clientApiKey } = body as {
      imageBase64?: string;
      mimeType?: string;
      receiptMode?: "restaurant" | "delivery";
      apiKey?: string;
    };
    const isDeliveryMode = receiptMode === "delivery";

    // Prefer server-side secret key; only allow client key in non-production or if server key is unset
    const serverKey = process.env.GEMINI_API_KEY?.trim();
    const apiKey = serverKey || clientApiKey?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI scanning is not configured. Use Demo/Manual mode or configure GEMINI_API_KEY." },
        { status: 400 }
      );
    }

    if (!imageBase64 || typeof imageBase64 !== "string") {
      return NextResponse.json({ error: "No receipt image provided." }, { status: 400 });
    }

    const fileCheck = validateBase64Image(imageBase64, mimeType || "image/jpeg");
    if (!fileCheck.ok) {
      return NextResponse.json({ error: fileCheck.error }, { status: 400 });
    }

    const ai = new GoogleGenAI({ apiKey });

    const candidateModels = [
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash-lite",
      "gemini-2.5-flash",
      "gemini-2.0-flash",
    ];
    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastErr: unknown = null;

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: [
            {
              inlineData: {
                mimeType: (mimeType || "image/jpeg").toLowerCase().split(";")[0].trim(),
                data: imageBase64,
              },
            },
            {
              text: isDeliveryMode
                ? `You are an expert Egyptian delivery app order screenshot scanner (Talabat, Breadfast, Rabbit, Elmenus, Instashop, Uber Eats) supporting BOTH Arabic and English.
Extract all ordered items and charges from this delivery order screenshot accurately.
Rules:
- Attach item add-ons/extras (e.g. "+ Extra Cheese", "+ Fries", "إضافات") into the parent meal's total "price" and concise name rather than creating orphan rows, unless priced clearly as a standalone item.
- For each item, "price" MUST be the total line price for that row.
- Extract deliveryFee (رسوم التوصيل / Delivery fee), serviceCharge (رسوم الخدمة / Small order fee / Service fee), tax (VAT / ضريبة), tip (إكرامية المندوب), and discount (promo code / voucher / كود خصم — return as a POSITIVE number) separately.
- Extract "detectedSubtotal" and "detectedTotal" as shown on the screenshot (0 if not shown).
- Default currency to EGP.`
                : `You are an expert restaurant receipt scanner supporting BOTH Arabic and English, AND both thermal-printed and handwritten receipts.
Extract all line items and charges from this receipt photo accurately.
Rules:
- For each item, "price" MUST be the total line price for that row.
- Keep item names clean and readable in their original language (Arabic or English).
- Extract tax (VAT/ضريبة), serviceCharge (service fee/خدمة), deliveryFee (delivery/توصيل), tip, and discount (positive number) separately.
- Extract "detectedSubtotal" and "detectedTotal" as printed on the receipt (0 if not printed).
- Detect currency code (EGP, USD, SAR, AED, EUR, GBP). Default to EGP if unclear.`,
            },
          ],
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                restaurantName: { type: Type.STRING },
                currency: { type: Type.STRING },
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      quantity: { type: Type.NUMBER },
                      price: { type: Type.NUMBER },
                    },
                    required: ["name", "quantity", "price"],
                  },
                },
                tax: { type: Type.NUMBER },
                serviceCharge: { type: Type.NUMBER },
                deliveryFee: { type: Type.NUMBER },
                tip: { type: Type.NUMBER },
                discount: { type: Type.NUMBER },
                detectedSubtotal: { type: Type.NUMBER },
                detectedTotal: { type: Type.NUMBER },
              },
              required: [
                "restaurantName",
                "currency",
                "items",
                "tax",
                "serviceCharge",
                "deliveryFee",
                "tip",
                "discount",
                "detectedSubtotal",
                "detectedTotal",
              ],
            },
          },
        });
        if (response?.text) break;
      } catch (e) {
        lastErr = e;
      }
    }

    if (!response?.text) {
      const msg = lastErr instanceof Error ? lastErr.message : String(lastErr || "");
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
        return NextResponse.json(
          { error: "AI is temporarily busy (rate limit). Wait 30 seconds and tap Scan again!" },
          { status: 429 }
        );
      }
      if (/API_KEY_INVALID|API key not valid|401|403/i.test(msg)) {
        return NextResponse.json(
          { error: "Gemini API key is invalid or restricted. Check GEMINI_API_KEY in Vercel." },
          { status: 400 }
        );
      }
      throw lastErr || new Error("Empty AI response");
    }

    const rawText = response.text;

    const parsed = JSON.parse(rawText);
    const items = Array.isArray(parsed.items)
      ? parsed.items.slice(0, 100).map((item: { name: string; quantity?: number; price: number }, idx: number) => ({
          id: `scan-${Date.now()}-${idx}`,
          name: sanitizeString(item.name || "Item", 120) || "Item",
          quantity: Math.max(1, Math.min(999, Math.round(Number(item.quantity) || 1))),
          price: sanitizeAmount(item.price),
          assignedTo: [],
          splitMode: "equal" as const,
        }))
      : [];

    const allowedCurrencies = new Set(["EGP", "USD", "SAR", "AED", "EUR", "GBP"]);
    const rawCur = sanitizeString(parsed.currency || "EGP", 5).toUpperCase();

    return NextResponse.json({
      receiptMode: isDeliveryMode ? "delivery" : "restaurant",
      restaurantName: sanitizeString(parsed.restaurantName || (isDeliveryMode ? "Delivery Order" : "Restaurant"), 100) || "Restaurant",
      currency: allowedCurrencies.has(rawCur) ? rawCur : "EGP",
      items,
      tax: sanitizeAmount(parsed.tax),
      serviceCharge: sanitizeAmount(parsed.serviceCharge),
      deliveryFee: sanitizeAmount(parsed.deliveryFee),
      tip: sanitizeAmount(parsed.tip),
      discount: sanitizeAmount(Math.abs(Number(parsed.discount) || 0)),
      detectedSubtotal: sanitizeAmount(parsed.detectedSubtotal),
      detectedTotal: sanitizeAmount(parsed.detectedTotal),
      feeDistribution: "proportional",
      taxMethod: "parallel",
      splitBillEqually: false,
      payment: { paidBy: "", instapayHandle: "", vodafoneCash: "", paidStatus: {} },
    });
  } catch (err) {
    console.error("Receipt scan error:", err);
    return NextResponse.json(
      { error: "Unable to scan receipt right now. Please try again or enter items manually." },
      { status: 500 }
    );
  }
}
