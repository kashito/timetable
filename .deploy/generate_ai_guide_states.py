"""Generate student/guardian display rules in ai-guide.json from production UI code."""
import argparse
import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
GUIDE = ROOT / "ai-guide.json"
CENTRAL_GUIDE = ROOT / "ai" / "guides" / "timetable" / "ai-guide.json"
GENERATOR = ".deploy/generate_ai_guide_states.py"


def source_ref(path, needle):
    text = (ROOT / path).read_text(encoding="utf-8")
    for number, line in enumerate(text.splitlines(), 1):
        if needle in line:
            return {"file": path, "line": number, "code": line.strip()}
    raise RuntimeError(f"Display-rule source not found: {path}: {needle}")


def generated_content():
    refs = {
        "hide": source_ref("student.html", "const hideTentative = !StaffAuth.user && schedulePrivateFrom;"),
        "filter": source_ref("student.html", "resolvedStudentNormal.filter(r => r.date <= scheduleConfirmedDate || r.date < schedulePrivateFrom"),
        "pending": source_ref("student.html", "const privatePending = !!(hideTentative && date >= schedulePrivateFrom);"),
        "today_off": source_ref("student.html", "const todayFinalizedAsOff = !!(date === today && japanNow.hour >= 6 && visibleEvents.length === 0"),
        "six_refresh": source_ref("student.html", "function scheduleSixAmPublicationRefresh(clock)"),
        "banner": source_ref("student.html", "const dayState=StudentScheduleModel.dayState({"),
        "empty": source_ref("student.html", "if (selectedStudent && studentEvents.length === 0)"),
        "empty_label": source_ref("student.html", "const emptyDayLabel=SchoolHolidays.emptyDayLabel(date);"),
        "special": source_ref("student.html", "const overviewSpecial=special?displayDayType(specialDayLabel(special)):'';"),
        "schedule_note": source_ref("student.html", "<p class=\"schedule-change-note\">"),
        "teacher_schedule_note": source_ref("teacher2026summer_vertical.html", "<p class=\"schedule-change-note\">"),
        "off": source_ref("school-holidays.js", "if(isHoliday(d)||d<today)return 'OFF';"),
        "setting": source_ref("student.html", "schedulePrivateFrom=publicSettings?.ok?String(publicSettings.privateFrom||''):'';"),
        "fixed": source_ref("lesson-fixed.js", "const isFixed=key=>!!lessons[key]?.fixed;"),
        "overview": source_ref("student.html", "<div class=\"day-overview\">"),
        "gaps": source_ref("student-schedule-model.js", "function gaps(events)"),
        "day_state": source_ref("student-schedule-model.js", "function dayState(input)"),
        "homework": source_ref("student-schedule-model.js", "function homework(text,limit=88)"),
        "homework_hub": source_ref("student-homework-hub.js", "window.StudentHomeworkHub={update,refresh,mountDetail};"),
        "materials": source_ref("student.html", "class=\"student-materials-view\""),
        "other": source_ref("student.html", "<details class=\"student-other-info\">"),
        "themes": source_ref("student-display-settings.js", "const themes=["),
        "theme_storage": source_ref("student-display-settings.js", "const STORAGE='student-schedule-theme-v1';"),
    }
    digest = hashlib.sha256("\n".join(ref["code"] for ref in refs.values()).encode()).hexdigest()
    rules = [
        {
            "id": "student-schedule-private-window",
            "audience": ["student", "guardian"],
            "page": "生徒予定表",
            "status": "production",
            "message": "非公開開始日以降は公開対象の授業のみ表示",
            "behavior": [
                "講師セッションがない通常閲覧では、生徒への非公開開始日以降の未確定授業は表示しない",
                "確定日までの授業と、個別に確定された授業は表示する",
                "日本時間の当日午前6時以降に公開対象の授業が0件なら、従来どおり OFF（授業なし）を表示する",
                "午前6時前から画面を開いていても、6時に表示を再計算する",
                "これらの公開条件と、日付ごとの案内文の有無は別の設定ではなく、表示ラベルを変更しても公開条件は変わらない"
            ],
            "exact_predicates": {
                "feature_enabled": refs["hide"]["code"],
                "lesson_visibility": refs["filter"]["code"],
                "today_off": refs["today_off"]["code"],
                "fixed_definition": refs["fixed"]["code"]
            },
            "source": [refs[k] for k in ("setting", "hide", "filter", "pending", "today_off", "six_refresh", "banner", "fixed")],
            "generated_by": GENERATOR
        },
        {
            "id": "schedule-change-note",
            "audience": ["student", "guardian", "teacher"],
            "page": "生徒予定表・講師時間割",
            "status": "production",
            "message": "スケジュールに変更が入る可能性があります",
            "behavior": [
                "講師・生徒の各予定表で、時間割の手前に小さな注記を1箇所だけ表示する",
                "未確定で表示できる授業がない日には、調整状況のラベルを表示しない",
                "塾の休講日と、従来の判定で授業なしが確定した日は OFF 表示を維持する"
            ],
            "source": [refs[k] for k in ("schedule_note", "teacher_schedule_note", "empty_label", "off", "day_state")],
            "generated_by": GENERATOR
        },
        {
            "id": "student-schedule-priority-layout",
            "audience": ["student", "guardian"],
            "page": "生徒予定表",
            "status": "production",
            "message": "日ごとの状態・来室時刻・終了時刻を先に表示",
            "behavior": [
                "日付直下に授業あり・OFF などの状態と、公開対象の最初の授業開始時刻、最後の授業終了時刻を表示する",
                "授業区間を統合してから空き時間を計算し、重複授業や連結授業の途中を空き時間にしない",
                "宿題は各授業に常時表示し、画面上部の宿題ボタンにも期限・残り時間・未完了件数を表示する。チェックは先生の授業・解説完了として対象宿題で共通保存し、生徒を選択せず授業詳細・上部一覧・別端末で共有する。生徒個人の提出・理解履歴とは別で、生徒・保護者は共通完了を閲覧する。非表示はその端末に保存する",
                "資料を見る・資料を送るを各授業に表示し、資料0件と取得失敗を別の状態として案内する",
                "前回授業からの経過と開始までのカウントダウンは「その他の情報」に折りたたむ",
                "表示設定では20色から端末ごとのテーマを選択でき、標準へ戻せる。警告・欠席・未確定の意味色はテーマと分離する"
            ],
            "source": [refs[k] for k in ("overview", "day_state", "gaps", "homework", "homework_hub", "materials", "other", "themes", "theme_storage")],
            "generated_by": GENERATOR
        }
    ]
    faq = {
        "id": "schedule-change-note-meaning",
        "question": "予定表の日付に授業が表示されていないのはなぜ？",
        "answer": "未来の日付に公開対象の授業がなければ、日付の下に調整状況は表示しません。休講日など、授業なしが確定した日は OFF と表示します。予定表の手前には「スケジュールに変更が入る可能性があります」とだけ表示します。生徒への公開範囲は従来の設定に従います。",
        "related_display_rule_ids": [rule["id"] for rule in rules],
        "status": "production",
        "generated_by": GENERATOR
    }
    operation = {
        "id": "student-schedule-display-settings",
        "question": "生徒予定表の色テーマを変更するには？",
        "answer": "生徒予定表の上部にある「表示設定」を開き、色見本と色名から選びます。選択はその端末のブラウザーに保存され、先生やほかの利用者の画面には影響しません。",
        "steps": [
            "生徒予定表を開く",
            "上部の「表示設定」を押す",
            "20色から好みの色を選ぶ",
            "元へ戻す場合は「標準に戻す」を押す"
        ],
        "page": "生徒予定表",
        "url": "https://224236.com/2026summer/student.html",
        "roles": ["student", "guardian"],
        "buttons": ["表示設定", "標準に戻す"],
        "status": "production",
        "keywords": ["テーマ", "色", "表示設定", "20色", "標準に戻す"],
        "generated_by": GENERATOR
    }
    recent = {
        "date": "2026-12-08",
        "feature": "生徒・保護者向け予定確認画面",
        "change": "講師・生徒予定表の調整状況ラベルを廃止し、予定変更の可能性を小さな注記に統一",
        "generated_by": GENERATOR
    }
    return rules, faq, operation, recent, digest


