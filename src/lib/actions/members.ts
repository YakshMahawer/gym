"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { extractNumericId, normalizeMemberId } from "@/lib/utils";
import { getNextSequentialReceiptNo } from "@/lib/actions/payments";
import { PaymentMethod, MembershipStatus } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";

export interface CreateMemberInput {
  memberId?: string;
  firstName: string;
  lastName?: string;
  email?: string;
  phone: string;
  gender?: string;
  dob?: string;
  address?: string;
  enrollDate?: string;
  representative?: string;
  referredBy?: string;
  // Additional Info
  isMarried?: boolean;
  spouseName?: string;
  spouseBirthDate?: string;
  anniversaryDate?: string;
  occupation?: string;
  designation?: string;
  source?: string;
  phoneOffice?: string;
  phoneResidence?: string;
  programme?: string;
  notes?: string;
  // Medical questionnaire
  qFaintOrDizzy?: boolean;
  qChestPain?: boolean;
  qRecentChestPain?: boolean;
  qBloodPressureHeart?: boolean;
  qDiabetes?: boolean;
  qJointBoneProblem?: boolean;
  qPregnant?: boolean;
  qOver65?: boolean;
  qOtherHealthIssues?: string;
  // Initial Membership & Payment
  planId?: string;
  planName?: string;
  startDate?: string;
  endDate?: string;
  totalAmount?: number;
  paidAmount?: number;
  paymentMethod?: PaymentMethod;
  paymentNotes?: string;
  receiptNo?: string;
}

// Get the next natural sequential 4-digit Member ID (e.g. 1001, 1002...)
export async function getNextMemberId(): Promise<string> {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.getNextMemberId();
    }

    const allMembers = await prisma.member.findMany({
      select: { memberId: true },
    });

    let maxNum = 1000;
    for (const m of allMembers) {
      const num = extractNumericId(m.memberId);
      if (num !== null && num > maxNum) {
        maxNum = num;
      }
    }

    return `${maxNum + 1}`;
  } catch (error) {
    console.error("Failed to calculate next member ID:", error);
    return "1001";
  }
}

type CompactSubTuple = [string, string, string, string, number, string];
type CompactPtTuple = [string, string, string, string, number, string];
type CompactMemberTuple = [
  string, // id
  string, // memberId
  string, // fullName
  string, // phone
  string, // email
  string, // gender
  string, // enrollDate ISO
  string, // representative
  string, // membershipStatus
  CompactSubTuple | 0,
  CompactPtTuple | 0,
];

interface RawMemberDirectoryRow {
  id: string;
  memberId: string;
  fullName: string;
  email: string | null;
  phone: string;
  gender: string | null;
  enrollDate: Date;
  representative: string | null;
  membershipStatus: string;
  subId: string | null;
  subPlanName: string | null;
  subStartDate: Date | null;
  subEndDate: Date | null;
  subDueAmount: number | null;
  subStatus: string | null;
  ptId: string | null;
  ptPlanName: string | null;
  ptTrainerName: string | null;
  ptEndDate: Date | null;
  ptDueAmount: number | null;
  ptStatus: string | null;
}

/** Fetches the full member directory in a single indexed LATERAL query as compact tuples (<1 MB) for Next.js Data Cache. */
const getCachedMembersTuples = unstable_cache(
  async (): Promise<CompactMemberTuple[]> => {
    const rows = await prisma.$queryRaw<RawMemberDirectoryRow[]>`
      SELECT
        m."id", m."memberId", m."fullName", m."email", m."phone", m."gender",
        m."enrollDate", m."representative", m."membershipStatus",
        s."id" AS "subId", s."planName" AS "subPlanName", s."startDate" AS "subStartDate",
        s."endDate" AS "subEndDate", s."dueAmount" AS "subDueAmount", s."status" AS "subStatus",
        pt."id" AS "ptId", pt."planName" AS "ptPlanName", pt."trainerName" AS "ptTrainerName",
        pt."endDate" AS "ptEndDate", pt."dueAmount" AS "ptDueAmount", pt."status" AS "ptStatus"
      FROM "Member" m
      LEFT JOIN LATERAL (
        SELECT "id", "planName", "startDate", "endDate", "dueAmount", "status"
        FROM "MemberSubscription"
        WHERE "memberId" = m."id"
        ORDER BY "createdAt" DESC
        LIMIT 1
      ) s ON true
      LEFT JOIN LATERAL (
        SELECT "id", "planName", "trainerName", "endDate", "dueAmount", "status"
        FROM "MemberPT"
        WHERE "memberId" = m."id"
        ORDER BY "createdAt" DESC
        LIMIT 1
      ) pt ON true
    `;

    rows.sort((a, b) => (extractNumericId(b.memberId) || 0) - (extractNumericId(a.memberId) || 0));

    return rows.map((r) => [
      r.id,
      r.memberId,
      r.fullName,
      r.phone,
      r.email || "",
      r.gender || "",
      r.enrollDate ? new Date(r.enrollDate).toISOString() : "",
      r.representative || "",
      r.membershipStatus,
      r.subId
        ? [
            r.subId,
            r.subPlanName || "",
            r.subStartDate ? new Date(r.subStartDate).toISOString() : "",
            r.subEndDate ? new Date(r.subEndDate).toISOString() : "",
            r.subDueAmount || 0,
            r.subStatus || "ACTIVE",
          ]
        : 0,
      r.ptId
        ? [
            r.ptId,
            r.ptPlanName || "",
            r.ptTrainerName || "",
            r.ptEndDate ? new Date(r.ptEndDate).toISOString() : "",
            r.ptDueAmount || 0,
            r.ptStatus || "ACTIVE",
          ]
        : 0,
    ]);
  },
  ["members-directory-v1"],
  { tags: ["members"], revalidate: 300 }
);

