# Deploying for free

This guide puts the app online for free, with no credit card, on **[Render](https://render.com)**:

| Part | Render service | Free-tier price | Address you get |
| --- | --- | --- | --- |
| `backend/` (API + SQLite) | Web Service | free | `https://<backend-name>.onrender.com` |
| `frontend/` (static files) | Static Site | free | `https://<frontend-name>.onrender.com` |

Both parts deploy from one GitHub repository. Total time is about 20 minutes.

## 0. What the code already handles

The four things that stop a local app from working online are already handled in the code. You only set values.

| Blocker | What the code does | What you set |
| --- | --- | --- |
| 1. The frontend looks for the API on port 3000 of its own host | `frontend/js/core/config.js` reads the backend address from the `hms-api-origin` meta tag in `frontend/index.html`. When the tag is empty, it uses port 3000 as before (local development). | The backend URL in the meta tag (step 3) |
| 2. SQLite needs a disk | The database file is `DB_FILE` (default `backend/data/hms.sqlite`). It is created and seeded on start. | Nothing on Render free (see "Limits" below) |
| 3. JWT secret | `JWT_SECRET` signs the login tokens. With `NODE_ENV=production` the server **refuses to start** without one, so you cannot forget it. | `JWT_SECRET` (step 2) |
| 4. CORS open to everyone | `CORS_ORIGIN` lists the browser origins allowed to call the API, comma-separated. Spaces and trailing slashes are ignored. | `CORS_ORIGIN` = the frontend URL (step 5) |

The port comes from `PORT`, which Render sets for you.

## 1. Put the project on GitHub

1. Create a free account at <https://github.com> if you don't have one.
2. Create a new repository (for example `hospital-management-system`). Public or private both work.
3. Upload the project, keeping the `backend/`, `frontend/` and `docs/` folders at the top of the repository:
   - **With git:** in the `hospital-management-system` folder run
     ```bash
     git init
     git add .
     git commit -m "Hospital Management System"
     git branch -M main
     git remote add origin https://github.com/<you>/hospital-management-system.git
     git push -u origin main
     ```
   - **Without git:** on the empty repository page choose **uploading an existing file**, drag the *contents* of the unzipped `hospital-management-system` folder into it (not the zip, and not `node_modules` folders if you have them), then **Commit changes**.

`backend/data/` (the local database) and `node_modules/` are listed in `.gitignore`, so they are not uploaded.

## 2. Deploy the backend (Render Web Service)

1. Sign up at <https://render.com> with your GitHub account (no card needed).
2. **New → Web Service**, connect GitHub, and pick your repository.
3. Fill in:

   | Field | Value |
   | --- | --- |
   | Name | `hms-api` (or any name; it becomes the URL) |
   | Root Directory | `backend` |
   | Runtime / Language | Node |
   | Build Command | `npm install` |
   | Start Command | `npm start` |
   | Instance Type | **Free** |

4. Under **Environment Variables** add:

   | Key | Value |
   | --- | --- |
   | `NODE_VERSION` | `22` |
   | `NODE_ENV` | `production` |
   | `JWT_SECRET` | a long random string. Click **Generate** if Render offers it, or run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and paste the result |
   | `CORS_ORIGIN` | `*` for now; you change it in step 5 |

5. Optional: under **Advanced**, set **Health Check Path** to `/api/v1/health`.
6. Click **Create Web Service** and wait for "Live". The log should show `Empty database: loading the test data...` and `Hospital Management System API running ...`.
7. Copy the service URL at the top of the page, for example `https://hms-api.onrender.com`. Open `https://hms-api.onrender.com/api/v1/health` in a browser: it should show `{"status":"ok"}`.

## 3. Point the frontend at the backend

In `frontend/index.html`, put the backend URL from step 2.7 in the meta tag (no trailing slash, no `/api/v1`):

```html
<meta name="hms-api-origin" content="https://hms-api.onrender.com">
```

Commit and push (or edit the file directly on GitHub with the pencil icon and **Commit changes**).

To run locally again later, set `content=""`; the app then uses port 3000 of the same host.

## 4. Deploy the frontend (Render Static Site)

1. In Render, **New → Static Site**, pick the same repository.
2. Fill in:

   | Field | Value |
   | --- | --- |
   | Name | `hms` (or any name) |
   | Root Directory | `frontend` |
   | Build Command | leave empty (if the form requires one, use `echo static`) |
   | Publish Directory | `.` |

3. **Create Static Site**, wait for "Live", and copy its URL, for example `https://hms.onrender.com`.

The app uses `#/...` links, so no redirect or rewrite rules are needed.

## 5. Lock CORS to the frontend

1. Open the backend service in Render → **Environment**.
2. Set `CORS_ORIGIN` to the frontend URL from step 4.3, for example `https://hms.onrender.com` (several origins: separate with commas, e.g. `https://hms.onrender.com,http://localhost:8080`).
3. **Save, rebuild and deploy** (or **Save and deploy**). The log shows `Allowed browser origins (CORS): https://hms.onrender.com`.

## 6. Check it

Open the frontend URL, log in with one of the test accounts on the login page (for example `admin@hms.local` / `Admin@123`), and open a few pages.

If the first request takes up to a minute, the backend is waking up (see below). If pages say "Cannot reach the server":

- Check the meta tag URL in `frontend/index.html` (https, no trailing slash) and that the static site redeployed after you changed it.
- Check that `CORS_ORIGIN` exactly matches the frontend URL, including `https://`.
- Open the browser console (F12): a CORS error means step 5; a 404 on `/api/v1/...` means the meta tag URL is wrong.

## Limits of the free tier (read before a demo)

From [Render's free-tier page](https://render.com/docs/free):

- **The backend sleeps after 15 minutes without traffic** and takes about a minute to wake on the next request. Open the site a couple of minutes before you present.
- **The data resets.** The free web service has no persistent disk, so the SQLite file is lost whenever the service sleeps, restarts or redeploys. On the next start the backend creates a fresh database with the test data (dates relative to that day). Anything you add during a session lasts until the next sleep. For a class demo this is usually fine, and it also means a clean demo every time.
- 750 free instance hours per month per account (enough for one service running all month), plus a monthly bandwidth allowance. Without a card, Render suspends the service rather than billing you if you go over.
- The login page lists the test accounts (`showSeedAccounts` in `frontend/js/core/config.js`). Keep it for a demo; set it to `false` if real people will use the site.

### If the data must survive restarts

That needs a persistent disk, which no fully free, no-card host currently offers for a Node server. Two options:

- **Render paid instance + disk:** upgrade the web service, add a Disk mounted at `/var/data`, and set `DB_FILE=/var/data/hms.sqlite`.
- **Fly.io** (needs a credit card; its free allowance is about $5 of usage a month): run the backend with a volume mounted at `/data` and set `DB_FILE=/data/hms.sqlite`. See <https://fly.io/docs/>.

No code changes are needed for either: only `DB_FILE` changes.

## Other free hosts for the frontend

The frontend is plain static files, so any static host works. Set the meta tag first (step 3), then:

- **Netlify Drop** (no GitHub needed): drag the `frontend` folder onto <https://app.netlify.com/drop>.
- **Cloudflare Pages** or **GitHub Pages**: publish the `frontend` folder.

Whichever you use, put its URL in the backend's `CORS_ORIGIN` (step 5).
