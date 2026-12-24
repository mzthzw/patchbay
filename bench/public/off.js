// Looks every two seconds whether Patchbay is there again, and opens the address that was asked for.
setInterval(function () { if (!document.hidden) fetch("/", { method: "HEAD", cache: "no-store" }).then(function (r) { if (r.ok) location.reload(); }, function () {}); }, 2000);
