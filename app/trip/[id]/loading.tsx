export default function TripLoading() {
  return (
    <div className="min-h-screen bg-[#F8F7F4] px-4 sm:px-6 lg:px-8 pt-10 pb-16 max-w-[1180px] mx-auto space-y-6">
      <div className="h-14 w-full rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] animate-pulse" />
      <div className="h-24 w-full rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] animate-pulse" />
      <div className="h-72 w-full rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] animate-pulse" />
      <p className="text-[13px] text-[#6B6B6B]">
        Memuat detail perjalanan...
      </p>
    </div>
  );
}
