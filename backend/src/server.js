/**
 * Starts the API:  npm start   (http://localhost:3000/api/v1)
 * Opens the SQLite database, fills it with the test data the first time,
 * then listens for requests from the frontend.
 */
import { CONFIG } from './config.js';
import { openDatabase, isEmpty } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { createApp, API_PREFIX } from './app.js';

if (CONFIG.isProduction && !process.env.JWT_SECRET) {
  console.error('JWT_SECRET must be set when NODE_ENV=production. Stopping.');
  process.exit(1);
}

const db = openDatabase(CONFIG.dbFile);
if (isEmpty(db)) {
  console.log('Empty database: loading the test data...');
  seedDatabase(db);
}
if (!process.env.JWT_SECRET) {
  console.warn('JWT_SECRET is not set: using the development secret. Set it outside local development.');
}

const server = createApp({ db }).listen(CONFIG.port, () => {
  console.log(`Hospital Management System API running at http://localhost:${CONFIG.port}${API_PREFIX}`);
  console.log(`Database: ${CONFIG.dbFile}`);
  console.log(`Allowed browser origins (CORS): ${CONFIG.corsOrigin.join(', ')}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
