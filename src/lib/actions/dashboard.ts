"use server";

import { prisma } from "@/lib/prisma";
import { addDays, endOfDay, subMonths } from "date-fns";
import { sanitizeWhatsAppPhone } from "@/lib/whatsapp";
import { getSessionUser } from "@/lib/auth";

export type Timeframe = "today" | "week" | "month";

/** Computes IST (UTC+05:30) day, Monday-start week, and month boundaries in UTC. */
function getISTBounds(now: Date) {
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const d = ist.getUTCDate();
  const day = ist.getUTCDay();
  const diffToMonday = day === 0 ? 6 : day - 1;

  const toUtcStart = (yr: number, mo: number, dt: number) =>
    new Date(Date.UTC(yr, mo, dt, 0, 0, 0, 0) - IST_OFFSET_MS);
  const toUtcEnd = (yr: number, mo: number, dt: number) =>
    new Date(Date.UTC(yr, mo, dt, 23, 59, 59, 999) - IST_OFFSET_MS);

  return {
    todayStart: toUtcStart(y, m, d),
    todayEnd: toUtcEnd(y, m, d),
    weekStart: toUtcStart(y, m, d - diffToMonday),
    weekEnd: toUtcEnd(y, m, d - diffToMonday + 6),
    monthStart: toUtcStart(y, m, 1),
    monthEnd: toUtcEnd(y, m + 1, 0),
  };
}

