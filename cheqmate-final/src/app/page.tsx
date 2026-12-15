"use client";

import { useEffect, useMemo, useState } from "react";
import { Settings2, Sparkles, Check, Receipt, Globe, Users, UserPlus, User } from "lucide-react";
import { Language, ReceiptData, SavedBill } from "@/lib/types";
import { SAMPLE_RECEIPT } from "@/lib/sampleData";
import { calculateSplit, ContactPaymentLookup } from "@/lib/splitMath";
import {
  decodeShareableBillFromHash,
  deleteSavedBill,
  loadSavedBills,
  mergeBillsList,
  saveBillToHistory,
} from "@/lib/storage";
import {
  loadLocalFriends,
  loadLocalGroups,
  loadLocalProfile,
  LocalProfile,
  SavedFriend,
  SavedGroup,
  saveLocalFriends,
  saveLocalGroups,
  saveLocalProfile,
} from "@/lib/groupsStorage";
import { getSupabaseClient } from "@/lib/supabase";
import {
  createSharedGroup,
  deleteCloudBill,
  deleteCloudContact,
  fetchCloudBills,
  fetchCloudContacts,
  fetchSocialData,
  respondFriendRequest,
  saveMyCloudProfile,
  sendFriendRequest,
  setMyUsername,
  SocialData,
  upsertCloudBill,
  upsertCloudContact,
} from "@/lib/socialApi";
import { t } from "@/lib/i18n";
import CheqMateLogo from "@/components/Logo";
import StepCapture from "@/components/StepCapture";
import StepReview from "@/components/StepReview";
import StepAssign from "@/components/StepAssign";
import StepSummary from "@/components/StepSummary";
import GroupsTab from "@/components/GroupsTab";
import FriendsTab from "@/components/FriendsTab";
import MyInfoTab from "@/components/MyInfoTab";
import SettingsModal from "@/components/SettingsModal";
import AuthModal from "@/components/AuthModal";

type Step = 1 | 2 | 3 | 4;
type MainTab = "split" | "groups" | "friends" | "myinfo";

const EMPTY_RECEIPT: ReceiptData = {
  restaurantName: "",
  groupName: "",
  currency: "EGP",
  items: [{ id: "manual-1", name: "", quantity: 1, price: 0, assignedTo: [], splitMode: "equal" }],
  tax: 0,
  serviceCharge: 0,
  deliveryFee: 0,
  tip: 0,
  discount: 0,
  feeDistribution: "proportional",
  taxMethod: "parallel",
  splitBillEqually: false,
  payment: { paidBy: "", payers: [], coveredBy: {}, instapayHandle: "", vodafoneCash: "", paidStatus: {} },
};