function expandMemberTuples(tuples: CompactMemberTuple[]) {
  return tuples.map((t) => ({
    id: t[0],
    memberId: t[1],
    fullName: t[2],
    phone: t[3],
    email: t[4] || null,
    gender: t[5] || null,
    enrollDate: t[6],
    representative: t[7] || null,
    membershipStatus: t[8],
    subscriptions: t[9]
      ? [
          {
            id: t[9][0],
            planName: t[9][1],
            startDate: t[9][2],
            endDate: t[9][3],
            dueAmount: t[9][4],
            status: t[9][5],
          },
        ]
      : [],
    ptSubscriptions: t[10]
      ? [
          {
            id: t[10][0],
            planName: t[10][1],
            trainerName: t[10][2] || null,
            endDate: t[10][3],
            dueAmount: t[10][4],
            status: t[10][5],
          },
        ]
      : [],
  }));
}

export async function getMembers(filters?: {
  search?: string;
  status?: string;
  ptStatus?: string;
  hasDue?: boolean;
}) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.getMembers(filters);
    }

    const hasFilters = Boolean(
      filters?.search ||
        (filters?.status && filters.status !== "ALL") ||
        (filters?.ptStatus && filters.ptStatus !== "ALL") ||
        filters?.hasDue
    );

    if (!hasFilters) {
      const tuples = await getCachedMembersTuples();
      return expandMemberTuples(tuples) as any;
    }

    const now = new Date();
    const whereClause: any = {};

    if (filters?.search) {
      whereClause.OR = [
        { fullName: { contains: filters.search, mode: "insensitive" } },
        { phone: { contains: filters.search, mode: "insensitive" } },
        { memberId: { contains: filters.search, mode: "insensitive" } },
        { email: { contains: filters.search, mode: "insensitive" } },
      ];
    }

    if (filters?.status && filters.status !== "ALL") {
      if (filters.status === "ACTIVE") {
        whereClause.subscriptions = {
          some: {
            status: "ACTIVE",
            endDate: { gte: now },
          },
        };
      } else if (filters.status === "EXPIRED") {
        whereClause.OR = [
          { membershipStatus: "EXPIRED" },
          {
            subscriptions: {
              some: {
                endDate: { lt: now },
              },
              none: {
                status: "ACTIVE",
                endDate: { gte: now },
              },
            },
          },
        ];
      } else if (filters.status === "INACTIVE") {
        whereClause.OR = [
          { membershipStatus: "INACTIVE" },
          { subscriptions: { none: {} } },
        ];
      } else {
        whereClause.membershipStatus = filters.status as MembershipStatus;
      }
    }

    if (filters?.ptStatus && filters.ptStatus !== "ALL") {
      if (filters.ptStatus === "ACTIVE_PT") {
        whereClause.ptSubscriptions = {
          some: {
            status: "ACTIVE",
            endDate: { gte: now },
          },
        };
      } else if (filters.ptStatus === "EXPIRED_PT") {
        whereClause.ptSubscriptions = {
          some: {
            OR: [
              { status: "EXPIRED" },
              { endDate: { lt: now } },
            ],
          },
        };
      } else if (filters.ptStatus === "NO_PT") {
        whereClause.ptSubscriptions = {
          none: {},
        };
      }
    }

    if (filters?.hasDue) {
      whereClause.OR = [
        { subscriptions: { some: { dueAmount: { gt: 0 } } } },
        { ptSubscriptions: { some: { dueAmount: { gt: 0 } } } },
      ];
    }

    const members = await prisma.member.findMany({
      where: whereClause,
      select: {
        id: true,
        memberId: true,
        fullName: true,
        email: true,
        phone: true,
        gender: true,
        enrollDate: true,
        representative: true,
        membershipStatus: true,
        subscriptions: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            planName: true,
            startDate: true,
            endDate: true,
            dueAmount: true,
            status: true,
          },
        },
        ptSubscriptions: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            planName: true,
            trainerName: true,
            endDate: true,
            dueAmount: true,
            status: true,
          },
        },
      },
    });

    // Always sort based on ID highest to lowest (descending order)
    members.sort((a, b) => {
      const numA = extractNumericId(a.memberId) || 0;
      const numB = extractNumericId(b.memberId) || 0;
      return numB - numA;
    });

    return members as any;
  } catch (error) {
    console.error("Failed to fetch members:", error);
    return [];
  }
}

