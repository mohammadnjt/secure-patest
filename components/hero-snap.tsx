'use client';

import { useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';

/** One scroll moves between a section's full-height hero and its content. */
export function HeroSnap({ section }: { section: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const edge = () => {
    const hero = ref.current?.closest('header');
    return hero ? Math.round(hero.getBoundingClientRect().bottom + window.scrollY) : 0;
  };
  const go = (top: number) =>
    window.scrollTo({ top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  useEffect(() => {
    // Next scrolls a new page's own content into view, which would skip the hero.
    window.scrollTo({ top: 0, behavior: 'instant' });
    let last = window.scrollY;
    let moving = false;
    let timer: ReturnType<typeof setTimeout>;
    const move = (top: number) => {
      moving = true;
      clearTimeout(timer);
      timer = setTimeout(() => (moving = false), 900);
      go(top);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.deltaY === 0) return; // pinch zoom, sideways scroll
      const y = window.scrollY;
      const cards = edge();
      const down = e.deltaY > 0 && y < cards - 2;
      const up = e.deltaY < 0 && y <= cards + 2 && y > 0;
      if (moving) {
        if (y <= cards + 2) e.preventDefault();
      } else if (down || up) {
        e.preventDefault();
        move(down ? cards : 0);
      }
    };
    // Touch and keyboard: finish the move in the direction it was heading.
    const onScrollEnd = () => {
      const y = window.scrollY;
      const cards = edge();
      if (!moving && y > 2 && y < cards - 2 && y !== last) move(y > last ? cards : 0);
      else moving = false;
      last = window.scrollY;
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('scrollend', onScrollEnd);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('scrollend', onScrollEnd);
    };
  }, [section]);

  return (
    <button ref={ref} type="button" onClick={() => go(edge())} aria-label="Show the content" className="hero-next">
      <ChevronDown className="h-6 w-6" />
    </button>
  );
}
