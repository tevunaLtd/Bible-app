export default function Pagination({ page = 1, pageSize = 25, total = 0, onPage, label = 'records' }) {
  const totalPages = Math.max(1, Math.ceil(Number(total || 0) / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = total ? (currentPage - 1) * pageSize + 1 : 0;
  const end = Math.min(currentPage * pageSize, total);

  function go(nextPage) {
    if (!onPage || nextPage < 1 || nextPage > totalPages || nextPage === currentPage) return;
    onPage(nextPage);
  }

  return (
    <div className="flex flex-col gap-3 border-t border-[#1e3050] px-5 py-4 text-xs text-[#8191a2] sm:flex-row sm:items-center sm:justify-between">
      <span>{total ? `Showing ${start.toLocaleString()}–${end.toLocaleString()} of ${Number(total).toLocaleString()} ${label}` : `No ${label} to display`}</span>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => go(1)} disabled={currentPage === 1} className="rounded-lg border border-[#243444] px-3 py-1.5 hover:border-[#d4af37] hover:text-[#f5ead6] disabled:cursor-not-allowed disabled:opacity-40">First</button>
        <button type="button" onClick={() => go(currentPage - 1)} disabled={currentPage === 1} className="rounded-lg border border-[#243444] px-3 py-1.5 hover:border-[#d4af37] hover:text-[#f5ead6] disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
        <span className="min-w-20 text-center text-[#c8b89a]">Page {currentPage} of {totalPages}</span>
        <button type="button" onClick={() => go(currentPage + 1)} disabled={currentPage === totalPages} className="rounded-lg border border-[#243444] px-3 py-1.5 hover:border-[#d4af37] hover:text-[#f5ead6] disabled:cursor-not-allowed disabled:opacity-40">Next</button>
        <button type="button" onClick={() => go(totalPages)} disabled={currentPage === totalPages} className="rounded-lg border border-[#243444] px-3 py-1.5 hover:border-[#d4af37] hover:text-[#f5ead6] disabled:cursor-not-allowed disabled:opacity-40">Last</button>
      </div>
    </div>
  );
}