export async function getMembersLookup() {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.getMembersLookup();
    }

    const members = await prisma.member.findMany({
      select: {
        id: true,
        memberId: true,
        fullName: true,
        phone: true,
      },
    });

    // Normalize IDs and sort highest to lowest
    for (const m of members) {
      if (m.memberId.includes("GYM-") || m.memberId.includes("gym-")) {
        m.memberId = normalizeMemberId(m.memberId);
      }
    }

    members.sort((a, b) => {
      const numA = extractNumericId(a.memberId) || 0;
      const numB = extractNumericId(b.memberId) || 0;
      return numB - numA;
    });

    return members;
  } catch (error) {
    console.error("Failed to fetch members lookup:", error);
    return [];
  }
}

export async function getMemberById(id: string) {
  try {
    if (!id) return null;
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.getMemberById(id);
    }

    const decodedId = decodeURIComponent(id).trim();
    const normalized = normalizeMemberId(decodedId);

    // Fast path: if cuid format (starts with 'c' and length >= 25), look up directly by primary key
    const isCuid = decodedId.startsWith("c") && decodedId.length >= 25;
    const whereClause: any = isCuid
      ? { id: decodedId }
      : {
          OR: [
            { id: decodedId },
            { memberId: decodedId },
            { memberId: normalized },
          ],
        };

    const member = await prisma.member.findFirst({
      where: whereClause,
      include: {
        subscriptions: {
          orderBy: { createdAt: "desc" },
        },
        ptSubscriptions: {
          orderBy: { createdAt: "desc" },
        },
        payments: {
          orderBy: { paymentDate: "desc" },
          include: {
            subscription: true,
            ptSubscription: true,
          },
        },
      },
    });

    if (!member) {
      return null;
    }

    if (member.memberId.includes("GYM-") || member.memberId.includes("gym-")) {
      member.memberId = normalizeMemberId(member.memberId);
    }

    // Fetch latest WhatsApp message logs & pending schedules for subtle UI status indicators
    const [waLogs, waScheduled] = await Promise.all([
      prisma.whatsAppMessageLog.findMany({
        where: { memberId: member.id },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.scheduledWhatsAppMessage.findMany({
        where: { memberId: member.id, status: { in: ["PENDING", "FAILED"] } },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    const activeSub = member.subscriptions?.[0] || null;
    const cycleStartMs = activeSub
      ? Math.min(new Date(activeSub.createdAt).getTime(), new Date(activeSub.startDate).getTime())
      : Date.now() - 30 * 24 * 60 * 60 * 1000;

    const currentYearIst = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
    }).format(new Date());

    const getYearIst = (d: Date) =>
      new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", year: "numeric" }).format(d);

    const pickLogStatus = (templates: string[], sinceMs: number) => {
      const relevant = waLogs.filter(
        (l) => templates.includes(l.templateName) && new Date(l.createdAt).getTime() >= sinceMs
      );
      const successLog = relevant.find((l) => l.status === "SUCCESS");
      if (successLog) {
        return {
          state: "SENT" as const,
          at: successLog.createdAt.toISOString(),
          triggerType: successLog.triggerType,
        };
      }
      const failedLog = relevant.find((l) => l.status === "FAILED");
      if (failedLog) {
        return {
          state: "FAILED" as const,
          at: failedLog.createdAt.toISOString(),
          triggerType: failedLog.triggerType,
          error: failedLog.response || undefined,
        };
      }
      return null;
    };

    const expiryStatus = activeSub ? pickLogStatus(["expiry_message", "today_expiry"], cycleStartMs) : null;

    let extensionStatus: {
      state: "SENT" | "SCHEDULED" | "FAILED";
      at: string;
      triggerType?: string;
      error?: string;
    } | null = activeSub ? pickLogStatus(["membership_extension_reminder"], cycleStartMs) : null;

    if (!extensionStatus && activeSub) {
      const pendingExt = waScheduled.find(
        (s) =>
          s.templateName === "membership_extension_reminder" &&
          s.status === "PENDING" &&
          (!s.subscriptionId || s.subscriptionId === activeSub.id)
      );
      if (pendingExt) {
        extensionStatus = {
          state: "SCHEDULED",
          at: pendingExt.scheduledFor.toISOString(),
        };
      }
    }

    const totalMemberDue =
      (member.subscriptions || []).reduce((acc, s) => acc + (s.dueAmount || 0), 0) +
      (member.ptSubscriptions || []).reduce((acc, pt) => acc + (pt.dueAmount || 0), 0);

    let dueStatus: {
      state: "SENT" | "SCHEDULED" | "FAILED";
      at: string;
      triggerType?: string;
      error?: string;
    } | null = null;

    if (totalMemberDue > 0) {
      const pendingDue = waScheduled.find(
        (s) => s.templateName === "payment_dues" && s.status === "PENDING"
      );
      if (pendingDue) {
        dueStatus = {
          state: "SCHEDULED",
          at: pendingDue.scheduledFor.toISOString(),
        };
      } else {
        dueStatus = pickLogStatus(["payment_dues"], Date.now() - 30 * 24 * 60 * 60 * 1000);
      }
    }

    const bdayLog = waLogs.find(
      (l) =>
        l.templateName === "birthday_wish" &&
        l.status === "SUCCESS" &&
        getYearIst(new Date(l.createdAt)) === currentYearIst
    );
    const anniLog = waLogs.find(
      (l) =>
        l.templateName === "anniversary_wish" &&
        l.status === "SUCCESS" &&
        getYearIst(new Date(l.createdAt)) === currentYearIst
    );

    return {
      ...member,
      waStatus: {
        expiry: expiryStatus,
        extension: extensionStatus,
        due: dueStatus,
        birthday: bdayLog ? { state: "SENT" as const, at: bdayLog.createdAt.toISOString() } : null,
        anniversary: anniLog ? { state: "SENT" as const, at: anniLog.createdAt.toISOString() } : null,
      },
    };
  } catch (error) {
    console.error("Failed to fetch member by id:", error);
    return null;
  }
}

export async function createMember(input: CreateMemberInput) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.createMember(input);
    }

    let desiredId = input.memberId?.trim();
    if (!desiredId) {
      desiredId = await getNextMemberId();
    } else {
      desiredId = normalizeMemberId(desiredId);
      // Validate uniqueness
      const existing = await prisma.member.findUnique({
        where: { memberId: desiredId },
      });
      if (existing) {
        return {
          success: false,
          error: `Member ID "${desiredId}" is already taken by ${existing.fullName}. Please choose a unique ID.`,
        };
      }
    }

    const finalMemberId = desiredId;

    const fullName = `${input.firstName.trim()} ${input.lastName ? input.lastName.trim() : ""}`.trim();

    const member = await prisma.member.create({
      data: {
        memberId: finalMemberId,
        firstName: input.firstName.trim(),
        lastName: input.lastName?.trim() || null,
        fullName,
        email: input.email?.trim() || null,
        phone: input.phone.trim(),
        gender: input.gender || "Male",
        dob: input.dob ? new Date(input.dob) : null,
        address: input.address || null,
        enrollDate: input.enrollDate ? new Date(input.enrollDate) : new Date(),
        representative: input.representative || null,
        referredBy: input.referredBy || null,
        isMarried: Boolean(input.isMarried),
        spouseName: input.spouseName || null,
        spouseBirthDate: input.spouseBirthDate ? new Date(input.spouseBirthDate) : null,
        anniversaryDate: input.anniversaryDate ? new Date(input.anniversaryDate) : null,
        occupation: input.occupation || null,
        designation: input.designation || null,
        source: input.source || "Walk-in",
        phoneOffice: input.phoneOffice || null,
        phoneResidence: input.phoneResidence || null,
        programme: input.programme || "General Fitness",
        notes: input.notes || null,
        // Questionnaire
        qFaintOrDizzy: Boolean(input.qFaintOrDizzy),
        qChestPain: Boolean(input.qChestPain),
        qRecentChestPain: Boolean(input.qRecentChestPain),
        qBloodPressureHeart: Boolean(input.qBloodPressureHeart),
        qDiabetes: Boolean(input.qDiabetes),
        qJointBoneProblem: Boolean(input.qJointBoneProblem),
        qPregnant: Boolean(input.qPregnant),
        qOver65: Boolean(input.qOver65),
        qOtherHealthIssues: input.qOtherHealthIssues || null,
        membershipStatus: Boolean(input.planName && input.planName.trim() && input.totalAmount && Number(input.totalAmount) > 0)
          ? "ACTIVE"
          : "INACTIVE",
      },
    });

    // Create initial subscription and payment ONLY IF plan is selected and filled
    const hasValidPlan = Boolean(input.planName && input.planName.trim() && input.totalAmount && Number(input.totalAmount) > 0);
    if (hasValidPlan) {
      const totalAmount = Number(input.totalAmount);
      const paidAmount = Number(input.paidAmount || 0);
      const dueAmount = Math.max(0, totalAmount - paidAmount);
      const startDate = input.startDate ? new Date(input.startDate) : new Date();
      const endDate = input.endDate ? new Date(input.endDate) : new Date(startDate.getTime() + 30 * 24 * 60 * 60 * 1000);

      const subscription = await prisma.memberSubscription.create({
        data: {
          memberId: member.id,
          planId: input.planId || null,
          planName: input.planName!,
          startDate,
          endDate,
          totalAmount,
          paidAmount,
          dueAmount,
          status: "ACTIVE",
        },
      });

      const { scheduleAutoMembershipExtensionOffer } = await import("@/lib/actions/whatsapp-automation");
      await scheduleAutoMembershipExtensionOffer({
        memberId: member.id,
        subscriptionId: subscription.id,
        planId: input.planId || null,
        planName: input.planName!,
        startDate,
        endDate,
      });

      if (paidAmount > 0) {
        const receiptNo = input.receiptNo?.trim() || (await getNextSequentialReceiptNo(new Date()));
        await prisma.payment.create({
          data: {
            receiptNo,
            memberId: member.id,
            subscriptionId: subscription.id,
            amount: paidAmount,
            paymentDate: new Date(),
            paymentMethod: input.paymentMethod || "UPI",
            paymentType: "MEMBERSHIP_FEE",
            notes: input.paymentNotes || "Initial enrollment payment",
          },
        });
      }
    }

    // Auto-update any matching prospective enquiry with the same phone to CONVERTED
    try {
      const cleanPhone = input.phone.trim();
      await prisma.enquiry.updateMany({
        where: {
          phone: { equals: cleanPhone },
          status: { not: "CONVERTED" },
        },
        data: {
          status: "CONVERTED",
        },
      });
      revalidatePath("/portal/enquiries");
    } catch (enqErr) {
      console.warn("Auto-convert enquiry warning:", enqErr);
    }

    // Audit Log & Owner Alert
    const sessionUser = await getSessionUser();
    if (sessionUser && sessionUser.role !== "SUPERUSER") {
      const { recordAuditLog } = await import("@/lib/audit");
      await recordAuditLog({
        username: sessionUser.username,
        role: sessionUser.role,
        userId: sessionUser.id,
        action: "MEMBER_CREATED",
        category: "MEMBER",
        title: `New Member Registered: ${fullName}`,
        details: `${sessionUser.name} registered ${fullName} (ID #${finalMemberId}, Phone: ${input.phone.trim()}${input.planName ? `, Plan: ${input.planName}` : ""})`,
        metadata: { memberId: member.id, customMemberId: finalMemberId, fullName },
      });
    }

    revalidateTag("members");
    revalidatePath("/portal/members");
    revalidatePath("/portal/payments");
    revalidatePath("/portal/reports");
    revalidatePath("/portal");
    return { success: true, member };
  } catch (error: any) {
    console.error("Create member error:", error);
    return { success: false, error: error.message || "Failed to create member" };
  }
}

