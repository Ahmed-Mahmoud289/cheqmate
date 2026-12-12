"use client";

import { useRef, useState } from "react";
import { Camera, Upload, Sparkles, ReceiptText, PenLine, Loader2, AlertCircle } from "lucide-react";
import { ReceiptData } from "@/lib/types";

interface StepCaptureProps {
  isAiReady: boolean;
  clientApiKey: string;
  onReceiptReady: (receipt: ReceiptData, usedSample?: boolean) => void;
  onLoadSample: () => void;
  onStartManual: () => void;
  onOpenSettings: () => void;
}

export default function StepCapture({
  isAiReady,
  clientApiKey,
  onReceiptReady,
  onLoadSample,
  onStartManual,
  onOpenSettings,
}: StepCaptureProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>("image/jpeg");
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setMimeType(file.type || "image/jpeg");

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setPreviewUrl(result);
      const base64Part = result.split(",")[1];
      setImageBase64(base64Part || null);
    };
    reader.readAsDataURL(file);
  };

  const handleScanReceipt = async () => {
    if (!imageBase64) return;
    if (!isAiReady) {
      setError(
        "Add a free Gemini API key in Settings to scan real receipt photos, or try the Sample Dinner Bill below."
      );
      return;
    }

    setIsScanning(true);
    setError(null);

    try {
      const res = await fetch("/api/scan-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          apiKey: clientApiKey || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not scan receipt.");
      }

      onReceiptReady(data as ReceiptData, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to scan receipt.");
    } finally {
      setIsScanning(false);
    }
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Hidden file inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0])}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0])}
      />

      {/* Paper Receipt Hero Card with Serrated Bottom Edge */}
      <div>
        <div className="rounded-t-3xl border border-b-0 border-[#E7DFD3] bg-[#FFFDF9] p-6 shadow-sm">
          <div className="text-center border-b border-dashed border-[#DDD3C5] pb-4 mb-5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-[#78716C]">
              ★ TABLE CHECK ★
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1C1917]">
              Who owes what?
            </h1>
            <p className="mt-1 text-xs text-[#78716C] max-w-xs mx-auto leading-relaxed">
              Snap the paper receipt, speak or type who ate what, and split tax &amp; service fairly.
            </p>
          </div>

          {previewUrl ? (
            <div className="space-y-4">
              <div className="relative overflow-hidden rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA] max-h-72 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Receipt preview"
                  className="max-h-72 w-auto object-contain"
                />
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewUrl(null);
                    setImageBase64(null);
                    setError(null);
                  }}
                  disabled={isScanning}
                  className="rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA] px-4 py-3 text-sm font-semibold text-[#57534E] hover:bg-[#EFE7DB] transition"
                >
                  Retake
                </button>
                <button
                  type="button"
                  onClick={handleScanReceipt}
                  disabled={isScanning}
                  className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#D45303] active:scale-[0.99] disabled:opacity-60 transition shadow-sm"
                >
                  {isScanning ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Reading receipt...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Scan Receipt with AI
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#E85D04]/45 bg-[#FFF7ED] px-6 py-8 text-center hover:border-[#E85D04] hover:bg-[#FFEDD5]/60 active:scale-[0.99] transition"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E85D04] text-white shadow-md shadow-[#E85D04]/25">
                  <Camera className="h-7 w-7" />
                </div>
                <div>
                  <p className="text-base font-bold text-[#1C1917]">Scan Paper Receipt</p>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    Opens camera on mobile • Auto-reads items, tax &amp; service
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA]/80 px-4 py-3 text-sm font-semibold text-[#1C1917] hover:bg-[#EFE7DB] transition"
              >
                <Upload className="h-4 w-4 text-[#E85D04]" />
                Upload Receipt from Gallery
              </button>
            </div>
          )}

          {error && (
            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] p-3.5 text-xs text-[#9A3412]">
              <AlertCircle className="h-4 w-4 text-[#E85D04] shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <p>{error}</p>
                {!isAiReady && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="font-bold text-[#E85D04] underline underline-offset-2"
                  >
                    Open AI Settings →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="receipt-zigzag" />
      </div>

      {/* Divider */}
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-[#E7DFD3]" />
        <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#78716C]">
          Or start without a photo
        </span>
        <div className="h-px flex-1 bg-[#E7DFD3]" />
      </div>

      {/* Quick Start Actions */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onLoadSample}
          className="flex flex-col items-start gap-2 rounded-2xl border border-[#1C1917] bg-[#1C1917] p-4 text-left text-white hover:bg-[#292524] active:scale-[0.99] transition shadow-sm"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E85D04] text-white">
            <ReceiptText className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-white">Sample Dinner Bill</p>
            <p className="text-xs text-[#D6D3D1] mt-0.5">Instant demo with tax &amp; 12%</p>
          </div>
        </button>

        <button
          type="button"
          onClick={onStartManual}
          className="flex flex-col items-start gap-2 rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 text-left hover:border-[#D6CBB9] hover:bg-white active:scale-[0.99] transition shadow-sm"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F7F2EA] text-[#1C1917]">
            <PenLine className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#1C1917]">Enter Manually</p>
            <p className="text-xs text-[#78716C] mt-0.5">Type items &amp; prices yourself</p>
          </div>
        </button>
      </div>
    </div>
  );
}
