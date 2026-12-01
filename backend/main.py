import os
import sys
import uuid
import io
import socket
import hashlib
import hmac
import json
import secrets
import base64
import time
from urllib.parse import urlparse, parse_qs
from datetime import datetime, timezone
from fastapi import FastAPI, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from sqlalchemy import text
from sqlalchemy.orm import Session
from typing import List, Optional
import qrcode

# Load .env file if present (for OPENAI_API_KEY etc.)
try:
    from dotenv import load_dotenv
    _env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
    if os.path.exists(_env_path):
        load_dotenv(_env_path)
        print(f"[startup] Loaded .env from {_env_path}")
    else:
        print("[startup] No .env found — set OPENAI_API_KEY in environment to enable AI mode.")
except ImportError:
    pass  # python-dotenv not installed; env vars still work normally

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.database import get_db, engine, Base, SessionLocal
from backend.models import (
    User, PendingRegistration, Location, ItineraryActivity, CulturalArticle,
    QRMappping, ItineraryApproval, GuideQueryLog, ProgramSetting, DayRoute
)
from backend.schemas import (
    UserLoginRequest, AdminLoginRequest, AdminChangePasswordRequest,
    UserRegisterRequest, PendingRegistrationResponse,
    UserResponse, LocationModel,
    ItineraryActivityModel, ActivityCreateRequest, ActivityUpdateRequest,
    CulturalArticleModel, CulturalArticleCreateRequest,
    LocationCreateRequest, LocationUpdateRequest,
    BroadcastUpdateRequest, ProgramDaysRequest,
    QRLookupRequest, GuideQuestionRequest,
    GuideResponse, FeedbackRequest, ApprovalActionRequest,
    DayRouteSaveRequest
)
from backend.grounding_engine import GroundingEngine

# Create tables if not existing
Base.metadata.create_all(bind=engine)

# Ensure new User columns exist on already-initialized PostgreSQL tables
with engine.begin() as _conn:
    for _ddl in [
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS school_id VARCHAR(60)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS age INTEGER",
        "ALTER TABLE locations ADD COLUMN IF NOT EXISTS image_url TEXT",
    ]:
        _conn.execute(text(_ddl))

def _hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"{salt}${digest}"

def _verify_password(password: str, stored_hash: Optional[str]) -> bool:
    if not stored_hash or "$" not in stored_hash:
        return False
    salt, expected = stored_hash.split("$", 1)
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return hmac.compare_digest(actual, expected)

def _detect_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"

def _resolve_base_url(request: Request, override_base: Optional[str] = None, db: Optional[Session] = None) -> str:
    if override_base and override_base.strip():
        return override_base.strip().rstrip("/")
    if db is not None:
        ps = db.query(ProgramSetting).filter(ProgramSetting.key == "public_base_url").first()
        if ps and (ps.value or "").strip():
            return ps.value.strip().rstrip("/")
    env_url = os.getenv("PUBLIC_BASE_URL", "").strip()
    if env_url:
        return env_url.rstrip("/")

    fwd_proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip()
    fwd_host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
    if fwd_host and ("trycloudflare.com" in fwd_host or fwd_proto == "https"):
        return f"{fwd_proto or 'https'}://{fwd_host}"

    req_base = str(request.base_url).rstrip("/")
    if "localhost" in req_base or "127.0.0.1" in req_base:
        lan_ip = _detect_lan_ip()
        port = request.url.port or 8000
        return f"{request.url.scheme}://{lan_ip}:{port}"
    return req_base

