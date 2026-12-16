# ASSETS.md — 사운드 출처·라이선스 기록

프로젝트: 젤리 타워 머지 (성주 님의 청 팀) · 담당: 청3 (사운드) · 작성: 2026-12-15

## 요약

- **전체 오리지널 작업물.** 모든 소리는 청3이 이 박스에서 Python(numpy)으로 처음부터 합성했습니다 (사인/삼각파 발진기, 피치 엔벨로프, 필터링한 노이즈, ADSR, 리버브(합성 임펄스 응답)).
- **외부 샘플·다운로드·AI 음원·CC0 포함 외부 파일: 0개.** (그래서 CC0 출처 URL 목록은 비어 있습니다.)
- **라이선스**: 오리지널 저작물, 저작권은 프로젝트 소유자(성주 님)에게 귀속. 상업적 이용(CrazyGames 등 광고 수익 웹게임 배포) 제한 없음. 재배포/수정 자유.
- 다시 만들기: `cd src && python3 build.py` (numpy, ffmpeg 필요). 난수 시드 고정이라 같은 결과가 나옵니다.

## 생성 스크립트 (src/)

| 스크립트 | 역할 |
|---|---|
| src/synth.py | 합성 도구(발진기, 필터, 리버브, 마림바/플럭/벨 악기, K-가중 라우드니스 측정) |
| src/sfx.py | 효과음 24종 정의(합성 레시피) |
| src/bgm.py | BGM 작곡·합성 (C 장조, 104BPM, 24마디, 순환 렌더) |
| src/build.py | 렌더 → 무음 트림 → 라우드니스 맞춤 → ogg/mp3 인코딩 |
| src/verify.py | ffprobe·라우드니스·루프 이음새 검증 리포트(verify_report.md) |
| src/browser_test.html | 헤드리스 크롬 동작 테스트용 페이지 |

## 파일별 기록

모든 파일: 제작 = "원본 절차적 합성(청3, 성주 님 청 팀)", 라이선스 = "오리지널 저작물 — 프로젝트 소유자 소유", 생성 스크립트 = src/build.py (레시피는 아래 모듈).

| 파일 (.ogg/.mp3 쌍) | 만든 방법 | 레시피 |
|---|---|---|
| drop | 170→380Hz로 오르는 사인 "뽀록" + 95Hz 둔탁음 + 필터링한 노이즈 탭 | sfx.py drop |
| touch | 540→820Hz 짧은 사인/삼각 "톡" | sfx.py touch |
| spawn | 330→850Hz 상승 사인 "뿅" | sfx.py spawn |
| button | 삼각+사인 상승 톡 | sfx.py button |
| tick | 1.5kHz 우드블록형 감쇠 사인 + 노이즈 클릭 | sfx.py tick |
| whoosh | 대역 통과 노이즈 2밴드 + 사인 글라이드 | sfx.py whoosh |
| merge_1…merge_8 | 아래에서 올라와 음에 안착하는 사인 + 배음 + 서브옥타브 몸통(단계가 클수록 두껍게) + 노이즈 팝. C 펜타토닉 C5 D5 E5 G5 A5 C6 D6 E6. 8단계는 벨 반짝임 추가 | sfx.py merge |
| combo | 가산 합성 벨 C6+G6 + 고역 노이즈 | sfx.py combo |
| levelup | 펜타토닉 상승 런(C5…C6) 벨+플럭 + 화음 | sfx.py levelup |
| explode_charge | 110→770Hz 상승 사인 + 가속 비브라토 + 상승 노이즈 | sfx.py explode_charge |
| explode | 낮은 사인 붐 + 탄력 있는 보잉 + 노이즈 퍼프 + 벨 반짝임 | sfx.py explode |
| explode_hit | 하강 사인 보잉 + 짧은 탭 | sfx.py explode_hit |
| coin | 벨 E6→A6 | sfx.py coin |
| reward | 벨 아르페지오 C6 E6 G6 C7 E7 + 화음 + 반짝임 + 리버브 | sfx.py reward |
| gameover | 사인/삼각 하강 G4 E4 D4 C4, 로우패스, 리버브 | sfx.py gameover |
| newrecord | 벨+플럭 상승 아르페지오 + C 화음 + 반짝임 | sfx.py newrecord |
| warning | 두 번의 부드러운 저음 펄스(233Hz, 220Hz) — 정확히 1.0초 루프 | sfx.py warning |
| bgm_main | 마림바 멜로디, 우쿨렐레풍 플럭, 소프트 패드, 사인/삼각 베이스, 소프트 킥·림·셰이커, 벨 아르페지오 / 순환 리버브로 이음새 없는 루프 | bgm.py |

### v7 추가 (2026-12-16, `v7/`, 생성: `src/build_v7.py`, 오리지널 합성, 외부 소스 0개)

| 파일 | 내용 | 스크립트 |
|---|---|---|
| bomb_pop | 660→140Hz 하강 블롭 + 노이즈 스플랫 + 서브 (합체의 상승음과 반대) | sfx_v7.py bomb_pop |
| quest_coin | 코인 벨 3쌍(E6/A6, G6/C7, A6/E7) + 마지막 딩 C7/G7 + A5 패드 | sfx_v7.py quest_coin |
| quest_fail | 부드러운 하강 E5→B4, 로우패스 | sfx_v7.py quest_fail |
| quest_tick | C6 시계 틱 | sfx_v7.py quest_tick |
| quest_tick_last | E6 더블 틱 | sfx_v7.py quest_tick_last |
| remove_select | 440→880Hz 상승 "뷉" + A6 반짝임 | sfx_v7.py remove_select |
| remove_poof | 노이즈 퍼프 + 팝 + E7/G7/C8 반짝임 | sfx_v7.py remove_poof |
| remove_denied | 낮은 두 음 블립 D4→A3, 로우패스 | sfx_v7.py remove_denied |

## 코드 파일 (참고)

- audio.js, preview.html: 청3 작성 오리지널 코드(외부 라이브러리 없음).
