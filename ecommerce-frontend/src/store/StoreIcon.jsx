const paths = {
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 12a2 2 0 0 0 4 0",
  shield: "M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Zm-3-10 2 2 4-4",

  wallet: "M3 6h17a1 1 0 0 1 1 1v12H4a1 1 0 0 1-1-1V6Zm0 1V5l15-3v4m3 4h-6v5h6m-3-2.5h.01",
  document: "M5 2h10l4 4v16H5zM15 2v5h4M8 12h8m-8 4h8",
  refresh: "M20 8a8 8 0 0 0-14-3L3 8m0-5v5h5m-4 8a8 8 0 0 0 14 3l3-3m-5 0h5v5",
  alert: "M12 3 2 20h20L12 3Zm0 6v4m0 4h.01",

  search: "M21 21l-4.5-4.5M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  user: "M20 21H4v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5zM16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  heart: "M20.8 4.8a5 5 0 0 0-7 0L12 6.6l-1.8-1.8a5 5 0 0 0-7 7L12 21l8.8-9.2a5 5 0 0 0 0-7Z",
  cart: "M2 3h3l3 12h11l3-9H6m3 13h.01M18 19h.01M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  menu: "M3 6h18M3 12h18M3 18h18",
  chevron: "m9 5 7 7-7 7",
  laptop: "M4 5h16v12H4zM4 17l-2 3h20l-2-3",
  phone: "M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm3 17h2",
  audio: "M3 14v-3a9 9 0 1 1 18 0v3M3 13h3v7H4a1 1 0 0 1-1-1zm15 0h3v6a1 1 0 0 1-1 1h-2z",
  mouse: "M12 2a7 7 0 0 1 7 7v6a7 7 0 0 1-14 0V9a7 7 0 0 1 7-7Zm0 0v8",
  keyboard: "M2 6h20v12H2zM6 10h1m3 0h1m3 0h1m3 0h1M6 14h1m3 0h5m3 0h1",
  monitor: "M2 4h20v13H2zM8 21h8m-4-4v4",
  disk: "M5 3h14l3 12v5H2v-5zm-3 12h20m-5 2.5h1",
  game: "M7 7h10c3 0 5 3 5 8v2c0 2-2 2-3 1l-4-4H9l-4 4c-1 1-3 1-3-1v-2c0-5 2-8 5-8Zm0 2v4m-2-2h4m7 0h.01m3 1h.01",
  bolt: "m13 2-9 12h7l-1 8 10-13h-7z",
  tag: "M3 12 12 3h8l1 8-10 10zM17 7h.01",
  star: "m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z",
  box: "M3 6l9-4 9 4v12l-9 4-9-4zM3 6l9 5 9-5m-9 5v11",
  truck: "M3 5h11v12H3zM14 9h4l3 4v4h-7m-8 0h2m8 0h2m-10 0a2 2 0 1 0 4 0m6 0a2 2 0 1 0 4 0",
  store: "M3 10h18M5 10v11h14V10M3 10l2-7h14l2 7M9 21v-7h6v7M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0",
  logout: "M10 17l5-5-5-5m5 5H3m9-9h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7",
};

export default function StoreIcon({ name, size = 24 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={paths[name] ?? paths.box} />
  </svg>;
}
