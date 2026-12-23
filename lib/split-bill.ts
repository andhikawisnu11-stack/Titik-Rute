import type { DetailedTripBudget } from "./trip-budget-engine";
import type {
  ExpenseSplit,
  TripDraft,
  TripExpense,
  TripMember,
} from "./types/trip";

export interface MemberBalance {
  memberId: string;
  name: string;
  paidIdr: number;
  owedIdr: number;
  netIdr: number; // positive = owed money, negative = owes money
}

export interface SettlementTransfer {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  amountIdr: number;
}

export function formatRupiah(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? "-" : "";
  const formatted = Math.abs(rounded).toLocaleString("id-ID");
  return `${sign}Rp${formatted}`;
}

// Distributes remainder (+Rp1) across the first participants so sum(splits) === totalIdr exactly.
export function computeEqualSplits(
  totalIdr: number,
  participantIds: string[]
): ExpenseSplit[] {
  const safeTotal = Math.max(0, Math.round(totalIdr));
  const uniqueIds = Array.from(new Set(participantIds));
  if (uniqueIds.length === 0) return [];

  const baseShare = Math.floor(safeTotal / uniqueIds.length);
  const remainder = safeTotal - baseShare * uniqueIds.length;

  return uniqueIds.map((memberId, index) => ({
    memberId,
    amountIdr: baseShare + (index < remainder ? 1 : 0),
  }));
}

export function validateCustomSplits(
  totalIdr: number,
  splits: ExpenseSplit[]
): { valid: boolean; diffIdr: number; sumIdr: number } {
  const safeTotal = Math.max(0, Math.round(totalIdr));
  const sumIdr = splits.reduce((acc, s) => acc + Math.round(s.amountIdr), 0);
  return {
    valid: sumIdr === safeTotal,
    diffIdr: safeTotal - sumIdr,
    sumIdr,
  };
}

export function computeTotalExpensesIdr(expenses: TripExpense[]): number {
  return expenses.reduce((acc, expense) => acc + Math.round(expense.amountIdr), 0);
}

export function computeMemberBalances(
  members: TripMember[],
  expenses: TripExpense[]
): MemberBalance[] {
  const map = new Map<string, MemberBalance>();
  for (const member of members) {
    map.set(member.id, {
      memberId: member.id,
      name: member.name,
      paidIdr: 0,
      owedIdr: 0,
      netIdr: 0,
    });
  }

  for (const expense of expenses) {
    const amount = Math.round(expense.amountIdr);
    const payer = map.get(expense.payerId);
    if (payer) {
      payer.paidIdr += amount;
    }

    const effectiveSplits =
      expense.splitMode === "equal"
        ? computeEqualSplits(amount, expense.participantIds)
        : expense.splits;

    for (const split of effectiveSplits) {
      const target = map.get(split.memberId);
      if (target) {
        target.owedIdr += Math.round(split.amountIdr);
      }
    }
  }

  const result: MemberBalance[] = [];
  for (const entry of map.values()) {
    entry.netIdr = entry.paidIdr - entry.owedIdr;
    result.push(entry);
  }
  return result;
}