export async function updateMember(id: string, input: Partial<CreateMemberInput>) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.updateMember(id, input);
    }

    if (!session) {
      return { success: false, error: "Unauthorized." };
    }

    let finalMemberId: string | undefined = undefined;
    if (input.memberId) {
      const desiredId = normalizeMemberId(input.memberId.trim());
      const existing = await prisma.member.findFirst({
        where: {
          memberId: desiredId,
          id: { not: id },
        },
      });
      if (existing) {
        return {
          success: false,
          error: `Member ID "${desiredId}" is already taken by ${existing.fullName}. Please choose a unique ID.`,
        };
      }
      finalMemberId = desiredId;
    }

    const fullName = input.firstName
      ? `${input.firstName.trim()} ${input.lastName ? input.lastName.trim() : ""}`.trim()
      : undefined;

    const updateData: any = {
      ...(finalMemberId && { memberId: finalMemberId }),
      ...(input.firstName && { firstName: input.firstName.trim() }),
      ...(input.lastName !== undefined && { lastName: input.lastName?.trim() || null }),
      ...(fullName && { fullName }),
      ...(input.email !== undefined && { email: input.email?.trim() || null }),
      ...(input.phone && { phone: input.phone.trim() }),
      ...(input.gender && { gender: input.gender }),
      ...(input.dob !== undefined && { dob: input.dob ? new Date(input.dob) : null }),
      ...(input.address !== undefined && { address: input.address || null }),
      ...(input.representative !== undefined && { representative: input.representative || null }),
      ...(input.referredBy !== undefined && { referredBy: input.referredBy || null }),
      ...(input.isMarried !== undefined && { isMarried: Boolean(input.isMarried) }),
      ...(input.spouseName !== undefined && { spouseName: input.spouseName || null }),
      ...(input.spouseBirthDate !== undefined && {
        spouseBirthDate: input.spouseBirthDate ? new Date(input.spouseBirthDate) : null,
      }),
      ...(input.anniversaryDate !== undefined && {
        anniversaryDate: input.anniversaryDate ? new Date(input.anniversaryDate) : null,
      }),
      ...(input.occupation !== undefined && { occupation: input.occupation || null }),
      ...(input.designation !== undefined && { designation: input.designation || null }),
      ...(input.source !== undefined && { source: input.source || null }),
      ...(input.phoneOffice !== undefined && { phoneOffice: input.phoneOffice || null }),
      ...(input.phoneResidence !== undefined && { phoneResidence: input.phoneResidence || null }),
      ...(input.programme !== undefined && { programme: input.programme || null }),
      ...(input.notes !== undefined && { notes: input.notes || null }),
      ...(input.qFaintOrDizzy !== undefined && { qFaintOrDizzy: Boolean(input.qFaintOrDizzy) }),
      ...(input.qChestPain !== undefined && { qChestPain: Boolean(input.qChestPain) }),
      ...(input.qRecentChestPain !== undefined && { qRecentChestPain: Boolean(input.qRecentChestPain) }),
      ...(input.qBloodPressureHeart !== undefined && {
        qBloodPressureHeart: Boolean(input.qBloodPressureHeart),
      }),
      ...(input.qDiabetes !== undefined && { qDiabetes: Boolean(input.qDiabetes) }),
      ...(input.qJointBoneProblem !== undefined && { qJointBoneProblem: Boolean(input.qJointBoneProblem) }),
      ...(input.qPregnant !== undefined && { qPregnant: Boolean(input.qPregnant) }),
      ...(input.qOver65 !== undefined && { qOver65: Boolean(input.qOver65) }),
      ...(input.qOtherHealthIssues !== undefined && {
        qOtherHealthIssues: input.qOtherHealthIssues || null,
      }),
    };

    const updated = await prisma.member.update({
      where: { id },
      data: updateData,
    });

    // Audit Log & Owner Alert: Profile Details Changed
    if (session && session.role !== "SUPERUSER") {
      const { recordAuditLog } = await import("@/lib/audit");
      await recordAuditLog({
        username: session.username,
        role: session.role,
        userId: session.id,
        action: "PROFILE_DETAILS_UPDATED",
        category: "PROFILE_CHANGED",
        title: `Profile Details Changed: ${updated.fullName}`,
        details: `${session.name} updated profile details for ${updated.fullName} (ID #${updated.memberId})`,
        metadata: { memberId: updated.id, customMemberId: updated.memberId },
      });
    }

    revalidatePath(`/portal/members/${id}`);
    revalidateTag("members");
    revalidatePath("/portal/members");
    revalidatePath("/portal/payments");
    revalidatePath("/portal/reports");
    revalidatePath("/portal");
    return { success: true, member: updated };
  } catch (error: any) {
    console.error("Update member error:", error);
    return { success: false, error: error.message || "Failed to update member" };
  }
}

