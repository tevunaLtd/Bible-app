import { useEffect, useRef, useState } from 'react';
import AudienceRenderer from './AudienceRenderer';

export default function AudienceFullscreen({ open, content, outputStatus = 'live', theme, church, fontSize = 3, onExit, onPrevious, onNext }) {
  const rootRef = useRef(null);
  const hideTimerRef = useRef(null);
  const onExitRef = useRef(onExit);
  const onPreviousRef = useRef(onPrevious);
  const onNextRef = useRef(onNext);
  const [controlsVisible, setControlsVisible] = useState(true);

  useEffect(() => { onExitRef.current = onExit; onPreviousRef.current = onPrevious; onNextRef.current = onNext; }, [onExit, onPrevious, onNext]);

  useEffect(() => {
    if (!open) return undefined;
    const root = rootRef.current;
    const enter = async () => {
      try { await root?.requestFullscreen?.(); } catch { /* fixed viewport remains a valid audience mode */ }
    };
    enter();
    const showControls = () => {
      setControlsVisible(true);
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(() => setControlsVisible(false), 2200);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); onExitRef.current?.(); return; }
      if (event.key === 'ArrowLeft') { event.preventDefault(); onPreviousRef.current?.(); showControls(); }
      if (event.key === 'ArrowRight') { event.preventDefault(); onNextRef.current?.(); showControls(); }
    };
    document.addEventListener('mousemove', showControls);
    document.addEventListener('keydown', onKeyDown);
    showControls();
    return () => {
      clearTimeout(hideTimerRef.current);
      document.removeEventListener('mousemove', showControls);
      document.removeEventListener('keydown', onKeyDown);
      if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
    };
  }, [open]);

  if (!open) return null;
  return <div ref={rootRef} className="fixed inset-0 z-[100] h-screen w-screen overflow-hidden bg-black" onMouseMove={() => setControlsVisible(true)}>
    <AudienceRenderer content={content} outputStatus={outputStatus} theme={theme} church={church} fontSize={fontSize} />
    {controlsVisible && <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/60 px-3 py-2 backdrop-blur-sm">
      {onPrevious && <button type="button" onClick={onPrevious} className="rounded-full px-3 py-1 text-xs text-white/80 hover:bg-white/10">Previous</button>}
      {onNext && <button type="button" onClick={onNext} className="rounded-full px-3 py-1 text-xs text-white/80 hover:bg-white/10">Next</button>}
      <button type="button" onClick={onExit} className="rounded-full border border-white/30 px-3 py-1 text-xs text-white/80 hover:bg-white/10">Exit fullscreen</button>
    </div>}
  </div>;
}