app = FastAPI(
    title="Cultural Information Assistant API",
    description="Backend API for SorSU × CTU Can Tho Exchange Program Cultural Information Assistant",
    version="1.0.0"
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ================= ADMIN AUTHORITY & SECURITY HELPERS =================

_ADMIN_LOGIN_ATTEMPTS: dict = {} # ip -> list of failed timestamps
_ADMIN_MAX_ATTEMPTS = 5
_ADMIN_LOCKOUT_SECONDS = 300
_ADMIN_SESSION_TTL = 43200 # 12 hours
_ADMIN_COOKIE_NAME = "admin_session"

def _bootstrap_admin_security():
    """Ensures HMAC session secret, token epoch, and an admin password hash exist on startup."""
    db = SessionLocal()
    try:
        if not db.query(ProgramSetting).filter(ProgramSetting.key == "admin_session_secret").first():
            db.add(ProgramSetting(key="admin_session_secret", value=secrets.token_hex(32)))
        if not db.query(ProgramSetting).filter(ProgramSetting.key == "admin_token_epoch").first():
            db.add(ProgramSetting(key="admin_token_epoch", value="1"))

        default_pw = os.getenv("ADMIN_DEFAULT_PASSWORD", "SorSU-CTU-Admin2026")
        admin_users = db.query(User).filter(User.role == "admin").all()
        if not admin_users:
            db.add(User(
                invite_code="ADMIN-CTU-01",
                full_name="Admin SorSU & CTU Coordinator",
                email="coordinator@ctu.edu.vn",
                password_hash=_hash_password(default_pw),
                role="admin",
                cohort="Program Coordinator",
                avatar_initials="AC",
            ))
        else:
            for adm in admin_users:
                if not adm.password_hash:
                    adm.password_hash = _hash_password(default_pw)
        db.commit()
    finally:
        db.close()

_bootstrap_admin_security()

def _get_admin_secret_and_epoch(db: Session) -> tuple[str, str]:
    sec_row = db.query(ProgramSetting).filter(ProgramSetting.key == "admin_session_secret").first()
    ep_row = db.query(ProgramSetting).filter(ProgramSetting.key == "admin_token_epoch").first()
    sec = (sec_row.value if sec_row else None) or os.getenv("ADMIN_SESSION_SECRET", "fallback-secret-change-me")
    ep = (ep_row.value if ep_row else None) or "1"
    return sec, ep

def _sign_admin_token(user_id: int, db: Session) -> str:
    sec, ep = _get_admin_secret_and_epoch(db)
    payload = {
        "uid": user_id,
        "role": "admin",
        "epoch": ep,
        "exp": int(time.time()) + _ADMIN_SESSION_TTL,
    }
    raw_b64 = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(sec.encode("utf-8"), raw_b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{raw_b64}.{sig}"

def _extract_admin_token(request: Request) -> Optional[str]:
    auth = (request.headers.get("authorization") or "").strip()
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    cookie_tok = request.cookies.get(_ADMIN_COOKIE_NAME)
    if cookie_tok:
        return cookie_tok.strip()
    return None

def _verify_admin_token(token: Optional[str], db: Session) -> Optional[User]:
    if not token or "." not in token:
        return None
    try:
        raw_b64, sig = token.rsplit(".", 1)
        sec, ep = _get_admin_secret_and_epoch(db)
        expected_sig = hmac.new(sec.encode("utf-8"), raw_b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected_sig):
            return None
        padded = raw_b64 + "=" * (-len(raw_b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        if str(payload.get("epoch", "")) != str(ep):
            return None
        if payload.get("role") != "admin":
            return None
        user = db.query(User).filter(User.id == int(payload["uid"]), User.role == "admin").first()
        return user
    except Exception:
        return None

@app.middleware("http")
async def admin_security_middleware(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/admin/") and request.method != "OPTIONS" and path != "/api/admin/login":
        db = SessionLocal()
        try:
            tok = _extract_admin_token(request)
            admin_user = _verify_admin_token(tok, db)
            if not admin_user:
                return JSONResponse(
                    status_code=401,
                    content={"detail": "Administrator authentication required."},
                    headers={"Cache-Control": "no-store"},
                )
            request.state.admin_user_id = admin_user.id
        finally:
            db.close()

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if path.startswith("/api/admin/"):
        response.headers["Cache-Control"] = "no-store"
    return response

@app.post("/api/admin/login")
def admin_login(req: AdminLoginRequest, request: Request, db: Session = Depends(get_db)):
    client_ip = (request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "local"))
    now = time.time()
    recent_fails = [t for t in _ADMIN_LOGIN_ATTEMPTS.get(client_ip, []) if now - t < _ADMIN_LOCKOUT_SECONDS]
    _ADMIN_LOGIN_ATTEMPTS[client_ip] = recent_fails
    if len(recent_fails) >= _ADMIN_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=429,
            detail="Too many failed administrator attempts. Please wait 5 minutes and try again."
        )

    ident = (req.username or "").strip()
    pwd = req.password or ""
    if not ident or not pwd:
        raise HTTPException(status_code=400, detail="Admin ID/email and password are required.")

    user = db.query(User).filter(
        User.role == "admin",
        ((User.invite_code.ilike(ident)) | (User.email.ilike(ident)))
    ).first()

    if not user or not user.password_hash or not _verify_password(pwd, user.password_hash):
        recent_fails.append(now)
        _ADMIN_LOGIN_ATTEMPTS[client_ip] = recent_fails
        raise HTTPException(status_code=401, detail="Invalid administrator credentials.")

    _ADMIN_LOGIN_ATTEMPTS.pop(client_ip, None)
    token = _sign_admin_token(user.id, db)
    resp = JSONResponse({
        "status": "success",
        "token": token,
        "admin": {
            "id": user.id,
            "invite_code": user.invite_code,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
        },
    })
    resp.set_cookie(
        key=_ADMIN_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=_ADMIN_SESSION_TTL,
        path="/",
    )
    return resp

@app.get("/api/admin/session")
def get_admin_session(request: Request, db: Session = Depends(get_db)):
    uid = getattr(request.state, "admin_user_id", None)
    user = db.query(User).filter(User.id == uid, User.role == "admin").first()
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return {
        "authenticated": True,
        "admin": {
            "id": user.id,
            "invite_code": user.invite_code,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
        },
    }

@app.post("/api/admin/logout")
def admin_logout():
    resp = JSONResponse({"status": "success"})
    resp.delete_cookie(key=_ADMIN_COOKIE_NAME, path="/")
    return resp

@app.post("/api/admin/change-password")
def change_admin_password(req: AdminChangePasswordRequest, request: Request, db: Session = Depends(get_db)):
    uid = getattr(request.state, "admin_user_id", None)
    user = db.query(User).filter(User.id == uid, User.role == "admin").first()
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not user.password_hash or not _verify_password(req.current_password, user.password_hash):
        raise HTTPException(status_code=401, detail="Current administrator password is incorrect.")
    if len((req.new_password or "").strip()) < 8:
        raise HTTPException(status_code=400, detail="New password must be at least 8 characters.")

    user.password_hash = _hash_password(req.new_password.strip())
    ep_row = db.query(ProgramSetting).filter(ProgramSetting.key == "admin_token_epoch").first()
    next_epoch = str(int((ep_row.value if ep_row else "1")) + 1)
    if not ep_row:
        db.add(ProgramSetting(key="admin_token_epoch", value=next_epoch))
    else:
        ep_row.value = next_epoch
    db.commit()

    new_token = _sign_admin_token(user.id, db)
    resp = JSONResponse({
        "status": "success",
        "token": new_token,
        "message": "Administrator password updated. All previous sessions have been logged out.",
    })
    resp.set_cookie(
        key=_ADMIN_COOKIE_NAME,
        value=new_token,
        httponly=True,
        samesite="lax",
        max_age=_ADMIN_SESSION_TTL,
        path="/",
    )
    return resp

# ================= AUTHENTICATION =================

@app.post("/api/auth/login", response_model=UserResponse)
def login_with_invite_code(req: UserLoginRequest, db: Session = Depends(get_db)):
    raw = req.invite_code.strip()
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter your invite code, university email, or Student/Professor ID."
        )
    # Match by invitation code first (single-field login for participants)
    user = db.query(User).filter(User.invite_code.ilike(raw)).first()
    if user and user.role == "admin":
        if not req.password or not user.password_hash or not _verify_password(req.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Administrator accounts require a password. Please enter your password."
            )
    if not user:
        # Match by registered email or Student/Professor ID with password
        user = db.query(User).filter(
            (User.email.ilike(raw)) | (User.school_id.ilike(raw))
        ).first()
        if user and user.password_hash:
            if not req.password or not _verify_password(req.password, user.password_hash):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Please enter your password to sign in and receive your invitation code."
                )

    if not user:
        pending = db.query(PendingRegistration).filter(
            (PendingRegistration.email.ilike(raw)) | (PendingRegistration.school_id.ilike(raw))
        ).order_by(PendingRegistration.id.desc()).first()
        if pending and pending.status == "pending":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your registration is pending review. Please contact your coordinator."
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid invite code, email, or ID. Please check your details or register first."
        )
    return user

@app.post("/api/auth/register", response_model=PendingRegistrationResponse)
def submit_registration(req: UserRegisterRequest, db: Session = Depends(get_db)):
    full_name = req.full_name.strip()
    school_id = req.school_id.strip()
    email = req.email.strip().lower()
    role = req.role.strip().lower()
    password = req.password

    if not full_name or not school_id or not email or not password:
        raise HTTPException(status_code=400, detail="All fields are required.")
    if role not in ("student", "professor"):
        raise HTTPException(status_code=400, detail="Role must be student or professor.")
    if req.age < 15 or req.age > 120:
        raise HTTPException(status_code=400, detail="Please enter a valid age (15–120).")
    if len(password) < 4:
        raise HTTPException(status_code=400, detail="Password must be at least 4 characters.")

    existing_user = db.query(User).filter(
        (User.email.ilike(email)) | (User.school_id.ilike(school_id))
    ).first()
    if existing_user:
        raise HTTPException(
            status_code=409,
            detail="An account with this email or ID already exists. Please sign in with your email/ID and password."
        )

    invite_code = _generate_unique_invite_code(role, db)
    pwd_hash = _hash_password(password)
    parts = [p for p in full_name.split() if p]
    initials = ((parts[0][0] + parts[-1][0]) if len(parts) >= 2 else full_name[:2]).upper()
    cohort = "SorSU Faculty Delegation" if role == "professor" else "SorSU · Cohort A"
    now = datetime.now(timezone.utc)

    new_user = User(
        invite_code=invite_code,
        full_name=full_name,
        school_id=school_id,
        email=email,
        password_hash=pwd_hash,
        age=req.age,
        role=role,
        cohort=cohort,
        avatar_initials=initials,
    )
    db.add(new_user)

    reg = PendingRegistration(
        full_name=full_name,
        school_id=school_id,
        role=role,
        email=email,
        age=req.age,
        password_hash=pwd_hash,
        status="approved",
        generated_invite_code=invite_code,
        email_sent=False,
        email_status_note="Registered directly · Invite code shown after login",
        reviewed_at=now,
    )
    db.add(reg)
    db.commit()
    db.refresh(reg)
    return reg