export async function deleteMember(id: string) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.deleteMember(id);
    }

    if (!session) {
      return { success: false, error: "Unauthorized." };
    }

    const target = await prisma.member.findUnique({
      where: { id },
      select: { fullName: true, memberId: true },
    });

    await prisma.member.delete({
      where: { id },
    });

    // Audit Log & Owner Alert
    if (session && session.role !== "SUPERUSER") {
      const { recordAuditLog } = await import("@/lib/audit");
      await recordAuditLog({
        username: session.username,
        role: session.role,
        userId: session.id,
        action: "MEMBER_DELETED",
        category: "MEMBER",
        title: `Member Deleted: ${target?.fullName || "Member"}`,
        details: `${session.name} deleted member profile ${target?.fullName || ""} (ID #${target?.memberId || id})`,
        metadata: { memberId: id, customMemberId: target?.memberId },
      });
    }

    revalidateTag("members");
    revalidatePath("/portal/members");
    revalidatePath("/portal/payments");
    revalidatePath("/portal/reports");
    revalidatePath("/portal");
    return { success: true };
  } catch (error: any) {
    console.error("Delete member error:", error);
    return { success: false, error: error.message || "Failed to delete member" };
  }
}

export async function renewSubscription(data: {
  memberId: string;
  planId?: string;
  planName: string;
  startDate: string;
  endDate: string;
  totalAmount: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  receiptNo?: string;
  notes?: string;
}) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.renewSubscription(data);
    }

    const total = Number(data.totalAmount);
    const paid = Number(data.paidAmount);
    const due = Math.max(0, total - paid);

    const subscription = await prisma.memberSubscription.create({
      data: {
        memberId: data.memberId,
        planId: data.planId || null,
        planName: data.planName,
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        totalAmount: total,
        paidAmount: paid,
        dueAmount: due,
        status: "ACTIVE",
      },
    });

    const { scheduleAutoMembershipExtensionOffer } = await import("@/lib/actions/whatsapp-automation");
    await scheduleAutoMembershipExtensionOffer({
      memberId: data.memberId,
      subscriptionId: subscription.id,
      planId: data.planId || null,
      planName: data.planName,
      startDate: subscription.startDate,
      endDate: subscription.endDate,
    });

    await prisma.member.update({
      where: { id: data.memberId },
      data: { membershipStatus: "ACTIVE" },
    });

    if (paid > 0) {
      const receiptNo = (data as any).receiptNo?.trim() || (await getNextSequentialReceiptNo(new Date()));
      await prisma.payment.create({
        data: {
          receiptNo,
          memberId: data.memberId,
          subscriptionId: subscription.id,
          amount: paid,
          paymentDate: new Date(),
          paymentMethod: data.paymentMethod || "UPI",
          paymentType: "MEMBERSHIP_FEE",
          notes: data.notes || "Subscription renewal payment",
        },
      });
    }

    // Audit Log & Owner Alert: Gym Membership Dates Changed
    if (session && session.role !== "SUPERUSER") {
      const member = await prisma.member.findUnique({
        where: { id: data.memberId },
        select: { fullName: true, memberId: true },
      });
      const sDateStr = new Date(data.startDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
      const eDateStr = new Date(data.endDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
      const { recordAuditLog } = await import("@/lib/audit");
      await recordAuditLog({
        username: session.username,
        role: session.role,
        userId: session.id,
        action: "MEMBERSHIP_DATES_CHANGED",
        category: "MEMBERSHIP_DATES_CHANGED",
        title: `Gym Membership Dates Changed: ${member?.fullName || "Member"}`,
        details: `${session.name} updated membership dates for ${member?.fullName || "Member"} (${data.planName}: ${sDateStr} to ${eDateStr}, ₹${total.toLocaleString()})`,
        metadata: { memberId: data.memberId, planName: data.planName, startDate: data.startDate, endDate: data.endDate, totalAmount: total },
      });
    }

    revalidatePath(`/portal/members/${data.memberId}`);
    revalidateTag("members");
    revalidatePath("/portal/members");
    revalidatePath("/portal/payments");
    revalidatePath("/portal/reports");
    revalidatePath("/portal");
    return { success: true, subscription };
  } catch (error: any) {
    console.error("Renew subscription error:", error);
    return { success: false, error: error.message || "Failed to renew subscription" };
  }
}

