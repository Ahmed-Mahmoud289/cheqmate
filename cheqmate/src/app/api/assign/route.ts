import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { ReceiptItem } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      items,
      text,
      audioBase64,
      audioMimeType,
      existingPeople,
      apiKey: clientApiKey,
    } = body as {
      items: ReceiptItem[];
      text?: string;
      audioBase64?: string;
      audioMimeType?: string;
      existingPeople?: string[];
      apiKey?: string;
    };

    const apiKey = process.env.GEMINI_API_KEY?.trim() || clientApiKey?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "No Gemini API key configured." },
        { status: 400 }
      );
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "No receipt items provided." }, { status: 400 });
    }

    const ai = new GoogleGenAI({ apiKey });

    const itemListText = items
      .map(
        (it) =>
          `- id: "${it.id}", name: "${it.name}", qty: ${it.quantity}, price: ${it.price}, currentlyAssignedTo: [${it.assignedTo.join(", ")}]`
      )
      .join("\n");

    const promptText = `You are CheqMate, a bill-splitting assistant.
Here are the items on the receipt:
${itemListText}

Known people at the table so far: ${(existingPeople ?? []).join(", ") || "None yet"}

The user is telling you (via text or voice audio, which may be in English, Arabic, or mixed) who ordered or shared which items.
Instructions:
1. If audio is provided, transcribe what the user said into "transcript". If text is provided, echo it cleanly into "transcript".
2. Return the UPDATED assignments for the items mentioned (keep existing assignments for items NOT mentioned, or merge if someone else is added to a shared item, unless the user explicitly reassigns/removes them).
3. If the user says "me" or "I" or "أنا", use the name "Me".
4. If the user says "everyone" / "all of us" / "كلنا", assign that item to EVERY person mentioned or already known at the table.
5. Normalize person names consistently (e.g. capitalize cleanly, avoid duplicates like "ahmed" and "Ahmed").
6. Match fuzzy item names (e.g. "fries" -> "Truffle Fries", "burger" -> "Smoked Smash Burger").
${text ? `\nUser text: "${text}"` : ""}`;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (audioBase64) {
      parts.push({
        inlineData: {
          mimeType: audioMimeType || "audio/webm",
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
            assignments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  itemId: { type: Type.STRING },
                  assignedTo: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ["itemId", "assignedTo"],
              },
            },
          },
          required: ["transcript", "assignments"],
        },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json({ error: "Gemini returned an empty response." }, { status: 502 });
    }

    const parsed = JSON.parse(rawText);
    return NextResponse.json({
      transcript: parsed.transcript || text || "",
      assignments: Array.isArray(parsed.assignments) ? parsed.assignments : [],
    });
  } catch (err) {
    console.error("Assignment error:", err);
    const message = err instanceof Error ? err.message : "Failed to parse assignments.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
