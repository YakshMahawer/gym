"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Phone,
  Mail,
  Calendar,
  MapPin,
  Briefcase,
  Heart,
  CreditCard,
  Plus,
  Edit,
  Pencil,
  Trash2,
  AlertTriangle,
  CheckCircle,
  MessageCircle,
  ShieldAlert,
  IndianRupee,
  RefreshCw,
  Printer,
  Sparkles,
  MessageSquare,
  Gift,
  Clock,
  Camera,
  User,
  Check,
  X,
  AlertCircle,
  Cake,
} from "lucide-react";
import { formatINR, formatDate, formatDateTime, calculateDaysRemaining } from "@/lib/utils";
import { AddPaymentModal } from "@/components/modals/AddPaymentModal";
import { AddPTModal } from "@/components/modals/AddPTModal";
import { ReceiptModal } from "@/components/payments/ReceiptModal";
import { DeleteReceiptModal } from "@/components/modals/DeleteReceiptModal";
import { EditPaymentDateModal } from "@/components/modals/EditPaymentDateModal";
import { SendExpiryWhatsAppModal } from "@/components/modals/SendExpiryWhatsAppModal";
import { SendExtensionWhatsAppModal } from "@/components/modals/SendExtensionWhatsAppModal";
import { SendPaymentDueWhatsAppModal } from "@/components/modals/SendPaymentDueWhatsAppModal";
import { renewSubscription, deleteMember, updateMemberPhoto } from "@/lib/actions/members";
import { updatePTSessions } from "@/lib/actions/pt";
import { sendReceiptWhatsAppAction } from "@/lib/actions/whatsapp-automation";
import { PaymentMethod } from "@prisma/client";
import { Dumbbell } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";

interface MemberDetailClientProps {
  member: any;
  plans: any[];
}