@app.get("/api/auth/registration-status")
def check_registration_status(query: str, db: Session = Depends(get_db)):
    q = query.strip()
    if not q:
        raise HTTPException(status_code=400, detail="Please enter your email or Student/Professor ID.")
    reg = db.query(PendingRegistration).filter(
        (PendingRegistration.email.ilike(q)) | (PendingRegistration.school_id.ilike(q))
    ).order_by(PendingRegistration.id.desc()).first()
    if not reg:
        return {"found": False, "status": "none", "message": "No registration found for that email or ID."}
    if reg.status == "pending":
        return {
            "found": True,
            "status": "pending",
            "message": "Waiting for admin confirmation. · Đang chờ quản trị viên xác nhận."
        }
    if reg.status == "approved":
        return {
            "found": True,
            "status": "approved",
            "message": "Registered! Log in with your Email or ID and Password to receive your invitation code."
        }
    return {
        "found": True,
        "status": reg.status,
        "message": "Your registration was declined by the administrator. Please contact the coordinator."
    }

# ================= QR CODE GENERATION (LOGIN / REGISTRATION) =================

@app.get("/api/qr/info")
def get_registration_qr_info(request: Request, base_url: Optional[str] = None, db: Session = Depends(get_db)):
    resolved_base = _resolve_base_url(request, base_url, db=db)
    register_url = f"{resolved_base}/app/register.html"
    return {
        "base_url": resolved_base,
        "register_url": register_url,
        "login_url": f"{resolved_base}/app/",
    }

