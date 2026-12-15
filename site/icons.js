/* PocketMind icon registry — custom SVG icons, zero emoji UI (UMD).
   Same Bangees system as the hub/CutLab: 24px grid, 1.8 stroke,
   rounded caps/joins, currentColor. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.PocketIcons = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var F = ' fill="currentColor" stroke="none"';
  var ICONS = {
    brain: '<path d="M9.5 4.2A3.4 3.4 0 0 0 6 7.4c-1.7.5-2.8 2-2.8 3.9 0 1.2.5 2.3 1.4 3A3.6 3.6 0 0 0 8 19.6c.8 0 1.5-.6 1.5-1.5V6.2c0-1 .1-1.5 0-2Z"/><path d="M14.5 4.2A3.4 3.4 0 0 1 18 7.4c1.7.5 2.8 2 2.8 3.9 0 1.2-.5 2.3-1.4 3a3.6 3.6 0 0 1-3.4 5.3c-.8 0-1.5-.6-1.5-1.5V6.2c0-1-.1-1.5 0-2Z"/><path d="M12 4v16"/><circle cx="8.6" cy="10" r="1.05"' + F + '/><circle cx="15.4" cy="13.4" r="1.05"' + F + '/><path d="M8.6 10h2.2M13.2 13.4h1.1"/>',
    phone: '<rect x="7" y="2.8" width="10" height="18.4" rx="2.4"/><path d="M10.6 18.6h2.8"/>',
    chat: '<path d="M21 11.8a8.2 8.2 0 0 1-8.2 8.2c-1.3 0-2.6-.3-3.7-.9L3.5 20.5l1.5-5.2A8.2 8.2 0 1 1 21 11.8Z"/><path d="M8.4 10.2h7.2M8.4 13.6h4.6"/>',
    doc: '<path d="M6.5 2.8h7L18.5 8v12.2a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 20.2V4.3A1.5 1.5 0 0 1 6.5 2.8Z"/><path d="M13.5 2.8V8h5"/><path d="M8.6 12.6h6.8M8.6 16h4.8"/>',
    mic: '<rect x="9" y="2.8" width="6" height="11.4" rx="3"/><path d="M5.8 11.4a6.2 6.2 0 0 0 12.4 0"/><path d="M12 17.6V21M8.6 21h6.8"/>',
    send: '<path d="M21 3.5 10.8 13.7"/><path d="M21 3.5 14.4 21l-3.6-7.3L3.5 10.1Z"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.4"' + F + '/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    gear: '<path d="M4 7h9M17.5 7H20M4 12h3.5M12 12h8M4 17h11M19.5 17H20"/><circle cx="15.2" cy="7" r="2.3"/><circle cx="9.8" cy="12" r="2.3"/><circle cx="17.2" cy="17" r="2.3"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    download: '<path d="M12 3.5v11M7.2 10.4 12 15.2l4.8-4.8"/><path d="M4 17.5v1.7A1.8 1.8 0 0 0 5.8 21h12.4a1.8 1.8 0 0 0 1.8-1.8v-1.7"/>',
    check: '<path d="m4.5 12.5 5 5L19.5 6.5"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.2 12.4 2.6 2.6 5-5.4"/>',
    alert: '<path d="M12 4 2.8 20h18.4Z"/><path d="M12 10v4.4"/><path d="M12 17.4h.01" stroke-width="2.6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.8h.01" stroke-width="2.6"/>',
    speaker: '<path d="M4 9.5v5h3.4L12.5 19V5L7.4 9.5Z"/><path d="M15.6 9.4a4 4 0 0 1 0 5.2M18.2 6.8a7.6 7.6 0 0 1 0 10.4"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2.2"/><path d="M5.5 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v.5"/>',
    trash: '<path d="M4 6.5h16M9.5 6V4.2A1.2 1.2 0 0 1 10.7 3h2.6a1.2 1.2 0 0 1 1.2 1.2V6"/><path d="M6 6.5l1 13a2 2 0 0 0 2 1.8h6a2 2 0 0 0 2-1.8l1-13"/><path d="M10 10.5v6M14 10.5v6"/>',
    database: '<ellipse cx="12" cy="5.4" rx="7.6" ry="2.9"/><path d="M4.4 5.4v13.2c0 1.6 3.4 2.9 7.6 2.9s7.6-1.3 7.6-2.9V5.4"/><path d="M4.4 12c0 1.6 3.4 2.9 7.6 2.9s7.6-1.3 7.6-2.9"/>',
    sparkles: '<path d="M11 3.5l1.7 5 5 1.7-5 1.7L11 17l-1.7-5.1-5-1.7 5-1.7Z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z"/>',
    bulb: '<path d="M9.5 18.5h5M10.4 21.2h3.2"/><path d="M12 3a6.2 6.2 0 0 1 3.6 11.2c-.7.5-1.1 1.2-1.1 2.3h-5c0-1.1-.4-1.8-1.1-2.3A6.2 6.2 0 0 1 12 3Z"/>',
    list: '<path d="M9 6.2h11M9 12h11M9 17.8h11"/><path d="M4.2 6.2h.01M4.2 12h.01M4.2 17.8h.01" stroke-width="2.8"/>',
    pen: '<path d="M4 20l1-4L16.6 4.4a2.1 2.1 0 0 1 3 3L8 19Z"/><path d="m14.8 6.2 3 3"/>',
    languages: '<path d="M4.5 5.5h8M8.5 3.5v2c0 4-2.2 7.4-5.2 9.4M6 8.6c1.2 2.6 3.4 4.8 6.2 6"/><path d="m13.4 20.5 4.1-9.5 4.1 9.5M14.9 17h5.2"/>',
    spell: '<path d="m4.5 16.5 3.4-9 3.4 9M5.7 13.6h4.4"/><path d="m14.8 16.8 2 2 4-4.4"/>',
    feather: '<path d="M19.5 4.5c-5.5.4-10.4 3.4-12.6 8.7-.9 2.2-1.4 4.8-1.4 7.3 2.5 0 5.1-.5 7.3-1.4 5.3-2.2 8.3-7.1 8.7-12.6Z"/><path d="M5.5 20.5c2.5-5.5 6.5-9.5 11-12"/>',
    zap: '<path d="M13.2 2.8 5 13.4h5.4L9.6 21.2l8.4-10.6h-5.6Z"/>',
    rocket: '<path d="M12 15.5c4.8-1.8 7-6.4 7-12-5.6 0-10.2 2.2-12 7l-2.6 1L6 13.1l1.6 1.6-1.6 4.9 2.6-2.6Z"/><circle cx="14.6" cy="9.4" r="1.9"/><path d="M5.2 15.2c-1.2.4-2.2 2-2.4 4.2 2.2-.2 3.8-1.2 4.2-2.4"/>',
    wifi: '<path d="M2.8 9.2a14 14 0 0 1 18.4 0M5.8 12.8a9.4 9.4 0 0 1 12.4 0M8.9 16.2a4.8 4.8 0 0 1 6.2 0"/><path d="M12 19.6h.01" stroke-width="2.8"/>',
    wifiOff: '<path d="M3 3l18 18"/><path d="M8.9 16.2a4.8 4.8 0 0 1 4-1.2M5.8 12.8a9.4 9.4 0 0 1 3-2M12.4 6.4c3.2.1 6.3 1.1 8.8 2.8"/><path d="M12 19.6h.01" stroke-width="2.8"/>',
    plane: '<path d="M10.4 13.6 3.5 11l1.6-1.7 5.6 1.4 3.5-5.4a1.9 1.9 0 0 1 3.1 2.1l-3.5 5.4 2.1 5.3-1.7 1.4-3.8-6Z"/><path d="M6.2 17.8 4.8 21l3.2-1.4"/>',
    shield: '<path d="M12 3 5 5.4v5.4c0 4.6 2.9 8.2 7 10.2 4.1-2 7-5.6 7-10.2V5.4Z"/><path d="m8.8 11.8 2.3 2.3 4.2-4.6"/>',
    arrowRight: '<path d="M4.5 12h15M14.8 6.5l5.5 5.5-5.5 5.5"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.9 1.8-1.8 0-.7-.4-1.1-.4-1.8 0-.8.7-1.4 1.6-1.4h1.6A4.4 4.4 0 0 0 21 11.1c0-4.2-4-7.6-9-7.6Z"/><circle cx="7.6" cy="10" r="1.15"' + F + '/><circle cx="11" cy="6.8" r="1.15"' + F + '/><circle cx="15.4" cy="8.4" r="1.15"' + F + '/>',
    type: '<path d="M5 6.5V4.8A.8.8 0 0 1 5.8 4h12.4a.8.8 0 0 1 .8.8v1.7"/><path d="M12 4v15.4M8.8 19.8h6.4"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2.2"/><rect x="10" y="10" width="4" height="4" rx="1"/><path d="M9 6V3M15 6V3M9 21v-3M15 21v-3M6 9H3M6 15H3M21 9h-3M21 15h-3"/>',
    gauge: '<path d="M4 15.5a8.5 8.5 0 1 1 16 0"/><path d="m12 15.5 4.2-4.6"/><path d="M3.4 19.4h17.2"/>',
    hardDrive: '<path d="M4.2 13.2 6.4 5.6A2 2 0 0 1 8.3 4.2h7.4a2 2 0 0 1 1.9 1.4l2.2 7.6"/><rect x="3" y="13.2" width="18" height="6.6" rx="1.8"/><path d="M6.6 16.5h.01" stroke-width="2.8"/><path d="M10.4 16.5h6.4"/>',
    layers: '<path d="m12 3 9 4.8-9 4.8-9-4.8Z"/><path d="m3.8 12.6 8.2 4.4 8.2-4.4M3.8 16.8l8.2 4.4 8.2-4.4"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20.4 3.6v4h-4"/>',
    search: '<circle cx="11" cy="11" r="6.8"/><path d="m20.6 20.6-4.7-4.7"/>',
    upload: '<path d="M12 15.5v-11M7.2 8.6 12 3.8l4.8 4.8"/><path d="M4 17.5v1.7A1.8 1.8 0 0 0 5.8 21h12.4a1.8 1.8 0 0 0 1.8-1.8v-1.7"/>'
  };

  function icon(name, size, cls) {
    var body = ICONS[name] || ICONS.info;
    size = size || 20;
    return '<svg class="ic' + (cls ? " " + cls : "") + '" width="' + size +
      '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      body + "</svg>";
  }

  /* Hydrate static placeholders: <span data-icon="brain" data-icon-size="22"> */
  function hydrate(scope) {
    var rootEl = scope || (typeof document !== "undefined" ? document : null);
    if (!rootEl || !rootEl.querySelectorAll) return 0;
    var n = 0;
    rootEl.querySelectorAll("[data-icon]").forEach(function (el) {
      el.innerHTML = icon(el.getAttribute("data-icon"),
        parseInt(el.getAttribute("data-icon-size") || "20", 10));
      n++;
    });
    return n;
  }

  return { ICONS: ICONS, icon: icon, hydrate: hydrate };
});
