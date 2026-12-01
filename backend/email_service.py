"""
Email delivery service for sending approved invitation codes to participants.
Reads SMTP settings from DB-configured overrides first, then environment/.env.
Supports Gmail App Passwords (automatically strips spaces and defaults to smtp.gmail.com:587).
Falls back cleanly to saving an outbox preview file so local testing never fails.
"""
import os
import smtplib
from datetime import datetime
from email.message import EmailMessage
from html import escape as _html_escape
from typing import Dict, Optional
from urllib.parse import quote


def send_invitation_email(
    to_email: str,
    full_name: str,
    role: str,
    school_id: str,
    invite_code: str,
    app_login_url: str,
    smtp_config: Optional[Dict[str, str]] = None,
) -> Dict[str, object]:
    cfg = smtp_config or {}
    smtp_user = (cfg.get("smtp_user") or os.getenv("SMTP_USER", "")).strip()
    raw_pass = (cfg.get("smtp_pass") or os.getenv("SMTP_PASS", "")).strip()
    # Google displays 16-char App Passwords with spaces; strip them automatically
    smtp_pass = raw_pass.replace(" ", "")
    smtp_host = (cfg.get("smtp_host") or os.getenv("SMTP_HOST", "")).strip()
    if not smtp_host and smtp_user:
        smtp_host = "smtp.gmail.com"
    smtp_port_str = (cfg.get("smtp_port") or os.getenv("SMTP_PORT", "587")).strip() or "587"
    smtp_port = int(smtp_port_str)
    smtp_from = (cfg.get("smtp_from") or os.getenv("SMTP_FROM", "") or smtp_user or "noreply@sorsu-ctu-exchange.local").strip()

    clean_login_url = app_login_url.rstrip("/") + "/"
    direct_login_url = f"{clean_login_url}?code={quote(invite_code)}"

    role_label = "Professor" if role.lower() == "professor" else "Student"
    subject = "Your Can Tho Cultural Assistant Invitation Code"
    body = (
        f"Xin chào {full_name},\n\n"
        f"Your registration for the SorSU × CTU Can Tho Cultural Information Assistant has been confirmed by the administrator.\n\n"
        f"Account Details:\n"
        f"• Name: {full_name}\n"
        f"• Role: {role_label}\n"
        f"• ID Number: {school_id}\n"
        f"• Your Invitation Code: {invite_code}\n\n"
        f"Website Link & How to Log In:\n"
        f"1. Open the website: {direct_login_url}\n"
        f"   (Or go to {clean_login_url} and enter code: {invite_code})\n"
        f"2. You can also sign in using your registered email ({to_email}) and password.\n\n"
        f"Chào mừng bạn đến với Cần Thơ!\n"
        f"SorSU × CTU Joint Secretariat\n"
    )

    html_body = f"""
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#FBFBF8;color:#1F261C;border:1px solid #ECECE3;border-radius:16px;">
      <div style="font-size:12px;font-weight:700;color:#6A8A3F;text-transform:uppercase;letter-spacing:0.6px;">SorSU × CTU Exchange Program</div>
      <h2 style="margin:6px 0 12px;font-size:22px;color:#1F261C;">Xin chào {_html_escape(full_name)},</h2>
      <p style="font-size:14px;line-height:1.55;color:#474F44;">
        Your registration for the <strong>Can Tho Cultural Information Assistant</strong> has been confirmed by the administrator.
      </p>
      <div style="background:#FFFFFF;border:1px solid #ECECE3;border-radius:12px;padding:16px;margin:16px 0;">
        <div style="font-size:12px;color:#767D70;font-weight:700;margin-bottom:6px;">YOUR INVITATION CODE</div>
        <div style="font-size:24px;font-weight:800;letter-spacing:1px;color:#4F6B2C;">{_html_escape(invite_code)}</div>
        <div style="margin-top:10px;font-size:13px;color:#474F44;">
          <strong>Role:</strong> {_html_escape(role_label)} &nbsp;·&nbsp; <strong>ID:</strong> {_html_escape(school_id)}
        </div>
      </div>
      <p style="margin:18px 0;">
        <a href="{_html_escape(direct_login_url)}" style="display:inline-block;background:#6A8A3F;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:24px;">
          Open Cultural Assistant &amp; Log In
        </a>
      </p>
      <p style="font-size:12.5px;color:#767D70;line-height:1.5;">
        Website link: <a href="{_html_escape(clean_login_url)}" style="color:#4F6B2C;">{_html_escape(clean_login_url)}</a><br>
        You can log in with your invitation code <strong>{_html_escape(invite_code)}</strong> or your email and password.
      </p>
    </div>
    """.strip()

    # Save a local outbox copy for audit/debugging
    outbox_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "email_outbox")
    os.makedirs(outbox_dir, exist_ok=True)
    safe_ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    outbox_file = os.path.join(outbox_dir, f"invite_{invite_code}_{safe_ts}.txt")
    with open(outbox_file, "w", encoding="utf-8") as f:
        f.write(f"To: {to_email}\nFrom: {smtp_from}\nSubject: {subject}\n\n{body}")

    if not (smtp_host and smtp_user and smtp_pass):
        return {
            "sent": False,
            "note": f"Gmail/SMTP not configured yet — invite code {invite_code} is active and saved to outbox. Configure Gmail in Admin → QR & Users.",
            "preview": body,
        }

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = smtp_from
    msg["To"] = to_email
    msg.set_content(body)
    msg.add_alternative(html_body, subtype="html")

    try:
        if smtp_port == 465:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=15) as server:
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
                server.starttls()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        return {
            "sent": True,
            "note": f"Invitation code and website link emailed to {to_email}.",
            "preview": body,
        }
    except Exception as exc:
        return {
            "sent": False,
            "note": f"Invite code active, but Gmail/SMTP failed: {exc}",
            "preview": body,
        }
