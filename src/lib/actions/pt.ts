"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath, revalidateTag } from "next/cache";
import { PaymentMethod, PTStatus } from "@prisma/client";
import { getNextSequentialReceiptNo } from "@/lib/actions/payments";
import { getSessionUser } from "@/lib/auth";

export interface AddMemberPTInput {
  memberId: string;
  planName: string;
  trainerName?: string;
  totalSessions?: number;
  startDate: string;
  endDate: string;
  totalAmount: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  receiptNo?: string;
  notes?: string;
}

export async function addOrRenewMemberPT(input: AddMemberPTInput): Promise<
  | { success: true; pt: any; payment: any }
  | { success: false; error: string; pt?: undefined; payment?: undefined }
> {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.addOrRenewMemberPT(input);
    }

    const total = Number(input.totalAmount);
    const paid = Number(input.paidAmount || 0);
    const due = Math.max(0, total - paid);
    
    // Parse dates safely
    const startDate = new Date(input.startDate.includes("T") ? input.startDate : `${input.startDate}T00:00:00.000Z`);
    const endDate = new Date(input.endDate.includes("T") ? input.endDate : `${input.endDate}T23:59:59.999Z`);
    const sessions = input.totalSessions ? Number(input.totalSessions) : 12;

    const pt = await prisma.memberPT.create({
      data: {
        memberId: input.memberId,
        planName: input.planName,
        trainerName: input.trainerName?.trim() || "-",
        totalSessions: sessions,
        completedSessions: 0,
        startDate,
        endDate,
        totalAmount: total,
        paidAmount: paid,
        dueAmount: due,
        status: "ACTIVE",
        notes: input.notes || null,
      },
    });

    let payment = null;
    if (paid > 0) {
      const receiptNo = input.receiptNo?.trim() || (await getNextSequentialReceiptNo(new Date()));
      payment = await prisma.payment.create({
        data: {
          receiptNo,
          memberId: input.memberId,
          ptId: pt.id,
          amount: paid,
          paymentDate: new Date(),
          paymentMethod: input.paymentMethod || "UPI",
          paymentType: "PERSONAL_TRAINING",
          notes: input.notes
            ? `PT: ${input.planName} (${input.trainerName || "Trainer"}) - ${input.notes}`
            : `Personal Training Add-on: ${input.planName} with ${input.trainerName || "Trainer"}`,
        },
      });
    }

    // Audit Log & Owner Alert
    if (session && session.role !== "SUPERUSER") {
      const member = await prisma.member.findUnique({
        where: { id: input.memberId },
        select: { fullName: true, memberId: true },
      });
      const { recordAuditLog } = await import("@/lib/audit");
      await recordAuditLog({
        username: session.username,
        role: session.role,
        userId: session.id,
        action: "PT_ASSIGNED",
        category: "PT",
        title: `PT Assigned: ${member?.fullName || "Member"}`,
        details: `${session.name} assigned ${input.planName} (Trainer: ${input.trainerName || "-"}, ₹${total.toLocaleString()}) for ${member?.fullName || "Member"}`,
        metadata: { memberId: input.memberId, ptId: pt.id, totalAmount: total },
      });
    }

    try {
      revalidatePath(`/portal/members/${input.memberId}`);
      revalidateTag("members");
      revalidatePath("/portal/members");
      revalidatePath("/portal/payments");
      revalidatePath("/portal/reports");
      revalidatePath("/portal");
    } catch {
      // Ignore revalidation outside request context
    }

    return { success: true, pt, payment };
  } catch (error: any) {
    console.error("Add or renew PT error:", error);
    return { success: false, error: error.message || "Failed to save Personal Training add-on" };
  }
}

export async function updatePTSessions(ptId: string, completedSessions: number) {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.updatePTSessions(ptId, completedSessions);
    }

    if (session?.role === "FRONTDESK") {
      return { success: false, error: "Front Desk staff are not authorized to edit PT session counts." };
    }

    const pt = await prisma.memberPT.findUnique({
      where: { id: ptId },
    });

    if (!pt) {
      return { success: false, error: "PT record not found" };
    }

    const total = pt.totalSessions || 12;
    const newCount = Math.max(0, Math.min(total, completedSessions));
    const newStatus: PTStatus = newCount >= total ? "COMPLETED" : "ACTIVE";

    const updated = await prisma.memberPT.update({
      where: { id: ptId },
      data: {
        completedSessions: newCount,
        status: newStatus,
      },
    });

    try {
      revalidatePath(`/portal/members/${pt.memberId}`);
      revalidateTag("members");
      revalidatePath("/portal/members");
      revalidatePath("/portal");
    } catch {
      // Ignore
    }
    
    return { success: true, pt: updated };
  } catch (error: any) {
    console.error("Update PT sessions error:", error);
    return { success: false, error: error.message || "Failed to update sessions" };
  }
}

