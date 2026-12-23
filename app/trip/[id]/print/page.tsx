import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EditorialDivider } from "@/components/EditorialDivider";
import { PrintButton } from "@/components/workspace/PrintButton";
import { AuthGuardError, requireTripAccess } from "@/lib/auth/guards";
import { findOriginHubByCodeOrName } from "@/lib/data/origin-hubs";
import { getSql } from "@/lib/db";
import { fetchFullTripDraft } from "@/lib/server/trips";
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
import { calculateDetailedTripBudget } from "@/lib/trip-budget-engine";

export const dynamic = "force-dynamic";

export default async function PrintTripPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  try {
    await requireTripAccess(id, ["owner", "editor", "viewer"]);
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect(`/auth/sign-in?next=/trip/${id}/print`);
    }
    notFound();
  }

  const data = await fetchFullTripDraft(id);
  if (!data) notFound();

  const sql = getSql();
  const unlockRows = (await sql.query(
    `SELECT is_unlocked, tier FROM trips WHERE id = $1 LIMIT 1`,
    [id]
  )) as { is_unlocked: boolean; tier: string }[];
  const isUnlocked =
    Boolean(unlockRows[0]?.is_unlocked) || unlockRows[0]?.tier !== "trial";

  const trip = data.draft;
  const totalIdr = computeTotalExpensesIdr(trip.expenses);
  const balances = computeMemberBalances(trip.members, trip.expenses);
  const transfers = simplifyDebts(balances);

  const effectiveOrigin =
    trip.origin ??
    (trip.destination.toLowerCase().includes("jakarta")
      ? findOriginHubByCodeOrName("32.73")!
      : findOriginHubByCodeOrName("31.71")!);

  const firstTransportMode = trip.items.find(
    (i) => i.category === "transport" && i.transport?.mode
  )?.transport?.mode;

  const detailedBudget = calculateDetailedTripBudget({
    origin: effectiveOrigin,
    destination: trip.templateSlug || trip.destination,
    days: trip.daysCount,
    pax: trip.members.length,
    stayStyle: trip.stayStyle,
    season: trip.season,
    transportMode: firstTransportMode,
    items: trip.items,
  });

  const breakdownRows = [
    detailedBudget.breakdown.transport_pp,
    detailedBudget.breakdown.accommodation,
    detailedBudget.breakdown.tickets,
    detailedBudget.breakdown.meals,
    detailedBudget.breakdown.local_transport,
    detailedBudget.breakdown.buffer,
  ];

  return (
    <div className="min-h-screen bg-[#F8F7F4] print:bg-white text-[#181818] py-8 print:py-0 px-4 sm:px-8 print:px-0">
      {/* Screen-only action bar */}
      <div className="print:hidden max-w-[794px] mx-auto mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/trip/${trip.id}`}
          className="inline-flex min-h-[42px] items-center rounded-full border border-[#E6E2DA] bg-white px-4 text-[13px] font-semibold"
        >
          Kembali ke ruang kerja
        </Link>
        <PrintButton />
      </div>

      {/* A4 editorial sheet */}
      <article className="relative max-w-[794px] mx-auto bg-white border border-[#E6E2DA] print:border-0 rounded-2xl print:rounded-none p-8 sm:p-12 space-y-8 overflow-hidden">
        {!isUnlocked && (
          <p
            aria-hidden="true"
            className="pointer-events-none select-none absolute bottom-6 right-8 text-[12px] font-semibold tracking-wide text-[#181818]/35"
          >
            Dibuat dengan TitikRute
          </p>
        )}

        {/* Cover summary */}
        <header className="space-y-2 pb-6 border-b border-[#E6E2DA]">
          <p className="text-[12px] font-semibold text-[#14453D] tabular-nums">
            TitikRute · {trip.destination} · {trip.daysCount}H
            {Math.max(1, trip.daysCount - 1)}M · {getShortTimezone(trip.timezone)}
          </p>
          <h1 className="text-[32px] font-extrabold tracking-[-0.03em] leading-[1.1]">
            {trip.title}
          </h1>
          <p className="text-[13px] text-[#6B6B6B] tabular-nums">
            Mulai {formatShortDateId(trip.startDate)} · Peserta:{" "}
            {trip.members.map((m) => m.name).join(", ")}
          </p>
        </header>

        {/* Daily itinerary */}
        <section className="space-y-5">
          <h2 className="text-[18px] font-bold">Jadwal Harian</h2>
          {Array.from({ length: trip.daysCount }, (_, i) => i + 1).map((day) => {
            const items = trip.items
              .filter((i) => i.dayNumber === day)
              .sort((a, b) => a.sortOrder - b.sortOrder);

            return (
              <div key={day} className="break-inside-avoid space-y-2">
                <h3 className="text-[15px] font-bold text-[#14453D] border-b border-[#E6E2DA] pb-1 tabular-nums">
                  Hari {day} · {formatShortDateId(addDaysToYmd(trip.startDate, day - 1))}
                </h3>
                {items.length === 0 ? (
                  <p className="text-[12px] text-[#6B6B6B]">Bebas / belum ada agenda.</p>
                ) : (
                  <ul className="space-y-1.5 text-[13px]">
                    {items.map((item) => {
                      const oTz = item.transport?.originTimezone ?? item.timezone;
                      const dTz = item.transport?.destinationTimezone ?? item.timezone;
                      const dur = formatDurationLabel(
                        calculateDurationMinutes(item.startUtcIso, item.endUtcIso)
                      );
                      return (
                        <li key={item.id} className="flex gap-3">
                          <span className="w-[148px] shrink-0 font-semibold tabular-nums text-[#181818]">
                            {formatLocalTime(item.startUtcIso, oTz)} –{" "}
                            {formatLocalTime(item.endUtcIso, dTz)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold">
                              {item.title}{" "}
                              <span className="font-normal text-[#6B6B6B]">({dur})</span>
                            </p>
                            <p className="text-[12px] text-[#6B6B6B]">
                              {item.transport
                                ? `${item.transport.originLabel} → ${item.transport.destinationLabel}`
                                : item.locationLabel}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </section>

        <EditorialDivider className="max-w-none" />

        {/* Detailed 6-Pos Budget Breakdown Table */}
        <section className="break-inside-avoid space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-[18px] font-bold">
                Rincian Estimasi Biaya Lengkap (6 Pos)
              </h2>
              <p className="text-[12px] text-[#6B6B6B]">
                Rute {detailedBudget.origin.name} → {detailedBudget.destination.name} ·{" "}
                {detailedBudget.stayStyleLabel} · {detailedBudget.pax} peserta
              </p>
            </div>
            <div className="text-right tabular-nums">
              <p className="text-[16px] font-extrabold text-[#14453D]">
                {formatRupiah(detailedBudget.total_group_idr)}
              </p>
              <p className="text-[12px] text-[#6B6B6B]">
                {formatRupiah(detailedBudget.per_pax_idr)}/org
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="border-b-2 border-[#181818]/20 text-left text-[#6B6B6B]">
                  <th className="py-2 pr-3 font-semibold">Pos Biaya &amp; Rincian</th>
                  <th className="py-2 px-2 font-semibold text-right">Per Orang</th>
                  <th className="py-2 px-2 font-semibold text-right">Total Grup</th>
                  <th className="py-2 pl-2 font-semibold text-right">Porsi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E2DA] tabular-nums">
                {breakdownRows.map((row) => {
                  const pct =
                    detailedBudget.total_group_idr > 0
                      ? Math.round(
                          (row.total_idr / detailedBudget.total_group_idr) * 100
                        )
                      : 0;
                  return (
                    <tr key={row.key}>
                      <td className="py-2.5 pr-3 align-top">
                        <p className="font-bold text-[#181818]">{row.label}</p>
                        <p className="text-[11px] text-[#6B6B6B]">{row.detail}</p>
                        {row.subItems &&
                          row.subItems.filter((s) => s.total_idr > 0).length > 0 && (
                            <p className="text-[10px] text-[#6B6B6B] mt-0.5">
                              {row.subItems
                                .filter((s) => s.total_idr > 0)
                                .map((s) => `${s.label}: ${formatRupiah(s.total_idr)}`)
                                .join(" · ")}
                            </p>
                          )}
                      </td>
                      <td className="py-2.5 px-2 text-right text-[#6B6B6B] whitespace-nowrap align-top">
                        {formatRupiah(row.per_pax_idr)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold text-[#181818] whitespace-nowrap align-top">
                        {formatRupiah(row.total_idr)}
                      </td>
                      <td className="py-2.5 pl-2 text-right text-[#6B6B6B] whitespace-nowrap align-top">
                        {pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Daily Breakdown Table */}
          {detailedBudget.dailyBreakdown.length > 0 && (
            <div className="pt-2 space-y-2">
              <h3 className="text-[14px] font-bold text-[#14453D]">
                Estimasi Pengeluaran Per Hari
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse tabular-nums">
                  <thead>
                    <tr className="border-b border-[#E6E2DA] text-left text-[#6B6B6B]">
                      <th className="py-1.5 pr-2 font-semibold">Hari</th>
                      <th className="py-1.5 px-2 font-semibold text-right">Transport &amp; Hotel</th>
                      <th className="py-1.5 px-2 font-semibold text-right">Tiket &amp; Aktivitas</th>
                      <th className="py-1.5 px-2 font-semibold text-right">Makan &amp; Lokal</th>
                      <th className="py-1.5 px-2 font-semibold text-right">Per Orang</th>
                      <th className="py-1.5 pl-2 font-semibold text-right">Total Hari</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E2DA]">
                    {detailedBudget.dailyBreakdown.map((d) => (
                      <tr key={d.dayNumber}>
                        <td className="py-1.5 pr-2 font-semibold text-[#181818]">
                          {d.label} ({d.spotCount} agenda)
                        </td>
                        <td className="py-1.5 px-2 text-right text-[#6B6B6B]">
                          {formatRupiah(d.transport_pp_idr + d.accommodation_idr)}
                        </td>
                        <td className="py-1.5 px-2 text-right text-[#6B6B6B]">
                          {formatRupiah(d.tickets_activity_idr)}
                        </td>
                        <td className="py-1.5 px-2 text-right text-[#6B6B6B]">
                          {formatRupiah(
                            d.meals_hangout_idr +
                              d.local_transport_parking_idr +
                              d.souvenir_idr +
                              d.buffer_idr
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-right text-[#6B6B6B]">
                          {formatRupiah(d.per_pax_idr)}
                        </td>
                        <td className="py-1.5 pl-2 text-right font-bold text-[#14453D]">
                          {formatRupiah(d.total_group_idr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <EditorialDivider className="max-w-none" />

        {/* Split Bill recap */}
        <section className="break-inside-avoid space-y-3">
          <div className="flex items-end justify-between gap-2">
            <h2 className="text-[18px] font-bold">Rekap Patungan Tercatat</h2>
            <p className="text-[15px] font-bold text-[#14453D] tabular-nums">
              {formatRupiah(totalIdr)}
            </p>
          </div>
          {transfers.length > 0 ? (
            <ul className="space-y-1.5 text-[13px]">
              {transfers.map((t, idx) => (
                <li
                  key={`${t.fromMemberId}-${t.toMemberId}-${idx}`}
                  className="flex justify-between border-b border-[#E6E2DA] pb-1"
                >
                  <span>
                    {t.fromName} → {t.toName}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatRupiah(t.amountIdr)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-[#6B6B6B]">Semua saldo seimbang.</p>
          )}
        </section>

        {/* Checklist recap */}
        <section className="break-inside-avoid space-y-2">
          <h2 className="text-[18px] font-bold">Ceklis Keberangkatan</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[13px]">
            {trip.checklist.map((item) => (
              <li key={item.id} className="flex items-center gap-2">
                <span>{item.done ? "[x]" : "[ ]"}</span>
                <span>{item.title}</span>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </div>
  );
}
