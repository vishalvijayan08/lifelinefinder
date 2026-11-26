"""FastAPI endpoints used by the LifelineFinder browser app."""
import asyncio
import json
import logging
import time
from datetime import date, datetime
from typing import Any
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from fastapi import FastAPI, HTTPException, Query, Request as FastAPIRequest
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .config import get_settings

settings = get_settings()
logger = logging.getLogger("lifelinefinder.api")
app = FastAPI(title=settings.app_name, version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

_geocode_cache: dict[str, tuple[float, object]] = {}
_geocode_lock = asyncio.Lock()
_last_geocode_request = 0.0
_notify_attempts: dict[str, list[float]] = {}
admin_firestore = None
admin_messaging = None
_push_app = None
_firebase_admin_imported = False
_firebase_admin_error = "firebase-admin is not installed"
service_account_file = settings.service_account_file

try:
    import firebase_admin
    from firebase_admin import credentials, firestore, messaging

    _firebase_admin_imported = True
    _firebase_admin_error = ""
    if service_account_file.is_file():
        try:
            try:
                firebase_admin_app = firebase_admin.get_app("lifelinefinder-admin")
            except ValueError:
                firebase_admin_app = firebase_admin.initialize_app(
                    credentials.Certificate(str(service_account_file)),
                    {"projectId": "lifelinefinder"},
                    name="lifelinefinder-admin",
                )
            admin_firestore = firestore.client(app=firebase_admin_app)
            admin_messaging = messaging
            _push_app = firebase_admin_app
            logger.info("[Firebase Admin] Firestore Admin active; FCM messaging SDK active.")
        except Exception as exc:
            _firebase_admin_error = f"Firebase Admin initialization failed ({type(exc).__name__})."
            logger.exception("[Firebase Admin] Initialization failed; Firestore Admin and FCM are disabled.")
    else:
        _firebase_admin_error = "Service-account JSON was not found at the configured path."
        logger.warning("[Firebase Admin] Disabled: service-account JSON not found at %s.", service_account_file)
except ImportError:
    logger.warning("[Firebase Admin] Disabled: install dependencies from backend/requirements.txt.")

async def _nominatim_request(endpoint: str, params: dict[str, str]) -> object:
    """Serialize and briefly cache user-triggered geocoding requests."""
    global _last_geocode_request
    cache_key = f"{endpoint}?{urlencode(sorted(params.items()))}"
    async with _geocode_lock:
        cached = _geocode_cache.get(cache_key)
        if cached and cached[0] > time.monotonic():
            return cached[1]
        delay = 1.1 - (time.monotonic() - _last_geocode_request)
        if delay > 0:
            await asyncio.sleep(delay)
        url = f"https://nominatim.openstreetmap.org/{endpoint}?{urlencode(params)}"

        def fetch() -> object:
            request = Request(
                url,
                headers={
                    "User-Agent": "LifelineFinder/1.0 (OpenStreetMap Nominatim location picker)",
                    "Accept": "application/json",
                    "Accept-Language": "en",
                },
            )
            with urlopen(request, timeout=12) as response:
                return json.loads(response.read().decode("utf-8"))

        _last_geocode_request = time.monotonic()
        try:
            result = await asyncio.to_thread(fetch)
        except Exception as exc:
            raise HTTPException(status_code=502, detail="The OpenStreetMap location service is temporarily unavailable.") from exc
        if len(_geocode_cache) >= 1000:
            _geocode_cache.pop(next(iter(_geocode_cache)))
        _geocode_cache[cache_key] = (time.monotonic() + 86400, result)
        return result


@app.get("/api/health", tags=["system"])
def health() -> dict[str, str]:
    return {"status": "ok", "service": "lifelinefinder-api"}


@app.get("/api/notify-status", tags=["notifications"])
def notification_status() -> dict[str, Any]:
    """Report Firebase notification service state without exposing credentials."""
    firestore_ready = admin_firestore is not None
    return {
        "firebaseAdminInstalled": _firebase_admin_imported,
        "serviceAccountFound": service_account_file.is_file(),
        "firestoreAdminActive": firestore_ready,
        "fcmMessagingActive": admin_messaging is not None,
        "firebaseReason": "" if firestore_ready else _firebase_admin_error,
    }

@app.get("/api/config", tags=["system"])
def public_config() -> dict[str, str]:
    """Return non-secret browser settings; Firebase access is governed by Firestore rules."""
    return {"apiBaseUrl": "", "firebaseProjectId": "lifelinefinder"}


@app.get("/api/locations/search", tags=["locations"])
async def search_locations(q: str = Query(min_length=2, max_length=150)) -> object:
    return await _nominatim_request(
        "search", {"q": q, "format": "jsonv2", "addressdetails": "1", "limit": "1"}
    )


@app.get("/api/locations/reverse", tags=["locations"])
async def reverse_location(
    lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)
) -> object:
    return await _nominatim_request(
        "reverse",
        {"lat": str(lat), "lon": str(lon), "format": "jsonv2", "addressdetails": "1", "zoom": "10"},
    )


class SOSNotification(BaseModel):
    bloodGroup: str = Field(min_length=2, max_length=8)
    hospital: str = Field(min_length=1, max_length=150)
    city: str = Field(min_length=1, max_length=100)
    units: int = Field(ge=1, le=10)
    urgency: str = Field(min_length=1, max_length=60)
    contactPhone: str = Field(min_length=5, max_length=30)
    requestId: str | None = Field(default=None, max_length=128)


