"""
Seeds 5 sample records per core module (Locations, Itinerary Activities,
Cultural Articles, Pending QR Registrations) plus Day 1 broadcast notice
for the SorSU × CTU Can Tho Cultural Information Assistant.
"""
import hashlib
import os
import secrets
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.database import SessionLocal, Base, engine
from backend.models import (
    Location,
    ItineraryActivity,
    CulturalArticle,
    PendingRegistration,
    ProgramSetting,
    User,
)


def _hash_pw(pw: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", pw.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"{salt}${digest}"


def seed_five_samples():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    # Keep existing users intact; refresh sample content cleanly
    db.query(CulturalArticle).delete()
    db.query(ItineraryActivity).delete()
    db.query(Location).delete()
    db.query(PendingRegistration).delete()
    db.query(ProgramSetting).delete()
    db.commit()

    # Ensure at least the 4 default login accounts exist if empty
    if db.query(User).count() == 0:
        db.add_all([
            User(
                invite_code="SORSU-CTU-01",
                full_name="Mika Reyes",
                school_id="SORSU-2026-001",
                email="mika.reyes@sorsu.edu.ph",
                age=21,
                role="student",
                cohort="SorSU · Cohort A",
                avatar_initials="MR",
            ),
            User(
                invite_code="SORSU-PROF-01",
                full_name="Dr. Eduardo Santos",
                school_id="SORSU-FAC-001",
                email="e.santos@sorsu.edu.ph",
                age=44,
                role="professor",
                cohort="SorSU Faculty Delegation",
                avatar_initials="ES",
            ),
            User(
                invite_code="ADMIN-CTU-01",
                full_name="Admin SorSU & CTU Coordinator",
                school_id="CTU-ADM-001",
                email="coordinator@ctu.edu.vn",
                age=35,
                role="admin",
                cohort="SorSU × CTU Joint Secretariat",
                avatar_initials="AD",
            ),
        ])
        db.commit()

    # 1. 5 Map Locations in Can Tho
    locations = [
        Location(
            location_id="LOC-CTU-MAIN",
            name="Can Tho University (Campus II)",
            address="3/2 Street, Xuan Khanh, Ninh Kieu, Can Tho",
            latitude=10.0299,
            longitude=105.7706,
            map_reference="CTU Campus II",
            description="Main academic campus of Can Tho University and assembly point for SorSU × CTU exchange sessions.",
        ),
        Location(
            location_id="LOC-CAI-RANG",
            name="Cai Rang Floating Market",
            address="Can Tho River, Le Binh, Cai Rang, Can Tho",
            latitude=10.0029,
            longitude=105.7441,
            map_reference="Cai Rang Market",
            description="Iconic Mekong Delta wholesale river market where boats hang produce on bamboo cay beo poles.",
        ),
        Location(
            location_id="LOC-BINH-THUY",
            name="Binh Thuy Ancient House",
            address="144 Bui Huu Nghia, Binh Thuy, Can Tho",
            latitude=10.0725,
            longitude=105.7429,
            map_reference="Binh Thuy House",
            description="1870 French-colonial and Southern Vietnamese heritage residence preserving five generations of Duong family artifacts.",
        ),
        Location(
            location_id="LOC-NINH-KIEU",
            name="Ninh Kieu Wharf & Pedestrian Bridge",
            address="Hai Ba Trung Street, Tan An, Ninh Kieu, Can Tho",
            latitude=10.0365,
            longitude=105.7885,
            map_reference="Ninh Kieu Wharf",
            description="Historic Hau River promenade and illuminated lotus-shaped footbridge connecting to Con Au.",
        ),
        Location(
            location_id="LOC-MUSEUM-CT",
            name="Can Tho City Museum",
            address="1 Hoa Binh Avenue, Tan An, Ninh Kieu, Can Tho",
            latitude=10.0329,
            longitude=105.7845,
            map_reference="Can Tho Museum",
            description="Municipal museum highlighting Mekong Delta river civilization, Kinh-Khmer-Hoa heritage, and regional crafts.",
        ),
    ]
    db.add_all(locations)
    db.commit()

    # 2. 5 Published Itinerary Activities (Days 1–3)
    activities = [
        ItineraryActivity(
            activity_id="ACT-SAMP-01",
            day_number=1,
            date="2026-12-01",
            start_time="08:00",
            end_time="10:00",
            title="Welcome Ceremony & CTU Orientation",
            venue_name="CTU Campus II Main Hall",
            target_audience="Everyone",
            description="Joint welcome briefing by SorSU and CTU coordinators, buddy pairing, and campus tour.",
            location_id="LOC-CTU-MAIN",
            status="published",
            version=1,
            display_order=1,
        ),
        ItineraryActivity(
            activity_id="ACT-SAMP-02",
            day_number=1,
            date="2026-12-01",
            start_time="13:30",
            end_time="16:00",
            title="Can Tho City Museum Heritage Tour",
            venue_name="Can Tho City Museum",
            target_audience="Everyone",
            description="Guided gallery walk covering Mekong Delta ecology, traditional farming tools, and cultural communities.",
            location_id="LOC-MUSEUM-CT",
            status="published",
            version=1,
            display_order=2,
        ),
        ItineraryActivity(
            activity_id="ACT-SAMP-03",
            day_number=2,
            date="2026-12-02",
            start_time="05:30",
            end_time="08:30",
            title="Cai Rang Floating Market River Field Study",
            venue_name="Cai Rang Floating Market",
            target_audience="Everyone",
            description="Early morning boat departure from Ninh Kieu Wharf to observe river commerce and sample breakfast onboard.",
            location_id="LOC-CAI-RANG",
            status="published",
            version=1,
            display_order=1,
        ),
        ItineraryActivity(
            activity_id="ACT-SAMP-04",
            day_number=2,
            date="2026-12-02",
            start_time="10:00",
            end_time="12:00",
            title="Binh Thuy Ancient House Architectural Study",
            venue_name="Binh Thuy Ancient House",
            target_audience="SorSU only",
            description="Cultural heritage immersion examining 19th-century Southern Vietnamese timber craftsmanship and orchid garden.",
            location_id="LOC-BINH-THUY",
            status="published",
            version=1,
            display_order=2,
        ),
        ItineraryActivity(
            activity_id="ACT-SAMP-05",
            day_number=3,
            date="2026-12-03",
            start_time="17:30",
            end_time="19:30",
            title="Ninh Kieu Sunset Walk & Folk Music Night",
            venue_name="Ninh Kieu Wharf & Pedestrian Bridge",
            target_audience="Everyone",
            description="Evening cultural exchange featuring live Don Ca Tai Tu performance along the Hau River waterfront.",
            location_id="LOC-NINH-KIEU",
            status="published",
            version=1,
            display_order=1,
        ),
    ]
    db.add_all(activities)
    db.commit()

    # 3. 5 Approved Cultural Articles (one per category)
    articles = [
        CulturalArticle(
            content_id="ART-SAMP-01",
            title="Cai Rang Floating Market",
            category="Markets",
            summary="Can Tho's largest wholesale river market comes alive before dawn with wooden boats trading fresh Mekong produce.",
            content=(
                "Operating since the early 20th century near the confluence of three river branches, Cai Rang Floating Market "
                "is recognized as a National Intangible Cultural Heritage site. Vendors display samples of pineapples, watermelons, "
                "and pumpkins high on bamboo poles called cay beo so buyers can spot goods from afar across the water."
            ),
            fact_1="Peak boat trading happens between 05:30 and 08:00 every morning.",
            fact_2="Small sampans weave between cargo boats serving hot hu tieu noodle soup and iced Vietnamese coffee.",
            vietnamese_word="Chợ nổi Cái Răng",
            word_translation="Cai Rang Floating Market",
            source_title="Mekong Delta Living River Heritage",
            source_author="CTU Cultural Center",
            source_date="2025",
            source_label="A1 CTU (2025)",
            location_id="LOC-CAI-RANG",
            status="published",
        ),
        CulturalArticle(
            content_id="ART-SAMP-02",
            title="Binh Thuy Ancient House",
            category="Heritage",
            summary="Built in 1870 by the Duong family, this landmark blends French neoclassical facades with traditional Southern wood interiors.",
            content=(
                "Behind its ornate yellow colonial facade and arched verandas, Binh Thuy Ancient House preserves a five-bay "
                "Vietnamese wooden structure inlaid with mother-of-pearl, carved ironwood altars, and antique porcelain. "
                "Its courtyard garden is famous for rare orchids and a centuries-old cactus."
            ),
            fact_1="Constructed in 1870 and restored in 1911; visitors remove hats and speak softly inside the ancestral hall.",
            fact_2="Served as a filming location for the classic 1992 film The Lover.",
            vietnamese_word="Nhà cổ Bình Thủy",
            word_translation="Binh Thuy Ancient House",
            source_title="Architectural Heritage of Can Tho",
            source_author="Can Tho Museum Archive",
            source_date="2024",
            source_label="A2 Museum (2024)",
            location_id="LOC-BINH-THUY",
            status="published",
        ),
        CulturalArticle(
            content_id="ART-SAMP-03",
            title="Don Ca Tai Tu Folk Music",
            category="Music",
            summary="UNESCO-recognized Southern Vietnamese chamber music performed with traditional string instruments at community gatherings.",
            content=(
                "Don Ca Tai Tu originated in late-19th-century Southern Vietnam by blending imperial court melodies with "
                "Mekong Delta folk songs. Ensembles typically feature the dan kim (moon lute), dan tranh (16-string zither), "
                "dan co (two-string fiddle), and heartfelt improvised vocals."
            ),
            fact_1="Inscribed on UNESCO's Representative List of the Intangible Cultural Heritage of Humanity in 2013.",
            fact_2="Performances are intimate and communal, often held in riverside pavilions and orchard gardens.",
            vietnamese_word="Đờn ca tài tử",
            word_translation="Southern Amateur Chamber Music",
            source_title="Intangible Heritage of Southern Vietnam",
            source_author="Nguyen Minh",
            source_date="2024",
            source_label="A3 Nguyen (2024)",
            location_id="LOC-NINH-KIEU",
            status="published",
        ),
        CulturalArticle(
            content_id="ART-SAMP-04",
            title="Banh Xeo & Mekong River Cuisine",
            category="Food",
            summary="Crispy turmeric-tinted rice crepes stuffed with shrimp, bean sprouts, and young coconut heart, wrapped in fresh herbs.",
            content=(
                "Can Tho cuisine celebrates fresh river fish, tropical orchard fruit, and fragrant herbs. Banh Xeo Mien Tay "
                "stands out for its extra-large, crispy coconut-milk batter cooked over wood fires and eaten by hand with "
                "mustard greens, starfruit, and sweet-sour fish sauce."
            ),
            fact_1="Can Tho hosts the annual Southern Traditional Folk Cake Festival in Binh Thuy District.",
            fact_2="Fresh herbs such as cai be xanh and mint are served generously at every table.",
            vietnamese_word="Bánh xèo miền Tây",
            word_translation="Mekong Crispy Savory Pancake",
            source_title="Culinary Traditions of the Mekong Delta",
            source_author="Le Thu Trang",
            source_date="2025",
            source_label="A4 Le (2025)",
            location_id="LOC-MUSEUM-CT",
            status="published",
        ),
        CulturalArticle(
            content_id="ART-SAMP-05",
            title="Everyday Vietnamese Phrases",
            category="Words",
            summary="Essential polite Southern Vietnamese greetings and market expressions for SorSU exchange students.",
            content=(
                "Using a few polite Vietnamese phrases builds instant warmth with CTU buddies, boat captains, and market vendors. "
                "Adding 'ạ' or 'dạ' at the start or end of phrases expresses respect when speaking with elders and professors."
            ),
            fact_1="Say 'Cảm ơn' (kahm uhn) for Thank you and 'Bao nhiêu tiền?' to ask the price.",
            fact_2="In Southern dialect, 'Chào bạn' is a friendly greeting among fellow university students.",
            vietnamese_word="Xin chào · Cảm ơn",
            word_translation="Hello · Thank you",
            source_title="SorSU × CTU Orientation Phrasebook",
            source_author="Joint Secretariat",
            source_date="2026",
            source_label="A5 Phrasebook (2026)",
            location_id="LOC-CTU-MAIN",
            status="published",
        ),
    ]
    db.add_all(articles)
    db.commit()

    # 4. 5 Sample Pending QR Registrations for Admin Confirmation
    registrations = [
        PendingRegistration(
            full_name="Maria Clara Santos",
            school_id="SORSU-2026-101",
            role="student",
            email="maria.santos@sorsu.edu.ph",
            age=21,
            password_hash=_hash_pw("sample1234"),
            status="pending",
        ),
        PendingRegistration(
            full_name="Juan Carlo Mendoza",
            school_id="SORSU-2026-102",
            role="student",
            email="juan.mendoza@sorsu.edu.ph",
            age=22,
            password_hash=_hash_pw("sample1234"),
            status="pending",
        ),
        PendingRegistration(
            full_name="Prof. Elena Villanueva",
            school_id="SORSU-FAC-015",
            role="professor",
            email="elena.villanueva@sorsu.edu.ph",
            age=38,
            password_hash=_hash_pw("sample1234"),
            status="pending",
        ),
        PendingRegistration(
            full_name="Tran Minh Khoa",
            school_id="CTU-2026-204",
            role="student",
            email="khoa.tm@ctu.edu.vn",
            age=20,
            password_hash=_hash_pw("sample1234"),
            status="pending",
        ),
        PendingRegistration(
            full_name="Dr. Pham Thu Ha",
            school_id="CTU-FAC-009",
            role="professor",
            email="ha.pt@ctu.edu.vn",
            age=42,
            password_hash=_hash_pw("sample1234"),
            status="pending",
        ),
    ]
    db.add_all(registrations)
    db.commit()

    # 5. Program Settings (Day 1 active + welcome broadcast notice)
    db.add_all([
        ProgramSetting(key="program_day", value="1"),
        ProgramSetting(
            key="coordinator_message",
            value="Welcome SorSU & CTU participants! Day 1 orientation meets at CTU Campus II Main Hall at 08:00.",
        ),
        ProgramSetting(key="coordinator_time", value="07:45"),
        ProgramSetting(key="itinerary_version", value="1"),
    ])
    db.commit()
    db.close()
    print("Seeded 5 locations, 5 activities, 5 cultural articles, and 5 pending registrations!")


if __name__ == "__main__":
    seed_five_samples()
