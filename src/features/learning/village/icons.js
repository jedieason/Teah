const paths = {
    walk: '<circle cx="14" cy="4" r="2"/><path d="m7 21 3-5 1-5 2-3 3 4 4 1m-15-1 2-3 6-1m-2 6 5 3 1 5"/>',
    overview: '<path d="m2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3Zm6-3v15m8-12v15"/>',
    jump: '<path d="m5 10 7-7 7 7M12 4v13M5 21h14"/>',
    play: '<path fill="currentColor" stroke="none" d="M5 4.7c0-1.6 1.65-2.4 3-1.59l12 7.27a1.9 1.9 0 0 1 0 3.24L8 20.89c-1.35.81-3 0-3-1.59Z"/>',
    pause: '<path stroke-width="4.2" d="M7.5 5v14m9-14v14"/>',
    moon: '<path d="M20.9 13.2A9 9 0 1 1 10.8 3a7.1 7.1 0 0 0 10.1 10.2Z"/><path d="M17 2v6m-3-3h6"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    motion: '<path d="M3 8h11a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 0-2.5-2.5M4 16h10a3 3 0 1 1-3 3"/>',
    still: '<path d="M4 8h4m2 4H3m3 4h8a3 3 0 1 1-3 3m3-11a3 3 0 1 0-3-3m5 7h3a2.5 2.5 0 1 0-2.5-2.5M3 3l18 18"/>',
    prev: '<path d="m14 5-7 7 7 7"/>',
    next: '<path d="m10 5 7 7-7 7"/>',
    close: '<path d="m5 5 14 14M19 5 5 19"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-5m0-4v.3"/>'
};
const icon = (id) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${paths[id]}</svg>`;
const control = (id, name, sym) => `<button type="button" data-act="${id}" aria-label="${name}" title="${name}">${icon(sym)}</button>`;
paths.plus = '<path d="M5 12h14M12 5v14"/>';
paths.minus = '<path d="M5 12h14"/>';
paths.center = '<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/><circle cx="12" cy="12" r="3"/>';
paths.eye = '<path d="M2 12Q12 -2 22 12Q12 26 2 12"/><circle cx="12" cy="12" r="3"/>';
const art = {
    crest: '<path d="M20 1 38 7 36 27Q32 34 20 40Q8 34 4 27L2 7Z" fill="#d5a04b"/><path d="M20 4 35 9 33 26Q29 32 20 36Q11 32 7 26L5 9Z" fill="#237670"/><path d="M20 5v31L7 26 5 9Z" fill="#164a42"/><path fill="#ffe1a1" d="M10 26V13h3v3h3v-3h2v6h4v-6h2v3h3v-3h3v13h-7v-3a3 3 0 0 0-6 0v3Z"/><path d="M20 7v9m0-8 6 1-6 3" stroke="#ffbd53" stroke-width="1.5" fill="#ffbe4f"/>',
    food: '<path fill="#bc7828" d="m12 4 16-1-3 9Q46 37 22 37H10Q-4 34 14 12Z"/><path fill="#efaf47" d="M13 13h11c6 8 12 21-4 21H9Q3 30 13 13m0-10 12 2-2 6-7-1Z"/><path d="m12 11 14 1M12 15l14-1" stroke="#88461d" stroke-width="3"/><path d="m12 31 8-12m-5 6-1-4m4 2 4-1m-7 5 4 1" stroke="#ffeb96" stroke-width="2.3" stroke-linecap="round"/><path d="M27 37 37 16m-4 8-1-7m-2 12-2-6m4 4 6-5m-8 10 6-4" stroke="#ffca4f" stroke-width="2.5" stroke-linecap="round"/>',
    people: '<path d="M22 33v-9l5-6h7l5 6v9" fill="#dc7542"/><rect x="24" y="9" width="12" height="13" rx="4" fill="#ffba83"/><path fill="#873e21" d="M23 16V9h4V6h8v3h3v7l-6-4Z"/><path d="M2 36V26l7-5h12l7 5v10" fill="#5fbad0"/><path d="M9 23h12l-6 6Z" fill="#fff1be"/><rect x="7" y="9" width="16" height="15" rx="4" fill="#ffce91"/><path d="M5 19V9l3-3h13l4 4v9l-4-1-2-7-8 4H9v4Z" fill="#945328"/><path d="M3 10h23v3H3zm4-1V6l3-3h9l3 3v3Z" fill="#ffc94c"/><path d="M12 16v3m6-3v3" stroke="#57291c" stroke-width="2"/>',
    book: '<path d="M2 9q8-4 18 2 10-6 18-2v24q-10-3-18 3-8-6-18-3Z" fill="#a86e38"/><path d="M4 6q8-2 16 3 8-5 16-3v24q-8-2-16 3-8-5-16-3Z" fill="#ffdb92"/><path d="M20 9q8-5 16-3v24q-8-2-16 3Z" fill="#fff3c6"/><path d="M26 6v14l3-2 3 1V5" fill="#e05c43"/><path d="m8 14 8 2m-8 3 8 2m-8 3 6 1" stroke="#a26b39" stroke-width="1.8"/>'
};
const svg = (id) => `<svg class="art" viewBox="0 0 40 41" aria-hidden="true">${art[id]}</svg>`;
export { icon, control, svg };
