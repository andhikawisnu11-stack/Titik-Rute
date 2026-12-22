"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  generateRedeemBatchAction,
  revokeRedeemCodeAction,
} from "@/app/actions/admin-actions";

export interface AdminCodeRow {
  id: string;
  code: string;
  tier: "trip_pass" | "jelajah_pass";
  batch_label: string;
  status: "active" | "redeemed" | "revoked";
  redeemed_by: string | null;
  redeemed_at: string | null;
  created_at: string;
}

export function AdminCodesClient({ initialRows }: { initialRows: AdminCodeRow[] }) {
  const [rows, setRows] = useState<AdminCodeRow[]>(initialRows);
  const [count, setCount] = useState("25");
  const [tier, setTier] = useState<"trip_pass" | "jelajah_pass">("trip_pass");
  const [batchLabel, setBatchLabel] = useState("mayar-batch-01");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "redeemed" | "revoked"
  >("all");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastBatchCodes, setLastBatchCodes] = useState<string[]>([]);

  const filteredRows = useMemo(() => {
    if (statusFilter === "all") return rows;
    return rows.filter((r) => r.status === statusFilter);
  }, [rows, statusFilter]);

  const handleGenerate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedCount = Number.parseInt(count, 10);
    if (!Number.isFinite(parsedCount) || parsedCount < 1 || parsedCount > 500) {
      setNotice("Jumlah kode harus antara 1 sampai 500.");
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const res = await generateRedeemBatchAction({
        count: parsedCount,
        tier,
        batchLabel,
      });
      setLastBatchCodes(res.codes);
      const now = new Date().toISOString();
      const newRows: AdminCodeRow[] = res.codes.map((code, idx) => ({
        id: `tmp-${Date.now()}-${idx}`,
        code,
        tier,
        batch_label: batchLabel,
        status: "active",
        redeemed_by: null,
        redeemed_at: null,
        created_at: now,
      }));
      setRows((prev) => [...newRows, ...prev]);
      setNotice(
        `Berhasil membuat ${res.codes.length} kode batch "${batchLabel}". Muat ulang halaman bila ingin langsung mencabut kode baru.`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Gagal membuat batch kode.");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return;
    setNotice(null);
    try {
      await revokeRedeemCodeAction(id);
      setRows((prev) =>
        prev.map((row) => (row.id === id ? { ...row, status: "revoked" } : row))
      );
      setNotice("Kode berhasil dinonaktifkan (revoked).");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Gagal menonaktifkan kode.");
    }
  };

  const exportCsv = (codesToExport: string[]) => {
    const csv = ["code,tier,batch", ...codesToExport.map((c) => `${c},${tier},${batchLabel}`)].join(
      "\n"
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${batchLabel || "titikrute-codes"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-semibold text-[#14453D]">Panel Admin</p>
          <h1 className="mt-1 text-[28px] font-extrabold tracking-[-0.025em]">
            Kelola kode redeem
          </h1>
        </div>
        <div className="flex items-center gap-2 text-[13px]">
          <Link
            href="/admin/rates"
            className="inline-flex min-h-[40px] items-center rounded-full border border-[#E6E2DA] bg-white px-4 font-semibold hover:border-[#181818]/40"
          >
            Kelola Tarif &amp; BBM
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[40px] items-center rounded-full border border-[#E6E2DA] bg-white px-4 font-medium text-[#6B6B6B]"
          >
            Dashboard
          </Link>
        </div>
      </div>

      {/* Batch generator */}
      <form
        onSubmit={handleGenerate}
        className="rounded-2xl bg-white border border-[#E6E2DA] p-5 sm:p-6 space-y-4"
      >
        <h2 className="text-[17px] font-bold">Generate batch kode baru</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="admin-count"
              className="block text-[12px] font-semibold"
            >
              Jumlah (1–500)
            </label>
            <input
              id="admin-count"
              type="number"
              min={1}
              max={500}
              value={count}
              onChange={(event) => setCount(event.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px] tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="admin-tier"
              className="block text-[12px] font-semibold"
            >
              Paket
            </label>
            <select
              id="admin-tier"
              value={tier}
              onChange={(event) =>
                setTier(event.target.value as "trip_pass" | "jelajah_pass")
              }
              className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
            >
              <option value="trip_pass">Trip Pass (1 trip / 8 org)</option>
              <option value="jelajah_pass">Jelajah Pass (5 trip / 12 org)</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="admin-batch"
              className="block text-[12px] font-semibold"
            >
              Label batch
            </label>
            <input
              id="admin-batch"
              type="text"
              value={batchLabel}
              onChange={(event) => setBatchLabel(event.target.value)}
              placeholder="mayar-batch-01"
              className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[44px] items-center rounded-full bg-[#14453D] px-6 text-[14px] font-semibold text-white hover:bg-[#0E332D] disabled:opacity-60"
          >
            {busy ? "Membuat kode..." : "Generate Kode"}
          </button>

          <button
            type="button"
            onClick={() =>
              exportCsv(
                lastBatchCodes.length > 0
                  ? lastBatchCodes
                  : filteredRows.map((r) => r.code)
              )
            }
            className="inline-flex min-h-[44px] items-center rounded-full border border-[#181818]/20 bg-[#F8F7F4] px-5 text-[14px] font-semibold text-[#181818]"
          >
            Export CSV
          </button>
        </div>

        {notice && (
          <p className="text-[13px] font-medium text-[#14453D]" role="status">
            {notice}
          </p>
        )}
      </form>

      {/* Filter & table */}
      <section className="rounded-2xl bg-white border border-[#E6E2DA] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6E2DA]">
          <h2 className="text-[17px] font-bold tabular-nums">
            Daftar kode ({filteredRows.length})
          </h2>
          <select
            aria-label="Filter status kode"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(
                event.target.value as "all" | "active" | "redeemed" | "revoked"
              )
            }
            className="min-h-[38px] rounded-lg border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[13px]"
          >
            <option value="all">Semua status</option>
            <option value="active">Aktif</option>
            <option value="redeemed">Terpakai</option>
            <option value="revoked">Dinonaktifkan</option>
          </select>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[#E6E2DA] text-left text-[12px] text-[#6B6B6B]">
                <th className="py-2 pr-3 font-semibold">Kode</th>
                <th className="py-2 px-3 font-semibold">Paket</th>
                <th className="py-2 px-3 font-semibold">Batch</th>
                <th className="py-2 px-3 font-semibold">Status</th>
                <th className="py-2 pl-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E2DA]">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#6B6B6B]">
                    Belum ada kode pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3 font-bold tabular-nums tracking-wider">
                      {row.code}
                    </td>
                    <td className="py-2.5 px-3">{row.tier.replace("_", " ")}</td>
                    <td className="py-2.5 px-3 text-[#6B6B6B]">
                      {row.batch_label}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                          row.status === "active"
                            ? "bg-[#14453D]/10 text-[#14453D]"
                            : row.status === "redeemed"
                            ? "bg-[#E6E2DA] text-[#181818]"
                            : "bg-[#C45C3E]/15 text-[#B14D31]"
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {row.status === "active" && (
                        <button
                          type="button"
                          onClick={() => void handleRevoke(row.id)}
                          className="text-[12px] font-semibold text-[#B14D31] hover:underline"
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
