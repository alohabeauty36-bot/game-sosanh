// usage: node sim.mjs config.json  -> prints simulation result JSON
import { simulate } from '../src/simulate.js';
import fs from 'fs';
const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const r = simulate(cfg);
console.log(JSON.stringify(r));
