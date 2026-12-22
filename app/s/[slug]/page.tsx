import Link from "next/link";
import { notFound } from "next/navigation";
import { EditorialDivider } from "@/components/EditorialDivider";
import { BrandRouteIcon } from "@/components/Icons";
import { getSql, isDatabaseConfigured } from "@/lib/db";
import {
  computeMemberBalances,
  computeTotalExpensesIdr,
  formatRupiah,
  simplifyDebts,
} from "@/lib/split-bill";
import {
  addDaysToYmd,
  calculateDurationMinutes,
  formatDurationLabel,
  formatLocalTime,
  formatShortDateId,
  getShortTimezone,
} from "@/lib/timezone";
import type { IanaTimezone, TripExpense, TripMember } from "@/lib/types/trip";

export const dynamic = "force-dynamic";

export default async function PublicSharePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{4,64}$/i.test(slug) || !isDatabaseConfigured()) {
    notFound();
  }

  const sql = getSql();

  // Explicit column list omits owner_user_id and sensitive references.
  const tripRows = (await sql.query(
    `SELECT id, title, destination, days_count, start_date, timezone, share_slug
       FROM trips
      WHERE share_slug = $1
      LIMIT 1`,
    [slug]
  )) as {
    id: string;
    title: string;
    destination: string;
    days_count: number;
    start_date: string | Date;
    timezone: IanaTimezone;
    share_slug: string;
  }[];

  const trip = tripRows[0];
  if (!trip) notFound();

  const memberRows = (await sql.query(
    `SELECT id, display_name, role
       FROM trip_members
      WHERE trip_id = $1
      ORDER BY created_at ASC`,
    [trip.id]
  )) as { id: string; display_name: string; role: TripMember["role"] }[];

  // Explicitly exclude booking_ref from transport_legs.
  const itemRows = (await sql.query(
    `SELECT ti.id, ti.day_number, ti.sort_order, ti.title, ti.category,
            ti.start_utc, ti.end_utc, ti.timezone, ti.location_label, ti.notes,
            tl.mode AS tr_mode, tl.origin_label, tl.origin_timezone,
            tl.destination_label, tl.destination_timezone, tl.carrier_name
       FROM trip_items ti
       LEFT JOIN transport_legs tl ON tl.trip_item_id = ti.id
      WHERE ti.trip_id = $1
      ORDER BY ti.day_number ASC, ti.sort_order ASC`,
    [trip.id]
  )) as Record<string, unknown>[];

  // Explicitly exclude receipt_object_key from expenses.
  const expenseRows = (await sql.query(
    `SELECT id, title, category, payer_member_id, amount_idr, split_mode, created_at
       FROM expenses
      WHERE trip_id = $1
      ORDER BY created_at DESC`,
    [trip.id]
  )) as Record<string, unknown>[];

  const splitRows = (await sql.query(
    `SELECT es.expense_id, es.member_id, es.amount_idr
       FROM expense_splits es
       JOIN expenses e ON e.id = es.expense_id
      WHERE e.trip_id = $1`,
    [trip.id]
  )) as { expense_id: string; member_id: string; amount_idr: number }[];

  const splitsMap = new Map<string, { memberId: string; amountIdr: number }[]>();
  for (const s of splitRows) {
    const list = splitsMap.get(s.expense_id) ?? [];
    list.push({ memberId: s.member_id, amountIdr: Number(s.amount_idr) });
    splitsMap.set(s.expense_id, list);
  }

  const members: TripMember[] = memberRows.map((m) => ({
    id: m.id,
    name: m.display_name,
    role: m.role,
  }));

  const expenses: TripExpense[] = expenseRows.map((e) => {
    const splits = splitsMap.get(String(e.id)) ?? [];
    return {
      id: String(e.id),
      title: String(e.title),
      category: e.category as TripExpense["category"],
      payerId: String(e.payer_member_id ?? members[0]?.id ?? ""),
      amountIdr: Number(e.amount_idr),
      splitMode: e.split_mode as "equal" | "custom",
      participantIds: splits.map((s) => s.memberId),
      splits,
      createdAtIso: new Date(String(e.created_at)).toISOString(),
    };
  });

  const totalIdr = computeTotalExpensesIdr(expenses);
  const balances = computeMemberBalances(members, expenses);
  const transfers = simplifyDebts(balances);

  const startDate =
    trip.start_date instanceof Date
      ? trip.start_date.toISOString().slice(0, 10)
      : String(trip.start_date).slice(0, 10);

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      <header className="border-b border-[#E6E2DA] bg-[#FFFFFF]">
        <div className="w-full max-w-[920px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-bold text-[15px] text-[#181818]"
          >
            <BrandRouteIcon className="w-5 h-5" />
            <span>TitikRute</span>
          </Link>
          <span className="rounded-full bg-[#F8F7F4] border border-[#E6E2DA] px-3 py-1 text-[12px] font-medium text-[#6B6B6B]">
            Tampilan bagikan (baca saja)
          </span>
        </div>
      </header>

      <main className="w-full max-w-[920px] mx-auto px-4 sm:px-6 py-10 space-y-10">
        <div>
          <p className="text-[12px] font-semibold text-[#14453D] tabular-nums">
            {trip.destination} · {trip.days_count}H{Math.max(1, trip.days_count - 1)}M ·{" "}
            {getShortTimezone(trip.timezone)}
          </p>
          <h1 className="mt-1.5 text-[30px] sm:text-[38px] font-extrabold tracking-[-0.03em] leading-[1.1]">
            {trip.title}
          </h1>
          <p className="mt-2 text-[14px] text-[#6B6B6B]">
            Peserta: {members.map((m) => m.name).join(", ")}
          </p>
        </div>

        <EditorialDivider className="max-w-none" />

        {/* Schedule */}
        <section className="space-y-5">
          <h2 className="text-[20px] font-bold">Jadwal perjalanan</h2>
          {Array.from({ length: trip.days_count }, (_, idx) => idx + 1).map((day) => {
            const dayItems = itemRows.filter((i) => Number(i.day_number) === day);
            return (
              <div
                key={day}
                className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5"
              >
                <h3 className="text-[16px] font-bold pb-3 border-b border-[#E6E2DA] tabular-nums">
                  Hari {day} · {formatShortDateId(addDaysToYmd(startDate, day - 1))}
                </h3>
                {dayItems.length === 0 ? (
                  <p className="pt-3 text-[13px] text-[#6B6B6B]">
                    Belum ada agenda pada hari ini.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {dayItems.map((item) => {
                      const oTz = (item.origin_timezone ?? item.timezone) as IanaTimezone;
                      const dTz = (item.destination_timezone ?? item.timezone) as IanaTimezone;
                      const sIso = new Date(String(item.start_utc)).toISOString();
                      const eIso = new Date(String(item.end_utc)).toISOString();
                      const dur = formatDurationLabel(calculateDurationMinutes(sIso, eIso));

                      return (
                        <li
                          key={String(item.id)}
                          className="rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-3.5"
                        >
                          <p className="text-[12px] font-semibold text-[#14453D] tabular-nums">
                            {formatLocalTime(sIso, oTz)} → {formatLocalTime(eIso, dTz)} ({dur})
                          </p>
                          <p className="mt-1 text-[15px] font-bold text-[#181818]">
                            {String(item.title)}
                          </p>
                          <p className="text-[13px] text-[#6B6B6B]">
                            {item.tr_mode
                              ? `${String(item.origin_label)} → ${String(item.destination_label)}`
                              : String(item.location_label)}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </section>

        {/* Split bill summary */}
        <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2 pb-3 border-b border-[#E6E2DA]">
            <h2 className="text-[20px] font-bold">Ringkasan split bill</h2>
            <p className="text-[14px] font-bold text-[#14453D] tabular-nums">
              Total: {formatRupiah(totalIdr)}
            </p>
          </div>

          {transfers.length === 0 ? (
            <p className="text-[14px] text-[#6B6B6B]">
              Semua patungan sudah seimbang.
            </p>
          ) : (
            <ul className="space-y-2">
              {transfers.map((t, idx) => (
                <li
                  key={`${t.fromMemberId}-${t.toMemberId}-${idx}`}
                  className="flex items-center justify-between rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] px-4 py-2.5 text-[14px]"
                >
                  <span>
                    <strong>{t.fromName}</strong> → <strong>{t.toName}</strong>
                  </span>
                  <span className="font-bold text-[#14453D] tabular-nums">
                    {formatRupiah(t.amountIdr)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <p className="text-[12px] text-[#6B6B6B]">
            Catatan privasi: kode booking dan foto struk disembunyikan pada tautan bagikan publik.
          </p>
        </section>
      </main>
    </div>
  );
}
