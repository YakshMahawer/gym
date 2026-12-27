"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Users,
  IndianRupee,
  UserPlus,
  AlertTriangle,
  Calendar,
  Cake,
  HeartHandshake,
  Clock,
  ArrowUpRight,
  Phone,
  MessageCircle,
  CheckCircle2,
  CreditCard,
  ChevronRight,
  ShieldAlert,
  MessageSquare,
  Check,
  AlertCircle,
} from "lucide-react";
import { formatINR, formatDate, formatDateTime, getFirstName } from "@/lib/utils";
import { AddPaymentModal } from "@/components/modals/AddPaymentModal";
import { SendFollowUpWhatsAppModal } from "@/components/modals/SendFollowUpWhatsAppModal";
import { SendPaymentDueWhatsAppModal } from "@/components/modals/SendPaymentDueWhatsAppModal";

interface DashboardDataProps {
  data: {
    metrics: {
      sold: { today: number; week: number; month: number };
      sales: { today: number; week: number; month: number };
      enquiries: { today: number; week: number; month: number };
      totalDue: number;
    };
    dueSubscriptions: Array<{
      id: string;
      planName: string;
      dueAmount: number;
      totalAmount: number;
      startDate: Date;
      endDate: Date;
      type?: "MEMBERSHIP" | "PT";
      member: {
        id: string;
        memberId: string;
        fullName: string;
        phone: string;
      };
      waAlert?: { state: "SCHEDULED" | "SENT" | "FAILED"; at: string } | null;
    }>;
    pendingFollowUps: Array<{
      id: string;
      name: string;
      phone: string;
      preferredPlan: string | null;
      status: string;
      followUpDate: Date | null;
      notes: string | null;
      scheduledWhatsApp?: any;
    }>;
    recentMembers: Array<{
      id: string;
      memberId: string;
      fullName: string;
      phone: string;
      enrollDate: Date;
      membershipStatus: string;
      subscriptions: Array<{
        planName: string;
      }>;
    }>;
    expiringSoon: Array<{
      id: string;
      planName: string;
      endDate: Date;
      member: {
        id: string;
        memberId: string;
        fullName: string;
        phone: string;
      };
      waAlert?: { state: "SENT" | "FAILED"; at: string } | null;
    }>;
    expiredMembers: Array<{
      id: string;
      planName: string;
      endDate: Date;
      member: {
        id: string;
        memberId: string;
        fullName: string;
        phone: string;
      };
    }>;
    upcomingEvents: Array<{
      id: string;
      memberId: string;
      fullName: string;
      phone: string;
      type: "Birthday" | "Anniversary";
      date: Date;
      isToday: boolean;
      daysUntil: number;
      detail?: string;
      waAlert?: { state: "SENT" | "FAILED"; at: string } | null;
    }>;
  };
}