_COMPATIBLE_DONORS = {
    "O-": {"O-"}, "O+": {"O-", "O+"},
    "A-": {"O-", "A-"}, "A+": {"O-", "O+", "A-", "A+"},
    "B-": {"O-", "B-"}, "B+": {"O-", "O+", "B-", "B+"},
    "AB-": {"O-", "A-", "B-", "AB-"},
    "AB+": {"O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"},
}


def _blood_group(value: object) -> str:
    group = str(value or "").strip().upper().replace(" POSITIVE", "+").replace(" NEGATIVE", "-")
    group = group.replace("VE", "").replace(" ", "")
    return group


def _within_recovery(last_donated: object) -> bool:
    if not last_donated:
        return False
    try:
        if isinstance(last_donated, datetime):
            donated = last_donated.date()
        elif isinstance(last_donated, date):
            donated = last_donated
        elif hasattr(last_donated, "to_datetime"):
            donated = last_donated.to_datetime().date()
        else:
            donated = date.fromisoformat(str(last_donated)[:10])
        return 0 <= (date.today() - donated).days < 90
    except (TypeError, ValueError, OverflowError):
        return False


@app.post("/api/notify-sos", tags=["notifications"])
async def notify_sos(payload: SOSNotification, request: FastAPIRequest) -> dict[str, Any]:
    """Send matching Firebase push alerts for an SOS request."""
    now = time.monotonic()
    client_key = request.client.host if request.client else "unknown"
    recent = [stamp for stamp in _notify_attempts.get(client_key, []) if now - stamp < 60]
    if len(recent) >= 10:
        raise HTTPException(status_code=429, detail="Too many SOS notification attempts. Try again shortly.")
    recent.append(now)
    _notify_attempts[client_key] = recent
    if admin_firestore is None:
        return {"status": "skipped", "reason": _firebase_admin_error or "Firestore Admin is not active.", "matched": 0, "sent": 0}

    # Treat Firestore as the source of truth and make retries idempotent.
    request_data: dict[str, Any] = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
    if payload.requestId:
        request_ref = admin_firestore.collection("BloodRequests").document(payload.requestId)
        request_snapshot = request_ref.get()
        if not request_snapshot.exists:
            raise HTTPException(status_code=404, detail="SOS request was not found.")
        request_data.update(request_snapshot.to_dict() or {})
        if request_data.get("fulfilled") or request_data.get("status") == "fulfilled":
            return {"status": "skipped", "reason": "request_fulfilled", "matched": 0, "sent": 0}
        try:
            admin_firestore.collection("_SOSNotificationDispatches").document(payload.requestId).create({"createdAt": firestore.SERVER_TIMESTAMP})
        except Exception as exc:
            if "already exists" in str(exc).lower() or "already_exists" in str(exc).lower():
                return {"status": "already_processed", "matched": 0, "sent": 0}
            logger.warning("Could not create SOS notification dispatch marker.")

    group = _blood_group(request_data.get("bloodGroup"))
    compatible = _COMPATIBLE_DONORS.get(group)
    if not compatible:
        raise HTTPException(status_code=422, detail="Unsupported blood group.")
    tokens: list[str] = []
    token_donors: list[tuple[Any, str]] = []
    matching_donors = 0
    donors_fetched = 0
    for snapshot in admin_firestore.collection("Donors").stream():
        donors_fetched += 1
        donor = snapshot.to_dict() or {}
        if donor.get("available") is not True:
            continue
        donor_group = _blood_group(donor.get("bloodGroup") or donor.get("Blood Group"))
        if donor_group not in compatible or _within_recovery(donor.get("lastDonatedDate")):
            continue
        matching_donors += 1
        token = donor.get("fcmToken")
        if isinstance(token, str) and token.strip():
            tokens.append(token.strip())
            token_donors.append((snapshot.reference, token.strip()))

    sent = failed = 0
    invalid_tokens: set[str] = set()
    app_url = f"{settings.public_app_url}/?tab=sos"
    message_data = {
        "title": f"Urgent {group} blood request",
        "body": f"{request_data.get('units', request_data.get('unitsNeeded', payload.units))} unit(s) needed at {request_data.get('hospital', request_data.get('hospitalName', payload.hospital))}, {request_data.get('city', payload.city)}.",
        "url": app_url,
        "requestId": payload.requestId or "",
    }
    token_batches = [tokens[offset:offset + 500] for offset in range(0, len(tokens), 500)] if admin_messaging else []
    for batch_tokens in token_batches:
        try:
            response = admin_messaging.send_each_for_multicast(
                admin_messaging.MulticastMessage(
                    tokens=batch_tokens,
                    data=message_data,
                    webpush=admin_messaging.WebpushConfig(headers={"Urgency": "high"}),
                ), app=_push_app,
            )
            sent += response.success_count
            failed += response.failure_count
            for index, result in enumerate(response.responses):
                if result.exception and getattr(result.exception, "code", "") in {
                    "messaging/registration-token-not-registered", "messaging/invalid-registration-token"
                }:
                    invalid_tokens.add(batch_tokens[index])
        except Exception:
            logger.exception("FCM multicast send failed for SOS request.")
            failed += len(batch_tokens)

    for donor_ref, token in token_donors:
        if token in invalid_tokens:
            try:
                donor_ref.update({"fcmToken": firestore.DELETE_FIELD})
            except Exception:
                logger.warning("Unable to remove an expired donor notification token.")
    return {
        "status": "sent",
        "matched": matching_donors,
        "sent": sent,
        "failed": failed,
        "fcmActive": admin_messaging is not None,
        "invalidTokensRemoved": len(invalid_tokens),
        "donorsFetched": donors_fetched,
    }
