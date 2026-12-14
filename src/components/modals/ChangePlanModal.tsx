"use client";

import React, { useState, useEffect } from "react";
import { X, RefreshCw, Dumbbell, IndianRupee, Calendar } from "lucide-react";
import { PaymentMethod } from "@prisma/client";
import { changeMembershipPlan } from "@/lib/actions/members";
import { changeMemberPTPlan } from "@/lib/actions/pt";
import { getTrainers } from "@/lib/actions/trainers";
import { STANDARD_PT_PLANS } from "@/lib/pt-constants";
import { formatDate, formatRS } from "@/lib/utils";

export interface ChangePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: "MEMBERSHIP" | "PT";
  member: {
    id: string;
    fullName: string;
    memberId: string;
    phone: string;
  };
  currentSub?: {
    id: string;
    planId?: string | null;
    planName: string;
    startDate: string | Date;
    endDate: string | Date;
    totalAmount: number;
    paidAmount: number;
    dueAmount: number;
  } | null;
  currentPT?: {
    id: string;
    planName: string;
    trainerName?: string | null;
    totalSessions?: number | null;
    completedSessions?: number | null;
    startDate: string | Date;
    endDate: string | Date;
    totalAmount: number;
    paidAmount: number;
    dueAmount: number;
  } | null;
  gymPlans: Array<{ id: string; name: string; price: number; durationInDays: number }>;
  ptPlans: Array<{ id: string; name: string; price: number; durationInDays: number; sessions?: number | null }>;
  onSuccess?: (result: { payment?: any }) => void;
}

const toDateInput = (value: string | Date | undefined): string => {
  if (!value) return new Date().toISOString().split("T")[0];
  const d = new Date(value);
  if (isNaN(d.getTime())) return new Date().toISOString().split("T")[0];
  return d.toISOString().split("T")[0];
};

const addDaysToDateInput = (startDate: string | Date | undefined, days: number): string => {
  const base = startDate ? new Date(startDate) : new Date();
  const safeBase = isNaN(base.getTime()) ? new Date() : base;
  const end = new Date(safeBase.getTime() + days * 24 * 60 * 60 * 1000);
  return end.toISOString().split("T")[0];
};

