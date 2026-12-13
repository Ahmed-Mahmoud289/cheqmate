"use client";

import { useState } from "react";
import { KeyRound, Sparkles, X, CheckCircle2, ExternalLink } from "lucide-react";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  hasServerKey: boolean;
  clientApiKey: string;
  onSaveClientKey: (key: string) => void;
}

export default function SettingsModal({
  isOpen,
  onClose,
  hasServerKey,
  clientApiKey,
  onSaveClientKey,
}: SettingsModalProps) {
  const [draftKey, setDraftKey] = useState(clientApiKey);

  if (!isOpen) return null;

  const handleSave = () => {
    onSaveClientKey(draftKey.trim());
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1C1917]/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFEDD5] text-[#E85D04]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1C1917]">AI Mode Settings</h2>
              <p className="text-xs text-[#78716C]">Live Gemini AI &amp; Demo/Manual fallback</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-[#78716C] hover:bg-[#F7F2EA] hover:text-[#1C1917] transition"
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {hasServerKey ? (
          <div className="mb-4 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-950 leading-relaxed">
              <strong className="font-semibold">Server Gemini Key Active</strong> — Receipt photo
              scanning and voice AI parsing are enabled via <code>.env.local</code>.
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-[#57534E] leading-relaxed">
              CheqMate works immediately in <strong>Demo / Manual Mode</strong>. To scan real
              receipt photos and parse voice audio in any language, paste a free{" "}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 font-semibold text-[#E85D04] underline underline-offset-2 hover:text-[#C2410C]"
              >
                Google AI Studio key
                <ExternalLink className="h-3 w-3" />
              </a>{" "}
              below (stored only in your browser) or add <code>GEMINI_API_KEY</code> to{" "}
              <code>.env.local</code>.
            </p>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]">
                <KeyRound className="h-3.5 w-3.5 text-[#E85D04]" />
                Gemini API Key (Optional)
              </label>
              <input
                type="password"
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E85D04] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              {clientApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftKey("");
                    onSaveClientKey("");
                    onClose();
                  }}
                  className="rounded-xl border border-[#E7DFD3] bg-white px-4 py-2.5 text-xs font-semibold text-[#57534E] hover:bg-[#F7F2EA] transition"
                >
                  Clear Key
                </button>
              )}
              <button
                type="button"
                onClick={handleSave}
                className="flex-1 rounded-xl bg-[#E85D04] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#D45303] transition"
              >
                Save Settings
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
