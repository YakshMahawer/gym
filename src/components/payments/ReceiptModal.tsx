"use client";

import React, { useState } from "react";
import { X, Printer, CheckCircle2, Edit, MessageSquare, RefreshCw, AlertCircle } from "lucide-react";
import { formatINR, formatRS, formatDate, formatInvoiceNo } from "@/lib/utils";
import { useAuth } from "@/components/providers/AuthProvider";
import { sendReceiptWhatsAppAction } from "@/lib/actions/whatsapp-automation";

interface ReceiptModalProps {
  receipt: {
    id?: string;
    receiptNo: string;
    paymentDate: string | Date;
    amount: number;
    paymentMethod: string;
    paymentType?: string;
    notes?: string | null;
    guestName?: string | null;
    whatsappSentAt?: string | Date | null;
    subscription?: {
      planName?: string;
      startDate?: string | Date;
      endDate?: string | Date;
      totalAmount?: number;
      dueAmount?: number;
    } | null;
    ptSubscription?: {
      planName?: string;
      trainerName?: string | null;
      totalSessions?: number | null;
      completedSessions?: number | null;
      startDate?: string | Date;
      endDate?: string | Date;
      totalAmount?: number;
      dueAmount?: number;
    } | null;
    member?: {
      fullName: string;
      memberId: string;
      phone: string;
      email?: string | null;
      subscriptions?: Array<{
        planName?: string;
        startDate?: string | Date;
        endDate?: string | Date;
      }>;
    };
    planName?: string;
    startDate?: string | Date;
    endDate?: string | Date;
  } | null;
  onClose: () => void;
  onEditPaymentDate?: () => void;
}