export async function getPTList() {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.getPTList();
    }

    const ptList = await prisma.memberPT.findMany({
      include: {
        member: {
          select: {
            id: true,
            memberId: true,
            fullName: true,
            phone: true,
            membershipStatus: true,
          },
        },
        payments: {
          orderBy: { paymentDate: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return ptList;
  } catch (error) {
    console.error("Failed to fetch PT list:", error);
    return [];
  }
}

export interface ChangeMemberPTInput {
  memberId: string;
  ptId: string;
  planName: string;
  trainerName?: string;
  totalSessions?: number;
  endDate: string;
  totalAmount: number;
  collectNow: number;
  paymentMethod: PaymentMethod;
  receiptNo?: string;
  notes?: string;
}

export async function changeMemberPTPlan(input: ChangeMemberPTInput): Promise<
  | { success: true; pt: any; payment: any }
  | { success: false; error: string; pt?: undefined; payment?: undefined }
> {
  try {
    const session = await getSessionUser();
    if (session?.username === "developer") {
      const { sandboxStore } = await import("@/lib/sandbox-store");
      return sandboxStore.changeMemberPTPlan(input);
    }

    const existingPT = await prisma.memberPT.findUnique({
      where: { id: input.ptId },
    });

    if (!existingPT || existingPT.memberId !== input.memberId) {
      return { success: false, error: "Personal Training record not found." };
    }

    const oldPlanName = existingPT.planName;
    const oldPaid = Number(existingPT.paidAmount || 0);
    const collectNow = Math.max(0, Number(input.collectNow || 0));
    const newTotal = Math.max(0, Number(input.totalAmount || 0));
    const newPaid = oldPaid + collectNow;
    const newDue = Math.max(0, newTotal - newPaid);
    const parsedEnd = new Date(
      input.endDate.includes("T") ? input.endDate : `${input.endDate}T00:00:00.000Z`
    );
    const sessions = input.totalSessions ? Number(input.totalSessions) : existingPT.totalSessions;
    const nextStatus: PTStatus =
      sessions && (existingPT.completedSessions || 0) >= sessions ? "COMPLETED" : "ACTIVE";

    const pt = await prisma.memberPT.update({
      where: { id: existingPT.id },
      data: {
        planName: input.planName,
        trainerName: input.trainerName?.trim() || existingPT.trainerName || "-",
        totalSessions: sessions,
        endDate: parsedEnd,
        totalAmount: newTotal,
        paidAmount: newPaid,
        dueAmount: newDue,
        status: nextStatus,
        notes: input.notes?.trim() ? input.notes.trim() : existingPT.notes,
      },
    });

    let payment = null;
    if (collectNow > 0) {
      const receiptNo = input.receiptNo?.trim() || (await getNextSequentialReceiptNo(new Date()));
      payment = await prisma.payment.create({
        data: {
          receiptNo,
          memberId: input.memberId,
          ptId: pt.id,
          amount: collectNow,
          paymentDate: new Date(),
          paymentMethod: input.paymentMethod || "UPI",
          paymentType: "PERSONAL_TRAINING",
          notes: input.notes?.trim()
            ? `PT Plan Changed (${oldPlanName} -> ${input.planName}) - ${input.notes.trim()}`
            : `PT Plan Changed: ${oldPlanName} -> ${input.planName}`,
        },
        include: {
          member: {
            select: { fullName: true, memberId: true, phone: true },
          },
          ptSubscription: {
            select: { planName: true, trainerName: true, startDate: true, endDate: true, dueAmount: true },
          },
        },
      });
    }

    if (session && session.role !== "SUPERUSER") {
      const member = await prisma.member.findUnique({
        where: { id: input.memberId },
        select: { fullName: true, memberId: true },
      });
      const { recordAuditLog } = await import("@/lib/audit");
      await recordAuditLog({
        username: session.username,
        role: session.role,
        userId: session.id,
        action: "PT_PLAN_CHANGED",
        category: "PT",
        title: `PT Plan Changed: ${member?.fullName || "Member"}`,
        details: `${session.name} changed PT plan for ${member?.fullName || "Member"} from ${oldPlanName} to ${input.planName} (Total: ₹${newTotal.toLocaleString()}, Collected: ₹${collectNow.toLocaleString()}, Due: ₹${newDue.toLocaleString()})`,
        metadata: {
          memberId: input.memberId,
          ptId: pt.id,
          oldPlanName,
          newPlanName: input.planName,
          totalAmount: newTotal,
          collectNow,
          newDue,
        },
      });
    }

    try {
      revalidatePath(`/portal/members/${input.memberId}`);
      revalidatePath(`/portal/members/${input.memberId}/edit`);
      revalidateTag("members");
      revalidatePath("/portal/members");
      revalidatePath("/portal/payments");
      revalidatePath("/portal/reports");
      revalidatePath("/portal");
    } catch {
      // Ignore revalidation outside request context
    }

    return { success: true, pt, payment };
  } catch (error: any) {
    console.error("Change PT plan error:", error);
    return { success: false, error: error.message || "Failed to change PT plan" };
  }
}
