// Before the first paint: the ground, so a dark page never flashes white, and how the application comes up.
(function () {
  var d = document.documentElement, want = "system", day = "", open = "", start = "none", calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  try { want = localStorage.getItem("patchbay.ground") || "system"; } catch (e) {}
  d.dataset.ground = want === "light" || want === "dark" ? want : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  // Once in full each day, short after that, only the mark in the bar when the address is inside, and nothing in a tab that was open already.
  try { day = localStorage.getItem("patchbay.day") || ""; open = sessionStorage.getItem("patchbay.open") || ""; } catch (e) { open = "1"; }
  if (!open) start = calm ? "fade" : location.pathname !== "/" ? "plug" : day === new Date().toDateString() ? "short" : "day";
  var ask = /[?&]start=([^&]*)/.exec(location.search); if (ask) start = /^(short|plug|fade|none)/.test(ask[1]) ? ask[1].split(",")[0] : "day";
  if (start !== "none") d.dataset.start = start;
})();
