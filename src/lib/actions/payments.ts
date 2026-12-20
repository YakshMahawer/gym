"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath, revalidateTag } from "next/cache";
import { PaymentMethod } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { getFiscalYear } from "@/lib/utils";

export interface AddPaymentInput {
  memberId?: string;
  guestName?: string;
  subscriptionId?: string;
  ptId?: string;
  amount: number;
  paymentDate?: string;
  paymentMethod: PaymentMethod;
  paymentType?: string;
  receiptNo?: string;
  notes?: string;
}

export async function getNextSequentialReceiptNo(paymentDate?: Date | string): Promise<string> {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.getNextSequentialReceiptNo(paymentDate);
    }

    const { startDate: fyStart, endDate: fyEnd } = getFiscalYear(paymentDate);

    // Only search payments within this specific fiscal year (April 1 to March 31)
    // and ignore legacy/migrated receipts before 1st April 2026
    const existingPayments = await prisma.payment.findMany({
      where: {
        paymentDate: {
          gte: fyStart,
          lte: fyEnd,
        },
        NOT: {
          receiptNo: {
            startsWith: "OLD-",
          },
        },
      },
      select: {
        receiptNo: true,
      },
    });

    let maxNum = 0;
    for (const p of existingPayments) {
      const clean = p.receiptNo.replace(/\D/g, "");
      const num = parseInt(clean, 10);
      if (!isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }

    const nextNum = maxNum + 1;
    return nextNum.toString().padStart(5, "0");
  } catch (error) {
    console.error("Failed to generate sequential receipt number:", error);
    return "00001";
  }
}

export async function getPayments(filters?: {
  search?: string;
  method?: string;
  type?: string;
  limit?: number;
}) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.getPayments(filters);
    }

    const whereClause: any = {};

    if (filters?.search) {
      whereClause.OR = [
        { receiptNo: { contains: filters.search, mode: "insensitive" } },
        { guestName: { contains: filters.search, mode: "insensitive" } },
        { member: { fullName: { contains: filters.search, mode: "insensitive" } } },
        { member: { phone: { contains: filters.search, mode: "insensitive" } } },
        { member: { memberId: { contains: filters.search, mode: "insensitive" } } },
      ];
    }

    if (filters?.method && filters.method !== "ALL") {
      whereClause.paymentMethod = filters.method as PaymentMethod;
    }

    if (filters?.type && filters.type !== "ALL") {
      whereClause.paymentType = filters.type;
    }

    const payments = await prisma.payment.findMany({
      where: whereClause,
      include: {
        member: {
          select: {
            id: true,
            memberId: true,
            fullName: true,
            phone: true,
            subscriptions: {
              select: {
                id: true,
                planName: true,
                startDate: true,
                endDate: true,
              },
              take: 1,
              orderBy: { createdAt: "desc" },
            },
            ptSubscriptions: {
              select: {
                id: true,
                planName: true,
                trainerName: true,
                totalSessions: true,
                completedSessions: true,
                startDate: true,
                endDate: true,
              },
              take: 1,
              orderBy: { createdAt: "desc" },
            },
          },
        },
        subscription: {
          select: {
            id: true,
            planName: true,
            dueAmount: true,
            totalAmount: true,
            startDate: true,
            endDate: true,
          },
        },
        ptSubscription: {
          select: {
            id: true,
            planName: true,
            trainerName: true,
            totalSessions: true,
            completedSessions: true,
            dueAmount: true,
            totalAmount: true,
            startDate: true,
            endDate: true,
          },
        },
      },
      orderBy: [
        { paymentDate: "desc" },
        { createdAt: "desc" },
      ],
      take: filters?.limit || 200,
    });

    // Latest sequential receipts first; legacy OLD- receipts always sorted after current receipts
    payments.sort((a, b) => {
      const aOld = /^OLD-/i.test(a.receiptNo.trim());
      const bOld = /^OLD-/i.test(b.receiptNo.trim());
      if (aOld !== bOld) return aOld ? 1 : -1;
      const numCmp = b.receiptNo.localeCompare(a.receiptNo, undefined, {
        numeric: true,
        sensitivity: "base",
      });
      if (numCmp !== 0) return numCmp;
      return new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime();
    });

    return payments;
  } catch (error) {
    console.error("Failed to fetch payments:", error);
    return [];
  }
}