def _make_qr_png(target_url: str) -> io.BytesIO:
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=10,
        border=3,
    )
    qr.add_data(target_url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#1F261C", back_color="#FFFFFF")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf

@app.get("/api/qr/registration")
def generate_registration_qr(request: Request, base_url: Optional[str] = None, db: Session = Depends(get_db)):
    resolved_base = _resolve_base_url(request, base_url, db=db)
    buf = _make_qr_png(f"{resolved_base}/app/register.html")
    return StreamingResponse(buf, media_type="image/png", headers={"Cache-Control": "no-store"})

@app.get("/api/qr/login")
def generate_login_qr(request: Request, base_url: Optional[str] = None, db: Session = Depends(get_db)):
    resolved_base = _resolve_base_url(request, base_url, db=db)
    buf = _make_qr_png(f"{resolved_base}/app/")
    return StreamingResponse(buf, media_type="image/png", headers={"Cache-Control": "no-store"})

@app.get("/api/qr/location/{location_id}")
def generate_location_qr(location_id: str, request: Request, base_url: Optional[str] = None, db: Session = Depends(get_db)):
    """Generates a separate printable QR code for a physical location landmark."""
    loc = db.query(Location).filter(Location.location_id == location_id).first()
    if not loc:
        raise HTTPException(status_code=404, detail="Location not found")
    resolved_base = _resolve_base_url(request, base_url, db=db)
    target_url = f"{resolved_base}/app/?scan_loc={loc.location_id}"
    buf = _make_qr_png(target_url)
    return StreamingResponse(buf, media_type="image/png", headers={"Cache-Control": "no-store"})

@app.get("/api/qr/itinerary/{activity_id}")
def generate_itinerary_qr(activity_id: str, request: Request, base_url: Optional[str] = None, db: Session = Depends(get_db)):
    """Generates a printable QR code for an itinerary activity."""
    act = db.query(ItineraryActivity).filter(ItineraryActivity.activity_id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")
    resolved_base = _resolve_base_url(request, base_url, db=db)
    target_url = f"{resolved_base}/app/?scan_act={act.activity_id}"
    buf = _make_qr_png(target_url)
    return StreamingResponse(buf, media_type="image/png", headers={"Cache-Control": "no-store"})

@app.get("/api/qr/culture/{content_id}")
def generate_culture_qr(content_id: str, request: Request, base_url: Optional[str] = None, db: Session = Depends(get_db)):
    """Generates a printable QR code for a cultural article."""
    art = db.query(CulturalArticle).filter(CulturalArticle.content_id == content_id).first()
    if not art:
        raise HTTPException(status_code=404, detail="Cultural article not found")
    resolved_base = _resolve_base_url(request, base_url, db=db)
    target_url = f"{resolved_base}/app/?scan_art={art.content_id}"
    buf = _make_qr_png(target_url)
    return StreamingResponse(buf, media_type="image/png", headers={"Cache-Control": "no-store"})

@app.get("/api/auth/profile/{user_id}", response_model=UserResponse)
def get_user_profile(user_id: int, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user

# ================= ITINERARY (PARTICIPANT) =================

@app.get("/api/itinerary", response_model=List[ItineraryActivityModel])
def get_itinerary(
    day: Optional[int] = None,
    audience: Optional[str] = None,
    include_drafts: bool = False,
    db: Session = Depends(get_db)
):
    query = db.query(ItineraryActivity)
    if not include_drafts:
        query = query.filter(ItineraryActivity.status == "published")
    if day:
        query = query.filter(ItineraryActivity.day_number == day)
    if audience and audience != "Everyone":
        query = query.filter(
            (ItineraryActivity.target_audience == audience) | 
            (ItineraryActivity.target_audience == "Everyone")
        )
    return query.order_by(ItineraryActivity.day_number, ItineraryActivity.start_time).all()

def _get_program_version(db: Session) -> int:
    ver_setting = db.query(ProgramSetting).filter(ProgramSetting.key == "itinerary_version").first()
    if ver_setting and ver_setting.value.isdigit():
        return int(ver_setting.value)
    max_ver = db.query(ItineraryActivity.version).order_by(ItineraryActivity.version.desc()).first()
    return max_ver[0] if max_ver and max_ver[0] else 1

@app.get("/api/itinerary/sync-offline")
def sync_offline_schedule(db: Session = Depends(get_db)):
    """Returns the full published schedule package for local caching (NFR-05)"""
    activities = db.query(ItineraryActivity).filter(
        ItineraryActivity.status == "published"
    ).order_by(ItineraryActivity.day_number, ItineraryActivity.start_time).all()

    latest_dt = None
    for a in activities:
        if a.last_updated and (latest_dt is None or a.last_updated > latest_dt):
            latest_dt = a.last_updated

    last_updated_str = latest_dt.strftime("%d %b, %H:%M") if latest_dt else ""
    version_num = _get_program_version(db)

    return {
        "program_title": "SorSU × CTU Exchange Program",
        "last_updated": last_updated_str,
        "version": version_num,
        "total_activities": len(activities),
        "activities": [ItineraryActivityModel.from_orm(a) for a in activities]
    }

@app.get("/api/itinerary/{activity_id}", response_model=ItineraryActivityModel)
def get_activity_detail(activity_id: str, db: Session = Depends(get_db)):
    activity = db.query(ItineraryActivity).filter(
        ItineraryActivity.activity_id == activity_id
    ).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Activity not found")
    return activity

# ================= CULTURAL CONTENT =================

@app.get("/api/culture/articles", response_model=List[CulturalArticleModel])
def get_cultural_articles(
    category: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(CulturalArticle).filter(CulturalArticle.status == "published")
    if category and category.lower() != "all":
        query = query.filter(CulturalArticle.category.ilike(category))
    if search:
        search_filter = f"%{search}%"
        query = query.filter(
            (CulturalArticle.title.ilike(search_filter)) |
            (CulturalArticle.summary.ilike(search_filter)) |
            (CulturalArticle.content.ilike(search_filter))
        )
    return query.all()

@app.get("/api/culture/articles/{content_id}", response_model=CulturalArticleModel)
def get_cultural_article_detail(content_id: str, db: Session = Depends(get_db)):
    article = db.query(CulturalArticle).filter(
        CulturalArticle.content_id == content_id,
        CulturalArticle.status == "published"
    ).first()
    if not article:
        raise HTTPException(status_code=404, detail="Cultural article not found or not published")
    return article

# ================= MAP & LOCATIONS =================

@app.get("/api/locations", response_model=List[LocationModel])
def get_locations(db: Session = Depends(get_db)):
    return db.query(Location).all()

@app.get("/api/locations/{location_id}", response_model=LocationModel)
def get_location_detail(location_id: str, db: Session = Depends(get_db)):
    loc = db.query(Location).filter(Location.location_id == location_id).first()
    if not loc:
        raise HTTPException(status_code=404, detail="Location not found")
    return loc

# ================= SCAN & QR CODE =================

@app.post("/api/qr/resolve")
def resolve_qr_code(req: QRLookupRequest, db: Session = Depends(get_db)):
    raw_val = (req.qr_id or "").strip()
    if not raw_val:
        raise HTTPException(status_code=400, detail="No QR code data received.")

    extracted_loc_id = None
    extracted_act_id = None
    extracted_art_id = None
    extracted_qr_id = raw_val
    if "://" in raw_val or "?" in raw_val:
        parsed = urlparse(raw_val)
        qs = parse_qs(parsed.query)
        if qs.get("scan_loc"):
            extracted_loc_id = qs["scan_loc"][0].strip()
        elif qs.get("scan_act"):
            extracted_act_id = qs["scan_act"][0].strip()
        elif qs.get("scan_art"):
            extracted_art_id = qs["scan_art"][0].strip()
        elif qs.get("qr"):
            extracted_qr_id = qs["qr"][0].strip()

    # 1. Activity QR lookup (?scan_act= or ACT-...)
    act_candidate = extracted_act_id or (raw_val if raw_val.upper().startswith("ACT-") else None)
    if act_candidate:
        act = db.query(ItineraryActivity).filter(ItineraryActivity.activity_id.ilike(act_candidate)).first()
        if act:
            loc = db.query(Location).filter(Location.location_id == act.location_id).first() if act.location_id else None
            return {
                "scan_type": "activity",
                "qr_id": act.activity_id,
                "landmark_name": act.title,
                "matched": True,
                "activity": ItineraryActivityModel.from_orm(act),
                "location": LocationModel.from_orm(loc) if loc else None,
                "article": None,
                "activities": [],
            }

    # 2. Cultural Article QR lookup (?scan_art= or ART-...)
    art_candidate = extracted_art_id or (raw_val if raw_val.upper().startswith("ART-") else None)
    if art_candidate:
        art = db.query(CulturalArticle).filter(CulturalArticle.content_id.ilike(art_candidate)).first()
        if art:
            loc = db.query(Location).filter(Location.location_id == art.location_id).first() if art.location_id else None
            return {
                "scan_type": "article",
                "qr_id": art.content_id,
                "landmark_name": art.title,
                "matched": True,
                "article": CulturalArticleModel.from_orm(art),
                "location": LocationModel.from_orm(loc) if loc else None,
                "activity": None,
                "activities": [],
            }

    # 3. Direct Location lookup (?scan_loc= or LOC-...)
    loc_candidate = extracted_loc_id or raw_val
    direct_loc = db.query(Location).filter(Location.location_id.ilike(loc_candidate)).first()
    if direct_loc:
        article = db.query(CulturalArticle).filter(
            CulturalArticle.location_id == direct_loc.location_id,
            CulturalArticle.status == "published"
        ).first()
        acts = db.query(ItineraryActivity).filter(
            ItineraryActivity.location_id == direct_loc.location_id,
            ItineraryActivity.status == "published"
        ).order_by(ItineraryActivity.day_number, ItineraryActivity.start_time).all()
        return {
            "scan_type": "location",
            "qr_id": direct_loc.location_id,
            "landmark_name": direct_loc.name,
            "matched": True,
            "location": LocationModel.from_orm(direct_loc),
            "article": CulturalArticleModel.from_orm(article) if article else None,
            "activity": None,
            "activities": [
                {
                    "activity_id": a.activity_id,
                    "day_number": a.day_number,
                    "start_time": a.start_time,
                    "end_time": a.end_time,
                    "title": a.title,
                    "description": a.description,
                } for a in acts
            ],
        }

    # 4. Legacy QR mapping lookup
    mapping = db.query(QRMappping).filter(
        QRMappping.qr_id == extracted_qr_id,
        QRMappping.status == "active"
    ).first()

    if not mapping:
        raise HTTPException(
            status_code=404,
            detail="QR code not recognized. Please scan an official Can Tho program QR code."
        )

    article = db.query(CulturalArticle).filter(
        CulturalArticle.content_id == mapping.content_id,
        CulturalArticle.status == "published"
    ).first()

    location = db.query(Location).filter(
        Location.location_id == mapping.location_id
    ).first()

    acts = []
    if location:
        acts = db.query(ItineraryActivity).filter(
            ItineraryActivity.location_id == location.location_id,
            ItineraryActivity.status == "published"
        ).order_by(ItineraryActivity.day_number, ItineraryActivity.start_time).all()

    return {
        "qr_id": mapping.qr_id,
        "landmark_name": mapping.landmark_name,
        "matched": True,
        "article": CulturalArticleModel.from_orm(article) if article else None,
        "location": LocationModel.from_orm(location) if location else None,
        "activities": [
            {
                "activity_id": a.activity_id,
                "day_number": a.day_number,
                "start_time": a.start_time,
                "end_time": a.end_time,
                "title": a.title,
                "description": a.description,
            } for a in acts
        ],
    }

# ================= AI AUTOMATED GUIDE =================

@app.post("/api/guide/ask", response_model=GuideResponse)
def ask_the_guide(req: GuideQuestionRequest, db: Session = Depends(get_db)):
    engine = GroundingEngine(db)
    return engine.handle_request(req.question, offline_mode=req.offline_mode or False)

@app.post("/api/guide/feedback")
def submit_guide_feedback(req: FeedbackRequest, db: Session = Depends(get_db)):
    log = db.query(GuideQueryLog).filter(GuideQueryLog.id == req.log_id).first()
    if log:
        log.feedback = req.feedback
        db.commit()
        return {"status": "success", "message": "Feedback recorded"}
    return {"status": "not_found"}

# ================= ADMIN DASHBOARD & PLANNER =================

@app.get("/api/admin/dashboard")
def get_admin_dashboard(db: Session = Depends(get_db)):
    total_activities = db.query(ItineraryActivity).count()
    published_count = db.query(ItineraryActivity).filter(ItineraryActivity.status == "published").count()
    draft_count = db.query(ItineraryActivity).filter(ItineraryActivity.status == "draft").count()
    pending_approvals = db.query(ItineraryApproval).filter(ItineraryApproval.status == "pending").count()
    pending_registrations = db.query(PendingRegistration).filter(PendingRegistration.status == "pending").count()
    total_registrations = db.query(PendingRegistration).count()
    total_users = db.query(User).count()
    cultural_articles_count = db.query(CulturalArticle).filter(CulturalArticle.status == "published").count()
    total_locations = db.query(Location).count()

    version_num = _get_program_version(db)
    next_version_num = version_num + 1 if draft_count > 0 else version_num

    msg_setting = db.query(ProgramSetting).filter(ProgramSetting.key == "coordinator_message").first()
    time_setting = db.query(ProgramSetting).filter(ProgramSetting.key == "coordinator_time").first()
    day_setting = db.query(ProgramSetting).filter(ProgramSetting.key == "program_day").first()

    return {
        "program_title": "SorSU × CTU Exchange - Can Tho Program",
        "current_version": f"Draft · v{version_num}" if draft_count > 0 else f"Published · v{version_num}",
        "published_version": f"v{version_num}",
        "next_version": f"v{next_version_num}",
        "metrics": {
            "total_activities": total_activities,
            "published_activities": published_count,
            "draft_activities": draft_count,
            "pending_approvals": pending_approvals,
            "pending_registrations": pending_registrations,
            "total_registrations": total_registrations,
            "registered_participants": total_users,
            "approved_articles": cultural_articles_count,
            "total_locations": total_locations
        },
        "coordinator_note": msg_setting.value if msg_setting else "",
        "coordinator_time": time_setting.value if time_setting else "",
        "program_day": int(day_setting.value) if day_setting and day_setting.value.isdigit() else 1
    }

@app.get("/api/admin/approvals")
def get_admin_approvals(status: Optional[str] = "pending", db: Session = Depends(get_db)):
    """Returns faculty change requests across all days"""
    query = db.query(ItineraryApproval)
    if status and status != "all":
        query = query.filter(ItineraryApproval.status == status)
    approvals = query.order_by(ItineraryApproval.day_number, ItineraryApproval.id).all()
    return [
        {
            "id": app.id,
            "activity_id": app.activity_id,
            "day_number": app.day_number,
            "title": app.title,
            "proposed_time": app.proposed_time,
            "change_description": app.change_description,
            "proposed_by": app.proposed_by,
            "status": app.status
        } for app in approvals
    ]

def _get_total_days(db: Session) -> int:
    td_setting = db.query(ProgramSetting).filter(ProgramSetting.key == "total_days").first()
    stored = int(td_setting.value) if td_setting and str(td_setting.value).isdigit() else 1
    max_act = db.query(ItineraryActivity.day_number).order_by(ItineraryActivity.day_number.desc()).first()
    max_day = max_act[0] if max_act and max_act[0] else 1
    return max(stored, max_day, 1)

@app.get("/api/admin/planner")
def get_admin_planner(day: int = 1, db: Session = Depends(get_db)):
    """Returns activities for planner including drafts and dynamic total_days"""
    activities = db.query(ItineraryActivity).filter(
        ItineraryActivity.day_number == day
    ).order_by(ItineraryActivity.display_order, ItineraryActivity.start_time).all()

    approvals = db.query(ItineraryApproval).filter(
        ItineraryApproval.status == "pending"
    ).all()

    return {
        "day": day,
        "total_days": _get_total_days(db),
        "total_activities": len(activities),
        "activities": [ItineraryActivityModel.from_orm(a) for a in activities],
        "pending_reviews": [
            {
                "id": app.id,
                "activity_id": app.activity_id,
                "day_number": app.day_number,
                "title": app.title,
                "proposed_time": app.proposed_time,
                "change_description": app.change_description,
                "proposed_by": app.proposed_by
            } for app in approvals
        ]
    }

@app.post("/api/admin/planner/days")
def set_program_total_days(req: ProgramDaysRequest, db: Session = Depends(get_db)):
    total = max(1, min(int(req.total_days), 30))
    item = db.query(ProgramSetting).filter(ProgramSetting.key == "total_days").first()
    if not item:
        db.add(ProgramSetting(key="total_days", value=str(total)))
    else:
        item.value = str(total)
    db.commit()
    return {"status": "success", "total_days": _get_total_days(db)}

@app.post("/api/admin/planner/activity")
def create_planner_activity(req: ActivityCreateRequest, db: Session = Depends(get_db)):
    day_count = db.query(ItineraryActivity).filter(ItineraryActivity.day_number == req.day_number).count()
    new_id = f"ACT-D{req.day_number}-{uuid.uuid4().hex[:6].upper()}"
    version_num = _get_program_version(db)

    activity = ItineraryActivity(
        activity_id=new_id,
        day_number=req.day_number,
        date=req.date,
        start_time=req.start_time,
        end_time=req.end_time,
        title=req.title,
        venue_name=req.venue_name,
        target_audience=req.target_audience,
        description=req.description,
        location_id=req.location_id,
        status=req.status if req.status in ["draft", "published"] else "draft",
        version=version_num,
        display_order=day_count + 1
    )
    db.add(activity)

    # Ensure total_days covers this activity's day_number
    current_total = _get_total_days(db)
    if req.day_number > current_total:
        td_item = db.query(ProgramSetting).filter(ProgramSetting.key == "total_days").first()
        if not td_item:
            db.add(ProgramSetting(key="total_days", value=str(req.day_number)))
        else:
            td_item.value = str(req.day_number)

    db.commit()
    db.refresh(activity)
    return activity

@app.put("/api/admin/planner/activity/{activity_id}")
def update_planner_activity(
    activity_id: str,
    req: ActivityUpdateRequest,
    db: Session = Depends(get_db)
):
    activity = db.query(ItineraryActivity).filter(
        ItineraryActivity.activity_id == activity_id
    ).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Activity not found")

    if req.day_number is not None:
        activity.day_number = req.day_number
        if req.day_number > _get_total_days(db):
            td_item = db.query(ProgramSetting).filter(ProgramSetting.key == "total_days").first()
            if not td_item:
                db.add(ProgramSetting(key="total_days", value=str(req.day_number)))
            else:
                td_item.value = str(req.day_number)
    if req.date is not None:
        activity.date = req.date
    if req.start_time is not None:
        activity.start_time = req.start_time
    if req.end_time is not None:
        activity.end_time = req.end_time
    if req.title is not None:
        activity.title = req.title
    if req.venue_name is not None:
        activity.venue_name = req.venue_name
    if req.target_audience is not None:
        activity.target_audience = req.target_audience
    if req.description is not None:
        activity.description = req.description
    if req.location_id is not None:
        activity.location_id = req.location_id or None
    if req.status is not None:
        activity.status = req.status

    db.commit()
    db.refresh(activity)
    return activity

@app.post("/api/admin/planner/publish")
def publish_itinerary_version(db: Session = Depends(get_db)):
    """Publishes all current drafts into the next official published version"""
    drafts = db.query(ItineraryActivity).filter(ItineraryActivity.status == "draft").all()
    count = len(drafts)
    current_ver = _get_program_version(db)
    new_ver = current_ver + 1 if count > 0 else current_ver

    for d in drafts:
        d.status = "published"
        d.version = new_ver

    ver_setting = db.query(ProgramSetting).filter(ProgramSetting.key == "itinerary_version").first()
    if not ver_setting:
        db.add(ProgramSetting(key="itinerary_version", value=str(new_ver)))
    else:
        ver_setting.value = str(new_ver)

    db.commit()
    return {
        "status": "success",
        "message": f"Successfully published version v{new_ver} with {count} updated activities.",
        "published_version": f"v{new_ver}",
        "published_count": count
    }

@app.delete("/api/admin/planner/discard")
def discard_itinerary_drafts(db: Session = Depends(get_db)):
    """Deletes all unpublished draft activities"""
    deleted_count = db.query(ItineraryActivity).filter(ItineraryActivity.status == "draft").delete()
    db.commit()
    return {
        "status": "success",
        "message": f"Discarded {deleted_count} unpublished draft activities.",
        "deleted_count": deleted_count
    }

@app.post("/api/admin/approvals/action")
def act_on_approval(req: ApprovalActionRequest, db: Session = Depends(get_db)):
    approval = db.query(ItineraryApproval).filter(ItineraryApproval.id == req.approval_id).first()
    if not approval:
        raise HTTPException(status_code=404, detail="Approval request not found")

    if req.action == "approve":
        approval.status = "approved"
        act = db.query(ItineraryActivity).filter(ItineraryActivity.activity_id == approval.activity_id).first()
        if act:
            if "-" in approval.proposed_time:
                parts = [p.strip() for p in approval.proposed_time.split("-")]
                if len(parts) == 2 and parts[1]:
                    act.end_time = parts[1]
            if act.status == "draft":
                act.status = "published"
    else:
        approval.status = "rejected"

    db.commit()
    return {"status": "success", "new_status": approval.status}

# ================= COORDINATOR BROADCAST NOTICE =================

@app.get("/api/broadcast")
def get_broadcast_notice(db: Session = Depends(get_db)):
    msg_setting = db.query(ProgramSetting).filter(ProgramSetting.key == "coordinator_message").first()
    time_setting = db.query(ProgramSetting).filter(ProgramSetting.key == "coordinator_time").first()
    day_setting = db.query(ProgramSetting).filter(ProgramSetting.key == "program_day").first()

    return {
        "message": msg_setting.value if msg_setting else "",
        "time_label": time_setting.value if time_setting else "",
        "day_number": int(day_setting.value) if day_setting and day_setting.value.isdigit() else 1,
        "total_days": _get_total_days(db),
    }

@app.post("/api/admin/broadcast")
def update_broadcast_notice(req: BroadcastUpdateRequest, db: Session = Depends(get_db)):
    def set_val(k, v):
        item = db.query(ProgramSetting).filter(ProgramSetting.key == k).first()
        if not item:
            item = ProgramSetting(key=k, value=str(v))
            db.add(item)
        else:
            item.value = str(v)

    set_val("coordinator_message", req.message.strip())
    set_val("coordinator_time", (req.time_label or "").strip())
    if req.day_number:
        set_val("program_day", req.day_number)
    db.commit()
    return {"status": "success", "message": "Broadcast notice updated"}

# ================= ADMIN ITINERARY DELETE =================

@app.delete("/api/admin/planner/activity/{activity_id}")
def delete_planner_activity(activity_id: str, db: Session = Depends(get_db)):
    activity = db.query(ItineraryActivity).filter(
        ItineraryActivity.activity_id == activity_id
    ).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Activity not found")
    db.delete(activity)
    db.commit()
    return {"status": "success", "message": f"Activity {activity_id} deleted"}

# ================= ADMIN CULTURAL ARTICLES CRUD =================

@app.get("/api/culture/latest", response_model=Optional[CulturalArticleModel])
def get_latest_cultural_article(db: Session = Depends(get_db)):
    article = db.query(CulturalArticle).filter(
        CulturalArticle.status == "published"
    ).order_by(CulturalArticle.last_updated.desc()).first()
    return article

@app.get("/api/admin/culture", response_model=List[CulturalArticleModel])
def get_admin_cultural_articles(
    category: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(CulturalArticle)
    if category and category.lower() != "all":
        query = query.filter(CulturalArticle.category.ilike(category))
    return query.order_by(CulturalArticle.last_updated.desc()).all()

@app.post("/api/admin/culture")
def create_cultural_article(req: CulturalArticleCreateRequest, db: Session = Depends(get_db)):
    new_id = f"ART-{uuid.uuid4().hex[:6].upper()}"

    article = CulturalArticle(
        content_id=new_id,
        title=req.title,
        category=req.category,
        summary=req.summary,
        content=req.content,
        fact_1=req.fact_1,
        fact_2=req.fact_2,
        vietnamese_word=req.vietnamese_word,
        word_translation=req.word_translation,
        source_title=req.source_title,
        source_author=req.source_author,
        source_date=req.source_date,
        source_label=req.source_label,
        location_id=req.location_id or None,
        status=req.status
    )
    db.add(article)
    db.commit()
    db.refresh(article)
    return article

@app.put("/api/admin/culture/{content_id}")
def update_cultural_article(content_id: str, req: CulturalArticleCreateRequest, db: Session = Depends(get_db)):
    article = db.query(CulturalArticle).filter(CulturalArticle.content_id == content_id).first()
    if not article:
        raise HTTPException(status_code=404, detail="Cultural article not found")

    article.title = req.title
    article.category = req.category
    article.summary = req.summary
    article.content = req.content
    article.fact_1 = req.fact_1
    article.fact_2 = req.fact_2
    article.vietnamese_word = req.vietnamese_word
    article.word_translation = req.word_translation
    article.source_title = req.source_title
    article.source_author = req.source_author
    article.source_date = req.source_date
    article.source_label = req.source_label
    article.location_id = req.location_id or None
    article.status = req.status

    db.commit()
    db.refresh(article)
    return article

@app.delete("/api/admin/culture/{content_id}")
def delete_cultural_article(content_id: str, db: Session = Depends(get_db)):
    article = db.query(CulturalArticle).filter(CulturalArticle.content_id == content_id).first()
    if not article:
        raise HTTPException(status_code=404, detail="Cultural article not found")

    db.query(QRMappping).filter(QRMappping.content_id == content_id).delete()
    db.delete(article)
    db.commit()
    return {"status": "success", "message": f"Article {content_id} deleted"}

# ================= ADMIN LOCATIONS CRUD =================

@app.get("/api/admin/locations-with-days")
def get_admin_locations_with_days(day: Optional[int] = None, db: Session = Depends(get_db)):
    locs = db.query(Location).order_by(Location.location_id).all()
    acts = db.query(ItineraryActivity).order_by(ItineraryActivity.day_number, ItineraryActivity.start_time).all()
    acts_by_loc = {}
    for a in acts:
        if a.location_id:
            acts_by_loc.setdefault(a.location_id, []).append({
                "activity_id": a.activity_id,
                "day_number": a.day_number,
                "start_time": a.start_time,
                "title": a.title,
                "status": a.status,
            })

    result = []
    for loc in locs:
        assigned = acts_by_loc.get(loc.location_id, [])
        days = sorted({a["day_number"] for a in assigned})
        if day is not None and day not in days:
            continue
        result.append({
            "location_id": loc.location_id,
            "name": loc.name,
            "address": loc.address,
            "latitude": loc.latitude,
            "longitude": loc.longitude,
            "map_reference": loc.map_reference,
            "description": loc.description,
            "image_url": loc.image_url,
            "days": days,
            "assigned_activities": assigned,
        })
    return result

class ImageUploadPayload(BaseModel):
    filename: str
    data_url: str

@app.post("/api/admin/upload-image")
def upload_place_image(req: ImageUploadPayload):
    """Uploads a base64 place image for a location and returns its static web path."""
    ext = os.path.splitext(req.filename or "")[1].lower()
    if ext not in (".jpg", ".jpeg", ".png", ".webp", ".gif"):
        ext = ".jpg"
    raw = (req.data_url or "").strip()
    if "," in raw:
        header, b64_part = raw.split(",", 1)
        if "image/png" in header:
            ext = ".png"
        elif "image/webp" in header:
            ext = ".webp"
    else:
        b64_part = raw

    try:
        data = base64.b64decode(b64_part)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid image data.")

    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image size must be under 8 MB.")

    uploads_dir = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "web_app", "assets", "uploads"
    )
    os.makedirs(uploads_dir, exist_ok=True)
    fname = f"loc_{uuid.uuid4().hex[:10]}{ext}"
    out_path = os.path.join(uploads_dir, fname)
    with open(out_path, "wb") as f:
        f.write(data)
    return {"image_url": f"/app/assets/uploads/{fname}"}

@app.post("/api/admin/locations")
def create_location(req: LocationCreateRequest, db: Session = Depends(get_db)):
    loc_id = req.location_id.strip() or f"LOC-{uuid.uuid4().hex[:6].upper()}"
    existing = db.query(Location).filter(Location.location_id == loc_id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Location ID already exists")

    loc = Location(
        location_id=loc_id,
        name=req.name,
        address=req.address,
        latitude=req.latitude,
        longitude=req.longitude,
        map_reference=req.map_reference,
        description=req.description,
        image_url=req.image_url,
    )
    db.add(loc)
    db.commit()
    db.refresh(loc)
    return loc

@app.put("/api/admin/locations/{location_id}")
def update_location(location_id: str, req: LocationUpdateRequest, db: Session = Depends(get_db)):
    loc = db.query(Location).filter(Location.location_id == location_id).first()
    if not loc:
        raise HTTPException(status_code=404, detail="Location not found")

    if req.name is not None:
        loc.name = req.name
    if req.address is not None:
        loc.address = req.address
    if req.latitude is not None:
        loc.latitude = req.latitude
    if req.longitude is not None:
        loc.longitude = req.longitude
    if req.map_reference is not None:
        loc.map_reference = req.map_reference
    if req.description is not None:
        loc.description = req.description
    if req.image_url is not None:
        loc.image_url = req.image_url or None

    db.commit()
    db.refresh(loc)
    return loc

@app.delete("/api/admin/locations/{location_id}")
def delete_location(location_id: str, db: Session = Depends(get_db)):
    loc = db.query(Location).filter(Location.location_id == location_id).first()
    if not loc:
        raise HTTPException(status_code=404, detail="Location not found")

    # Detach foreign key references cleanly before deletion
    db.query(ItineraryActivity).filter(ItineraryActivity.location_id == location_id).update({"location_id": None})
    db.query(CulturalArticle).filter(CulturalArticle.location_id == location_id).update({"location_id": None})
    db.query(QRMappping).filter(QRMappping.location_id == location_id).delete()
    for r in db.query(DayRoute).all():
        if isinstance(r.stops, list) and any(s.get("location_id") == location_id for s in r.stops):
            r.stops = [s for s in r.stops if s.get("location_id") != location_id]

    db.delete(loc)
    db.commit()
    return {"status": "success", "message": f"Location {location_id} deleted"}

# ================= DAY ROUTES (GRAB-STYLE NAVIGATION) =================

def _serialize_day_route(route: DayRoute, db: Session) -> dict:
    locs_by_id = {loc.location_id: loc for loc in db.query(Location).all()}
    acts = db.query(ItineraryActivity).filter(ItineraryActivity.day_number == route.day_number).order_by(ItineraryActivity.start_time).all()
    acts_by_loc = {}
    for a in acts:
        if a.location_id and a.location_id not in acts_by_loc:
            acts_by_loc[a.location_id] = a

    resolved_stops = []
    raw_stops = route.stops if isinstance(route.stops, list) else []
    for idx, item in enumerate(raw_stops):
        loc_id = item.get("location_id")
        loc = locs_by_id.get(loc_id)
        if not loc or loc.latitude is None or loc.longitude is None:
            continue
        linked_act = acts_by_loc.get(loc_id)
        resolved_stops.append({
            "order": idx + 1,
            "location_id": loc.location_id,
            "name": loc.name,
            "address": loc.address,
            "latitude": loc.latitude,
            "longitude": loc.longitude,
            "map_reference": loc.map_reference,
            "description": loc.description,
            "image_url": loc.image_url,
            "note": item.get("note") or (linked_act.title if linked_act else None),
            "start_time": linked_act.start_time if linked_act else None,
        })
    return {
        "id": route.id,
        "day_number": route.day_number,
        "title": route.title,
        "status": route.status,
        "stops": resolved_stops,
        "updated_at": route.updated_at.isoformat() if route.updated_at else None,
    }

@app.get("/api/routes")
def get_published_routes(day: Optional[int] = None, db: Session = Depends(get_db)):
    """Returns published routes with resolved stop coordinates for the student app."""
    query = db.query(DayRoute).filter(DayRoute.status == "published")
    if day is not None:
        query = query.filter(DayRoute.day_number == day)
    routes = query.order_by(DayRoute.day_number, DayRoute.id).all()
    return [_serialize_day_route(r, db) for r in routes]

@app.get("/api/admin/routes")
def get_admin_routes(day: Optional[int] = None, db: Session = Depends(get_db)):
    """Returns all routes (draft + published) for the coordinator console."""
    query = db.query(DayRoute)
    if day is not None:
        query = query.filter(DayRoute.day_number == day)
    routes = query.order_by(DayRoute.day_number, DayRoute.id).all()
    return [_serialize_day_route(r, db) for r in routes]

@app.post("/api/admin/routes")
def save_admin_route(req: DayRouteSaveRequest, db: Session = Depends(get_db)):
    if not req.stops or len(req.stops) < 2:
        raise HTTPException(status_code=400, detail="A route requires at least 2 pinpoints on the map.")
    status_val = req.status if req.status in ("draft", "published") else "published"
    stops_json = [{"location_id": s.location_id, "note": s.note} for s in req.stops]

    existing = db.query(DayRoute).filter(DayRoute.day_number == req.day_number).first()
    if existing:
        existing.title = req.title.strip() or f"Day {req.day_number} Route"
        existing.stops = stops_json
        existing.status = status_val
        route = existing
    else:
        route = DayRoute(
            day_number=req.day_number,
            title=req.title.strip() or f"Day {req.day_number} Route",
            stops=stops_json,
            status=status_val,
        )
        db.add(route)

    if req.day_number > _get_total_days(db):
        td_item = db.query(ProgramSetting).filter(ProgramSetting.key == "total_days").first()
        if not td_item:
            db.add(ProgramSetting(key="total_days", value=str(req.day_number)))
        else:
            td_item.value = str(req.day_number)

    db.commit()
    db.refresh(route)
    return _serialize_day_route(route, db)

@app.post("/api/admin/routes/{route_id}/publish")
def publish_admin_route(route_id: int, db: Session = Depends(get_db)):
    route = db.query(DayRoute).filter(DayRoute.id == route_id).first()
    if not route:
        raise HTTPException(status_code=404, detail="Route not found")
    route.status = "published"
    db.commit()
    db.refresh(route)
    return _serialize_day_route(route, db)

@app.delete("/api/admin/routes/{route_id}")
def delete_admin_route(route_id: int, db: Session = Depends(get_db)):
    route = db.query(DayRoute).filter(DayRoute.id == route_id).first()
    if not route:
        raise HTTPException(status_code=404, detail="Route not found")
    db.delete(route)
    db.commit()
    return {"status": "success"}

@app.get("/api/admin/registrations", response_model=List[PendingRegistrationResponse])
def list_registrations(status_filter: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(PendingRegistration)
    if status_filter and status_filter != "all":
        if status_filter in ("student", "professor"):
            query = query.filter(PendingRegistration.role == status_filter)
        else:
            query = query.filter(PendingRegistration.status == status_filter)
    return query.order_by(PendingRegistration.id.desc()).all()

def _generate_unique_invite_code(role: str, db: Session) -> str:
    prefix = "SORSU-PROF" if role.lower() == "professor" else "SORSU-STU"
    for _ in range(25):
        suffix = f"{secrets.randbelow(9000) + 1000}"
        candidate = f"{prefix}-{suffix}"
        if not db.query(User).filter(User.invite_code == candidate).first():
            return candidate
    return f"{prefix}-{uuid.uuid4().hex[:4].upper()}"

@app.post("/api/admin/registrations/{reg_id}/confirm")
def confirm_registration(reg_id: int, db: Session = Depends(get_db)):
    reg = db.query(PendingRegistration).filter(PendingRegistration.id == reg_id).first()
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    if reg.status == "approved":
        return {
            "status": "already_approved",
            "invite_code": reg.generated_invite_code,
        }

    invite_code = _generate_unique_invite_code(reg.role, db)
    parts = [p for p in reg.full_name.strip().split() if p]
    initials = ((parts[0][0] + parts[-1][0]) if len(parts) >= 2 else reg.full_name[:2]).upper()
    cohort = "SorSU Faculty Delegation" if reg.role == "professor" else "SorSU · Cohort A"

    new_user = User(
        invite_code=invite_code,
        full_name=reg.full_name,
        school_id=reg.school_id,
        email=reg.email,
        password_hash=reg.password_hash,
        age=reg.age,
        role=reg.role,
        cohort=cohort,
        avatar_initials=initials,
    )
    db.add(new_user)

    reg.status = "approved"
    reg.generated_invite_code = invite_code
    reg.email_sent = False
    reg.email_status_note = "Confirmed · Invite code shown after login"
    reg.reviewed_at = datetime.now(timezone.utc)

    db.commit()
    return {
        "status": "success",
        "invite_code": invite_code,
    }

@app.post("/api/admin/registrations/{reg_id}/reject")
def reject_registration(reg_id: int, db: Session = Depends(get_db)):
    reg = db.query(PendingRegistration).filter(PendingRegistration.id == reg_id).first()
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    reg.status = "rejected"
    reg.email_status_note = "Declined by administrator."
    reg.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    return {"status": "success"}

@app.delete("/api/admin/registrations/{reg_id}")
def delete_registration_and_revoke(reg_id: int, db: Session = Depends(get_db)):
    """Allows the administrator to revoke access and remove a registered participant."""
    reg = db.query(PendingRegistration).filter(PendingRegistration.id == reg_id).first()
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    db.query(User).filter(
        User.role != "admin",
        ((User.email.ilike(reg.email)) | (User.school_id.ilike(reg.school_id)))
    ).delete(synchronize_session=False)
    db.delete(reg)
    db.commit()
    return {"status": "success"}

@app.get("/")
def get_root():
    return {
        "title": "SorSU × CTU Exchange Program - Cultural Information Assistant",
        "mobile_app_url": "/app/",
        "admin_console_url": "/admin/",
        "api_docs_url": "/docs",
        "technology_stack": {
            "backend": "Python (FastAPI)",
            "database": "PostgreSQL (cultural_db)",
            "mobile_frontend": "Flutter (Dart)",
            "admin_console": "JavaScript"
        }
    }

# Mount static files if web directory exists
web_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web_app")
if os.path.exists(web_dir):
    app.mount("/app", StaticFiles(directory=web_dir, html=True), name="web_app")

admin_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "admin_app")
if os.path.exists(admin_dir):
    app.mount("/admin", StaticFiles(directory=admin_dir, html=True), name="admin_app")
