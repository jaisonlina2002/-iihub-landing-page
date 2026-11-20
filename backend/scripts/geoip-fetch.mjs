// Downloads the DB-IP "IP to City Lite" database (CC BY 4.0) to ./geoip, for a
// local run of Active sessions with cities: `npm run geoip:fetch`, then set
// GEOIP_DB_PATH=./geoip/dbip-city-lite.mmdb in .env. About 60 MB to download,
// 125 MB on disk; the folder is git-ignored. Production images fetch it at build
// time (see Dockerfile). Without the file the API shows networks, not cities.
import { createWriteStream, mkdirSync, renameSync, rmSync } from 'node:fs';
import { get } from 'node:https';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';

const dir = new URL('../geoip/', import.meta.url);
mkdirSync(dir, { recursive: true });
const month = (offset) => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - offset);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const fetchTo = (url, file) =>
  new Promise((resolve, reject) => {
    get(url, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      pipeline(res, createGunzip(), createWriteStream(file)).then(resolve, reject);
    }).on('error', reject);
  });

const tmp = new URL('dbip-city-lite.mmdb.part', dir);
for (const m of [month(0), month(1)]) {
  const url = `https://download.db-ip.com/free/dbip-city-lite-${m}.mmdb.gz`;
  try {
    console.log(`Downloading ${url} ...`);
    await fetchTo(url, tmp);
    renameSync(tmp, new URL('dbip-city-lite.mmdb', dir));
    console.log('Saved geoip/dbip-city-lite.mmdb. Set GEOIP_DB_PATH=./geoip/dbip-city-lite.mmdb in .env.');
    process.exit(0);
  } catch (error) {
    rmSync(tmp, { force: true });
    console.warn(`  ${m}: ${error.message}`);
  }
}
console.error('Could not download the city database; the API will show networks instead of cities.');
process.exit(1);
