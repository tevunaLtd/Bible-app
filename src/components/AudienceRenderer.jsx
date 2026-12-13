import { useMemo } from 'react';

const FONT_CLAMP = [
  ['clamp(1rem, 2.2vw, 2.6rem)', 'clamp(.7rem, 1.1vw, 1.3rem)'],
  ['clamp(1.2rem, 2.8vw, 3.2rem)', 'clamp(.8rem, 1.4vw, 1.6rem)'],
  ['clamp(1.5rem, 3.8vw, 4.6rem)', 'clamp(.9rem, 1.8vw, 2rem)'],
  ['clamp(1.8rem, 4.8vw, 5.8rem)', 'clamp(1rem, 2.3vw, 2.5rem)'],
  ['clamp(2.1rem, 6vw, 7rem)', 'clamp(1.1rem, 2.8vw, 3rem)'],
];

function textScale(value = '') {
  const length = String(value).length;
  if (length > 720) return 0.62;
  if (length > 460) return 0.72;
  if (length > 280) return 0.84;
  return 1;
}

export default function AudienceRenderer({ content, outputStatus = 'live', theme, church, fontSize = 3, mediaSrc = '' }) {
  const index = Math.min(5, Math.max(1, Number(fontSize) || 3)) - 1;
  const [fontClamp, refClamp] = FONT_CLAMP[index];
  const background = theme?.background_color || church?.bg_color || '#0D1B2A';
  const textColor = theme?.text_color || church?.text_color || '#F5EAD6';
  const accent = theme?.accent_color || church?.primary_color || '#83D6E8';
  const fontFamily = theme?.font_family || 'Inter, ui-sans-serif, system-ui, sans-serif';
  const body = content?.lyrics || content?.text || content?.body || content?.title || '';
  const scaledFont = useMemo(() => {
    const scale = textScale(body);
    return scale === 1 ? fontClamp : `clamp(${1.2 * scale}rem, ${3.8 * scale}vw, ${4.6 * scale}rem)`;
  }, [body, fontClamp]);

  const style = {
    background,
    color: textColor,
    fontFamily,
    backgroundImage: theme?.background_url ? `linear-gradient(${theme.overlay_color || '#00000044'}, ${theme.overlay_color || '#00000044'}), url(${theme.background_url})` : undefined,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  };

  if (outputStatus === 'blackout') return <div className="h-full w-full bg-black" aria-label="Audience blackout" />;
  if (!content || outputStatus === 'cleared') return <div className="h-full w-full" style={style} aria-label="Audience cleared" />;

  return <div className="flex h-full w-full items-center justify-center overflow-hidden select-none p-[5vw]" style={style}>
    <div className="flex max-h-full w-full max-w-[92rem] flex-col items-center justify-center overflow-hidden text-center">
      {content.type === 'media' && String(content.mediaType || '').startsWith('image') && (mediaSrc || content.storageUrl) ? <img src={mediaSrc || content.storageUrl} alt={content.title || 'Audience media'} className="max-h-[88vh] max-w-[94vw] object-contain" /> : null}
      {content.type === 'media' && content.mediaType === 'video' && (mediaSrc || content.storageUrl) ? <video src={mediaSrc || content.storageUrl} controls autoPlay className="max-h-[88vh] max-w-[94vw]" /> : null}
      {content.type === 'media' && content.mediaType === 'youtube' && content.sourceUrl ? <iframe title={content.title || 'Audience video'} src={content.sourceUrl.replace('watch?v=', 'embed/')} className="aspect-video w-full max-w-6xl" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen /> : null}
      {content.type === 'media' && content.mediaType === 'slide' ? <div className="flex min-h-[60vh] w-full max-w-6xl flex-col items-center justify-center rounded-2xl px-10" style={{ background: content.presentationConfig?.background || '#17394A', color: content.presentationConfig?.textColor || textColor }}><p className="font-sans font-bold" style={{ fontSize: `clamp(2rem, 6vw, 6rem)` }}>{content.presentationConfig?.title || content.title}</p><p className="mt-5 whitespace-pre-line" style={{ fontSize: `clamp(1.2rem, 3vw, 3rem)` }}>{content.presentationConfig?.body || content.text}</p></div> : null}
      {content.type === 'media' && content.mediaType === 'countdown' ? <div><p className="font-sans uppercase tracking-widest" style={{ fontSize: refClamp, color: accent }}>{content.presentationConfig?.heading || content.title}</p><p className="mt-4 font-sans font-bold" style={{ fontSize: `clamp(4rem, 16vw, 15rem)` }}>{content.presentationConfig?.seconds || content.text || 0}</p><p style={{ fontSize: `clamp(1rem, 2vw, 2rem)` }}>{content.presentationConfig?.footer}</p></div> : null}
      {content.type !== 'media' && <>
        <p className="font-sans font-semibold uppercase tracking-[.18em]" style={{ fontSize: refClamp, color: accent }}>{content.reference || content.sectionLabel || content.type}</p>
        {content.translationName && <p className="mt-3 font-sans uppercase tracking-[.18em]" style={{ fontSize: `calc(${refClamp} * .65)`, color: `${textColor}99` }}>{content.translationName}</p>}
        <p className="mt-7 max-h-[78vh] max-w-[92vw] overflow-hidden whitespace-pre-line leading-[1.45]" style={{ fontSize: scaledFont, color: textColor }}>{body}</p>
        {content.title && content.type !== 'scripture' && <p className="mt-7 font-sans text-sm font-semibold uppercase tracking-[.16em]" style={{ color: accent }}>{content.title}</p>}
      </>}
    </div>
  </div>;
}
