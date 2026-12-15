"use client";

import { useState } from "react";
import {
  UserPlus,
  Bell,
  Check,
  X,
  AtSign,
  ExternalLink,
  Copy,
  Phone,
  Clock,
  Trash2,
} from "lucide-react";
import { Language } from "@/lib/types";
import { SavedFriend } from "@/lib/groupsStorage";
import { SocialData } from "@/lib/socialApi";
import {
  buildInstaPayUrl,
  buildWhatsAppDirectUrl,
  formatInstaPayDisplay,
  normalizeEgyptianWhatsApp,
  normalizeInstaPayInput,
} from "@/lib/splitMath";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";

interface FriendsTabProps {
  lang: Language;
  userEmail: string | null;
  friends: SavedFriend[];
  social: SocialData | null;
  onSendFriendRequest: (username: string) => Promise<{ ok: boolean; targetName?: string; error?: string }>;
  onRespondFriendRequest: (requestId: string, accept: boolean) => Promise<void>;
  onAddLocalFriend: (f: Omit<SavedFriend, "id">) => void;
  onDeleteLocalFriend: (id: string) => void;
}

export default function FriendsTab({
  lang,
  userEmail,
  friends,
  social,
  onSendFriendRequest,
  onRespondFriendRequest,
  onAddLocalFriend,
  onDeleteLocalFriend,
}: FriendsTabProps) {
  const [reqUsername, setReqUsername] = useState("");
  const [reqMsg, setReqMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [localName, setLocalName] = useState("");
  const [localWhatsapp, setLocalWhatsapp] = useState("");
  const [localInstapay, setLocalInstapay] = useState("");
  const [localVodafone, setLocalVodafone] = useState("");
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);

  const incoming = social?.incomingRequests || [];
  const outgoing = social?.outgoingRequests || [];
  const mutualFriends = social?.mutualFriends || [];

  const handleSendReq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqUsername.trim()) return;
    setReqMsg(null);
    const res = await onSendFriendRequest(reqUsername.trim());
    if (res.ok) {
      setReqMsg({
        ok: true,
        text:
          lang === "ar"
            ? `تم إرسال طلب صداقة لـ @${res.targetName}!`
            : `Friend request sent to @${res.targetName}!`,
      });
      setReqUsername("");
    } else if (res.error === "USER_NOT_FOUND") {
      setReqMsg({
        ok: false,
        text: lang === "ar" ? "مفيش مستخدم بالاسم ده." : "No user found with that username.",
      });
    } else if (res.error === "CANNOT_ADD_SELF") {
      setReqMsg({
        ok: false,
        text: lang === "ar" ? "مينفعش تضيف نفسك!" : "You cannot add yourself!",
      });
    } else if (res.error === "ALREADY_EXISTS") {
      setReqMsg({
        ok: false,
        text:
          lang === "ar"
            ? "أنتوا أصدقاء بالفعل أو في طلب صداقة معلق."
            : "Already friends or request already pending.",
      });
    } else {
      setReqMsg({ ok: false, text: res.error || "Could not send request." });
    }
  };

  const handleAddLocal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!localName.trim()) return;
    onAddLocalFriend({
      name: localName.trim(),
      phone: localWhatsapp.trim() || undefined,
      instapay: normalizeInstaPayInput(localInstapay) || undefined,
      vodafoneCash: localVodafone.trim() || undefined,
    });
    setLocalName("");
    setLocalWhatsapp("");
    setLocalInstapay("");
    setLocalVodafone("");
  };

  const copyVodafone = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedPhone(num);
      setTimeout(() => setCopiedPhone(null), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4 pb-16">
      {/* Incoming Friend Requests */}
      {incoming.length > 0 && (
        <div className="rounded-3xl border-2 border-[#E85D04] bg-[#FFF7ED] p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#E85D04]" />
            <h2 className="text-sm font-bold text-[#9A3412]">
              {lang === "ar"
                ? `طلبات صداقة جديدة (${incoming.length})`
                : `Incoming Friend Requests (${incoming.length})`}
            </h2>
          </div>
          <div className="space-y-2">
            {incoming.map((req) => (
              <div
                key={req.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-[#FDBA74] bg-white p-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#1C1917] truncate">
                    {req.senderUsername ? `@${req.senderUsername}` : req.senderName}
                  </p>
                  <p className="text-[11px] text-[#78716C]">
                    {lang === "ar" ? "بعتلك طلب صداقة" : "sent you a friend request"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRespondFriendRequest(req.id, true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {lang === "ar" ? "قبول" : "Accept"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRespondFriendRequest(req.id, false)}
                    className="rounded-xl border border-[#E7DFD3] p-1.5 text-[#78716C] hover:text-rose-600"
                    aria-label="Decline"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Friend by @username (Cloud Account) */}
      {userEmail && (
        <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#E85D04]" />
            <h2 className="text-sm font-bold text-[#1C1917]">
              {lang === "ar" ? "أضف صديق باسم المستخدم" : "Add Friend by Username"}
            </h2>
          </div>

          <form onSubmit={handleSendReq} className="flex gap-2">
            <div className="relative flex-1">
              <AtSign className="h-3.5 w-3.5 text-[#78716C] absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={reqUsername}
                onChange={(e) => setReqUsername(e.target.value)}
                placeholder={lang === "ar" ? "اكتب اسم مستخدم صاحبك..." : "Type friend's @username..."}
                className="w-full rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 ps-8 pe-3 py-2.5 text-xs font-medium text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!reqUsername.trim()}
              className="rounded-xl bg-[#E85D04] px-4 py-2 text-xs font-bold text-white hover:bg-[#D45303] disabled:opacity-40"
            >
              {lang === "ar" ? "إرسال طلب" : "Send"}
            </button>
          </form>

          {reqMsg && (
            <p className={`text-xs font-semibold ${reqMsg.ok ? "text-emerald-700" : "text-rose-600"}`}>
              {reqMsg.text}
            </p>
          )}

          {outgoing.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {outgoing.map((o) => (
                <span
                  key={o.id}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#D6CBB9] bg-[#F7F2EA] px-2.5 py-1 text-[11px] text-[#78716C]"
                >
                  <Clock className="h-3 w-3" />@{o.receiverUsername || o.receiverName} (
                  {lang === "ar" ? "في انتظار القبول" : "Pending"})
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Mutual Friends List (Cloud) with Direct InstaPay & Vodafone Cash */}
      {userEmail && (
        <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
          <h3 className="text-sm font-bold text-[#1C1917]">
            {lang === "ar"
              ? `أصدقائي (${mutualFriends.length})`
              : `My Friends (${mutualFriends.length})`}
          </h3>

          {mutualFriends.length === 0 ? (
            <p className="text-xs text-[#78716C]">
              {lang === "ar"
                ? "مفيش أصدقاء لسه — ابعت طلب صداقة فوق عشان يظهروا هنا ببيانات InstaPay وفودافون كاش."
                : "No friends yet — send a friend request above to see their InstaPay & Vodafone Cash here."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {mutualFriends.map((f) => {
                const ipUrl = f.instapay ? buildInstaPayUrl(f.instapay) : "";
                const rawName = (f.name || "").trim();
                const looksLikeEmailOrId =
                  !rawName || rawName.includes("@") || /\d{4,}/.test(rawName);
                const displayName =
                  !looksLikeEmailOrId
                    ? rawName
                    : f.username
                      ? `@${f.username}`
                      : rawName;
                const showSubUsername = Boolean(f.username && displayName !== `@${f.username}`);
                return (
                  <div
                    key={f.userId}
                    className="rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-bold text-[#1C1917]">{displayName}</p>
                        {showSubUsername && (
                          <p className="font-mono text-xs text-[#78716C]">@{f.username}</p>
                        )}
                      </div>
                      {ipUrl && (
                        <a
                          href={ipUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#D45303] shadow-sm"
                        >
                          ⚡ {lang === "ar" ? "ادفع InstaPay" : "Pay InstaPay"}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {f.instapay && (
                        ipUrl ? (
                          <a
                            href={ipUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-white border border-[#E85D04]/40 px-2.5 py-1 font-mono text-[11px] font-bold text-[#E85D04] hover:bg-[#FFF7ED]"
                          >
                            ⚡ {formatInstaPayDisplay(f.instapay)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => copyVodafone(formatInstaPayDisplay(f.instapay!))}
                            className="inline-flex items-center gap-1 rounded-lg bg-white border border-[#E85D04]/40 px-2.5 py-1 font-mono text-[11px] font-bold text-[#E85D04] hover:bg-[#FFF7ED]"
                          >
                            ⚡ {formatInstaPayDisplay(f.instapay)}
                            {copiedPhone === formatInstaPayDisplay(f.instapay) ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3 text-[#E85D04]" />
                            )}
                          </button>
                        )
                      )}
                      {f.vodafoneCash && (
                        <button
                          type="button"
                          onClick={() => copyVodafone(f.vodafoneCash!)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-[#E7DFD3] px-2.5 py-1 font-mono text-[11px] font-bold text-[#1C1917] hover:border-[#E85D04]"
                        >
                          <Phone className="h-3 w-3 text-[#E85D04]" />
                          {f.vodafoneCash}
                          {copiedPhone === f.vodafoneCash ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3 text-[#78716C]" />
                          )}
                        </button>
                      )}
                      {f.whatsappPhone && normalizeEgyptianWhatsApp(f.whatsappPhone).length >= 10 && (
                        <a
                          href={buildWhatsAppDirectUrl(f.whatsappPhone)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366]/15 border border-[#25D366]/40 px-2.5 py-1 font-mono text-[11px] font-bold text-[#128C7E] hover:bg-[#25D366]/25 transition"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5 text-[#25D366]" />
                          {f.whatsappPhone}
                        </a>
                      )}
                      {!f.instapay && !f.vodafoneCash && (
                        <span className="text-[11px] text-[#A8A29E]">
                          {lang === "ar"
                            ? "لم يضف بيانات الدفع بعد"
                            : "No payment details added yet"}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Local / Quick Contacts (works offline AND alongside cloud friends!) */}
      <div className="rounded-3xl border border-[#E7DFD3] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-[#E85D04]" />
          <h3 className="text-sm font-bold text-[#1C1917]">
            {lang === "ar"
              ? `جهات اتصال سريعة (${friends.length})`
              : `Saved Contacts (${friends.length})`}
          </h3>
        </div>

        <form onSubmit={handleAddLocal} className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={localName}
              onChange={(e) => setLocalName(e.target.value)}
              placeholder={lang === "ar" ? "اسم صاحبك (مثلاً: محمد)" : "Friend's name (e.g. Mohamed)"}
              className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
            <input
              type="tel"
              value={localWhatsapp}
              onChange={(e) => setLocalWhatsapp(e.target.value)}
              placeholder={lang === "ar" ? "واتساب (010...)" : "WhatsApp (010...)"}
              className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 font-mono text-xs text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={localInstapay}
              onChange={(e) => setLocalInstapay(e.target.value)}
              placeholder={lang === "ar" ? "رابط InstaPay (ipn.eg/S/...) أو اليوزر" : "InstaPay link (ipn.eg/S/...) or handle"}
              className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 text-xs text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={localVodafone}
              onChange={(e) => setLocalVodafone(e.target.value)}
              placeholder={lang === "ar" ? "فودافون كاش (010...)" : "Vodafone Cash (010...)"}
              className="rounded-xl border border-[#E7DFD3] bg-[#F7F2EA]/70 px-3 py-2 font-mono text-xs text-[#1C1917] focus:border-[#E85D04] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!localName.trim()}
            className="w-full rounded-xl bg-[#1C1917] py-2 text-xs font-bold text-white hover:bg-[#292524] disabled:opacity-40"
          >
            {lang === "ar" ? "+ حفظ صديق وبيانات الدفع" : "+ Save Friend & Payment Details"}
          </button>
        </form>

        {friends.length > 0 && (
          <div className="space-y-2">
            {friends.map((f) => {
              const ipUrl = f.instapay ? buildInstaPayUrl(f.instapay) : "";
              const vf = f.vodafoneCash || f.phone;
              return (
                <div
                  key={f.id}
                  className="rounded-2xl border border-[#EFE7DB] bg-[#FAF6F0] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#1C1917]">{f.name}</p>
                    <div className="flex items-center gap-1.5">
                      {ipUrl && (
                        <a
                          href={ipUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D45303]"
                        >
                          ⚡ InstaPay
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteLocalFriend(f.id)}
                        className="rounded-lg p-1.5 text-[#78716C] hover:text-rose-600"
                        aria-label="Delete friend"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {(f.instapay || vf || f.phone) && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      {f.instapay && (
                        ipUrl ? (
                          <a
                            href={ipUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-white border border-[#E85D04]/40 px-2 py-0.5 font-mono text-[11px] font-bold text-[#E85D04] hover:bg-[#FFF7ED]"
                          >
                            ⚡ {formatInstaPayDisplay(f.instapay)}
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => copyVodafone(formatInstaPayDisplay(f.instapay!))}
                            className="inline-flex items-center gap-1 rounded-lg bg-white border border-[#E85D04]/40 px-2 py-0.5 font-mono text-[11px] font-bold text-[#E85D04] hover:bg-[#FFF7ED]"
                          >
                            ⚡ {formatInstaPayDisplay(f.instapay)}
                            {copiedPhone === formatInstaPayDisplay(f.instapay) ? (
                              <Check className="h-2.5 w-2.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-2.5 w-2.5 text-[#E85D04]" />
                            )}
                          </button>
                        )
                      )}
                      {f.vodafoneCash && (
                        <button
                          type="button"
                          onClick={() => copyVodafone(f.vodafoneCash!)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-[#E7DFD3] px-2 py-0.5 font-mono text-[11px] font-bold text-[#1C1917]"
                        >
                          <Phone className="h-3 w-3 text-[#E85D04]" />
                          {f.vodafoneCash}
                          {copiedPhone === f.vodafoneCash ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3 text-[#78716C]" />
                          )}
                        </button>
                      )}
                      {f.phone && normalizeEgyptianWhatsApp(f.phone).length >= 10 && (
                        <a
                          href={buildWhatsAppDirectUrl(f.phone)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366]/15 border border-[#25D366]/40 px-2 py-0.5 font-mono text-[11px] font-bold text-[#128C7E] hover:bg-[#25D366]/25 transition"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5 text-[#25D366]" />
                          {f.phone}
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
