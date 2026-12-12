const paths = {
  next: 'M4 12h16m-7-7 7 7-7 7',
  back: 'M20 12H4m7 7-7-7 7-7',
  external: 'M6 18 18 6M6 6h12v12',
  down: 'm6 9 6 6 6-6',
  plus: 'M4 12h16M12 4v16',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'm5 5 14 14M5 19 19 5',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  qr: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h3v3h-3v4m7-7v3m-4 4h4',
  browser: 'M2 5h20v13H2zM8 21h8M12 18v3',
  phone: 'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2Zm3 17h2',
  wallet: 'M21 9V7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h16V10m0 2h-6v4h6z',
  payments: 'M3 7h17l-4-4M21 17H4l4 4',
  markets: 'M3 18 10 11l4 4 7-9m-6 0h6v6',
  developer: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 3l-4 18',
  privacy: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM9 12l2 2 4-5',
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
    >
      <path d={paths[name]} />
    </svg>
  );
}
