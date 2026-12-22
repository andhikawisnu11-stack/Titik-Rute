export function EditorialDivider({
  className = "",
}: {
  className?: string;
}) {
  return (
    <div
      className={`flex items-center justify-center w-full max-w-[920px] mx-auto ${className}`}
      aria-hidden="true"
    >
      <span className="h-px flex-1 bg-[#181818]/20" />
      <span className="mx-3 h-[10px] w-[10px] rounded-full border border-[#181818]/60 bg-transparent shrink-0" />
      <span className="h-px flex-1 bg-[#181818]/20" />
    </div>
  );
}
