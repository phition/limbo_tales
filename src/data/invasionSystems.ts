import {
  BarrierModuleId,
  GameResources,
  LeftTurretMode,
  RightTurretMode,
  TacticalTowerBranch,
  TacticalTowerState,
} from '../types/game';

// ─────────────────────────────────────────────────────────────────────────────
// 1. 핵심 축 ①: 계통 마스터리(Lv.10 / Lv.15) 및 교차 연구 시너지 정의
// ─────────────────────────────────────────────────────────────────────────────

export interface BranchMasteryDef {
  id: string;
  branch: TacticalTowerBranch;
  threshold: 10 | 15;
  name: string;
  icon: string;
  accentColor: string;
  effect: string;
  counterHint: string;
}

export const BRANCH_MASTERY_DEFS: BranchMasteryDef[] = [
  {
    id: 'attack_lv10',
    branch: 'attack',
    threshold: 10,
    name: '이중 화력 시퀀스',
    icon: '💥',
    accentColor: '#ff416c',
    effect: '좌측 화력 포탑이 3턴 주기로 추가 추적 포격 1회 발사 (기본 위력 65%, 화상/맹독 판정 적용)',
    counterHint: '전열 좌측 포탑 우선 파괴 또는 EMP 기절',
  },
  {
    id: 'attack_lv15',
    branch: 'attack',
    threshold: 15,
    name: '초열 임계 포화',
    icon: '🔥',
    accentColor: '#ff416c',
    effect: '화상/맹독 상태인 침입자 포격 시 방어력 25% 추가 무시 + 보유 DoT 1종당 포격 피해 +15% (최대 +30%)',
    counterHint: '디버프 정화(sustain 전술) 또는 행운 저항 세팅',
  },
  {
    id: 'defense_lv10',
    branch: 'defense',
    threshold: 10,
    name: '비상 결계 프로토콜',
    icon: '🛡️',
    accentColor: '#c8aa6e',
    effect: '차원 보호막 내구도가 최초 35% 이하 도달 시 최대 HP 15% 긴급 복원 + 2턴간 방어력 +25% (전투당 1회)',
    counterHint: '방어 무시 돌파(breach) 또는 일격 폭딜',
  },
  {
    id: 'defense_lv15',
    branch: 'defense',
    threshold: 15,
    name: '난공불락의 성역',
    icon: '🏰',
    accentColor: '#c8aa6e',
    effect: '개전 시 좌/우 포탑에 최대 HP 20% 초기 방벽 전개 + 성벽 수복 시 수복량 30%만큼 포탑 동시 방벽 부여',
    counterHint: '전열 특화 스킬 및 광역 타격으로 실드 조기 제거',
  },
  {
    id: 'utility_lv10',
    branch: 'utility',
    threshold: 10,
    name: '차원 모멘텀 억제',
    icon: '⏳',
    accentColor: '#ffd54f',
    effect: '침입자가 공성 피버 배지 획득 시 25% 확률로 적립 무효화 (연속 발동 방지)',
    counterHint: '기본기/평타 중심의 정공법 공성 덱 편성',
  },
  {
    id: 'utility_lv15',
    branch: 'utility',
    threshold: 15,
    name: '시간 왜곡 과부하',
    icon: '🌀',
    accentColor: '#ffd54f',
    effect: '5라운드 진입 시 침입자 전원 현재 MP 20% 소실 + 보유 스킬 쿨타임 +1턴 강제 연장 (1회)',
    counterHint: '4라운드 이내 조기 돌파 덱 또는 MP 의존도 낮은 편성',
  },
];

export type CrossSynergyId =
  | 'thermal_shock'
  | 'immune_collapse'
  | 'ether_reflux'
  | 'ark_trinity';

export interface CrossSynergyDef {
  id: CrossSynergyId;
  name: string;
  icon: string;
  accentColor: string;
  requirementLabel: string;
  stage1Desc: string;
  stage2Desc: string;
}

