'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { appUrl, publicApp } from '@/lib/shared';

export function GetKanjo() {
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, toggle] = useState(false);
  useEffect(() => {
    if (!open) return;
    function dismiss(e: Event) {
      if (!container.current?.contains(e.target as Node)) toggle(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        toggle(false);
        button.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="kj-get" ref={container}>
      <button
        className="kj-open"
        type="button"
        ref={button}
        aria-expanded={open}
        aria-controls="kj-access"
        onClick={() => toggle(!open)}
      >
        Get Kanjo
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
        </svg>
      </button>
      <section aria-label="Get Kanjo" id="kj-access" hidden={!open}>
        <a href={appUrl}>
          {appUrl === publicApp ? <Image alt="" src="/open-kanjo.svg" width={108} height={108} unoptimized /> : null}
          <span>
            Open web app ↗<small>{appUrl === publicApp ? 'Scan to open on your phone' : 'Local preview'}</small>
          </span>
        </a>
        <Link href="/docs/install" onClick={() => toggle(false)}>
          <span>
            Android<small>APK availability and setup</small>
          </span>
          <span aria-hidden>→</span>
        </Link>
        <a href={appUrl}>
          <span>
            iPhone<small>Use Kanjo in Safari</small>
          </span>
          <span aria-hidden>↗</span>
        </a>
      </section>
    </div>
  );
}