export function ChangePlanModal({
  isOpen,
  onClose,
  mode,
  member,
  currentSub,
  currentPT,
  gymPlans,
  ptPlans,
  onSuccess,
}: ChangePlanModalProps) {
  const activeRecord = mode === "MEMBERSHIP" ? currentSub : currentPT;
  const alreadyPaid = Number(activeRecord?.paidAmount || 0);
  const originalStartDate = activeRecord?.startDate;

  const availablePTPlans =
    ptPlans.length > 0
      ? ptPlans
      : STANDARD_PT_PLANS.map((p, idx) => ({
          id: `std-pt-${idx}`,
          name: p.name,
          price: p.price,
          durationInDays: p.durationInDays,
          sessions: p.sessions,
        }));

  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [planName, setPlanName] = useState<string>("");
  const [endDate, setEndDate] = useState<string>(toDateInput(activeRecord?.endDate));
  const [totalAmount, setTotalAmount] = useState<number>(Number(activeRecord?.totalAmount || 0));
  const [collectNow, setCollectNow] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("UPI");
  const [notes, setNotes] = useState<string>("");

  // PT-specific fields
  const [trainerName, setTrainerName] = useState<string>(currentPT?.trainerName || "-");
  const [totalSessions, setTotalSessions] = useState<number>(currentPT?.totalSessions || 12);
  const [trainersList, setTrainersList] = useState<string[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !activeRecord) return;
    setError(null);
    setNotes("");
    setPaymentMethod("UPI");

    if (mode === "MEMBERSHIP" && currentSub) {
      const candidate =
        gymPlans.find((p) => p.name !== currentSub.planName && p.price >= currentSub.totalAmount) ||
        gymPlans.find((p) => p.name !== currentSub.planName) ||
        gymPlans[0];

      if (candidate) {
        setSelectedPlanId(candidate.id);
        setPlanName(candidate.name);
        setTotalAmount(candidate.price);
        setEndDate(addDaysToDateInput(currentSub.startDate, candidate.durationInDays || 30));
        setCollectNow(Math.max(0, candidate.price - alreadyPaid));
      } else {
        setSelectedPlanId(currentSub.planId || "");
        setPlanName(currentSub.planName);
        setTotalAmount(currentSub.totalAmount);
        setEndDate(toDateInput(currentSub.endDate));
        setCollectNow(Math.max(0, currentSub.totalAmount - alreadyPaid));
      }
    } else if (mode === "PT" && currentPT) {
      const candidate =
        availablePTPlans.find((p) => p.name !== currentPT.planName && p.price >= currentPT.totalAmount) ||
        availablePTPlans.find((p) => p.name !== currentPT.planName) ||
        availablePTPlans[0];

      setTrainerName(currentPT.trainerName || "-");
      if (candidate) {
        setSelectedPlanId(candidate.id);
        setPlanName(candidate.name);
        setTotalAmount(candidate.price);
        setTotalSessions(candidate.sessions || currentPT.totalSessions || 12);
        setEndDate(addDaysToDateInput(currentPT.startDate, candidate.durationInDays || 30));
        setCollectNow(Math.max(0, candidate.price - alreadyPaid));
      } else {
        setSelectedPlanId("");
        setPlanName(currentPT.planName);
        setTotalAmount(currentPT.totalAmount);
        setTotalSessions(currentPT.totalSessions || 12);
        setEndDate(toDateInput(currentPT.endDate));
        setCollectNow(Math.max(0, currentPT.totalAmount - alreadyPaid));
      }

      getTrainers()
        .then((res) => {
          if (Array.isArray(res) && res.length > 0) {
            setTrainersList(res.map((t: any) => t.name));
          }
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, mode, activeRecord?.id]);

  if (!isOpen || !activeRecord) return null;

  const remainingNeeded = Math.max(0, totalAmount - alreadyPaid);
  const newTotalPaid = alreadyPaid + Math.max(0, collectNow);
  const newDueAmount = Math.max(0, totalAmount - newTotalPaid);

  const handleSelectGymPlan = (id: string) => {
    setSelectedPlanId(id);
    const matched = gymPlans.find((p) => p.id === id);
    if (!matched) return;
    setPlanName(matched.name);
    setTotalAmount(matched.price);
    setEndDate(addDaysToDateInput(originalStartDate, matched.durationInDays || 30));
    setCollectNow(Math.max(0, matched.price - alreadyPaid));
  };

  const handleSelectPTPlan = (id: string) => {
    setSelectedPlanId(id);
    const matched = availablePTPlans.find((p) => p.id === id);
    if (!matched) return;
    setPlanName(matched.name);
    setTotalAmount(matched.price);
    setTotalSessions(matched.sessions || 12);
    setEndDate(addDaysToDateInput(originalStartDate, matched.durationInDays || 30));
    setCollectNow(Math.max(0, matched.price - alreadyPaid));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName.trim() || !endDate) {
      setError("Please select a plan and expiry date.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (mode === "MEMBERSHIP" && currentSub) {
        const res = await changeMembershipPlan({
          memberId: member.id,
          subscriptionId: currentSub.id,
          planId: selectedPlanId || undefined,
          planName: planName.trim(),
          endDate,
          totalAmount: Number(totalAmount || 0),
          collectNow: Math.max(0, Number(collectNow || 0)),
          paymentMethod,
          notes: notes.trim() || undefined,
        });
        if (!res.success) {
          setError(res.error || "Failed to change membership plan.");
          return;
        }
        onSuccess?.({ payment: res.payment });
        onClose();
      } else if (mode === "PT" && currentPT) {
        const res = await changeMemberPTPlan({
          memberId: member.id,
          ptId: currentPT.id,
          planName: planName.trim(),
          trainerName: trainerName.trim() || "-",
          totalSessions: Number(totalSessions || 12),
          endDate,
          totalAmount: Number(totalAmount || 0),
          collectNow: Math.max(0, Number(collectNow || 0)),
          paymentMethod,
          notes: notes.trim() || undefined,
        });
        if (!res.success) {
          setError(res.error || "Failed to change PT plan.");
          return;
        }
        onSuccess?.({ payment: res.payment });
        onClose();
      }
    } catch (err: any) {
      setError(err.message || "Unexpected error while changing plan.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-lg w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {mode === "PT" ? (
              <Dumbbell className="w-4 h-4 text-indigo-600" />
            ) : (
              <RefreshCw className="w-4 h-4 text-slate-700" />
            )}
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {mode === "PT" ? "Change PT Plan" : "Change Membership Plan"}
              </h3>
              <p className="text-[11px] text-slate-500">
                {member.fullName} (#{member.memberId})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg">
              {error}
            </div>
          )}

          {/* Current Plan Info */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Current Plan</span>
              <span className="font-semibold text-slate-900">{activeRecord.planName}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Start Date (Kept Same)</span>
              <span className="font-mono font-medium text-slate-800">
                {formatDate(activeRecord.startDate)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Already Paid (Included)</span>
              <span className="font-semibold text-emerald-700">{formatRS(alreadyPaid)}</span>
            </div>
          </div>

          {/* New Plan Select */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              New {mode === "PT" ? "PT Package" : "Membership Plan"}
            </label>
            <select
              value={selectedPlanId}
              onChange={(e) =>
                mode === "PT" ? handleSelectPTPlan(e.target.value) : handleSelectGymPlan(e.target.value)
              }
              className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white font-medium text-slate-800"
            >
              {(mode === "PT" ? availablePTPlans : gymPlans).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatRS(p.price)} ({p.durationInDays} days)
                </option>
              ))}
            </select>
          </div>

          {/* PT Trainer & Sessions */}
          {mode === "PT" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Trainer
                </label>
                {trainersList.length > 0 ? (
                  <select
                    value={trainerName}
                    onChange={(e) => setTrainerName(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="-">-</option>
                    {trainersList.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                    {trainerName !== "-" && !trainersList.includes(trainerName) && (
                      <option value={trainerName}>{trainerName}</option>
                    )}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={trainerName}
                    onChange={(e) => setTrainerName(e.target.value)}
                    placeholder="Trainer name"
                    className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg"
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Total Sessions
                </label>
                <input
                  type="number"
                  min={1}
                  value={totalSessions || ""}
                  onChange={(e) => setTotalSessions(Number(e.target.value) || 0)}
                  className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg font-medium"
                />
              </div>
            </div>
          )}

          {/* Dates */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Start Date (Fixed)
              </label>
              <div className="px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-600 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>{formatDate(originalStartDate)}</span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                New Expiry Date
              </label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Pricing Breakdown */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                New Plan Fee (Rs.)
              </label>
              <input
                type="number"
                min={0}
                value={totalAmount === 0 ? "" : totalAmount}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  setTotalAmount(val);
                  setCollectNow(Math.max(0, val - alreadyPaid));
                }}
                className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg font-semibold text-slate-900"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-slate-600">
                  Collect Now (Rs.)
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCollectNow(remainingNeeded)}
                    className="text-[10px] px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition"
                  >
                    Full ({remainingNeeded})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollectNow(0)}
                    className="text-[10px] px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded transition"
                  >
                    0
                  </button>
                </div>
              </div>
              <input
                type="number"
                min={0}
                value={collectNow === 0 ? "" : collectNow}
                placeholder="0"
                onFocus={(e) => e.target.select()}
                onChange={(e) => setCollectNow(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg font-semibold text-emerald-700"
              />
            </div>
          </div>

          {/* Summary Strip */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-semibold">Old Paid</div>
              <div className="text-xs font-bold text-slate-700 mt-0.5">{formatRS(alreadyPaid)}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-semibold">New Total Paid</div>
              <div className="text-xs font-bold text-emerald-700 mt-0.5">{formatRS(newTotalPaid)}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-semibold">New Pending Due</div>
              <div className={`text-xs font-bold mt-0.5 ${newDueAmount > 0 ? "text-rose-600" : "text-slate-700"}`}>
                {formatRS(newDueAmount)}
              </div>
            </div>
          </div>

          {/* Payment Method & Notes */}
          {collectNow > 0 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="UPI">UPI (GPay, PhonePe, Paytm)</option>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card / POS</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Notes / Ref
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional remarks..."
                  className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              <span>{loading ? "Saving..." : "Confirm Plan Change"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
