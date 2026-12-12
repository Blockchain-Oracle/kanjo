'use client';

import { useSearchContext } from 'fumadocs-ui/contexts/search';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icon';

export function GuideSearch({ full = false }: { full?: boolean }) {
  const { setOpenSearch, hotKey } = useSearchContext();
  return (
    <button
      type="button"
      className={full ? 'guide-search guide-main-search' : 'guide-search'}
      aria-label="Search Kanjo guides"
      aria-haspopup="dialog"
      onClick={() => setOpenSearch(true)}
    >
      <Icon name="search" size={full ? 23 : 19} />
      <span>{full ? 'What do you need help with?' : 'Search guides'}</span>
      <kbd aria-hidden="true">
        {hotKey.map((key, i) => (
          <span key={i}>{key.display}</span>
        ))}
      </kbd>
    </button>
  );
}

export function Outline({ headings }: { headings: { url: string; title: ReactNode; depth: number }[] }) {
  const [active, setActive] = useState('');
  const mobile = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const items = headings.map((entry) => document.getElementById(decodeURIComponent(entry.url.slice(1))));
    function update() {
      let index = 0;
      items.forEach((item, i) => {
        if (item && item.getBoundingClientRect().top <= 148) index = i;
      });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) index = items.length - 1;
      setActive(headings[index]?.url ?? '');
    }
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [headings]);

  if (!headings.length) return null;
  const links = headings.map((entry) => (
    <a
      key={entry.url}
      href={entry.url}
      data-depth={entry.depth}
      aria-current={active === entry.url ? 'location' : undefined}
      onClick={() => {
        if (mobile.current) mobile.current.open = false;
      }}
    >
      {entry.title}
    </a>
  ));
  return (
    <aside className="guide-outline" aria-label="Article outline">
      <nav aria-label="On this page">
        <strong>On this page</strong>
        {links}
      </nav>
      <details ref={mobile}>
        <summary>
          On this page <Icon name="down" size={16} />
        </summary>
        {links}
      </details>
    </aside>
  );
}
