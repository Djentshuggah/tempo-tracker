const shapes = {
  History:'M3 5v6h6 M4 10a8.5 8.5 0 1 1 1 7 M12 7v5l3 2',
  LayoutDashboard:'M4 4h6v8H4z M14 4h6v5h-6z M4 16h6v4H4z M14 13h6v7h-6z',
  Settings:'M4 6h9m4 0h3M4 12h3m4 0h9M4 18h10m4 0h2 M13 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M7 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M14 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  CalendarDays:'M4 6h16v15H4z M4 10h16M8 3v5m8-5v5M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1',
  CalendarCheck2:'M4 6h16v15H4z M4 10h16M8 3v5m8-5v5M9 15l2 2 4-4',
  Target:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 12h.1',
  Pencil:'M4 20l1-5L17 3l4 4L9 19zM14 6l4 4',
  Plus:'M4 12h16M12 4v16',Minus:'M4 12h16',
  Clock:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 6v6l4 2',
  ChevronLeft:'M15 5l-7 7 7 7',ChevronRight:'M9 5l7 7-7 7',ChevronDown:'M5 9l7 7 7-7',
  Dumbbell:'M5 19L19 5M3 14l7 7M6 11l7 7m-2-12 7 7m-4-10 7 7',
  HeartPulse:'M12 21Q-1 11 4 6Q8 2 12 7Q16 2 20 6Q25 11 12 21M6 12h3l2-3 2 6 2-3h3',
  Bike:'M2 16a4 4 0 1 0 8 0a4 4 0 1 0-8 0M14 16a4 4 0 1 0 8 0a4 4 0 1 0-8 0M6 16l4-8 4 8H6M10 8h5m3 8L14 4h3',
  Activity:'M2 13h5l4-9 3 16 3-7h5',
  Check:'M4 12l5 6L20 6',X:'M5 5l14 14M19 5L5 19',
  Trash2:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  ListFilter:'M3 6h18M6 12h12M9 18h6',
  Lotus:'M12 20Q2 20 2 9Q11 9 12 20Q13 9 22 9Q22 20 12 20M7 10l5-7 5 7',
  Shoe:'M3 7q4 4 8 0l5 6q6 0 6 6H3zM4 16h16M13 10l-2 2'
}
export function icon(name,size=20){
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${shapes[name]}"/></svg>`
}
