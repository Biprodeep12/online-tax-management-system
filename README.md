# Online Income Tax Management System (OITMS)

Full-stack prototype built according to the **OITMS SRS (v1.1)** and **SPMP**.

## Tech Stack
- **Frontend**: Vite + React 19 + Tailwind CSS v4 + Lucide Icons
- **Backend**: Node.js (`>=22.13.0`) + Express + PDFKit + JWT + AES-256-GCM
- **Database**: SQLite (`node:sqlite` built-in `DatabaseSync`, WAL mode, foreign keys)
- **Hosting**: Render-ready (`render.yaml` + unified Express static serving)

## Demo Credentials
| Role | Email / PAN | Password |
| :--- | :--- | :--- |
| **Taxpayer** | `rajesh.sharma@example.com` / `ABCDE1234F` | `Taxpayer@123` |
| **Tax Officer** | `officer.verma@oitms.gov.in` / `OFFCR5678G` | `Officer@123` |
| **Administrator** | `admin@oitms.gov.in` / `ADMIN9999Z` | `Admin@123` |

## Implemented SRS Requirements (>90% Coverage)
- **FR-1.1 to FR-1.7**: PAN uniqueness & regex validation, OTP registration verification, 5-attempt lockout + OTP recovery, 2FA password change, 15-minute inactivity session timeout.
- **FR-2.1 to FR-2.3**: Profile, residential status, pre-validated bank accounts, field-level change history, and CA nomination with explicit consent.
- **FR-3.1 to FR-3.6**: Multi-year (`AY 2025-26`, `AY 2026-27`) income heads (Salary/Form 16, House Property, Business, Capital Gains, Other), Chapter VI-A deductions with statutory cap checks, and pre-paid tax credits.
- **FR-4.1 to FR-4.6**: Integer-paise computation engine (NFR 3.3.1), Old vs New Regime comparison & optimal recommendation, Section 87A rebate, surcharge, 4% cess, 234F/234A belated penalties, and What-If Calculator.
- **FR-5.1 to FR-5.7**: ITR form recommendation (`ITR-1` to `ITR-4`), pre-submission validation, save draft, submit with unique Acknowledgement Number, e-verification, revised/belated support, and ITR-V PDF download.
- **FR-6.1 to FR-6.4**: Challan 280 generation, simulated UPI/Net-Banking/Card gateway (PCI-DSS compliant), atomic transaction recording, and PDF receipts.
- **FR-7.1 to FR-7.3**: Encrypted document vault (PDF/JPG/PNG up to 5 MB, AES-256-GCM at rest), search, inline preview, download, and owner-only delete.
- **FR-8.1 to FR-8.4**: Processing & refund status timeline, Tax Officer notices, taxpayer notice responses with attachments, and grievance help-desk ticketing.
- **FR-9.1 to FR-9.4**: RBAC user management, no-code dynamic Tax Rules editor per Assessment Year, Officer verification queue, and full immutable audit trail.
- **FR-10.1 to FR-10.3**: Role-based dashboards, PDF & CSV/Excel report exports, and in-app notifications.

## Local Development
```bash
npm run install:all
npm run dev:server   # Starts API on http://localhost:5000
npm run dev:client   # Starts Vite dev server on http://localhost:5173
```

## Run Tests (50+ Tax Computation Scenarios)
```bash
npm test
```

## Deploy to Render
1. Push this directory to a GitHub/GitLab repository.
2. On Render, click **New + -> Blueprint** (or **Web Service**):
   - **Build Command**: `npm run build`
   - **Start Command**: `npm start`
   - **Environment**: `NODE_VERSION=22.16.0`, `NODE_ENV=production`
   - **Health Check Path**: `/api/health`
3. Note on Render Free Tier SQLite persistence: `/tmp/oitms-data` is used by default on Free plans (resets on redeploy). Attach a Render Persistent Disk mounted at `/var/data` and set `DB_PATH=/var/data/oitms.db` & `UPLOAD_DIR=/var/data/uploads` for permanent storage.
