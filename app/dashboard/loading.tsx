export default function DashboardLoading() {
  return (
    <div className="min-h-screen bg-[#F8F7F4] px-4 sm:px-6 lg:px-8 pt-24 pb-16 max-w-[1160px] mx-auto">
      <div className="h-9 w-56 rounded-xl bg-[#E6E2DA] animate-pulse" />
      <div className="mt-3 h-5 w-80 max-w-full rounded-lg bg-[#E6E2DA]/70 animate-pulse" />
      <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-5">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-44 rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] animate-pulse"
          />
        ))}
      </div>
      <p className="mt-6 text-[13px] text-[#6B6B6B]">
        Menyiapkan daftar perjalanan...
      </p>
    </div>
  );
}
