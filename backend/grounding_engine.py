"""
Grounding Engine — SorSU × CTU Cultural Information Assistant
Acts as a friendly AI assistant that:
1. Answers program schedule, venue, and Can Tho cultural article questions
   strictly from admin-approved PostgreSQL content.
2. Answers questions about how to use the Cultural Assistant app.
3. Answers simple general questions about Vietnam and the Philippines
   (culture, language, food, currency, greetings, exchange universities).
"""
import os
import re
import time
import textwrap
from typing import Dict, Any, List, Optional, Tuple
from sqlalchemy.orm import Session
from .models import ItineraryActivity, CulturalArticle, Location, GuideQueryLog, ProgramSetting


# ---------------------------------------------------------------------------
# Optional OpenAI integration (gracefully degrades if not installed/configured)
# ---------------------------------------------------------------------------
def _get_openai_client():
    """Return an OpenAI client/module if the package + key are available, else None.
    Supports both openai >= 1.0 (new) and < 1.0 (legacy) APIs."""
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        return None
    try:
        import openai as _oai
        _oai.api_key = api_key
        if hasattr(_oai, "OpenAI"):
            client = _oai.OpenAI(api_key=api_key)
            client._legacy = False
            return client
        _oai._legacy = True
        return _oai
    except ImportError:
        return None


OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

_SYSTEM_PROMPT = textwrap.dedent("""
You are the Can Tho Cultural Guide — a friendly, helpful AI assistant for the
SorSU (Sorsogon State University, Philippines) × CTU (Can Tho University, Vietnam)
academic and cultural exchange program.

HOW TO RESPOND:
1. APP & PROGRAM CONTENT (schedule, itinerary, venues, approved Can Tho articles):
   - Use ONLY the APPROVED PROGRAM CONTEXT provided below.
   - Never invent program dates, times, venues, or events that are not in the context.
   - For schedule questions, include day number, time, venue, and audience.
   - For article questions, cite the source article title/author when available.
   - If the user asks about a specific program event/article not in the context,
     say clearly: "Coming soon · Sắp ra mắt — The coordinator has not published
     that item yet."
2. HOW TO USE THE APP:
   - Help users navigate the tabs: Home, Plan (daily itinerary), Ask (this AI guide),
     Map (interactive Can Tho map), Culture (approved articles & Vietnamese words),
     and More (profile, offline schedule sync, sign out).
   - Explain QR registration: new students/professors scan the QR code or open
     register.html, submit their details, and wait for admin confirmation to
     receive their invite code by email.
3. SIMPLE QUESTIONS ABOUT VIETNAM & THE PHILIPPINES:
   - Answer simple, general questions about Vietnam and the Philippines warmly
     and accurately (e.g., capitals, languages, currencies, greetings, food,
     weather, etiquette, time zones, SorSU & CTU background).
4. TONE & LENGTH:
   - Keep answers clear, concise, and conversational (2–5 sentences or short bullets).
   - Include a helpful Vietnamese or Filipino note when appropriate.
""").strip()


# ---------------------------------------------------------------------------
# Curated fallback knowledge for Vietnam, Philippines & App usage
# (used when OPENAI_API_KEY is not set or OpenAI is unavailable)
# ---------------------------------------------------------------------------
_APP_GUIDE_CONTEXT = textwrap.dedent("""
APP FEATURES (SorSU × CTU Cultural Information Assistant):
- Home: Quick overview, Coordinator Notice banner, Can Tho photo strip, and shortcuts to Plan, Map, and Culture.
- Plan: Daily exchange itinerary organized by Day (Day 1, Day 2, etc.) with times, venues, and target audience.
- Ask (Guide): AI assistant for program schedule, approved Can Tho articles, app help, and simple Vietnam/Philippines questions. Has Online/Offline toggle.
- Map: Interactive OpenStreetMap of Can Tho with pins for Today, All days, and Culture sites.
- Culture: Approved articles grouped by Markets, Heritage, Music, Food, and Words, plus a "Word to learn" card.
- More: Profile info, what the guide knows, "Keep schedule offline" toggle, and Sign out.
- Registration & Login: New students/professors scan the admin QR code (or tap "Register here") to submit their name, school ID, age, email, and password. Once the admin confirms, an invite code is emailed for login.
""").strip()


