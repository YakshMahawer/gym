"use client";

import React, { useState, useEffect } from "react";
import { X, CreditCard, User, IndianRupee, FileText, CheckCircle2, MessageSquare, RefreshCw } from "lucide-react";
import { addPayment, AddPaymentInput } from "@/lib/actions/payments";
import { PaymentMethod } from "@prisma/client";
import { formatINR, formatRS } from "@/lib/utils";
import { useAuth } from "@/components/providers/AuthProvider";
import { sendReceiptWhatsAppAction } from "@/lib/actions/whatsapp-automation";

interface AddPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  prefillMemberId?: string;
  prefillMemberName?: string;
  prefillDueAmount?: number;
  prefillMembershipDue?: number;
  prefillPtDue?: number;
  prefillPaymentType?: "MEMBERSHIP_FEE" | "PERSONAL_TRAINING";
  prefillSubscriptionId?: string;
  prefillPtId?: string;
  isDueCollection?: boolean;
  otherPlans?: Array<{
    id: string;
    name: string;
    price: number;
  }>;
  membersList?: Array<{
    id: string;
    fullName: string;
    memberId: string;
    dueAmount?: number;
    membershipDue?: number;
    ptDue?: number;
    subscriptionId?: string;
    ptId?: string;
  }>;
}

export function AddPaymentModal({
  isOpen,
  onClose,
  onSuccess,
  prefillMemberId,
  prefillMemberName,
  prefillDueAmount,
  prefillMembershipDue,
  prefillPtDue,
  prefillPaymentType,
  prefillSubscriptionId,
  prefillPtId,
  isDueCollection = false,
  otherPlans = [],
  membersList = [],
}: AddPaymentModalProps) {
  const { isSuperUser, isAdmin, isFrontDesk } = useAuth();
  const canSendWhatsApp = isSuperUser || isAdmin || isFrontDesk;

  const dueMode = isDueCollection || Boolean(prefillMemberId);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<string | null>(null);
  const [createdPayment, setCreatedPayment] = useState<any | null>(null);
  const [sendingWa, setSendingWa] = useState(false);
  const [waSentSuccess, setWaSentSuccess] = useState(false);

  const [recipientMode, setRecipientMode] = useState<"member" | "guest">("member");
  const [selectedOtherOption, setSelectedOtherOption] = useState<string>(
    otherPlans[0]?.name || "__CUSTOM__"
  );

  const resolveInitialType = (): "MEMBERSHIP_FEE" | "PERSONAL_TRAINING" | "OTHER" => {
    if (!dueMode) return "OTHER";
    if (prefillPaymentType) return prefillPaymentType;
    if ((prefillMembershipDue || 0) > 0) return "MEMBERSHIP_FEE";
    if ((prefillPtDue || 0) > 0) return "PERSONAL_TRAINING";
    return "MEMBERSHIP_FEE";
  };

  const resolveDueForType = (
    type: string,
    mDue?: number,
    pDue?: number,
    fallback?: number
  ): number => {
    if (type === "OTHER") {
      return otherPlans[0]?.price || 0;
    }
    if (type === "PERSONAL_TRAINING") {
      return pDue !== undefined ? pDue : fallback || 0;
    }
    if (type === "MEMBERSHIP_FEE") {
      return mDue !== undefined ? mDue : fallback || 0;
    }
    return 0;
  };

  const initialType = resolveInitialType();
  const initialAmount = resolveDueForType(
    initialType,
    prefillMembershipDue,
    prefillPtDue,
    prefillDueAmount
  );

  const [formData, setFormData] = useState<AddPaymentInput>({
    memberId: prefillMemberId || "",
    guestName: "",
    subscriptionId: initialType === "MEMBERSHIP_FEE" ? prefillSubscriptionId : undefined,
    ptId: initialType === "PERSONAL_TRAINING" ? prefillPtId : undefined,
    amount: initialAmount,
    paymentDate: new Date().toISOString().split("T")[0],
    paymentMethod: "UPI",
    paymentType: initialType,
    notes: !dueMode && otherPlans[0] ? otherPlans[0].name : "",
  });

  useEffect(() => {
    if (!isOpen) return;
    const nextType = resolveInitialType();
    const nextAmount = resolveDueForType(
      nextType,
      prefillMembershipDue,
      prefillPtDue,
      prefillDueAmount
    );
    if (!dueMode) {
      const firstPlan = otherPlans[0];
      setRecipientMode("member");
      setSelectedOtherOption(firstPlan?.name || "__CUSTOM__");
      setFormData({
        memberId: "",
        guestName: "",
        subscriptionId: undefined,
        ptId: undefined,
        amount: firstPlan?.price || 0,
        paymentDate: new Date().toISOString().split("T")[0],
        paymentMethod: "UPI",
        paymentType: "OTHER",
        notes: firstPlan?.name || "",
      });
      return;
    }

    setFormData((prev) => ({
      ...prev,
      memberId: prefillMemberId || prev.memberId || "",
      guestName: "",
      subscriptionId: nextType === "MEMBERSHIP_FEE" ? prefillSubscriptionId : undefined,
      ptId: nextType === "PERSONAL_TRAINING" ? prefillPtId : undefined,
      paymentType: nextType,
      amount: prefillMemberId ? nextAmount : prev.amount,
    }));
  }, [
    isOpen,
    dueMode,
    prefillMemberId,
    prefillDueAmount,
    prefillMembershipDue,
    prefillPtDue,
    prefillPaymentType,
    prefillSubscriptionId,
    prefillPtId,
  ]);

  if (!isOpen) return null;

  const selectedListMember = !prefillMemberId
    ? membersList.find((m) => m.id === formData.memberId)
    : undefined;

  const currentMembershipDue = prefillMemberId
    ? prefillMembershipDue
    : selectedListMember?.membershipDue ?? selectedListMember?.dueAmount;
  const currentPtDue = prefillMemberId ? prefillPtDue : selectedListMember?.ptDue;

  const handlePaymentTypeChange = (nextType: string) => {
    const nextSubId =
      nextType === "MEMBERSHIP_FEE"
        ? prefillSubscriptionId || selectedListMember?.subscriptionId
        : undefined;
    const nextPtId =
      nextType === "PERSONAL_TRAINING"
        ? prefillPtId || selectedListMember?.ptId
        : undefined;

    let nextAmount = formData.amount;
    if (nextType === "MEMBERSHIP_FEE" && currentMembershipDue !== undefined) {
      nextAmount = currentMembershipDue > 0 ? currentMembershipDue : 0;
    } else if (nextType === "PERSONAL_TRAINING" && currentPtDue !== undefined) {
      nextAmount = currentPtDue > 0 ? currentPtDue : 0;
    }

    setFormData({
      ...formData,
      paymentType: nextType,
      subscriptionId: nextSubId,
      ptId: nextPtId,
      amount: nextAmount,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dueMode || recipientMode === "member") {
      if (!formData.memberId) {
        setError("Please select a member");
        return;
      }
    } else {
      if (!formData.guestName?.trim()) {
        setError("Please enter a name");
        return;
      }
    }
    if (!formData.amount || formData.amount <= 0) {
      setError("Please enter an amount greater than Rs. 0");
      return;
    }
    if (formData.paymentType === "OTHER" && !formData.notes?.trim()) {
      setError("Please choose an Others option or specify a description");
      return;
    }

    setLoading(true);
    setError(null);

    const payload: AddPaymentInput = dueMode
      ? formData
      : {
          ...formData,
          paymentType: "OTHER",
          memberId: recipientMode === "member" ? formData.memberId : undefined,
          guestName: recipientMode === "guest" ? formData.guestName?.trim() : undefined,
          subscriptionId: undefined,
          ptId: undefined,
        };

    const res = await addPayment(payload);
    setLoading(false);

    if (res.success && res.payment) {
      setSuccessReceipt(res.payment.receiptNo);
      setCreatedPayment(res.payment);
      if (onSuccess) onSuccess();
    } else {
      setError(res.error || "Failed to record payment");
    }
  };

  const handleSendWhatsAppReceipt = async () => {
    if (!createdPayment?.id) return;
    setSendingWa(true);
    try {
      const res = await sendReceiptWhatsAppAction(createdPayment.id);
      if (res.success) {
        setWaSentSuccess(true);
      } else {
        alert(res.error || "Failed to send WhatsApp receipt.");
      }
    } catch (err: any) {
      alert("Error: " + err.message);
    } finally {
      setSendingWa(false);
    }
  };

  const handleClose = () => {
    setSuccessReceipt(null);
    setCreatedPayment(null);
    setWaSentSuccess(false);
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-150">
        {/* Minimal Header */}
        <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100">
          <div>
            <h3 className="font-bold text-base text-slate-900">
              {dueMode ? "Collect Due" : "Add Other Payment"}
            </h3>
          </div>
          <button
            onClick={handleClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {successReceipt ? (
          <div className="p-8 text-center space-y-4">
            <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h4 className="text-base font-bold text-slate-800">Payment Recorded Successfully</h4>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-left text-xs space-y-1">
              <p className="text-slate-400">Receipt Number:</p>
              <p className="font-mono font-bold text-slate-900">{successReceipt}</p>
              <p className="text-slate-400 pt-1">Amount: <span className="font-semibold text-slate-900">{formatRS(formData.amount)}</span></p>
              <p className="text-slate-400">Payment Mode: <span className="font-medium text-slate-700">{formData.paymentMethod}</span></p>
              {formData.paymentType === "OTHER" && formData.notes && (
                <p className="text-slate-400">Item / Note: <span className="font-semibold text-slate-900">{formData.notes}</span></p>
              )}
            </div>

            {/* Direct WhatsApp Receipt Button: Admin & SuperUser only (existing members with phone) */}
            {canSendWhatsApp && createdPayment?.memberId && (
              <button
                type="button"
                onClick={handleSendWhatsAppReceipt}
                disabled={sendingWa || waSentSuccess}
                className={`w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95 shadow-xs ${
                  waSentSuccess
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white"
                }`}
              >
                {sendingWa ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <MessageSquare className="w-3.5 h-3.5" />
                )}
                <span>
                  {waSentSuccess
                    ? "Receipt Sent on WhatsApp ✓"
                    : "Send WhatsApp Receipt to Member"}
                </span>
              </button>
            )}

            <button
              onClick={handleClose}
              className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg text-xs transition"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg font-medium">
                {error}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {dueMode || recipientMode === "member" ? "Member" : "Name"} <span className="text-red-500">*</span>
                </label>
                {!dueMode && !prefillMemberName && (
                  <div className="inline-flex bg-slate-100 p-0.5 rounded-md text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setRecipientMode("member")}
                      className={`px-2 py-0.5 rounded transition ${
                        recipientMode === "member"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Existing Member
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecipientMode("guest")}
                      className={`px-2 py-0.5 rounded transition ${
                        recipientMode === "guest"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Write Name
                    </button>
                  </div>
                )}
              </div>

              {prefillMemberName ? (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 flex items-center justify-between gap-2">
                  <span>{prefillMemberName}</span>
                  <div className="flex items-center gap-2 text-xs font-bold">
                    {formData.paymentType === "PERSONAL_TRAINING" ? (
                      currentPtDue !== undefined && currentPtDue > 0 ? (
                        <span className="text-rose-600">PT Due: {formatRS(currentPtDue)}</span>
                      ) : prefillDueAmount ? (
                        <span className="text-rose-600">Due: {formatRS(prefillDueAmount)}</span>
                      ) : null
                    ) : currentMembershipDue !== undefined && currentMembershipDue > 0 ? (
                      <span className="text-rose-600">Fee Due: {formatRS(currentMembershipDue)}</span>
                    ) : prefillDueAmount ? (
                      <span className="text-rose-600">Due: {formatRS(prefillDueAmount)}</span>
                    ) : null}
                  </div>
                </div>
              ) : !dueMode && recipientMode === "guest" ? (
                <input
                  type="text"
                  placeholder="Enter full name (e.g. visitor for extra test)"
                  value={formData.guestName || ""}
                  onChange={(e) => setFormData({ ...formData, guestName: e.target.value, memberId: "" })}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-400/20 bg-white"
                />
              ) : (
                <select
                  value={formData.memberId || ""}
                  onChange={(e) => {
                    if (!dueMode) {
                      setFormData({ ...formData, memberId: e.target.value, guestName: "" });
                      return;
                    }
                    const selected = membersList.find((m) => m.id === e.target.value);
                    const mDue = selected?.membershipDue ?? selected?.dueAmount ?? 0;
                    const pDue = selected?.ptDue ?? 0;
                    const nextType = mDue > 0 ? "MEMBERSHIP_FEE" : pDue > 0 ? "PERSONAL_TRAINING" : formData.paymentType;
                    setFormData({
                      ...formData,
                      memberId: e.target.value,
                      paymentType: nextType,
                      subscriptionId: nextType === "MEMBERSHIP_FEE" ? selected?.subscriptionId : undefined,
                      ptId: nextType === "PERSONAL_TRAINING" ? selected?.ptId : undefined,
                      amount: nextType === "PERSONAL_TRAINING" ? pDue || formData.amount : mDue || formData.amount,
                    });
                  }}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-400/20 bg-white"
                >
                  <option value="">-- Choose Member --</option>
                  {membersList.map((m) => {
                    const mDue = dueMode ? m.membershipDue ?? m.dueAmount ?? 0 : 0;
                    const pDue = dueMode ? m.ptDue ?? 0 : 0;
                    const parts: string[] = [];
                    if (mDue > 0) parts.push(`Fee: Rs. ${mDue}`);
                    if (pDue > 0) parts.push(`PT: Rs. ${pDue}`);
                    return (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.memberId}){parts.length ? ` - ${parts.join(" | ")}` : ""}
                      </option>
                    );
                  })}
                </select>
              )}
            </div>

            {!dueMode && (
              <div className="space-y-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Others Option <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={selectedOtherOption}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedOtherOption(val);
                      if (val === "__CUSTOM__") {
                        setFormData({ ...formData, notes: "" });
                      } else {
                        const matched = otherPlans.find((p) => p.name === val);
                        setFormData({
                          ...formData,
                          notes: val,
                          amount: matched ? matched.price : formData.amount,
                        });
                      }
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-400/20 bg-white font-medium"
                  >
                    {otherPlans.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name} ({formatRS(p.price)})
                      </option>
                    ))}
                    <option value="__CUSTOM__">Other / Extra Test (Custom)</option>
                  </select>
                </div>

                {selectedOtherOption === "__CUSTOM__" && (
                  <input
                    type="text"
                    required
                    placeholder="Enter test or item name (e.g. InBody Test, BMI)"
                    value={formData.notes || ""}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-400/20 bg-white"
                  />
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount (Rs.) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                required
                placeholder="0"
                value={formData.amount === 0 ? "" : formData.amount}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const raw = e.target.value.replace(/^0+(?=\d)/, "");
                  setFormData({ ...formData, amount: raw === "" ? 0 : Number(raw) });
                }}
                className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-400/20 font-bold text-slate-900"
              />
            </div>

            {dueMode && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Due Type</label>
                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => handlePaymentTypeChange("MEMBERSHIP_FEE")}
                    className={`py-1.5 px-3 rounded-md text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                      formData.paymentType === "MEMBERSHIP_FEE"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span>Membership Fee</span>
                    {currentMembershipDue !== undefined && currentMembershipDue > 0 && (
                      <span className="text-[10px] font-bold text-rose-600">
                        {formatRS(currentMembershipDue)}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePaymentTypeChange("PERSONAL_TRAINING")}
                    className={`py-1.5 px-3 rounded-md text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                      formData.paymentType === "PERSONAL_TRAINING"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span>PT</span>
                    {currentPtDue !== undefined && currentPtDue > 0 && (
                      <span className="text-[10px] font-bold text-rose-600">
                        {formatRS(currentPtDue)}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            )}

            <div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Mode</label>
                <select
                  value={formData.paymentMethod}
                  onChange={(e) => setFormData({ ...formData, paymentMethod: e.target.value as PaymentMethod })}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-400/20 bg-white"
                >
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card / POS</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Date</label>
              <input
                type="date"
                value={formData.paymentDate}
                onChange={(e) => setFormData({ ...formData, paymentDate: e.target.value })}
                className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-400/20"
              />
            </div>

            {dueMode && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Paid via UPI Txn ID..."
                  value={formData.notes || ""}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-400/20"
                />
              </div>
            )}

            {/* Actions */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-sm transition disabled:opacity-50"
              >
                {loading ? "Recording..." : "Collect & Save"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