export async function addPayment(input: AddPaymentInput) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.addPayment(input);
    }

    const amount = Number(input.amount);
    if (isNaN(amount) || amount <= 0) {
      return { success: false, error: "Payment amount must be greater than 0" };
    }

    const paymentDate = input.paymentDate ? new Date(input.paymentDate) : new Date();
    const receiptNo = input.receiptNo?.trim() || (await getNextSequentialReceiptNo(paymentDate));

    let targetSubId = input.subscriptionId;
    let targetPtId = input.ptId;
    const normalizedType = input.paymentType || (targetPtId ? "PERSONAL_TRAINING" : "MEMBERSHIP_FEE");
    const cleanMemberId = input.memberId?.trim() || undefined;
    const cleanGuestName = !cleanMemberId ? input.guestName?.trim() || undefined : undefined;

    if (normalizedType !== "OTHER" && !cleanMemberId) {
      return { success: false, error: "Please select an existing member." };
    }
    if (normalizedType === "OTHER" && !cleanMemberId && !cleanGuestName) {
      return { success: false, error: "Please select a member or enter a name." };
    }

    if (normalizedType === "OTHER") {
      // Standalone Other payment (e.g. Diet plan, locker, extra tests) - do not link to subscription dues
      targetSubId = undefined;
      targetPtId = undefined;
    } else if (normalizedType === "PERSONAL_TRAINING") {
      // Strictly link & deduct only from PT subscription
      targetSubId = undefined;
      if (!targetPtId && cleanMemberId) {
        const ptWithDue = await prisma.memberPT.findFirst({
          where: {
            memberId: cleanMemberId,
            dueAmount: { gt: 0 },
          },
          orderBy: { createdAt: "desc" },
        });
        if (ptWithDue) {
          targetPtId = ptWithDue.id;
        } else {
          const latestPt = await prisma.memberPT.findFirst({
            where: { memberId: cleanMemberId },
            orderBy: { createdAt: "desc" },
          });
          if (latestPt) {
            targetPtId = latestPt.id;
          }
        }
      }
    } else {
      // Strictly link & deduct only from Membership subscription
      targetPtId = undefined;
      if (!targetSubId && cleanMemberId) {
        const subWithDue = await prisma.memberSubscription.findFirst({
          where: {
            memberId: cleanMemberId,
            dueAmount: { gt: 0 },
          },
          orderBy: { createdAt: "desc" },
        });
        if (subWithDue) {
          targetSubId = subWithDue.id;
        } else {
          const latestSub = await prisma.memberSubscription.findFirst({
            where: { memberId: cleanMemberId },
            orderBy: { createdAt: "desc" },
          });
          if (latestSub) {
            targetSubId = latestSub.id;
          }
        }
      }
    }

    // Create payment record
    const payment = await prisma.payment.create({
      data: {
        receiptNo,
        memberId: cleanMemberId || null,
        guestName: cleanGuestName || null,
        subscriptionId: targetSubId || null,
        ptId: targetPtId || null,
        amount,
        paymentDate,
        paymentMethod: input.paymentMethod,
        paymentType:
          normalizedType === "DUE_CLEARANCE"
            ? targetPtId
              ? "PERSONAL_TRAINING"
              : "MEMBERSHIP_FEE"
            : normalizedType,
        notes: input.notes || null,
      },
    });

    // Update subscription due amount and paid amount if linked
    if (targetSubId) {
      const subscription = await prisma.memberSubscription.findUnique({
        where: { id: targetSubId },
      });

      if (subscription) {
        const newPaid = subscription.paidAmount + amount;
        const newDue = Math.max(0, subscription.dueAmount - amount);

        await prisma.memberSubscription.update({
          where: { id: targetSubId },
          data: {
            paidAmount: newPaid,
            dueAmount: newDue,
          },
        });
      }
    }

    // Update PT due amount and paid amount if linked
    if (targetPtId) {
      const pt = await prisma.memberPT.findUnique({
        where: { id: targetPtId },
      });

      if (pt) {
        const newPaid = pt.paidAmount + amount;
        const newDue = Math.max(0, pt.dueAmount - amount);

        await prisma.memberPT.update({
          where: { id: targetPtId },
          data: {
            paidAmount: newPaid,
            dueAmount: newDue,
          },
        });
      }
    }

    // Audit Log & Owner Alert
    const sessionUser = await getSessionUser();
    if (sessionUser && sessionUser.role !== "SUPERUSER") {
      const member = cleanMemberId
        ? await prisma.member.findUnique({
            where: { id: cleanMemberId },
            select: { fullName: true, memberId: true },
          })
        : null;
      const recipientLabel = member?.fullName || cleanGuestName || "Guest";
      const { recordAuditLog } = await import("@/lib/audit");
      await recordAuditLog({
        username: sessionUser.username,
        role: sessionUser.role,
        userId: sessionUser.id,
        action: "PAYMENT_COLLECTED",
        category: "PAYMENT",
        title: `Payment Collected (₹${amount.toLocaleString()})`,
        details: `${sessionUser.name} collected ₹${amount.toLocaleString()} for ${recipientLabel} (Receipt #${receiptNo}, ${input.paymentMethod})`,
        metadata: { paymentId: payment.id, receiptNo, amount, memberId: cleanMemberId || null, guestName: cleanGuestName || null },
      });
    }

    try {
      revalidatePath("/portal/payments");
      if (cleanMemberId) {
        revalidatePath(`/portal/members/${cleanMemberId}`);
      }
      revalidateTag("members");
      revalidatePath("/portal/members");
      revalidatePath("/portal/reports");
      revalidatePath("/portal");
    } catch {
      // Ignore
    }

    return { success: true, payment };
  } catch (error: any) {
    console.error("Add payment error:", error);
    return { success: false, error: error.message || "Failed to add payment" };
  }
}