export async function changeMembershipPlan(data: {
  memberId: string;
  subscriptionId: string;
  planId?: string;
  planName: string;
  endDate: string;
  totalAmount: number;
  collectNow: number;
  paymentMethod: PaymentMethod;
  receiptNo?: string;
  notes?: string;
}) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.changeMembershipPlan(data);
    }

    const existingSub = await prisma.memberSubscription.findUnique({
      where: { id: data.subscriptionId },
    });

    if (!existingSub || existingSub.memberId !== data.memberId) {
      return { success: false, error: "Membership subscription not found." };
    }

    const oldPlanName = existingSub.planName;
    const oldPaid = Number(existingSub.paidAmount || 0);
    const collectNow = Math.max(0, Number(data.collectNow || 0));
    const newTotal = Math.max(0, Number(data.totalAmount || 0));
    const newPaid = oldPaid + collectNow;
    const newDue = Math.max(0, newTotal - newPaid);

    const subscription = await prisma.memberSubscription.update({
      where: { id: existingSub.id },
      data: {
        planId: data.planId || null,
        planName: data.planName,
        endDate: new Date(data.endDate),
        totalAmount: newTotal,
        paidAmount: newPaid,
        dueAmount: newDue,
        status: "ACTIVE",
      },
    });

    await prisma.member.update({
      where: { id: data.memberId },
      data: { membershipStatus: "ACTIVE" },
    });

    const { scheduleAutoMembershipExtensionOffer } = await import("@/lib/actions/whatsapp-automation");
    await scheduleAutoMembershipExtensionOffer({
      memberId: data.memberId,
      subscriptionId: subscription.id,
      planId: data.planId || null,
      planName: data.planName,
      startDate: subscription.startDate,
      endDate: subscription.endDate,
    });

    let payment = null;
    if (collectNow > 0) {
      const receiptNo = data.receiptNo?.trim() || (await getNextSequentialReceiptNo(new Date()));
      payment = await prisma.payment.create({
        data: {
          receiptNo,
          memberId: data.memberId,
          subscriptionId: subscription.id,
          amount: collectNow,
          paymentDate: new Date(),
          paymentMethod: data.paymentMethod || "UPI",
          paymentType: "MEMBERSHIP_FEE",
          notes: data.notes?.trim()
            ? `Plan Changed (${oldPlanName} -> ${data.planName}) - ${data.notes.trim()}`
            : `Plan Changed: ${oldPlanName} -> ${data.planName}`,
        },
        include: {
          member: {
            select: { fullName: true, memberId: true, phone: true },
          },
          subscription: {
            select: { planName: true, startDate: true, endDate: true, dueAmount: true },
          },
        },
      });
    }

    if (session && session.role !== "SUPERUSER") {
      const member = await prisma.member.findUnique({
        where: { id: data.memberId },
        select: { fullName: true, memberId: true },
      });
      const { recordAuditLog } = await import("@/lib/audit");
      await recordAuditLog({
        username: session.username,
        role: session.role,
        userId: session.id,
        action: "MEMBERSHIP_PLAN_CHANGED",
        category: "MEMBERSHIP_DATES_CHANGED",
        title: `Membership Plan Changed: ${member?.fullName || "Member"}`,
        details: `${session.name} changed plan for ${member?.fullName || "Member"} from ${oldPlanName} to ${data.planName} (Total: ₹${newTotal.toLocaleString()}, Collected: ₹${collectNow.toLocaleString()}, Due: ₹${newDue.toLocaleString()})`,
        metadata: {
          memberId: data.memberId,
          subscriptionId: subscription.id,
          oldPlanName,
          newPlanName: data.planName,
          totalAmount: newTotal,
          collectNow,
          newDue,
        },
      });
    }

    revalidatePath(`/portal/members/${data.memberId}`);
    revalidatePath(`/portal/members/${data.memberId}/edit`);
    revalidateTag("members");
    revalidatePath("/portal/members");
    revalidatePath("/portal/payments");
    revalidatePath("/portal/reports");
    revalidatePath("/portal");
    return { success: true, subscription, payment };
  } catch (error: any) {
    console.error("Change membership plan error:", error);
    return { success: false, error: error.message || "Failed to change membership plan" };
  }
}

export async function updateMemberPhoto(memberId: string, photoUrl: string | null) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return { success: false as const, error: "Unauthorized" };
    }

    if (session.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.updateMemberPhoto(memberId, photoUrl);
    }

    const normalized = photoUrl?.trim() || null;
    if (normalized) {
      if (!normalized.startsWith("data:image/")) {
        return { success: false as const, error: "Invalid photo format." };
      }
      if (normalized.length > 900000) {
        return { success: false as const, error: "Photo is too large. Please pick a smaller image." };
      }
    }

    const updated = await prisma.member.update({
      where: { id: memberId },
      data: { photoUrl: normalized },
      select: { id: true, photoUrl: true },
    });

    revalidatePath(`/portal/members/${memberId}`);
    revalidateTag("members");
    return { success: true as const, photoUrl: updated.photoUrl };
  } catch (error: any) {
    console.error("Update member photo error:", error);
    return { success: false as const, error: error.message || "Failed to save member photo" };
  }
}
