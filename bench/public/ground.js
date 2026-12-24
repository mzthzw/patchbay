// Before the first paint, so a dark page never flashes white.
(function () {
  var want = "system";
  try { want = localStorage.getItem("patchbay.ground") || "system"; } catch (e) {}
  document.documentElement.dataset.ground = want === "light" || want === "dark" ? want : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
})();
