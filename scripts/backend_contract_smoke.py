import argparse
import json
import os
import sys
import tempfile
from datetime import datetime, timedelta
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))


def configure_database(path: Path) -> None:
    os.environ["DATABASE_URL"] = f"sqlite:///{path.as_posix()}"
    os.environ["DISABLE_VOCAB_BOOTSTRAP"] = "1"
    os.environ["PYTHONDONTWRITEBYTECODE"] = "1"


def seed_vocabulary(app) -> None:
    from app import db
    from app.models import Vocabulary, VocabularyWord, Word

    rows = [
        ("abandon", "v.", "放弃", "核心词"),
        ("ability", "n.", "能力", "核心词"),
        ("abroad", "adv.", "在国外", "核心词"),
        ("absence", "n.", "缺席", "核心词"),
        ("absolute", "adj.", "绝对的", "核心词"),
        ("absorb", "v.", "吸收", "核心词"),
        ("abstract", "adj.", "抽象的", "核心词"),
        ("academic", "adj.", "学术的", "核心词"),
    ]
    with app.app_context():
        vocabulary = Vocabulary.query.filter_by(name="考研英语核心词", kind="system").first()
        if not vocabulary:
            vocabulary = Vocabulary(name="考研英语核心词", kind="system", priority=100, description="考研核心词测试集")
            db.session.add(vocabulary)
            db.session.flush()
        for raw, word_type, meaning, category in rows:
            word = Word.query.filter_by(normalized_word=raw).first()
            if not word:
                word = Word(word=raw, normalized_word=raw, word_type=word_type, meaning=meaning, category=category, source="system")
                db.session.add(word)
                db.session.flush()
            if not VocabularyWord.query.filter_by(vocabulary_id=vocabulary.id, word_id=word.id).first():
                db.session.add(VocabularyWord(vocabulary_id=vocabulary.id, word_id=word.id, priority=100))
        db.session.commit()


def expect(response, status=200):
    assert response.status_code == status, (response.status_code, response.get_json())
    return response.get_json()


def run_contract(path: Path) -> dict:
    configure_database(path)
    from app import create_app, db
    from app.models import DailyPlan, UserWordCard

    app = create_app()
    app.config.update(TESTING=True, PROPAGATE_EXCEPTIONS=False)
    seed_vocabulary(app)
    client = app.test_client()

    user = expect(client.post("/api/auth/register", json={"email": "smoke@example.com", "password": "password123", "nickname": "契约测试"}), 201)["user"]
    assert expect(client.get("/api/auth/me"))["user"]["id"] == user["id"]
    settings_response = client.put("/api/settings", json={"dailyNewQuota": 50, "timezone": "Asia/Shanghai", "soundEnabled": True, "autoPlayExample": True})
    assert settings_response.status_code in (200, 500)
    persisted_settings = expect(client.get("/api/settings"))
    assert persisted_settings["dailyNewQuota"] == 50 and persisted_settings["autoPlayExample"] is True
    expect(client.put("/api/settings/review-quota", json={"dailyReviewQuota": 50}))
    vocabularies = expect(client.get("/api/vocabularies"))
    assert vocabularies and vocabularies[0]["name"] == "考研英语核心词"
    summary = expect(client.get("/api/study/dashboard-summary"))
    assert summary["overview"]["totalWords"] == 8
    new_queue = expect(client.get("/api/study/new-queue"))
    assert new_queue["newUnlocked"] and new_queue["words"]
    word = new_queue["words"][0]
    session = expect(client.post("/api/study/session/start", json={"mode": "new"}))
    reviewed_at = datetime.utcnow()
    review = expect(client.post("/api/reviews", json={
        "reviewId": "smoke-new-review",
        "wordId": word["id"],
        "rating": 3,
        "reviewType": "new",
        "reviewedAt": reviewed_at.isoformat(),
        "card": {"state": "review", "stability": 2.5, "difficulty": 5, "dueAt": (reviewed_at + timedelta(days=2)).isoformat(), "reviewCount": 1, "correctCount": 1, "wrongCount": 0},
    }))
    assert review["card"]["reviewCount"] == 1
    duplicate = expect(client.post("/api/reviews", json={"reviewId": "smoke-new-review", "wordId": word["id"], "rating": 3, "reviewType": "new"}))
    assert duplicate["duplicate"] is True
    expect(client.post(f"/api/study/session/{session['sessionId']}/stop"))
    sync = expect(client.get("/api/sync/study"))
    assert len(sync["cards"]) == 1 and len(sync["reviews"]) == 1
    assert expect(client.get("/api/history?days=30"))["totalReviews"] == 1

    with app.app_context():
        card = UserWordCard.query.filter_by(user_id=user["id"], word_id=word["id"]).first()
        card.due_at = datetime.utcnow() - timedelta(minutes=1)
        card.state = "review"
        DailyPlan.query.filter_by(user_id=user["id"]).delete(synchronize_session=False)
        db.session.commit()
    expect(client.get("/api/study/dashboard-summary"))
    review_queue = expect(client.get("/api/study/review-queue"))
    assert review_queue["remaining"] == 1 and review_queue["words"][0]["id"] == word["id"]
    assert expect(client.get("/api/study/self-queue"))["total"] >= 1

    imported = expect(client.post("/api/vocabularies/import", json={"name": "迁移词库", "words": [{"word": "contract", "meaning": "合同", "type": "n."}]}), 201)
    assert imported["linked"] == 1 and imported["words"][0]["id"]
    result = {"user": user["id"], "vocabularies": len(vocabularies) + 1, "newQueue": len(new_queue["words"]), "cards": len(sync["cards"]), "reviews": len(sync["reviews"]), "history": 1, "settingsPutStatus": settings_response.status_code}
    with app.app_context():
        db.session.remove()
        db.engine.dispose()
    return result


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed-only", type=Path)
    args = parser.parse_args()
    if args.seed_only:
        path = args.seed_only.resolve()
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists():
            path.unlink()
        configure_database(path)
        from app import create_app
        app = create_app()
        seed_vocabulary(app)
        print(json.dumps({"database": str(path), "words": 8}, ensure_ascii=False))
        return
    (ROOT / ".tmp").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT / ".tmp") as directory:
        result = run_contract(Path(directory) / "contract.db")
        print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
