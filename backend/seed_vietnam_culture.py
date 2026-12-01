"""
Seeds premade Vietnam cultural articles ONLY into the Culture module (cultural_articles).
Does NOT touch itinerary_activities or locations — those remain strictly admin-created.
"""
import sys
sys.path.insert(0, r"C:\Users\USER\Desktop\CULTURAL APP")

from backend.database import SessionLocal
from backend.models import CulturalArticle

VIETNAM_ARTICLES = [
    {
        "content_id": "ART-VN-01",
        "title": "Cai Rang Floating Market",
        "category": "Markets",
        "summary": "The Mekong Delta's largest wholesale floating market in Can Tho, where traders sell tropical fruit and hot noodle soup from wooden boats at dawn.",
        "content": (
            "Located on the Can Tho River just south of the city center, Cai Rang Floating Market has operated for over a century. "
            "Boats gather between 05:00 and 08:30 AM, hanging sample produce on tall bamboo poles called 'cây bẹo' so buyers can spot what each boat sells from afar. "
            "Small sampans weave between larger vessels serving hot Hủ tiếu and Cà phê sữa đá right on the water."
        ),
        "fact_1": "Traders hang fruit on tall bamboo poles ('cây bẹo') as floating shop signs.",
        "fact_2": "Best visited early morning between 05:30 and 08:00 AM.",
        "vietnamese_word": "Chợ nổi Cái Răng",
        "word_translation": "Cai Rang Floating Market",
        "source_title": "Mekong Delta Heritage Guide",
        "source_author": "Vietnam Cultural Archive",
        "source_date": "2025",
        "source_label": "VN Culture · Markets",
        "status": "published",
    },
    {
        "content_id": "ART-VN-02",
        "title": "Binh Thuy Ancient House & Southern Heritage",
        "category": "Heritage",
        "summary": "A 19th-century architectural gem in Can Tho blending French neoclassical facades with traditional Vietnamese wooden interiors and ancestral altars.",
        "content": (
            "Built in 1870 by the Duong family, Binh Thuy Ancient House reflects the cultural crossroads of Southern Vietnam. "
            "Its exterior features French-inspired arched verandas and tiled floors, while the interior follows traditional Vietnamese Feng Shui with carved ironwood columns, "
            "mother-of-pearl inlay, and a peaceful orchid garden."
        ),
        "fact_1": "Built in 1870 and preserved across five generations of the Duong family.",
        "fact_2": "Famous filming location for classic Mekong Delta cinema.",
        "vietnamese_word": "Nhà cổ Bình Thủy",
        "word_translation": "Binh Thuy Ancient House",
        "source_title": "Can Tho Architectural Heritage",
        "source_author": "Vietnam Cultural Archive",
        "source_date": "2025",
        "source_label": "VN Culture · Heritage",
        "status": "published",
    },
    {
        "content_id": "ART-VN-03",
        "title": "Don Ca Tai Tu — Southern Folk Music",
        "category": "Music",
        "summary": "UNESCO-recognized traditional chamber music of Southern Vietnam, performed with the 16-string zither, moon lute, and expressive storytelling.",
        "content": (
            "Đờn ca tài tử (music of amateur virtuosos) emerged in the Mekong Delta in the late 19th century. "
            "Musicians gather in gardens or riverside pavilions to improvise around 20 classic melodies using instruments such as the đàn tranh (zither), "
            "đàn kìm (moon lute), and đàn cò (two-stringed fiddle), celebrating river life, gratitude, and hospitality."
        ),
        "fact_1": "Inscribed by UNESCO as Intangible Cultural Heritage of Humanity in 2013.",
        "fact_2": "Combines court music traditions with Mekong Delta folk songs.",
        "vietnamese_word": "Đờn ca tài tử",
        "word_translation": "Southern Vietnamese folk chamber music",
        "source_title": "UNESCO Vietnam Heritage Notes",
        "source_author": "Vietnam Cultural Archive",
        "source_date": "2025",
        "source_label": "VN Culture · Music",
        "status": "published",
    },
    {
        "content_id": "ART-VN-04",
        "title": "Vietnamese Coffee, Pho & Mekong Cuisine",
        "category": "Food",
        "summary": "From slow-dripped Cà phê sữa đá and crisp Bánh xèo to fragrant Phở and Hủ tiếu, Vietnamese cuisine balances fresh herbs, sweet, sour, and savory flavors.",
        "content": (
            "Vietnam is celebrated worldwide for fresh, herb-rich cooking. In Can Tho and the Mekong Delta, dishes lean slightly sweeter with abundant coconut, "
            "river fish, and tropical greens. Must-try staples include Bánh xèo (crispy turmeric rice crepe), Hủ tiếu (Mekong pork-and-seafood noodle soup), "
            "Bánh mì baguettes, and Cà phê sữa đá brewed slowly through a metal phin filter over condensed milk and ice."
        ),
        "fact_1": "Vietnam is the world's second-largest coffee producer, famous for phin-dripped iced milk coffee.",
        "fact_2": "Meals are served with platters of fresh herbs like mint, basil, and fish-mint.",
        "vietnamese_word": "Cà phê sữa đá",
        "word_translation": "Vietnamese iced milk coffee",
        "source_title": "Taste of Vietnam",
        "source_author": "Vietnam Cultural Archive",
        "source_date": "2025",
        "source_label": "VN Culture · Food",
        "status": "published",
    },
    {
        "content_id": "ART-VN-05",
        "title": "Everyday Vietnamese Phrases",
        "category": "Words",
        "summary": "Polite Southern Vietnamese greetings and market phrases to help visitors connect warmly with locals in Can Tho.",
        "content": (
            "A warm smile and a few Vietnamese words go a long way in the Mekong Delta. "
            "Say 'Xin chào' (Hello), 'Cảm ơn' (Thank you), 'Không có gì' (You're welcome), "
            "'Bao nhiêu tiền?' (How much is this?), and 'Ngon quá!' (So delicious!). "
            "When addressing elders or shopkeepers respectfully, you can add 'Dạ' at the start of your reply."
        ),
        "fact_1": "'Xin chào' works in both formal and casual greetings.",
        "fact_2": "'Cảm ơn' means thank you — locals appreciate visitors trying it!",
        "vietnamese_word": "Xin chào · Cảm ơn",
        "word_translation": "Hello · Thank you",
        "source_title": "Vietnam Visitor Phrasebook",
        "source_author": "Vietnam Cultural Archive",
        "source_date": "2025",
        "source_label": "VN Culture · Words",
        "status": "published",
    },
]


def seed_culture():
    db = SessionLocal()
    try:
        added = 0
        for item in VIETNAM_ARTICLES:
            existing = db.query(CulturalArticle).filter(CulturalArticle.content_id == item["content_id"]).first()
            if not existing:
                db.add(CulturalArticle(**item))
                added += 1
        db.commit()
        print(f"Seeded {added} Vietnam cultural articles (Culture tab only). Itinerary & Locations untouched.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_culture()
