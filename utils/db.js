const fs = require('fs');
const path = require('path');

// JSON file storage (no database needed on Wispbyte). Keep data/ persistent.
const DATA_DIR = path.join(__dirname, '..', 'data');
const TRANSCRIPT_DIR = path.join(DATA_DIR, 'transcripts');
fs.mkdirSync(TRANSCRIPT_DIR, { recursive: true });

const DB_FILE = path.join(DATA_DIR, 'tickets.json');
const db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : { counter: 0, tickets: {} };

const saveDb = () => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
const transcriptFile = (id) => path.join(TRANSCRIPT_DIR, `ticket-${id}.json`);

module.exports = { db, saveDb, transcriptFile };