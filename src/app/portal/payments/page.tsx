import { getPayments, getDueSubscriptions } from "@/lib/actions/payments";
import { getMembers } from "@/lib/actions/members";
import { getPlans } from "@/lib/actions/plans";
import { PaymentsClient } from "@/components/payments/PaymentsClient";

export const dynamic = "force-dynamic";

export default async function PaymentsPage() {
  const [payments, dueSubscriptions, members, otherPlans] = await Promise.all([
    getPayments(),
    getDueSubscriptions(),
    getMembers(),
    getPlans("OTHER"),
  ]);

  const allMembers = (members as any[]).map((m: any) => {
    const sub = m.subscriptions?.[0];
    const pt = m.ptSubscriptions?.[0];
    const membershipDue = sub?.dueAmount || 0;
    const ptDue = pt?.dueAmount || 0;
    return {
      id: m.id,
      fullName: m.fullName,
      memberId: m.memberId,
      dueAmount: membershipDue + ptDue,
      membershipDue,
      ptDue,
      subscriptionId: sub?.id,
      ptId: pt?.id,
    };
  });

  return (
    <PaymentsClient
      payments={payments}
      dueSubscriptions={dueSubscriptions}
      allMembers={allMembers}
      otherPlans={otherPlans as any[]}
    />
  );
}
