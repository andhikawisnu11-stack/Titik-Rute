import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EditorialDivider } from "@/components/EditorialDivider";
import { PrintButton } from "@/components/workspace/PrintButton";
import { AuthGuardError, requireTripAccess } from "@/lib/auth/guards";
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

        {/* Budget recap */}
        <section className="break-inside-avoid space-y-3">
          <div className="flex items-end justify-between gap-2">
            <h2 className="text-[18px] font-bold">Rekap Budget &amp; Patungan</h2>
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
