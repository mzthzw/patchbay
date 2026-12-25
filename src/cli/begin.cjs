// The first file read, before anything else is known to be here. It is written so that an old Node can read it too, and say
// that it is old: Node before 21 cannot open a file with no ending, and before 22.18 no TypeScript.
var fs = require("fs"), path = require("path"), root = path.join(__dirname, "../.."), have = process.versions.node.split(".").map(Number);
function stop(says, next) { console.error(says + (next ? "\n\nnext: " + next : "")); process.exit(2); }
if (have[0] < 22 || (have[0] === 22 && have[1] < 18)) stop("Patchbay needs Node 22.18 or newer; this is " + process.versions.node + ". Get it from https://nodejs.org");
if (!fs.existsSync(path.join(root, "node_modules/yaml"))) stop("The packages it is made with are not here yet.", "npm install");
require("module").enableCompileCache();
import("./strip.js").then(function () { return import("./places.ts"); }).then(function (m) { process.env.PATH = m.withUsual(); return import("./main.ts"); }).then(function (m) { return m.main(process.argv.slice(2)); })
  .then(function (code) { process.exit(code); }, function (e) { if (/MODULE_NOT_FOUND/.test(e.code || "")) stop("Some of the packages it is made with are not here.", "npm install"); stop(e.message); });