export function ReceiptModal({ receipt, onClose, onEditPaymentDate }: ReceiptModalProps) {
  const { isSuperUser, isAdmin, isFrontDesk } = useAuth();
  const canSendWhatsApp = isSuperUser || isAdmin || isFrontDesk;

  const [sendingWa, setSendingWa] = useState(false);
  const [waSentAt, setWaSentAt] = useState<string | Date | null>(
    receipt?.whatsappSentAt || null
  );
  const [waStatus, setWaStatus] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  if (!receipt) return null;

  const memberName = receipt.member?.fullName || receipt.guestName || "Walk-in / Guest";
  const memberId = receipt.member?.memberId || "Guest";
  const memberPhone = receipt.member?.phone || "";

  const isPT =
    receipt.paymentType === "PERSONAL_TRAINING" ||
    receipt.ptSubscription ||
    Boolean(receipt.planName?.startsWith("PT") || receipt.planName?.includes("Personal Training"));

  const isOther = receipt.paymentType === "OTHER";
  const sacCode = isPT ? "999729" : isOther ? "" : "999723";

  const ptTrainer = receipt.ptSubscription?.trainerName;
  const ptSessions = receipt.ptSubscription?.totalSessions;

  // Exact plan name / description for this single payment
  const planName =
    receipt.planName ||
    (receipt.ptSubscription
      ? `Personal Training - ${receipt.ptSubscription.planName}${ptTrainer ? ` (Trainer: ${ptTrainer})` : ""}`
      : receipt.subscription?.planName ||
      receipt.member?.subscriptions?.[0]?.planName ||
      (receipt.paymentType === "OTHER" && receipt.notes
        ? `Other: ${receipt.notes}`
        : receipt.paymentType ? receipt.paymentType.replace(/_/g, " ") : "Gym Membership"));

  const startDate =
    receipt.startDate ||
    receipt.ptSubscription?.startDate ||
    receipt.subscription?.startDate ||
    receipt.member?.subscriptions?.[0]?.startDate;

  const endDate =
    receipt.endDate ||
    receipt.ptSubscription?.endDate ||
    receipt.subscription?.endDate ||
    receipt.member?.subscriptions?.[0]?.endDate;

  const totalAmount = Number(receipt.amount) || 0;
  const invoiceNo = formatInvoiceNo(receipt.receiptNo, receipt.paymentDate);

  const handlePrint = () => {
    window.print();
  };

  const handleSendWhatsApp = async () => {
    if (!receipt.id) return;
    setSendingWa(true);
    setWaStatus(null);
    try {
      const res = await sendReceiptWhatsAppAction(receipt.id);
      if (res.success) {
        setWaSentAt(res.sentAt || new Date());
        setWaStatus({
          type: "success",
          message: res.message || "WhatsApp receipt sent successfully!",
        });
      } else {
        setWaStatus({
          type: "error",
          message: res.error || "Failed to send WhatsApp receipt.",
        });
      }
    } catch (err: any) {
      setWaStatus({
        type: "error",
        message: err.message || "Network error while sending WhatsApp.",
      });
    } finally {
      setSendingWa(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      {/* Targeted Printable Modal Container */}
      <div
        id="gym-receipt-modal"
        className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-150 print:shadow-none print:border-none print:max-w-none print:w-full print:max-h-none print:overflow-visible"
      >
        {/* Tax Invoice Content Body */}
        <div className="p-6 sm:p-8 space-y-5 text-slate-900 font-sans overflow-y-auto flex-1 print:overflow-visible print:p-0">

          {/* Top Header */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200/80">
            <div className="flex items-center gap-3">
              <img
                src="/icons/logo.jpg"
                alt="Concept 1 Gym Logo"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-contain border border-slate-200 bg-white p-0.5 shrink-0"
              />
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 uppercase">
                  Concept 1 Gym
                </h1>
                <p className="text-xs text-slate-600 mt-0.5">
                  1st floor, Dream Iconia, near Hans Party Plot, Manjalpur, Vadodara, Gujarat 390011
                </p>
                <p className="text-[11px] font-semibold text-slate-700 mt-0.5">
                  GSTIN: <span className="font-mono">24AALFC1929P1Z2</span> • Composition Scheme
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 print:hidden">
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Invoice Meta Banner */}
          <div className="flex items-center justify-between bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
            <div>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                {isPT ? "Personal Training (PT) Receipt" : isOther ? "Add-On Payment Receipt" : "Gym Membership Receipt"}
              </span>
              <span className="font-mono font-bold text-slate-900 text-sm">
                {invoiceNo}
              </span>
              {receipt.receiptNo && !receipt.receiptNo.startsWith("OLD-") && (
                <span className="text-[10px] text-slate-500 font-mono block">
                  Receipt #{receipt.receiptNo.padStart(5, "0")}
                </span>
              )}
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                Receipt Date
              </span>
              <div className="flex items-center justify-end gap-1.5">
                <span className="font-semibold text-slate-800">
                  {formatDate(receipt.paymentDate)}
                </span>
                {onEditPaymentDate && (
                  <button
                    type="button"
                    onClick={onEditPaymentDate}
                    className="p-1 text-slate-400 hover:text-slate-800 hover:bg-slate-200 rounded print:hidden transition"
                    title="Change Payment Date"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Member & Plan Details */}
          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50/70 p-3.5 rounded-xl border border-slate-200">
            <div className="space-y-1">
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold block">Member Name:</span>
                <span className="font-bold text-slate-900">{memberName}</span>
              </div>
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold block">Member ID:</span>
                <span className="font-mono text-slate-700">{memberId}</span>
              </div>
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold block">Phone Number:</span>
                <span className="font-mono text-slate-700">{memberPhone || "N/A"}</span>
              </div>
            </div>

            <div className="space-y-1 text-right">
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold block">
                  {isPT ? "PT Package Plan:" : "Membership Plan:"}
                </span>
                <span className="font-bold text-slate-900">{planName}</span>
              </div>
              {ptTrainer && (
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-semibold block">Trainer:</span>
                  <span className="font-semibold text-slate-800">{ptTrainer}</span>
                </div>
              )}
              {startDate && (
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-semibold block">
                    {isPT ? "PT Start Date:" : "Membership Start:"}
                  </span>
                  <span className="font-medium text-slate-700">{formatDate(startDate)}</span>
                </div>
              )}
              {endDate && (
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-semibold block">
                    {isPT ? "PT Expiry Date:" : "Membership End:"}
                  </span>
                  <span className="font-bold text-emerald-700">{formatDate(endDate)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Line Item Bill Breakdown */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-center">HSN / SAC</th>
                  <th className="py-2.5 px-4 text-right">Amount (Rs.)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                <tr>
                  <td className="py-3 px-4 font-semibold text-slate-900">
                    {planName}
                  </td>
                  <td className="py-3 px-4 text-center font-mono text-[11px] text-slate-600">
                    {sacCode || "—"}
                  </td>
                  <td className="py-3 px-4 text-right font-medium">
                    {formatRS(totalAmount)}
                  </td>
                </tr>
                <tr className="bg-slate-100/80 font-bold text-slate-900 text-xs border-t border-slate-200">
                  <td className="py-3 px-4" colSpan={2}>Total Amount Paid</td>
                  <td className="py-3 px-4 text-right text-base text-emerald-800 font-black">
                    {formatRS(totalAmount)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Payment Mode & Notes */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs py-1">
            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-medium">Payment Mode:</span>
              <span className="font-bold text-slate-900 px-2 py-0.5 bg-slate-100 rounded border border-slate-200">
                {receipt.paymentMethod}
              </span>
            </div>

            {receipt.notes && (
              <div className="text-[11px] text-slate-500 italic">
                Remark: {receipt.notes}
              </div>
            )}
          </div>

          {/* Concept Gym Terms & Conditions */}
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-800 mb-2">
              CONCEPT GYM – TERMS & CONDITIONS
            </h3>
            <ol className="list-decimal list-inside space-y-1 text-[10px] text-slate-500 leading-relaxed font-normal">
              <li>The management reserves the right of admission, renewal, and termination of membership.</li>
              <li>The gymnasium is open to members of all communities, irrespective of caste or creed.</li>
              <li>All fees must be paid in advance. Once paid, fees are non-refundable, non-transferable, and no extension is given under any circumstances.</li>
              <li>Concept Gym holds the right to discontinue or restrict facilities without prior notice.</li>
              <li>Members must use all equipment and facilities with due care and return them to their proper place after use.</li>
              <li>Any loss or damage to equipment or facilities due to careless handling shall be borne by the member concerned.</li>
              <li>Valuables or electronic items kept in the gym premises are at the member’s own risk. Management shall not be responsible for any loss or damage.</li>
              <li>Members shall use the facilities at their own risk. The gym shall not be liable for any accidents, injuries, or mishaps occurring during their presence in the premises.</li>
              <li>Members with a history of illness, injury, operations, or medical conditions shall enroll at their own risk.</li>
              <li>Members must provide accurate information regarding their medical history at the time of enrollment. Concept Gym is not responsible for any health issues that come back or increase.</li>
              <li>Any disputes arising out of this membership/services or any Concept Gym-related issues shall be subject to Vadodara jurisdiction only.</li>
              <li>The GST Number is under Composition Scheme.</li>
            </ol>
          </div>

          {/* Verification & Stamp */}
          <div className="pt-4 border-t border-slate-200 flex items-end justify-between text-[10px] text-slate-400">
            <div>
              <p className="font-semibold text-slate-600">Concept 1 Gym Management</p>
              <p>This is a computer-generated digital payment receipt.</p>
              <p className="mt-0.5 text-emerald-600 font-medium flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                <span>Payment Verified & Accounted</span>
              </p>
            </div>

            <div className="text-right">
              <div className="h-8"></div>
              <p className="border-t border-slate-200 pt-1 font-semibold text-slate-700">
                Authorized Signatory
              </p>
            </div>
          </div>
        </div>

        {/* Modal Actions (Hidden in Print) */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-3 print:hidden">
          {waStatus && (
            <div
              className={`p-2.5 rounded-xl text-xs flex items-center justify-between gap-2 border ${waStatus.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-rose-50 text-rose-800 border-rose-200"
                }`}
            >
              <div className="flex items-center gap-2">
                {waStatus.type === "success" ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                )}
                <span>{waStatus.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setWaStatus(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                ×
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 rounded-xl transition"
            >
              Close
            </button>

            <div className="flex items-center gap-2">
              {/* WhatsApp Receipt Button: Strictly for Admin & SuperUser ONLY (when member has phone) */}
              {canSendWhatsApp && receipt.id && Boolean(memberPhone && memberPhone.trim().length >= 10) && (
                <button
                  type="button"
                  onClick={handleSendWhatsApp}
                  disabled={sendingWa}
                  className={`px-3.5 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 transition active:scale-95 shadow-xs disabled:opacity-50 ${waSentAt
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white"
                    }`}
                  title={
                    waSentAt
                      ? `Receipt was already sent on ${formatDate(waSentAt)}. Click to send again.`
                      : "Send official welcome & receipt template via WhatsApp"
                  }
                >
                  {sendingWa ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <MessageSquare className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {sendingWa
                      ? "Sending Receipt..."
                      : waSentAt
                        ? "Resend Rec"
                        : "Send Rec"}
                  </span>
                  {waSentAt && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-200/80 text-emerald-900 font-mono font-normal ml-0.5">
                      Sent ✓
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 shadow-sm transition active:scale-[0.98]"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Invoice</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
