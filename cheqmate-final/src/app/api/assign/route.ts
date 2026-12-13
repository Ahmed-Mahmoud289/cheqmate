import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { ChatMessage, ReceiptItem } from "@/lib/types";
import {
  checkDailySpendingCap,
  checkRateLimit,
  sanitizeString,
  validateBase64Audio,
  verifySameOrigin,
} from "@/lib/security";

export async function POST(req: NextRequest) {
  try {
    if (!verifySameOrigin(req)) {
      return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
    }

    const rate = checkRateLimit(req, "assign", 35, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many AI requests. Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
      );
    }

    if (!checkDailySpendingCap("assign")) {
      return NextResponse.json(
        { error: "Daily AI assistant limit reached. You can still assign items manually." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const {
      items,
      text,
      audioBase64,
      audioMimeType,
      existingPeople,
      history,
      lang,
      apiKey: clientApiKey,
    } = body as {
      items: ReceiptItem[];
      text?: string;
      audioBase64?: string;
      audioMimeType?: string;
      existingPeople?: string[];
      history?: ChatMessage[];
      lang?: "en" | "ar";
      apiKey?: string;
    };

    const serverKey = process.env.GEMINI_API_KEY?.trim();
    const apiKey = serverKey || clientApiKey?.trim();
    if (!apiKey) {
      return NextResponse.json({ error: "AI assistant is not configured." }, { status: 400 });
    }

    if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
      return NextResponse.json({ error: "Invalid receipt items." }, { status: 400 });
    }

    if (audioBase64) {
      const audioCheck = validateBase64Audio(audioBase64, audioMimeType || "audio/webm");
      if (!audioCheck.ok) {
        return NextResponse.json({ error: audioCheck.error }, { status: 400 });
      }
    }

    const safeText = sanitizeString(text, 800);
    const safePeople = (Array.isArray(existingPeople) ? existingPeople : [])
      .slice(0, 40)
      .map((p) => sanitizeString(p, 50))
      .filter(Boolean);

    const safeHistory = (Array.isArray(history) ? history : [])
      .slice(-6)
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${sanitizeString(m.text, 300)}`)
      .join("\n");

    const itemListText = items
      .map(
        (it) =>
          `- id: "${sanitizeString(it.id, 64)}", name: "${sanitizeString(it.name, 100)}", qty: ${Number(it.quantity) || 1}, price: ${Number(it.price) || 0}, splitMode: "${it.splitMode || "equal"}", currentlyAssignedTo: [${(it.assignedTo || []).map((p) => sanitizeString(p, 50)).join(", ")}]`
      )
      .join("\n");

    const ai = new GoogleGenAI({ apiKey });

    const promptText = `You are CheqMate, a friendly conversational bill-splitting AI assistant.
You fluently understand English, Arabic (especially Egyptian Arabic / العامية المصرية), and Franco-Arabic.

Current receipt items:
${itemListText}

Known people at the table so far: ${safePeople.join(", ") || "None yet"}
${safeHistory ? `\nRecent conversation:\n${safeHistory}\n` : ""}
User UI language preference: ${lang === "ar" ? "Egyptian Arabic" : "English"} (reply in the same language the user spoke/typed).

Instructions:
1. If audio is provided, transcribe what the user said into "transcript". If text is provided, echo it cleanly into "transcript".
2. Return UPDATED assignments for any items mentioned (add, remove, reassign, or modify splits). Keep existing assignments for items NOT mentioned.
3. Support custom split modes: "equal", "percentage" (with splits: { person, value }), or "quantity" (with splits: { person, value }).
4. If the user asks to split the ENTIRE bill equally among everyone, set "splitBillEqually" to true.
5. Map "me"/"I"/"أنا"/"ana" -> "Me". Map "everyone"/"all"/"كلنا"/"kolena" -> every known person at the table.
6. If the user specifies who pays the delivery fee (e.g. "Ahmed pays the whole delivery", "أحمد هيشيل الدليفري كله", "Tamer and Mohamed split delivery"), return their name(s) in "deliveryFeePayers" (e.g. ["Ahmed"]). If they say split delivery among everyone, return [] in "deliveryFeePayers". If delivery is not mentioned, omit or leave null.
7. Write a short, warm "reply" confirming what you updated.
8. If an instruction is ambiguous or items remain unassigned, ask a concise follow-up question in "clarificationQuestion" (otherwise "").
${safeText ? `\nUser message: "${safeText}"` : ""}`;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (audioBase64) {
      parts.push({
        inlineData: {
          mimeType: (audioMimeType || "audio/webm").toLowerCase().split(";")[0].trim(),
          data: audioBase64,
        },
      });
    }
    parts.push({ text: promptText });

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: parts,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            transcript: { type: Type.STRING },
            reply: { type: Type.STRING },
            clarificationQuestion: { type: Type.STRING },
            splitBillEqually: { type: Type.BOOLEAN },
            deliveryFeePayers: { type: Type.ARRAY, items: { type: Type.STRING } },
            assignments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  itemId: { type: Type.STRING },
                  assignedTo: { type: Type.ARRAY, items: { type: Type.STRING } },
                  splitMode: { type: Type.STRING },
                  splits: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        person: { type: Type.STRING },
                        value: { type: Type.NUMBER },
                      },
                      required: ["person", "value"],
                    },
                  },
                },
                required: ["itemId", "assignedTo"],
              },
            },
          },
          required: ["transcript", "reply", "clarificationQuestion", "assignments"],
        },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json({ error: "Could not process request." }, { status: 502 });
    }

    const parsed = JSON.parse(rawText);
    const validIds = new Set(items.map((i) => i.id));

    const safeAssignments = (Array.isArray(parsed.assignments) ? parsed.assignments : [])
      .filter((a: { itemId: string }) => validIds.has(a.itemId))
      .map(
        (a: {
          itemId: string;
          assignedTo?: string[];
          splitMode?: string;
          splits?: Array<{ person: string; value: number }>;
        }) => ({
          itemId: a.itemId,
          assignedTo: (Array.isArray(a.assignedTo) ? a.assignedTo : [])
            .slice(0, 30)
            .map((p) => sanitizeString(p, 50))
            .filter(Boolean),
          splitMode:
            a.splitMode === "percentage" || a.splitMode === "quantity" ? a.splitMode : "equal",
          splits: Array.isArray(a.splits)
            ? a.splits.slice(0, 30).map((s) => ({
                person: sanitizeString(s.person, 50),
                value: Math.max(0, Number(s.value) || 0),
              }))
            : undefined,
        })
      );

    const safeDeliveryPayers = Array.isArray(parsed.deliveryFeePayers)
      ? parsed.deliveryFeePayers
          .slice(0, 30)
          .map((p: string) => sanitizeString(p, 50))
          .filter(Boolean)
      : undefined;

    return NextResponse.json({
      transcript: sanitizeString(parsed.transcript || safeText, 800),
      reply: sanitizeString(parsed.reply || "", 500),
      clarificationQuestion: sanitizeString(parsed.clarificationQuestion || "", 400),
      splitBillEqually: Boolean(parsed.splitBillEqually),
      deliveryFeePayers: safeDeliveryPayers,
      assignments: safeAssignments,
    });
  } catch (err) {
    console.error("Assignment error:", err);
    return NextResponse.json(
      { error: "Unable to process voice/chat right now. Please try again." },
      { status: 500 }
    );
  }
}