export default function HomePage() {
  const [lang, setLang] = useState<Language>("en");
  const [tab, setTab] = useState<MainTab>("split");
  const [step, setStep] = useState<Step>(1);
  const [receipt, setReceipt] = useState<ReceiptData>(EMPTY_RECEIPT);
  const [people, setPeople] = useState<string[]>([]);
  const [usedSample, setUsedSample] = useState(false);

  const [savedBills, setSavedBills] = useState<SavedBill[]>([]);
  const [friends, setFriends] = useState<SavedFriend[]>([]);
  const [groups, setGroups] = useState<SavedGroup[]>([]);
  const [profile, setProfile] = useState<LocalProfile>({
    fullName: "",
    instapayHandle: "",
    vodafoneCash: "",
  });

  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [social, setSocial] = useState<SocialData | null>(null);
  const [hasServerKey, setHasServerKey] = useState(false);
  const [clientApiKey, setClientApiKey] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    try {
      const savedKey = localStorage.getItem("cheqmate_gemini_key") || "";
      if (savedKey) setClientApiKey(savedKey);
      const savedLang = localStorage.getItem("cheqmate_lang");
      if (savedLang === "ar" || savedLang === "en") setLang(savedLang);
    } catch {
      // ignore
    }

    setSavedBills(loadSavedBills());
    setFriends(loadLocalFriends());
    setGroups(loadLocalGroups());
    setProfile(loadLocalProfile());

    const shared = decodeShareableBillFromHash();
    if (shared) {
      setReceipt(shared.receipt);
      setPeople(shared.people);
      setStep(4);
      setTab("split");
    } else if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const joinGroup = params.get("joinGroup");
      if (joinGroup) {
        const mems = (params.get("members") || "")
          .split(",")
          .map((m) => m.trim())
          .filter(Boolean);
        setReceipt((prev) => ({ ...prev, groupName: joinGroup }));
        if (mems.length > 0) setPeople(mems);
      }
    }

    fetch("/api/status")
      .then((r) => r.json())
      .then((d) => setHasServerKey(Boolean(d.hasServerKey)))
      .catch(() => setHasServerKey(false));

    const supabase = getSupabaseClient();
    if (supabase) {
      const refreshSocial = async () => {
        const [sd, cloudBills, cloudContacts] = await Promise.all([
          fetchSocialData(),
          fetchCloudBills(),
          fetchCloudContacts(),
        ]);
        setSocial(sd);
        if (sd?.profile) {
          const syncedProfile: LocalProfile = {
            fullName: sd.profile.full_name || "",
            instapayHandle: sd.profile.instapay_handle || "",
            vodafoneCash: sd.profile.vodafone_cash || "",
            whatsappPhone: sd.profile.whatsapp_phone || "",
          };
          setProfile(syncedProfile);
          saveLocalProfile(syncedProfile);
        }

        // Sync Saved Contacts across laptop & mobile via public.friends
        if (cloudContacts.length > 0) {
          const mapped: SavedFriend[] = cloudContacts.map((c) => ({
            id: c.id,
            name: c.name,
            phone: c.phone,
            vodafoneCash: c.phone,
            instapay: c.instapay,
          }));
          setFriends(mapped);
          saveLocalFriends(mapped);
        }

        const localNow = loadSavedBills();
        const cloudIds = new Set(cloudBills.map((b) => b.id));
        const missingInCloud = localNow.filter((b) => !cloudIds.has(b.id));
        if (missingInCloud.length > 0) {
          Promise.all(missingInCloud.map((b) => upsertCloudBill(b))).catch(() => {});
        }
        if (cloudBills.length > 0) {
          setSavedBills((prev) => mergeBillsList(prev, cloudBills));
        }
      };

      supabase.auth.getUser().then(({ data }) => {
        setUserEmail(data.user?.email || null);
        if (data.user) refreshSocial();
      });

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        setUserEmail(session?.user?.email || null);
        if (session?.user) refreshSocial();
        else setSocial(null);
      });

      const rtChannel = supabase
        .channel("social-updates")
        .on("postgres_changes", { event: "*", schema: "public", table: "friend_requests" }, () => {
          refreshSocial();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "group_members" }, () => {
          refreshSocial();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "saved_bills" }, () => {
          refreshSocial();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => {
          refreshSocial();
        })
        .subscribe();

      return () => {
        subscription.unsubscribe();
        supabase.removeChannel(rtChannel);
      };
    }
  }, []);

  // Current user's known names (for strict payer-only WhatsApp reminders & personal spend)
  const currentUserNames = useMemo<string[]>(() => {
    const names = new Set<string>();
    if (profile.fullName.trim()) names.add(profile.fullName.trim().toLowerCase());
    if (social?.profile?.full_name?.trim()) names.add(social.profile.full_name.trim().toLowerCase());
    if (social?.profile?.username?.trim()) names.add(social.profile.username.trim().toLowerCase());
    if (names.size > 0) {
      names.add("me");
      names.add("أنا");
    }
    return Array.from(names);
  }, [profile.fullName, social]);

  // Unified lookup map (lowercase name/username -> InstaPay, Vodafone Cash & WhatsApp)
  const paymentLookup = useMemo<Record<string, ContactPaymentLookup>>(() => {
    const map: Record<string, ContactPaymentLookup> = {};
    if (profile.fullName.trim()) {
      map[profile.fullName.trim().toLowerCase()] = {
        instapay: profile.instapayHandle || undefined,
        vodafoneCash: profile.vodafoneCash || undefined,
        whatsappPhone: profile.whatsappPhone || undefined,
      };
    }
    if (social?.profile?.username) {
      map[social.profile.username.toLowerCase()] = {
        instapay: social.profile.instapay_handle || profile.instapayHandle || undefined,
        vodafoneCash: social.profile.vodafone_cash || profile.vodafoneCash || undefined,
        whatsappPhone: social.profile.whatsapp_phone || profile.whatsappPhone || undefined,
      };
    }
    for (const f of friends) {
      map[f.name.trim().toLowerCase()] = {
        instapay: f.instapay,
        vodafoneCash: f.vodafoneCash || f.phone,
        whatsappPhone: f.phone || f.vodafoneCash,
      };
    }
    for (const mf of social?.mutualFriends || []) {
      const info = {
        instapay: mf.instapay || undefined,
        vodafoneCash: mf.vodafoneCash || undefined,
        whatsappPhone: mf.whatsappPhone || mf.vodafoneCash || undefined,
      };
      if (mf.name) map[mf.name.trim().toLowerCase()] = info;
      if (mf.username) map[mf.username.trim().toLowerCase()] = info;
    }
    return map;
  }, [profile, friends, social]);

  const toggleLanguage = () => {
    const next: Language = lang === "en" ? "ar" : "en";
    setLang(next);
    try {
      localStorage.setItem("cheqmate_lang", next);
    } catch {
      // ignore
    }
  };

  const isAiReady = hasServerKey || clientApiKey.trim().length > 0;

  const handleSaveClientKey = (key: string) => {
    setClientApiKey(key);
    try {
      if (key) localStorage.setItem("cheqmate_gemini_key", key);
      else localStorage.removeItem("cheqmate_gemini_key");
    } catch {
      // ignore
    }
  };

  const withProfilePayment = (data: ReceiptData): ReceiptData => ({
    ...data,
    payment: {
      paidBy: data.payment?.paidBy || "",
      payers: data.payment?.payers || [],
      coveredBy: data.payment?.coveredBy || {},
      instapayHandle: data.payment?.instapayHandle || profile.instapayHandle || "",
      vodafoneCash: data.payment?.vodafoneCash || profile.vodafoneCash || "",
      paidStatus: data.payment?.paidStatus || {},
    },
  });

  const handleLoadSample = () => {
    setReceipt(withProfilePayment(structuredClone(SAMPLE_RECEIPT)));
    setPeople(["Ahmed", "Tamer", "Jomana"]);
    setUsedSample(true);
    setStep(2);
  };

  const handleStartManual = () => {
    setReceipt(
      withProfilePayment({
        ...EMPTY_RECEIPT,
        groupId: receipt.groupId,
        groupName: receipt.groupName || "",
        items: [
          {
            id: `manual-${Date.now()}`,
            name: "",
            quantity: 1,
            price: 0,
            assignedTo: [],
            splitMode: "equal",
          },
        ],
      })
    );
    setUsedSample(false);
    setStep(2);
  };

  const persistReceiptToGroupIfLinked = (nextReceipt: ReceiptData, ppl: string[]) => {
    if (!nextReceipt.groupId && !nextReceipt.groupName?.trim()) return;
    if (!nextReceipt.items || nextReceipt.items.length === 0) return;
    const total = nextReceipt.items.reduce((s, i) => s + (Number(i.price) || 0), 0);
    if (total <= 0) return;
    const stableId = nextReceipt.id || `bill-${Date.now()}`;
    const stamped: ReceiptData = {
      ...nextReceipt,
      id: stableId,
      createdAt: nextReceipt.createdAt || new Date().toISOString(),
    };
    const myShare = computeMyShare(stamped, ppl);
    const saved = saveBillToHistory(stamped, ppl, myShare);
    setSavedBills((prev) => mergeBillsList([saved], prev));
    if (userEmail) {
      upsertCloudBill(saved).catch(() => {});
    }
  };

  const handleReceiptReady = (data: ReceiptData, isSample = false) => {
    const stableId = data.id || receipt.id || `bill-${Date.now()}`;
    const nextReceipt = withProfilePayment({
      ...data,
      id: stableId,
      createdAt: data.createdAt || new Date().toISOString(),
      groupId: receipt.groupId || data.groupId,
      groupName: receipt.groupName || data.groupName || "",
    });
    setReceipt(nextReceipt);
    setUsedSample(isSample);
    setStep(2);
    // Automatically save any receipt captured/uploaded inside a group to that group's bills!
    persistReceiptToGroupIfLinked(nextReceipt, people);
  };

  const handleUpdateReceipt = (updated: ReceiptData) => {
    setReceipt(updated);
    if (updated.groupId || updated.groupName?.trim()) {
      persistReceiptToGroupIfLinked(updated, people);
    }
  };

  const handleStartOver = () => {
    if (typeof window !== "undefined" && window.location.hash.startsWith("#bill=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    setReceipt(withProfilePayment(EMPTY_RECEIPT));
    setPeople([]);
    setUsedSample(false);
    setStep(1);
    setTab("split");
  };

  const computeMyShare = (r: ReceiptData, ppl: string[]): number => {
    const sp = calculateSplit(r, ppl);
    if (currentUserNames.length > 0) {
      const mine = sp.people.find((p) =>
        currentUserNames.includes(p.name.trim().toLowerCase())
      );
      if (mine) return mine.total;
    }
    return sp.people.length > 0 ? sp.grandTotal / sp.people.length : sp.grandTotal;
  };

  const handleSaveHistory = () => {
    const myShare = computeMyShare(receipt, people);
    const saved = saveBillToHistory(receipt, people, myShare);
    setSavedBills((prev) => mergeBillsList([saved], prev));
    if (userEmail) {
      upsertCloudBill(saved).catch(() => {});
    }
  };

  const handleOpenSavedBill = (bill: SavedBill) => {
    setReceipt(bill.receipt);
    setPeople(bill.people);
    setUsedSample(false);
    setStep(4);
    setTab("split");
  };

  const handleDeleteSavedBill = (id: string) => {
    setSavedBills((prev) => prev.filter((b) => b.id !== id));
    deleteSavedBill(id);
    if (userEmail) {
      deleteCloudBill(id).catch(() => {});
    }
  };

  const handleMarkBillTransferPaid = (billId: string, debtorName: string) => {
    const target = savedBills.find((b) => b.id === billId);
    if (!target) return;
    const prevPay = target.receipt.payment || {
      paidBy: "",
      payers: [],
      coveredBy: {},
      instapayHandle: "",
      vodafoneCash: "",
      paidStatus: {},
    };
    const updatedReceipt: ReceiptData = {
      ...target.receipt,
      payment: {
        ...prevPay,
        paidStatus: { ...prevPay.paidStatus, [debtorName]: true },
      },
    };
    const saved = saveBillToHistory(updatedReceipt, target.people, target.myShare);
    setSavedBills((prev) => mergeBillsList([saved], prev));
    if (userEmail) {
      upsertCloudBill(saved).catch(() => {});
    }
  };

  const handleSaveProfile = (p: LocalProfile) => {
    setProfile(p);
    saveLocalProfile(p);
    if (userEmail) {
      saveMyCloudProfile(p).then(async (res) => {
        if (!res.ok) {
          // Fallback to direct update if save_my_profile RPC hasn't been created yet
          const supabase = getSupabaseClient();
          if (supabase) {
            const { data } = await supabase.auth.getUser();
            if (data.user) {
              await supabase
                .from("profiles")
                .update({
                  full_name: p.fullName.trim().slice(0, 100),
                  instapay_handle: p.instapayHandle.trim().slice(0, 80) || null,
                  vodafone_cash: p.vodafoneCash.trim().slice(0, 30) || null,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", data.user.id);
            }
          }
        }
        const sd = await fetchSocialData();
        if (sd) setSocial(sd);
      });
    }
  };

  const handleAddFriend = (f: Omit<SavedFriend, "id">) => {
    const tempId = `fr-${Date.now()}`;
    const next = [...friends, { ...f, id: tempId }];
    setFriends(next);
    saveLocalFriends(next);
    if (userEmail) {
      upsertCloudContact({
        name: f.name,
        phone: f.phone || f.vodafoneCash,
        instapay: f.instapay,
      }).then((cloudId) => {
        if (cloudId) {
          setFriends((prev) => {
            const updated = prev.map((item) => (item.id === tempId ? { ...item, id: cloudId } : item));
            saveLocalFriends(updated);
            return updated;
          });
        }
      });
    }
  };

  const handleDeleteFriend = (id: string) => {
    const next = friends.filter((f) => f.id !== id);
    setFriends(next);
    saveLocalFriends(next);
    if (userEmail) {
      deleteCloudContact(id).catch(() => {});
    }
  };

  const handleAddGroup = (name: string, members: string[]) => {
    const next: SavedGroup[] = [
      { id: `grp-${Date.now()}`, name, members, inviteCode: Math.random().toString(36).slice(2, 10) },
      ...groups,
    ];
    setGroups(next);
    saveLocalGroups(next);
  };

  const handleDeleteGroup = (id: string) => {
    const next = groups.filter((g) => g.id !== id);
    setGroups(next);
    saveLocalGroups(next);
  };

  const handleStartBillWithGroup = (group: SavedGroup) => {
    setReceipt(withProfilePayment({ ...EMPTY_RECEIPT, groupId: group.id, groupName: group.name }));
    setPeople(group.members);
    setStep(1);
    setTab("split");
  };

  const handleQuickAddGroupExpense = (
    group: SavedGroup,
    title: string,
    amount: number,
    paidBy: string
  ) => {
    const members = group.members.length > 0 ? group.members : [paidBy];
    const quickReceipt: ReceiptData = withProfilePayment({
      ...EMPTY_RECEIPT,
      id: `bill-${Date.now()}`,
      createdAt: new Date().toISOString(),
      groupId: group.id,
      groupName: group.name,
      restaurantName: title,
      items: [
        {
          id: `q-${Date.now()}`,
          name: title,
          quantity: 1,
          price: amount,
          assignedTo: members,
          splitMode: "equal",
        },
      ],
      payment: {
        paidBy,
        payers: [paidBy],
        coveredBy: {},
        instapayHandle: paymentLookup[paidBy.toLowerCase()]?.instapay || "",
        vodafoneCash: paymentLookup[paidBy.toLowerCase()]?.vodafoneCash || "",
        paidStatus: {},
      },
    });
    const myShare = computeMyShare(quickReceipt, members);
    const saved = saveBillToHistory(quickReceipt, members, myShare);
    setSavedBills((prev) => mergeBillsList([saved], prev));
    if (userEmail) {
      upsertCloudBill(saved).catch(() => {});
    }
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) await supabase.auth.signOut();
    setUserEmail(null);
    setSocial(null);
  };

  const refreshSocialNow = async () => {
    const sd = await fetchSocialData();
    setSocial(sd);
  };

  const handleClaimUsername = async (username: string) => {
    const res = await setMyUsername(username);
    if (res.ok) await refreshSocialNow();
    return res;
  };

  const handleSendFriendRequest = async (username: string) => {
    const res = await sendFriendRequest(username);
    if (res.ok) await refreshSocialNow();
    return res;
  };

  const handleRespondFriendRequest = async (requestId: string, accept: boolean) => {
    await respondFriendRequest(requestId, accept);
    await refreshSocialNow();
  };

  const handleCreateSharedGroup = async (
    name: string,
    extraMembers: string[],
    friendUserIds: string[]
  ) => {
    await createSharedGroup(name, extraMembers, friendUserIds);
    await refreshSocialNow();
  };

  const pendingReqCount = social?.incomingRequests?.length || 0;

  const STEP_LABELS: { step: Step; label: string }[] = [
    { step: 1, label: t(lang, "step1") },
    { step: 2, label: t(lang, "step2") },
    { step: 3, label: t(lang, "step3") },
    { step: 4, label: t(lang, "step4") },
  ];

  return (
    <div dir={lang === "ar" ? "rtl" : "ltr"} className="min-h-dvh bg-[#F7F2EA] text-[#1C1917]">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E7DFD3] bg-[#F7F2EA]/92 backdrop-blur-md print:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3 gap-2">
          <button
            type="button"
            onClick={() => {
              setTab("split");
              setStep(1);
            }}
            className="flex items-center gap-2.5 text-start"
          >
            <CheqMateLogo className="h-9 w-9 shrink-0 shadow-sm" />
            <div>
              <span className="block text-base font-bold tracking-tight text-[#1C1917] leading-none">
                Cheq<span className="text-[#E85D04]">Mate</span>
              </span>
              <span className="font-mono text-[10px] font-medium text-[#78716C]">
                {t(lang, "appTagline")}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1 rounded-full border border-[#E7DFD3] bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-bold text-[#1C1917] hover:border-[#E85D04] transition"
              aria-label="Toggle language"
            >
              <Globe className="h-3.5 w-3.5 text-[#E85D04]" />
              {lang === "en" ? "عربي" : "EN"}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-bold transition ${
                isAiReady
                  ? "border-[#FDBA74] bg-[#FFEDD5] text-[#9A3412] hover:bg-[#FED7AA]"
                  : "border-[#E7DFD3] bg-[#FFFDF9] text-[#57534E] hover:border-[#D6CBB9]"
              }`}
            >
              {isAiReady ? (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-[#E85D04]" />
                  {t(lang, "liveAi")}
                </>
              ) : (
                <>
                  <Settings2 className="h-3.5 w-3.5 text-[#78716C]" />
                  {t(lang, "demoMode")}
                </>
              )}
            </button>
          </div>
        </div>

        {/* 4 Dedicated Main Navigation Buttons: New Split, Groups, Friends, My Info */}
        <div className="mx-auto max-w-lg px-4 pb-2.5 space-y-2">
          <div className="grid grid-cols-4 gap-1 rounded-2xl bg-[#EFE7DB] p-1">
            <button
              type="button"
              onClick={() => setTab("split")}
              className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
                tab === "split"
                  ? "bg-[#FFFDF9] text-[#1C1917] shadow-sm"
                  : "text-[#78716C] hover:text-[#1C1917]"
              }`}
            >
              <Receipt className="h-3.5 w-3.5 text-[#E85D04] shrink-0" />
              <span className="truncate">{lang === "ar" ? "حساب" : "New Split"}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("groups")}
              className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
                tab === "groups"
                  ? "bg-[#FFFDF9] text-[#1C1917] shadow-sm"
                  : "text-[#78716C] hover:text-[#1C1917]"
              }`}
            >
              <Users className="h-3.5 w-3.5 text-[#E85D04] shrink-0" />
              <span className="truncate">{lang === "ar" ? "الجروبات" : "Groups"}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("friends")}
              className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
                tab === "friends"
                  ? "bg-[#FFFDF9] text-[#1C1917] shadow-sm"
                  : "text-[#78716C] hover:text-[#1C1917]"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5 text-[#E85D04] shrink-0" />
              <span className="truncate">{lang === "ar" ? "الأصدقاء" : "Friends"}</span>
              {pendingReqCount > 0 && (
                <span className="rounded-full bg-[#E85D04] px-1 font-mono text-[9px] font-bold text-white">
                  {pendingReqCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab("myinfo")}
              className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
                tab === "myinfo"
                  ? "bg-[#FFFDF9] text-[#1C1917] shadow-sm"
                  : "text-[#78716C] hover:text-[#1C1917]"
              }`}
            >
              <User className="h-3.5 w-3.5 text-[#E85D04] shrink-0" />
              <span className="truncate">{lang === "ar" ? "بياناتي" : "My Info"}</span>
            </button>
          </div>

          {tab === "split" && (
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
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-lg px-4 pt-5">
        {tab === "groups" ? (
          <GroupsTab
            lang={lang}
            userEmail={userEmail}
            groups={groups}
            social={social}
            savedBills={savedBills}
            paymentLookup={paymentLookup}
            currentUserNames={currentUserNames}
            onCreateSharedGroup={handleCreateSharedGroup}
            onAddLocalGroup={handleAddGroup}
            onDeleteLocalGroup={handleDeleteGroup}
            onStartBillWithGroup={handleStartBillWithGroup}
            onQuickAddGroupExpense={handleQuickAddGroupExpense}
            onOpenBill={handleOpenSavedBill}
          />
        ) : tab === "friends" ? (
          <FriendsTab
            lang={lang}
            userEmail={userEmail}
            friends={friends}
            social={social}
            onSendFriendRequest={handleSendFriendRequest}
            onRespondFriendRequest={handleRespondFriendRequest}
            onAddLocalFriend={handleAddFriend}
            onDeleteLocalFriend={handleDeleteFriend}
          />
        ) : tab === "myinfo" ? (
          <MyInfoTab
            lang={lang}
            userEmail={userEmail}
            profile={profile}
            social={social}
            savedBills={savedBills}
            currentUserNames={currentUserNames}
            paymentLookup={paymentLookup}
            onSaveProfile={handleSaveProfile}
            onSaveContactPhone={(name, phone) => handleAddFriend({ name, phone })}
            onClaimUsername={handleClaimUsername}
            onMarkTransferPaid={handleMarkBillTransferPaid}
            onOpenAuth={() => setAuthOpen(true)}
            onSignOut={handleSignOut}
            onOpenBill={handleOpenSavedBill}
            onDeleteBill={handleDeleteSavedBill}
          />
        ) : (
          <>
            {step === 1 && (
              <StepCapture
                lang={lang}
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
                lang={lang}
                receipt={receipt}
                onChange={handleUpdateReceipt}
                onBack={() => setStep(1)}
                onNext={() => setStep(3)}
              />
            )}
            {step === 3 && (
              <StepAssign
                lang={lang}
                receipt={receipt}
                people={people}
                isAiReady={isAiReady}
                clientApiKey={clientApiKey}
                usedSample={usedSample}
                onUpdateReceipt={handleUpdateReceipt}
                onUpdatePeople={setPeople}
                onBack={() => setStep(2)}
                onNext={() => setStep(4)}
              />
            )}
            {step === 4 && (
              <StepSummary
                lang={lang}
                receipt={receipt}
                people={people}
                paymentLookup={paymentLookup}
                currentUserNames={currentUserNames}
                onChangeReceipt={handleUpdateReceipt}
                onSaveHistory={handleSaveHistory}
                onSaveContactPhone={(name, phone) => handleAddFriend({ name, phone })}
                onBack={() => setStep(3)}
                onStartOver={handleStartOver}
              />
            )}
          </>
        )}
      </main>

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        hasServerKey={hasServerKey}
        clientApiKey={clientApiKey}
        onSaveClientKey={handleSaveClientKey}
      />

      <AuthModal
        lang={lang}
        isOpen={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={() => {}}
      />
    </div>
  );
}
