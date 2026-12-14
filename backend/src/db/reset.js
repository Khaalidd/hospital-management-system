/**
 * Deletes all data and loads the test data again:  npm run db:reset
 * Safe to run while the server is running. Dates in the test data are
 * relative to today, so a reset also brings them up to date.
 */
import { CONFIG } from '../config.js';
import { openDatabase, recreateSchema } from './database.js';
import { seedDatabase } from './seed.js';

const db = openDatabase(CONFIG.dbFile);
recreateSchema(db);
seedDatabase(db);
const n = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
console.log(`Database reset: ${CONFIG.dbFile}`);
console.log(`  ${n('users')} users, ${n('departments')} departments, ${n('doctors')} doctors, `
  + `${n('patients')} patients, ${n('appointments')} appointments, ${n('medical_records')} records, ${n('invoices')} invoices`);
db.close();