export async function deletePayment(
  paymentId: string,
  options?: { deletePlan?: boolean }
) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.deletePayment(paymentId, options);
    }

    if (!session || session.role === "FRONTDESK") {
      return { success: false, error: "Front Desk staff are not authorized to delete payment receipts." };
    }

    const deletePlan = Boolean(options?.deletePlan);
    if (deletePlan && session.role !== "ADMIN" && session.role !== "SUPERUSER") {
      return { success: false, error: "Only Admin or Super Admin can delete an assigned plan." };
    }

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        subscription: true,
        ptSubscription: true,
      },
    });

    if (!payment) {
      return { success: false, error: "Payment record not found" };
    }

    const memberId = payment.memberId;
    const amount = payment.amount;
    let deletedPlanLabel: string | null = null;

    if (deletePlan) {
      // Guard against silently leaving other receipts linked to the same plan
      if (payment.subscriptionId && payment.subscription) {
        const otherSubPayments = await prisma.payment.count({
          where: { subscriptionId: payment.subscriptionId, id: { not: paymentId } },
        });
        if (otherSubPayments > 0) {
          return {
            success: false,
            error: "Cannot delete this plan because other receipt(s) are linked to it. Delete other linked receipt(s) first.",
          };
        }
      }

      if (payment.ptId && payment.ptSubscription) {
        const otherPtPayments = await prisma.payment.count({
          where: { ptId: payment.ptId, id: { not: paymentId } },
        });
        if (otherPtPayments > 0) {
          return {
            success: false,
            error: "Cannot delete this PT plan because other receipt(s) are linked to it. Delete other linked receipt(s) first.",
          };
        }
      }

      await prisma.payment.delete({ where: { id: paymentId } });

      if (payment.subscriptionId && payment.subscription) {
        deletedPlanLabel = payment.subscription.planName;
        await prisma.scheduledWhatsAppMessage.updateMany({
          where: {
            subscriptionId: payment.subscriptionId,
            status: "PENDING",
          },
          data: { status: "CANCELLED", error: "Assigned plan was deleted" },
        });
        await prisma.memberSubscription.delete({
          where: { id: payment.subscriptionId },
        });

        if (memberId) {
          const remainingSubs = await prisma.memberSubscription.findMany({
            where: { memberId },
            orderBy: { createdAt: "desc" },
          });
          const now = new Date();
          const hasActive = remainingSubs.some(
            (s) => s.status === "ACTIVE" && new Date(s.endDate) >= now
          );
          const nextStatus = hasActive
            ? "ACTIVE"
            : remainingSubs.length > 0
            ? "EXPIRED"
            : "INACTIVE";
          await prisma.member.update({
            where: { id: memberId },
            data: { membershipStatus: nextStatus },
          });
        }
      }

      if (payment.ptId && payment.ptSubscription) {
        deletedPlanLabel = payment.ptSubscription.planName;
        await prisma.memberPT.delete({
          where: { id: payment.ptId },
        });
      }
    } else {
      // 1. If linked to a main membership subscription, revert paid and due amounts
      if (payment.subscriptionId && payment.subscription) {
        const newPaid = Math.max(0, payment.subscription.paidAmount - amount);
        const newDue = Math.max(0, payment.subscription.totalAmount - newPaid);
        await prisma.memberSubscription.update({
          where: { id: payment.subscriptionId },
          data: {
            paidAmount: newPaid,
            dueAmount: newDue,
          },
        });
      }

      // 2. If linked to a PT subscription, revert paid and due amounts
      if (payment.ptId && payment.ptSubscription) {
        const newPaid = Math.max(0, payment.ptSubscription.paidAmount - amount);
        const newDue = Math.max(0, payment.ptSubscription.totalAmount - newPaid);
        await prisma.memberPT.update({
          where: { id: payment.ptId },
          data: {
            paidAmount: newPaid,
            dueAmount: newDue,
          },
        });
      }

      // 3. Delete the payment record
      await prisma.payment.delete({
        where: { id: paymentId },
      });
    }

    // Audit Log & Owner Alert: Receipt Changed
    if (session && session.role !== "SUPERUSER") {
      const { recordAuditLog } = await import("@/lib/audit");
      await recordAuditLog({
        username: session.username,
        role: session.role,
        userId: session.id,
        action: "RECEIPT_DELETED",
        category: "RECEIPT_CHANGED",
        title: deletedPlanLabel
          ? `Receipt #${payment.receiptNo} & Plan Deleted`
          : `Receipt Changed: #${payment.receiptNo} Deleted`,
        details: deletedPlanLabel
          ? `${session.name} deleted Payment Receipt #${payment.receiptNo} (₹${amount.toLocaleString()}) along with assigned plan "${deletedPlanLabel}"`
          : `${session.name} deleted Payment Receipt #${payment.receiptNo} of ₹${amount.toLocaleString()}`,
        metadata: {
          paymentId,
          receiptNo: payment.receiptNo,
          amount,
          memberId,
          deletedPlanLabel,
        },
      });
    }

    try {
      revalidatePath("/portal/payments");
      if (memberId) {
        revalidatePath(`/portal/members/${memberId}`);
      }
      revalidateTag("members");
      revalidatePath("/portal/members");
      revalidatePath("/portal/reports");
      revalidatePath("/portal");
    } catch {
      // Ignore
    }

    return {
      success: true,
      receiptNo: payment.receiptNo,
      amount: payment.amount,
    };
  } catch (error: any) {
    console.error("Delete payment error:", error);
    return { success: false, error: error.message || "Failed to delete payment record" };
  }
}

