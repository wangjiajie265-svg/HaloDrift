"use strict";
const { analyze } = require("../web/core.js");
const fs = require("node:fs");
const rows = JSON.parse(fs.readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(analyze(rows)));
