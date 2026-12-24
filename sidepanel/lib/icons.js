// T42 The icons of the panel: one stroked path each on a 24 x 24 grid, drawn in the text color. Always decorative: the
// control next to one carries the name.
const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

const PATHS = {
  record: circle(12, 12, 9) + circle(12, 12, 3) + circle(12, 12, 1),
  stop: 'M7 7h10v10H7z',
  context: 'M4 5h16M4 12h9M4 19h7' + circle(17, 16, 3) + 'M19.2 18.2 22 21',
  generate: 'M11 4l1.9 5.1L18 11l-5.1 1.9L11 18l-1.9-5.1L4 11l5.1-1.9zM19 3v4M17 5h4M19 17v4M17 19h4',
  automation: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  tools: 'M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8 6.2 21l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.5-.5-.5-2.5z',
  settings: `M10.1 4.8 10.4 2.1 13.6 2.1 13.9 4.8 15.7 5.6 17.9 3.9 20.1 6.1 18.4 8.3 19.2 10.1 21.9 10.4 21.9 13.6 19.2 13.9 18.4 15.7 20.1 17.9 17.9 20.1 15.7 18.4 13.9 19.2 13.6 21.9 10.4 21.9 10.1 19.2 8.3 18.4 6.1 20.1 3.9 17.9 5.6 15.7 4.8 13.9 2.1 13.6 2.1 10.4 4.8 10.1 5.6 8.3 3.9 6.1 6.1 3.9 8.3 5.6z${circle(12, 12, 3)}`,
  sun: `${circle(12, 12, 4)}M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4`,
  moon: 'M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z',
  info: `${circle(12, 12, 9)}M12 11v5M12 8v.01`,
  edit: 'M16.5 3.5l4 4L8 20l-5 1 1-5zM14 6l4 4',
  close: 'M6 6l12 12M18 6 6 18',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3',
  plus: 'M12 5v14M5 12h14',
  check: 'M20 6 9 17l-5-5',
  chevron: 'M9 6l6 6-6 6',
  grip: 'M9 6v.01M9 12v.01M9 18v.01M15 6v.01M15 12v.01M15 18v.01',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  upload: 'M12 16V5M7 9l5-5 5 5M4 20h16',
  refresh: 'M20 11a8 8 0 1 0-2 6M20 4v7h-7',
  eye: `M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z${circle(12, 12, 3)}`,
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  open: 'M4 7V5h6l2 3h8v3M4 7v12h14l3-8H7l-3 8',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2',
  review: `${circle(10.5, 10.5, 6.5)}M20 20l-4.6-4.6M8 10.5l2 2 3.5-3.5`,
  target: `${circle(12, 12, 7)}M12 2v5M12 17v5M2 12h5M17 12h5`,
  bug: 'M8 9a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM8 11h8M4 8l4 2M4 13h4M5 19l3.5-3M20 8l-4 2M20 13h-4M19 19l-3.5-3M9.5 5.5 8 3M14.5 5.5 16 3',
  compare: 'M4 4h6v16H4zM14 4h6v16h-6z',
};

/** The HTML parser puts it in the SVG namespace; every icon is a copy. */
const EMPTY = new DOMParser().parseFromString('<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path/></svg>', 'text/html').querySelector('svg');

/** @param {keyof typeof PATHS} name */
export function icon(name) {
  const svg = /** @type {SVGElement} */ (document.importNode(EMPTY, true));
  svg.classList.add(`icon-${name}`);
  svg.querySelector('path').setAttribute('d', PATHS[name]);
  return svg;
}
