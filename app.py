
from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from pwdlib import PasswordHash
from jose import jwt, JWTError
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from psycopg2.extras import RealDictCursor

from datetime import datetime, timedelta, timezone
from decimal import Decimal
from email.message import EmailMessage
from database.db_connection import get_connection as db_connect

import os
import re
import secrets
import smtplib
import ssl


# =====================================================
# APPLICATION CONFIGURATION
# =====================================================

app = FastAPI(
    title="SettlementGuard",
    description="Financial Trade Settlement and Reconciliation System",
    version="1.5.0"
)


# =====================================================
# CORS CONFIGURATION
# =====================================================

frontend_origins = os.getenv(
    "FRONTEND_ORIGINS",
    "http://127.0.0.1:5500,http://localhost:5500"
)

allowed_origins = [
    origin.strip()
    for origin in frontend_origins.split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


# =====================================================
# SECURITY CONFIGURATION
# =====================================================

SECRET_KEY = os.getenv("JWT_SECRET_KEY")
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")

ALGORITHM = "HS256"

if not SECRET_KEY:
    raise RuntimeError(
        "JWT_SECRET_KEY environment variable is missing"
    )

password_hash = PasswordHash.recommended()
bearer_scheme = HTTPBearer(auto_error=False)


# =====================================================
# DATABASE CONNECTION
# =====================================================

def get_connection():

    connection = db_connect()

    if connection is None:
        raise HTTPException(
            status_code=503,
            detail="Database connection failed"
        )

    return connection


# =====================================================
# JWT SECURITY
# =====================================================

def create_access_token(user_id):

    payload = {
        "user_id": user_id,
        "exp": datetime.now(timezone.utc) + timedelta(hours=2)
    }

    return jwt.encode(
        payload,
        SECRET_KEY,
        algorithm=ALGORITHM
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)
):

    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Please login first"
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        if payload.get("purpose") == "password_reset":
            raise HTTPException(
                status_code=401,
                detail="Please use your login token"
            )

        user_id = payload.get("user_id")

        if user_id is None:
            raise HTTPException(
                status_code=401,
                detail="Invalid token"
            )

        return int(user_id)

    except HTTPException:
        raise

    except (JWTError, TypeError, ValueError):
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token"
        )


# =====================================================
# HELPER FUNCTIONS
# =====================================================

def create_audit_log(cursor, trade_id, action, details):

    cursor.execute("""
        INSERT INTO audit_logs (
            trade_id,
            action,
            details
        )
        VALUES (%s, %s, %s)
    """, (
        trade_id,
        action,
        details[:255]
    ))


def validate_email(email):

    return bool(
        re.match(
            r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
            email
        )
    )


def validate_password(password):

    if len(password) < 8:
        raise HTTPException(
            400,
            "Password must contain at least 8 characters"
        )

    if not re.search(r"[A-Z]", password):
        raise HTTPException(
            400,
            "Password needs an uppercase letter"
        )

    if not re.search(r"[a-z]", password):
        raise HTTPException(
            400,
            "Password needs a lowercase letter"
        )

    if not re.search(r"[0-9]", password):
        raise HTTPException(
            400,
            "Password needs a number"
        )

    if not re.search(r"[^A-Za-z0-9]", password):
        raise HTTPException(
            400,
            "Password needs a special character"
        )


# =====================================================
# REQUEST MODELS
# =====================================================

class SignupData(BaseModel):

    full_name: str = Field(
        min_length=2,
        max_length=100
    )

    email: str

    password: str = Field(
        min_length=8,
        max_length=128
    )


class LoginData(BaseModel):

    email: str
    password: str


class GoogleLoginData(BaseModel):

    credential: str


class TradeData(BaseModel):

    buyer_name: str = Field(
        min_length=1,
        max_length=100
    )

    seller_name: str = Field(
        min_length=1,
        max_length=100
    )

    stock_name: str = Field(
        min_length=1,
        max_length=50
    )

    buyer_quantity: int = Field(gt=0)
    seller_quantity: int = Field(gt=0)

    buyer_price: Decimal = Field(
        gt=0,
        max_digits=10,
        decimal_places=2
    )

    seller_price: Decimal = Field(
        gt=0,
        max_digits=10,
        decimal_places=2
    )