_GENERAL_QA_ENTRIES: List[Tuple[List[str], str, str]] = [
    (
        ["vietnam", "about vietnam", "capital of vietnam", "hanoi", "currency", "dong", "vnd", "population", "vietnam flag"],
        "Vietnam · Việt Nam",
        "Vietnam (Việt Nam) is a Southeast Asian nation known for its rivers, heritage towns, and vibrant cuisine. "
        "Its capital is Hanoi (Hà Nội), its largest city is Ho Chi Minh City, and in the Mekong Delta the main hub is Can Tho (Cần Thơ). "
        "The official language is Vietnamese (Tiếng Việt) and the currency is the Vietnamese Dong (VND). "
        "The time zone is ICT (UTC+7), which is 1 hour behind the Philippines."
    ),
    (
        ["philippines", "about philippines", "manila", "peso", "php", "tagalog", "filipino", "sorsogon", "sorsu"],
        "Philippines · SorSU",
        "The Philippines is an archipelago of over 7,600 islands in Southeast Asia. Its capital is Manila, "
        "its official languages are Filipino (Tagalog) and English, and its currency is the Philippine Peso (PHP). "
        "It runs on Philippine Standard Time (UTC+8, 1 hour ahead of Vietnam). "
        "Sorsogon State University (SorSU) is located in Sorsogon Province in the Bicol Region, partnering with Can Tho University (CTU) for this exchange."
    ),
    (
        ["can tho", "mekong", "ctu", "can tho university"],
        "Can Tho & CTU · Cần Thơ",
        "Can Tho (Cần Thơ) is the largest city in Vietnam's Mekong Delta, famous for the Cai Rang Floating Market, "
        "Ninh Kieu Wharf, lush orchards, and warm hospitality. Can Tho University (CTU — Đại học Cần Thơ) is the "
        "premier multidisciplinary university in the Mekong Delta and the host institution for this SorSU × CTU exchange."
    ),
    (
        ["currency", "money", "exchange rate", "vnd", "php", "dong", "peso", "cash", "atm"],
        "Currency · Tiền tệ",
        "In Vietnam, the currency is the Vietnamese Dong (VND). In the Philippines, it is the Philippine Peso (PHP). "
        "At local markets and street stalls in Can Tho, cash (VND) is preferred, though larger shops and cafes often accept cards or QR pay."
    ),
    (
        ["weather", "climate", "hot", "rain", "season", "wear", "clothes", "temperature"],
        "Weather · Thời tiết",
        "Both Can Tho (Vietnam) and Sorsogon (Philippines) have warm tropical climates! "
        "Can Tho has a dry season (roughly December–April) and a rainy season (May–November), with temperatures usually between 25°C and 34°C. "
        "Light, breathable clothing, sunscreen, a hat, and a compact umbrella are always helpful."
    ),
    (
        ["time zone", "timezone", "time difference", "what time"],
        "Time Zone · Múi giờ",
        "Vietnam (ICT, UTC+7) is 1 hour behind the Philippines (PHT, UTC+8). "
        "For example, when it is 9:00 AM in Can Tho, it is 10:00 AM in Manila/Sorsogon."
    ),
    (
        ["food", "eat", "pho", "banh mi", "adobo", "sinigang", "cuisine", "coffee", "ca phe", "dish"],
        "Food · Ẩm thực",
        "Both countries have rich food traditions! In Vietnam and Can Tho, popular dishes include Phở (noodle soup), "
        "Bánh mì (crispy baguette sandwich), Bánh xèo (savory crepe), Hủ tiếu (Mekong noodle soup), and Cà phê sữa đá (iced milk coffee). "
        "In the Philippines, favorites include Adobo, Sinigang, Pancit, and Halo-halo. Let me know if you want to check approved Food articles in the Culture tab!"
    ),
    (
        ["phrase", "language", "speak", "vietnamese", "tagalog", "hello in", "thank you in", "xin chao", "cam on", "kamusta", "salamat"],
        "Useful Phrases · Ngôn ngữ",
        "Here are handy everyday phrases:\n"
        "• Hello: Xin chào (Vietnamese) · Kamusta (Filipino)\n"
        "• Thank you: Cảm ơn (Vietnamese) · Salamat (Filipino)\n"
        "• You're welcome: Không có gì (Vietnamese) · Walang anuman (Filipino)\n"
        "• Delicious: Ngon quá! (Vietnamese) · Masarap! (Filipino)\n"
        "• Goodbye: Tạm biệt (Vietnamese) · Paalam (Filipino)"
    ),
    (
        ["etiquette", "culture", "polite", "custom", "respect", "shoes", "tip"],
        "Cultural Etiquette · Văn hóa",
        "Both Vietnamese and Filipino cultures value warmth, respect for elders, and politeness. "
        "A friendly smile and greeting ('Xin chào' or 'Kamusta') go a long way. "
        "In Vietnam, removing shoes before entering homes or certain indoor spaces is customary, and dressing modestly when visiting temples or pagodas is appreciated."
    ),
]


