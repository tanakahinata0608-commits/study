// 線で描く自作のアイコン(24×24)。
const PATHS = {
  back: ['M15 5l-7 7 7 7'],
  next: ['M9 5l7 7-7 7'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  plus: ['M12 5v14', 'M5 12h14'],
  minus: ['M5 12h14'],
  check: ['M5 13l4 4L19 7'],
  sort: ['M7 4v16', 'M3.5 16.5L7 20l3.5-3.5', 'M17 20V4', 'M13.5 7.5L17 4l3.5 3.5'],
  filter: ['M4 5h16l-6 7.5V19l-4-2v-4.500z'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  hanger: ['M10 6.5a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6 1v.9', 'M12 10.3L3.5 16a1.2 1.2 0 0 0 .7 2.2h15.6a1.2 1.2 0 0 0 .7-2.2z'],
  coords: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  settings: ['M4 7h9', 'M17 7h3', 'M15 5v4', 'M4 17h3', 'M11 17h9', 'M9 15v4'],
  camera: ['M4 8h3l2-3h6l2 3h3v11H4z', 'M12 10a3.5 3.5 0 1 0 .01 0z'],
  image: ['M4 5h16v14H4z', 'M4 16l5-5 5 5 3-3 3 3', 'M15.5 9h.01'],
  rotateLeft: ['M5 9a8 8 0 1 1-1 5', 'M4 4v5h5'],
  rotateRight: ['M19 9a8 8 0 1 0 1 5', 'M20 4v5h-5'],
  trash: ['M5 7h14', 'M9 7V4h6v3', 'M7 7l1 13h8l1-13'],
  edit: ['M4 20l1-4L16 5l3 3L8 19z', 'M14 7l3 3'],
  star: ['M12 4l2.4 5 5.4.7-4 3.8 1 5.4-4.800-2.600-4.800 2.600 1-5.400-4-3.800 5.400-.700z'],
  sun: ['M12 8a4 4 0 1 0 .01 0z', 'M12 2v3', 'M12 19v3', 'M2 12h3', 'M19 12h3', 'M5 5l2 2', 'M17 17l2 2', 'M19 5l-2 2', 'M7 17l-2 2'],
  cloud: ['M7 18a4 4 0 0 1-.5-8 5.500 5.500 0 0 1 10.6 1.200A3.500 3.500 0 0 1 17 18z'],
  rain: ['M7 14a4 4 0 0 1-.5-8 5.500 5.500 0 0 1 10.6 1.200A3.500 3.500 0 0 1 17 14z', 'M8 17l-1 3', 'M13 17l-1 3', 'M18 17l-1 3'],
  snow: ['M12 3v18', 'M4.2 7.500l15.600 9', 'M19.8 7.500l-15.600 9'],
  search: ['M10.500 4a6.500 6.500 0 1 0 .01 0z', 'M15.500 15.500L20 20'],
  download: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'],
  upload: ['M12 16V5', 'M7 9l5-5 5 5', 'M5 20h14'],
  info: ['M12 3a9 9 0 1 0 .01 0z', 'M12 11v6', 'M12 7.500h.01'],
};

const NS = 'http://www.w3.org/2000/svg';

export function icon(name) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon icon-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  for (const d of PATHS[name] || []) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