class ForgotPasswordData(BaseModel):

    email: str


class VerifyOTPData(BaseModel):

    email: str

    otp: str = Field(
        min_length=6,
        max_length=6
    )


class ResetPasswordData(BaseModel):

    reset_token: str

    new_password: str = Field(
        min_length=8,
        max_length=128
    )


# =====================================================
# EMAIL OTP CONFIGURATION
# =====================================================

def send_otp_email(receiver_email, otp):

    sender_email = os.getenv("SMTP_EMAIL")
    sender_password = os.getenv("SMTP_APP_PASSWORD")

    if not sender_email or not sender_password:
        raise RuntimeError(
            "SMTP email configuration is missing"
        )

    message = EmailMessage()

    message["Subject"] = (
        "SettlementGuard - Password Reset OTP"
    )

    message["From"] = sender_email
    message["To"] = receiver_email

    message.set_content(f"""
Hello,

We received a request to reset your SettlementGuard password.

Your verification code is: {otp}

This code expires in 10 minutes.

If you did not request this password reset, please ignore this email.

Regards,
SettlementGuard Security Team
""")

    context = ssl.create_default_context()

    with smtplib.SMTP_SSL(
        "smtp.gmail.com",
        465,
        context=context,
        timeout=20
    ) as server:

        server.login(
            sender_email,
            sender_password.replace(" ", "")
        )

        server.send_message(message)


# =====================================================
# SIGNUP
# =====================================================