// Greedy min-cash-flow debt simplification over integer Rupiah balances.
export function simplifyDebts(balances: MemberBalance[]): SettlementTransfer[] {
  const debtors = balances
    .filter((b) => b.netIdr < 0)
    .map((b) => ({ id: b.memberId, name: b.name, amount: -b.netIdr }))
    .sort((a, b) => b.amount - a.amount);

  const creditors = balances
    .filter((b) => b.netIdr > 0)
    .map((b) => ({ id: b.memberId, name: b.name, amount: b.netIdr }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const payAmount = Math.min(debtor.amount, creditor.amount);

    if (payAmount > 0) {
      transfers.push({
        fromMemberId: debtor.id,
        fromName: debtor.name,
        toMemberId: creditor.id,
        toName: creditor.name,
        amountIdr: payAmount,
      });
    }

    debtor.amount -= payAmount;
    creditor.amount -= payAmount;

    if (debtor.amount === 0) i += 1;
    if (creditor.amount === 0) j += 1;
  }

  return transfers;
}

export function formatWhatsAppSummary(
  trip: TripDraft,
  balances: MemberBalance[],
  transfers: SettlementTransfer[],
  shareUrl?: string,
  detailedBudget?: DetailedTripBudget
): string {
  const totalIdr = computeTotalExpensesIdr(trip.expenses);
  const memberCount = Math.max(1, trip.members.length);
  const perPersonAvg = Math.round(totalIdr / memberCount);

  const lines: string[] = [
    `*Ringkasan Biaya & Patungan TitikRute*`,
    `Trip: ${trip.title} (${trip.daysCount}H${Math.max(0, trip.daysCount - 1)}M · ${memberCount} org)`,
    ...(trip.origin ? [`Rute: ${trip.origin.name} → ${trip.destination}`] : []),
  ];

  if (detailedBudget) {
    lines.push(
      "",
      `*Estimasi Biaya Lengkap (6 Pos · ${detailedBudget.stayStyleLabel})*`,
      `• Total Rombongan: ${formatRupiah(detailedBudget.total_group_idr)}`,
      `• Estimasi Per Orang: ${formatRupiah(detailedBudget.per_pax_idr)}/org`,
      `  1. ${detailedBudget.breakdown.transport_pp.label}: ${formatRupiah(detailedBudget.breakdown.transport_pp.total_idr)} (${formatRupiah(detailedBudget.breakdown.transport_pp.per_pax_idr)}/org)`,
      `  2. ${detailedBudget.breakdown.accommodation.label}: ${formatRupiah(detailedBudget.breakdown.accommodation.total_idr)} (${formatRupiah(detailedBudget.breakdown.accommodation.per_pax_idr)}/org)`,
      `  3. ${detailedBudget.breakdown.tickets.label}: ${formatRupiah(detailedBudget.breakdown.tickets.total_idr)} (${formatRupiah(detailedBudget.breakdown.tickets.per_pax_idr)}/org)`,
      `  4. ${detailedBudget.breakdown.meals.label}: ${formatRupiah(detailedBudget.breakdown.meals.total_idr)} (${formatRupiah(detailedBudget.breakdown.meals.per_pax_idr)}/org)`,
      `  5. ${detailedBudget.breakdown.local_transport.label}: ${formatRupiah(detailedBudget.breakdown.local_transport.total_idr)} (${formatRupiah(detailedBudget.breakdown.local_transport.per_pax_idr)}/org)`,
      `  6. ${detailedBudget.breakdown.buffer.label}: ${formatRupiah(detailedBudget.breakdown.buffer.total_idr)} (${formatRupiah(detailedBudget.breakdown.buffer.per_pax_idr)}/org)`
    );

    if (detailedBudget.dailyBreakdown.length > 0) {
      lines.push("", "*Estimasi Biaya Per Hari*");
      for (const dayRow of detailedBudget.dailyBreakdown) {
        lines.push(
          `• ${dayRow.label}: ${formatRupiah(dayRow.total_group_idr)} (${formatRupiah(dayRow.per_pax_idr)}/org)`
        );
      }
    }
  }

  lines.push(
    "",
    `*Patungan Tercatat*: ${formatRupiah(totalIdr)} (rata-rata ${formatRupiah(perPersonAvg)}/org)`,
    "*Saldo per Anggota*"
  );

  for (const b of balances) {
    const status =
      b.netIdr > 0
        ? `terima ${formatRupiah(b.netIdr)}`
        : b.netIdr < 0
        ? `bayar ${formatRupiah(-b.netIdr)}`
        : "lunas (Rp0)";
    lines.push(`- ${b.name}: keluar ${formatRupiah(b.paidIdr)} | ${status}`);
  }

  lines.push("");
  lines.push("*Rekomendasi Transfer Minimal*");

  if (transfers.length === 0) {
    lines.push("- Semua patungan sudah seimbang.");
  } else {
    for (const t of transfers) {
      lines.push(`- ${t.fromName} -> ${t.toName}: ${formatRupiah(t.amountIdr)}`);
    }
  }

  if (trip.expenses.length > 0) {
    lines.push("");
    lines.push("*Daftar Pengeluaran*");
    for (const expense of trip.expenses.slice(0, 12)) {
      const payerName =
        trip.members.find((m) => m.id === expense.payerId)?.name ?? "Anggota";
      lines.push(
        `- ${expense.title}: ${formatRupiah(expense.amountIdr)} (dibayar ${payerName})`
      );
    }
    if (trip.expenses.length > 12) {
      lines.push(`- ...dan ${trip.expenses.length - 12} pengeluaran lainnya.`);
    }
  }

  if (shareUrl) {
    lines.push("");
    lines.push(`Lihat jadwal lengkap: ${shareUrl}`);
  }

  lines.push("");
  lines.push("Nominal estimasi bersifat referensi & dapat disesuaikan saat di lokasi.");
  return lines.join("\n");
}
