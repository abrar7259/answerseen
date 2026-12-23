// Tiny JSON file database. Good for the first few hundred customers; move to Postgres later (see guide).
import fs from 'node:fs/promises';
import path from 'node:path';

const DIR = process.env.DATA_DIR || path.resolve('data');
const FILE = path.join(DIR, 'db.json');
const LIMIT = 1000;
let cache = null;
let writing = Promise.resolve();

async function load() {
  if (cache) return cache;
  try { cache = JSON.parse(await fs.readFile(FILE, 'utf8')); } catch { cache = { scans: [], audits: [], kits: [] }; }
  for (const k of ['scans', 'audits', 'kits']) cache[k] ||= [];
  return cache;
}

async function save() {
  await fs.mkdir(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(cache));
  await fs.rename(tmp, FILE);
}

export async function add(kind, item) {
  const db = await load();
  db[kind].unshift(item);
  db[kind] = db[kind].slice(0, LIMIT);
  writing = writing.then(save, save);
  await writing;
  return item;
}

export async function list(kind, n = 50) {
  const db = await load();
  return db[kind].slice(0, n);
}

export async function get(kind, id) {
  const db = await load();
  return db[kind].find((x) => x.id === id) || null;
}
