"use client";

import { useEffect, useState } from "react";
import { Settings2, Sparkles, Check } from "lucide-react";
import { ReceiptData } from "@/lib/types";
import { SAMPLE_RECEIPT } from "@/lib/sampleData";
import CheqMateLogo from "@/components/Logo";
import StepCapture from "@/components/StepCapture";
import StepReview from "@/components/StepReview";
import StepAssign from "@/components/StepAssign";
import StepSummary from "@/components/StepSummary";
import SettingsModal from "@/components/SettingsModal";

type Step = 1 | 2 | 3 | 4;

const STEP_LABELS: { step: Step; label: string }[] = [
  { step: 1, label: "Receipt" },
  { step: 2, label: "Review" },
  { step: 3, label: "Assign" },
  { step: 4, label: "Split" },
];

const EMPTY_RECEIPT: ReceiptData = {
  restaurantName: "",
  currency: "EGP",
  items: [{ id: "manual-1", name: "", quantity: 1, price: 0, assignedTo: [] }],
  tax: 0,
  serviceCharge: 0,
  tip: 0,
  discount: 0,
};

export default function HomePage() {
  const [step, setStep] = useState<Step>(1);
  const [receipt, setReceipt] = useState<ReceiptData>(EMPTY_RECEIPT);
  const [people, setPeople] = useState<string[]>([]);
  const [usedSample, setUsedSample] = useState(false);

  const [hasServerKey, setHasServerKey] = useState(false);
  const [clientApiKey, setClientApiKey] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("cheqmate_gemini_key") || "";
      if (saved) setClientApiKey(saved);
    } catch {
      // ignore
    }

    fetch("/api/status")
      .then((r) => r.json())
      .then((d) => setHasServerKey(Boolean(d.hasServerKey)))
      .catch(() => setHasServerKey(false));
  }, []);

  const isAiReady = hasServerKey || clientApiKey.trim().length > 0;

  const handleSaveClientKey = (key: string) => {
    setClientApiKey(key);
    try {
      if (key) {
        localStorage.setItem("cheqmate_gemini_key", key);
      } else {
        localStorage.removeItem("cheqmate_gemini_key");
      }
    } catch {
      // ignore
    }
  };

  const handleLoadSample = () => {
    setReceipt(structuredClone(SAMPLE_RECEIPT));
    setPeople(["Ahmed", "Sara", "Omar"]);
    setUsedSample(true);
    setStep(2);
  };

  const handleStartManual = () => {
    setReceipt({
      ...EMPTY_RECEIPT,
      items: [{ id: `manual-${Date.now()}`, name: "", quantity: 1, price: 0, assignedTo: [] }],
    });
    setPeople([]);
    setUsedSample(false);
    setStep(2);
  };

  const handleReceiptReady = (data: ReceiptData, isSample = false) => {
    setReceipt(data);
    setUsedSample(isSample);
    setStep(2);
  };

  const handleStartOver = () => {
    setReceipt(EMPTY_RECEIPT);
    setPeople([]);
    setUsedSample(false);
    setStep(1);
  };

  return (
    <div className="min-h-dvh bg-[#F7F2EA] text-[#1C1917]">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E7DFD3] bg-[#F7F2EA]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
          <button
            type="button"
            onClick={() => setStep(1)}
            className="flex items-center gap-2.5 text-left"
          >
            <CheqMateLogo className="h-9 w-9 shrink-0 shadow-sm" />
            <div>
              <span className="block text-base font-bold tracking-tight text-[#1C1917] leading-none">
                Cheq<span className="text-[#E85D04]">Mate</span>
              </span>
              <span className="font-mono text-[10px] font-medium text-[#78716C]">
                Bistro Bill Splitter
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
              isAiReady
                ? "border-[#FDBA74] bg-[#FFEDD5] text-[#9A3412] hover:bg-[#FED7AA]"
                : "border-[#E7DFD3] bg-[#FFFDF9] text-[#57534E] hover:border-[#D6CBB9]"
            }`}
          >
            {isAiReady ? (
              <>
                <Sparkles className="h-3.5 w-3.5 text-[#E85D04]" />
                Live AI
              </>
            ) : (
              <>
                <Settings2 className="h-3.5 w-3.5 text-[#78716C]" />
                Demo Mode
              </>
            )}
          </button>
        </div>

        {/* 4-Step Progress Stepper */}
        <div className="mx-auto max-w-lg px-4 pb-3">
          <div className="grid grid-cols-4 gap-1.5">
            {STEP_LABELS.map(({ step: s, label }) => {
              const isCurrent = step === s;
              const isCompleted = step > s;
              const canJump = s <= step;
              return (
                <button
                  key={s}
                  type="button"
                  disabled={!canJump}
                  onClick={() => canJump && setStep(s)}
                  className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
                    isCurrent
                      ? "bg-[#E85D04] text-white shadow-sm"
                      : isCompleted
                        ? "bg-[#FFEDD5] text-[#9A3412] hover:bg-[#FED7AA]"
                        : "bg-[#EFE7DB]/80 text-[#A8A29E] cursor-default"
                  }`}
                >
                  {isCompleted ? <Check className="h-3 w-3 stroke-[3]" /> : <span>{s}.</span>}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-lg px-4 pt-5">
        {step === 1 && (
          <StepCapture
            isAiReady={isAiReady}
            clientApiKey={clientApiKey}
            onReceiptReady={handleReceiptReady}
            onLoadSample={handleLoadSample}
            onStartManual={handleStartManual}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {step === 2 && (
          <StepReview
            receipt={receipt}
            onChange={setReceipt}
            onBack={() => setStep(1)}
            onNext={() => setStep(3)}
          />
        )}

        {step === 3 && (
          <StepAssign
            receipt={receipt}
            people={people}
            isAiReady={isAiReady}
            clientApiKey={clientApiKey}
            usedSample={usedSample}
            onUpdateReceipt={setReceipt}
            onUpdatePeople={setPeople}
            onBack={() => setStep(2)}
            onNext={() => setStep(4)}
          />
        )}

        {step === 4 && (
          <StepSummary
            receipt={receipt}
            onBack={() => setStep(3)}
            onStartOver={handleStartOver}
          />
        )}
      </main>

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        hasServerKey={hasServerKey}
        clientApiKey={clientApiKey}
        onSaveClientKey={handleSaveClientKey}
      />
    </div>
  );
}
