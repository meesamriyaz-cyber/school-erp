const iconShapes = {

  "layout-dashboard": <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></>,
  "file-text": <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8m-8 4h8" /></>,
  "user-round": <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>,
  "graduation-cap": <><path d="m2 9 10-5 10 5-10 5z" /><path d="M6 11v5c4 3 8 3 12 0v-5m4-2v7" /></>,
  "user-round-cog": <><circle cx="10" cy="8" r="4" /><path d="M3 21a7 7 0 0 1 10-6.4" /><path d="m19 14 .6 1.2 1.3.2-.9 1 .2 1.3-1.2-.6-1.1.6.2-1.3-.9-1 1.3-.2z" /></>,
  "calendar-days": <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" /></>,
  "panels-top-left": <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18M9 9h12" /></>,
  "book-open": <><path d="M12 7v14m0-14C9 4 5 4 3 5v14c3-1 6-1 9 2m0-14c3-3 7-3 9-2v14c-3-1-6-1-9 2" /></>,
  "notebook-tabs": <><path d="M4 4a2 2 0 0 1 2-2h13v20H6a2 2 0 0 1-2-2zM8 2v20m-4-14h4m-4 5h4m-4 5h4" /><path d="M13 7h3m-3 4h3" /></>,
  "clipboard-pen-line": <><rect x="5" y="4" width="14" height="18" rx="2" /><path d="M9 4.5h6V2H9zM9 13h3m-3 4h5m2-5 3 3-5 5-3 1 1-3z" /></>,
  "user-round-check": <><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 12-4.9m1 1.9 2 2 5-5" /></>,
  "chart-no-axes-column-increasing": <><path d="M3 3v18h18" /><rect x="7" y="12" width="3" height="6" rx="1" /><rect x="13" y="8" width="3" height="10" rx="1" /><rect x="19" y="4" width="2" height="14" rx="1" /></>,
  "chart-column": <><path d="M3 3v18h18" /><rect x="6" y="12" width="3" height="6" rx="1" /><rect x="12" y="8" width="3" height="10" rx="1" /><rect x="18" y="5" width="3" height="13" rx="1" /></>,
  "calendar-clock": <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /><circle cx="16" cy="16" r="3" /><path d="M16 14v2l1 1" /></>,
  "file-pen-line": <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h7" /><path d="M14 2v6h6M8 13h5m-5 4h3m7-1 3 3-5 5-3 1 1-3z" /></>,
  "badge-check": <><path d="m12 3 2.2 1.2 2.5-.2 1.1 2.2 2.1 1.4-.5 2.5.5 2.5-2.1 1.4-1.1 2.2-2.5-.2L12 17l-2.2 1.2-2.5-.2-1.1-2.2-2.1-1.4.5-2.5-.5-2.5 2.1-1.4 1.1-2.2 2.5.2z" /><path d="m8.5 10.5 2.2 2.2 4.8-4.8" /></>,
  "notebook-pen": <><path d="M4 3h13a2 2 0 0 1 2 2v9M4 3v18h9" /><path d="M8 7h7M8 11h7M8 15h3m5 2 4 4m-6-2 5-5 2 2-5 5-3 1z" /></>,
  "file-badge": <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8" /><circle cx="12" cy="17" r="2" /><path d="m10.8 18.7-.5 3 1.7-1 1.7 1-.5-3" /></>,
  "messages-square": <><path d="M21 11.5a7.5 7.5 0 0 1-7.5 7.5H7l-4 2v-5.5A7.5 7.5 0 1 1 21 11.5Z" /><path d="M8 10h7m-7 4h5" /><path d="M16 3.5a7.5 7.5 0 0 1 5 7" /></>,

  activity: <><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></>,
  "refresh-cw": <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3" /></>,
  "alert-circle": <><circle cx="12" cy="12" r="10" /><path d="M12 8v4m0 4h.01" /></>,
  award: <><circle cx="12" cy="8" r="6" /><path d="m8.2 13-1.2 9 5-3 5 3-1.2-9" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
  book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" /></>,
  calendar: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  "calendar-range": <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M8 14h2m4 0h2m-8 3h2" /></>,
  check: <><path d="m5 12 4 4L19 6" /></>,
  "clipboard-check": <><rect x="5" y="4" width="14" height="18" rx="2" /><path d="M9 4.5h6V2H9zM8 14l2.5 2.5L16 11" /></>,
  "clipboard-list": <><rect x="5" y="4" width="14" height="18" rx="2" /><path d="M9 4.5h6V2H9zM9 11h6m-6 4h6m-6 4h3" /></>,
  "credit-card": <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8m-8 4h8" /></>,
  graduation: <><path d="m2 10 10-6 10 6-10 6z" /><path d="M6 12v5c4 3 8 3 12 0v-5m4-2v6" /></>,
  help: <><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3m.1 4h.01" /></>,
  dashboard: <><rect x="3" y="3" width="8" height="8" rx="1" /><rect x="13" y="3" width="8" height="5" rx="1" /><rect x="13" y="10" width="8" height="11" rx="1" /><rect x="3" y="13" width="8" height="8" rx="1" /></>,
  megaphone: <><path d="m3 11 18-5v12L3 13z" /><path d="M11 15v5m-5-6 2 6m13-9 2 1" /></>,
  message: <><path d="M21 11.5a8.5 8.5 0 0 1-12.7 7.4L3 21l2.1-5.3A8.5 8.5 0 1 1 21 11.5Z" /><path d="M8 11h8m-8 4h5" /></>,
  school: <><path d="m2 10 10-7 10 7-10 7z" /><path d="M6 13v5l6 3 6-3v-5m4-3v7" /></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm12 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  "user-cog": <><circle cx="10" cy="8" r="4" /><path d="M3 21v-2a7 7 0 0 1 10-6.3m6.5 1.3.5 1.2 1.3.2-.9 1 .2 1.3-1.1-.6-1.1.6.2-1.3-.9-1 1.3-.2z" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>,
  wallet: <><rect x="2" y="5" width="20" height="15" rx="2" /><path d="M2 9h20m-5 5h2" /></>,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
  "chevron-down": <><path d="m6 9 6 6 6-6" /></>,
  "chevron-right": <><path d="m9 6 6 6-6 6" /></>,
  "panel-left-close": <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18m6-13-3 3 3 3" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  clock: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
  layers: <><path d="m12 2 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5m-18 5 9 5 9-5" /></>,
  audit: <><path d="M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8l-5-5z" /><path d="M16 3v5h5M8 13h8m-8 4h8" /></>,
};

export function UiIcon({ name, size = 18, strokeWidth = 1.8, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {iconShapes[name] || iconShapes.dashboard}
    </svg>
  );
}
