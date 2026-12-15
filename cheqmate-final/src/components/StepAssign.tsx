"use client";

import { useEffect, useRef, useState } from "react";
import {
  Mic,
  Square,
  Send,
  UserPlus,
  Users,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Check,
  Wand2,
  MessageSquare,
  HelpCircle,
} from "lucide-react";
import { ChatMessage, ItemSplitMode, Language, ReceiptData } from "@/lib/types";
import { formatMoney } from "@/lib/splitMath";
import { parseAssignmentsLocally } from "@/lib/localParser";
import { SAMPLE_ASSIGNMENT_TEXT } from "@/lib/sampleData";
import { t } from "@/lib/i18n";

interface StepAssignProps {
  lang: Language;
  receipt: ReceiptData;
  people: string[];
  isAiReady: boolean;
  clientApiKey: string;
  usedSample: boolean;
  onUpdateReceipt: (updated: ReceiptData) => void;
  onUpdatePeople: (people: string[]) => void;
  onBack: () => void;
  onNext: () => void;
}

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export default function StepAssign({
  lang,
  receipt,
  people,
  isAiReady,
  clientApiKey,
  usedSample,
  onUpdateReceipt,
  onUpdatePeople,
  onBack,
  onNext,
}: StepAssignProps) {
  const [inputText, setInputText] = useState("");
  const [newPersonName, setNewPersonName] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      if (speechRecRef.current) speechRecRef.current.stop();
    };
  }, []);

  const addPerson = (rawName: string) => {
    const cleaned = rawName.trim();
    if (!cleaned) return;
    if (!people.some((p) => p.toLowerCase() === cleaned.toLowerCase())) {
      onUpdatePeople([...people, cleaned]);
    }
    setNewPersonName("");
  };

  const togglePersonOnItem = (itemId: string, personName: string) => {
    const updatedItems = receipt.items.map((item) => {
      if (item.id !== itemId) return item;
      const exists = item.assignedTo.includes(personName);
      const nextAssigned = exists
        ? item.assignedTo.filter((p) => p !== personName)
        : [...item.assignedTo, personName];

      // Keep default percentages/quantities initialized cleanly
      const nextPct = { ...(item.percentages || {}) };
      const nextQty = { ...(item.quantities || {}) };
      if (!exists) {
        nextQty[personName] = 1;
        nextPct[personName] = Math.round(100 / Math.max(1, nextAssigned.length));
      } else {
        delete nextPct[personName];
        delete nextQty[personName];
      }

      return {
        ...item,
        assignedTo: nextAssigned,
        percentages: nextPct,
        quantities: nextQty,
      };
    });
    onUpdateReceipt({ ...receipt, splitBillEqually: false, items: updatedItems });
  };

  const setItemSplitMode = (itemId: string, mode: ItemSplitMode) => {
    const updatedItems = receipt.items.map((item) => {
      if (item.id !== itemId) return item;
      const pct: Record<string, number> = { ...(item.percentages || {}) };
      const qty: Record<string, number> = { ...(item.quantities || {}) };
      const n = Math.max(1, item.assignedTo.length);
      for (const p of item.assignedTo) {
        if (pct[p] === undefined) pct[p] = Math.round(100 / n);
        if (qty[p] === undefined) qty[p] = 1;
      }
      return { ...item, splitMode: mode, percentages: pct, quantities: qty };
    });
    onUpdateReceipt({ ...receipt, items: updatedItems });
  };

  const updateItemCustomValue = (
    itemId: string,
    person: string,
    field: "percentages" | "quantities",
    value: number
  ) => {
    const updatedItems = receipt.items.map((item) => {
      if (item.id !== itemId) return item;
      return {
        ...item,
        [field]: { ...(item[field] || {}), [person]: Math.max(0, value) },
      };
    });
    onUpdateReceipt({ ...receipt, items: updatedItems });
  };

  const assignEveryoneToItem = (itemId: string) => {
    if (people.length === 0) return;
    const updatedItems = receipt.items.map((item) => {
      if (item.id !== itemId) return item;
      const allAssigned = people.every((p) => item.assignedTo.includes(p));
      return {
        ...item,
        splitMode: "equal" as const,
        assignedTo: allAssigned ? [] : [...people],
      };
    });
    onUpdateReceipt({ ...receipt, splitBillEqually: false, items: updatedItems });
  };

  const applyAiResponse = (data: {
    transcript?: string;
    reply?: string;
    clarificationQuestion?: string;
    splitBillEqually?: boolean;
    deliveryFeePayers?: string[];
    assignments?: Array<{
      itemId: string;
      assignedTo: string[];
      splitMode?: string;
      splits?: Array<{ person: string; value: number }>;
    }>;
  }) => {
    const discoveredPeople = new Set(people);
    const map = new Map<
      string,
      {
        assignedTo: string[];
        splitMode: ItemSplitMode;
        percentages?: Record<string, number>;
        quantities?: Record<string, number>;
      }
    >();

    for (const entry of data.assignments || []) {
      const cleanPeople = Array.from(
        new Set((entry.assignedTo || []).map((p) => p.trim()).filter(Boolean))
      );
      for (const p of cleanPeople) discoveredPeople.add(p);

      const mode: ItemSplitMode =
        entry.splitMode === "percentage" || entry.splitMode === "quantity"
          ? entry.splitMode
          : "equal";
      const pct: Record<string, number> = {};
      const qty: Record<string, number> = {};

      if (Array.isArray(entry.splits)) {
        for (const s of entry.splits) {
          if (mode === "percentage") pct[s.person] = s.value;
          if (mode === "quantity") qty[s.person] = s.value;
        }
      }

      map.set(entry.itemId, {
        assignedTo: cleanPeople,
        splitMode: mode,
        percentages: Object.keys(pct).length ? pct : undefined,
        quantities: Object.keys(qty).length ? qty : undefined,
      });
    }

    const updatedItems = receipt.items.map((item) => {
      const patch = map.get(item.id);
      if (!patch) return item;
      return { ...item, ...patch };
    });

    if (Array.isArray(data.deliveryFeePayers)) {
      for (const dp of data.deliveryFeePayers) {
        if (dp.trim()) discoveredPeople.add(dp.trim());
      }
    }

    onUpdatePeople(Array.from(discoveredPeople));
    onUpdateReceipt({
      ...receipt,
      splitBillEqually: data.splitBillEqually ? true : receipt.splitBillEqually,
      deliveryFeePayers:
        Array.isArray(data.deliveryFeePayers) ? data.deliveryFeePayers : receipt.deliveryFeePayers,
      items: updatedItems,
    });

    const newMsgs: ChatMessage[] = [];
    if (data.transcript) {
      newMsgs.push({ id: `u-${Date.now()}`, role: "user", text: data.transcript });
    }
    if (data.reply) {
      newMsgs.push({ id: `a-${Date.now() + 1}`, role: "assistant", text: data.reply });
    }
    if (data.clarificationQuestion) {
      newMsgs.push({
        id: `c-${Date.now() + 2}`,
        role: "assistant",
        text: data.clarificationQuestion,
        isClarification: true,
      });
    }
    if (newMsgs.length > 0) {
      setMessages((prev) => [...prev, ...newMsgs]);
    }
  };

  const handleApplyText = async (overrideText?: string) => {
    const textToParse = (overrideText ?? inputText).trim();
    if (!textToParse) return;

    setIsProcessing(true);

    try {
      if (isAiReady) {
        const res = await fetch("/api/assign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: receipt.items,
            text: textToParse,
            existingPeople: people,
            history: messages.slice(-6),
            lang,
            apiKey: clientApiKey || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "AI parsing failed");
        applyAiResponse(data);
        setInputText("");
      } else {
        const result = parseAssignmentsLocally(textToParse, receipt.items, people);
        const updatedItems = receipt.items.map((item) => ({
          ...item,
          assignedTo: result.assignments[item.id] ?? item.assignedTo,
        }));
        onUpdatePeople(result.discoveredPeople);
        onUpdateReceipt({ ...receipt, items: updatedItems });
        setMessages((prev) => [
          ...prev,
          { id: `u-${Date.now()}`, role: "user", text: textToParse },
          {
            id: `a-${Date.now() + 1}`,
            role: "assistant",
            text:
              result.matchedCount > 0
                ? `Updated ${result.matchedCount} item assignment(s) in Demo mode.`
                : 'Try "Ahmed had burger, Tamer and Jomana shared fries" or tap chips below.',
          },
        ]);
        if (result.matchedCount > 0) setInputText("");
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: err instanceof Error ? err.message : "Could not process message.",
        },
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  const startRecording = async () => {
    if (isAiReady && typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
        audioChunksRef.current = [];

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunksRef.current.push(e.data);
        };

        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(audioChunksRef.current, {
            type: recorder.mimeType || "audio/webm",
          });
          if (blob.size === 0) return;

          setIsProcessing(true);
          try {
            const base64 = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(String(reader.result || "").split(",")[1] || "");
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });

            const res = await fetch("/api/assign", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                items: receipt.items,
                audioBase64: base64,
                audioMimeType: recorder.mimeType || "audio/webm",
                existingPeople: people,
                history: messages.slice(-6),
                lang,
                apiKey: clientApiKey || undefined,
              }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Voice parsing failed");
            applyAiResponse(data);
          } catch (err) {
            setMessages((prev) => [
              ...prev,
              {
                id: `e-${Date.now()}`,
                role: "assistant",
                text: err instanceof Error ? err.message : "Could not process voice note.",
              },
            ]);
          } finally {
            setIsProcessing(false);
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start();
        setIsRecording(true);
        return;
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            text:
              lang === "ar"
                ? "تم رفض إذن المايك. تقدر تكتب تحت أو تدوس على الأصناف."
                : "Microphone access was denied. You can still type below or tap items.",
          },
        ]);
        return;
      }
    }

    const SpeechRecCtor =
      typeof window !== "undefined"
        ? (
            window as unknown as {
              SpeechRecognition?: new () => BrowserSpeechRecognition;
              webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
            }
          ).SpeechRecognition ||
          (
            window as unknown as {
              webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
            }
          ).webkitSpeechRecognition
        : undefined;

    if (!SpeechRecCtor) return;
    const recognition = new SpeechRecCtor();
    recognition.lang = lang === "ar" ? "ar-EG" : "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || "";
      if (transcript) handleApplyText(transcript);
    };
    recognition.onerror = () => setIsRecording(false);
    recognition.onend = () => setIsRecording(false);
    speechRecRef.current = recognition;
    setIsRecording(true);
    recognition.start();
  };

  const stopRecording = () => {
    setIsRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    if (speechRecRef.current) speechRecRef.current.stop();
  };

  const assignedCount = receipt.items.filter((i) => i.assignedTo.length > 0).length;
  const unassignedCount = receipt.items.length - assignedCount;
  const canProceed = receipt.splitBillEqually ? people.length > 0 : assignedCount > 0;

  return (
    <div className="space-y-4 pb-24">
      {/* Conversational AI Voice + Chat Card */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[#E85D04]" />
          <div>
            <h2 className="text-sm font-bold text-[#1C1917]">{t(lang, "aiAssistantTitle")}</h2>
            <p className="text-xs text-[#78716C]">{t(lang, "aiAssistantSub")}</p>
          </div>
        </div>

        {/* Conversation History Thread */}
        {messages.length > 0 && (
          <div className="max-h-48 overflow-y-auto space-y-2 rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#1C1917] text-white"
                      : m.isClarification
                        ? "border border-[#FDBA74] bg-[#FFF7ED] text-[#9A3412] font-medium flex items-start gap-1.5"
                        : "border border-[#E7DFD3] bg-white text-[#1C1917]"
                  }`}
                >
                  {m.isClarification && (
                    <HelpCircle className="h-3.5 w-3.5 text-[#E85D04] shrink-0 mt-0.5" />
                  )}
                  <span>{m.text}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-stretch gap-2.5">
          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isProcessing}
            className={`relative flex w-16 shrink-0 flex-col items-center justify-center rounded-2xl border transition active:scale-95 ${
              isRecording
                ? "border-rose-600 bg-rose-600 text-white shadow-md"
                : "border-[#E85D04] bg-[#E85D04] text-white hover:bg-[#D45303] shadow-sm"
            }`}
            aria-label={isRecording ? "Stop recording" : "Start voice recording"}
          >
            {isRecording && (
              <span className="animate-pulse-ring absolute inset-0 rounded-2xl border-2 border-rose-400" />
            )}
            {isRecording ? <Square className="h-5 w-5 fill-current" /> : <Mic className="h-6 w-6" />}
            <span className="mt-1 text-[10px] font-bold">
              {isRecording ? t(lang, "stopBtn") : t(lang, "speakBtn")}
            </span>
          </button>

          <div className="relative flex-1">
            <textarea
              rows={3}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={t(lang, "chatPlaceholder")}
              className="h-full w-full resize-none rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA]/70 p-3 pe-11 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleApplyText()}
              disabled={isProcessing || !inputText.trim()}
              className="absolute bottom-2.5 end-2.5 flex h-8 w-8 items-center justify-center rounded-xl bg-[#1C1917] text-white hover:bg-[#292524] disabled:opacity-35 transition"
              aria-label="Send message"
            >
              {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {usedSample && unassignedCount > 0 && (
          <button
            type="button"
            onClick={() => handleApplyText(SAMPLE_ASSIGNMENT_TEXT)}
            disabled={isProcessing}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#FDBA74] bg-[#FFF7ED] px-3 py-2 text-xs font-bold text-[#9A3412] hover:bg-[#FFEDD5] transition"
          >
            <Wand2 className="h-3.5 w-3.5 text-[#E85D04]" />
            {t(lang, "autoFillSample")}
          </button>
        )}
      </div>

      {/* People at the Table + Split Whole Bill Equally Toggle */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#E85D04]" />
          <h3 className="text-sm font-bold text-[#1C1917]">
            {t(lang, "peopleHeading")} ({people.length})
          </h3>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            addPerson(newPersonName);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={newPersonName}
            onChange={(e) => setNewPersonName(e.target.value)}
            placeholder={t(lang, "addFriendPlaceholder")}
            className="flex-1 rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newPersonName.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#292524] disabled:opacity-40 transition"
          >
            <UserPlus className="h-3.5 w-3.5 text-[#FDBA74]" />
            {t(lang, "addBtn")}
          </button>
        </form>

        {people.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {people.map((person) => (
              <span
                key={person}
                className="inline-flex items-center rounded-full bg-[#FFEDD5] px-3 py-1 text-xs font-bold text-[#9A3412]"
              >
                {person}
              </span>
            ))}
          </div>
        )}

        {/* Split Entire Bill Equally Switch */}
        <label className="flex items-center justify-between gap-3 rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-3 cursor-pointer">
          <div>
            <p className="text-xs font-bold text-[#1C1917]">{t(lang, "splitWholeEqually")}</p>
            <p className="text-[11px] text-[#78716C]">{t(lang, "splitWholeEquallySub")}</p>
          </div>
          <input
            type="checkbox"
            checked={Boolean(receipt.splitBillEqually)}
            onChange={(e) => onUpdateReceipt({ ...receipt, splitBillEqually: e.target.checked })}
            className="h-5 w-5 accent-[#E85D04]"
          />
        </label>
      </div>

      {/* Per-Item Custom Splitting (Equal / % / Qty) */}
      {!receipt.splitBillEqually && (
        <div>
          <div className="rounded-t-3xl border border-b-0 border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between border-b border-dashed border-[#DDD3C5] pb-2.5">
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[#78716C]">
                {t(lang, "fineTuneHeading")}
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  unassignedCount === 0
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-[#FFEDD5] text-[#9A3412]"
                }`}
              >
                {unassignedCount === 0
                  ? t(lang, "allAssigned")
                  : `${unassignedCount} ${t(lang, "unassignedCount")}`}
              </span>
            </div>

            <div className="divide-y divide-dashed divide-[#E7DFD3]">
              {receipt.items.map((item) => {
                const mode = item.splitMode || "equal";
                return (
                  <div key={item.id} className="py-3 first:pt-1 last:pb-1 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#1C1917]">
                          {item.quantity > 1 && (
                            <span className="me-1.5 font-mono text-xs text-[#E85D04]">
                              {item.quantity}×
                            </span>
                          )}
                          {item.name}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-bold text-[#1C1917] shrink-0">
                        {formatMoney(item.price, receipt.currency)}
                      </span>
                    </div>

                    {people.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {people.map((person) => {
                          const active = item.assignedTo.includes(person);
                          return (
                            <button
                              key={person}
                              type="button"
                              onClick={() => togglePersonOnItem(item.id, person)}
                              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition active:scale-95 ${
                                active
                                  ? "bg-[#E85D04] text-white shadow-sm"
                                  : "border border-[#E7DFD3] bg-[#F7F2EA] text-[#57534E] hover:border-[#D6CBB9]"
                              }`}
                            >
                              {active && <Check className="h-3 w-3 stroke-[3]" />}
                              {person}
                            </button>
                          );
                        })}
                        {people.length > 1 && (
                          <button
                            type="button"
                            onClick={() => assignEveryoneToItem(item.id)}
                            className="rounded-full border border-dashed border-[#D6CBB9] px-2.5 py-1 text-[11px] font-semibold text-[#78716C] hover:border-[#E85D04] hover:text-[#E85D04] transition"
                          >
                            {t(lang, "splitAll")}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Custom Split Mode Tabs (when 2+ people assigned) */}
                    {item.assignedTo.length >= 2 && (
                      <div className="pt-1 space-y-2">
                        <div className="inline-flex rounded-lg border border-[#E7DFD3] bg-[#F7F2EA] p-0.5 text-[10px] font-bold">
                          {(["equal", "percentage", "quantity"] as ItemSplitMode[]).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setItemSplitMode(item.id, m)}
                              className={`rounded-md px-2.5 py-1 transition ${
                                mode === m
                                  ? "bg-[#1C1917] text-white"
                                  : "text-[#78716C] hover:text-[#1C1917]"
                              }`}
                            >
                              {m === "equal"
                                ? t(lang, "modeEqual")
                                : m === "percentage"
                                  ? t(lang, "modePercent")
                                  : t(lang, "modeQty")}
                            </button>
                          ))}
                        </div>

                        {mode !== "equal" && (
                          <div className="grid grid-cols-2 gap-2">
                            {item.assignedTo.map((person) => (
                              <div
                                key={person}
                                className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE7DB] bg-[#FAF6F0] px-2.5 py-1.5 text-xs"
                              >
                                <span className="font-semibold text-[#1C1917] truncate">
                                  {person}
                                </span>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    step={mode === "percentage" ? 5 : 1}
                                    value={
                                      mode === "percentage"
                                        ? (item.percentages?.[person] ?? 0)
                                        : (item.quantities?.[person] ?? 1)
                                    }
                                    onChange={(e) =>
                                      updateItemCustomValue(
                                        item.id,
                                        person,
                                        mode === "percentage" ? "percentages" : "quantities",
                                        Number(e.target.value) || 0
                                      )
                                    }
                                    className="w-14 rounded-lg border border-[#E7DFD3] bg-white px-1.5 py-1 text-end font-mono font-bold text-[#1C1917] focus:border-[#E85D04] focus:outline-none"
                                  />
                                  <span className="font-mono text-[10px] text-[#78716C]">
                                    {mode === "percentage" ? "%" : "×"}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="receipt-zigzag" />
        </div>
      )}

      {/* Flexible Delivery Fee Payer Selector (Point 4) */}
      {receipt.deliveryFee > 0 && people.length > 0 && (
        <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#1C1917]">
                🛵 {lang === "ar" ? "مين هيدفع رسوم التوصيل (الدليفري)؟" : "Who pays the Delivery Fee?"}
              </p>
              <p className="text-[11px] text-[#78716C]">
                {lang === "ar"
                  ? "اختار شخص يشيلها لوحده أو سيبها على الكل (أو قولها بالصوت!)"
                  : "Pick 1 person to cover it all, or leave split across everyone (or say it by voice!)"}
              </p>
            </div>
            <span className="font-mono text-xs font-bold text-[#E85D04] shrink-0">
              {formatMoney(receipt.deliveryFee, receipt.currency)}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateReceipt({ ...receipt, deliveryFeePayers: [] })}
              className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                !receipt.deliveryFeePayers || receipt.deliveryFeePayers.length === 0
                  ? "bg-[#1C1917] text-white"
                  : "border border-[#E7DFD3] bg-[#F7F2EA] text-[#57534E]"
              }`}
            >
              {lang === "ar" ? "الكل" : "Everyone"}
            </button>
            {people.map((person) => {
              const selected = (receipt.deliveryFeePayers || []).includes(person);
              return (
                <button
                  key={person}
                  type="button"
                  onClick={() => {
                    const cur = receipt.deliveryFeePayers || [];
                    const next = selected ? cur.filter((p) => p !== person) : [...cur, person];
                    onUpdateReceipt({ ...receipt, deliveryFeePayers: next });
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                    selected
                      ? "bg-[#E85D04] text-white"
                      : "border border-[#E7DFD3] bg-[#F7F2EA] text-[#57534E] hover:border-[#E85D04]"
                  }`}
                >
                  {person}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Sticky Bottom Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E7DFD3] bg-[#F7F2EA]/95 backdrop-blur-md px-4 py-3">
        <div className="mx-auto flex max-w-lg items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] px-4 py-3 text-sm font-semibold text-[#57534E] hover:bg-white transition"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            {t(lang, "itemsBtn")}
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!canProceed}
            className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#E85D04] px-5 py-3 text-sm font-bold text-white hover:bg-[#D45303] disabled:opacity-40 active:scale-[0.99] transition shadow-sm"
          >
            {t(lang, "seeBreakdown")}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </button>
        </div>
      </div>
    </div>
  );
}
