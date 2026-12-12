'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { appUrl, publicApp } from '@/lib/shared';
import { Icon } from './icon';

export function GetKanjo() {
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, toggle] = useState(false);
  const id = useId();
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
      <button className="kj-cta" type="button" ref={button} aria-expanded={open} aria-controls={id} onClick={() => toggle(!open)}>
        <Icon name="qr" size={17} />
        Get Kanjo
        <Icon name="down" size={14} />
      </button>
      <section aria-label="Get Kanjo" id={id} hidden={!open}>
        <a href={appUrl}>
          {appUrl === publicApp ? (
            <Image alt="" src="/open-kanjo.svg" width={108} height={108} unoptimized />
          ) : (
            <Icon name="browser" size={22} />
          )}
          <span>
            Open web app <small>{appUrl === publicApp ? 'Scan to open on your phone' : 'Local preview'}</small>
          </span>
          <Icon name="external" />
        </a>
        <Link href="/docs/install" onClick={() => toggle(false)}>
          <Icon name="phone" size={22} />
          <span>
            Android<small>APK availability and setup</small>
          </span>
          <Icon name="next" />
        </Link>
        <a href={appUrl}>
          <Icon name="phone" size={22} />
          <span>
            iPhone<small>Open Kanjo in Safari</small>
          </span>
          <Icon name="external" />
        </a>
      </section>
    </div>
  );
}
