"use client";

import { useState } from "react";
import { X, Mail, Lock, ShieldCheck, Loader2, AlertCircle, AtSign, CheckCircle2 } from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { checkUsernameAvailable } from "@/lib/socialApi";
import { Language } from "@/lib/types";

interface AuthModalProps {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function AuthModal({ lang, isOpen, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameStatus, setUsernameStatus] = useState<"idle" | "checking" | "available" | "taken">(
    "idle"
  );
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const supabaseReady = isSupabaseConfigured();

  const handleUsernameBlur = async () => {
    const clean = username.trim().toLowerCase().replace(/^@/, "");
    if (clean.length < 3) {
      setUsernameStatus("idle");
      return;
    }
    setUsernameStatus("checking");
    const avail = await checkUsernameAvailable(clean);
    setUsernameStatus(avail ? "available" : "taken");
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      if (mode === "signup") {
        const cleanUname = username.trim().toLowerCase().replace(/^@/, "");
        if (cleanUname.length < 3) {
          throw new Error(
            lang === "ar"
              ? "اسم المستخدم لازم يكون 3 حروف على الأقل."
              : "Username must be at least 3 characters."
          );
        }
        const avail = await checkUsernameAvailable(cleanUname);
        if (!avail) {
          setUsernameStatus("taken");
          throw new Error(
            lang === "ar"
              ? "الاسم ده مستخدم بالفعل — اختار اسم تاني."
              : "This name is already taken — please choose another name."
          );
        }

        const { error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim() || cleanUname,
              username: cleanUname,
            },
          },
        });
        if (err) throw err;
        setMessage(
          lang === "ar"
            ? "تم إنشاء الحساب! افحص إيميلك لتأكيد الحساب."
            : "Account created! Check your email to confirm your account."
        );
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) throw err;
        onSuccess();
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleOAuth = async (provider: "google") => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setError(null);
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin },
    });
    if (err) setError(err.message);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1C1917]/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFEDD5] text-[#E85D04]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1C1917]">
                {lang === "ar" ? "حساب CheqMate" : "CheqMate Account"}
              </h2>
              <p className="text-xs text-[#78716C]">
                {lang === "ar"
                  ? "مزامنة الفواتير والأصدقاء والجروبات"
                  : "Sync bills, friends & shared groups"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-[#78716C] hover:bg-[#F7F2EA]"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!supabaseReady ? (
          <div className="rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] p-4 text-xs text-[#9A3412] space-y-2 leading-relaxed">
            <p className="font-bold">
              {lang === "ar" ? "مفاتيح Supabase لم تُضف بعد" : "Supabase Cloud Not Connected Yet"}
            </p>
            <p>
              {lang === "ar"
                ? "أضف NEXT_PUBLIC_SUPABASE_URL و NEXT_PUBLIC_SUPABASE_ANON_KEY في Vercel وشغّل schema.sql + migration_friends.sql."
                : "Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in Vercel and run schema.sql + migration_friends.sql."}
            </p>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => handleOAuth("google")}
              className="w-full flex items-center justify-center gap-2 rounded-2xl border border-[#E7DFD3] bg-white py-2.5 text-xs font-bold text-[#1C1917] hover:bg-[#FAF6F0] transition"
            >
              <span className="font-black text-[#E85D04]">G</span>
              {lang === "ar" ? "المتابعة بحساب جوجل" : "Continue with Google"}
            </button>

            <div className="flex items-center gap-2">
              <div className="h-px flex-1 bg-[#E7DFD3]" />
              <span className="text-[11px] text-[#78716C]">
                {lang === "ar" ? "أو بالإيميل" : "or email"}
              </span>
              <div className="h-px flex-1 bg-[#E7DFD3]" />
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-3">
              {mode === "signup" && (
                <>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={lang === "ar" ? "الاسم بالكامل" : "Full Name"}
                    className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                  />

                  <div className="space-y-1">
                    <div className="relative">
                      <AtSign className="h-4 w-4 text-[#78716C] absolute start-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={30}
                        value={username}
                        onChange={(e) => {
                          setUsername(e.target.value);
                          setUsernameStatus("idle");
                        }}
                        onBlur={handleUsernameBlur}
                        placeholder={
                          lang === "ar" ? "اسم مستخدم فريد (مثلاً: ahmed_99)" : "Unique username (e.g. ahmed_99)"
                        }
                        className={`w-full rounded-xl border bg-[#F7F2EA]/70 ps-10 pe-3.5 py-2.5 text-sm text-[#1C1917] focus:bg-white focus:outline-none ${
                          usernameStatus === "taken"
                            ? "border-rose-500"
                            : usernameStatus === "available"
                              ? "border-emerald-500"
                              : "border-[#E7DFD3] focus:border-[#E85D04]"
                        }`}
                      />
                    </div>
                    {usernameStatus === "taken" && (
                      <p className="text-xs font-bold text-rose-600">
                        {lang === "ar"
                          ? "الاسم ده مستخدم بالفعل — اختار اسم تاني."
                          : "This name is taken — please choose another name."}
                      </p>
                    )}
                    {usernameStatus === "available" && (
                      <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {lang === "ar" ? "الاسم متاح!" : "Username is available!"}
                      </p>
                    )}
                  </div>
                </>
              )}

              <div className="relative">
                <Mail className="h-4 w-4 text-[#78716C] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 ps-10 pe-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="relative">
                <Lock className="h-4 w-4 text-[#78716C] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={lang === "ar" ? "كلمة المرور (8 حروف على الأقل)" : "Password (min 8 chars)"}
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 ps-10 pe-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700 font-medium">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
              {message && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-800 font-medium">
                  {message}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || usernameStatus === "taken"}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#E85D04] py-3 text-sm font-bold text-white hover:bg-[#D45303] disabled:opacity-50 transition"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === "signin"
                  ? lang === "ar"
                    ? "تسجيل الدخول"
                    : "Sign In"
                  : lang === "ar"
                    ? "إنشاء حساب جديد"
                    : "Create Account"}
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setError(null);
                setMessage(null);
                setUsernameStatus("idle");
              }}
              className="w-full text-center text-xs font-semibold text-[#78716C] hover:text-[#E85D04]"
            >
              {mode === "signin"
                ? lang === "ar"
                  ? "معندكش حساب؟ أنشئ حساب جديد"
                  : "New to CheqMate? Create an account"
                : lang === "ar"
                  ? "عندك حساب بالفعل؟ سجّل دخول"
                  : "Already have an account? Sign in"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
