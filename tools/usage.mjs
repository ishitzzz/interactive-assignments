#!/usr/bin/env node
// Print the per-call counter for a day: node tools/usage.mjs [YYYY-MM-DD]
import { usageToday } from '../lib/usage.js';
const u = usageToday(process.argv[2]);
console.log(JSON.stringify(u, null, 1));