export function DashboardClient({ data }: DashboardDataProps) {
  const router = useRouter();
  const [timeframe, setTimeframe] = useState<"today" | "week" | "month">("month");
  const [activeTab, setActiveTab] = useState<"dues" | "events" | "followups" | "newMembers" | "expiring" | "expired">("dues");

  // Payment modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  const renderWaIcon = (
    alert: { state: "SCHEDULED" | "SENT" | "FAILED"; at: string } | null | undefined,
    label: string
  ) => {
    if (!alert) return null;
    if (alert.state === "SENT") {
      return (
        <span
          className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 shrink-0"
          title={`${label}: Sent on ${formatDate(alert.at)}`}
        >
          <Check className="w-2.5 h-2.5" strokeWidth={2.75} />
        </span>
      );
    }
    if (alert.state === "SCHEDULED") {
      return (
        <span
          className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-100 text-amber-700 shrink-0"
          title={`${label}: Scheduled for ${formatDate(alert.at)}`}
        >
          <Clock className="w-2.5 h-2.5" />
        </span>
      );
    }
    return (
      <span
        className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-rose-100 text-rose-700 shrink-0"
        title={`${label}: Failed on ${formatDate(alert.at)}`}
      >
        <AlertCircle className="w-2.5 h-2.5" />
      </span>
    );
  };
  const [selectedDueMember, setSelectedDueMember] = useState<{
    id: string;
    name: string;
    amount: number;
    membershipDue: number;
    ptDue: number;
    paymentType: "MEMBERSHIP_FEE" | "PERSONAL_TRAINING";
    subscriptionId?: string;
    ptId?: string;
  } | null>(null);

  // Follow-up WhatsApp modal state
  const [followUpModalRecipient, setFollowUpModalRecipient] = useState<{
    name: string;
    phone: string;
    enquiryId?: string;
    planOrStatus?: string;
    scheduledWhatsApp?: any;
  } | null>(null);

  const [dueReminderTarget, setDueReminderTarget] = useState<{
    memberId: string;
    memberName: string;
    phone: string;
    dueAmount: number;
    label?: string;
    subscriptionId?: string;
    ptId?: string;
  } | null>(null);

  const handleOpenPayment = (sub: DashboardDataProps["data"]["dueSubscriptions"][number]) => {
    const memberDues = data.dueSubscriptions.filter((d) => d.member.id === sub.member.id);
    const membershipItem = memberDues.find((d) => d.type !== "PT");
    const ptItem = memberDues.find((d) => d.type === "PT");
    const isPT = sub.type === "PT";

    setSelectedDueMember({
      id: sub.member.id,
      name: sub.member.fullName,
      amount: sub.dueAmount,
      membershipDue: membershipItem?.dueAmount || 0,
      ptDue: ptItem?.dueAmount || 0,
      paymentType: isPT ? "PERSONAL_TRAINING" : "MEMBERSHIP_FEE",
      subscriptionId: membershipItem?.id,
      ptId: ptItem?.id,
    });
    setPaymentModalOpen(true);
  };

  const getMetricSubtitle = () => {
    if (timeframe === "today") return "Today";
    if (timeframe === "week") return "This Week";
    return "This Month";
  };

  return (
    <div className="space-y-5">
      {/* Top Header & Segmented Timeframe Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
        <div>
          <h1 className="text-base sm:text-xl font-bold text-slate-900 tracking-tight">
            Dashboard Overview
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Key metrics for memberships, sales, enquiries, and pending balances.
          </p>
        </div>

        {/* Minimal Segmented Switcher - Full width 3-col on mobile */}
        <div className="grid grid-cols-3 sm:flex bg-slate-100 p-1 rounded-lg border border-slate-200/80 w-full sm:w-auto text-xs">
          <button
            onClick={() => setTimeframe("today")}
            className={`py-1.5 px-3 rounded-md font-semibold text-center transition ${
              timeframe === "today"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Today
          </button>
          <button
            onClick={() => setTimeframe("week")}
            className={`py-1.5 px-3 rounded-md font-semibold text-center transition ${
              timeframe === "week"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            This Week
          </button>
          <button
            onClick={() => setTimeframe("month")}
            className={`py-1.5 px-3 rounded-md font-semibold text-center transition ${
              timeframe === "month"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            This Month
          </button>
        </div>
      </div>

      {/* 4 Minimal Metric Cards - 2x2 grid on mobile, 4-col on desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        
        {/* Card 1: Enrolled Members */}
        <div className="bg-white rounded-xl p-3.5 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)] flex flex-col justify-between transition hover:border-slate-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500">
              Enrolled
            </span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="my-2 sm:my-3">
            <div className="text-xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              {data.metrics.sold[timeframe]}
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-0.5 truncate">
              Enrolled {getMetricSubtitle().toLowerCase()}
            </p>
          </div>
          <Link
            href="/portal/members"
            className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-blue-600 hover:text-blue-700 mt-0.5"
          >
            <span>View all</span>
            <ChevronRight className="w-3 h-3" />
          </Link>
        </div>

        {/* Card 2: Total Sales */}
        <div className="bg-white rounded-xl p-3.5 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)] flex flex-col justify-between transition hover:border-slate-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500">
              Sales
            </span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <IndianRupee className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="my-2 sm:my-3">
            <div className="text-lg sm:text-3xl font-bold text-slate-900 tracking-tight truncate">
              {formatINR(data.metrics.sales[timeframe])}
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-0.5 truncate">
              Collected revenue
            </p>
          </div>
          <Link
            href="/portal/payments"
            className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-emerald-600 hover:text-emerald-700 mt-0.5"
          >
            <span>Ledger</span>
            <ChevronRight className="w-3 h-3" />
          </Link>
        </div>

        {/* Card 3: Enquiries */}
        <div className="bg-white rounded-xl p-3.5 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)] flex flex-col justify-between transition hover:border-slate-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500">
              Leads
            </span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="my-2 sm:my-3">
            <div className="text-xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              {data.metrics.enquiries[timeframe]}
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-0.5 truncate">
              Inquiries logged
            </p>
          </div>
          <Link
            href="/portal/enquiries"
            className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-amber-600 hover:text-amber-700 mt-0.5"
          >
            <span>Manage</span>
            <ChevronRight className="w-3 h-3" />
          </Link>
        </div>

        {/* Card 4: Total Due Payment */}
        <div className="bg-white rounded-xl p-3.5 sm:p-5 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)] flex flex-col justify-between transition hover:border-slate-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500">
              Dues
            </span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="my-2 sm:my-3">
            <div className="text-lg sm:text-3xl font-bold text-rose-600 tracking-tight truncate">
              {formatINR(data.metrics.totalDue)}
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-0.5 truncate">
              Pending balance
            </p>
          </div>
          <button
            onClick={() => setActiveTab("dues")}
            className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-rose-600 hover:text-rose-700 mt-0.5 text-left"
          >
            <span>Dues list</span>
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Main Interactive Tabbed Section */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)] overflow-hidden">
        
        {/* Clean Segmented Tab Navigation Header with smooth mobile scroll */}
        <div className="flex items-center gap-1 p-2 bg-slate-50/70 border-b border-slate-200/80 overflow-x-auto no-scrollbar">
          
          <button
            onClick={() => setActiveTab("dues")}
            className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              activeTab === "dues"
                ? "bg-white text-slate-900 shadow-xs border border-slate-200/60"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
            <span>Dues ({data.dueSubscriptions.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("events")}
            className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              activeTab === "events"
                ? "bg-white text-slate-900 shadow-xs border border-slate-200/60"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <Cake className="w-3.5 h-3.5 text-purple-500" />
            <span>Events ({data.upcomingEvents.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("followups")}
            className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              activeTab === "followups"
                ? "bg-white text-slate-900 shadow-xs border border-slate-200/60"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            <span>Follow-ups ({data.pendingFollowUps.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("newMembers")}
            className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              activeTab === "newMembers"
                ? "bg-white text-slate-900 shadow-xs border border-slate-200/60"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <Users className="w-3.5 h-3.5 text-blue-500" />
            <span>New ({data.recentMembers.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("expiring")}
            className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              activeTab === "expiring"
                ? "bg-white text-slate-900 shadow-xs border border-slate-200/60"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-emerald-500" />
            <span>Expiring ({data.expiringSoon.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("expired")}
            className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              activeTab === "expired"
                ? "bg-white text-slate-900 shadow-xs border border-slate-200/60"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
            <span>Expired ({data.expiredMembers.length})</span>
          </button>
        </div>

        {/* Tab 1: Due Payments Content */}
        {activeTab === "dues" && (
          <div className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold text-slate-800 text-xs sm:text-sm">Pending Dues & Balances</h3>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Members with pending payment balances.
                </p>
              </div>
              <span className="text-xs font-bold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-md border border-rose-100">
                Total: {formatINR(data.metrics.totalDue)}
              </span>
            </div>

            {data.dueSubscriptions.length === 0 ? (
              <div className="p-8 text-center bg-slate-50/50 rounded-xl border border-slate-100">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-700">No Pending Dues</p>
                <p className="text-[11px] text-slate-500">All member subscription fees are up to date.</p>
              </div>
            ) : (
              <>
                {/* Mobile Cards View (block md:hidden) */}
                <div className="grid grid-cols-1 gap-2.5 md:hidden">
                  {data.dueSubscriptions.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-2xs space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/portal/members/${sub.member.id}`}
                            className="font-bold text-xs text-slate-900 hover:text-blue-600 block"
                          >
                            {sub.member.fullName}
                          </Link>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {sub.member.memberId} • {sub.member.phone}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-bold text-rose-600 block">
                            Due: {formatINR(sub.dueAmount)}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            Total: {formatINR(sub.totalAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              sub.type === "PT"
                                ? "bg-indigo-50 text-indigo-700"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {sub.type === "PT" ? "PT" : "Membership"}
                          </span>
                          <span className="font-semibold text-slate-700">{sub.planName}</span>
                        </div>
                        <span>Till: {formatDate(sub.endDate)}</span>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        {sub.dueAmount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDueReminderTarget({
                                memberId: sub.member.id,
                                memberName: sub.member.fullName,
                                phone: sub.member.phone,
                                dueAmount: sub.dueAmount,
                                label: `${sub.type === "PT" ? "PT" : "Membership"}: ${sub.planName}`,
                                subscriptionId: sub.type !== "PT" ? sub.id : undefined,
                                ptId: sub.type === "PT" ? sub.id : undefined,
                              })
                            }
                            className="flex-1 py-1.5 bg-white hover:bg-rose-50 text-rose-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border border-rose-200 active:bg-rose-100"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-rose-600" />
                            <span>Due Alert</span>
                            {renderWaIcon(sub.waAlert, "Due Reminder")}
                          </button>
                        )}

                        <button
                          onClick={() => handleOpenPayment(sub)}
                          className="flex-1 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold shadow-xs active:bg-slate-800"
                        >
                          Collect Due
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table View (hidden md:block) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                        <th className="py-2.5 px-3">Member</th>
                        <th className="py-2.5 px-3">Plan</th>
                        <th className="py-2.5 px-3">Total Fee</th>
                        <th className="py-2.5 px-3">Pending Due</th>
                        <th className="py-2.5 px-3">Valid Until</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {data.dueSubscriptions.map((sub) => (
                        <tr key={sub.id} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-3">
                            <Link
                              href={`/portal/members/${sub.member.id}`}
                              className="font-semibold text-slate-900 hover:text-blue-600 block"
                            >
                              {sub.member.fullName}
                            </Link>
                            <span className="text-[11px] text-slate-400">
                              {sub.member.memberId} • {sub.member.phone}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-medium text-slate-600">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                                  sub.type === "PT"
                                    ? "bg-indigo-50 text-indigo-700"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {sub.type === "PT" ? "PT" : "Membership"}
                              </span>
                              <span>{sub.planName}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {formatINR(sub.totalAmount)}
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-bold text-rose-600">
                              {formatINR(sub.dueAmount)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-500">
                            {formatDate(sub.endDate)}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {sub.dueAmount > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDueReminderTarget({
                                      memberId: sub.member.id,
                                      memberName: sub.member.fullName,
                                      phone: sub.member.phone,
                                      dueAmount: sub.dueAmount,
                                      label: `${sub.type === "PT" ? "PT" : "Membership"}: ${sub.planName}`,
                                      subscriptionId: sub.type !== "PT" ? sub.id : undefined,
                                      ptId: sub.type === "PT" ? sub.id : undefined,
                                    })
                                  }
                                  className="px-2.5 py-1 bg-white hover:bg-rose-50 text-rose-700 rounded-md text-xs font-medium inline-flex items-center gap-1 border border-rose-200 transition"
                                  title="Send or schedule payment due WhatsApp reminder"
                                >
                                  <MessageSquare className="w-3.5 h-3.5 text-rose-600" />
                                  <span>Due Alert</span>
                                  {renderWaIcon(sub.waAlert, "Due Reminder")}
                                </button>
                              )}

                              <button
                                onClick={() => handleOpenPayment(sub)}
                                className="px-3 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold transition"
                              >
                                Collect
                              </button>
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

        {/* Tab 2: Birthdays & Anniversaries Content */}
        {activeTab === "events" && (
          <div className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold text-slate-800 text-xs sm:text-sm">Birthdays & Anniversaries</h3>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Send greetings to members celebrating their special days this week.
                </p>
              </div>
            </div>

            {data.upcomingEvents.length === 0 ? (
              <div className="p-8 text-center bg-slate-50/50 rounded-xl border border-slate-100">
                <Cake className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-700">No Celebrations This Week</p>
                <p className="text-[11px] text-slate-500">No member birthdays or wedding anniversaries in the next 7 days.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                {data.upcomingEvents.map((evt) => (
                  <div
                    key={evt.id}
                    className="p-3.5 rounded-xl border border-slate-200/80 bg-white flex flex-col justify-between space-y-3 transition hover:border-slate-200 shadow-2xs"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`p-1.5 rounded-lg ${
                            evt.type === "Birthday"
                              ? "bg-purple-50 text-purple-600"
                              : "bg-pink-50 text-pink-600"
                          }`}
                        >
                          {evt.type === "Birthday" ? (
                            <Cake className="w-4 h-4" />
                          ) : (
                            <HeartHandshake className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <span className="font-semibold text-xs text-slate-900 block">
                            {evt.fullName}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {evt.memberId} • {evt.detail || evt.type}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {renderWaIcon(evt.waAlert, `${evt.type} Wish`)}
                        {evt.isToday ? (
                          <span className="px-2 py-0.5 bg-purple-50 text-purple-700 text-[10px] font-bold rounded-md border border-purple-200">
                            Today
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-medium rounded-md">
                            In {evt.daysUntil}d
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[11px] text-slate-400 font-medium">
                        {formatDate(evt.date)}
                      </span>
                      <a
                        href={`https://wa.me/91${evt.phone}?text=Dear%20${encodeURIComponent(
                          getFirstName(evt.fullName)
                        )},%20Wishing%20you%20a%20very%20Happy%20${
                          evt.type
                        }%20from%20Concept%20I%20Gym!%20Stay%20fit%20and%20healthy!%20🎂💪`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 active:bg-slate-800 transition"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Send Wish</span>
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Follow-up List Content */}
        {activeTab === "followups" && (
          <div className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold text-slate-800 text-xs sm:text-sm">Enquiries & Follow-up Queue</h3>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Prospective leads scheduled for calls and visits.
                </p>
              </div>
              <Link
                href="/portal/enquiries"
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                All Enquiries →
              </Link>
            </div>

            {data.pendingFollowUps.length === 0 ? (
              <div className="p-8 text-center bg-slate-50/50 rounded-xl border border-slate-100">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-700">No Pending Follow-ups</p>
                <p className="text-[11px] text-slate-500">All enquiry calls are up to date.</p>
              </div>
            ) : (
              <>
                {/* Mobile Follow-up Cards (block md:hidden) */}
                <div className="grid grid-cols-1 gap-2.5 md:hidden">
                  {data.pendingFollowUps.map((enq) => (
                    <div
                      key={enq.id}
                      className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-2xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-bold text-xs text-slate-900 block">{enq.name}</span>
                          <span className="text-[11px] text-slate-400 font-mono">{enq.phone}</span>
                        </div>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-semibold ${
                            enq.status === "TRIAL_SCHEDULED"
                              ? "bg-purple-50 text-purple-700 border border-purple-200"
                              : enq.status === "FOLLOW_UP"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-blue-50 text-blue-700 border border-blue-200"
                          }`}
                        >
                          {enq.status.replace("_", " ")}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                        <span>Plan: {enq.preferredPlan || "General Fitness"}</span>
                        <span>Date: {formatDate(enq.followUpDate)}</span>
                      </div>

                      {/* Scheduled status banner */}
                      {enq.scheduledWhatsApp?.status === "PENDING" ? (
                        <div className="flex items-center justify-between px-2.5 py-1.5 bg-indigo-50 border border-indigo-200/80 rounded-lg text-[11px] text-indigo-900 font-semibold">
                          <span className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-indigo-600 animate-pulse" />
                            <span>WA Scheduled: {formatDateTime(enq.scheduledWhatsApp.scheduledFor)}</span>
                          </span>
                          <span className="text-[10px] text-indigo-600 font-mono font-bold">Auto</span>
                        </div>
                      ) : enq.scheduledWhatsApp?.status === "SENT" ? (
                        <div className="flex items-center gap-1 px-2.5 py-1 bg-emerald-50 border border-emerald-200/80 rounded-lg text-[10px] text-emerald-800 font-medium">
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>WA Sent: {formatDateTime(enq.scheduledWhatsApp.sentAt || enq.scheduledWhatsApp.scheduledFor)}</span>
                        </div>
                      ) : null}

                      {enq.notes && (
                        <p className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg italic">
                          &quot;{enq.notes}&quot;
                        </p>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <a
                          href={`tel:${enq.phone}`}
                          className="flex-1 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 active:bg-slate-100"
                        >
                          <Phone className="w-3.5 h-3.5 text-slate-500" />
                          <span>Call</span>
                        </a>

                        <a
                          href={`https://wa.me/91${enq.phone}?text=Hi%20${encodeURIComponent(
                            enq.name
                          )},%20greetings%20from%20Concept%20I%20Gym!%20Regarding%20your%20fitness%20enquiry.`}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2 bg-white hover:bg-slate-50 border border-slate-200 text-emerald-600 rounded-lg text-xs font-semibold flex items-center justify-center"
                          title="Direct WhatsApp"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </a>

                        {Boolean(enq.phone && enq.phone.trim().length >= 10) && (
                          <button
                            type="button"
                            onClick={() =>
                              setFollowUpModalRecipient({
                                name: enq.name,
                                phone: enq.phone,
                                enquiryId: enq.id,
                                planOrStatus: enq.preferredPlan || enq.status,
                                scheduledWhatsApp: enq.scheduledWhatsApp,
                              })
                            }
                            className={`p-2 border rounded-lg text-xs font-semibold flex items-center justify-center transition ${
                              enq.scheduledWhatsApp?.status === "PENDING"
                                ? "bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-900 font-bold"
                                : "bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800"
                            }`}
                            title={
                              enq.scheduledWhatsApp?.status === "PENDING"
                                ? "Already Scheduled - Click to view or edit"
                                : "Follow-up WhatsApp Template"
                            }
                          >
                            {enq.scheduledWhatsApp?.status === "PENDING" ? (
                              <Clock className="w-4 h-4 text-indigo-600" />
                            ) : (
                              <MessageSquare className="w-4 h-4 text-amber-700" />
                            )}
                          </button>
                        )}

                        <Link
                          href={`/portal/members/new?name=${encodeURIComponent(
                            enq.name
                          )}&phone=${encodeURIComponent(enq.phone)}&plan=${encodeURIComponent(
                            enq.preferredPlan || ""
                          )}`}
                          className="flex-1 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold text-center shadow-xs active:bg-slate-800"
                        >
                          Convert
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Follow-up Table (hidden md:block) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                        <th className="py-2.5 px-3">Lead Name</th>
                        <th className="py-2.5 px-3">Phone</th>
                        <th className="py-2.5 px-3">Plan</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">Scheduled</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {data.pendingFollowUps.map((enq) => (
                        <tr key={enq.id} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-3">
                            <span className="font-semibold text-slate-900 block">{enq.name}</span>
                            {enq.scheduledWhatsApp?.status === "PENDING" && (
                              <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                <Clock className="w-2.5 h-2.5 text-indigo-600 animate-pulse" />
                                <span>WA Sched: {formatDateTime(enq.scheduledWhatsApp.scheduledFor)}</span>
                              </span>
                            )}
                            {enq.scheduledWhatsApp?.status === "SENT" && (
                              <span className="inline-flex items-center gap-0.5 mt-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <Check className="w-2.5 h-2.5 text-emerald-600" />
                                <span>WA Sent</span>
                              </span>
                            )}
                            {enq.notes && (
                              <span className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                                {enq.notes}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-600">
                            {enq.phone}
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {enq.preferredPlan || "General Fitness"}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-md font-semibold ${
                                enq.status === "TRIAL_SCHEDULED"
                                  ? "bg-purple-50 text-purple-700 border border-purple-200"
                                  : enq.status === "FOLLOW_UP"
                                  ? "bg-amber-50 text-amber-700 border border-amber-200"
                                  : "bg-blue-50 text-blue-700 border border-blue-200"
                              }`}
                            >
                              {enq.status.replace("_", " ")}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-500">
                            {formatDate(enq.followUpDate)}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {Boolean(enq.phone && enq.phone.trim().length >= 10) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFollowUpModalRecipient({
                                      name: enq.name,
                                      phone: enq.phone,
                                      enquiryId: enq.id,
                                      planOrStatus: enq.preferredPlan || enq.status,
                                      scheduledWhatsApp: enq.scheduledWhatsApp,
                                    })
                                  }
                                  className={`px-2.5 py-1 border rounded-md text-xs font-semibold inline-flex items-center gap-1 transition ${
                                    enq.scheduledWhatsApp?.status === "PENDING"
                                      ? "bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-900 font-bold"
                                      : "bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800"
                                  }`}
                                  title={
                                    enq.scheduledWhatsApp?.status === "PENDING"
                                      ? "Already Scheduled - Click to view or edit"
                                      : "Send Follow-up WhatsApp"
                                  }
                                >
                                  {enq.scheduledWhatsApp?.status === "PENDING" ? (
                                    <>
                                      <Clock className="w-3 h-3 text-indigo-600" />
                                      <span>Scheduled</span>
                                    </>
                                  ) : (
                                    <>
                                      <MessageSquare className="w-3 h-3 text-amber-700" />
                                      <span>Follow-up</span>
                                    </>
                                  )}
                                </button>
                              )}
                              <a
                                href={`tel:${enq.phone}`}
                                className="px-2.5 py-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-xs font-medium inline-flex items-center gap-1 transition"
                              >
                                <Phone className="w-3 h-3 text-slate-500" />
                                <span>Call</span>
                              </a>
                              <Link
                                href={`/portal/members/new?name=${encodeURIComponent(
                                  enq.name
                                )}&phone=${encodeURIComponent(enq.phone)}&plan=${encodeURIComponent(
                                  enq.preferredPlan || ""
                                )}`}
                                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold transition"
                              >
                                Convert
                              </Link>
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

        {/* Tab 4: New Members Content */}
        {activeTab === "newMembers" && (
          <div className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold text-slate-800 text-xs sm:text-sm">Recently Enrolled Members</h3>
                <p className="text-[11px] sm:text-xs text-slate-500">Newly registered members.</p>
              </div>
              <Link
                href="/portal/members/new"
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                + Register Member
              </Link>
            </div>

            {/* Mobile New Member Cards (block md:hidden) */}
            <div className="grid grid-cols-1 gap-2.5 md:hidden">
              {data.recentMembers.map((m) => (
                <div
                  key={m.id}
                  className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-2xs space-y-2"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <Link
                        href={`/portal/members/${m.id}`}
                        className="font-bold text-xs text-slate-900 hover:text-blue-600 block"
                      >
                        {m.fullName}
                      </Link>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {m.memberId} • {m.phone}
                      </span>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {m.membershipStatus}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                    <span>Plan: <strong className="font-semibold text-slate-700">{m.subscriptions[0]?.planName || "Standard Membership"}</strong></span>
                    <span>Enrolled: {formatDate(m.enrollDate)}</span>
                  </div>

                  <div className="pt-1 flex items-center justify-between">
                    <a
                      href={`https://wa.me/91${m.phone}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-slate-600 font-medium inline-flex items-center gap-1 hover:text-emerald-600"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      <span>WhatsApp</span>
                    </a>

                    <Link
                      href={`/portal/members/${m.id}`}
                      className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md text-xs font-semibold"
                    >
                      Profile →
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop New Member Table (hidden md:block) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <th className="py-2.5 px-3">Member</th>
                    <th className="py-2.5 px-3">Contact</th>
                    <th className="py-2.5 px-3">Plan</th>
                    <th className="py-2.5 px-3">Enrolled</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {data.recentMembers.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/60 transition">
                      <td className="py-3 px-3">
                        <Link
                          href={`/portal/members/${m.id}`}
                          className="font-semibold text-slate-900 hover:text-blue-600 block"
                        >
                          {m.fullName}
                        </Link>
                        <span className="text-[11px] text-slate-400">{m.memberId}</span>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600">{m.phone}</td>
                      <td className="py-3 px-3 font-medium text-slate-700">
                        {m.subscriptions[0]?.planName || "Standard Membership"}
                      </td>
                      <td className="py-3 px-3 text-slate-500">
                        {formatDate(m.enrollDate)}
                      </td>
                      <td className="py-3 px-3">
                        <span className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {m.membershipStatus}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Link
                          href={`/portal/members/${m.id}`}
                          className="text-xs font-semibold text-blue-600 hover:underline"
                        >
                          View Profile →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 5: Expiring Soon Content */}
        {activeTab === "expiring" && (
          <div className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold text-slate-800 text-xs sm:text-sm">Expiring in Next 7 Days</h3>
                <p className="text-[11px] sm:text-xs text-slate-500">Contact members for early renewal.</p>
              </div>
            </div>

            {data.expiringSoon.length === 0 ? (
              <div className="p-8 text-center bg-slate-50/50 rounded-xl border border-slate-100">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-700">No Expiring Memberships</p>
                <p className="text-[11px] text-slate-500">All active subscriptions extend beyond the next 7 days.</p>
              </div>
            ) : (
              <>
                {/* Mobile Expiring Cards (block md:hidden) */}
                <div className="grid grid-cols-1 gap-2.5 md:hidden">
                  {data.expiringSoon.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-2xs space-y-2"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <Link
                            href={`/portal/members/${item.member.id}`}
                            className="font-bold text-xs text-slate-900 hover:text-blue-600 block"
                          >
                            {item.member.fullName}
                          </Link>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {item.member.memberId} • {item.member.phone}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-rose-600 inline-flex items-center gap-1.5">
                          {renderWaIcon(item.waAlert, "Expiry Alert")}
                          <span>{formatDate(item.endDate)}</span>
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                        Current Plan: <strong className="font-semibold text-slate-700">{item.planName}</strong>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <a
                          href={`https://wa.me/91${item.member.phone}?text=Hi%20${encodeURIComponent(
                            item.member.fullName
                          )},%20your%20gym%20membership%20is%20expiring%20on%20${formatDate(
                            item.endDate
                          )}.%20Renew%20now%20to%20continue%20your%20fitness%20streak!%20💪`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 py-1.5 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-200 active:bg-slate-100"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                          <span>WhatsApp</span>
                        </a>

                        <Link
                          href={`/portal/members/${item.member.id}`}
                          className="flex-1 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold text-center shadow-xs active:bg-slate-800"
                        >
                          Renew
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Expiring Table (hidden md:block) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                        <th className="py-2.5 px-3">Member</th>
                        <th className="py-2.5 px-3">Current Plan</th>
                        <th className="py-2.5 px-3">Expiry Date</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {data.expiringSoon.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-3">
                            <Link
                              href={`/portal/members/${item.member.id}`}
                              className="font-semibold text-slate-900 hover:text-blue-600 block"
                            >
                              {item.member.fullName}
                            </Link>
                            <span className="text-[11px] text-slate-400">
                              {item.member.memberId} • {item.member.phone}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-medium text-slate-600">{item.planName}</td>
                          <td className="py-3 px-3 font-semibold text-rose-600">
                            <span className="inline-flex items-center gap-1.5">
                              <span>{formatDate(item.endDate)}</span>
                              {renderWaIcon(item.waAlert, "Expiry Alert")}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <a
                                href={`https://wa.me/91${item.member.phone}?text=Hi%20${encodeURIComponent(
                                  item.member.fullName
                                )}?text=Hi%20${encodeURIComponent(
                                  item.member.fullName
                                )},%20your%20gym%20membership%20is%20expiring%20on%20${formatDate(
                                  item.endDate
                                )}.%20Renew%20now%20to%20continue%20your%20fitness%20streak!%20💪`}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium inline-flex items-center gap-1 transition"
                              >
                                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                                <span>WhatsApp</span>
                              </a>
                              <Link
                                href={`/portal/members/${item.member.id}`}
                                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold transition"
                              >
                                Renew
                              </Link>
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

        {/* Tab 6: Expired in Past 3 Months Content */}
        {activeTab === "expired" && (
          <div className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold text-slate-800 text-xs sm:text-sm">Expired in Past 3 Months</h3>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Most recently expired memberships shown first.
                </p>
              </div>
            </div>

            {data.expiredMembers.length === 0 ? (
              <div className="p-8 text-center bg-slate-50/50 rounded-xl border border-slate-100">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-700">No Recently Expired Members</p>
                <p className="text-[11px] text-slate-500">No memberships have expired in the past 3 months.</p>
              </div>
            ) : (
              <>
                {/* Mobile Expired Cards */}
                <div className="grid grid-cols-1 gap-2.5 md:hidden">
                  {data.expiredMembers.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-2xs space-y-2"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <Link
                            href={`/portal/members/${item.member.id}`}
                            className="font-bold text-xs text-slate-900 hover:text-blue-600 block"
                          >
                            {item.member.fullName}
                          </Link>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {item.member.memberId} • {item.member.phone}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-rose-600">
                          {formatDate(item.endDate)}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                        Last Plan: <strong className="font-semibold text-slate-700">{item.planName}</strong>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <a
                          href={`https://wa.me/91${item.member.phone}?text=Hi%20${encodeURIComponent(
                            item.member.fullName
                          )},%20your%20gym%20membership%20expired%20on%20${formatDate(
                            item.endDate
                          )}.%20Renew%20today%20to%20restart%20your%20fitness%20routine!`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 py-1.5 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-200 active:bg-slate-100"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                          <span>WhatsApp</span>
                        </a>

                        <Link
                          href={`/portal/members/${item.member.id}`}
                          className="flex-1 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold text-center shadow-xs active:bg-slate-800"
                        >
                          Renew
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Expired Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                        <th className="py-2.5 px-3">Member</th>
                        <th className="py-2.5 px-3">Last Plan</th>
                        <th className="py-2.5 px-3">Expired On</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {data.expiredMembers.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/60 transition">
                          <td className="py-3 px-3">
                            <Link
                              href={`/portal/members/${item.member.id}`}
                              className="font-semibold text-slate-900 hover:text-blue-600 block"
                            >
                              {item.member.fullName}
                            </Link>
                            <span className="text-[11px] text-slate-400">
                              {item.member.memberId} • {item.member.phone}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-medium text-slate-600">{item.planName}</td>
                          <td className="py-3 px-3 font-semibold text-rose-600">
                            {formatDate(item.endDate)}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <a
                                href={`https://wa.me/91${item.member.phone}?text=Hi%20${encodeURIComponent(
                                  item.member.fullName
                                )},%20your%20gym%20membership%20expired%20on%20${formatDate(
                                  item.endDate
                                )}.%20Renew%20today%20to%20restart%20your%20fitness%20routine!`}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium inline-flex items-center gap-1 transition"
                              >
                                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                                <span>WhatsApp</span>
                              </a>
                              <Link
                                href={`/portal/members/${item.member.id}`}
                                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold transition"
                              >
                                Renew
                              </Link>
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
      </div>

      {/* Collect Payment Modal */}
      {selectedDueMember && (
        <AddPaymentModal
          isOpen={paymentModalOpen}
          onClose={() => {
            setPaymentModalOpen(false);
            setSelectedDueMember(null);
          }}
          prefillMemberId={selectedDueMember.id}
          prefillMemberName={selectedDueMember.name}
          prefillDueAmount={selectedDueMember.amount}
          prefillMembershipDue={selectedDueMember.membershipDue}
          prefillPtDue={selectedDueMember.ptDue}
          prefillPaymentType={selectedDueMember.paymentType}
          prefillSubscriptionId={selectedDueMember.subscriptionId}
          prefillPtId={selectedDueMember.ptId}
          isDueCollection={true}
          onSuccess={() => {
            router.refresh();
          }}
        />
      )}

      {/* Follow-up WhatsApp Modal */}
      {followUpModalRecipient && (
        <SendFollowUpWhatsAppModal
          isOpen={Boolean(followUpModalRecipient)}
          onClose={() => setFollowUpModalRecipient(null)}
          recipient={followUpModalRecipient}
          onSuccess={() => router.refresh()}
        />
      )}

      {/* Payment Due WhatsApp Modal */}
      {dueReminderTarget && (
        <SendPaymentDueWhatsAppModal
          isOpen={Boolean(dueReminderTarget)}
          onClose={() => setDueReminderTarget(null)}
          target={dueReminderTarget}
          onSuccess={() => router.refresh()}
        />
      )}
    </div>
  );
}