export const CROSS_SYNERGY_DEFS: CrossSynergyDef[] = [
  {
    id: 'thermal_shock',
    name: '열충격 폭발',
    icon: '🔥❄️',
    accentColor: '#ff7043',
    requirementLabel: '공격 2차(화상) + 방어 3차(결빙) 각 Lv.3 / Lv.5',
    stage1Desc: '1단계(각 Lv.3+): 화상+결빙 동시 적용 시 대상 현재 HP 8% 고정 피해 (최대 600)',
    stage2Desc: '2단계(각 Lv.5): 현재 HP 12% 고정 피해 (최대 950) + 공/방 버프 1개 해제',
  },
  {
    id: 'immune_collapse',
    name: '면역 붕괴',
    icon: '☠️🌫️',
    accentColor: '#ab47bc',
    requirementLabel: '공격 3차(맹독) + 유틸 3차(행운저주) 각 Lv.3 / Lv.5',
    stage1Desc: '1단계(각 Lv.3+): 침입자의 행운 기반 상태이상 저항 상한 50% ➔ 38%로 하향',
    stage2Desc: '2단계(각 Lv.5): 저항 상한 25%로 하향 + 맹독 상태 침입자 치유/회복량 -30%',
  },
  {
    id: 'ether_reflux',
    name: '에테르 환류 순환',
    icon: '💚🔮',
    accentColor: '#26c6da',
    requirementLabel: '방어 1차(결계복원) + 유틸 2차(마나교란) 각 Lv.3 / Lv.5',
    stage1Desc: '1단계(각 Lv.3+): 침입자 스킬 시전 시 소모 MP의 150%만큼 성벽 HP 재생 (회당 최대 250)',
    stage2Desc: '2단계(각 Lv.5): 소모 MP의 250% 재생 (회당 최대 450) + 우측 포탑 MP +10 회복',
  },
  {
    id: 'ark_trinity',
    name: '방주 삼위일체',
    icon: '🌟',
    accentColor: '#ffd54f',
    requirementLabel: '방어 전술 타워 총합 Lv.40 / Lv.45',
    stage1Desc: '1단계(총 Lv.40+): 성벽 수호자·좌/우 포탑 SPD +15%, 타워 화력/수복량 +10%',
    stage2Desc: '2단계(총 Lv.45): 1단계 효과 + 전투 개시 시 DEFENSE FEVER 배지 2개 선적립',
  },
];

export interface SynergyBadge {
  id: string;
  icon: string;
  label: string;
  color: string;
  desc: string;
}

export interface ActiveTowerSynergyReport {
  attackSum: number;
  defenseSum: number;
  utilitySum: number;
  totalLv: number;
  attackLv10: boolean;
  attackLv15: boolean;
  defenseLv10: boolean;
  defenseLv15: boolean;
  utilityLv10: boolean;
  utilityLv15: boolean;
  thermalShockStage: 0 | 1 | 2;
  immuneCollapseStage: 0 | 1 | 2;
  etherRefluxStage: 0 | 1 | 2;
  arkTrinityStage: 0 | 1 | 2;
  badges: SynergyBadge[];
}