_APP_QA_ENTRIES: List[Tuple[List[str], str, str]] = [
    (
        ["register", "qr", "sign up", "signup", "invite code", "login", "log in", "password", "account"],
        "App Help · Registration & Login",
        "To join the app: scan the QR code provided by your coordinator (or open 'Register here' on the login screen), "
        "fill in your name, student/professor ID, age, email, and password, then wait for admin confirmation. "
        "Once confirmed, you'll receive an invite code by email that you can use to log in."
    ),
    (
        ["offline", "no internet", "wifi", "sync", "cache"],
        "App Help · Offline Mode",
        "You can keep your program schedule available offline! Go to the More tab and make sure 'Keep schedule offline' is turned on. "
        "In the Ask tab, you can also tap the Online/Offline pill at the top right to search your saved schedule without internet."
    ),
    (
        ["this app", "use the app", "how to use", "what can you do", "features", "tabs", "help me", "guide me", "about this app", "what is this app", "navigate"],
        "App Help · Overview",
        "This is the SorSU × CTU Cultural Information Assistant! Here is what you can do:\n"
        "• Plan: View the daily exchange schedule by day.\n"
        "• Map: Explore Can Tho landmarks and program venues on an interactive map.\n"
        "• Culture: Read coordinator-approved articles on Markets, Heritage, Music, Food, and Vietnamese Words.\n"
        "• Ask: Ask me about your schedule, approved Can Tho articles, how to use the app, or simple questions about Vietnam & the Philippines!"
    ),
]