def expected_guide(path):
    guide = json.loads(path.read_text(encoding="utf-8"))
    rules, faq, operation, recent, digest = generated_content()
    guide["display_rules"] = rules
    guide["faq"] = [item for item in guide.get("faq", []) if item.get("generated_by") != GENERATOR]
    guide["faq"].append(faq)
    guide["operations"] = [item for item in guide.get("operations", []) if item.get("generated_by") != GENERATOR]
    guide["operations"].append(operation)
    guide["recent_changes"] = [item for item in guide.get("recent_changes", []) if item.get("generated_by") != GENERATOR]
    guide["recent_changes"].insert(0, recent)
    guide["generated_sections"] = {
        "display_rules": {
            "generator": GENERATOR,
            "source_digest_sha256": digest,
            "sources": ["student.html", "teacher2026summer_vertical.html", "school-holidays.js", "lesson-fixed.js", "student-schedule-model.js", "student-homework-hub.js", "student-display-settings.js"]
        }
    }
    return guide


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--write", action="store_true", help="update ai-guide.json")
    args = parser.parse_args()
    stale = []
    for path in (GUIDE, CENTRAL_GUIDE):
        rendered = json.dumps(expected_guide(path), ensure_ascii=False, indent=2) + "\n"
        if args.write:
            path.write_text(rendered, encoding="utf-8")
            print(f"Updated {path.relative_to(ROOT)} display rules from production UI code")
        elif path.read_text(encoding="utf-8") != rendered:
            stale.append(path.relative_to(ROOT).as_posix())
    if stale:
        raise SystemExit(
            "Generated display rules are stale in " + ", ".join(stale)
            + "; run: python .deploy/generate_ai_guide_states.py --write"
        )
    if not args.write:
        print("Generated timetable display rules are current")


if __name__ == "__main__":
    main()
