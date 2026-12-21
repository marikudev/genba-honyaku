export default function Loading() {
  return (
    <div aria-busy="true" className="flex flex-1 gap-4 bg-[#F6F6F6] p-4">
      <div className="w-[320px] shrink-0 animate-pulse rounded-xl bg-white shadow-[0_0_0_1px_#ECECEC]" />
      <div className="flex-1 animate-pulse rounded-xl bg-white shadow-[0_0_0_1px_#ECECEC]" />
    </div>
  );
}