class GroundingEngine:
    def __init__(self, db: Session):
        self.db = db
        self._oai = _get_openai_client()

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------
    def _get_active_day(self) -> int:
        day_setting = self.db.query(ProgramSetting).filter(
            ProgramSetting.key == "program_day"
        ).first()
        if day_setting and str(day_setting.value).isdigit():
            return int(day_setting.value)
        first_act = (
            self.db.query(ItineraryActivity)
            .filter(ItineraryActivity.status == "published")
            .order_by(ItineraryActivity.day_number)
            .first()
        )
        return first_act.day_number if first_act else 1

    def _dynamic_suggestions(self, exclude_title: str = "") -> List[str]:
        suggestions: List[str] = []
        acts = (
            self.db.query(ItineraryActivity)
            .filter(ItineraryActivity.status == "published")
            .order_by(ItineraryActivity.day_number, ItineraryActivity.start_time)
            .limit(4)
            .all()
        )
        articles = (
            self.db.query(CulturalArticle)
            .filter(CulturalArticle.status == "published")
            .limit(4)
            .all()
        )
        if acts:
            suggestions.append("What is on today?")
        for a in articles:
            if a.title and a.title.lower() != exclude_title.lower():
                suggestions.append(f"Tell me about {a.title}")
                if len(suggestions) >= 2:
                    break
        if len(suggestions) < 3:
            suggestions.append("Useful phrases in Vietnamese & Filipino")
        return suggestions[:3]

    def _tokenize(self, text: str) -> List[str]:
        return [w for w in re.findall(r"[\w]+", text.lower()) if len(w) > 2]

    # ------------------------------------------------------------------
    # Build the approved context block from DB records
    # ------------------------------------------------------------------
    def _build_schedule_context(self, target_day: Optional[int] = None) -> str:
        q = (
            self.db.query(ItineraryActivity)
            .filter(ItineraryActivity.status == "published")
            .order_by(ItineraryActivity.day_number, ItineraryActivity.start_time)
        )
        if target_day is not None:
            q = q.filter(ItineraryActivity.day_number == target_day)
        acts = q.all()
        if not acts:
            return ""
        lines = []
        for a in acts:
            t = f"{a.start_time}{f'–{a.end_time}' if a.end_time else ''}"
            lines.append(
                f"Day {a.day_number} | {t} | {a.title} | {a.venue_name} "
                f"| Audience: {a.target_audience}"
                + (f" | {a.description}" if a.description else "")
            )
        return "PUBLISHED PROGRAM ITINERARY:\n" + "\n".join(lines)

    def _build_culture_context(self, limit: int = 20) -> str:
        articles = (
            self.db.query(CulturalArticle)
            .filter(CulturalArticle.status == "published")
            .limit(limit)
            .all()
        )
        locations = self.db.query(Location).limit(30).all()
        parts = []
        for art in articles:
            block = (
                f"[Article: {art.title} | Category: {art.category} | "
                f"Source: {art.source_title}, {art.source_author} ({art.source_date})]\n"
                f"Summary: {art.summary}\n"
                f"Content: {art.content}"
            )
            if art.fact_1:
                block += f"\nFact: {art.fact_1}"
            if art.fact_2:
                block += f"\nFact: {art.fact_2}"
            if art.vietnamese_word:
                block += f"\nVietnamese key word: {art.vietnamese_word} = {art.word_translation or ''}"
            parts.append(block)
        for loc in locations:
            parts.append(
                f"[Location: {loc.name} | {loc.address or 'Can Tho'} | "
                f"{loc.description or 'Exchange program location.'}]"
            )
        return "APPROVED CAN THO CULTURAL CONTENT:\n\n" + "\n\n".join(parts) if parts else ""

    # ------------------------------------------------------------------
    # OpenAI call (grounded for app/program, conversational for VN/PH)
    # ------------------------------------------------------------------
    def _ask_openai(self, question: str, context: str, start_time: float) -> Optional[Dict[str, Any]]:
        if not self._oai:
            return None
        try:
            full_context = f"{_APP_GUIDE_CONTEXT}\n\n{context}".strip()
            messages = [
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": f"APPROVED PROGRAM CONTEXT:\n{full_context}\n\nQUESTION: {question}"},
            ]
            if getattr(self._oai, "_legacy", False):
                resp = self._oai.ChatCompletion.create(
                    model=OPENAI_MODEL, messages=messages,
                    max_tokens=512, temperature=0.4,
                )
                answer = resp["choices"][0]["message"]["content"].strip()
            else:
                resp = self._oai.chat.completions.create(
                    model=OPENAI_MODEL, messages=messages,
                    max_tokens=512, temperature=0.4,
                )
                answer = resp.choices[0].message.content.strip()
            elapsed = max(round(time.time() - start_time, 2), 0.3)
            is_empty_response = "coming soon" in answer.lower() or "sắp ra mắt" in answer.lower()
            return {
                "question": question,
                "answer": answer,
                "source_type": "openai_assistant",
                "source_stub": "AI Guide · Assistant",
                "note": f"Answered by {OPENAI_MODEL} using approved program data and general Vietnam/Philippines knowledge.",
                "status": "not_in_sources" if is_empty_response else "success",
                "steps": [
                    f"Read your question ('{question}').",
                    f"Checked approved PostgreSQL schedule & articles ({len(context.splitlines())} lines).",
                    f"Formulated assistant response via {OPENAI_MODEL} ({elapsed}s).",
                ],
                "response_time_sec": elapsed,
                "try_next": self._dynamic_suggestions(),
            }
        except Exception as e:
            print(f"[GroundingEngine] OpenAI error: {e}")
            return None

    # ------------------------------------------------------------------
    # Main entry point
    # ------------------------------------------------------------------
    def handle_request(self, question: str, offline_mode: bool = False) -> Dict[str, Any]:
        start_time = time.time()
        q_clean = question.strip().lower()

        if not q_clean:
            return {
                "question": question,
                "answer": "Xin chào! Kamusta! Ask me about your exchange schedule, Can Tho places, how to use this app, or simple questions about Vietnam and the Philippines.",
                "source_type": "assistant",
                "source_stub": "AI Guide",
                "note": None,
                "status": "success",
                "steps": ["Ready to assist."],
                "response_time_sec": 0.05,
                "try_next": self._dynamic_suggestions(),
                "log_id": None,
            }

        if offline_mode:
            return self._handle_offline_lookup(question, q_clean, start_time)

        intent = self._classify_intent(q_clean)
        active_day = self._get_active_day()

        # Build combined approved context for OpenAI
        day_match = re.search(r"\bday\s*(\d+)\b", q_clean)
        if day_match:
            target_day = int(day_match.group(1))
        elif "tomorrow" in q_clean:
            target_day = active_day + 1
        elif any(k in q_clean for k in ["today", "now and next", "what's on", "what is on"]):
            target_day = active_day
        else:
            target_day = None

        schedule_ctx = self._build_schedule_context(target_day)
        culture_ctx = self._build_culture_context()
        combined_ctx = "\n\n".join(part for part in [schedule_ctx, culture_ctx] if part.strip())

        # 1. Try OpenAI first if API key is configured
        if self._oai:
            result = self._ask_openai(question, combined_ctx, start_time)
            if result:
                return self._log_and_return(result, question, intent)

        # 2. Fallback assistant pipeline (no OpenAI key needed)
        # 2a. Greetings & conversational prompts
        greeting_res = self._check_greeting(question, q_clean, start_time)
        if greeting_res:
            return self._log_and_return(greeting_res, question, "greeting")

        # 2b. App help / how-to questions
        app_res = self._match_knowledge_entries(question, q_clean, _APP_QA_ENTRIES, "app_help", start_time)
        if app_res:
            return self._log_and_return(app_res, question, "app_help")

        # 2c. Simple general questions about Vietnam & Philippines (check high-confidence general topics)
        vn_ph_res = self._match_knowledge_entries(question, q_clean, _GENERAL_QA_ENTRIES, "general_vn_ph", start_time)
        if vn_ph_res and (
            any(k in q_clean for k in ["capital", "currency", "vnd", "php", "peso", "dong", "philippines", "sorsogon", "sorsu", "weather", "climate", "time zone", "timezone", "time difference", "about vietnam", "useful phrases", "tagalog", "filipino"])
        ):
            return self._log_and_return(vn_ph_res, question, "general_vn_ph")

        # 2d. Program schedule & approved DB articles/locations
        if intent == "schedule":
            result = self._retrieve_schedule(question, q_clean, start_time)
            if result["status"] == "success":
                return self._log_and_return(result, question, "schedule")
            cult_try = self._retrieve_culture(question, q_clean, start_time)
            if cult_try["status"] == "success":
                return self._log_and_return(cult_try, question, "culture")
        else:
            result = self._retrieve_culture(question, q_clean, start_time)
            if result["status"] == "success":
                return self._log_and_return(result, question, "culture")
            sched_try = self._retrieve_schedule(question, q_clean, start_time)
            if sched_try["status"] == "success":
                return self._log_and_return(sched_try, question, "schedule")

        # 2e. Fallback general questions about Vietnam & Philippines
        if vn_ph_res:
            return self._log_and_return(vn_ph_res, question, "general_vn_ph")

        # 2e. Friendly assistant fallback
        return self._log_and_return(
            self._handle_unsupported(question, q_clean, start_time), question, "general"
        )

    def _log_and_return(self, result: Dict, question: str, intent: str) -> Dict:
        try:
            log_entry = GuideQueryLog(
                question=question,
                intent=intent,
                response=result["answer"],
                retrieved_source=result.get("source_stub"),
                is_grounded=(result.get("status") == "success"),
                steps=result.get("steps"),
                processing_time_sec=result.get("response_time_sec", 0),
            )
            self.db.add(log_entry)
            self.db.commit()
            result["log_id"] = log_entry.id
        except Exception:
            result["log_id"] = None
        return result

    # ------------------------------------------------------------------
    # Conversational & General Knowledge Helpers
    # ------------------------------------------------------------------
    def _check_greeting(self, question: str, q: str, start_time: float) -> Optional[Dict[str, Any]]:
        elapsed = max(round(time.time() - start_time, 2), 0.1)
        greetings = ["hi", "hello", "hey", "xin chao", "xin chào", "kamusta", "kumusta", "good morning", "good afternoon", "good evening"]
        thanks = ["thank you", "thanks", "cam on", "cảm ơn", "salamat"]
        who = ["who are you", "what are you", "your name"]

        words = set(re.findall(r"[\w]+", q))
        if any(q == g or q.startswith(g + " ") or g in words for g in greetings if " " not in g) or any(g in q for g in greetings if " " in g):
            return {
                "question": question,
                "answer": (
                    "Xin chào & Kamusta! I'm your Can Tho Cultural Guide for the SorSU × CTU Exchange Program. "
                    "You can ask me about today's schedule, approved Can Tho cultural articles, how to use the app, "
                    "or simple questions about Vietnam and the Philippines!"
                ),
                "source_type": "assistant",
                "source_stub": "AI Guide · Assistant",
                "note": "Ready to help with program info, Vietnam & Philippines questions, or app navigation.",
                "status": "success",
                "steps": ["Recognized greeting.", f"Replied in assistant mode ({elapsed}s)."],
                "response_time_sec": elapsed,
                "try_next": self._dynamic_suggestions(),
            }
        if any(t in q for t in thanks):
            return {
                "question": question,
                "answer": "You're very welcome! Không có gì · Walang anuman! Let me know if you need anything else for your Can Tho trip.",
                "source_type": "assistant",
                "source_stub": "AI Guide · Assistant",
                "note": None,
                "status": "success",
                "steps": ["Recognized thank-you message."],
                "response_time_sec": elapsed,
                "try_next": self._dynamic_suggestions(),
            }
        if any(w in q for w in who):
            return {
                "question": question,
                "answer": (
                    "I'm the Can Tho Cultural Guide AI Assistant for the SorSU × CTU Exchange Program. "
                    "I help students and professors with their program schedule, Can Tho cultural articles, "
                    "app navigation, and general questions about Vietnam and the Philippines."
                ),
                "source_type": "assistant",
                "source_stub": "AI Guide · Assistant",
                "note": None,
                "status": "success",
                "steps": ["Introduced assistant capabilities."],
                "response_time_sec": elapsed,
                "try_next": self._dynamic_suggestions(),
            }
        return None

    def _match_knowledge_entries(
        self,
        question: str,
        q: str,
        entries: List[Tuple[List[str], str, str]],
        source_type: str,
        start_time: float,
    ) -> Optional[Dict[str, Any]]:
        elapsed = max(round(time.time() - start_time, 2), 0.12)
        best_score = 0
        best_entry = None
        for keywords, stub, answer in entries:
            score = sum(2 if " " in kw else 1 for kw in keywords if kw in q)
            if score > best_score:
                best_score = score
                best_entry = (stub, answer)
        if best_entry and best_score > 0:
            stub, answer = best_entry
            return {
                "question": question,
                "answer": answer,
                "source_type": source_type,
                "source_stub": stub,
                "note": "General assistant knowledge · Always check coordinator notices for program-specific updates.",
                "status": "success",
                "steps": [
                    f"Matched topic '{stub}' (score {best_score}).",
                    f"Returned helpful assistant answer ({elapsed}s).",
                ],
                "response_time_sec": elapsed,
                "try_next": self._dynamic_suggestions(),
            }
        return None

    # ------------------------------------------------------------------
    # Classification
    # ------------------------------------------------------------------
    def _classify_intent(self, q: str) -> str:
        if re.search(r"\bday\s*\d+\b", q):
            return "schedule"
        schedule_keywords = [
            "time", "schedule", "when", "itinerary", "meet", "gate",
            "today", "tomorrow", "lunch", "canteen", "dorm", "free time",
            "briefing", "talk", "what's on", "what is on", "now and next", "program"
        ]
        if any(s in q for s in schedule_keywords):
            return "schedule"
        return "culture"

    # ------------------------------------------------------------------
    # Keyword-based schedule retrieval (fallback)
    # ------------------------------------------------------------------
    def _retrieve_schedule(self, question: str, q: str, start_time: float) -> Dict[str, Any]:
        activities = (
            self.db.query(ItineraryActivity)
            .filter(ItineraryActivity.status == "published")
            .order_by(ItineraryActivity.day_number, ItineraryActivity.start_time)
            .all()
        )
        active_day = self._get_active_day()
        elapsed = max(round(time.time() - start_time, 2), 0.15)

        if not activities:
            return {
                "question": question,
                "answer": "Coming soon · Sắp ra mắt\n\nNo published itinerary activities have been added yet. Your coordinator will publish them soon.",
                "source_type": "none", "source_stub": "Coming soon", "note": None,
                "status": "not_in_sources",
                "steps": ["Read your question.", "Queried published itinerary in PostgreSQL: 0 results."],
                "response_time_sec": elapsed, "try_next": self._dynamic_suggestions(),
            }

        target_day: Optional[int] = None
        day_match = re.search(r"\bday\s*(\d+)\b", q)
        if day_match:
            target_day = int(day_match.group(1))
        elif "tomorrow" in q:
            target_day = active_day + 1
        elif "today" in q or "now and next" in q or "what's on" in q or "what is on" in q:
            target_day = active_day

        if target_day is not None:
            day_acts = [a for a in activities if a.day_number == target_day]
            if not day_acts:
                return {
                    "question": question,
                    "answer": f"Coming soon · Sắp ra mắt\n\nNo published activities for Day {target_day} yet. (Chưa có hoạt động nào cho Ngày {target_day}.)",
                    "source_type": "schedule", "source_stub": f"Itinerary · Day {target_day}",
                    "note": "Confirm with your coordinator.", "status": "success",
                    "steps": [f"Day {target_day} query.", "Found 0 published activities."],
                    "response_time_sec": elapsed, "try_next": self._dynamic_suggestions(),
                }
            lines = [
                f"• {a.start_time}{f'–{a.end_time}' if a.end_time else ''}: {a.title} ({a.venue_name} · {a.target_audience})"
                for a in day_acts
            ]
            return {
                "question": question,
                "answer": f"Day {target_day} schedule ({len(day_acts)} activities):\n" + "\n".join(lines),
                "source_type": "schedule", "source_stub": f"Itinerary · Day {target_day}",
                "note": "Schedules can change. Confirm with your coordinator.",
                "status": "success",
                "steps": [f"Day {target_day} query.", f"Retrieved {len(day_acts)} activities ({elapsed}s)."],
                "response_time_sec": elapsed, "try_next": self._dynamic_suggestions(),
            }

        tokens = set(self._tokenize(q)) - {"what", "time", "when", "where", "does", "start", "about", "tell", "schedule"}
        best_act: Optional[ItineraryActivity] = None
        best_score = 0
        for act in activities:
            haystack = f"{act.title} {act.venue_name} {act.description or ''}".lower()
            score = sum(2 if t in act.title.lower() else 1 for t in tokens if t in haystack)
            if score > best_score:
                best_score = score
                best_act = act

        if best_act and best_score > 0:
            time_range = f"{best_act.start_time}{f' to {best_act.end_time}' if best_act.end_time else ''}"
            desc = f" {best_act.description}" if best_act.description else ""
            return {
                "question": question,
                "answer": f"{best_act.title} is on Day {best_act.day_number} at {time_range} · {best_act.venue_name}.{desc}",
                "source_type": "schedule", "source_stub": f"Itinerary · Day {best_act.day_number}",
                "note": "Confirm with your coordinator.", "status": "success",
                "steps": [f"Matched '{best_act.title}' (score {best_score}) ({elapsed}s)."],
                "response_time_sec": elapsed, "try_next": self._dynamic_suggestions(),
            }

        return self._handle_unsupported(question, q, start_time)

    # ------------------------------------------------------------------
    # Keyword-based culture retrieval (fallback)
    # ------------------------------------------------------------------
    def _retrieve_culture(self, question: str, q: str, start_time: float) -> Dict[str, Any]:
        articles = (
            self.db.query(CulturalArticle).filter(CulturalArticle.status == "published").all()
        )
        locations = self.db.query(Location).all()
        elapsed = max(round(time.time() - start_time, 2), 0.15)

        if not articles and not locations:
            return {
                "question": question,
                "answer": "Coming soon · Sắp ra mắt\n\nNo cultural articles have been published yet. (Chưa có bài viết văn hóa nào.)",
                "source_type": "none", "source_stub": "Coming soon", "note": None,
                "status": "not_in_sources",
                "steps": ["Searched published cultural articles: 0 results."],
                "response_time_sec": elapsed, "try_next": self._dynamic_suggestions(),
            }

        stop = {"what", "where", "why", "who", "how", "tell", "about", "famous", "can", "tho", "the", "is", "are", "for"}
        tokens = [t for t in self._tokenize(q) if t not in stop]

        best_art: Optional[CulturalArticle] = None
        best_score = 0
        for art in articles:
            if art.title.lower() in q:
                best_art = art; best_score = 100; break
            score = 0
            for t in tokens:
                if t in art.title.lower(): score += 4
                if art.vietnamese_word and t in art.vietnamese_word.lower(): score += 4
                if t in art.category.lower(): score += 2
                if t in f"{art.summary} {art.content} {art.fact_1 or ''} {art.fact_2 or ''}".lower(): score += 1
            if score > best_score:
                best_score = score; best_art = art

        if best_art and best_score >= 3:
            if ("why" in q or "famous" in q) and (best_art.fact_1 or best_art.fact_2):
                facts = " ".join(f for f in [best_art.fact_1, best_art.fact_2] if f)
                answer = f"{best_art.title}: {best_art.summary}\n\nKey highlights: {facts}"
            elif "word" in q or "vietnamese" in q:
                vw = f" Vietnamese: '{best_art.vietnamese_word}' ({best_art.word_translation or ''})." if best_art.vietnamese_word else ""
                answer = f"{best_art.summary}{vw}"
            else:
                answer = f"{best_art.summary}\n\n{best_art.content}"
            return {
                "question": question, "answer": answer,
                "source_type": "culture", "source_stub": best_art.source_label,
                "note": f"Source: {best_art.source_title} ({best_art.source_author}, {best_art.source_date})",
                "status": "success",
                "steps": [f"Matched article '{best_art.title}' ({elapsed}s)."],
                "response_time_sec": elapsed,
                "try_next": self._dynamic_suggestions(exclude_title=best_art.title),
            }

        # Location fallback
        best_loc: Optional[Location] = None
        best_loc_score = 0
        for loc in locations:
            hay = f"{loc.name} {loc.address or ''} {loc.description or ''}".lower()
            if loc.name.lower() in q:
                best_loc = loc; best_loc_score = 100; break
            score = sum(3 if t in loc.name.lower() else 1 for t in tokens if t in hay)
            if score > best_loc_score:
                best_loc_score = score; best_loc = loc

        if best_loc and best_loc_score > 0:
            answer = f"{best_loc.name}{f' ({best_loc.address})' if best_loc.address else ''}: {best_loc.description or 'Exchange program location.'}"
            return {
                "question": question, "answer": answer,
                "source_type": "culture", "source_stub": best_loc.map_reference or best_loc.location_id,
                "note": "From registered program locations.",
                "status": "success",
                "steps": [f"Matched location '{best_loc.name}' ({elapsed}s)."],
                "response_time_sec": elapsed, "try_next": self._dynamic_suggestions(),
            }

        return self._handle_unsupported(question, q, start_time)

    # ------------------------------------------------------------------
    # Friendly assistant fallback
    # ------------------------------------------------------------------
    def _handle_unsupported(self, question: str, q: str, start_time: float) -> Dict[str, Any]:
        elapsed = max(round(time.time() - start_time, 2), 0.15)
        return {
            "question": question,
            "answer": (
                "I don't have exact details on that yet, but I can help you with:\n"
                "• Your SorSU × CTU program schedule (e.g., 'What is on today?' or 'Day 1')\n"
                "• Approved Can Tho cultural articles & venues\n"
                "• How to use this app (Plan, Map, Culture, QR registration, Offline mode)\n"
                "• Simple questions about Vietnam and the Philippines (language, currency, food, weather)"
            ),
            "source_type": "assistant", "source_stub": "AI Guide · Assistant", "note": None,
            "status": "not_in_sources",
            "steps": [
                "Checked published itinerary, cultural articles, and general VN/PH topics.",
                f"Provided helpful assistant guidance ({elapsed}s).",
            ],
            "response_time_sec": elapsed,
            "try_next": self._dynamic_suggestions(),
        }

    # ------------------------------------------------------------------
    # Offline mode
    # ------------------------------------------------------------------
    def _handle_offline_lookup(self, question: str, q: str, start_time: float) -> Dict[str, Any]:
        active_day = self._get_active_day()
        all_published = (
            self.db.query(ItineraryActivity)
            .filter(ItineraryActivity.status == "published")
            .order_by(ItineraryActivity.day_number, ItineraryActivity.start_time)
            .all()
        )

        if not all_published:
            return {
                "question": question,
                "answer": "Coming soon · Sắp ra mắt\n\nNo offline schedule yet. (Chưa có lịch trình ngoại tuyến.)",
                "source_type": "schedule", "source_stub": "Offline cache", "note": "Cache empty.",
                "status": "offline",
                "steps": ["Offline mode: 0 published activities found."],
                "response_time_sec": 0.08, "try_next": [],
            }

        day_match = re.search(r"\bday\s*(\d+)\b", q)
        target_day = int(day_match.group(1)) if day_match else (
            active_day + 1 if "tomorrow" in q else active_day
        )
        day_acts = [a for a in all_published if a.day_number == target_day]
        display_acts = day_acts if day_acts else all_published[:3]
        display_day = target_day if day_acts else display_acts[0].day_number

        lines = [
            f"• {a.start_time}{f'–{a.end_time}' if a.end_time else ''}: {a.title} ({a.venue_name})"
            for a in display_acts
        ]
        return {
            "question": question,
            "answer": f"Offline — Day {display_day} schedule:\n" + "\n".join(lines),
            "source_type": "schedule", "source_stub": f"Saved · Day {display_day}",
            "note": "Offline mode — answered from saved schedule.",
            "status": "offline",
            "steps": [f"Offline mode: returned Day {display_day} ({len(display_acts)} items)."],
            "response_time_sec": 0.08, "try_next": self._dynamic_suggestions(),
        }
