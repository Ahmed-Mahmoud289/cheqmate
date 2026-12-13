"use client";

import { useRef, useState } from "react";
import { Camera, Upload, Sparkles, ReceiptText, PenLine, Loader2, AlertCircle } from "lucide-react";
import { Language, ReceiptData } from "@/lib/types";
import { t } from "@/lib/i18n";

interface StepCaptureProps {
  lang: Language;
  isAiReady: boolean;
  clientApiKey: string;
  onReceiptReady: (receipt: ReceiptData, usedSample?: boolean) => void;
  onLoadSample: () => void;
  onStartManual: () => void;
  onOpenSettings: () => void;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.85;

async function compressReceiptImage(
  file: File
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    let width = 0;
    let height = 0;
    let drawable: CanvasImageSource;
    let bitmapToClose: ImageBitmap | null = null;

    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        width = bitmap.width;
        height = bitmap.height;
        drawable = bitmap;
        bitmapToClose = bitmap;
      } catch {
        const img = await loadHtmlImage(objectUrl);
        width = img.naturalWidth;
        height = img.naturalHeight;
        drawable = img;
      }
    } else {
      const img = await loadHtmlImage(objectUrl);
      width = img.naturalWidth;
      height = img.naturalHeight;
      drawable = img;
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not initialize image canvas.");

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(drawable, 0, 0, targetW, targetH);

    if (bitmapToClose) bitmapToClose.close();

    const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    const base64 = dataUrl.split(",")[1] || "";
    return { dataUrl, base64, mimeType: "image/jpeg" };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read this image file."));
    img.src = src;
  });
}

export default function StepCapture({
  lang,
  isAiReady,
  clientApiKey,
  onReceiptReady,
  onLoadSample,
  onStartManual,
  onOpenSettings,
}: StepCaptureProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [receiptMode, setReceiptMode] = useState<"restaurant" | "delivery">("restaurant");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>("image/jpeg");
  const [isPreparing, setIsPreparing] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setIsPreparing(true);

    try {
      const compressed = await compressReceiptImage(file);
      setPreviewUrl(compressed.dataUrl);
      setImageBase64(compressed.base64);
      setMimeType(compressed.mimeType);
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        setPreviewUrl(result);
        setImageBase64(result.split(",")[1] || null);
        setMimeType(file.type || "image/jpeg");
      };
      reader.onerror = () => {
        setError(
          lang === "ar"
            ? "مش قادرين نقرأ الصورة دي. جرّب تصوّر تاني."
            : "Could not read this photo. Please try taking another shot."
        );
      };
      reader.readAsDataURL(file);
    } finally {
      setIsPreparing(false);
      if (cameraInputRef.current) cameraInputRef.current.value = "";
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleScanReceipt = async () => {
    if (!imageBase64) return;
    if (!isAiReady) {
      setError(
        lang === "ar"
          ? "أضف مفتاح Gemini المجاني في الإعدادات عشان تقرأ الصور الحقيقية، أو جرّب الفاتورة التجريبية."
          : "Add a free Gemini API key in Settings to scan real receipt photos, or try the Sample Dinner Bill."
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
          receiptMode,
          apiKey: clientApiKey || undefined,
        }),
      });

      const rawText = await res.text();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(
          res.status === 413
            ? "Photo was too large. Please try again with a closer shot."
            : `Server error (${res.status}). Please try again.`
        );
      }

      if (!res.ok) {
        throw new Error(String(data.error || "Could not scan receipt."));
      }

      onReceiptReady(data as unknown as ReceiptData, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to scan receipt.");
    } finally {
      setIsScanning(false);
    }
  };

  return (
    <div className="space-y-5 pb-8">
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

      <div>
        <div className="rounded-t-3xl border border-b-0 border-[#E7DFD3] bg-[#FFFDF9] p-6 shadow-sm">
          <div className="text-center border-b border-dashed border-[#DDD3C5] pb-4 mb-5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#78716C]">
              {t(lang, "heroBadge")}
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1C1917]">
              {t(lang, "heroTitle")}
            </h1>
            <p className="mt-1 text-xs text-[#78716C] max-w-xs mx-auto leading-relaxed">
              {t(lang, "heroSubtitle")}
            </p>

            {/* Restaurant Receipt vs Egyptian Delivery App Screenshot Mode */}
            <div className="mt-4 inline-flex rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA] p-1 gap-1">
              <button
                type="button"
                onClick={() => setReceiptMode("restaurant")}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  receiptMode === "restaurant"
                    ? "bg-[#1C1917] text-white shadow-sm"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                🍽️ {lang === "ar" ? "فاتورة مطعم" : "Restaurant"}
              </button>
              <button
                type="button"
                onClick={() => setReceiptMode("delivery")}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  receiptMode === "delivery"
                    ? "bg-[#E85D04] text-white shadow-sm"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                🛵 {lang === "ar" ? "سكرين شوت دليفري (طلبات)" : "Delivery (Talabat)"}
              </button>
            </div>
          </div>

          {isPreparing ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#E85D04]" />
              <p className="text-sm font-semibold text-[#1C1917]">{t(lang, "optimizingPhoto")}</p>
            </div>
          ) : previewUrl ? (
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
                  {t(lang, "retake")}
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
                      {t(lang, "readingReceipt")}
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      {t(lang, "scanWithAi")}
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
                  <p className="text-base font-bold text-[#1C1917]">{t(lang, "scanPaper")}</p>
                  <p className="text-xs text-[#78716C] mt-0.5">{t(lang, "scanPaperSub")}</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 rounded-2xl border border-[#E7DFD3] bg-[#F7F2EA]/80 px-4 py-3 text-sm font-semibold text-[#1C1917] hover:bg-[#EFE7DB] transition"
              >
                <Upload className="h-4 w-4 text-[#E85D04]" />
                {t(lang, "uploadGallery")}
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
                    AI Settings →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="receipt-zigzag" />
      </div>

      {!previewUrl && !isPreparing && (
        <>
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-[#E7DFD3]" />
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#78716C]">
              {t(lang, "orWithoutPhoto")}
            </span>
            <div className="h-px flex-1 bg-[#E7DFD3]" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onLoadSample}
              className="flex flex-col items-start gap-2 rounded-2xl border border-[#1C1917] bg-[#1C1917] p-4 text-start text-white hover:bg-[#292524] active:scale-[0.99] transition shadow-sm"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E85D04] text-white">
                <ReceiptText className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">{t(lang, "sampleBill")}</p>
                <p className="text-xs text-[#D6D3D1] mt-0.5">{t(lang, "sampleBillSub")}</p>
              </div>
            </button>

            <button
              type="button"
              onClick={onStartManual}
              className="flex flex-col items-start gap-2 rounded-2xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 text-start hover:border-[#D6CBB9] hover:bg-white active:scale-[0.99] transition shadow-sm"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F7F2EA] text-[#1C1917]">
                <PenLine className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#1C1917]">{t(lang, "enterManual")}</p>
                <p className="text-xs text-[#78716C] mt-0.5">{t(lang, "enterManualSub")}</p>
              </div>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
