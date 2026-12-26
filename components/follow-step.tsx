'use client';

import { useEffect, useRef } from 'react';

/** Keeps the running step centred in its scrolling list, without moving the page. */
export function FollowStep({ index }: { index: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const list = ref.current?.parentElement?.querySelector('ol');
    const step = list?.children[index] as HTMLElement | undefined;
    if (list && step) list.scrollTo({ top: step.offsetTop - list.clientHeight / 2 + step.clientHeight / 2, behavior: 'smooth' });
  }, [index]);
  return <span ref={ref} hidden />;
}
