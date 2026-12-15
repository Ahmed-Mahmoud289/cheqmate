"use client";

import { useState } from "react";
import {
  X,
  Mail,
  Lock,
  ShieldCheck,
  Loader2,
  AlertCircle,
  AtSign,
  CheckCircle2,
  KeyRound,
  ArrowLeft,
} from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { checkUsernameAvailable } from "@/lib/socialApi";
import { Language } from "@/lib/types";

interface AuthModalProps {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type AuthView = "signin" | "signup" | "exists_recovery" | "verify_otp" | "reset_password";

export default function AuthModal({ lang, isOpen, onClose, onSuccess }: AuthModalProps) {
  const [view, setView] = useState<AuthView>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpPurpose, setOtpPurpose] = useState<"signup" | "reset">("reset");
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

  const handleSendOtpCode = async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !email.trim()) return;
    setLoading(true);
    setError(null);
    setMessage(null);
    setOtpCode("");
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          shouldCreateUser: false,
        },
      });
      if (otpErr) throw otpErr;
      setOtpPurpose("reset");
      setView("verify_otp");
      setMessage(
        lang === "ar"
          ? `بعتنالك كود التحقق (8 أرقام) على ${email.trim()}. اكتبه هنا عشان تغيّر كلمة المرور.`
          : `We sent an 8-digit verification code to ${email.trim()}. Enter it below to set a new password.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send verification code.");
    } finally {
      setLoading(false);
    }
  };

  const submitOtpCode = async (codeToVerify: string) => {
    const supabase = getSupabaseClient();
    const clean = codeToVerify.replace(/\D/g, "").slice(0, 8);
    if (!supabase || clean.length < 6 || loading) return;
    setLoading(true);
    setError(null);
    try {
      if (otpPurpose === "signup") {
        const { error: verErr } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: clean,
          type: "signup",
        });
        if (verErr) throw verErr;
        onSuccess();
        onClose();
      } else {
        const { error: verErr } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: clean,
          type: "email",
        });
        if (verErr) throw verErr;
        setNewPassword("");
        setConfirmPassword("");
        setView("reset_password");
        setMessage(
          lang === "ar"
            ? "تم تأكيد الكود بنجاح! اكتب كلمة المرور الجديدة واحفظها."
            : "Code verified! Enter and save your new password below."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === "ar"
            ? "الكود غير صحيح أو منتهي الصلاحية."
            : "Invalid or expired verification code."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (otpPurpose === "reset") {
      await handleSendOtpCode();
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase || !email.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const { error: resErr } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
      });
      if (resErr) throw resErr;
      setMessage(
        lang === "ar"
          ? `تم إعادة إرسال كود تأكيد الحساب إلى ${email.trim()}.`
          : `Verification code resent to ${email.trim()}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend verification code.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitOtpCode(otpCode);
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setError(null);
    if (newPassword.length < 8) {
      setError(
        lang === "ar"
          ? "كلمة المرور الجديدة لازم تكون 8 حروف على الأقل."
          : "New password must be at least 8 characters."
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(
        lang === "ar"
          ? "كلمتا المرور غير متطابقتين."
          : "Passwords do not match."
      );
      return;
    }
    setLoading(true);
    try {
      const { error: updErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updErr) throw updErr;
      setNewPassword("");
      setConfirmPassword("");
      setView("signin");
      onSuccess();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === "ar"
            ? "تعذّر تحديث كلمة المرور. حاول تاني."
            : "Could not update password. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSendPasswordReset = async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !email.trim()) return;
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (resetErr) throw resetErr;
      setMessage(
        lang === "ar"
          ? `تم إرسال رابط تغيير كلمة المرور إلى ${email.trim()}.`
          : `Password reset link sent to ${email.trim()}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset email.");
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      if (view === "signup") {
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

        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim() || cleanUname,
              username: cleanUname,
              whatsapp_phone: whatsappPhone.trim() || undefined,
            },
          },
        });

        // Detect already-registered email (both explicit error & Supabase empty identities array)
        const alreadyRegistered =
          (err && /already\s+registered|already\s+exists/i.test(err.message)) ||
          (!err && data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0);

        if (alreadyRegistered) {
          setView("exists_recovery");
          return;
        }

        if (err) throw err;

        if (data?.session) {
          onSuccess();
          onClose();
        } else {
          setOtpCode("");
          setOtpPurpose("signup");
          setView("verify_otp");
          setMessage(
            lang === "ar"
              ? `تم إنشاء الحساب! اكتب كود التحقق اللي اتبعت على ${email.trim()} لتأكيد إيميلك والدخول.`
              : `Account created! Enter the verification code sent to ${email.trim()} to confirm your email.`
          );
        }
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
        ) : view === "exists_recovery" ? (
          /* Existing Account Detected -> Offer Verification Code Recovery */
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] p-4 space-y-1.5">
              <p className="text-sm font-bold text-[#9A3412]">
                {lang === "ar"
                  ? "الإيميل ده مسجّل عندنا بالفعل!"
                  : "You already have an account with this email!"}
              </p>
              <p className="text-xs text-[#9A3412]/90 leading-relaxed">
                {lang === "ar"
                  ? `الإيميل (${email}) متسجل قبل كده. لو نسيت الباسورد، نقدر نبعتلك كود تحقق على إيميلك تدخل بيه على طول!`
                  : `(${email}) is already registered. Forgot your password? We can send a verification code straight to your email to get you back in right away!`}
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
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
              type="button"
              disabled={loading}
              onClick={handleSendOtpCode}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#E85D04] py-3 text-sm font-bold text-white hover:bg-[#D45303] disabled:opacity-50 transition"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              {lang === "ar" ? "ابعتلي كود تحقق على الإيميل" : "Send Verification Code to Email"}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={handleSendPasswordReset}
                className="rounded-xl border border-[#E7DFD3] bg-white py-2.5 text-xs font-bold text-[#1C1917] hover:bg-[#FAF6F0]"
              >
                {lang === "ar" ? "تغيير الباسورد" : "Reset Password"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setView("signin");
                  setError(null);
                  setMessage(null);
                }}
                className="rounded-xl bg-[#1C1917] py-2.5 text-xs font-bold text-white hover:bg-[#292524]"
              >
                {lang === "ar" ? "تسجيل الدخول" : "Sign In Instead"}
              </button>
            </div>
          </div>
        ) : view === "verify_otp" ? (
          /* Enter 6-Digit Email Verification Code */
          <form onSubmit={handleVerifyOtp} className="space-y-3.5">
            {message && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 font-medium leading-relaxed">
                {message}
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-[#78716C]">
                {lang === "ar" ? "كود التحقق من الإيميل (6 أو 8 أرقام)" : "Verification Code (from email)"}
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={8}
                required
                value={otpCode}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
                  setOtpCode(digits);
                  if (digits.length === 8) {
                    submitOtpCode(digits);
                  }
                }}
                placeholder="12345678"
                className="mt-1 w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA] px-4 py-3 text-center font-mono text-xl font-bold tracking-[0.25em] text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || otpCode.trim().length < 6}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#E85D04] py-3 text-sm font-bold text-white hover:bg-[#D45303] disabled:opacity-50 transition"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {otpPurpose === "signup"
                ? lang === "ar"
                  ? "تأكيد الإيميل والدخول"
                  : "Verify Email & Sign In"
                : lang === "ar"
                  ? "تأكيد الكود والمتابعة"
                  : "Verify Code & Continue"}
            </button>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setView(otpPurpose === "signup" ? "signup" : "signin");
                  setError(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#78716C] hover:text-[#1C1917]"
              >
                <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                {otpPurpose === "signup"
                  ? lang === "ar"
                    ? "رجوع لإنشاء الحساب"
                    : "Back to Sign Up"
                  : lang === "ar"
                    ? "رجوع لتسجيل الدخول"
                    : "Back to Sign In"}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleResendCode}
                className="text-xs font-semibold text-[#E85D04] hover:underline disabled:opacity-50"
              >
                {lang === "ar" ? "إعادة إرسال الكود" : "Resend Code"}
              </button>
            </div>
          </form>
        ) : view === "reset_password" ? (
          /* Set New Password View (after 8-digit OTP verification) */
          <form onSubmit={handleSaveNewPassword} className="space-y-3">
            {message && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 font-medium leading-relaxed">
                {message}
              </div>
            )}

            <div className="space-y-2.5">
              <div className="relative">
                <Lock className="h-4 w-4 text-[#78716C] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={8}
                  autoFocus
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={
                    lang === "ar" ? "كلمة المرور الجديدة (8 حروف على الأقل)" : "New password (min 8 chars)"
                  }
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 ps-10 pe-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="relative">
                <KeyRound className="h-4 w-4 text-[#78716C] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={
                    lang === "ar" ? "تأكيد كلمة المرور الجديدة" : "Confirm new password"
                  }
                  className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 ps-10 pe-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || newPassword.length < 8 || confirmPassword.length < 8}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#E85D04] py-3 text-sm font-bold text-white hover:bg-[#D45303] disabled:opacity-50 transition"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {lang === "ar" ? "حفظ كلمة المرور الجديدة والدخول" : "Save New Password & Sign In"}
            </button>
          </form>
        ) : (
          /* Normal Sign In / Sign Up Views */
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
              {view === "signup" && (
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
                          lang === "ar"
                            ? "اسم مستخدم فريد (مثلاً: ahmed_99)"
                            : "Unique username (e.g. ahmed_99)"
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

                  <input
                    type="tel"
                    required
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder={
                      lang === "ar"
                        ? "رقم الواتساب (مثلاً: 01012345678)"
                        : "WhatsApp Number (e.g. 01012345678)"
                    }
                    className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3.5 py-2.5 font-mono text-sm text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
                  />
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

              {view === "signin" && email.includes("@") && (
                <button
                  type="button"
                  onClick={handleSendOtpCode}
                  className="text-xs font-semibold text-[#E85D04] hover:underline"
                >
                  {lang === "ar"
                    ? "نسيت الباسورد؟ غيّره بكود التحقق على الإيميل"
                    : "Forgot password? Reset with 8-digit email code"}
                </button>
              )}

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
                {view === "signin"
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
                setView(view === "signin" ? "signup" : "signin");
                setError(null);
                setMessage(null);
                setUsernameStatus("idle");
              }}
              className="w-full text-center text-xs font-semibold text-[#78716C] hover:text-[#E85D04]"
            >
              {view === "signin"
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
