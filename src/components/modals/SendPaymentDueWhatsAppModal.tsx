"use client";

import React, { useEffect, useState } from "react";
import {
  MessageSquare,
  X,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Clock,
  Send,
  RefreshCw,
  Phone,
  User,
  Trash2,
  IndianRupee,
} from "lucide-react";
import {
  sendPaymentDueWhatsAppAction,
  getScheduledWhatsAppMessagesAction,
  cancelScheduledWhatsAppMessageAction,
} from "@/lib/actions/whatsapp-automation";
import { formatDateTime, formatINR } from "@/lib/utils";

interface SendPaymentDueWhatsAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  target: {
    memberId: string;
    memberName: string;
    phone: string;
    dueAmount: number;
    label?: string;
    subscriptionId?: string;
    ptId?: string;
  };
  onSuccess?: () => void;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function SendPaymentDueWhatsAppModal({
  isOpen,
  onClose,
  target,
  onSuccess,
}: SendPaymentDueWhatsAppModalProps) {
  const getDefaultSchedule = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
    return toLocalDateTimeInput(d);
  };

  const [mode, setMode] = useState<"now" | "schedule">("now");
  const [scheduleDateTime, setScheduleDateTime] = useState<string>(getDefaultSchedule);
  const [pendingSchedule, setPendingSchedule] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !target.memberId) return;
    let active = true;
    setError(null);
    setSuccess(null);

    getScheduledWhatsAppMessagesAction({
      memberId: target.memberId,
      status: "PENDING",
    })
      .then((res) => {
        if (!active || !res.success) return;
        const match = (res.messages || []).find((m: any) => {
          if (m.templateName !== "payment_dues") return false;
          if (target.subscriptionId && m.subscriptionId) return m.subscriptionId === target.subscriptionId;
          if (target.ptId && m.ptId) return m.ptId === target.ptId;
          return true;
        });
        setPendingSchedule(match || null);
        if (match?.scheduledFor) {
          const d = new Date(match.scheduledFor);
          if (!isNaN(d.getTime())) {
            setScheduleDateTime(toLocalDateTimeInput(d));
          }
        } else {
          setScheduleDateTime(getDefaultSchedule());
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isOpen, target.memberId, target.subscriptionId, target.ptId]);

  if (!isOpen) return null;

  const firstName = target.memberName.trim().split(" ")[0] || "Member";
  const isAlreadyPending = pendingSchedule?.status === "PENDING";

  const handleDispatch = async () => {
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const scheduledFor = mode === "schedule" ? new Date(scheduleDateTime) : null;
      if (mode === "schedule") {
        if (!scheduledFor || isNaN(scheduledFor.getTime()) || scheduledFor <= new Date()) {
          setError("Please select a valid future date and time.");
          setLoading(false);
          return;
        }
      }

      const res = await sendPaymentDueWhatsAppAction({
        memberId: target.memberId,
        subscriptionId: target.subscriptionId,
        ptId: target.ptId,
        scheduledFor,
      });

      if (res.success) {
        setSuccess(res.message || "Payment due reminder processed successfully!");
        if (onSuccess) onSuccess();
        setTimeout(() => {
          onClose();
        }, 1200);
      } else {
        setError(res.error || "Failed to send payment due reminder.");
      }
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  const handleCancelSchedule = async () => {
    if (!pendingSchedule?.id) return;
    setError(null);
    setCancelling(true);

    try {
      const res = await cancelScheduledWhatsAppMessageAction(pendingSchedule.id);
      if (res.success) {
        setPendingSchedule(null);
        setSuccess("Scheduled reminder cancelled.");
        if (onSuccess) onSuccess();
        setTimeout(() => {
          onClose();
        }, 1000);
      } else {
        setError(res.error || "Failed to cancel scheduled reminder.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to cancel schedule.");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-200">
              <MessageSquare className="w-3.5 h-3.5" />
            </div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-bold text-slate-900">Payment Due Reminder</h3>
              <span className="text-[10px] font-mono text-slate-400">payment_dues</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3">
          {error && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          {/* Existing Pending Schedule */}
          {isAlreadyPending && (
            <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 font-bold text-indigo-950">
                  <Clock className="w-3.5 h-3.5 text-indigo-600" />
                  Currently Scheduled
                </span>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                  {formatDateTime(pendingSchedule.scheduledFor)}
                </span>
              </div>
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={handleCancelSchedule}
                  disabled={cancelling || loading}
                  className="px-2 py-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-100/60 rounded-md transition flex items-center gap-1 border border-rose-200"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{cancelling ? "Cancelling..." : "Cancel Schedule"}</span>
                </button>
              </div>
            </div>
          )}

          {/* Recipient & Due Summary */}
          <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <User className="w-3.5 h-3.5 text-slate-400" />
                <span>{target.memberName}</span>
              </div>
              <span className="inline-flex items-center gap-0.5 font-bold text-rose-600">
                <IndianRupee className="w-3 h-3" />
                {formatINR(target.dueAmount)} Due
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="flex items-center gap-1 font-mono">
                <Phone className="w-3 h-3 text-slate-400" />
                {target.phone || "No phone"}
              </span>
              <span>
                First Name: <strong className="font-semibold text-slate-900">{firstName}</strong>
              </span>
            </div>
            {target.label && (
              <div className="text-[11px] text-slate-500 pt-0.5 border-t border-slate-200/60">
                {target.label}
              </div>
            )}
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl text-xs font-semibold gap-1">
            <button
              type="button"
              onClick={() => setMode("now")}
              className={`py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition ${
                mode === "now"
                  ? "bg-white text-slate-900 shadow-xs font-bold"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Send className="w-3 h-3 text-rose-600" />
              <span>Send Now</span>
            </button>

            <button
              type="button"
              onClick={() => setMode("schedule")}
              className={`py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition ${
                mode === "schedule"
                  ? "bg-white text-slate-900 shadow-xs font-bold"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Clock className="w-3 h-3 text-indigo-600" />
              <span>Schedule</span>
            </button>
          </div>

          {/* Schedule Picker */}
          {mode === "schedule" && (
            <div className="p-2.5 bg-indigo-50/60 rounded-xl border border-indigo-100 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                <span className="flex items-center gap-1 text-indigo-950 text-[11px]">
                  <Calendar className="w-3 h-3 text-indigo-600" />
                  Trigger Date & Time
                </span>
                <span className="text-[10px] text-indigo-700 font-normal">
                  Re-checks due before send
                </span>
              </div>
              <input
                type="datetime-local"
                value={scheduleDateTime}
                onChange={(e) => setScheduleDateTime(e.target.value)}
                min={toLocalDateTimeInput(new Date())}
                className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400/20"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={loading || cancelling}
            className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-lg transition"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleDispatch}
            disabled={loading || cancelling}
            className={`px-3.5 py-1.5 text-white text-xs font-bold rounded-lg transition shadow-xs flex items-center gap-1.5 active:scale-95 disabled:opacity-50 ${
              mode === "schedule"
                ? "bg-indigo-600 hover:bg-indigo-700"
                : "bg-rose-600 hover:bg-rose-700"
            }`}
          >
            {loading ? (
              <RefreshCw className="w-3 h-3 animate-spin" />
            ) : mode === "schedule" ? (
              <Clock className="w-3 h-3" />
            ) : (
              <Send className="w-3 h-3" />
            )}
            <span>
              {loading
                ? mode === "schedule"
                  ? "Scheduling..."
                  : "Sending..."
                : mode === "schedule"
                ? isAlreadyPending
                  ? "Update Schedule"
                  : "Schedule Reminder"
                : "Send Now"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
