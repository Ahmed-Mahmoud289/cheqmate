import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { imageBase64, mimeType, apiKey: clientApiKey } = body as {
      imageBase64?: string;
      mimeType?: string;
      apiKey?: string;
    };

    const apiKey = process.env.GEMINI_API_KEY?.trim() || clientApiKey?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "No Gemini API key configured. Add one in Settings or .env.local, or use Demo/Manual mode." },
        { status: 400 }
      );
    }

    if (!imageBase64) {
      return NextResponse.json({ error: "No receipt image provided." }, { status: 400 });
    }

    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        {
          inlineData: {
            mimeType: mimeType || "image/jpeg",
            data: imageBase64,
          },
        },
        {
          text: `You are an expert restaurant receipt scanner. Extract all line items and charges from this receipt photo.
Rules:
- For each item, "price" MUST be the total line price for that row (not unit price if quantity > 1, unless only line price is shown).
- Keep item names clean and readable (translate/transliterate if helpful, or keep original language clearly).
- Extract tax (VAT/sales tax), serviceCharge (service fee/gratuity), tip, and discount (as a positive number) separately — do NOT include tax/service/subtotal/total as line items.
- Detect the currency code (e.g. EGP, USD, SAR, AED, EUR, GBP). Default to EGP if unclear.
- If a field is not on the receipt, return 0.`,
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
            tip: { type: Type.NUMBER },
            discount: { type: Type.NUMBER },
          },
          required: ["restaurantName", "currency", "items", "tax", "serviceCharge", "tip", "discount"],
        },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json({ error: "Gemini returned an empty response." }, { status: 502 });
    }

    const parsed = JSON.parse(rawText);
    const items = Array.isArray(parsed.items)
      ? parsed.items.map((item: { name: string; quantity?: number; price: number }, idx: number) => ({
          id: `scan-${Date.now()}-${idx}`,
          name: String(item.name || "Item").trim(),
          quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
          price: Number(item.price) || 0,
          assignedTo: [],
        }))
      : [];

    return NextResponse.json({
      restaurantName: parsed.restaurantName || "Restaurant",
      currency: parsed.currency || "EGP",
      items,
      tax: Number(parsed.tax) || 0,
      serviceCharge: Number(parsed.serviceCharge) || 0,
      tip: Number(parsed.tip) || 0,
      discount: Math.abs(Number(parsed.discount) || 0),
    });
  } catch (err) {
    console.error("Receipt scan error:", err);
    const message = err instanceof Error ? err.message : "Failed to scan receipt.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