@app.post("/api/signup")
def signup(data: SignupData):

    validate_password(data.password)

    if not validate_email(data.email):
        raise HTTPException(
            400,
            "Enter a valid email address"
        )

    connection = get_connection()
    cursor = connection.cursor()

    try:

        email = data.email.strip().lower()

        cursor.execute(
            "SELECT user_id FROM users WHERE email = %s",
            (email,)
        )

        if cursor.fetchone():
            raise HTTPException(
                409,
                "Email already registered"
            )

        hashed_password = password_hash.hash(
            data.password
        )

        cursor.execute("""
            INSERT INTO users (
                full_name,
                email,
                password_hash
            )
            VALUES (%s, %s, %s)
            RETURNING user_id
        """, (
            data.full_name.strip(),
            email,
            hashed_password
        ))

        user_id = cursor.fetchone()[0]

        connection.commit()

        return {
            "message": "Account created successfully",
            "access_token": create_access_token(user_id),
            "token_type": "bearer",
            "full_name": data.full_name.strip()
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        cursor.close()
        connection.close()


# =====================================================
# LOGIN
# =====================================================

@app.post("/api/login")
def login(data: LoginData):

    connection = get_connection()

    cursor = connection.cursor(
        cursor_factory=RealDictCursor
    )

    try:

        cursor.execute(
            "SELECT * FROM users WHERE email = %s",
            (data.email.strip().lower(),)
        )

        user = cursor.fetchone()

        if not user or not password_hash.verify(
            data.password,
            user["password_hash"]
        ):

            raise HTTPException(
                401,
                "Invalid email or password"
            )

        return {
            "message": "Login successful",
            "access_token": create_access_token(
                user["user_id"]
            ),
            "token_type": "bearer",
            "full_name": user["full_name"]
        }

    finally:
        cursor.close()
        connection.close()


# =====================================================
# GOOGLE SIGN-IN
# =====================================================

@app.post("/api/google-login")
def google_login(data: GoogleLoginData):

    if not GOOGLE_CLIENT_ID:
        raise HTTPException(
            500,
            "Google Client ID is not configured"
        )

    try:

        google_user = google_id_token.verify_oauth2_token(
            data.credential,
            google_requests.Request(),
            GOOGLE_CLIENT_ID
        )

        email = google_user.get(
            "email", ""
        ).strip().lower()

        full_name = google_user.get(
            "name", "Google User"
        )

        email_verified = google_user.get(
            "email_verified", False
        )

        if not email or not email_verified:
            raise HTTPException(
                401,
                "Google email is not verified"
            )

    except ValueError:
        raise HTTPException(
            401,
            "Invalid Google authentication"
        )

    connection = get_connection()

    cursor = connection.cursor(
        cursor_factory=RealDictCursor
    )

    try:

        cursor.execute(
            """
            SELECT user_id, full_name, email
            FROM users
            WHERE email = %s
            """,
            (email,)
        )

        user = cursor.fetchone()

        if not user:

            unusable_password = password_hash.hash(
                secrets.token_urlsafe(48)
            )

            cursor.execute("""
                INSERT INTO users (
                    full_name,
                    email,
                    password_hash
                )
                VALUES (%s, %s, %s)
                RETURNING user_id
            """, (
                full_name[:100],
                email,
                unusable_password
            ))

            user_id = cursor.fetchone()["user_id"]
            account_name = full_name[:100]

        else:

            user_id = user["user_id"]
            account_name = user["full_name"]

        connection.commit()

        return {
            "message": "Google login successful",
            "access_token": create_access_token(user_id),
            "token_type": "bearer",
            "full_name": account_name
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        cursor.close()
        connection.close()


# =====================================================
# FORGOT PASSWORD - SEND OTP
# =====================================================

@app.post("/api/forgot-password")
def forgot_password(data: ForgotPasswordData):

    email = data.email.strip().lower()

    if not validate_email(email):
        raise HTTPException(
            400,
            "Enter a valid email address"
        )

    connection = get_connection()

    cursor = connection.cursor(
        cursor_factory=RealDictCursor
    )

    try:

        cursor.execute(
            "SELECT user_id FROM users WHERE email = %s",
            (email,)
        )

        user = cursor.fetchone()

        if not user:
            return {
                "message": (
                    "If this email is registered, "
                    "a verification code will be sent."
                )
            }

        user_id = user["user_id"]

        cursor.execute("""
            SELECT otp_id
            FROM password_reset_otps
            WHERE user_id = %s
              AND created_at >= NOW() - INTERVAL '1 minute'
            LIMIT 1
        """, (user_id,))

        if cursor.fetchone():

            raise HTTPException(
                429,
                "Please wait one minute before requesting another OTP"
            )

        cursor.execute("""
            UPDATE password_reset_otps
            SET used = TRUE
            WHERE user_id = %s
              AND used = FALSE
        """, (user_id,))

        otp = str(
            secrets.randbelow(900000) + 100000
        )

        otp_hash = password_hash.hash(otp)

        expires_at = (
            datetime.now() + timedelta(minutes=10)
        )

        cursor.execute("""
            INSERT INTO password_reset_otps (
                user_id,
                otp_hash,
                expires_at
            )
            VALUES (%s, %s, %s)
            RETURNING otp_id
        """, (
            user_id,
            otp_hash,
            expires_at
        ))

        otp_id = cursor.fetchone()["otp_id"]

        connection.commit()

        try:
            send_otp_email(email, otp)

        except Exception:

            cursor.execute("""
                UPDATE password_reset_otps
                SET used = TRUE
                WHERE otp_id = %s
            """, (otp_id,))

            connection.commit()

            raise HTTPException(
                503,
                "Unable to send verification email. Please check email configuration."
            )

        return {
            "message": (
                "If this email is registered, "
                "a verification code will be sent."
            )
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        cursor.close()
        connection.close()


# =====================================================
# VERIFY OTP
# =====================================================

@app.post("/api/verify-otp")
def verify_otp(data: VerifyOTPData):

    email = data.email.strip().lower()

    if not validate_email(email):
        raise HTTPException(
            400,
            "Enter a valid email address"
        )

    if not data.otp.isdigit():
        raise HTTPException(
            400,
            "Enter a valid 6-digit OTP"
        )

    connection = get_connection()

    cursor = connection.cursor(
        cursor_factory=RealDictCursor
    )

    try:

        cursor.execute("""
            SELECT
                o.otp_id,
                o.otp_hash,
                o.expires_at,
                o.attempts,
                o.used,
                u.user_id
            FROM password_reset_otps AS o
            INNER JOIN users AS u
                ON u.user_id = o.user_id
            WHERE u.email = %s
            ORDER BY o.otp_id DESC
            LIMIT 1
            FOR UPDATE OF o
        """, (email,))

        record = cursor.fetchone()

        if not record or record["used"]:
            raise HTTPException(
                400,
                "Invalid or expired OTP"
            )

        if record["expires_at"] <= datetime.now():

            cursor.execute("""
                UPDATE password_reset_otps
                SET used = TRUE
                WHERE otp_id = %s
            """, (record["otp_id"],))

            connection.commit()

            raise HTTPException(
                400,
                "OTP has expired. Request a new OTP"
            )

        if record["attempts"] >= 5:

            cursor.execute("""
                UPDATE password_reset_otps
                SET used = TRUE
                WHERE otp_id = %s
            """, (record["otp_id"],))

            connection.commit()

            raise HTTPException(
                429,
                "Too many attempts. Request a new OTP"
            )

        if not password_hash.verify(
            data.otp,
            record["otp_hash"]
        ):

            cursor.execute("""
                UPDATE password_reset_otps
                SET attempts = attempts + 1,
                    used = CASE
                        WHEN attempts + 1 >= 5 THEN TRUE
                        ELSE used
                    END
                WHERE otp_id = %s
            """, (record["otp_id"],))

            connection.commit()

            raise HTTPException(
                400,
                "Incorrect OTP"
            )

        cursor.execute("""
            UPDATE password_reset_otps
            SET used = TRUE
            WHERE otp_id = %s
        """, (record["otp_id"],))

        connection.commit()

        reset_token = jwt.encode(
            {
                "user_id": record["user_id"],
                "purpose": "password_reset",
                "exp": (
                    datetime.now(timezone.utc)
                    + timedelta(minutes=10)
                )
            },
            SECRET_KEY,
            algorithm=ALGORITHM
        )

        return {
            "message": "OTP verified successfully",
            "reset_token": reset_token
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        cursor.close()
        connection.close()


# =====================================================
# RESET PASSWORD
# =====================================================

@app.post("/api/reset-password")
def reset_password(data: ResetPasswordData):

    validate_password(data.new_password)

    try:

        payload = jwt.decode(
            data.reset_token,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        if payload.get("purpose") != "password_reset":
            raise HTTPException(
                401,
                "Invalid password reset token"
            )

        user_id = payload.get("user_id")

        if not user_id:
            raise HTTPException(
                401,
                "Invalid password reset token"
            )

    except HTTPException:
        raise

    except JWTError:
        raise HTTPException(
            401,
            "Reset session expired. Please verify your OTP again"
        )

    connection = get_connection()
    cursor = connection.cursor()

    try:

        new_hash = password_hash.hash(
            data.new_password
        )

        cursor.execute("""
            UPDATE users
            SET password_hash = %s
            WHERE user_id = %s
        """, (
            new_hash,
            user_id
        ))

        if cursor.rowcount == 0:
            raise HTTPException(
                404,
                "User not found"
            )

        connection.commit()

        return {
            "message": (
                "Password reset successfully. "
                "Please login with your new password."
            )
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        cursor.close()
        connection.close()


# =====================================================
# HOME
# =====================================================

@app.get("/")
def home():

    return {
        "message": "SettlementGuard Backend Running!"
    }


# =====================================================
# GET USER TRADES
# =====================================================

@app.get("/api/trades")
def get_trades(
    current_user: int = Depends(get_current_user)
):

    connection = get_connection()

    cursor = connection.cursor(
        cursor_factory=RealDictCursor
    )

    try:

        cursor.execute("""
            SELECT *
            FROM trades
            WHERE user_id = %s
            ORDER BY trade_id DESC
        """, (current_user,))

        return cursor.fetchall()

    finally:
        cursor.close()
        connection.close()


# =====================================================
# USER DASHBOARD
# =====================================================

@app.get("/api/dashboard")
def dashboard(
    current_user: int = Depends(get_current_user)
):

    connection = get_connection()

    cursor = connection.cursor(
        cursor_factory=RealDictCursor
    )

    try:

        cursor.execute("""
            SELECT
                COUNT(*) AS total,

                COUNT(*) FILTER (
                    WHERE trade_status = 'MATCHED'
                ) AS matched,

                COUNT(*) FILTER (
                    WHERE trade_status = 'MISMATCHED'
                ) AS mismatched,

                COUNT(*) FILTER (
                    WHERE payment_status = 'COMPLETED'
                    AND share_transfer_status = 'COMPLETED'
                ) AS settled

            FROM trades
            WHERE user_id = %s
        """, (current_user,))

        return cursor.fetchone()

    finally:
        cursor.close()
        connection.close()


# =====================================================
# ADD TRADE + EXACT MATCHING
# =====================================================

@app.post("/api/trades")
def add_trade(
    data: TradeData,
    current_user: int = Depends(get_current_user)
):

    reasons = []

    if data.buyer_quantity != data.seller_quantity:

        reasons.append(
            f"Quantity mismatch: Buyer {data.buyer_quantity}, "
            f"Seller {data.seller_quantity}"
        )

    if data.buyer_price != data.seller_price:

        reasons.append(
            f"Price mismatch: Buyer {data.buyer_price}, "
            f"Seller {data.seller_price}"
        )

    status = (
        "MISMATCHED"
        if reasons
        else "MATCHED"
    )

    mismatch_reason = (
        "; ".join(reasons)
        if reasons
        else None
    )

    connection = get_connection()
    cursor = connection.cursor()

    try:

        cursor.execute("""
            INSERT INTO trades (
                buyer_name,
                seller_name,
                stock_name,
                buyer_quantity,
                seller_quantity,
                buyer_price,
                seller_price,
                trade_status,
                mismatch_reason,
                user_id
            )
            VALUES (
                %s, %s, %s, %s, %s,
                %s, %s, %s, %s, %s
            )
            RETURNING trade_id
        """, (
            data.buyer_name.strip(),
            data.seller_name.strip(),
            data.stock_name.strip(),
            data.buyer_quantity,
            data.seller_quantity,
            data.buyer_price,
            data.seller_price,
            status,
            mismatch_reason,
            current_user
        ))

        trade_id = cursor.fetchone()[0]

        details = (
            f"Trade created: {status}. "
            f"{mismatch_reason or 'Buyer and seller details match exactly.'}"
        )

        create_audit_log(
            cursor,
            trade_id,
            "TRADE_CREATED",
            details
        )

        connection.commit()

        return {
            "message": "Trade added successfully",
            "trade_id": trade_id,
            "status": status,
            "mismatch_reason": mismatch_reason
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        cursor.close()
        connection.close()


# =====================================================
# SETTLE MATCHED TRADE
# =====================================================

@app.patch("/api/trades/{trade_id}/settle")
def settle_trade(
    trade_id: int,
    current_user: int = Depends(get_current_user)
):

    connection = get_connection()
    cursor = connection.cursor()

    try:

        cursor.execute("""
            UPDATE trades
            SET payment_status = 'COMPLETED',
                share_transfer_status = 'COMPLETED'
            WHERE trade_id = %s
              AND user_id = %s
              AND trade_status = 'MATCHED'
        """, (
            trade_id,
            current_user
        ))

        if not cursor.rowcount:

            raise HTTPException(
                404,
                "Matched trade not found in your account"
            )

        create_audit_log(
            cursor,
            trade_id,
            "TRADE_SETTLED",
            "Payment and share transfer completed"
        )

        connection.commit()

        return {
            "success": True,
            "message": "Trade settled successfully"
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        cursor.close()
        connection.close()


# =====================================================
# USER AUDIT LOGS
# =====================================================

@app.get("/api/audit-logs")
def get_audit_logs(
    current_user: int = Depends(get_current_user)
):

    connection = get_connection()

    cursor = connection.cursor(
        cursor_factory=RealDictCursor
    )

    try:

        cursor.execute("""
            SELECT
                al.log_id,
                al.trade_id,
                al.action,
                al.details,
                al.created_at
            FROM audit_logs AS al
            INNER JOIN trades AS t
                ON t.trade_id = al.trade_id
            WHERE t.user_id = %s
            ORDER BY al.log_id DESC
        """, (current_user,))

        return cursor.fetchall()

    finally:
        cursor.close()
        connection.close()


# =====================================================
# USER PROFILE
# =====================================================

@app.get("/api/profile")
def get_profile(
    current_user: int = Depends(get_current_user)
):

    connection = get_connection()

    cursor = connection.cursor(
        cursor_factory=RealDictCursor
    )

    try:

        cursor.execute("""
            SELECT
                user_id,
                full_name,
                email,
                created_at
            FROM users
            WHERE user_id = %s
        """, (current_user,))

        user = cursor.fetchone()

        if not user:

            raise HTTPException(
                404,
                "User profile not found"
            )

        return user

    finally:
        cursor.close()
        connection.close()
