'use client';

import { useRef, type ReactNode } from 'react';
import { Icon } from './icon';

export function Menu({ children }: { children: ReactNode }) {
  const panel = useRef<HTMLDialogElement>(null);
  return (
    <div className="kj-menu">
      <button type="button" aria-label="Open navigation" aria-haspopup="dialog" onClick={() => panel.current?.showModal()}>
        <Icon name="menu" size={21} />
      </button>
      <dialog
        ref={panel}
        aria-label="Navigation"
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).closest('a')) panel.current?.close();
        }}
      >
        <div>
          <button type="button" aria-label="Close navigation" onClick={() => panel.current?.close()}>
            <Icon name="close" size={22} />
          </button>
          {children}
        </div>
      </dialog>
    </div>
  );
}
