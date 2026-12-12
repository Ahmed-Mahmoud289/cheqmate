"use client";

import { useEffect, useRef, useState } from "react";
import {
  Mic,
  Square,
  Send,
  Sparkles,
  UserPlus,
  Users,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Check,
  Wand2,
} from "lucide-react";
import { ReceiptData } from "@/lib/types";
import { formatMoney } from "@/lib/splitMath";
import { parseAssignmentsLocally } from "@/lib/localParser";
import { SAMPLE_ASSIGNMENT_TEXT } from "@/lib/sampleData";

interface StepAssignProps {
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
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lastTranscript, setLastTranscript] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      if (speechRecRef.current) {
        speechRecRef.current.stop();
      }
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
      return {
        ...item,
        assignedTo: exists
          ? item.assignedTo.filter((p) => p !== personName)
          : [...item.assignedTo, personName],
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
        assignedTo: allAssigned ? [] : [...people],
      };
    });
    onUpdateReceipt({ ...receipt, items: updatedItems });
  };

  const applyAiResponse = (
    assignments: Array<{ itemId: string; assignedTo: string[] }>,
    transcript?: string
  ) => {
    const map = new Map<string, string[]>();
    const discoveredPeople = new Set(people);

    for (const entry of assignments) {
      const cleanPeople = Array.from(
        new Set((entry.assignedTo || []).map((p) => p.trim()).filter(Boolean))
      );
      map.set(entry.itemId, cleanPeople);
      for (const p of cleanPeople) discoveredPeople.add(p);
    }

    const updatedItems = receipt.items.map((item) =>
      map.has(item.id) ? { ...item, assignedTo: map.get(item.id)! } : item
    );

    onUpdatePeople(Array.from(discoveredPeople));
    onUpdateReceipt({ ...receipt, items: updatedItems });
    if (transcript) setLastTranscript(transcript);
    setFeedback(`Updated ${assignments.length} item(s) automatically.`);
  };

  const handleApplyText = async (overrideText?: string) => {
    const textToParse = (overrideText ?? inputText).trim();
    if (!textToParse) return;

    setIsProcessing(true);
    setFeedback(null);

    try {
      if (isAiReady) {
        const res = await fetch("/api/assign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: receipt.items,
            text: textToParse,
            existingPeople: people,
            apiKey: clientApiKey || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "AI parsing failed");
        applyAiResponse(data.assignments || [], data.transcript);
        setInputText("");
      } else {
        const result = parseAssignmentsLocally(textToParse, receipt.items, people);
        const updatedItems = receipt.items.map((item) => ({
          ...item,
          assignedTo: result.assignments[item.id] ?? item.assignedTo,
        }));
        onUpdatePeople(result.discoveredPeople);
        onUpdateReceipt({ ...receipt, items: updatedItems });
        setLastTranscript(textToParse);
        if (result.matchedCount > 0) {
          setFeedback(`Matched ${result.matchedCount} item assignment(s) in Demo mode.`);
          setInputText("");
        } else {
          setFeedback(
            'Could not match items automatically — try "Ahmed had burger, Sara and Omar shared fries", or tap chips below.'
          );
        }
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not process text.");
    } finally {
      setIsProcessing(false);
    }
  };

  const startRecording = async () => {
    setFeedback(null);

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
              reader.onloadend = () => {
                const res = String(reader.result || "");
                resolve(res.split(",")[1] || "");
              };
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
                apiKey: clientApiKey || undefined,
              }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Voice parsing failed");
            applyAiResponse(data.assignments || [], data.transcript);
          } catch (err) {
            setFeedback(err instanceof Error ? err.message : "Could not process voice note.");
          } finally {
            setIsProcessing(false);
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start();
        setIsRecording(true);
        return;
      } catch {
        setFeedback("Microphone access was denied. You can still type below or tap items.");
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

    if (!SpeechRecCtor) {
      setFeedback(
        "Voice recording needs Live AI Mode (Gemini key) or a browser supporting Speech Recognition."
      );
      return;
    }

    const recognition = new SpeechRecCtor();
    recognition.lang = "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || "";
      if (transcript) {
        setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        handleApplyText(transcript);
      }
    };
    recognition.onerror = () => {
      setIsRecording(false);
      setFeedback("Could not hear speech clearly. Try again or type below.");
    };
    recognition.onend = () => {
      setIsRecording(false);
    };

    speechRecRef.current = recognition;
    setIsRecording(true);
    recognition.start();
  };

  const stopRecording = () => {
    setIsRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    if (speechRecRef.current) {
      speechRecRef.current.stop();
    }
  };

  const assignedCount = receipt.items.filter((i) => i.assignedTo.length > 0).length;
  const unassignedCount = receipt.items.length - assignedCount;

  return (
    <div className="space-y-4 pb-24">
      {/* Voice + Text Card */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-[#1C1917]">Speak or Type Who Ordered What</h2>
          <p className="text-xs text-[#78716C]">
            {isAiReady
              ? "AI listens in English, Arabic, or mixed!"
              : 'Say or type naturally — e.g. "Ahmed had burger, Sara & Omar shared pizza"'}
          </p>
        </div>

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
              {isRecording ? "Stop" : "Speak"}
            </span>
          </button>

          <div className="relative flex-1">
            <textarea
              rows={3}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder='e.g. "Ahmed had the burger and cola. Sara and Omar shared the pizza. Everyone splits the water."'
              className="h-full w-full resize-none rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA]/70 p-3 pr-11 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleApplyText()}
              disabled={isProcessing || !inputText.trim()}
              className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-xl bg-[#1C1917] text-white hover:bg-[#292524] disabled:opacity-35 transition"
              aria-label="Apply text assignment"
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
            Auto-fill sample dinner orders (Ahmed, Sara, Omar)
          </button>
        )}

        {lastTranscript && (
          <div className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA] px-3 py-2 text-xs text-[#57534E]">
            <span className="font-bold text-[#E85D04]">Heard: </span>
            &ldquo;{lastTranscript}&rdquo;
          </div>
        )}

        {feedback && (
          <div className="flex items-center gap-2 text-xs font-medium text-[#9A3412]">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#E85D04]" />
            <span>{feedback}</span>
          </div>
        )}
      </div>

      {/* People at the Table */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#E85D04]" />
          <h3 className="text-sm font-bold text-[#1C1917]">People at the Table ({people.length})</h3>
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
            placeholder="Add a friend's name..."
            className="flex-1 rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newPersonName.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#292524] disabled:opacity-40 transition"
          >
            <UserPlus className="h-3.5 w-3.5 text-[#FDBA74]" />
            Add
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
      </div>

      {/* Interactive Receipt Items Sheet */}
      <div>
        <div className="rounded-t-3xl border border-b-0 border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between border-b border-dashed border-[#DDD3C5] pb-2.5">
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[#78716C]">
              Tap to Fine-Tune
            </h3>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                unassignedCount === 0
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-[#FFEDD5] text-[#9A3412]"
              }`}
            >
              {unassignedCount === 0 ? "All assigned ✓" : `${unassignedCount} unassigned`}
            </span>
          </div>

          <div className="divide-y divide-dashed divide-[#E7DFD3]">
            {receipt.items.map((item) => (
              <div key={item.id} className="py-3 first:pt-1 last:pb-1">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <p className="text-sm font-bold text-[#1C1917]">
                      {item.quantity > 1 && (
                        <span className="mr-1.5 font-mono text-xs text-[#E85D04]">
                          {item.quantity}×
                        </span>
                      )}
                      {item.name}
                    </p>
                    <p className="text-xs text-[#78716C]">
                      {item.assignedTo.length > 1
                        ? `Split ${item.assignedTo.length} ways (${formatMoney(
                            item.price / item.assignedTo.length,
                            receipt.currency
                          )} each)`
                        : item.assignedTo.length === 1
                          ? `Assigned to ${item.assignedTo[0]}`
                          : "Not assigned yet"}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-sm font-bold text-[#1C1917] shrink-0">
                    {formatMoney(item.price, receipt.currency)}
                  </span>
                </div>

                {people.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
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
                        Split All
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#A8A29E]">
                    Speak/type above or add names to assign this item.
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="receipt-zigzag" />
      </div>

      {/* Sticky Bottom Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E7DFD3] bg-[#F7F2EA]/95 backdrop-blur-md px-4 py-3">
        <div className="mx-auto flex max-w-lg items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] px-4 py-3 text-sm font-semibold text-[#57534E] hover:bg-white transition"
          >
            <ArrowLeft className="h-4 w-4" />
            Items
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={assignedCount === 0}
            className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#E85D04] px-5 py-3 text-sm font-bold text-white hover:bg-[#D45303] disabled:opacity-40 active:scale-[0.99] transition shadow-sm"
          >
            See Final Breakdown
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