export function MemberDetailClient({ member, plans }: MemberDetailClientProps) {
  const router = useRouter();
  const { canEdit, canDelete } = useAuth();
  const [activeTab, setActiveTab] = useState<"overview" | "payments" | "health">("overview");
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [collectTargetType, setCollectTargetType] = useState<"MEMBERSHIP_FEE" | "PERSONAL_TRAINING">("MEMBERSHIP_FEE");
  const [renewalModalOpen, setRenewalModalOpen] = useState(false);
  const [ptModalOpen, setPtModalOpen] = useState(false);
  const [expiryModalOpen, setExpiryModalOpen] = useState(false);
  const [extensionModalOpen, setExtensionModalOpen] = useState(false);
  const [dueReminderModalOpen, setDueReminderModalOpen] = useState(false);
  const [sendingWaPaymentId, setSendingWaPaymentId] = useState<string | null>(null);
  const [selectedReceiptForPrint, setSelectedReceiptForPrint] = useState<any | null>(null);
  const [editingPayment, setEditingPayment] = useState<any | null>(null);
  const [deletingPayment, setDeletingPayment] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Member Profile Square DP state
  const photoInputRef = React.useRef<HTMLInputElement | null>(null);
  const [savedPhotoUrl, setSavedPhotoUrl] = useState<string | null>(member.photoUrl || null);
  const [pendingPhotoUrl, setPendingPhotoUrl] = useState<string | null>(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [photoPreviewOpen, setPhotoPreviewOpen] = useState(false);

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 600;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // Center-crop to square
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        setPendingPhotoUrl(dataUrl);
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  };

  const handleSavePhoto = async () => {
    if (!pendingPhotoUrl) return;
    setSavingPhoto(true);
    const res = await updateMemberPhoto(member.id, pendingPhotoUrl);
    setSavingPhoto(false);
    if (res.success) {
      setSavedPhotoUrl(res.photoUrl || pendingPhotoUrl);
      setPendingPhotoUrl(null);
      router.refresh();
    } else {
      alert(res.error || "Failed to save member photo.");
    }
  };

  const handleRemovePhoto = async () => {
    if (!confirm("Remove profile photo for this member?")) return;
    setSavingPhoto(true);
    const res = await updateMemberPhoto(member.id, null);
    setSavingPhoto(false);
    if (res.success) {
      setSavedPhotoUrl(null);
      setPendingPhotoUrl(null);
      router.refresh();
    } else {
      alert(res.error || "Failed to remove member photo.");
    }
  };

  const displayedPhotoUrl = pendingPhotoUrl ?? savedPhotoUrl;

  const renderMemberIdentityWithPhoto = () => (
    <div className="flex items-start gap-3.5">
      <div className="shrink-0">
        {displayedPhotoUrl ? (
          <button
            type="button"
            onClick={() => setPhotoPreviewOpen(true)}
            className="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center cursor-pointer hover:opacity-90 transition focus:outline-none"
            title="Click to view full photo"
          >
            <img
              src={displayedPhotoUrl}
              alt={member.fullName}
              className="w-full h-full object-cover"
            />
          </button>
        ) : (
          <div className="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
            <div className="flex flex-col items-center justify-center text-slate-400">
              <User className="w-6 h-6" />
              <span className="text-[10px] mt-0.5">No Photo</span>
            </div>
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <h3 className="text-base font-bold text-slate-900 truncate">{member.fullName}</h3>
        <p className="text-xs text-slate-400 mt-0.5">{member.phone}</p>

        <div className="flex items-center gap-1.5 flex-wrap mt-2">
          {pendingPhotoUrl ? (
            <>
              <button
                type="button"
                onClick={handleSavePhoto}
                disabled={savingPhoto}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition disabled:opacity-50"
              >
                <Check className="w-3 h-3" />
                <span>{savingPhoto ? "Saving..." : "Save Photo"}</span>
              </button>
              <button
                type="button"
                onClick={() => setPendingPhotoUrl(null)}
                disabled={savingPhoto}
                className="px-2 py-1 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition"
              >
                <X className="w-3 h-3" />
                <span>Cancel</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={savingPhoto}
                className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition"
              >
                <Camera className="w-3 h-3 text-slate-500" />
                <span>{savedPhotoUrl ? "Change Photo" : "Add Photo"}</span>
              </button>
              {savedPhotoUrl && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  disabled={savingPhoto}
                  className="px-2 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md text-[11px] font-medium transition"
                >
                  Remove
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  const handleSendWhatsAppReceipt = async (paymentId: string) => {
    setSendingWaPaymentId(paymentId);
    try {
      const res = await sendReceiptWhatsAppAction(paymentId);
      if (res.success) {
        alert(res.message || "WhatsApp receipt sent successfully!");
        router.refresh();
      } else {
        alert(res.error || "Failed to send WhatsApp receipt.");
      }
    } catch (err: any) {
      alert("Error: " + err.message);
    } finally {
      setSendingWaPaymentId(null);
    }
  };

  const activeSub = member.subscriptions?.[0];
  const subWithDue = member.subscriptions?.find((s: any) => (s.dueAmount || 0) > 0);
  const daysLeft = activeSub ? calculateDaysRemaining(activeSub.endDate) : 0;
  const isExpired = daysLeft < 0 || member.membershipStatus === "EXPIRED";
  const isOngoing = activeSub && new Date(activeSub.endDate) > new Date();
  const dueAmount = (member.subscriptions || []).reduce((acc: number, s: any) => acc + (s.dueAmount || 0), 0);
  const isActiveMember =
    member.membershipStatus === "ACTIVE" ||
    Boolean(activeSub && new Date(activeSub.endDate) >= new Date());
  const hasPhone = Boolean(member.phone && member.phone.trim().length >= 10);

  // Personal Training (PT) State
  const latestPT = member.ptSubscriptions?.[0];
  const ptWithDue = member.ptSubscriptions?.find((pt: any) => (pt.dueAmount || 0) > 0);
  const ptDaysLeft = latestPT ? calculateDaysRemaining(latestPT.endDate) : 0;
  const isPTOngoing = latestPT && new Date(latestPT.endDate) > new Date();
  const isPTExpired = latestPT && (ptDaysLeft < 0 || latestPT.status === "EXPIRED");
  const ptDueAmount = (member.ptSubscriptions || []).reduce((acc: number, pt: any) => acc + (pt.dueAmount || 0), 0);

  const openCollectDueModal = (type?: "MEMBERSHIP_FEE" | "PERSONAL_TRAINING") => {
    const resolved = type || (dueAmount > 0 ? "MEMBERSHIP_FEE" : "PERSONAL_TRAINING");
    setCollectTargetType(resolved);
    setPaymentModalOpen(true);
  };

  // Extension Start Date Logic: If member has an active package, new extension starts from day current plan ends!
  const defaultCalculatedStartDate = isOngoing
    ? new Date(activeSub.endDate).toISOString().split("T")[0]
    : new Date().toISOString().split("T")[0];

  const gymPlans = plans.filter((p) => !p.category || p.category === "GYM");

  const calculateEndDateStr = (startStr: string, durationDays: number) => {
    const start = new Date(startStr);
    if (isNaN(start.getTime())) return startStr;
    const end = new Date(start.getTime() + durationDays * 24 * 60 * 60 * 1000);
    return end.toISOString().split("T")[0];
  };

  // Renewal Form state
  const [selectedPlanId, setSelectedPlanId] = useState(gymPlans[0]?.id || "");
  const [renewalStartDate, setRenewalStartDate] = useState(defaultCalculatedStartDate);
  const selectedPlan = gymPlans.find((p) => p.id === selectedPlanId) || gymPlans[0];
  const [renewalEndDate, setRenewalEndDate] = useState(
    calculateEndDateStr(defaultCalculatedStartDate, selectedPlan?.durationInDays || 30)
  );
  const [renewalTotal, setRenewalTotal] = useState(selectedPlan?.price || 5000);
  const [renewalPaid, setRenewalPaid] = useState(selectedPlan?.price || 5000);
  const [renewalMethod, setRenewalMethod] = useState<PaymentMethod>("UPI");
  const [renewalLoading, setRenewalLoading] = useState(false);

  const handlePlanChange = (planId: string) => {
    setSelectedPlanId(planId);
    const p = gymPlans.find((item) => item.id === planId);
    if (p) {
      setRenewalTotal(p.price);
      setRenewalPaid(p.price);
      setRenewalEndDate(calculateEndDateStr(renewalStartDate, p.durationInDays || 30));
    }
  };

  const handleOpenRenewal = () => {
    const startStr = isOngoing
      ? new Date(activeSub.endDate).toISOString().split("T")[0]
      : new Date().toISOString().split("T")[0];
    setRenewalStartDate(startStr);
    setRenewalEndDate(calculateEndDateStr(startStr, selectedPlan?.durationInDays || 30));
    setRenewalModalOpen(true);
  };

  const handleRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan || !renewalStartDate || !renewalEndDate) return;

    setRenewalLoading(true);

    const res = await renewSubscription({
      memberId: member.id,
      planId: selectedPlan.id,
      planName: selectedPlan.name,
      startDate: renewalStartDate,
      endDate: renewalEndDate,
      totalAmount: renewalTotal,
      paidAmount: renewalPaid,
      paymentMethod: renewalMethod,
      notes: "Membership renewal",
    });

    setRenewalLoading(false);
    if (res.success) {
      setRenewalModalOpen(false);
      router.refresh();
    } else {
      alert(res.error || "Failed to renew subscription");
    }
  };

  const handleDelete = async () => {
    if (confirm(`Are you sure you want to delete member ${member.fullName}?`)) {
      setDeleting(true);
      const res = await deleteMember(member.id);
      if (res.success) {
        router.push("/portal/members");
        router.refresh();
      } else {
        alert(res.error || "Failed to delete");
        setDeleting(false);
      }
    }
  };

  const hasHealthFlags =
    member.qFaintOrDizzy ||
    member.qChestPain ||
    member.qRecentChestPain ||
    member.qBloodPressureHeart ||
    member.qDiabetes ||
    member.qJointBoneProblem ||
    member.qPregnant ||
    member.qOver65 ||
    Boolean(member.qOtherHealthIssues);

  const totalDuesAll = dueAmount + ptDueAmount;
  const waStatus = member.waStatus || {};

  const renderWaSymbol = (
    status: { state: "SENT" | "SCHEDULED" | "FAILED"; at: string; error?: string } | null | undefined,
    label: string
  ) => {
    if (!status) return null;
    if (status.state === "SENT") {
      return (
        <span
          className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-100 text-emerald-700"
          title={`${label}: Sent on ${formatDate(status.at)}`}
        >
          <Check className="w-2.5 h-2.5" strokeWidth={2.75} />
        </span>
      );
    }
    if (status.state === "SCHEDULED") {
      return (
        <span
          className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-100 text-amber-700"
          title={`${label}: Scheduled for ${formatDate(status.at)}`}
        >
          <Clock className="w-2.5 h-2.5" />
        </span>
      );
    }
    return (
      <span
        className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-rose-100 text-rose-700"
        title={`${label}: Failed on ${formatDate(status.at)}${status.error ? ` (${status.error})` : ""}`}
      >
        <AlertCircle className="w-2.5 h-2.5" />
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
        <div className="flex items-center gap-3">
          <Link
            href="/portal/members"
            prefetch={true}
            className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-900 transition active:bg-slate-100"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-xl font-bold text-slate-900">{member.fullName}</h1>
              <span className="font-mono text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                #{member.memberId}
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                  member.membershipStatus === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : member.membershipStatus === "INACTIVE"
                    ? "bg-slate-100 text-slate-700 border border-slate-200"
                    : "bg-rose-50 text-rose-700 border border-rose-200"
                }`}
              >
                {member.membershipStatus === "INACTIVE" ? "Inactive (No Plan)" : member.membershipStatus}
              </span>

              {latestPT && (
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md flex items-center gap-1 ${
                    isPTOngoing
                      ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                      : "bg-amber-50 text-amber-700 border border-amber-200"
                  }`}
                >
                  <Dumbbell className="w-3 h-3" />
                  <span>{isPTOngoing ? "PT Active" : "PT Expired"}</span>
                </span>
              )}

              {waStatus.birthday?.state === "SENT" && (
                <span
                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 inline-flex items-center gap-1"
                  title={`Birthday wish sent on ${formatDate(waStatus.birthday.at)}`}
                >
                  <Cake className="w-3 h-3" />
                  <Check className="w-2.5 h-2.5 text-emerald-600" strokeWidth={2.75} />
                </span>
              )}

              {waStatus.anniversary?.state === "SENT" && (
                <span
                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-pink-50 text-pink-700 border border-pink-200 inline-flex items-center gap-1"
                  title={`Anniversary wish sent on ${formatDate(waStatus.anniversary.at)}`}
                >
                  <Heart className="w-3 h-3" />
                  <Check className="w-2.5 h-2.5 text-emerald-600" strokeWidth={2.75} />
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
              Enrolled: {formatDate(member.enrollDate)} • Trainer: {latestPT?.trainerName || member.representative || "None"}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          <a
            href={`https://wa.me/91${member.phone}`}
            target="_blank"
            rel="noreferrer"
            className="p-1.5 sm:p-2 bg-white hover:bg-emerald-50 text-emerald-600 rounded-lg border border-slate-200 flex items-center justify-center transition active:bg-slate-100"
            title="WhatsApp"
            aria-label="WhatsApp"
          >
            <MessageCircle className="w-4 h-4" />
          </a>

          {/* Membership Extension Reminder: Strictly for Active Members */}
          {isActiveMember && hasPhone && (
            <button
              type="button"
              onClick={() => setExtensionModalOpen(true)}
              className="flex-1 sm:flex-none px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition active:scale-95"
              title="Send Membership Extension Offer (membership_extension_reminder)"
            >
              <Gift className="w-3.5 h-3.5 text-emerald-700" />
              <span>Extension Offer</span>
              {renderWaSymbol(waStatus.extension, "Extension Offer")}
            </button>
          )}

          {/* Send Expiry Message Button */}
          <button
            type="button"
            onClick={() => setExpiryModalOpen(true)}
            className="flex-1 sm:flex-none px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition active:scale-95"
            title="Send Fast2SMS Expiry Message Template"
          >
            <Clock className="w-3.5 h-3.5 text-slate-600" />
            <span>Send Expiry Alert</span>
            {renderWaSymbol(waStatus.expiry, "Expiry Alert")}
          </button>

          {/* PT Add-on / Renew PT Button */}
          <button
            onClick={() => setPtModalOpen(true)}
            className="flex-1 sm:flex-none px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition active:bg-indigo-800"
          >
            <Dumbbell className="w-3.5 h-3.5 text-indigo-200" />
            <span>{latestPT ? "Renew PT" : "+ PT Add-on"}</span>
          </button>

          {/* Payment Due Reminder: Shown only if member has any pending due */}
          {totalDuesAll > 0 && hasPhone && (
            <button
              type="button"
              onClick={() => setDueReminderModalOpen(true)}
              className="flex-1 sm:flex-none px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition active:scale-95"
              title="Send or schedule payment due reminder"
            >
              <MessageSquare className="w-3.5 h-3.5 text-rose-600" />
              <span>Due Alert</span>
              {renderWaSymbol(waStatus.due, "Due Alert")}
            </button>
          )}

          {/* Primary Action Button based on member status and dues */}
          {member.membershipStatus === "INACTIVE" || !activeSub ? (
            <button
              onClick={handleOpenRenewal}
              className="flex-1 sm:flex-none px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition active:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span>Assign Plan & Activate</span>
            </button>
          ) : totalDuesAll > 0 ? (
            <button
              onClick={() => openCollectDueModal()}
              className="flex-1 sm:flex-none px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition active:bg-rose-800"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Collect Due ({formatINR(totalDuesAll)})</span>
            </button>
          ) : (
            <button
              onClick={handleOpenRenewal}
              className="flex-1 sm:flex-none px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition active:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
              <span>Renew Plan</span>
            </button>
          )}

          {canEdit && (
            <Link
              href={`/portal/members/${member.id}/edit`}
              className="p-1.5 sm:p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg transition"
              title="Edit Details"
            >
              <Edit className="w-4 h-4" />
            </Link>
          )}

          {canDelete && (
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="p-1.5 sm:p-2 bg-slate-50 hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 rounded-lg transition"
              title="Delete Member"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Grid: Info + Detailed Tabs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        
        {/* Left Column: Membership Card & PT Card */}
        <div className="space-y-3.5 sm:space-y-4">
          
          {/* Membership Pass Card / Inactive Notice */}
          {activeSub ? (
            <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)] space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 text-xs">
                <span className="font-semibold text-slate-500 uppercase tracking-wider">Membership Pass</span>
                <span className="font-mono font-bold text-slate-800">#{member.memberId}</span>
              </div>

              {renderMemberIdentityWithPhoto()}

              <div className="p-3 bg-slate-50 rounded-lg space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Plan:</span>
                  <span className="font-semibold text-slate-900">{activeSub.planName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Start Date:</span>
                  <span className="font-medium text-slate-800">{formatDate(activeSub.startDate)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Expires:</span>
                  <span className="font-medium text-slate-800">{formatDate(activeSub.endDate)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status:</span>
                  <span className={`font-semibold ${isExpired ? "text-rose-600" : "text-emerald-700"}`}>
                    {isExpired ? "Expired" : `${daysLeft} Days Left`}
                  </span>
                </div>
              </div>

              {isOngoing && (
                <p className="text-[11px] text-emerald-800 bg-emerald-50/70 p-2 rounded-lg border border-emerald-100 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Renewal will automatically start on {formatDate(activeSub.endDate)}.</span>
                </p>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-400">
                <span>Goal: {member.programme || "Fitness"}</span>
                <span>Source: {member.source || "Walk-in"}</span>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)] space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 text-xs">
                <span className="font-semibold text-slate-500 uppercase tracking-wider">Membership Status</span>
                <span className="font-mono font-bold text-slate-800">#{member.memberId}</span>
              </div>

              {renderMemberIdentityWithPhoto()}

              <div className="p-3.5 bg-amber-50/60 rounded-xl border border-amber-200/80 space-y-2">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                  <CreditCard className="w-4 h-4 text-amber-600" />
                  <span>No Active Plan Assigned</span>
                </div>
                <p className="text-[11px] text-amber-800/90 leading-relaxed">
                  This member was registered via Quick Save. Assign a membership package and record payment details to activate.
                </p>
                <button
                  onClick={handleOpenRenewal}
                  className="w-full mt-1 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-lg shadow-xs transition flex items-center justify-center gap-1.5 active:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-400" />
                  <span>+ Assign Plan & Collect Fee</span>
                </button>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-400">
                <span>Goal: {member.programme || "Fitness"}</span>
                <span>Source: {member.source || "Walk-in"}</span>
              </div>
            </div>
          )}

          {/* Dedicated Personal Training (PT) Card */}
          <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)] space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <Dumbbell className="w-4 h-4 text-indigo-600" />
                <span>Personal Training (PT)</span>
              </div>
              {latestPT && (
                <button
                  onClick={() => setPtModalOpen(true)}
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                >
                  Manage / Renew
                </button>
              )}
            </div>

            {latestPT ? (
              <div className="space-y-3">
                <div className="p-3 bg-indigo-50/50 rounded-xl space-y-2.5 text-xs">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="font-bold text-slate-900 block">{latestPT.planName}</span>
                      <span className="text-[11px] text-indigo-700 font-medium">
                        Trainer: <strong className="font-semibold">{latestPT.trainerName || "General Trainer"}</strong>
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        isPTOngoing
                          ? "bg-indigo-600 text-white"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {isPTOngoing ? `${ptDaysLeft}d left` : "Expired"}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-indigo-100/60 space-y-1 text-[11px]">
                    <div className="flex justify-between text-slate-600">
                      <span>Start Date:</span>
                      <span className="font-medium text-slate-800">{formatDate(latestPT.startDate)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Expiry Date:</span>
                      <span className="font-semibold text-slate-900">{formatDate(latestPT.endDate)}</span>
                    </div>
                    {latestPT.dueAmount > 0 && (
                      <div className="flex justify-between text-rose-600 pt-1 font-bold">
                        <span>Pending Due:</span>
                        <span>{formatINR(latestPT.dueAmount)}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-slate-50/70 border border-dashed border-slate-200 rounded-xl text-center">
                <p className="text-xs text-slate-500">No active Personal Training package.</p>
              </div>
            )}
          </div>

          {/* Pending Due Box if any */}
          {totalDuesAll > 0 && (
            <div className="p-4 bg-white border border-rose-200/80 rounded-xl space-y-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-rose-700 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Pending Dues</span>
                </span>
                <span className="text-sm font-bold text-rose-700">{formatINR(totalDuesAll)}</span>
              </div>

              <div className="space-y-2 pt-1 border-t border-slate-100">
                {dueAmount > 0 && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-slate-500 block text-[11px]">Membership Fee</span>
                      <span className="font-bold text-rose-700">{formatINR(dueAmount)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCollectDueModal("MEMBERSHIP_FEE")}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-lg transition"
                    >
                      Collect
                    </button>
                  </div>
                )}

                {ptDueAmount > 0 && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-slate-500 block text-[11px]">PT</span>
                      <span className="font-bold text-indigo-700">{formatINR(ptDueAmount)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCollectDueModal("PERSONAL_TRAINING")}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-lg transition"
                    >
                      Collect
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Health Alert Callout */}
          {hasHealthFlags && (
            <div className="p-3.5 bg-amber-50 border border-amber-200/80 rounded-xl text-xs text-amber-800 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                <span>Trainer Medical Notice</span>
              </div>
              <p className="text-[11px] text-amber-900 leading-normal">
                Check Health Questionnaire before prescribing heavy workout loads.
              </p>
            </div>
          )}
        </div>

        {/* Right Column: Tabbed Detailed Views */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)] overflow-hidden">
            <div className="flex items-center gap-1 p-2 bg-slate-50/70 border-b border-slate-200/80 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setActiveTab("overview")}
                className={`px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  activeTab === "overview"
                    ? "bg-white text-slate-900 shadow-xs border border-slate-200/60"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Profile Details
              </button>

              <button
                onClick={() => setActiveTab("payments")}
                className={`px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  activeTab === "payments"
                    ? "bg-white text-slate-900 shadow-xs border border-slate-200/60"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Payments & Receipts ({member.payments?.length || 0})
              </button>

              <button
                onClick={() => setActiveTab("health")}
                className={`px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  activeTab === "health"
                    ? "bg-white text-slate-900 shadow-xs border border-slate-200/60"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Health Questionnaire
              </button>
            </div>

            {/* TAB 1: Profile Details */}
            {activeTab === "overview" && (
              <div className="p-4 sm:p-5 space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <div className="p-3 bg-slate-50/70 rounded-lg">
                    <span className="text-slate-400 font-medium block">Phone</span>
                    <span className="font-semibold text-slate-800 text-sm">{member.phone}</span>
                  </div>

                  <div className="p-3 bg-slate-50/70 rounded-lg">
                    <span className="text-slate-400 font-medium block">Email</span>
                    <span className="font-semibold text-slate-800">{member.email || "None"}</span>
                  </div>

                  <div className="p-3 bg-slate-50/70 rounded-lg">
                    <span className="text-slate-400 font-medium block">Date of Birth</span>
                    <span className="font-semibold text-slate-800">{formatDate(member.dob)}</span>
                  </div>

                  <div className="p-3 bg-slate-50/70 rounded-lg">
                    <span className="text-slate-400 font-medium block">Gender</span>
                    <span className="font-semibold text-slate-800">{member.gender || "Male"}</span>
                  </div>

                  <div className="p-3 bg-slate-50/70 rounded-lg">
                    <span className="text-slate-400 font-medium block">Occupation & Designation</span>
                    <span className="font-semibold text-slate-800">
                      {member.occupation ? `${member.occupation} (${member.designation || "Staff"})` : "None"}
                    </span>
                  </div>

                  <div className="p-3 bg-slate-50/70 rounded-lg">
                    <span className="text-slate-400 font-medium block">Marital Status</span>
                    <span className="font-semibold text-slate-800">
                      {member.isMarried
                        ? `Married (${member.spouseName || "Spouse"})${
                            member.anniversaryDate ? ` • Anni: ${formatDate(member.anniversaryDate)}` : ""
                          }`
                        : "Single"}
                    </span>
                  </div>

                  <div className="p-3 bg-slate-50/70 rounded-lg">
                    <span className="text-slate-400 font-medium block">Referred By</span>
                    <span className="font-semibold text-slate-800">{member.referredBy || "Direct Walk-in"}</span>
                  </div>

                  <div className="p-3 bg-slate-50/70 rounded-lg">
                    <span className="text-slate-400 font-medium block">Assigned Representative</span>
                    <span className="font-semibold text-slate-800">{member.representative || "None"}</span>
                  </div>
                </div>

                <div className="p-3 bg-slate-50/70 rounded-lg">
                  <span className="text-slate-400 font-medium block">Address</span>
                  <span className="font-medium text-slate-800">{member.address || "No address on record"}</span>
                </div>

                {member.notes && (
                  <div className="p-3 bg-slate-50/70 rounded-lg">
                    <span className="text-slate-400 font-medium block">Notes</span>
                    <p className="text-slate-700 mt-1">{member.notes}</p>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: Payments with Print Receipt */}
            {activeTab === "payments" && (
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-xs text-slate-800">Payment Transactions</h4>
                  
                  <div className="flex items-center gap-2">
                    {totalDuesAll > 0 ? (
                      <button
                        onClick={() => openCollectDueModal()}
                        className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-md text-xs font-semibold transition"
                      >
                        Collect Due ({formatINR(totalDuesAll)})
                      </button>
                    ) : (
                      <button
                        onClick={handleOpenRenewal}
                        className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold transition flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3 text-amber-400" />
                        <span>Renew / Extend</span>
                      </button>
                    )}
                  </div>
                </div>

                {member.payments?.length === 0 ? (
                  <div className="p-6 text-center bg-slate-50 rounded-lg">
                    <p className="text-xs text-slate-400">No payment records found.</p>
                  </div>
                ) : (
                  <>
                    {/* Mobile Transactions List (block md:hidden) */}
                    <div className="grid grid-cols-1 gap-2.5 md:hidden">
                      {(member.payments || []).map((pm: any) => (
                        <div
                          key={pm.id}
                          className="p-3 bg-slate-50/80 dark:bg-slate-800/80 rounded-xl border border-slate-200/70 dark:border-slate-700/70 space-y-2"
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <span className="font-mono font-bold text-xs text-slate-900 dark:text-white block">
                                {pm.receiptNo}
                              </span>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] text-slate-400 dark:text-slate-400">
                                  {formatDateTime(pm.paymentDate)}
                                </span>
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingPayment({
                                        ...pm,
                                        member: {
                                          fullName: member.fullName,
                                          memberId: member.memberId,
                                        },
                                      })
                                    }
                                    className="p-0.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded transition"
                                    title="Change Payment Date"
                                  >
                                    <Pencil className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                            <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                              {formatINR(pm.amount)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200/50 dark:border-slate-700/50">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>Mode: <strong className="font-semibold text-slate-800 dark:text-slate-200">{pm.paymentMethod}</strong></span>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                  pm.paymentType === "PERSONAL_TRAINING"
                                    ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                                }`}
                              >
                                {pm.paymentType === "PERSONAL_TRAINING" ? "🎯 PT Add-on" : pm.paymentType?.replace(/_/g, " ")}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() =>
                                  setSelectedReceiptForPrint({
                                    ...pm,
                                    member: {
                                      fullName: member.fullName,
                                      memberId: member.memberId,
                                      phone: member.phone,
                                    },
                                  })
                                }
                                className="px-2 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded text-xs font-semibold inline-flex items-center gap-1 active:bg-slate-100 dark:active:bg-slate-700"
                              >
                                <Printer className="w-3 h-3 text-amber-500" />
                                <span>Receipt</span>
                              </button>
                              {canDelete && (
                                <button
                                  onClick={() =>
                                    setDeletingPayment({
                                      ...pm,
                                      subscription: pm.subscriptionId
                                        ? member.subscriptions?.find((s: any) => s.id === pm.subscriptionId) || null
                                        : null,
                                      ptSubscription: pm.ptId
                                        ? member.ptSubscriptions?.find((pt: any) => pt.id === pm.ptId) || null
                                        : null,
                                      member: {
                                        fullName: member.fullName,
                                        memberId: member.memberId,
                                      },
                                    })
                                  }
                                  className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded transition"
                                  title="Delete Receipt"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table View (hidden md:block) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-100 dark:border-slate-800 text-[10px] font-semibold text-slate-400 uppercase tracking-wider bg-slate-50/50 dark:bg-slate-800/40">
                            <th className="py-2.5 px-3">Receipt</th>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Mode</th>
                            <th className="py-2.5 px-3">Payment Type</th>
                            <th className="py-2.5 px-3">Amount</th>
                            <th className="py-2.5 px-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                          {(member.payments || []).map((pm: any) => (
                            <tr key={pm.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/50">
                              <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100">{pm.receiptNo}</td>
                              <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                                <div className="flex items-center gap-1.5">
                                  <span>{formatDateTime(pm.paymentDate)}</span>
                                  {canEdit && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingPayment({
                                          ...pm,
                                          member: {
                                            fullName: member.fullName,
                                            memberId: member.memberId,
                                          },
                                        })
                                      }
                                      className="p-0.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded transition"
                                      title="Change Payment Date"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">{pm.paymentMethod}</td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md inline-block ${
                                    pm.paymentType === "PERSONAL_TRAINING"
                                      ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800"
                                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                                  }`}
                                >
                                  {pm.paymentType === "PERSONAL_TRAINING" ? "🎯 PT Add-on" : pm.paymentType?.replace(/_/g, " ")}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-bold text-emerald-700 dark:text-emerald-400">{formatINR(pm.amount)}</td>
                              <td className="py-2.5 px-3 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    onClick={() =>
                                      setSelectedReceiptForPrint({
                                        ...pm,
                                        member: {
                                          fullName: member.fullName,
                                          memberId: member.memberId,
                                          phone: member.phone,
                                        },
                                      })
                                    }
                                    className="px-2.5 py-1 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded text-xs font-medium inline-flex items-center gap-1 transition"
                                  >
                                    <Printer className="w-3 h-3 text-amber-500" />
                                    <span>Receipt</span>
                                  </button>

                                  {/* WhatsApp Quick Send Button: Admin and SuperUser only */}
                                  {canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => handleSendWhatsAppReceipt(pm.id)}
                                      disabled={sendingWaPaymentId === pm.id}
                                      className={`px-2 py-1 rounded text-xs font-semibold inline-flex items-center gap-1 transition active:scale-95 disabled:opacity-50 ${
                                        pm.whatsappSentAt
                                          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700 hover:bg-emerald-100"
                                          : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                                      }`}
                                      title={
                                        pm.whatsappSentAt
                                          ? `Receipt already sent on ${formatDate(pm.whatsappSentAt)}. Click to Resend.`
                                          : "Send welcome_and_receipt template on WhatsApp"
                                      }
                                    >
                                      {sendingWaPaymentId === pm.id ? (
                                        <RefreshCw className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <MessageSquare className="w-3 h-3" />
                                      )}
                                      <span>{pm.whatsappSentAt ? "Resend Rec" : "Send Rec"}</span>
                                      {pm.whatsappSentAt && (
                                        <span className="text-[9px] font-normal opacity-80">✓</span>
                                      )}
                                    </button>
                                  )}

                                  {canDelete && (
                                    <button
                                      onClick={() =>
                                        setDeletingPayment({
                                          ...pm,
                                          subscription: pm.subscriptionId
                                            ? member.subscriptions?.find((s: any) => s.id === pm.subscriptionId) || null
                                            : null,
                                          ptSubscription: pm.ptId
                                            ? member.ptSubscriptions?.find((pt: any) => pt.id === pm.ptId) || null
                                            : null,
                                          member: {
                                            fullName: member.fullName,
                                            memberId: member.memberId,
                                          },
                                        })
                                      }
                                      className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded transition"
                                      title="Delete Receipt"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 3: Health */}
            {activeTab === "health" && (
              <div className="p-5 space-y-3">
                <h4 className="font-semibold text-xs text-slate-800">Physical Readiness Questionnaire</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { label: "Ever faint / get dizzy / loss of balance?", val: member.qFaintOrDizzy },
                    { label: "Chest pain during physical activity?", val: member.qChestPain },
                    { label: "Chest pain in past month at rest?", val: member.qRecentChestPain },
                    { label: "High Blood Pressure / Heart condition?", val: member.qBloodPressureHeart },
                    { label: "Insulin-dependent diabetes?", val: member.qDiabetes },
                    { label: "Joint, bone or spinal orthopedic injury?", val: member.qJointBoneProblem },
                    { label: "Currently pregnant or nursing?", val: member.qPregnant },
                    { label: "Age 65+ and new to exercise?", val: member.qOver65 },
                  ].map((q, idx) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                        q.val ? "bg-rose-50/50 border-rose-200 text-rose-900" : "bg-slate-50 border-slate-100 text-slate-700"
                      }`}
                    >
                      <span>{q.label}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                          q.val ? "bg-rose-600 text-white" : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {q.val ? "YES" : "NO"}
                      </span>
                    </div>
                  ))}
                </div>

                {member.qOtherHealthIssues && (
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 text-xs">
                    <span className="text-slate-400 block font-medium">Remarks</span>
                    <p className="text-slate-800 mt-0.5">{member.qOtherHealthIssues}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Collect Payment Modal */}
      <AddPaymentModal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        prefillMemberId={member.id}
        prefillMemberName={member.fullName}
        prefillDueAmount={collectTargetType === "PERSONAL_TRAINING" ? ptDueAmount : dueAmount}
        prefillMembershipDue={dueAmount}
        prefillPtDue={ptDueAmount}
        prefillPaymentType={collectTargetType}
        prefillSubscriptionId={subWithDue?.id || activeSub?.id}
        prefillPtId={ptWithDue?.id || latestPT?.id}
        isDueCollection={true}
        onSuccess={() => {
          router.refresh();
        }}
      />

      {/* Add / Renew PT Modal */}
      <AddPTModal
        isOpen={ptModalOpen}
        onClose={() => setPtModalOpen(false)}
        member={{
          id: member.id,
          fullName: member.fullName,
          memberId: member.memberId,
          phone: member.phone,
          representative: member.representative,
          activePT: latestPT,
        }}
        onSuccess={() => {
          router.refresh();
        }}
        onPrintReceipt={(receipt) => {
          setSelectedReceiptForPrint(receipt);
        }}
      />

      {/* Renewal Modal */}
      {renewalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100">
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  {!activeSub
                    ? "Assign Membership Package & Activate"
                    : "Renew Membership"}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {member.fullName} ({member.memberId}) {!activeSub && "• Initial Plan Assignment"}
                </p>
              </div>
              <button onClick={() => setRenewalModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <form onSubmit={handleRenew} className="p-6 space-y-4">
              {isOngoing && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 space-y-0.5">
                  <p className="font-bold">Current Active Plan: {activeSub?.planName}</p>
                  <p className="text-[11px]">
                    Valid till {formatDate(activeSub?.endDate)}. Renewal automatically begins on <strong className="font-semibold">{formatDate(renewalStartDate)}</strong>.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Choose Package</label>
                <select
                  value={selectedPlanId}
                  onChange={(e) => handlePlanChange(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white font-medium"
                >
                  {gymPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} - ₹{p.price.toLocaleString("en-IN")} ({p.durationInDays} days)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isOngoing ? "Renewal Start (From Expiry)" : "Start Date"}
                  </label>
                  <input
                    type="date"
                    required
                    value={renewalStartDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setRenewalStartDate(nextStart);
                      setRenewalEndDate(
                        calculateEndDateStr(nextStart, selectedPlan?.durationInDays || 30)
                      );
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    required
                    value={renewalEndDate}
                    onChange={(e) => setRenewalEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Package Fee (₹)</label>
                  <input
                    type="number"
                    placeholder="0"
                    value={renewalTotal === 0 ? "" : renewalTotal}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/^0+(?=\d)/, "");
                      const val = raw === "" ? 0 : Number(raw);
                      setRenewalTotal(val);
                      if (renewalPaid > val) setRenewalPaid(val);
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Paid Today (₹)</label>
                  <input
                    type="number"
                    placeholder="0"
                    value={renewalPaid === 0 ? "" : renewalPaid}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/^0+(?=\d)/, "");
                      setRenewalPaid(raw === "" ? 0 : Number(raw));
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 dark:border-slate-700 rounded-lg font-semibold text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              {renewalTotal > renewalPaid && (
                <div className="flex items-center justify-between text-xs text-rose-700 bg-rose-50 px-3 py-2 rounded-lg border border-rose-200">
                  <span className="font-medium">Pending Due:</span>
                  <span className="font-bold">{formatINR(renewalTotal - renewalPaid)}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Payment Method</label>
                <select
                  value={renewalMethod}
                  onChange={(e) => setRenewalMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="UPI">UPI (GPay / PhonePe / Paytm)</option>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card / POS</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenewalModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renewalLoading}
                  className="px-5 py-2 bg-slate-900 dark:bg-rose-600 hover:bg-slate-800 dark:hover:bg-rose-700 text-white font-semibold text-xs rounded-lg transition"
                >
                  {renewalLoading ? "Saving..." : !activeSub ? "Activate Membership" : "Confirm Extension"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {selectedReceiptForPrint && (
        <ReceiptModal
          receipt={selectedReceiptForPrint}
          onClose={() => setSelectedReceiptForPrint(null)}
          onEditPaymentDate={
            canEdit
              ? () => {
                  const cur = selectedReceiptForPrint;
                  setSelectedReceiptForPrint(null);
                  setEditingPayment(cur);
                }
              : undefined
          }
        />
      )}

      {/* Edit Payment Date Modal */}
      {editingPayment && (
        <EditPaymentDateModal
          isOpen={Boolean(editingPayment)}
          payment={editingPayment}
          onClose={() => setEditingPayment(null)}
          onSuccess={() => {
            setEditingPayment(null);
            router.refresh();
          }}
        />
      )}

      {/* Delete Receipt Confirmation Modal */}
      {deletingPayment && (
        <DeleteReceiptModal
          isOpen={Boolean(deletingPayment)}
          payment={deletingPayment}
          onClose={() => setDeletingPayment(null)}
          onSuccess={() => {
            setDeletingPayment(null);
            router.refresh();
          }}
        />
      )}

      {/* Send Expiry WhatsApp Modal */}
      {expiryModalOpen && (
        <SendExpiryWhatsAppModal
          isOpen={expiryModalOpen}
          onClose={() => setExpiryModalOpen(false)}
          member={{
            id: member.id,
            fullName: member.fullName,
            phone: member.phone,
            memberId: member.memberId,
            expiryDate: activeSub?.endDate,
            planName: activeSub?.planName,
          }}
          onSuccess={() => router.refresh()}
        />
      )}

      {/* Send Extension Offer WhatsApp Modal */}
      {extensionModalOpen && (
        <SendExtensionWhatsAppModal
          isOpen={extensionModalOpen}
          onClose={() => setExtensionModalOpen(false)}
          member={{
            id: member.id,
            fullName: member.fullName,
            phone: member.phone,
            planName: activeSub?.planName,
            endDate: activeSub?.endDate,
          }}
          onSuccess={() => router.refresh()}
        />
      )}

      {/* Send Payment Due WhatsApp Modal */}
      {dueReminderModalOpen && totalDuesAll > 0 && (
        <SendPaymentDueWhatsAppModal
          isOpen={dueReminderModalOpen}
          onClose={() => setDueReminderModalOpen(false)}
          target={{
            memberId: member.id,
            memberName: member.fullName,
            phone: member.phone,
            dueAmount: totalDuesAll,
            subscriptionId: dueAmount > 0 && ptDueAmount <= 0 ? subWithDue?.id : undefined,
            ptId: ptDueAmount > 0 && dueAmount <= 0 ? ptWithDue?.id : undefined,
          }}
          onSuccess={() => router.refresh()}
        />
      )}
      {/* Hidden Photo Input for Member Profile DP */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoFileChange}
        className="hidden"
      />

      {/* Full-Size Photo Modal */}
      {photoPreviewOpen && displayedPhotoUrl && (
        <div
          onClick={() => setPhotoPreviewOpen(false)}
          className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-w-md w-full"
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{member.fullName}</h3>
                <p className="text-[11px] font-mono text-slate-400">#{member.memberId}</p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoPreviewOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition"
                aria-label="Close photo preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-50 flex items-center justify-center">
              <img
                src={displayedPhotoUrl}
                alt={member.fullName}
                className="w-full max-h-[75vh] object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
