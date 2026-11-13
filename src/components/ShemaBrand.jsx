export default function ShemaBrand({ size = 'sm', className = '' }) {
  const sizes = {
    sm:   { mark: 'text-xl', name: 'text-lg' },
    md:   { mark: 'text-2xl', name: 'text-xl' },
    hero: { mark: 'text-5xl', name: 'text-3xl' },
  };
  const selected = sizes[size] || sizes.sm;

  return (
    <div className={`inline-flex items-center gap-2 shrink-0 ${className}`} aria-label="Shema">
      <span className={`${selected.mark} leading-none select-none text-[#d4af37]`} aria-hidden="true">✝</span>
      <span className={`${selected.name} leading-none font-serif text-[#d4af37]`}>Shema</span>
    </div>
  );
}