export async function updatePaymentDate(input: {
  paymentId: string;
  newPaymentDate: string | Date;
}) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.updatePaymentDate(input);
    }

    if (session?.role === "FRONTDESK") {
      return { success: false, error: "Front Desk staff are not authorized to change payment dates." };
    }

    const targetPayment = await prisma.payment.findUnique({
      where: { id: input.paymentId },
      include: { member: true },
    });

    if (!targetPayment) {
      return { success: false, error: "Payment record not found" };
    }

    const newDate = typeof input.newPaymentDate === "string"
      ? new Date(input.newPaymentDate.includes("T") ? input.newPaymentDate : `${input.newPaymentDate}T00:00:00.000Z`)
      : new Date(input.newPaymentDate);

    if (isNaN(newDate.getTime())) {
      return { success: false, error: "Invalid payment date" };
    }

    // 1. Update target payment's paymentDate
    await prisma.payment.update({
      where: { id: targetPayment.id },
      data: { paymentDate: newDate },
    });

    // 2. Automatically resequence all receipts chronologically by paymentDate so receipt IDs maintain 5-digit sequence (+1)
    const allPayments = await prisma.payment.findMany({
      orderBy: [
        { paymentDate: "asc" },
        { createdAt: "asc" },
      ],
    });

    const toUpdate: { id: string; oldReceiptNo: string; newReceiptNo: string }[] = [];

    for (let i = 0; i < allPayments.length; i++) {
      const p = allPayments[i];
      const generatedNo = (i + 1).toString().padStart(5, "0");

      if (p.receiptNo !== generatedNo) {
        toUpdate.push({
          id: p.id,
          oldReceiptNo: p.receiptNo,
          newReceiptNo: generatedNo,
        });
      }
    }

    if (toUpdate.length > 0) {
      const timestamp = Date.now();
      const phase1All = toUpdate.map((item, i) =>
        prisma.payment.update({
          where: { id: item.id },
          data: { receiptNo: `__TEMP_DATE_${timestamp}_${i}__` },
        })
      );

      const phase2All = toUpdate.map((item) =>
        prisma.payment.update({
          where: { id: item.id },
          data: { receiptNo: item.newReceiptNo },
        })
      );

      await prisma.$transaction([...phase1All, ...phase2All]);
    }

    // Fetch the updated payment to return its new receipt number
    const updatedPayment = await prisma.payment.findUnique({
      where: { id: targetPayment.id },
      include: { member: true },
    });

    // Audit Log & Owner Alert: Receipt Changed
    if (session && session.role !== "SUPERUSER") {
      const { recordAuditLog } = await import("@/lib/audit");
      const dateFormatted = newDate.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
      await recordAuditLog({
        username: session.username,
        role: session.role,
        userId: session.id,
        action: "RECEIPT_DATE_ALTERED",
        category: "RECEIPT_CHANGED",
        title: `Receipt Changed: Date Altered (#${updatedPayment?.receiptNo || targetPayment.receiptNo})`,
        details: `${session.name} changed payment date for ${targetPayment.member?.fullName || targetPayment.guestName || "Guest"} (Receipt #${updatedPayment?.receiptNo || targetPayment.receiptNo}) to ${dateFormatted}`,
        metadata: { paymentId: targetPayment.id, newDate: newDate.toISOString(), receiptNo: updatedPayment?.receiptNo },
      });
    }

    try {
      revalidatePath("/portal/payments");
      if (targetPayment.memberId) {
        revalidatePath(`/portal/members/${targetPayment.memberId}`);
      }
      revalidateTag("members");
      revalidatePath("/portal/members");
      revalidatePath("/portal/reports");
      revalidatePath("/portal");
    } catch {}

    return {
      success: true,
      payment: updatedPayment,
      resequencedCount: toUpdate.length,
    };
  } catch (error: any) {
    console.error("Update payment date error:", error);
    return { success: false, error: error.message || "Failed to update payment date" };
  }
}