/** 방어 전술 타워 상태를 바탕으로 계통 마스터리 및 교차 시너지 활성 상태를 계산 */
export function evaluateTowerSynergies(tower?: TacticalTowerState): ActiveTowerSynergyReport {
  const atk = tower?.attack || { tier1: 0, tier2: 0, tier3: 0 };
  const def = tower?.defense || { tier1: 0, tier2: 0, tier3: 0 };
  const util = tower?.utility || { tier1: 0, tier2: 0, tier3: 0 };

  const attackSum = (atk.tier1 || 0) + (atk.tier2 || 0) + (atk.tier3 || 0);
  const defenseSum = (def.tier1 || 0) + (def.tier2 || 0) + (def.tier3 || 0);
  const utilitySum = (util.tier1 || 0) + (util.tier2 || 0) + (util.tier3 || 0);
  const totalLv = attackSum + defenseSum + utilitySum;

  const attackLv10 = attackSum >= 10;
  const attackLv15 = attackSum >= 15;
  const defenseLv10 = defenseSum >= 10;
  const defenseLv15 = defenseSum >= 15;
  const utilityLv10 = utilitySum >= 10;
  const utilityLv15 = utilitySum >= 15;

  const thermalShockStage: 0 | 1 | 2 =
    (atk.tier2 || 0) >= 5 && (def.tier3 || 0) >= 5
      ? 2
      : (atk.tier2 || 0) >= 3 && (def.tier3 || 0) >= 3
      ? 1
      : 0;

  const immuneCollapseStage: 0 | 1 | 2 =
    (atk.tier3 || 0) >= 5 && (util.tier3 || 0) >= 5
      ? 2
      : (atk.tier3 || 0) >= 3 && (util.tier3 || 0) >= 3
      ? 1
      : 0;

  const etherRefluxStage: 0 | 1 | 2 =
    (def.tier1 || 0) >= 5 && (util.tier2 || 0) >= 5
      ? 2
      : (def.tier1 || 0) >= 3 && (util.tier2 || 0) >= 3
      ? 1
      : 0;

  const arkTrinityStage: 0 | 1 | 2 = totalLv >= 45 ? 2 : totalLv >= 40 ? 1 : 0;

  const badges: SynergyBadge[] = [];
  if (attackLv15) {
    badges.push({ id: 'attack_lv15', icon: '🔥', label: '초열 임계(공15)', color: '#ff416c', desc: BRANCH_MASTERY_DEFS[1].effect });
  } else if (attackLv10) {
    badges.push({ id: 'attack_lv10', icon: '💥', label: '이중 포격(공10)', color: '#ff416c', desc: BRANCH_MASTERY_DEFS[0].effect });
  }
  if (defenseLv15) {
    badges.push({ id: 'defense_lv15', icon: '🏰', label: '성역 방벽(방15)', color: '#c8aa6e', desc: BRANCH_MASTERY_DEFS[3].effect });
  } else if (defenseLv10) {
    badges.push({ id: 'defense_lv10', icon: '🛡️', label: '비상 결계(방10)', color: '#c8aa6e', desc: BRANCH_MASTERY_DEFS[2].effect });
  }
  if (utilityLv15) {
    badges.push({ id: 'utility_lv15', icon: '🌀', label: '시간 과부하(유15)', color: '#ffd54f', desc: BRANCH_MASTERY_DEFS[5].effect });
  } else if (utilityLv10) {
    badges.push({ id: 'utility_lv10', icon: '⏳', label: '피버 억제(유10)', color: '#ffd54f', desc: BRANCH_MASTERY_DEFS[4].effect });
  }

  if (thermalShockStage > 0) {
    badges.push({
      id: 'thermal_shock',
      icon: '🔥❄️',
      label: `열충격 ${thermalShockStage === 2 ? 'II' : 'I'}`,
      color: '#ff7043',
      desc: thermalShockStage === 2 ? CROSS_SYNERGY_DEFS[0].stage2Desc : CROSS_SYNERGY_DEFS[0].stage1Desc,
    });
  }
  if (immuneCollapseStage > 0) {
    badges.push({
      id: 'immune_collapse',
      icon: '☠️🌫️',
      label: `면역붕괴 ${immuneCollapseStage === 2 ? 'II' : 'I'}`,
      color: '#ab47bc',
      desc: immuneCollapseStage === 2 ? CROSS_SYNERGY_DEFS[1].stage2Desc : CROSS_SYNERGY_DEFS[1].stage1Desc,
    });
  }
  if (etherRefluxStage > 0) {
    badges.push({
      id: 'ether_reflux',
      icon: '💚🔮',
      label: `에테르환류 ${etherRefluxStage === 2 ? 'II' : 'I'}`,
      color: '#26c6da',
      desc: etherRefluxStage === 2 ? CROSS_SYNERGY_DEFS[2].stage2Desc : CROSS_SYNERGY_DEFS[2].stage1Desc,
    });
  }
  if (arkTrinityStage > 0) {
    badges.push({
      id: 'ark_trinity',
      icon: '🌟',
      label: `삼위일체 ${arkTrinityStage === 2 ? 'II' : 'I'}`,
      color: '#ffd54f',
      desc: arkTrinityStage === 2 ? CROSS_SYNERGY_DEFS[3].stage2Desc : CROSS_SYNERGY_DEFS[3].stage1Desc,
    });
  }

  return {
    attackSum,
    defenseSum,
    utilitySum,
    totalLv,
    attackLv10,
    attackLv15,
    defenseLv10,
    defenseLv15,
    utilityLv10,
    utilityLv15,
    thermalShockStage,
    immuneCollapseStage,
    etherRefluxStage,
    arkTrinityStage,
    badges,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. 핵심 축 ②: 좌/우 포탑 작전 모드 메타데이터
// ─────────────────────────────────────────────────────────────────────────────

export interface TurretModeMeta<T extends string> {
  id: T;
  name: string;
  shortLabel: string;
  icon: string;
  accentColor: string;
  desc: string;
  bonusText: string;
}

export const LEFT_TURRET_MODES: Record<LeftTurretMode, TurretModeMeta<LeftTurretMode>> = {
  focus_bombard: {
    id: 'focus_bombard',
    name: '타겟 집중 사격',
    shortLabel: '집중 사격',
    icon: '🎯',
    accentColor: '#ff5252',
    desc: '생명력 비율이 가장 낮은 침입자 1인을 끝까지 일점사하여 조기 격파를 노립니다.',
    bonusText: '단일 계수 1.55배 · 화상/맹독 부여 확률 +10%p',
  },
  slow_field: {
    id: 'slow_field',
    name: '감속 억제탄',
    shortLabel: '감속 억제탄',
    icon: '❄️',
    accentColor: '#40c4ff',
    desc: '침입자 3인 전원에게 광역 포격을 가하며 전술 감속탄을 살포합니다.',
    bonusText: '광역 계수 0.78배 · 피격 전원 1턴간 SPD -15% 추가 감속',
  },
  balanced: {
    id: 'balanced',
    name: '균형 전술 AI',
    shortLabel: '균형 전술',
    icon: '⚖️',
    accentColor: '#ffd54f',
    desc: 'HP 40% 이하 빈사 적이 있으면 집중 사격으로 처치하고, 그 외에는 광역 포격을 수행합니다.',
    bonusText: '상황 전환 시 해당 턴 포탑 치명타율 +15%p',
  },
};

export const RIGHT_TURRET_MODES: Record<RightTurretMode, TurretModeMeta<RightTurretMode>> = {
  barrier_regen: {
    id: 'barrier_regen',
    name: '성벽·포탑 긴급 수복',
    shortLabel: '긴급 수복',
    icon: '🔧',
    accentColor: '#38ef7d',
    desc: '성벽(HP<90%) 또는 좌측 포탑(HP<80%) 손상 시 최우선으로 수복하고 나노 코팅을 입힙니다.',
    bonusText: '수복량 +15% · 수복 시 성벽 받는 피해 -10% (1턴)',
  },
  sanctuary_heal: {
    id: 'sanctuary_heal',
    name: '결계 방어막 및 정화',
    shortLabel: '결계 정화',
    icon: '🛡️',
    accentColor: '#c8aa6e',
    desc: '성벽이 위급할 때만 수복하고, 평시에는 결계 방어력을 대폭 높이며 거점 디버프를 정화합니다.',
    bonusText: '결계 방어력 상승량 +35% · 거점 디버프 1개 정화',
  },
  fortress_guard: {
    id: 'fortress_guard',
    name: 'EMP 교란 및 CC 특화',
    shortLabel: 'EMP 교란',
    icon: '⚡',
    accentColor: '#b388ff',
    desc: '성벽 수복을 최소화(HP<40%)하고 공격적 EMP/기만 사격과 기절/결빙 유발에 집중합니다.',
    bonusText: '기절/결빙 부여 확률 +12%p · 피격 적 공격력 -15% (1턴)',
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// 3. 핵심 축 ③: 성벽 코어 모듈 5종 정의
// ─────────────────────────────────────────────────────────────────────────────

export interface BarrierModuleDefinition {
  id: BarrierModuleId;
  name: string;
  icon: string;
  accentColor: string;
  summary: string;
  tradeOff: string;
  effectByLevel: Record<1 | 2 | 3, string>;
}

export const BARRIER_MODULES: Record<BarrierModuleId, BarrierModuleDefinition> = {
  thorn_reflect: {
    id: 'thorn_reflect',
    name: '가시 반사 코어',
    icon: '🌵',
    accentColor: '#ff7043',
    summary: '침입자가 성벽을 직접 타격할 때마다 입힌 피해의 일정 비율을 즉시 반사합니다.',
    tradeOff: '트레이드오프: 성벽 기본 방어력 -10%',
    effectByLevel: {
      1: '성벽 피격 시 입힌 피해의 10% 반사 (성벽 DEF -10%)',
      2: '성벽 피격 시 입힌 피해의 14% 반사 (성벽 DEF -10%)',
      3: '성벽 피격 시 입힌 피해의 18% 반사 (성벽 DEF -10%)',
    },
  },
  aether_overcharge: {
    id: 'aether_overcharge',
    name: '에테르 과충전 코어',
    icon: '🔋',
    accentColor: '#42a5f5',
    summary: '전투 초반 1~3라운드 동안 성벽이 받는 모든 피해를 대폭 경감해 속공 돌파를 차단합니다.',
    tradeOff: '트레이드오프: 4라운드 진입 시 에너지 고갈로 성벽 방어력 하락',
    effectByLevel: {
      1: '1~3R 성벽 받는 피해 -20% (4R 이후 성벽 DEF -15%)',
      2: '1~3R 성벽 받는 피해 -25% (4R 이후 성벽 DEF -15%)',
      3: '1~3R 성벽 받는 피해 -30% (4R 이후 성벽 DEF -12%)',
    },
  },
  phase_cloak: {
    id: 'phase_cloak',
    name: '위상 은폐막',
    icon: '🕶️',
    accentColor: '#ce93d8',
    summary: '정찰 시 타워 연구·모드·오퍼레이터 전술을 ???로 은폐하고 초반 성벽 회피 확률을 부여합니다.',
    tradeOff: '트레이드오프: 추가 내구도/반사 효과 없음 (스캔 시 정찰 해독 가능)',
    effectByLevel: {
      1: '정찰 정보 은폐 + 1라운드 성벽 회피 15%',
      2: '정찰 정보 은폐 + 1라운드 성벽 회피 22%',
      3: '정찰 정보 은폐 + 1~2라운드 성벽 회피 22%',
    },
  },
  nano_matrix: {
    id: 'nano_matrix',
    name: '자가수복 나노 매트릭스',
    icon: '🧬',
    accentColor: '#38ef7d',
    summary: '매 라운드 종료 시 포탑·수호자 생존 여부와 무관하게 성벽 최대 HP를 자가 수복합니다.',
    tradeOff: '트레이드오프: 좌/우 포탑 모두 파괴 시 수복 효율 50%로 감소',
    effectByLevel: {
      1: '라운드 종료 시 성벽 최대 HP 3.5% 자가 수복',
      2: '라운드 종료 시 성벽 최대 HP 4.8% 자가 수복',
      3: '라운드 종료 시 성벽 최대 HP 6.0% 자가 수복',
    },
  },
  overload_nova: {
    id: 'overload_nova',
    name: '과부하 자폭 역장',
    icon: '💥',
    accentColor: '#ff416c',
    summary: '성벽 HP 50% 이하 및 파괴(0 HP) 직전 침입자 전원에게 강력한 광역 역장 폭발을 가합니다.',
    tradeOff: '트레이드오프: 성벽이 50% 이상으로 유지되면 미발동 (동반 전멸 역전용)',
    effectByLevel: {
      1: '50% 이하 & 0 HP 시 적 전원에게 성벽 MaxHP 7% 폭발 (최대 450)',
      2: '50% 이하 & 0 HP 시 적 전원에게 성벽 MaxHP 9% 폭발 (최대 650)',
      3: '50% 이하 & 0 HP 시 적 전원에게 성벽 MaxHP 11% 폭발 (최대 850) + ATK -20%(2T)',
    },
  },
};

export const BARRIER_MODULE_LIST: BarrierModuleDefinition[] = Object.values(BARRIER_MODULES);

/** 성벽 코어 모듈 제작(Lv.0->1) 및 오버클럭 강화(Lv.1->2, Lv.2->3) 비용 산출 */
export function getBarrierModuleCost(id: BarrierModuleId, currentLv: number): Partial<GameResources> {
  if (currentLv >= 3) return {};

  if (id === 'thorn_reflect') {
    if (currentLv === 0) return { gold: 12000, iron: 600, leather: 30, crystal: 3 };
    if (currentLv === 1) return { gold: 28000, iron: 1400, leather: 70, crystal: 8, void_shard: 4 };
    return { gold: 60000, iron: 3000, leather: 140, crystal: 18, void_shard: 10 };
  }
  if (id === 'aether_overcharge') {
    if (currentLv === 0) return { gold: 12000, ether: 300, stone: 600, crystal: 3 };
    if (currentLv === 1) return { gold: 28000, ether: 750, stone: 1400, crystal: 8, void_shard: 4 };
    return { gold: 60000, ether: 1600, stone: 3000, crystal: 18, void_shard: 10 };
  }
  if (id === 'phase_cloak') {
    if (currentLv === 0) return { gold: 12000, silk: 35, ether: 250, void_shard: 2 };
    if (currentLv === 1) return { gold: 28000, silk: 80, ether: 650, void_shard: 6, crystal: 6 };
    return { gold: 60000, silk: 160, ether: 1400, void_shard: 14, crystal: 15 };
  }
  if (id === 'nano_matrix') {
    if (currentLv === 0) return { gold: 12000, herb: 40, wood: 600, ether: 250 };
    if (currentLv === 1) return { gold: 28000, herb: 90, wood: 1400, ether: 650, crystal: 6 };
    return { gold: 60000, herb: 180, wood: 3000, ether: 1400, crystal: 15, void_shard: 8 };
  }
  // overload_nova
  if (currentLv === 0) return { gold: 12000, coal: 40, bone: 30, crystal: 3 };
  if (currentLv === 1) return { gold: 28000, coal: 90, bone: 70, crystal: 8, void_shard: 5 };
  return { gold: 60000, coal: 180, bone: 140, crystal: 18, void_shard: 12 };
}
