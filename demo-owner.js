// The owner's phone on the landing page (demo.html?embed): the real app's Home screen, drawn from what
// happens in the demo chat. Copied from web/src/screens/Home.tsx and lib/art.tsx, so keep them alike.
// The pitch film (demo.html without ?embed) keeps its own message feed in app.js.
(function () {
  if (!new URLSearchParams(location.search).has("embed")) return;
  const Store = globalThis.SKStore;
  const ART = {
    quiet: '<ellipse cx="100" cy="74" rx="78" ry="54" fill="var(--color-border-yellow)" stroke="none" opacity="0.22"/><path d="M22 124h156"/><path d="M74 60h44l-6 58H80z" fill="var(--color-background-card)"/><path d="M75.5 74h41l-4.5 44H80z" fill="var(--color-border-orange)"/><path d="M88 84l2 24M104 84l-2 24"/><path d="M86 48c-6-7 6-11 0-19M98 48c-6-7 6-11 0-19M110 48c-6-7 6-11 0-19"/><ellipse cx="96" cy="121" rx="30" ry="4" fill="var(--color-border-teal)"/><circle cx="146" cy="112" r="11" fill="var(--color-border-yellow)"/><path d="M142 109h.1M149 107h.1M146 115h.1" stroke-width="3"/><path d="M46 53v10M41 58h10"/><path d="M146 57v10M141 62h10"/>',
    bag: '<path d="M14 24h36l5 34H9z" fill="var(--color-border-orange)"/><path d="M23 32V19a9 9 0 0 1 18 0v13"/>',
    money: '<path d="M6 24h44v28H6z" fill="var(--color-border-green)"/><circle cx="28" cy="38" r="8" fill="var(--color-background-card)"/><path d="M24.5 34.5h7M24.5 38h7M28.5 38h-3l5 5"/><circle cx="49" cy="51" r="9" fill="var(--color-border-yellow)"/><path d="M13 17h40v24"/>',
    parcel: '<path d="M8 24l24-11 24 11v25L32 60 8 49z" fill="var(--color-border-yellow)"/><path d="M8 24l24 11 24-11M32 35v25M20 18.5l24 11v9"/>',
    bubble: '<path d="M12 12h34a7 7 0 0 1 7 7v17a7 7 0 0 1-7 7H28L16 54V43h-4a7 7 0 0 1-7-7V19a7 7 0 0 1 7-7z" fill="var(--color-border-pink)"/><path d="M17 28h.1M29 28h.1M41 28h.1" stroke-width="5"/>',
  };
  const ICONS = {
    order: '<path d="M16 10a4 4 0 0 1-8 0"/><path d="M3.103 6.034h17.794"/><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z"/>',
    chat: '<path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/>',
    menu: '<path d="M4 5h16M4 12h16M4 19h16"/>',
  };
  const icon = (name) => `<svg class="oa-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const rupees = (n) => "₹" + Number(n).toLocaleString("en-IN");

  for (const href of ["assets/fonts.css", "assets/shopkeep-theme.css"]) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    document.head.appendChild(link);
  }
  const home = document.createElement("div");
  home.className = "oa";
  const screen = document.querySelector(".screen.wa");
  screen.dataset.astryxTheme = "shopkeep";
  screen.appendChild(home);

  let minutes = 72; // the demo's clock, 1:12 AM
  let alerts = []; // newest first

  const stat = (art, label, value, isUrgent) =>
    `<div class="oa-card oa-stat${isUrgent ? " urgent" : ""}"><svg viewBox="4 8 56 54" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">${ART[art]}</svg><span>${label}</span><b>${value}</b></div>`;
  const ago = (at) => {
    const m = minutes - at;
    return m < 1 ? "now" : m < 60 ? m + "m" : Math.floor(m / 60) + "h";
  };

  function render() {
    const { orders, messages } = Store.load();
    const sold = orders.filter((o) => ["confirmed", "dispatched", "delivered"].includes(o.status));
    const review = orders.filter((o) => o.status === "review").length;
    const waiting = messages.filter((m) => m.status === "open").length;
    home.innerHTML = `
      <div class="oa-bar"><b>Pitchside</b>${icon("menu")}</div>
      <div class="oa-head"><h3>Good morning, Arun</h3><p>Here's how your shop is doing today.</p></div>
      <div class="oa-body">
        <div class="oa-stats">
          ${stat("bag", "Orders today", orders.length)}
          ${stat("money", "Paid today", rupees(sold.reduce((sum, o) => sum + o.amount, 0)))}
          ${stat("parcel", "COD to review", review, review > 0)}
          ${stat("bubble", "Chats needing you", waiting, waiting > 0)}
        </div>
        <div class="oa-card oa-activity">
          <h4>Activity</h4>
          ${alerts.length
            ? alerts.map((a) => `<div class="oa-row">${icon(a.icon)}<div><b>${esc(a.title)}</b>${a.body ? `<span>${esc(a.body)}</span>` : ""}</div><time>${ago(a.at)}</time></div>`).join("")
            : `<div class="oa-empty"><svg viewBox="16 8 168 122" aria-hidden="true">${ART.quiet}</svg><b>Nothing yet</b><span>New orders, payments and chats that need you will show up here.</span></div>`}
        </div>
      </div>`;
  }

  addEventListener("sk:alert", (e) => {
    alerts.unshift({ ...e.detail, at: minutes });
    render();
  });
  addEventListener("sk:clock", (e) => {
    minutes = e.detail.minutes;
    render();
  });
  addEventListener("sk:reset", () => {
    alerts = [];
    render();
  });
  Store.subscribe(render);
  render();
})();