export async function resequenceAllReceipts() {
  try {
    const session = await getSessionUser();
    if (session?.role === "FRONTDESK") {
      return { success: false, error: "Front Desk staff are not authorized to resequence receipts." };
    }

    const payments = await prisma.payment.findMany({
      orderBy: [
        { paymentDate: "asc" },
        { createdAt: "asc" },
      ],
    });

    const toUpdate: { id: string; oldReceiptNo: string; newReceiptNo: string }[] = [];

    for (let i = 0; i < payments.length; i++) {
      const p = payments[i];
      const generatedNo = (i + 1).toString().padStart(5, "0");
      if (p.receiptNo !== generatedNo) {
        toUpdate.push({
          id: p.id,
          oldReceiptNo: p.receiptNo,
          newReceiptNo: generatedNo,
        });
      }
    }

    if (toUpdate.length > 0) {
      const timestamp = Date.now();
      const phase1All = toUpdate.map((item, i) =>
        prisma.payment.update({
          where: { id: item.id },
          data: { receiptNo: `__TEMP_ALL_${timestamp}_${i}__` },
        })
      );

      const phase2All = toUpdate.map((item) =>
        prisma.payment.update({
          where: { id: item.id },
          data: { receiptNo: item.newReceiptNo },
        })
      );

      await prisma.$transaction([...phase1All, ...phase2All]);
    }

    try {
      revalidatePath("/portal/payments");
      revalidateTag("members");
      revalidatePath("/portal/members");
      revalidatePath("/portal/reports");
      revalidatePath("/portal");
    } catch {}

    return { success: true, count: toUpdate.length, updatedList: toUpdate };
  } catch (error: any) {
    console.error("Resequence all receipts error:", error);
    return { success: false, error: error.message || "Failed to resequence receipts" };
  }
}

export async function getDueSubscriptions() {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.getDueSubscriptions();
    }

    const [dueSubs, duePTs] = await Promise.all([
      prisma.memberSubscription.findMany({
        where: {
          dueAmount: { gt: 0 },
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
        orderBy: { dueAmount: "desc" },
      }),
      prisma.memberPT.findMany({
        where: {
          dueAmount: { gt: 0 },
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
        orderBy: { dueAmount: "desc" },
      }),
    ]);

    const formattedSubs = dueSubs.map((s) => ({
      id: s.id,
      type: "MEMBERSHIP" as const,
      memberId: s.memberId,
      planName: s.planName,
      totalAmount: s.totalAmount,
      paidAmount: s.paidAmount,
      dueAmount: s.dueAmount,
      startDate: s.startDate,
      endDate: s.endDate,
      member: s.member,
    }));

    const formattedPTs = duePTs.map((pt) => ({
      id: pt.id,
      type: "PT" as const,
      memberId: pt.memberId,
      planName: `PT: ${pt.planName} (${pt.trainerName || "Trainer"})`,
      totalAmount: pt.totalAmount,
      paidAmount: pt.paidAmount,
      dueAmount: pt.dueAmount,
      startDate: pt.startDate,
      endDate: pt.endDate,
      member: pt.member,
    }));

    return [...formattedSubs, ...formattedPTs].sort((a, b) => b.dueAmount - a.dueAmount);
  } catch (error) {
    console.error("Failed to fetch due subscriptions:", error);
    return [];
  }
}
