# 영지 약탈 컨텐츠(차원 영지 침공) 4대 핵심 축 심화 디밸롭 기획서

> **대상 컨텐츠**: 차원 영지 침공 & 방어 전술 타워 (`차원 앵커 게이트 Lv.6` 해금 엔드 컨텐츠)
> **작성 기준일**: 2026-12-04 (v1.1.6 코드베이스 및 전술 타워 10%~30% 상향 패치 반영 기준)
> **핵심 참조 코드**:
> - [InvasionView.tsx](file:///i:/workshop/newProjectVive/src/screens/InvasionView.tsx) (`TECH_DEFINITIONS`, 정찰·방어기록·연구소 UI)
> - [InvasionBattleScreen.tsx](file:///i:/workshop/newProjectVive/src/screens/InvasionBattleScreen.tsx) (7라운드 공성전 루프, `triggerPlayerSiegeTactic`, `triggerEnemyDefenseTactic`)
> - [DefenseSettingsView.tsx](file:///i:/workshop/newProjectVive/src/components/DefenseSettingsView.tsx) (수비 거점 4인 편성, `leftTurretMode` / `rightTurretMode` 상태 관리)
> - [siegeTactics.ts](file:///i:/workshop/newProjectVive/src/data/siegeTactics.ts) (8성향 × 6역할 = 48종 전술 및 8대 `tacticalType`)
> - [GameManager.ts](file:///i:/workshop/newProjectVive/src/managers/GameManager.ts#L9685-L10659) (`getDefenseDeck`, `getFortressStats`, `executeInvasionPlunder`, `getTacticalTowerUpgradeCost`)
> - [game.ts](file:///i:/workshop/newProjectVive/src/types/game.ts#L837-L920) (`InvasionTarget`, `InvasionDefenseLog`, `DefenseDeck`, `TacticalTowerState`, `InvasionState`)

---

## 0. 설계 목표 및 코드베이스 기반 현황 진단 (Executive Summary)

### 0.1 이번 리뉴얼 기획의 지향점
전술 타워 9종 연구 수치의 10%~30% 상향으로 **단기 수치 밸런스**는 보강되었으나, 컨텐츠 자체의 전략적 깊이와 장기 플레이 동기를 끌어올리려면 **이미 코드에 심어져 있는 잠재 구조(포탑 모드, 48종 전술 타입, 방어 로그)를 실전 시스템으로 연결**하고, **투자 대비 보람(ROI)과 공방 심리전**을 구축해야 합니다.

본 기획서는 아래 **4대 핵심 축**에 집중하여 즉시 구현 가능한 수치 공식, UI/UX 배치, TypeScript 데이터 스키마, 전투 시퀀스까지 구체적으로 설계합니다.

1. **핵심 축 ① — 계통 마스터리(Lv.10 / Lv.15) 및 교차 연구 시너지**: 단순 스탯 누적형 연구를 **"임계점 각성 + 빌드 조합형 테크트리"**로 진화
2. **핵심 축 ② — 능동형 방어 거점 커스터마이징 & 48전술 실전 차별화**: 미연동 상태인 `leftTurretMode`/`rightTurretMode`와 8대 `tacticalType`을 100% 실전화
3. **핵심 축 ③ — 성벽 코어 모듈(Barrier Core Module) 1슬롯 커스터마이징**: 성벽에 능동적 반격·페이즈·은폐 기믹을 부여해 정찰 및 침공 심리전 창출
4. **핵심 축 ④ — 리스크-리워드 메타(악명·현상금 / 방어 배당 / 모의 방어전)**: 무제한 리스크 프리 약탈을 탈피하고 방어 연구 투자에 확실한 보상 회수(ROI) 제공

### 0.2 코드베이스 분석 기반 5대 핵심 공백 (As-Is Gap)

| 영역 | 현재 코드베이스 상태 (As-Is) | 구조적 한계 | 해결 축 |
|---|---|---|---|
| **연구 테크트리** | [InvasionView.tsx](file:///i:/workshop/newProjectVive/src/screens/InvasionView.tsx#L35-L147)에 3계통 × 3티어(최대 Lv.5, 총합 45) 선형 증가만 존재 | Lv.4~5 비용(`260,000G` + `공허 파편 65개` 등)이 높은데 도달 시 **질적 변화(각성 기믹)가 없음** | **핵심 축 ①** |
| **포탑 작전 모드** | [DefenseSettingsView.tsx](file:///i:/workshop/newProjectVive/src/components/DefenseSettingsView.tsx#L43-L44)에 `leftTurretMode` / `rightTurretMode`가 저장되나 UI 선택 모달(`tower_mode`) 및 [InvasionBattleScreen.tsx](file:///i:/workshop/newProjectVive/src/screens/InvasionBattleScreen.tsx#L2044-L2574) 분기가 미연동 | 수비 유저가 설정한 모드가 전투 AI에 전혀 반영되지 않고 성향 문자열에만 의존 | **핵심 축 ②** |
| **48종 공성/수성 전술** | [siegeTactics.ts](file:///i:/workshop/newProjectVive/src/data/siegeTactics.ts#L17)에 8종 `tacticalType`이 정의돼 있으나 피버 발동 시 단일 보호막 타격/수복 공식으로 일괄 처리 | 어떤 용병(성향×클래스)을 오퍼레이터로 두든 체감이 비슷해 48종 전술 설계 의도가 묻힘 | **핵심 축 ②** |
| **성벽(보호막) 특성** | `calcBarrierHp` + `barrierDef` + 성벽 수호자 평타 25% 수복의 단일 방어 구조 | 공성 측이 고화력 폭딜 덱 하나로 모든 성채를 동일 패턴으로 공략 가능 | **핵심 축 ③** |
| **리스크 & 방어 ROI** | 무제한 침공, `InvasionDefenseLog`에 단순 승패/손실만 기록, 방어 승리 보상 없음, 자체 테스트 불가 | 공격은 노리스크, 방어는 무보상 구조라 방어 연구에 심연 재료를 쓸 동기가 약함 | **핵심 축 ④** |

### 0.3 통합 엔드 컨텐츠 루프 비전

```mermaid
flowchart LR
    A["1. 수비 거점 설계\n(포탑 모드 + 성벽 모듈 + 4인 전술)"] --> B["2. 내 수비 모의 공략\n(무료 검증 & 텔레메트리 교정)"]
    B --> C["3. 연구 마스터리 & 교차 시너지\n(Lv.10/15 각성 · 이중 조합 해금)"]
    C --> D["4. 실전 침공 & 악명 축적\n(보호막 OFF 연승 · 현상수배)"]
    D -->|침공 승리| E["5A. 약탈 보너스 +5%~+25%\n(현상수배 노출 하이리스크)"]
    D -->|수비 승리| F["5B. 방어 배당 수령 + 현상금\n(연구 투자 ROI 회수)"]
    E --> A
    F --> A
```

---

## 1. 핵심 축 ①: 계통 마스터리(Lv.10 / Lv.15) 및 교차 연구 시너지

현재 `getTacticalTowerUpgradeCost()`([GameManager.ts](file:///i:/workshop/newProjectVive/src/managers/GameManager.ts#L10557-L10584)) 기준으로 각 계통의 1~3차를 모두 Lv.5까지 올리려면 막대한 골드·에테르·마법 수정·공허 파편이 소모됩니다. 계통 합산 레벨 **Lv.10(1차 각성)**과 **Lv.15(극의 각성)**에 강력한 메커니즘 변화를 배치하고, 서로 다른 계통을 함께 육성할 때 **교차 시너지**를 열어 연구 선택지를 "단일 올인 vs 하이브리드 시너지"의 전략 퍼즐로 바꿉니다.

### 1.1 계통 마스터리 (Branch Mastery: Lv.10 / Lv.15 자동 해금)

각 계통의 `tier1 + tier2 + tier3` 합산 레벨(최대 15)이 기준치에 도달하면 별도 비용 없이 즉시 영구 패시브로 활성화됩니다.

| 계통 | 각성 단계 | 마스터리 명칭 | 발동 조건 및 전투 효과 | 내부 쿨다운 / 상한 | counterplay (공략법) |
|---|---|---|---|---|---|
| **⚔️ 공격 전술** (`attack`) | **Lv.10** (1차 각성) | **이중 화력 시퀀스** (`Twin Volley`) | 좌측 화력 포탑이 정상 행동할 때마다 3턴 주기로 **추가 추적 포격 1회** 즉시 발사 (기본 위력의 **65%** 피해, 화상/중독 판정 정상 적용) | 전투 중 3번째 좌측 포탑 턴마다 확정 발동 | 좌측 포탑(전열)을 우선 점사하여 조기 파괴하거나 `emp` 전술로 기절 |
| **⚔️ 공격 전술** (`attack`) | **Lv.15** (극의 각성) | **초열 임계 포화** (`Thermal Meltdown`) | 좌측 포탑 공격 시 대상에게 이미 `화상` 또는 `맹독`이 걸려 있으면 **방어력 추가 25% 무시** + 보유 DoT 1종당 최종 포격 피해 **+15%** 증폭 | 최대 2중첩 (`+30%`), 방어 무시 합산 연산 | 상태이상 정화(`sustain` 전술) 또는 행운(LUCK) 스탯 기반 저항 세팅 |
| **🛡️ 방어 전술** (`defense`) | **Lv.10** (1차 각성) | **비상 결계 프로토콜** (`Emergency Protocol`) | 차원 보호막(성벽) 내구도가 **최초로 35% 이하**로 내려가는 순간 즉시 성벽 **최대 HP의 15% 긴급 복원** + 성벽에 **2턴간 방어력 +25%** 버프 부여 | 전투당 **1회 한정** (파괴 직전 역전 억제장치) | `breach` 전술(방어 무시/치유 저해) 또는 1턴 폭딜로 35% 이상에서 일격 돌파 |
| **🛡️ 방어 전술** (`defense`) | **Lv.15** (극의 각성) | **난공불락의 성역** (`Bastion Sanctuary`) | 전투 개시 시 전열 좌/우 포탑에 **최대 HP 20% 상당의 초기 에테르 방벽(`shield`)** 전개 + 우측 포탑 수복 시 수복량의 **30%**만큼 파괴되지 않은 아군 포탑에도 동시 보호막 부여 | 초기 실드는 1회성, 연동 실드 최대 HP 25% 캡 | 전열 특화 스킬(`posBonus === 'front'`)이나 광역 마법 스킬로 실드 빠른 제거 |
| **⚡ 유틸 전술** (`utility`) | **Lv.10** (1차 각성) | **차원 모멘텀 억제** (`Momentum Jam`) | 침입자(공격 측)가 행동하여 **공성 피버 배지(`SIEGE FEVER`)를 획득할 때마다 25% 확률**로 해당 배지 적립 무효화 (`배지 증발`) | 연속 발동 방지(1회 무효화 후 다음 1회는 면역) | 피버 의존도를 낮춘 기본기/평타 중심의 `breach`·`bombard` 정공법 덱 편성 |
| **⚡ 유틸 전술** (`utility`) | **Lv.15** (극의 각성) | **시간 왜곡 과부하** (`Chrono Overload`) | 전투가 **5라운드에 진입하는 순간** 침입자 전원에게 `마나 고갈(현재 MP 20% 소실)` 및 **1턴간 쿨타임 +1턴 연장** 강제 적용 | 5라운드 진입 시 **1회 광역 발동** | 4라운드 이내 조기 성벽 돌파 덱 또는 MP 소모가 적은 물리 평타 위주 편성 |

### 1.2 교차 연구 시너지 (Cross-Tech Synergy: 3대 이중 조합 + 1대 극의)

단일 계통 Lv.15 올인이 강하다면, 두 계통을 고르게 연구한 하이브리드 영주는 **교차 연구 시너지**로 상태이상 간 화학 반응을 일으킬 수 있습니다. 각 시너지는 **1단계 활성(양쪽 지정 티어 Lv.3 이상)**과 **2단계 공명(양쪽 지정 티어 Lv.5 달성)**으로 2단 성장합니다.

1. **🔥×❄️ [열충격 폭발 (Thermal Shock)]** — `공격 2차(작열 고열탄)` × `방어 3차(극저온 동결 역장)`
   - **메커니즘**: `화상(burn)` 상태인 침입자에게 우측 포탑의 `결빙(freeze)`이 적중(또는 반대로 결빙 대상에게 화상 적중)하면 열팽창 충격파가 발생합니다.
   - **1단계 (각 Lv.3+)**: 즉시 대상 현재 HP의 **8% 고정 충격 피해** (최소 40 ~ 최대 600) + 화상/결빙 모두 유지
   - **2단계 (각 Lv.5)**: 즉시 대상 현재 HP의 **12% 고정 충격 피해** (최대 950) + 대상의 `buff_atk`/`buff_def` 버프 1개 강제 해제

2. **☠️×🌫️ [면역 붕괴 (Immune Collapse)]** — `공격 3차(맹독 부식탄)` × `유틸 3차(불운의 위상 저주)`
   - **메커니즘**: 유틸 3차로 침입자의 행운(LUCK)을 깎은 상태에서 신경 맹독이 침투하면 상태이상 저항 체계 자체가 무너집니다.
   - **1단계 (각 Lv.3+)**: `applyInvasionStatusEffect()`의 행운 기반 상태이상 저항 상한이 기존 **50% → 38%**로 하향
   - **2단계 (각 Lv.5)**: 저항 상한 **50% → 25%**로 하향 + `맹독`에 걸린 침입자는 받는 모든 치유/회복 효과 **-30% 감소**

3. **💚×🔮 [에테르 환류 순환 (Ether Reflux)]** — `방어 1차(나노 결계 복원)` × `유틸 2차(에테르 교란 균열)`
   - **메커니즘**: 침입자가 유틸 2차로 할증된 마나를 소모할 때마다, 누출된 에테르를 우측 나노 결계가 흡수해 성벽 복구 에너지로 환류시킵니다.
   - **1단계 (각 Lv.3+)**: 침입자가 액티브 스킬을 시전할 때마다 소모 MP의 **150%만큼 성벽 HP 즉시 재생** (턴당 최대 250 HP)
   - **2단계 (각 Lv.5)**: 소모 MP의 **250%만큼 성벽 HP 재생** (턴당 최대 450 HP) + 우측 포탑의 MP **+10 회복**

4. **🌟 [방주 삼위일체 (Ark Trinity)]** — `총 연구 레벨 40 / 45 도달 시 자동 개방`
   - **메커니즘**: 전술 타워 연구를 극한까지 끌어올린 최상위 영주 전용 아우라입니다.
   - **Lv.40 도달**: 성벽 결속 수호자, 좌/우 포탑의 기본 SPD **+15%**, 모든 전술 타워 피해/수복량 **+10%**
   - **Lv.45 (만렙 달성)**: 전투 시작 시 **DEFENSE FEVER 배지 2개** 선적립 상태로 개시 (수성 오퍼레이터 첫 전술 하달 가속)

### 1.3 연구소 및 전투 HUD UX 표현
- **[InvasionView.tsx](file:///i:/workshop/newProjectVive/src/screens/InvasionView.tsx) 연구소 탭**:
  - 각 계통 카드 헤더 우측의 `Lv.X / 15` 옆에 **마스터리 2개 아이콘 슬롯(`◆10`, `★15`)**을 배치해, 달성 전엔 반투명 툴팁으로 목표를 보여주고 달성 시 네온 테두리로 점등합니다.
  - 3대 계통 그리드 하단에 **`✨ 교차 연구 시너지 현황` 4칸 컴팩트 바**를 추가해 현재 활성/공명 상태를 한눈에 확인합니다.
- **[InvasionBattleScreen.tsx](file:///i:/workshop/newProjectVive/src/screens/InvasionBattleScreen.tsx) 전장 상단**:
  - 수성 측 영역 우측 상단에 활성화된 마스터리·교차 시너지 미니 배지(`🔥❄️열충격`, `⚔️Lv15` 등)를 표기하고, 실제 발동 시 `actionBanner`와 `battleLogs`에 전용 색상과 태그를 출력합니다.

---

## 2. 핵심 축 ②: 능동형 방어 거점 커스터마이징 & 48전술 실전 차별화

### 2.1 좌/우 포탑 작전 모드(`leftTurretMode` / `rightTurretMode`) 완전 연동

[types/game.ts](file:///i:/workshop/newProjectVive/src/types/game.ts#L901-L902)와 [DefenseSettingsView.tsx](file:///i:/workshop/newProjectVive/src/components/DefenseSettingsView.tsx#L43-L44)에 이미 정의되어 있는 포탑 모드를 **수비 AI의 최우선 행동 지침**으로 직결시키고, 영웅 성향(Trait)과의 일치는 **추가 보너스**로 전환합니다.

#### ① 좌측 화력 포탑 작전 모드 (`leftTurretMode`)
| 모드 ID | UI 명칭 | 공격 타겟팅 & AI 행동 규칙 | 수치 보정 및 부가 효과 | 최적 탑승 사수 & 추천 연구 |
|---|---|---|---|---|
| `focus_bombard` | **타겟 집중 사격** | 현재 HP 비율이 가장 낮은(동률 시 공격력이 가장 높은) 침입자 **1인 고정 일점사** | 단일 계수 `1.45 → 1.55` 상향, 화상(`burn`)/맹독(`poison`) 부여 확률 **+10%p 가산** | 사수(`gunner`), 물리 딜러(`dealer_phy`) + **공격 2·3차** |
| `slow_field` | **감속 억제탄** | 생존 침입자 **전원(최대 3인) 광역 포격** | 광역 계수 `0.72 → 0.78`, 피격 전원에게 1턴간 **`전술 감속(SPD -15%)`** 디버프 추가 부여 (유틸 1차와 곱연산) | 광역 스킬 보유 딜러/거너 + **유틸 1·3차** |
| `balanced` | **균형 전술 AI** (기본) | 침입자 중 HP 40% 이하 빈사 대상이 있으면 즉시 집중 사격으로 처치 시도, 없으면 전원 광역 포격 | 기본 계수(`1.45` 단일 / `0.72` 광역) + 상황 전환 시 해당 턴 치명타율 **+15%p** 보너스 | 모든 성향·클래스 범용 |

> **성향 시너지 보너스**: `focus_bombard`에 `'투사'/'그림자'/'혈통'` 성향 사수 탑승 시 또는 `slow_field`에 `'비전'/'신속'` 성향 사수 탑승 시 포탑 기본 공격력 **+10%** 추가 적용.

#### ② 우측 전술 지원 포탑 작전 모드 (`rightTurretMode`)
| 모드 ID | UI 명칭 | 지원 판단 임계치 & AI 행동 규칙 | 수치 보정 및 부가 효과 | 최적 탑승 사수 & 추천 연구 |
|---|---|---|---|---|
| `barrier_regen` | **성벽·포탑 긴급 수복** (기본) | 성벽 HP `< 90%` 또는 좌측 포탑 HP `< 80%`이면 **무조건 긴급 수복 실행** (기존 85%/75%보다 적극적) | 수복량 **+15% 증폭**, 수복 시 성벽에 1턴간 `받는 피해 -10%` 나노 코팅 부여 | 힐러(`healer`), 서약/수호 성향 + **방어 1차** |
| `sanctuary_heal` | **결계 방어막 및 버프** | 성벽 HP `< 55%`일 때만 수복, 그 외에는 **결계 방호막(DEF 상승 + 에테르 실드) 및 수비대 디버프 1개 정화** 우선 | 결계 DEF 상승량 **+35%**, 성벽/좌측 포탑에 걸린 `화상/맹독/방깎` 중 1개 즉시 해제 | 사제/서포터/비전 탐구자 + **방어 1·3차** |
| `fortress_guard` | **디버프 및 어그로 교란** | 성벽 HP `< 40%`일 때만 비상 수복, 그 외 모든 턴에 **EMP 전격 광역 충격 or 홀로그램 기만 사격** 강제 선택 | 방어 2차 `기절`·3차 `결빙` 발동 확률 **+12%p 가산**, 피격 대상에게 1턴간 `공격력 -15%` 약화 | 마법 딜러(`dealer_mag`), 신속/비전 성향 + **방어 2·3차 & 유틸** |

#### ③ 연동 구현 상세
1. [DefenseSettingsView.tsx](file:///i:/workshop/newProjectVive/src/components/DefenseSettingsView.tsx): 좌측/우측 포탑 카드 하단에 `[⚙️ 작전 모드 변경]` 퀵 토글 필(Pill) 또는 `modalType === 'tower_mode'` 모달을 연결해 3개 모드를 즉시 전환·저장(`gm.setDefenseDeck`).
2. [GameManager.ts](file:///i:/workshop/newProjectVive/src/managers/GameManager.ts) & [types/game.ts](file:///i:/workshop/newProjectVive/src/types/game.ts): `InvasionTarget` 인터페이스에 `leftTurretMode`, `rightTurretMode`, `barrierModule` 필드를 추가하고, 봇 아키타입(`botArchetypes`)별로 컨셉에 맞는 모드를 배정합니다.
3. [InvasionBattleScreen.tsx](file:///i:/workshop/newProjectVive/src/screens/InvasionBattleScreen.tsx): `target.leftTurretMode`와 `target.rightTurretMode`를 우선 참조해 분기하도록 개선합니다.

---

### 2.2 48종 공성/수성 전술([siegeTactics.ts](file:///i:/workshop/newProjectVive/src/data/siegeTactics.ts))의 8대 `tacticalType` 실전 차별화

현재 48종 전술 데이터에는 이미 `tacticalType` 8종이 정교하게 분류되어 있습니다. 피버 게이지 5칸 만충 시 발동되는 `triggerPlayerSiegeTactic()`(공성)과 `triggerEnemyDefenseTactic()`(수성)을 **8대 타입별 고유 전술 메커니즘**으로 분화시켜, 어떤 성향·직업의 영웅을 오퍼레이터로 세우느냐가 공방의 승패를 가르는 핵심 전략이 되게 합니다.

| `tacticalType` (대표 조합 예시) | 공성 피버 발동 (`triggerPlayerSiegeTactic`) | 수성 피버 발동 (`triggerEnemyDefenseTactic`) | 핵심 전략 용도 |
|---|---|---|---|
| **`breach`** (8종)<br>예: 탱커+투사 `방패 파쇄 돌격`, 버서커+투사 `대지 분쇄` | 성벽 방어력 **50% 무시 관통 타격**(`siegePower` 반영) + 성벽에 2턴간 **`파쇄 표식(받는 피해 +20%)`** 부여 | 반격 충격파 + 침입자 전원에게 2턴간 **`물리 방어력 -25%`** 및 `출혈(7% DoT)` 부여 | **성벽·고방어 철벽 카운터** |
| **`bombard`** (6종)<br>예: 마법+투사 `지옥불 융단폭격`, 마법+비전 `초월적 에테르 붕괴` | 성벽 + 살아있는 좌/우 포탑 **전체에 100% 풀 데미지 동시 폭격**(기존 40% 스플래시 → 100%) + 2턴 `화상` 판정 | 성벽 소량 수복 + 좌/우 포탑 즉시 추가 포격 1회 트리거 + 침입자 전원 화염/원소 광역 타격 | **전열 포탑·다중 표적 동시 제압** |
| **`emp`** (6종)<br>예: 물리+신속 `차원 잠입 암습`, 사수+신속 `정밀 암영 스나이핑` | 전열 포탑 중 HP가 낮은 **1기 1턴간 완전 기절(발사 정지)** + 생존 포탑들의 버프/실드 1개 해제 + 성벽 피해 | 성벽 수복 + 침입자 중 가장 공격력이 높은 **1인 1턴 기절(`stun`)** 또는 쿨타임 +1턴 지연 | **위협적인 포탑·핵심 딜러 봉쇄** |
| **`burst`** (5종)<br>예: 마법+혈통 `광기의 재앙 마도`, 버서커+혈통 `피의 살육 광란` | 현재 라운드에 비례해 위력 증폭(`5R 이후 피해 +35%`), **치명타 확률 +40%p 보정**의 극대화 단일 성벽 폭격 | 침입자 중 **체력 비율이 가장 낮은 적 1인**을 정밀 저격해 `2.2 × (1 + defensePower)` 극대화 처형 시도 | **후반 역전 피니셔 / 약점 처형** |
| **`sustain`** (7종)<br>예: 힐러+달인 `영구 생명력 결계`, 힐러+정예 `제식 의무 축복` | 성벽 타격 + 공성 결사대 3인 전원 **최대 HP 22% 회복** 및 보유 **디버프(화상·맹독·결빙 등) 1~2개 정화** | 성벽 수복 + **이후 2턴간 매 턴 성벽 HP 5% 자동 재생 버프** 부여 + 좌/우 포탑 내구도 20% 회복 | **독/화상/결빙 DoT 메타 정면 돌파** |
| **`barrier_repair`** (7종)<br>예: 탱커+수호자 `난공불락의 성채`, 힐러+수호자 `성역 요새 축성` | 성벽 타격 + 공성 결사대 3인 전원에게 각자 **최대 HP 25% 에테르 보호막(`shield`)** 2턴 전개 | 성벽 **대량 수복(`defensePower` 계수 1.5배 반영)** + 성벽 자체에 피해 흡수 **에테르 실드(`maxHp × 12%`)** 전개 | **단일 최고 성벽 방호 / 공성 생존력** |
| **`turret_boost`** (5종)<br>예: 사수+정예 `제식 화력 지원대`, 버서커+비전 `마도 각성 폭주` | 공성 결사대 3인에게 2턴간 **`공격력 +20%` 및 `치명타율 +20%`** 공성 오라 부여 + 성벽 타격 | 생존한 좌/우 포탑에 2턴간 **`화력 +35%` 및 `행동 속도 +30%` 과열 버프** 부여 + 포탑 HP 25% 수복 | **포탑 화력 극대화형 방어 빌드** |
| **`counter`** (4종)<br>예: 힐러+혈통 `순교의 피의 서약`, 사수+서약 `성화의 탄환` | 성벽 타격 + 공성 3인에게 2턴간 **포탑 반격 시 피해의 25% 반사 및 흡혈 15%** 부여 | 성벽에 2턴간 **`가시 성역(피격마다 침입자에게 반사 피해)`** 부여 + 침입자 전원 버프 1개 해제 | **폭딜 다단히트 침공 덱 카운터** |

#### 공성 vs 수성 전술 상성 구도
- **`breach` / `burst`** (성벽 집중 돌파) ➔ **`barrier_repair`**에 강함, **`counter` / `emp`**에 취약
- **`emp` / `bombard`** (포탑 무력화·광역) ➔ **`turret_boost`**에 강함, **`sustain`**에 취약
- **`sustain`** (정화·지속전) ➔ **화상·맹독·결빙(DoT/CC)** 및 **`counter`**에 강함, **`burst`** 폭딜에 취약

---

## 3. 핵심 축 ③: 성벽 코어 모듈(Barrier Core Module) 1슬롯 커스터마이징

수비 덱의 핵심 거점인 `차원 왜곡 보호막`에 **1개의 코어 모듈**을 장착할 수 있는 전용 슬롯을 도입합니다. 타워 연구가 "고정된 기반 스펙"이라면, 성벽 코어 모듈은 **메타에 맞춰 무료로 갈아끼울 수 있는 전략 패시브 스위치**입니다.

### 3.1 5종 성벽 코어 모듈 상세 스펙 (Lv.1 기본 ~ Lv.3 오버클럭 강화)

각 모듈은 1회 제작(영구 해금) 후 최대 Lv.3까지 오버클럭 강화할 수 있으며, 밸런스 붕괴를 막기 위해 모든 모듈에 **명확한 장단점(트레이드오프)**을 내장합니다.

| 모듈 ID & 명칭 | 핵심 기믹 | Lv.1 / Lv.2 / Lv.3 수치 | 내장 트레이드오프 (약점) | 제작·강화 재화 (잉여 자원 소모처) |
|---|---|---|---|---|
| **`thorn_reflect`**<br>🌵 **가시 반사 코어** | 공성 결사대가 성벽을 직접 타격할 때마다, 입힌 최종 피해의 일정 비율을 **공격자에게 즉시 반사 피해** (고정 반사, 실드 우선 차감) | Lv.1: **10%**<br>Lv.2: **14%**<br>Lv.3: **18%** | `성벽 기본 방어력 -10%` (고방어보다 다단·폭딜 딜러 자멸 유도용) | 철광석 + 가죽 + 마법 수정 + **순수 마도석** |
| **`aether_overcharge`**<br>🔋 **에테르 과충전 코어** | 전투 **1~3라운드 동안 성벽이 받는 모든 피해 경감**, 대신 4라운드 진입 시 에너지 소진으로 방어력 하락 | Lv.1: **-20% 경감** (4R~ DEF -15%)<br>Lv.2: **-25% 경감** (4R~ DEF -15%)<br>Lv.3: **-30% 경감** (4R~ DEF -12%) | 4라운드 이후 방어력 하락으로 인해 **후반 장기전·지속딜 덱에 취약** | 에테르 + 석재 + 마법 수정 + 공허 파편 |
| **`phase_cloak`**<br>🕶️ **위상 은폐막** | 정찰 단계(`inspectTarget` 모달)에서 상대에게 **좌/우 포탑 연구 세부 수치, 포탑 모드, 수성 오퍼레이터 전술을 `???`로 은폐** + 전투 1라운드 성벽 회피 보정 | Lv.1: 세부 수치 은폐 + **1R 15% 회피**<br>Lv.2: + **1R 22% 회피**<br>Lv.3: + **1~2R 22% 회피** | 성벽 추가 HP 보너스 없음 (`0 HP`), **정찰 드론** 또는 실전 1회 침공(방어 기록) 시 정보 노출 | 실크 + 공허 파편 + 접두석/접미석 |
| **`nano_matrix`**<br>🧬 **자가수복 나노 매트릭스** | 매 라운드 종료 시 성벽 결속 수호자·우측 포탑 생존 여부와 무관하게 **성벽 최대 HP의 일정 비율을 자가 수복** | Lv.1: 라운드당 **3.5%**<br>Lv.2: 라운드당 **4.8%**<br>Lv.3: 라운드당 **6.0%** | 포탑 2기 파괴 시 자가 수복량 절반으로 감소 (`50% 효율`), **화상/회복감소(치유저해)**에 취약 | 약초 + 목재 + 식량 + 에테르 |
| **`overload_nova`**<br>💥 **과부하 자폭 역장** | 성벽 내구도가 **50% 이하** 도달 시 및 **파괴(0 HP) 직전**, 침입자 3인 전원에게 성벽 최대 HP 비례 **광역 충격 피해 + 공격력 약화** 방출 | Lv.1: 각 **성벽 MaxHP 7%** 피해 (최대 450)<br>Lv.2: 각 **9%** (최대 650)<br>Lv.3: 각 **11%** + `공격력 -20% (2턴)` | 성벽 파괴 직전 침입자 전원을 동반 전멸시키면 **수비 판정 승(7R 내 돌파 실패/공격자 전멸)** 가능! 단, 50% 이상 유지 시 무효과 | 석탄 + 뼈 + 화염/마법 수정 + 공허 파편 |

> **전략적 의의**: `overload_nova`가 등장하면 공성 측은 "성벽 HP를 0으로 만들었더라도 아군 3인이 빈사 상태면 동반 전멸로 패배할 수 있다"는 긴장감이 생겨, 힐러/보호막 채용(`sustain`/`barrier_repair`)의 가치가 급상승합니다.

### 3.2 대표 방어 빌드 시너지 아키타입 4종

| 빌드명 | 핵심 연구 & 시너지 | 포탑 모드 (좌/우) | 성벽 모듈 | 추천 오퍼레이터 `tacticalType` |
|---|---|---|---|---|
| **① 반사 철벽 요새** | 방어 Lv.10+ · 유틸 Lv.10+ | `focus_bombard` / `barrier_regen` | `thorn_reflect` (가시 반사) | `counter` 또는 `barrier_repair` |
| **② 열충격 동결 감옥** | 공격 2차 + 방어 3차 (`🔥❄️ 열충격`) | `slow_field` / `fortress_guard` | `nano_matrix` (나노 수복) | `emp` 또는 `sustain` |
| **③ 위상 은폐 함정 기지** | 공격 3차 + 유틸 3차 (`☠️🌫️ 면역 붕괴`) | `focus_bombard` / `fortress_guard` | `phase_cloak` (위상 은폐막) | `burst` (후반 약점 저격) |
| **④ 속공 억제 과부하 요새** | 방어 1차 + 유틸 2차 (`💚🔮 에테르 환류`) | `balanced` / `sanctuary_heal` | `aether_overcharge` 또는 `overload_nova` | `turret_boost` |

### 3.3 UI/UX 배치 (`DefenseSettingsView.tsx` & `InvasionView.tsx`)
- **[DefenseSettingsView.tsx](file:///i:/workshop/newProjectVive/src/components/DefenseSettingsView.tsx) 성벽 카드**: `차원 왜곡 보호막 결속` 카드 우측 상단에 `[🔮 코어 모듈: 미장착 / 장착중]` 버튼을 배치합니다. 클릭 시 5종 모듈 보유/제작/강화/장착 모달이 열리며, **전투 중이 아니면 쿨타임 없이 무료 교체**가 가능합니다.
- **[InvasionView.tsx](file:///i:/workshop/newProjectVive/src/screens/InvasionView.tsx) 정찰 상세 모달**: 상대 영지 성벽 정보 배너 옆에 상대의 장착 모듈 배지(`🌵 가시 반사 코어 Lv.2` 등)를 표시하여 공성 측이 출발 전 덱이나 타겟을 조정할 수 있게 합니다. 단, `phase_cloak` 장착 영지는 `🕶️ 위상 은폐 작동 중 (세부 전술 미확인)`으로 마스킹됩니다.

---

## 4. 핵심 축 ④: 리스크-리워드 메타 — 악명(현상금) · 방어 배당 · 모의 방어전

### 4.1 악명(Notoriety) 및 현상수배(Bounty) 시스템

현재는 평화 보호막을 잠깐 끄고 침공만 반복한 뒤 다시 켜도 아무런 페널티나 긴장감이 없습니다. **연속 약탈에 따른 악명 단계**와 이를 사냥하는 **현상금 시스템**을 도입해 능동적인 위험 감수를 유도합니다.

#### ① 악명 단계별 보너스 및 리스크 테이블
| 악명 단계 | 달성 조건 (평화 보호막 OFF 상태) | 약탈량 보너스 | 추가 전리품 (`전리품 상자` 드랍) | 정찰 노출 & 현상수배 등급 |
|---|---|---|---|---|
| **Lv.0 (무명)** | 기본 상태 / 패배·보호막 장기 ON 시 | `+0%` (기본 30%) | 없음 | 일반 매칭 풀 노출 |
| **Lv.1 (약탈자)** | 연속 침공 승리 **2회** | **`+5%`** (총 31.5%) | 없음 | 닉네임 옆 `⚔️ 약탈자` 배지 |
| **Lv.2 (침략군주)** | 연속 침공 승리 **4회** | **`+10%`** (총 33%) | `15%` 확률 소형 심연 보급상자 | 닉네임 옆 `🏴‍☠️ 침략군주` 배지 |
| **Lv.3 (위협 세력)** | 연속 침공 승리 **6회** | **`+15%`** (총 34.5%) | `30%` 확률 심연 보급상자 | **현상수배 개시** (`🔥 현상수배범` 상단 고정 노출) |
| **Lv.4 (차원의 공적)** | 연속 침공 승리 **9회** | **`+20%`** (총 36%) | `50%` 확률 고급 심연 보급상자 | 현상수배 강조 + **전 서버 DM 알림** 송출 |
| **Lv.5 (패왕)** | 연속 침공 승리 **12회+** | **`+25%`** (총 37.5%) | `75%` 확률 + 전설/마도석 확률 | 최상단 고정 + **고액 현상금 잭팟** 표식 |

#### ② 현상금 지급 원칙 (Zero Extra Loss for Defender)
- **현상금 출처 = 100% 시스템 풀**: 악명 Lv.3 이상 사령관의 영지를 함락시킨 공격자는 기존 30% 약탈품 외에 시스템이 보증하는 **현상금 보상**(예: Lv.3 기준 `에테르 +500, 공허 파편 +5, 투사의 인장 +20` / Lv.5 기준 `에테르 +1,500, 공허 파편 +15, 순수 마도석 +3, 투사의 인장 +60`)을 추가 획득합니다. 방어자가 추가로 뜯기는 자원이 없으므로 패배 박탈감이 커지지 않습니다.
- **악명 유지·감쇠·어뷰징 방지 규칙**:
  1. **평화 보호막 ON 페널티**: 악명 Lv.1 이상인 상태에서 평화 보호막을 켜면(ON) 악명 보너스는 일시 정지되며, 보호막을 **연속 4시간 이상 가동하면 악명이 1단계씩 감쇠**합니다. (단, 패배로 자동 부여된 3시간 보호막은 이미 패배로 악명이 `0`으로 초기화되므로 무관)
  2. **봇 사냥 상한 캡**: `isBot === true`인 봇 영지 승리로는 악명이 **최대 Lv.2까지만** 상승하며, Lv.3~Lv.5(현상수배 구간) 진입은 **실제 지휘관 영지 침공 승리** 또는 **고난도 정예 봇(차원 패왕 봇)** 격파 시에만 카운트됩니다.
  3. **고전투력 양학 방지**: 자신의 `defensePower` 대비 60% 미만인 약체 영지를 침공해 승리해도 악명 스택이 오르지 않습니다.

### 4.2 방어 성공 배당 (Defense Dividend — 연구 ROI 극대화)

방어 전술 타워 45레벨과 성벽 모듈에 투자한 유저가 **"방어에 성공했을 때 실질적 자원 이득을 본다"**는 체감을 제공합니다.

#### ① 방어 성공 배당 산정 공식
피침공 방어 성공(`isVictory: true`) 시, 침공자의 부대 파편 및 포상금 개념으로 아래 공식에 따라 방어 배당을 산정해 `InvasionDefenseLog`에 적립합니다.

$$\text{배당 기본치} = (\text{골드 } 8,000 + \text{에테르 } 250 + \text{공허 파편 } 3) \times \text{전투력 보정} \times \text{승리 유형 보정} \times \text{연구 계수}$$

- **전투력 보정**: `clamp(공격자 CP / 내 방어 CP, 0.5, 1.5)` (비슷하거나 더 강한 적을 막아낼수록 최대 1.5배 보상)
- **승리 유형 보정**:
  - `7라운드 타임아웃 완방`: `× 1.0`
  - `침입자 3인 전원 격파 완승`: **`× 1.35`** (공격·유틸 타워로 공격대를 직접 전멸시킬 동기 부여)
- **연구 계수**: `1.0 + (totalTowerLv / 45) * 0.5` (만렙 45 달성 시 배당 **1.5배**)
- **현상수배 보너스**: 침공자가 악명 Lv.3 이상이었다면 현상금의 **50%**를 방어 성공 축하금으로 추가 지급.

#### ② 어뷰징 방지 & 저트래픽 보완 장치
- **일일·대상 캡**: 방어 배당 수령은 **1일 최대 5회**, 동일 공격자로부터는 **24시간당 1회**만 인정됩니다.
- **주기적 NPC 방어 웨이브(선택 확장)**: 실제 유저 침공이 드문 시간대에는 하루 1회(또는 12시간마다) `[⚠️ 차원 약탈단 강습]` 이벤트가 발생해 내 현재 `DefenseDeck`과 `TacticalTower` 세팅으로 자동 방어 시뮬레이션을 치르고 방어 로그 및 배당(50% 규모)을 획득할 수 있게 하여, **유저 트래픽이 적어도 방어 세팅의 보람을 100% 체감**하게 합니다.
- **수령 UX**: [InvasionView.tsx](file:///i:/workshop/newProjectVive/src/screens/InvasionView.tsx#L604-L665) `방어기록` 탭의 승리 로그 우측에 `[🎁 배당 수령]` 버튼을 배치하고, 미수령 배당이 있으면 `방어기록` 탭 버튼에 빨간 알림 점을 표시합니다.

### 4.3 내 수비 진형 모의 공략 (Test My Defense) & 전장 텔레메트리

방어 세팅을 변경한 뒤 남이 쳐들어오길 막연히 기다리지 않고, **즉시 내 공성 덱(또는 커스텀 테스트 덱)으로 내 영지를 공격해 보며 검증**하는 기능입니다.

#### ① 아키텍처 (기존 `InvasionBattleScreen.tsx` 100% 재사용)
- [DefenseSettingsView.tsx](file:///i:/workshop/newProjectVive/src/components/DefenseSettingsView.tsx) 상단 바(`[⚡ 자동 셋팅]` 옆)에 **`[🧪 내 수비 모의 공략]`** 버튼을 추가합니다.
- 클릭 시 `gm.buildSelfDefenseSimulationTarget()` 헬퍼가 내 현재 `getDefenseDeck()`, `getTacticalTower()`, `leftTurretMode`/`rightTurretMode`, `barrierModule`, `getFortressStats()`를 그대로 `InvasionTarget` 객체로 직렬화하여 `InvasionBattleScreen`을 **`isSimulation={true}`** 모드로 실행합니다.
- 시뮬레이션 중에는 자원 약탈(`executeInvasionPlunder`), 평화 보호막 상태 변경, 악명, 퀘스트 카운트가 일체 발생하지 않으며, 테스트 편의를 위해 **전투 속도 `4x` 또는 `[즉시 결과 스킵]`** 옵션을 추가 제공합니다.

#### ② 모의 방어전 전용 [전술 진단 리포트 모달] & 방어 로그 텔레메트리
모의 공략 종료 시 단순 승패가 아닌 **정량적 방어 진단 리포트**를 출력합니다.

1. **생존 타임라인**: 라운드 1~7 기준 성벽 잔여 HP 추이(`R1: 100% → R3: 64% → R5: 28% → R7: 19%`), 좌/우 포탑 파괴 라운드(`좌측 R4 파괴 / 우측 7R 생존`)
2. **기믹 발동 통계 (Telemetry)**:
   - 타워 상태이상 적중/저항 비율 (`화상 3회 / 저항 1회`, `기절 2회`, `결빙 1회`)
   - **계통 마스터리 & 교차 시너지 발동 횟수** (`열충격 2회 발동 → 1,120 고정 피해`, `비상 결계 1회 발동`)
   - **성벽 코어 모듈 기여도** (`가시 반사 코어 누적 반사 피해 2,340` / `나노 매트릭스 누적 수복 1,420`)
   - 수비 MVP 거점 하이라이트 (가장 높은 피해량 또는 수복량을 기록한 슬롯)
3. **자동 개선 힌트 엔진 (Rule-Based Diagnosis)**:
   - *Case A*: 3라운드 이전에 성벽이 파괴됨 → `"💡 초반 화력에 취약합니다. 성벽 모듈을 [에테르 과충전 코어]로 교체하거나 [방어 1차: 나노 결계] 연구를 권장합니다."`
   - *Case B*: 좌측 포탑이 2라운드 내 조기 파괴됨 → `"💡 전열 포탑이 너무 빨리 무너집니다. [난공불락의 성역(방어 Lv.15)] 목표 육성 또는 포탑 사수 방어/HP 보강을 권장합니다."`
   - *Case C*: 상태이상 저항률이 45% 이상임 → `"💡 침입자의 행운 저항이 높습니다. [유틸 3차: 행운 저주] 및 [면역 붕괴(공3×유3)] 시너지를 활성화하세요."`

실제 피침공 로그(`InvasionDefenseLog`)에도 위 항목 중 핵심 요약치(`roundsSurvived`, `barrierRemainingPct`, `leftTurretAlive`, `rightTurretAlive`, `synergyProcs`, `moduleEffectTotal`)를 경량 `telemetry` 객체로 저장해 `방어기록` 카드 하단에 1줄 배지로 노출합니다.

---

## 5. 통합 전투 시퀀스, 데이터 스키마 및 단계별 구현 로드맵

### 5.1 4대 핵심 축 통합 전투 시퀀스 (`InvasionBattleScreen.tsx`)

```mermaid
sequenceDiagram
    participant Init as "전투 개시(Init)"
    participant P as "공성 결사대(3+1)"
    participant B as "성벽 + 코어모듈"
    participant T as "좌/우 포탑(모드+마스터리)"
    participant Syn as "교차 시너지 판정"

    Init->>B: "전술타워 Lv.40+ 삼위일체 배지/방어Lv.15 초기실드 전개"
    Init->>P: "유틸 1차(SPD감소)·3차(LUCK감소) & 위상은폐 1R 회피 적용"
    loop "Round 1 ~ 7 (턴 큐 순환)"
        alt "5라운드 진입 시 (유틸 Lv.15 보유)"
            T-->>P: "시간 왜곡 과부하 (MP 20% 소실 + 쿨타임 +1T)"
        end
        P->>B: "공격 시전 (유틸 2차 MP할증 적용)"
        B-->>P: "가시반사(모듈) / 에테르환류(방1×유2) / 비상결계(방Lv.10)"
        T->>P: "leftTurretMode / rightTurretMode 기반 AI 행동"
        opt "공격 Lv.10 보유 & 3턴 주기"
            T->>P: "이중 화력 시퀀스 추가 포격"
        end
        T->>Syn: "화상/결빙/맹독 상태이상 판정 (유3×공3 면역붕괴 체크)"
        Syn-->>P: "화상+결빙 동시 적중 시 열충격 고정 피해 폭발"
        opt "피버 게이지 5칸 만충"
            P->>B: "공성 오퍼레이터 8대 tacticalType 분기 발동 (유틸Lv.10 억제 체크)"
            T->>P: "수성 오퍼레이터 8대 tacticalType 분기 발동"
        end
    end
    Note over B,P: "종료 시 텔레메트리 정산 -> 모의전 진단 리포트 or 실전 악명/방어배당 기록"
```

### 5.2 [src/types/game.ts](file:///i:/workshop/newProjectVive/src/types/game.ts) 확장 TypeScript 스키마 (초안)

기존 세이브 파일과의 100% 하위 호환을 위해 모든 신규 필드는 Optional(`?`)로 추가하고 `GameManager` getter에서 기본값을 안전하게 초기화합니다.

```typescript
export type BarrierModuleId =
  | 'thorn_reflect'
  | 'aether_overcharge'
  | 'phase_cloak'
  | 'nano_matrix'
  | 'overload_nova';

export interface BarrierModuleProgress {
  unlocked: boolean;
  level: 1 | 2 | 3;
}

export interface DefenseDeck {
  barrierHeroId?: string;
  leftTurretHeroId?: string;
  rightTurretHeroId?: string;
  operatorHeroId: string;
  mainHeroIds?: string[];
  leftTurretMode?: 'focus_bombard' | 'slow_field' | 'balanced';
  rightTurretMode?: 'barrier_regen' | 'sanctuary_heal' | 'fortress_guard';
  barrierModuleId?: BarrierModuleId | null; // 🔮 신규: 장착 성벽 코어 모듈
}

export interface InvasionBattleTelemetry {
  roundsSurvived: number;          // 버틴 라운드 (1~7)
  endReason: 'barrier_broken' | 'timeout_defense' | 'squad_wiped' | 'turret_draw';
  barrierRemainingPct: number;     // 종료 시 성벽 잔여 내구도 %
  leftTurretDestroyedRound?: number;
  rightTurretDestroyedRound?: number;
  synergyProcs: Record<string, number>; // 마스터리/교차시너지 발동 횟수
  moduleContribution: number;      // 성벽 모듈 누적 피해/수복/방어량
  mvpSlot: 'barrier' | 'left_turret' | 'right_turret' | 'operator';
}

export interface InvasionDefenseDividend {
  gold: number;
  ether: number;
  void_shard?: number;
  arenaCoins?: number;
  claimed: boolean;
}

export interface InvasionDefenseLog {
  id: string;
  attackerName: string;
  attackerUid?: string;
  timestamp: number;
  isVictory: boolean;
  plunderedResource?: { type: ResourceType; amount: number; name: string; icon: string };
  canRevenge: boolean;
  revenged: boolean;
  targetSquadSnapshot?: Mercenary[];
  telemetry?: InvasionBattleTelemetry;   // 📊 신규: 방어 텔레메트리
  dividend?: InvasionDefenseDividend;    // 💰 신규: 방어 성공 배당
}

export interface InvasionNotorietyState {
  level: 0 | 1 | 2 | 3 | 4 | 5;
  consecutiveWins: number;
  lastWinAt: number;
  bountyClaimedCount: number;
}

export interface InvasionState {
  // ...기존 필드 유지
  barrierModules?: Partial<Record<BarrierModuleId, BarrierModuleProgress>>;
  notoriety?: InvasionNotorietyState;
  dailyDividendClaims?: { dateKey: string; count: number };
}
```

### 5.3 3단계 구현 로드맵 & 밸런스 검증 KPI

| 단계 | 구현 범위 (우선순위 순) | 핵심 변경 파일 | 검증 지표 (Target KPI) |
|---|---|---|---|
| **Phase 1: 내실화 & 시뮬레이션** (1주차) | ① `leftTurretMode` / `rightTurretMode` UI 토글 + `InvasionBattleScreen` AI 분기 완전 연동<br>② `siegeTactics.ts` 8대 `tacticalType` 피버 분기 구현<br>③ **`[내 수비 모의 공략]`** 무료 시뮬레이터 & 전술 진단 리포트 모달 | `DefenseSettingsView.tsx`<br>`InvasionBattleScreen.tsx`<br>`GameManager.ts`<br>`types/game.ts` | - 모의 방어전 1회 평균 소요 시간 `< 15초`<br>- 8대 전술 타입별 성벽 파괴/방어 승률 분산 확보 |
| **Phase 2: 연구 심화 & 모듈** (2~3주차) | ① 계통 마스터리(Lv.10 / Lv.15) 6종 + 교차 시너지 4종(`열충격`·`면역붕괴`·`에테르환류`·`삼위일체`)<br>② **성벽 코어 모듈 5종** 제작/강화/장착 UI 및 정찰 은폐(`phase_cloak`) 구현 | `InvasionView.tsx`<br>`InvasionBattleScreen.tsx`<br>`DefenseSettingsView.tsx`<br>`GameManager.ts`<br>`translationDictionary.ts` | - 동전투력 기준 공성 승률 **55%~65%** 유지<br>- 평균 교전 길이 **4.8~6.2 라운드** (7R 극적 공방) |
| **Phase 3: 리스크-리워드 메타** (4주차) | ① **방어 성공 배당** 계산식·일일 캡·`방어기록` 수령 UX + 주기적 NPC 방어 웨이브<br>② **악명(Lv.1~5) & 현상수배** 노출·보상 풀·보호막 감쇠 로직 | `GameManager.ts`<br>`InvasionView.tsx`<br>`FirebaseService.ts`<br>`types/game.ts` | - 타워 만렙 투자 대비 방어 배당 ROI 체감 확보<br>- 평화 보호막 OFF 유저 비율 상승 및 복수전 참여율 증가 |

---

## 6. 결론 요약

이번 4대 핵심 축 고도화는 새로운 화면을 무리하게 늘리기보다, **이미 코드베이스에 존재하는 구조(`leftTurretMode`/`rightTurretMode`, 48종 `SIEGE_TACTICS_REGISTRY`, `InvasionDefenseLog`, 3×3 전술 타워 연구)**를 유기적으로 맞물리게 설계한 것이 특징입니다.
1. **마스터리 & 교차 시너지**로 연구 투자의 끝을 명확히 만들고,
2. **포탑 모드 + 8대 전술 + 성벽 모듈**로 "내 영지만의 방어 퍼즐"을 조립하는 재미를 부여하며,
3. **모의 방어전 + 방어 배당 + 악명/현상금**으로 공격과 수비 모두가 보상을 얻고 긴장감을 느끼는 선순환 엔드 컨텐츠로 완성할 수 있습니다.
