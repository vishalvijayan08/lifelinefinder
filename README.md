# LifelineFinder

A live blood donor directory built with React, Vite, Firebase Firestore, and FastAPI. Donor records are stored in the Firestore `Donors` collection; the API provides health and public application configuration endpoints.

## Requirements

- Windows 10/11
- Python 3.10 or newer
- Node.js 18 or newer (npm included)
- A Firebase project with Firestore and Cloud Messaging enabled

## Setup and run

1. In Firebase Console, create/enable a Firestore database for project `lifelinefinder` and configure the web app credentials in `frontend/.env`.
2. In Firebase Console, open **Project settings → Cloud Messaging → Web configuration**, create/select a Web Push certificate, and copy its public VAPID key to `VITE_FIREBASE_VAPID_KEY` in `frontend/.env`. The VAPID key is public client configuration.
3. Download a Firebase Admin service account JSON from **Project settings → Service accounts** and place it at `backend/serviceAccountKey.json`. The backend resolves that configured path from the project root. This file is ignored by Git: never commit it or put its contents in chat or frontend files. If it is absent, the app/API still run, but SOS push delivery is skipped.
4. Run `setup.bat` from the project root. It creates `backend/venv`, installs Python dependencies including `firebase-admin`, and runs `npm install` in `frontend`.
5. Run `run.bat`. It opens separate backend and frontend terminals and launches http://localhost:5173. Donors must grant browser notification permission and opt in during registration or through **Update My Status**.
For a non-Windows environment, install `backend/requirements.txt`, run `python -m uvicorn backend.main:app --reload --port 8000` at the root, and run `npm run dev --prefix frontend` in another terminal.

Push notifications require HTTPS in deployed environments; localhost is permitted for local development. A service account JSON is a private server credential. Grant it only the Firebase permissions needed to read donor/request records, send FCM messages, and remove invalid tokens. Check that Firebase Cloud Messaging is enabled for the project.

The Firebase web API key is a client identifier, not an authorization boundary. Restrict it to the intended APIs/referrers in Google Cloud. Never put service account credentials in the frontend. Firestore rules must protect donor contact and location data; the permissive rules below are for a short local development smoke test only and must not be deployed.

### Firestore rules

For a temporary development test only:

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /Donors/{donorId} {
      allow read, create, update, delete: if true;
    }
    match /BloodRequests/{requestId} {
      allow read, create, update, delete: if true;
    }
    // The server Admin SDK owns this private idempotency collection; no browser access is needed.
    match /_SOSNotificationDispatches/{requestId} {
      allow read, write: if false;
    }
  }
}
```

These rules permit donor reads/writes and SOS posting, resolution, and deletion for local development only. They expose and allow modification of all donor records and blood requests to anyone with access to the Firebase project. The `Admin` / `Admin123` dashboard login is hardcoded in the browser and is only a convenience for local demos; it does not authenticate or authorize Firestore operations. Never deploy these credentials or rules as production security. Use Firebase Authentication and server-enforced role-based Firestore rules before exposing donor data.

Before real use, require authenticated users, validate allowed fields and types, and define appropriate access to personal phone and precise location data. A public donor directory exposes sensitive personal information; deploy only with informed donor consent, a suitable privacy policy, retention/deletion handling, abuse controls, and rules reviewed for your jurisdiction. The browser app reads/writes Firestore directly; the FastAPI service does not bypass Firestore security rules.

## Architecture

- `frontend/`: React 18 UI, Tailwind styling, Firebase Web SDK listener and writes, plus Leaflet map selection.
- `backend/`: FastAPI service with CORS, health/config/Firebase notification diagnostics, geocoding proxy routes, and `/api/notify-sos` for FCM delivery.
- `frontend/src/utils/distance.js`: blood-type compatibility, legacy normalization, and Haversine calculations.
- `frontend/src/utils/nominatim.js`: city/reverse-geocoding helpers using the rate-limited FastAPI proxy.
- `frontend/src/utils/eligibility.js`: 90-day donor recovery window calculation.
- `frontend/src/utils/pin.js`: salted Web Crypto PIN hashing for donor self-service verification.
- `frontend/src/components/EmergencyRequests.jsx`: realtime `BloodRequests` feed, SOS posting, and donor response/share actions.
- `frontend/src/components/DonorMapView.jsx`: distance search map with privacy-offset donor pins.
- Vite proxies `/api` to `http://localhost:8000`.

The map uses OpenStreetMap tiles with visible attribution. Place search and reverse geocoding go through `/api/locations/search` and `/api/locations/reverse`; the backend identifies LifelineFinder, serializes requests, and caches results for a day. The public Nominatim service is intended for moderate, user-triggered traffic and has an absolute maximum of one request per second per application. This local in-process throttle is suitable for development and a single low-traffic instance; use a shared limiter/cache or another geocoding provider if deploying multiple workers or serving higher traffic. Review the current [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/) and [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/) before deployment.

### API

- `GET /api/health` returns service status.
- `GET /api/config` returns only public browser settings (API base URL and Firebase project ID), not credentials. Firebase client configuration is bundled into the browser build by design.
- `GET /api/notify-status` reports Firebase Admin, Firestore, and FCM availability without exposing credentials.
- `GET /api/locations/search?q=Kochi` searches places through Nominatim.
- `GET /api/locations/reverse?lat=9.93&lon=76.27` resolves a selected map coordinate to a locality.
- Firestore `Donors` includes `lastDonatedDate`, `pinSalt`, and `pinHash` for eligibility and self-service. The raw 4-digit PIN is not stored.
- Firestore `BloodRequests` contains active SOS posts; the admin dashboard can mark requests fulfilled or delete them.
- Donors can opt in to browser notifications; their FCM token is saved in the donor document. After an SOS document is written, the frontend calls `/api/notify-sos` with camelCase fields. The backend selects available, blood-compatible donors outside the 90-day recovery window, sends multicast Web Push alerts. Missing Admin credentials skip delivery without preventing SOS posting.
- SOS documents include patient/bystander name, blood group, units, hospital/city, contact country code and phone, urgency, optional map coordinates, `fulfilled`, `status`, and `createdAt`.

Leaflet and React Leaflet are included in `frontend/package.json`; `setup.bat` installs them along with the rest of the frontend dependencies via `npm install`.

## Folder map

```text
backend/       FastAPI app and Python dependencies
frontend/src/  React app, donor components, Firebase setup, utilities
setup.bat      Install Python and JavaScript dependencies
run.bat        Launch both development servers and open the app
```

Donor documents use `fullName`, `bloodGroup`, `countryCode`, `phone` (ten local digits), `city`, `latitude`, `longitude`, `available`, `lastDonatedDate`, salted PIN fields, and `createdAt` (Firestore server timestamp). The 90-day cooldown is an app-side eligibility filter and a donor reminder, not medical advice; confirm donation eligibility with a qualified professional. The client tolerates legacy `Blood Group` fields, values such as `A+ve`, and phone records that already contain a country prefix. Precise coordinates appear only in the admin dashboard; public search shows city and calculated distance.