export async function getDashboardData() {
  const session = await getSessionUser();
  if (session?.username === "developer") {
    const { sandboxStore } = await import("@/lib/sandbox-store");
    return sandboxStore.getDashboardData();
  }

  const now = new Date();

  // IST Date ranges (consistent across local Windows and UTC deployment)
  const { todayStart, todayEnd, weekStart, weekEnd, monthStart, monthEnd } = getISTBounds(now);

  // Concurrently execute all dashboard queries in parallel for maximum speed
  const [
    enrolledToday,
    enrolledWeek,
    enrolledMonth,
    paymentsToday,
    paymentsWeek,
    paymentsMonth,
    enquiriesToday,
    enquiriesWeek,
    enquiriesMonth,
    subDueAgg,
    ptDueAgg,
    dueSubsList,
    duePTsList,
    pendingFollowUps,
    recentMembers,
    expiringSubs,
    expiringPTs,
    recentExpiredSubsRaw,
    allMembers,
  ] = await Promise.all([
    // 1. Enrolled Members (based on member enrollDate, not future/backdated plan startDate)
    prisma.member.count({
      where: { enrollDate: { gte: todayStart, lte: todayEnd } },
    }),
    prisma.member.count({
      where: { enrollDate: { gte: weekStart, lte: weekEnd } },
    }),
    prisma.member.count({
      where: { enrollDate: { gte: monthStart, lte: monthEnd } },
    }),

    // 2. Sales Aggregate (Payments table includes Membership, PT, and Due Clearances)
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: { paymentDate: { gte: todayStart, lte: todayEnd } },
    }),
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: { paymentDate: { gte: weekStart, lte: weekEnd } },
    }),
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: { paymentDate: { gte: monthStart, lte: monthEnd } },
    }),

    // 3. Enquiries Count
    prisma.enquiry.count({
      where: { createdAt: { gte: todayStart, lte: todayEnd } },
    }),
    prisma.enquiry.count({
      where: { createdAt: { gte: weekStart, lte: weekEnd } },
    }),
    prisma.enquiry.count({
      where: { createdAt: { gte: monthStart, lte: monthEnd } },
    }),

    // 4. Total Outstanding Due (Membership + PT)
    prisma.memberSubscription.aggregate({
      _sum: { dueAmount: true },
      where: { dueAmount: { gt: 0 } },
    }),
    prisma.memberPT.aggregate({
      _sum: { dueAmount: true },
      where: { dueAmount: { gt: 0 } },
    }),

    // Due Subscriptions & Due PTs List
    prisma.memberSubscription.findMany({
      where: { dueAmount: { gt: 0 } },
      include: {
        member: {
          select: {
            id: true,
            memberId: true,
            fullName: true,
            phone: true,
          },
        },
      },
      orderBy: { dueAmount: "desc" },
    }),
    prisma.memberPT.findMany({
      where: { dueAmount: { gt: 0 } },
      include: {
        member: {
          select: {
            id: true,
            memberId: true,
            fullName: true,
            phone: true,
          },
        },
      },
      orderBy: { dueAmount: "desc" },
    }),

    // 5. Follow-ups needed
    prisma.enquiry.findMany({
      where: {
        status: { in: ["NEW", "FOLLOW_UP"] },
        followUpDate: { lte: endOfDay(addDays(now, 1)) },
      },
      orderBy: { followUpDate: "asc" },
      take: 10,
    }),

    // 6. Recent Members
    prisma.member.findMany({
      take: 10,
      orderBy: { enrollDate: "desc" },
      include: {
        subscriptions: {
          where: { status: "ACTIVE" },
          take: 1,
          orderBy: { startDate: "desc" },
        },
        ptSubscriptions: {
          where: { status: "ACTIVE" },
          take: 1,
          orderBy: { startDate: "desc" },
        },
      },
    }),

    // 7. Expiring Soon (Next 7 days for both Membership and PT)
    prisma.memberSubscription.findMany({
      where: {
        status: "ACTIVE",
        endDate: { gte: todayStart, lte: addDays(now, 7) },
      },
      include: {
        member: {
          select: {
            id: true,
            memberId: true,
            fullName: true,
            phone: true,
          },
        },
      },
      orderBy: { endDate: "asc" },
    }),
    prisma.memberPT.findMany({
      where: {
        status: "ACTIVE",
        endDate: { gte: todayStart, lte: addDays(now, 7) },
      },
      include: {
        member: {
          select: {
            id: true,
            memberId: true,
            fullName: true,
            phone: true,
          },
        },
      },
      orderBy: { endDate: "asc" },
    }),

    // 7B. Expired in Past 3 Months (latest expired first)
    prisma.memberSubscription.findMany({
      where: {
        status: { in: ["ACTIVE", "EXPIRED"] },
        endDate: { gte: subMonths(todayStart, 3), lt: todayStart },
      },
      include: {
        member: {
          select: {
            id: true,
            memberId: true,
            fullName: true,
            phone: true,
            subscriptions: {
              where: { status: { in: ["ACTIVE", "EXPIRED"] } },
              orderBy: { endDate: "desc" },
              take: 1,
              select: { id: true, endDate: true },
            },
          },
        },
      },
      orderBy: { endDate: "desc" },
    }),

    // 8. Birthday & Anniversary Candidates
    prisma.member.findMany({
      where: {
        OR: [{ dob: { not: null } }, { anniversaryDate: { not: null } }],
      },
      select: {
        id: true,
        memberId: true,
        fullName: true,
        phone: true,
        dob: true,
        anniversaryDate: true,
        spouseName: true,
      },
    }),
  ]);

  // Calculate upcoming birthdays & anniversaries within 7 days
  const upcomingEvents: Array<{
    id: string;
    memberId: string;
    fullName: string;
    phone: string;
    type: "Birthday" | "Anniversary";
    date: Date;
    isToday: boolean;
    daysUntil: number;
    detail?: string;
  }> = [];

  const currentYear = now.getFullYear();
  const todayNormalized = new Date(currentYear, now.getMonth(), now.getDate()).getTime();

  allMembers.forEach((m) => {
    if (m.dob) {
      const bday = new Date(m.dob);
      const bdayThisYear = new Date(currentYear, bday.getMonth(), bday.getDate());
      let diffDays = Math.ceil((bdayThisYear.getTime() - todayNormalized) / (1000 * 60 * 60 * 24));
      if (diffDays >= 0 && diffDays <= 7) {
        upcomingEvents.push({
          id: `${m.id}-bday`,
          memberId: m.memberId,
          fullName: m.fullName,
          phone: m.phone,
          type: "Birthday",
          date: bdayThisYear,
          isToday: diffDays === 0,
          daysUntil: diffDays,
          detail: `Turning ${currentYear - bday.getFullYear()} yrs`,
        });
      }
    }

    if (m.anniversaryDate) {
      const anni = new Date(m.anniversaryDate);
      const anniThisYear = new Date(currentYear, anni.getMonth(), anni.getDate());
      let diffDays = Math.ceil((anniThisYear.getTime() - todayNormalized) / (1000 * 60 * 60 * 24));
      if (diffDays >= 0 && diffDays <= 7) {
        upcomingEvents.push({
          id: `${m.id}-anni`,
          memberId: m.memberId,
          fullName: m.fullName,
          phone: m.phone,
          type: "Anniversary",
          date: anniThisYear,
          isToday: diffDays === 0,
          daysUntil: diffDays,
          detail: m.spouseName ? `with ${m.spouseName}` : undefined,
        });
      }
    }
  });

  upcomingEvents.sort((a, b) => a.daysUntil - b.daysUntil);

  // Combine Due Subscriptions and Due PTs
  const combinedDueItems = [
    ...dueSubsList.map((s) => ({
      id: s.id,
      planName: s.planName,
      totalAmount: s.totalAmount,
      dueAmount: s.dueAmount,
      startDate: s.startDate,
      endDate: s.endDate,
      member: s.member,
      type: "MEMBERSHIP" as const,
    })),
    ...duePTsList.map((pt) => ({
      id: pt.id,
      planName: `PT: ${pt.planName} (${pt.trainerName || "Trainer"})`,
      totalAmount: pt.totalAmount,
      dueAmount: pt.dueAmount,
      startDate: pt.startDate,
      endDate: pt.endDate,
      member: pt.member,
      type: "PT" as const,
    })),
  ].sort((a, b) => b.dueAmount - a.dueAmount);

  // Combine Expiring Soon (Membership + PT)
  const combinedExpiringSoon = [
    ...expiringSubs.map((s) => ({
      id: s.id,
      planName: s.planName,
      endDate: s.endDate,
      member: s.member,
      type: "MEMBERSHIP" as const,
    })),
    ...expiringPTs.map((pt) => ({
      id: pt.id,
      planName: `PT: ${pt.planName} (${pt.trainerName || "Trainer"})`,
      endDate: pt.endDate,
      member: pt.member,
      type: "PT" as const,
    })),
  ].sort((a, b) => new Date(a.endDate).getTime() - new Date(b.endDate).getTime());

  const seenExpiredMemberIds = new Set<string>();
  const expiredMembers = recentExpiredSubsRaw
    .filter((s) => {
      if (!s.member || seenExpiredMemberIds.has(s.member.id)) return false;
      const latestSub = s.member.subscriptions?.[0];
      if (!latestSub || latestSub.id !== s.id) return false;
      if (new Date(latestSub.endDate) >= todayStart) return false;
      seenExpiredMemberIds.add(s.member.id);
      return true;
    })
    .map((s) => ({
      id: s.id,
      planName: s.planName,
      endDate: s.endDate,
      member: {
        id: s.member.id,
        memberId: s.member.memberId,
        fullName: s.member.fullName,
        phone: s.member.phone,
      },
    }));

  const totalOutstandingDue = (subDueAgg._sum.dueAmount || 0) + (ptDueAgg._sum.dueAmount || 0);

  return {
    metrics: {
      sold: {
        today: enrolledToday,
        week: enrolledWeek,
        month: enrolledMonth,
      },
      sales: {
        today: paymentsToday._sum.amount || 0,
        week: paymentsWeek._sum.amount || 0,
        month: paymentsMonth._sum.amount || 0,
      },
      enquiries: {
        today: enquiriesToday,
        week: enquiriesWeek,
        month: enquiriesMonth,
      },
      totalDue: totalOutstandingDue,
    },
    dueSubscriptions: combinedDueItems,
    pendingFollowUps: await (async () => {
      const followupEnquiryIds = pendingFollowUps.map((e) => e.id);
      const scheduledMsgs = await prisma.scheduledWhatsAppMessage.findMany({
        where: {
          templateName: "customer_followup_update",
          status: { in: ["PENDING", "SENT"] },
          OR: [
            { enquiryId: { in: followupEnquiryIds } },
            { recipientPhone: { in: pendingFollowUps.map((e) => sanitizeWhatsAppPhone(e.phone)).filter(Boolean) as string[] } },
          ],
        },
        orderBy: { createdAt: "desc" },
      });

      return pendingFollowUps.map((enq) => {
        const sanitized = sanitizeWhatsAppPhone(enq.phone);
        const pendingMatch = scheduledMsgs.find(
          (m) => m.status === "PENDING" && (m.enquiryId === enq.id || (sanitized && m.recipientPhone === sanitized))
        );
        const sentMatch = scheduledMsgs.find(
          (m) => m.status === "SENT" && (m.enquiryId === enq.id || (sanitized && m.recipientPhone === sanitized))
        );
        const match = pendingMatch || sentMatch;

        return {
          ...enq,
          scheduledWhatsApp: match
            ? {
                id: match.id,
                status: match.status,
                scheduledFor: match.scheduledFor.toISOString(),
                sentAt: match.sentAt ? match.sentAt.toISOString() : null,
                sentBy: match.sentBy,
              }
            : null,
        };
      });
    })(),
    recentMembers,
    expiringSoon: combinedExpiringSoon,
    expiredMembers,
    upcomingEvents,
  };
}
