export default function ShemaBrand({ size = 'sm', className = '' }) {
  const sizes = {
    sm:   'h-8 max-w-[142px]',
    md:   'h-10 max-w-[180px]',
    hero: 'h-16 max-w-[270px]',
  };
  const selected = sizes[size] || sizes.sm;

  return <img src="/branding/shema-logo.png" alt="Shema" className={`inline-block w-auto shrink-0 object-contain object-left ${selected} ${className}`} />;
}
