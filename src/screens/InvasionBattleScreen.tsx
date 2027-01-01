import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useGameManager } from '../hooks/useGameManager';
import {
  InvasionTarget,
  Skill,
  StatusEffect,
  ResourceType,
  Mercenary,
  CharacterClassRole,
  EquippedBarrierModule,
  LeftTurretMode,
  RightTurretMode,
} from '../types/game';
import { CHARACTER_CLASSES } from '../data/classes';
import { SoundManager } from '../managers/SoundManager';
import { BattleVFXOverlay, VFXEvent, VFXType } from '../components/BattleVFXOverlay';
import { CustomAssetService } from '../services/CustomAssetService';
import { FeverBadgeType } from '../types/fever';
import { FeverGaugeBar } from '../components/FeverGaugeBar';
import { CombatMeterTable, CombatantMetrics } from '../components/CombatMeterTable';
import { getSkillMagicSchool, getEffectivePositionBonus } from '../utils/skillComboUtils';
import { resolveSiegeTactic, SiegeTacticDefinition } from '../data/siegeTactics';
import { GameDataService } from '../services/GameDataService';
import {
  evaluateTowerSynergies,
  ActiveTowerSynergyReport,
  BARRIER_MODULES,
  LEFT_TURRET_MODES,
  RIGHT_TURRET_MODES,
} from '../data/invasionSystems';

const DEFAULT_CLASS_IMAGES: Record<string, string> = {
  aegis_valkyrie: 'assets/portraits/portrait_t2_valkyrie.png',
  paladin: 'assets/portraits/portrait_paladin_female.png',
  high_saintess: 'assets/portraits/portrait_t2_high_saintess.png',
  valhalla_blade: 'assets/portraits/portrait_t2_valhalla_blade.png',
  tactical_tower: 'assets/citadel_bonfire.jpg',
};

export const getHeroPortraitUrl = (heroOrClassId?: { id?: string; name?: string; classId?: string; gender?: 'male' | 'female'; portraitUrl?: string; portraitPromptKey?: string } | string) => {
  if (!heroOrClassId) return '';
  if (typeof heroOrClassId === 'object') {
    return CustomAssetService.getHeroPortrait(heroOrClassId);
  }
  return CustomAssetService.getInstance().getMercenaryOverride(heroOrClassId) || DEFAULT_CLASS_IMAGES[heroOrClassId] || CustomAssetService.getGenderPortrait(heroOrClassId, 'male') || '';
};

// 🛡️ 차원 영지 침공전 DR(피해 감소) 상수 K - 던전 10층 규격 연동 (K = 500, DEF 500일 때 50% 경감)
export const getInvasionDRConstant = (): number => {
  const baseDR = GameDataService.getInstance().getBalanceConfig().drConstant || 300;
  return Math.round(baseDR * (500 / 300)); // 던전 10층(6~10층 구간): K = 500
};

// 🛡️ 차원 영지 침공 방어력 스케일
const INVASION_DEF_SCALE = 0.50;
const MAX_SIEGE_ROUNDS = 7;

interface InvasionCombatant {
  id: string;
  name: string;
  classId: string;
  className: string;
  grade: string;
  level: number;
  position: 'front' | 'back';
  currentHp: number;
  maxHp: number;
  currentMp: number;
  maxMp: number;
  atk: number;
  def: number;
  spd: number;
  luck: number;
  skills: Skill[];
  isPlayer: boolean;
  cooldowns: Record<string, number>;
  statusEffects: InvasionStatusEffect[];
  icon: string;
  trait?: string;
  role?: CharacterClassRole;
}

export interface InvasionStatusEffect {
  id: string;
  name: string;
  type: 'buff' | 'debuff';
  icon: string;
  duration?: number;
  value?: number;
  defShred?: number;
  dmgTakenAmp?: number;
  dmgReduction?: number;
  healReduce?: number;
}

export function applyInvasionStatusEffect(
  target: { statusEffects: InvasionStatusEffect[]; luck?: number; name?: string },
  effect: InvasionStatusEffect,
  maxCapTurns = 5,
  options?: {
    skipResistCheck?: boolean;
    resistCap?: number;
    onResist?: (targetName: string, luck: number, effectName: string) => void;
  }
): { isNew: boolean; currentTurns: number; resisted?: boolean } {
  if (!Array.isArray(target.statusEffects)) {
    target.statusEffects = [];
  }

  // 🛡️ 상태이상/디버프 피격 시 피격자의 행운(Luck) 비례 완전 저항 판정 (기본 최대 50% 상한 - 면역 붕괴 시너지는 38%/25%로 하향)
  if (effect.type === 'debuff' && !options?.skipResistCheck) {
    const luck = Math.max(1, target.luck ?? 10);
    const maxCap = options?.resistCap ?? 50;
    const resistChance = Math.min(maxCap, luck * 0.35);
    if (Math.random() * 100 < resistChance) {
      if (options?.onResist) {
        options.onResist(target.name || '대상', luck, effect.name);
      }
      return { isNew: false, currentTurns: 0, resisted: true };
    }
  }

  const existing = target.statusEffects.find(se => se.id === effect.id);
  if (existing) {
    existing.duration = Math.min(maxCapTurns, (existing.duration || 1) + (effect.duration || 1));
    if (effect.value !== undefined) {
      existing.value = effect.type === 'debuff'
        ? Math.max(existing.value || 0, effect.value)
        : effect.value;
    }
    if (effect.defShred !== undefined) {
      existing.defShred = Math.max(existing.defShred || 0, effect.defShred);
    }
    if (effect.dmgTakenAmp !== undefined) {
      existing.dmgTakenAmp = Math.max(existing.dmgTakenAmp || 0, effect.dmgTakenAmp);
    }
    if (effect.dmgReduction !== undefined) {
      existing.dmgReduction = Math.max(existing.dmgReduction || 0, effect.dmgReduction);
    }
    if (effect.healReduce !== undefined) {
      existing.healReduce = Math.max(existing.healReduce || 0, effect.healReduce);
    }
    return { isNew: false, currentTurns: existing.duration, resisted: false };
  } else {
    target.statusEffects.push({ ...effect });
    return { isNew: true, currentTurns: effect.duration || 1, resisted: false };
  }
}

/** 결사대 영웅의 실제 방어력 (방어력 증폭·화상(defShred 포함)·결빙 반영) */
const getInvasionHeroDef = (hero: { def: number; statusEffects?: InvasionStatusEffect[] }): number => {
  const effects = hero.statusEffects || [];
  let def = hero.def;
  const buff = effects.find(e => e.id === 'buff_def');
  if (buff) def = Math.round(def * (1 + (buff.value || 0.30)));
  const burnEff = effects.find(e => e.id === 'burn');
  if (burnEff) def = Math.round(def * (1 - (burnEff.defShred ?? 0.5)));
  if (effects.some(e => e.id === 'freeze')) def = Math.round(def * 1.4);
  return def;
};

/** 결사대 영웅에게 피해를 적용. 에테르 방벽이 먼저 흡수하고 실제로 깎인 피해를 반환 */
const damageInvasionHero = (hero: { currentHp: number; statusEffects: InvasionStatusEffect[] }, dmg: number): number => {
  let left = dmg;
  const shield = (hero.statusEffects || []).find(e => e.id === 'shield');
  if (shield && (shield.value || 0) > 0) {
    const absorbed = Math.min(left, shield.value || 0);
    shield.value = (shield.value || 0) - absorbed;
    left -= absorbed;
    if (shield.value <= 0) hero.statusEffects = hero.statusEffects.filter(e => e !== shield);
  }
  hero.currentHp = Math.max(0, hero.currentHp - left);
  return left;
};

export const renderStatusBadges = (statusEffects: InvasionStatusEffect[] | undefined, isDestroyed = false) => {
  if (!statusEffects || statusEffects.length === 0 || isDestroyed) return null;
  return (
    <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar py-0.5 z-10">
      {statusEffects.map((st, sidx) => (
        <span
          key={sidx}
          className="text-[6.5px] px-1 py-0.2 rounded bg-black/85 border border-white/20 flex items-center gap-0.5 text-white shrink-0 font-mono shadow-sm"
          title={`${st.name} (${st.duration}턴)`}
        >
          <span>{st.icon}</span>
          <span className="text-[#ffd54f] font-bold">{st.duration}T</span>
        </span>
      ))}
    </div>
  );
};

interface SiegeTargetObject {
  id: 'dimensional_barrier' | 'turret_left' | 'turret_right';
  name: string;
  currentHp: number;
  maxHp: number;
  def: number;
  icon: string;
  type: 'barrier' | 'turret';
  side: 'left' | 'right' | 'center';
  position: 'front' | 'back';
  isDestroyed: boolean;
  description: string;
  statusEffects: InvasionStatusEffect[];
  luck?: number; // 🍀 상태이상 저항용 행운 수치
}

interface OperatorCardProps {
  hero: Mercenary | any | null;
  tactic: SiegeTacticDefinition;
  side: 'player' | 'enemy';
  isActing: boolean;
}

const OperatorCard: React.FC<OperatorCardProps> = ({
  hero,
  tactic,
  side,
  isActing,
}) => {
  const isPlayer = side === 'player';
  const customAssetService = CustomAssetService.getInstance();
  const classId = hero?.classId || '';
  const imageUrl = customAssetService.getMercenaryOverride(classId) || DEFAULT_CLASS_IMAGES[classId];
  const clsInfo = CHARACTER_CLASSES[classId];
  const clsName = clsInfo?.name || hero?.className || (isPlayer ? '공성 전술 오퍼레이터' : '수성 방어 오퍼레이터');

  const tacticSkillName = isPlayer ? tactic.siegeSkillName : tactic.defenseSkillName;
  const tacticSkillDesc = isPlayer ? tactic.siegeDesc : tactic.defenseDesc;
  const tacticIcon = isPlayer ? tactic.siegeIcon : tactic.defenseIcon;

  return (
    <div
      data-vfx-operator={side}
      data-vfx-target={isPlayer ? (hero?.id || 'player_operator') : (hero?.id || 'enemy_operator')}
      data-vfx-player={isPlayer ? (hero?.id || 'player_operator') : undefined}
      className={`w-full p-2 rounded-2xl border transition-all relative overflow-hidden shadow-lg ${
        isPlayer
          ? 'bg-gradient-to-r from-[#0d0f14]/95 via-[#12141a]/95 to-[#090a0d]/95 border-[#c8aa6e55] shadow-[#c8aa6e15]'
          : 'bg-gradient-to-r from-[#1c0c16]/95 via-[#270e1c]/95 to-[#140810]/95 border-[#ff416c55] shadow-[#ff416c15]'
      } ${isActing ? (isPlayer ? 'ring-2 ring-[#c8aa6e] animate-pulse' : 'ring-2 ring-[#ff416c] animate-pulse') : ''}`}
    >
      <div className="flex items-center gap-2.5">
        {/* 좌측: 오퍼레이터 대형 포트레이트 */}
        <div
          className={`relative w-12 h-12 sm:w-13 sm:h-13 rounded-xl overflow-hidden shrink-0 border-2 ${
            isPlayer
              ? 'border-[#c8aa6e] shadow-[0_0_10px_rgba(200, 170, 110,0.4)]'
              : 'border-[#ff416c] shadow-[0_0_10px_rgba(255,65,108,0.4)]'
          } bg-[#0c1222] flex items-center justify-center`}
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={hero?.name || 'Operator'}
              className="w-full h-full object-cover object-center"
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = 'none';
              }}
            />
          ) : (
            <span className="text-2xl">{tacticIcon || '📡'}</span>
          )}
          <span className="absolute bottom-0.5 right-0.5 text-[7.5px] font-mono font-black bg-black/85 px-1 py-0.2 rounded text-[#ffd54f] border border-[#ffd54f]/40 leading-none">
            Lv.{hero?.level || 1}
          </span>
          <span className={`absolute top-0.5 left-0.5 text-[6.5px] font-bold px-1 py-0.2 rounded leading-none ${isPlayer ? 'bg-[#c8aa6e]/80 text-black' : 'bg-[#ff416c]/80 text-white'}`}>
            {isPlayer ? '🎯 OPERATOR' : '🛡️ DEF-OP'}
          </span>
        </div>

        {/* 중앙: 오퍼레이터 이름, 성향, 전술 정보 */}
        <div className="min-w-0 flex-1 flex flex-col justify-between py-0.5">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`text-[8px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider shrink-0 ${
                  isPlayer
                    ? 'bg-[#c8aa6e25] text-[#c8aa6e] border border-[#c8aa6e66]'
                    : 'bg-[#ff416c25] text-[#ff80ab] border border-[#ff416c66]'
                }`}
              >
                {isPlayer ? '공성 전술 오퍼레이터' : '수성 방어 오퍼레이터'}
              </span>
              <span className="text-xs font-black text-white truncate">
                {hero?.name || (isPlayer ? '원정대 오퍼레이터' : '수비대 오퍼레이터')}
              </span>
              <span className="text-[8px] font-bold text-[#ffd54f] px-1 py-0.2 bg-[#ffd54f]/10 rounded border border-[#ffd54f]/30 shrink-0 font-mono">
                {tactic.trait}
              </span>
            </div>
            <span className="text-[9px] text-[#8b9bb4] shrink-0 font-mono">
              {clsName} ({tactic.name})
            </span>
          </div>

          {/* 전술 스킬 요약 패널 */}
          <div className="bg-black/40 rounded-lg px-2 py-0.5 border border-white/10 flex items-center justify-between gap-1.5 mt-1 text-[8.5px]">
            <div className="flex items-center gap-1 min-w-0 truncate">
              <span className="text-base shrink-0">{tacticIcon}</span>
              <span className="text-[#ffd54f] font-bold shrink-0">
                [{tacticSkillName}]:
              </span>
              <span className="text-[#cfd8e8] truncate text-[8px]">
                {tacticSkillDesc}
              </span>
            </div>
            <div className="shrink-0 flex items-center gap-1 pl-1.5 border-l border-white/10 font-mono text-[7px] text-[#c8aa6e]">
              계수 {isPlayer ? `${Math.round(tactic.siegePower * 100)}%` : `${Math.round(tactic.defensePower * 100)}%`}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface CombatLogItem {
  round: number;
  attacker: string;
  defender: string;
  damage: number;
  isCrit: boolean;
  skillName?: string;
  side: 'player' | 'enemy';
}

interface ClashData {
  attacker: InvasionCombatant | { name: string; icon: string; className: string; level: number; currentHp: number; maxHp: number; currentMp: number; maxMp: number; def: number; classId: string; position?: string };
  defender: InvasionCombatant | { name: string; icon: string; className: string; level: number; currentHp: number; maxHp: number; currentMp: number; maxMp: number; def: number; classId: string; position?: string };
  skill: Skill;
  damage: number;
  isCrit: boolean;
  isPlayerAttacking: boolean;
}

interface Props {
  target: InvasionTarget;
  targetResource?: ResourceType;
  onFinish: (isWin: boolean, plunderedAmount: number, rewardCoins: number) => void;
  onRetreat: () => void;
}

export const InvasionBattleScreen: React.FC<Props> = ({
  target,
  targetResource = 'gold',
  onFinish,
  onRetreat,
}) => {
  const { gm } = useGameManager();

  // 1. 공격측 (3인 결사대 + 1인 오퍼레이터)
  const [playerTeam, setPlayerTeam] = useState<InvasionCombatant[]>([]);
  const [playerOperator, setPlayerOperator] = useState<Mercenary | null>(null);
  const playerOperatorRef = useRef<Mercenary | null>(null);

  // 2. 수성측 결사대 (차원 보호막 결속, 좌/우 포탑 사수, 수성 오퍼레이터)
  const [oppTeam, setOppTeam] = useState<InvasionCombatant[]>([]);
  const [barrierHero, setBarrierHero] = useState<Mercenary | any | null>(null);
  const [leftTurretHero, setLeftTurretHero] = useState<Mercenary | any | null>(null);
  const [rightTurretHero, setRightTurretHero] = useState<Mercenary | any | null>(null);
  const [oppOperator, setOppOperator] = useState<any | null>(null);
  const oppOperatorRef = useRef<any | null>(null);
  const [oppTower, setOppTower] = useState<any>(null);
  const oppTowerRef = useRef<any>(null);
  const [oppSynergies, setOppSynergies] = useState<ActiveTowerSynergyReport>(() => evaluateTowerSynergies(undefined));
  const oppSynergiesRef = useRef<ActiveTowerSynergyReport>(evaluateTowerSynergies(undefined));
  const [oppBarrierModule, setOppBarrierModule] = useState<EquippedBarrierModule | null>(null);
  const oppBarrierModuleRef = useRef<EquippedBarrierModule | null>(null);
  const [leftTurretMode, setLeftTurretMode] = useState<LeftTurretMode>('balanced');
  const leftTurretModeRef = useRef<LeftTurretMode>('balanced');
  const [rightTurretMode, setRightTurretMode] = useState<RightTurretMode>('barrier_regen');
  const rightTurretModeRef = useRef<RightTurretMode>('barrier_regen');

  // 마스터리/모듈 전투당 1회·주기 제어용 refs
  const lastProcessedRoundRef = useRef<number>(1);
  const leftTurretTurnCountRef = useRef<number>(0);
  const emergencyProtocolUsedRef = useRef<boolean>(false);
  const overloadHalfUsedRef = useRef<boolean>(false);
  const overloadFinalUsedRef = useRef<boolean>(false);
  const overchargeDepletedRef = useRef<boolean>(false);
  const chronoOverloadUsedRef = useRef<boolean>(false);
  const lastFeverJammedRef = useRef<boolean>(false);

  const [barrierHeroBonus, setBarrierHeroBonus] = useState<{ hp: number; def: number }>({ hp: 0, def: 0 });

  // 3. 차원 보호막 및 좌/우 2개 전술 타워 (기본 HP: 보호막 2,500 / 타워 400)
  const [barrierState, setBarrierState] = useState<SiegeTargetObject>({
    id: 'dimensional_barrier',
    name: '차원 왜곡 보호막',
    currentHp: 2500,
    maxHp: 2500,
    def: 25,
    icon: '🛡️',
    type: 'barrier',
    side: 'center',
    position: 'back',
    isDestroyed: false,
    description: '수비대 전면을 가로지르는 절대 차원 역장',
    statusEffects: [],
    luck: 10,
  });
  const [turretLeft, setTurretLeft] = useState<SiegeTargetObject>({
    id: 'turret_left',
    name: '좌측 전술 포탑',
    currentHp: 400,
    maxHp: 400,
    def: 20,
    icon: '🗼',
    type: 'turret',
    side: 'left',
    position: 'front',
    isDestroyed: false,
    description: '화력 공세 & 요격 사격 (광역 폭격 / 집중 요격)',
    statusEffects: [],
    luck: 10,
  });
  const [turretRight, setTurretRight] = useState<SiegeTargetObject>({
    id: 'turret_right',
    name: '우측 방호 포탑',
    currentHp: 400,
    maxHp: 400,
    def: 20,
    icon: '🗼',
    type: 'turret',
    side: 'right',
    position: 'front',
    isDestroyed: false,
    description: '성역 결계 & 전술 지원 (마나·행운 기반 증폭)',
    statusEffects: [],
    luck: 15,
  });

  const barrierStateRef = useRef(barrierState);
  const turretLeftRef = useRef(turretLeft);
  const turretRightRef = useRef(turretRight);
  barrierStateRef.current = barrierState;
  turretLeftRef.current = turretLeft;
  turretRightRef.current = turretRight;

  // 4. 플레이어 수동 타겟 지정 상태 (보호막 또는 타워 집중 공격)
  const [selectedFocusTargetId, setSelectedFocusTargetId] = useState<'dimensional_barrier' | 'turret_left' | 'turret_right'>('dimensional_barrier');

  // 5. 전술 산출 (공성 전술 & 수성 전술)
  const playerTactic: SiegeTacticDefinition = playerOperator
    ? resolveSiegeTactic(playerOperator.trait, CHARACTER_CLASSES[playerOperator.classId]?.role)
    : resolveSiegeTactic('균형잡힌 정예', 'tank');

  const oppTactic: SiegeTacticDefinition = oppOperator
    ? resolveSiegeTactic(oppOperator.trait, CHARACTER_CLASSES[oppOperator.classId]?.role)
    : resolveSiegeTactic('강철의 수호자', 'tank');

  // 전투 및 연출 상태
  const [activeCombatantId, setActiveCombatantId] = useState<string | null>(null);
  const [battleSpeed, setBattleSpeed] = useState<1 | 1.5 | 2>(() => {
    try {
      const saved = localStorage.getItem('invasion_battle_speed');
      if (saved === '1' || saved === '1.5' || saved === '2') {
        return Number(saved) as 1 | 1.5 | 2;
      }
    } catch {}
    return 1;
  });
  const [currentRoundNumber, setCurrentRoundNumber] = useState<number>(1);
  const [vfxList, setVfxList] = useState<VFXEvent[]>([]);
  const [isBarrierHit, setIsBarrierHit] = useState(false);

  // 🔥 피버 게이지 상태
  const [feverBadges, setFeverBadges] = useState<FeverBadgeType[]>([]);
  const [oppFeverBadges, setOppFeverBadges] = useState<FeverBadgeType[]>([]);
  const feverBadgesRef = useRef<FeverBadgeType[]>([]);
  const oppFeverBadgesRef = useRef<FeverBadgeType[]>([]);
  feverBadgesRef.current = feverBadges;
  oppFeverBadgesRef.current = oppFeverBadges;

  // 📊 전투 메트릭스 및 로그
  const [combatMetrics, setCombatMetrics] = useState<CombatantMetrics[]>([]);
  const combatMetricsRef = useRef<Record<string, CombatantMetrics>>({});
  const [battleLogs, setBattleLogs] = useState<CombatLogItem[]>([]);
  const [actionBanner, setActionBanner] = useState<{ text: string; sub: string; color: string }>({
    text: '🏰 차원 공성전 프로토콜 개시 (3인 결사대 + 1인 오퍼레이터)',
    sub: `${MAX_SIEGE_ROUNDS}라운드 내에 적 영지의 차원 보호막을 돌파하십시오!`,
    color: '#c8aa6e',
  });

  const [battleResult, setBattleResult] = useState<{
    win: boolean;
    reason: string;
    plunderedAmount: number;
    rewardCoins: number;
    plunderedItems?: Array<{ resKey: any; name: string; icon: string; category: string; amount: number }>;
  } | null>(null);

  // 카운트다운 오버레이
  const [countdown, setCountdown] = useState<number | 'ENGAGE' | null>(3);

  // 실시간 교전 상세 Clash 패널
  const [clashData, setClashData] = useState<ClashData | null>(null);
  const [isClashZoomed, setIsClashZoomed] = useState(false);
  const [activeTargetDefenderId, setActiveTargetDefenderId] = useState<string | null>(null);

  const invasionBoardRef = useRef<HTMLDivElement>(null);
  const isProcessingRef = useRef(false);
  const playerTeamRef = useRef<InvasionCombatant[]>([]);
  const oppTeamRef = useRef<InvasionCombatant[]>([]);
  playerTeamRef.current = playerTeam;
  oppTeamRef.current = oppTeam;

  // ── 1. 부대 및 차원 보호막 & 2대 전술 타워 초기화 ────────────────────────────
  useEffect(() => {
    // 1-1. 아군 3인 결사대 + 1인 오퍼레이터
    const { mainHeroes, operatorHero, leaderHero } = gm.getDimensionalDeck();
    const pSource = mainHeroes.length >= 3
      ? mainHeroes.slice(0, 3)
      : (gm.barracks.length >= 3 ? gm.barracks.slice(0, 3) : gm.party.slice(0, 3));

    const resolvedOp = operatorHero || leaderHero || (gm.barracks[3] || gm.party[3] || null);
    setPlayerOperator(resolvedOp);
    playerOperatorRef.current = resolvedOp;

    // 🗼 수비측 방어 전술 타워 레벨 산출 (최대 5레벨)
    const oppTowerData = target.tacticalTower || {
      attack: { tier1: Math.min(5, Math.max(1, (target.gateLevel || 6) - 5)), tier2: Math.min(5, Math.max(0, (target.gateLevel || 6) - 6)), tier3: Math.min(5, Math.max(0, (target.gateLevel || 6) - 7)) },
      defense: { tier1: Math.min(5, Math.max(1, (target.gateLevel || 6) - 5)), tier2: Math.min(5, Math.max(0, (target.gateLevel || 6) - 6)), tier3: Math.min(5, Math.max(0, (target.gateLevel || 6) - 7)) },
      utility: { tier1: Math.min(5, Math.max(1, (target.gateLevel || 6) - 5)), tier2: Math.min(5, Math.max(0, (target.gateLevel || 6) - 6)), tier3: Math.min(5, Math.max(0, (target.gateLevel || 6) - 7)) },
    };
    setOppTower(oppTowerData);
    oppTowerRef.current = oppTowerData;

    const synReport = evaluateTowerSynergies(oppTowerData);
    setOppSynergies(synReport);
    oppSynergiesRef.current = synReport;

    const bMod = target.barrierModule || null;
    setOppBarrierModule(bMod);
    oppBarrierModuleRef.current = bMod;

    const lMode: LeftTurretMode = target.leftTurretMode || 'balanced';
    const rMode: RightTurretMode = target.rightTurretMode || 'barrier_regen';
    setLeftTurretMode(lMode);
    leftTurretModeRef.current = lMode;
    setRightTurretMode(rMode);
    rightTurretModeRef.current = rMode;

    lastProcessedRoundRef.current = 1;
    leftTurretTurnCountRef.current = 0;
    emergencyProtocolUsedRef.current = false;
    overloadHalfUsedRef.current = false;
    overloadFinalUsedRef.current = false;
    overchargeDepletedRef.current = false;
    chronoOverloadUsedRef.current = false;
    lastFeverJammedRef.current = false;

    const totalTowerLv =
      (oppTowerData.attack?.tier1 || 0) + (oppTowerData.attack?.tier2 || 0) + (oppTowerData.attack?.tier3 || 0) +
      (oppTowerData.defense?.tier1 || 0) + (oppTowerData.defense?.tier2 || 0) + (oppTowerData.defense?.tier3 || 0) +
      (oppTowerData.utility?.tier1 || 0) + (oppTowerData.utility?.tier2 || 0) + (oppTowerData.utility?.tier3 || 0);

    // 1-2. 수성측 3인 수비 결사대 + 1인 오퍼레이터 매핑
    // Slot 0: 차원 보호막 결속 용병 (Tank) - 직접 공격하지 않고 체력/방어력 성벽 가산
    // Slot 1: 좌측 포탑 사수 (Gunner/Physical) - 포탑 턴에 공격, 기본 공격 시 화력 버프
    // Slot 2: 우측 포탑 사수 (Mage/Healer) - 포탑 턴에 공격, 스킬 사용 시 전술 버프
    // Slot 3: 수성 오퍼레이터 (Tactical Commander)
    const oppSquad = target.defenseSquad || [];
    const bHero = oppSquad[0] || null;
    const lTurretHero = oppSquad[1] || oppSquad[0] || null;
    const rTurretHero = oppSquad[2] || oppSquad[1] || oppSquad[0] || null;
    const oppOp = oppSquad[3] || oppSquad[oppSquad.length - 1] || null;

    setBarrierHero(bHero);
    setLeftTurretHero(lTurretHero);
    setRightTurretHero(rTurretHero);
    setOppOperator(oppOp);
    oppOperatorRef.current = oppOp;

    const baseGateLv = target.gateLevel || 6;

    // 🛡️ 차원 보호막 내구도 및 방어력 계산 (기본 2,500 HP 기준)
    const defTier1 = oppTowerData.defense?.tier1 || 0;
    const extraBarrierHp = bHero ? Math.round(bHero.maxHp * 0.35 * (1.0 + defTier1 * 0.24)) : 0;
    const extraBarrierDef = bHero ? Math.round((bHero.stats?.def || 0) * 0.50) : 0;
    setBarrierHeroBonus({ hp: extraBarrierHp, def: extraBarrierDef });

    const calcBarrierHp = 2500 + baseGateLv * 250 + totalTowerLv * 210 + extraBarrierHp;
    let barrierDef = 25 + baseGateLv * 3 + (oppTowerData.defense?.tier3 || 0) * 10 + extraBarrierDef;
    if (bMod?.id === 'thorn_reflect') {
      barrierDef = Math.max(10, Math.round(barrierDef * 0.90)); // 가시 반사 코어 트레이드오프 (-10% DEF)
    }

    // 🗼 좌/우 전술 포탑 스펙 산출 (기본 400 HP 기준)
    const defTier2 = oppTowerData.defense?.tier2 || 0;
    const calcTurretHp = 400 + baseGateLv * 100 + totalTowerLv * 126;
    const turretDef = 20 + defTier2 * 5;
    const baseTurretSpd = 15 + Math.round((oppTowerData.utility?.tier1 || 0) * 3.6);
    const turretSpd = synReport.arkTrinityStage >= 1 ? Math.round(baseTurretSpd * 1.15) : baseTurretSpd;
    const turretLuck = 10 + Math.round((oppTowerData.utility?.tier2 || 0) * 2.5);

    const initBarrier: SiegeTargetObject = {
      id: 'dimensional_barrier',
      name: '차원 왜곡 보호막',
      currentHp: calcBarrierHp,
      maxHp: calcBarrierHp,
      def: barrierDef,
      icon: '🛡️',
      type: 'barrier',
      side: 'center',
      position: 'back',
      isDestroyed: false,
      description: bHero
        ? `게이트 Lv.${baseGateLv} | 결속 수호자: ${bHero.name} (+${extraBarrierHp.toLocaleString()} HP)`
        : `게이트 Lv.${baseGateLv} 에너지 공급 역장`,
      statusEffects: [],
      luck: turretLuck + (bHero ? Math.round((bHero.stats?.luck || 15) * 0.5) : 0),
    };
    const initTurretShieldEffects: InvasionStatusEffect[] = synReport.defenseLv15
      ? [{
          id: 'shield',
          name: '성역 방벽',
          type: 'buff',
          icon: '🏰',
          duration: 7,
          value: Math.round(calcTurretHp * 0.20),
        }]
      : [];

    const initLeftTurret: SiegeTargetObject = {
      id: 'turret_left',
      name: '좌측 전술 포탑',
      currentHp: calcTurretHp,
      maxHp: calcTurretHp,
      def: turretDef,
      icon: '🗼',
      type: 'turret',
      side: 'left',
      position: 'front',
      isDestroyed: false,
      description: lTurretHero
        ? `사수: ${lTurretHero.name} | 화력 복합 지원 (포탑+용병 공격력 합산)`
        : `자동 요격 포탑`,
      statusEffects: initTurretShieldEffects.map(e => ({ ...e })),
      luck: turretLuck + (lTurretHero ? (lTurretHero.stats?.luck || 15) : 10),
    };
    const initRightTurret: SiegeTargetObject = {
      id: 'turret_right',
      name: '우측 방호 포탑',
      currentHp: calcTurretHp,
      maxHp: calcTurretHp,
      def: turretDef,
      icon: '🗼',
      type: 'turret',
      side: 'right',
      position: 'front',
      isDestroyed: false,
      description: rTurretHero
        ? `사수: ${rTurretHero.name} | 전술 증폭 지원 (마나·행운 기반 전술 지원)`
        : `성역 결계 포탑`,
      statusEffects: initTurretShieldEffects.map(e => ({ ...e })),
      luck: turretLuck + (rTurretHero ? (rTurretHero.stats?.luck || 15) : 10),
    };

    setBarrierState(initBarrier);
    setTurretLeft(initLeftTurret);
    setTurretRight(initRightTurret);
    barrierStateRef.current = initBarrier;
    turretLeftRef.current = initLeftTurret;
    turretRightRef.current = initRightTurret;

    // 아군 결사대 3인 변환
    const pCombatants: InvasionCombatant[] = pSource.slice(0, 3).map((h, idx) => {
      const eff = gm.getHeroEffectiveStats(h);
      const cls = CHARACTER_CLASSES[h.classId] || CHARACTER_CLASSES['sharpshooter'] || CHARACTER_CLASSES['squire'];
      const allSkills: Skill[] = [
        {
          id: 'basic_attack',
          name: '공성 기본 타격',
          description: '적 구조물 및 방어선 물리/마법 타격',
          manaCost: 0,
          cooldown: 0,
          targetType: 'single_enemy',
          power: 1.0,
          effectType: 'damage',
          icon: '⚔️',
        },
        ...(cls?.skills || []),
        ...(cls?.specialSkill ? [cls.specialSkill] : []),
      ];

      // ⚡ 유틸 연구: 침입자 속도(tier1 -% 감속) 및 행운(tier3 -% 감속) 적용
      const utilTier1 = oppTowerData.utility?.tier1 || 0;
      const utilTier3 = oppTowerData.utility?.tier3 || 0;
      const debuffedSpd = Math.max(5, Math.round(eff.spd * (1 - utilTier1 * 0.06)));
      const debuffedLuck = Math.max(1, Math.round(eff.luck * (1 - utilTier3 * 0.13)));

      return {
        id: h.id,
        name: h.name,
        classId: h.classId,
        className: cls?.name || '결사대원',
        grade: h.grade,
        level: h.level,
        position: idx < 2 ? 'front' : 'back',
        currentHp: eff.maxHp,
        maxHp: eff.maxHp,
        currentMp: eff.maxMp,
        maxMp: eff.maxMp,
        atk: eff.atk,
        def: eff.def,
        spd: debuffedSpd,
        luck: debuffedLuck,
        skills: allSkills,
        isPlayer: true,
        cooldowns: {},
        statusEffects: [],
        icon: cls?.skills?.[0]?.icon || '⚔️',
        trait: h.trait,
        role: cls?.role || 'tank',
      };
    });

    // 1-3. 수성측 3인 전투 유닛 (성벽 결속 수호자, 좌측 포탑 사수, 우측 포탑 사수)
    const oCombatants: InvasionCombatant[] = [];

    // 성벽 결속 수호자 (성벽 내구도 수복 전담)
    if (bHero || target.gateLevel) {
      const cls = (bHero ? CHARACTER_CLASSES[bHero.classId] : undefined) || CHARACTER_CLASSES['crusader'] || CHARACTER_CLASSES['paladin'] || CHARACTER_CLASSES['squire'];
      const barrierHeroSkills: Skill[] = [
        {
          id: 'basic_attack',
          name: '성벽 긴급 수복',
          description: '성벽 수호자가 자신의 공격력의 25%만큼 성벽 내구도를 수복 치유합니다.',
          manaCost: 0,
          cooldown: 0,
          targetType: 'single_ally',
          power: 0.25,
          effectType: 'heal',
          icon: '🛡️💖',
        },
        ...(cls?.skills || []),
        ...(cls?.specialSkill ? [cls.specialSkill] : []),
      ];

      const barrierHeroAtk = bHero ? (bHero.stats?.atk || 100) : 100 + baseGateLv * 10;
      const rawBarrierSpd = bHero ? (bHero.stats?.spd || 15) : 15 + Math.round((oppTowerData.utility?.tier1 || 0) * 2.5);
      const barrierHeroSpd = synReport.arkTrinityStage >= 1 ? Math.round(rawBarrierSpd * 1.15) : rawBarrierSpd;
      const barrierHeroLuck = bHero ? (bHero.stats?.luck || 15) : 15;

      oCombatants.push({
        id: 'barrier_hero',
        name: bHero ? `성벽 수호 [${bHero.name}]` : '성벽 수호자',
        classId: bHero?.classId || 'crusader',
        className: cls?.name || '성벽 수호자',
        grade: bHero?.grade || 'veteran',
        level: bHero?.level || baseGateLv,
        position: 'back',
        currentHp: calcBarrierHp,
        maxHp: calcBarrierHp,
        currentMp: bHero ? bHero.currentMp : 100,
        maxMp: bHero ? bHero.maxMp : 100,
        atk: barrierHeroAtk,
        def: barrierDef,
        spd: barrierHeroSpd,
        luck: barrierHeroLuck,
        skills: barrierHeroSkills,
        isPlayer: false,
        cooldowns: {},
        statusEffects: [],
        icon: '🛡️',
        trait: bHero?.trait,
        role: cls?.role || 'tank',
      });
    }

    // 좌측 포탑 사수 (물리/사격 화력 지원)
    if (lTurretHero || target.gateLevel) {
      const cls = (lTurretHero ? CHARACTER_CLASSES[lTurretHero.classId] : undefined) || CHARACTER_CLASSES['sharpshooter'] || CHARACTER_CLASSES['squire'];
      const heroSkills: Skill[] = lTurretHero ? [
        {
          id: 'basic_attack',
          name: '포탑 요격 사격',
          description: '좌측 타워 기본 사격 (화력 버프 적용)',
          manaCost: 0,
          cooldown: 0,
          targetType: 'single_enemy',
          power: 1.0,
          effectType: 'damage',
          icon: '🗼🏹',
        },
        ...(cls?.skills || []),
        ...(cls?.specialSkill ? [cls.specialSkill] : []),
      ] : [
        {
          id: 'basic_attack',
          name: '포탑 요격 사격',
          description: '좌측 타워 기본 사격',
          manaCost: 0,
          cooldown: 0,
          targetType: 'single_enemy',
          power: 1.0,
          effectType: 'damage',
          icon: '🗼🏹',
        }
      ];

      const leftTurretBaseAtk = 90 + baseGateLv * 12 + (oppTowerData.attack?.tier1 || 0) * 24;
      const leftTurretHeroAtk = lTurretHero ? lTurretHero.stats.atk : 0;
      const leftTurretTotalAtk = leftTurretBaseAtk + leftTurretHeroAtk;

      oCombatants.push({
        id: 'turret_left',
        name: lTurretHero ? `좌측 포탑 [${lTurretHero.name}]` : '좌측 전술 포탑',
        classId: lTurretHero?.classId || 'sharpshooter',
        className: cls?.name || '포탑 사수',
        grade: lTurretHero?.grade || 'veteran',
        level: lTurretHero?.level || baseGateLv,
        position: 'back',
        currentHp: calcTurretHp,
        maxHp: calcTurretHp,
        currentMp: lTurretHero ? lTurretHero.currentMp : 100,
        maxMp: lTurretHero ? lTurretHero.maxMp : 100,
        atk: leftTurretTotalAtk,
        def: turretDef,
        spd: turretSpd,
        luck: turretLuck,
        skills: heroSkills,
        isPlayer: false,
        cooldowns: {},
        statusEffects: [],
        icon: '🗼',
        trait: lTurretHero?.trait,
        role: cls?.role || 'gunner',
      });
    }

    // 우측 방호 포탑 사수 (마법/전술 증폭 지원 - 마나 및 행운 특화)
    if (rTurretHero || target.gateLevel) {
      const cls = (rTurretHero ? CHARACTER_CLASSES[rTurretHero.classId] : undefined) || CHARACTER_CLASSES['calamity_mage'] || CHARACTER_CLASSES['bishop'] || CHARACTER_CLASSES['squire'];
      const heroSkills: Skill[] = rTurretHero ? [
        {
          id: 'basic_attack',
          name: '성역 결계 사격',
          description: '우측 타워 기본 사격',
          manaCost: 0,
          cooldown: 0,
          targetType: 'single_enemy',
          power: 1.0,
          effectType: 'damage',
          icon: '🗼✨',
        },
        ...(cls?.skills || []),
        ...(cls?.specialSkill ? [cls.specialSkill] : []),
      ] : [
        {
          id: 'basic_attack',
          name: '방호 마력 방출',
          description: '우측 타워 기본 사격',
          manaCost: 0,
          cooldown: 0,
          targetType: 'single_enemy',
          power: 1.0,
          effectType: 'damage',
          icon: '🗼✨',
        }
      ];

      const rightTurretMaxMp = 120 + (rTurretHero ? rTurretHero.maxMp : 60);
      const rightTurretLuck = turretLuck + (rTurretHero ? (rTurretHero.stats?.luck || 15) : 10);

      oCombatants.push({
        id: 'turret_right',
        name: rTurretHero ? `우측 포탑 [${rTurretHero.name}]` : '우측 방호 포탑',
        classId: rTurretHero?.classId || 'calamity_mage',
        className: cls?.name || '전술 사수',
        grade: rTurretHero?.grade || 'veteran',
        level: rTurretHero?.level || baseGateLv,
        position: 'back',
        currentHp: calcTurretHp,
        maxHp: calcTurretHp,
        currentMp: rightTurretMaxMp,
        maxMp: rightTurretMaxMp,
        atk: rTurretHero ? rTurretHero.stats.atk : 110 + baseGateLv * 10,
        def: turretDef,
        spd: turretSpd,
        luck: rightTurretLuck,
        skills: heroSkills,
        isPlayer: false,
        cooldowns: {},
        statusEffects: [],
        icon: '🗼',
        trait: rTurretHero?.trait,
        role: cls?.role || 'dealer_mag',
      });
    }

    setPlayerTeam(pCombatants);
    setOppTeam(oCombatants);

    // 딜미터기 초기화
    const initMetrics: Record<string, CombatantMetrics> = {};
    pCombatants.forEach(c => {
      initMetrics[c.id] = {
        id: c.id,
        name: c.name,
        className: c.className,
        isPlayer: true,
        damageDealt: 0,
        healingDone: 0,
        damageTaken: 0,
        dodges: 0,
        combosTriggered: 0,
        critCount: 0,
        kills: 0,
        actionsCount: 0,
      };
    });
    if (resolvedOp) {
      initMetrics[resolvedOp.id] = {
        id: resolvedOp.id,
        name: `${resolvedOp.name} (📡오퍼레이터)`,
        className: CHARACTER_CLASSES[resolvedOp.classId]?.name || '오퍼레이터',
        isPlayer: true,
        damageDealt: 0,
        healingDone: 0,
        damageTaken: 0,
        dodges: 0,
        combosTriggered: 0,
        critCount: 0,
        kills: 0,
        actionsCount: 0,
      };
    }
    if (bHero) {
      initMetrics[`barrier_${bHero.id}`] = {
        id: `barrier_${bHero.id}`,
        name: `${bHero.name} (🛡️성벽 결속 수호자)`,
        className: CHARACTER_CLASSES[bHero.classId]?.name || '수호자',
        isPlayer: false,
        damageDealt: 0,
        healingDone: 0,
        damageTaken: 0,
        dodges: 0,
        combosTriggered: 0,
        critCount: 0,
        kills: 0,
        actionsCount: 0,
      };
    }
    oCombatants.forEach(c => {
      initMetrics[c.id] = {
        id: c.id,
        name: c.name,
        className: c.className,
        isPlayer: false,
        damageDealt: 0,
        healingDone: 0,
        damageTaken: 0,
        dodges: 0,
        combosTriggered: 0,
        critCount: 0,
        kills: 0,
        actionsCount: 0,
      };
    });
    if (oppOp) {
      initMetrics[`opp_op_${oppOp.id}`] = {
        id: `opp_op_${oppOp.id}`,
        name: `${oppOp.name} (🛡️수성 오퍼레이터)`,
        className: CHARACTER_CLASSES[oppOp.classId]?.name || '오퍼레이터',
        isPlayer: false,
        damageDealt: 0,
        healingDone: 0,
        damageTaken: 0,
        dodges: 0,
        combosTriggered: 0,
        critCount: 0,
        kills: 0,
        actionsCount: 0,
      };
    }

    combatMetricsRef.current = initMetrics;
    setCombatMetrics(Object.values(initMetrics));
    setFeverBadges([]);
    feverBadgesRef.current = [];
    const initOppBadges: FeverBadgeType[] = synReport.arkTrinityStage === 2 ? ['break', 'heal'] : [];
    setOppFeverBadges(initOppBadges);
    oppFeverBadgesRef.current = initOppBadges;

    SoundManager.getInstance().playBgm('battle');
    gm.emit('phaserSceneChange', 'invasion_battle');

    return () => {
      gm.emit('phaserSceneChange', 'invasion');
    };
  }, [target, gm]);

  // 🔥 아군 피버 뱃지 (유틸 Lv.10 마스터리: 차원 모멘텀 억제 25% 확률 무효화, 연속 발동 방지)
  const addFeverBadge = useCallback((badgeType: FeverBadgeType) => {
    if (oppSynergiesRef.current?.utilityLv10) {
      if (lastFeverJammedRef.current) {
        lastFeverJammedRef.current = false;
      } else if (Math.random() < 0.25) {
        lastFeverJammedRef.current = true;
        setActionBanner(prev => ({
          ...prev,
          sub: `${prev.sub} · ⏳ [차원 모멘텀 억제] 피버 배지 1개 증발!`,
        }));
        return;
      }
    }
    if (feverBadgesRef.current.length >= 5) return;
    const next = [...feverBadgesRef.current, badgeType];
    feverBadgesRef.current = next;
    setFeverBadges(next);
  }, []);

  // 💀 적군 피버 뱃지
  const addOppFeverBadge = useCallback((badgeType: FeverBadgeType) => {
    if (oppFeverBadgesRef.current.length >= 5) return;
    const next = [...oppFeverBadgesRef.current, badgeType];
    oppFeverBadgesRef.current = next;
    setOppFeverBadges(next);
  }, []);

  // 🎯 DOM 실시간 좌표 추적 기반 VFX 위치 계산 헬퍼 (반응형 1:1 완벽 정렬)
  const getCombatantCardPos = useCallback((id: string, isPlayerSide: boolean) => {
    if (typeof document !== 'undefined' && invasionBoardRef.current) {
      // 1. 타겟 DOM 요소 정밀 검색 (data-vfx-target, data-vfx-player, data-vfx-hero 등)
      let targetEl = document.querySelector(`[data-vfx-target="${id}"]`) as HTMLElement;
      if (!targetEl) {
        targetEl = document.querySelector(`[data-vfx-player="${id}"]`) as HTMLElement;
      }
      if (!targetEl && isPlayerSide) {
        const idx = playerTeamRef.current.findIndex(c => c.id === id);
        if (idx !== -1) {
          targetEl = document.querySelector(`[data-vfx-hero="${idx}"]`) as HTMLElement;
        }
      }

      if (targetEl) {
        const elRect = targetEl.getBoundingClientRect();
        const boardRect = invasionBoardRef.current.getBoundingClientRect();
        if (boardRect.width > 0 && boardRect.height > 0) {
          const scrollLeft = invasionBoardRef.current.scrollLeft || 0;
          const scrollTop = invasionBoardRef.current.scrollTop || 0;
          const boardWidth = Math.max(boardRect.width, invasionBoardRef.current.scrollWidth);
          const boardHeight = Math.max(boardRect.height, invasionBoardRef.current.scrollHeight);

          const x = ((elRect.left + elRect.width / 2 - boardRect.left + scrollLeft) / boardWidth) * 100;
          const y = ((elRect.top + elRect.height / 2 - boardRect.top + scrollTop) / boardHeight) * 100;
          return {
            x: Math.max(3, Math.min(97, Number(x.toFixed(2)))),
            y: Math.max(3, Math.min(97, Number(y.toFixed(2)))),
          };
        }
      }
    }

    // 🌟 Fallback (DOM 쿼리 전 또는 비상 시 비율 계산)
    if (isPlayerSide) {
      const idx = playerTeamRef.current.findIndex(c => c.id === id);
      const colX = idx === 0 ? 20 : idx === 1 ? 50 : 80;
      return { x: colX, y: 78 };
    } else {
      if (id === 'dimensional_barrier') return { x: 50, y: 38 };
      if (id === 'barrier_hero') return { x: 50, y: 38 };
      if (id === 'turret_left') return { x: 18, y: 32 };
      if (id === 'turret_right') return { x: 82, y: 32 };
      const idx = oppTeamRef.current.findIndex(c => c.id === id);
      const colX = idx === 0 ? 20 : idx === 1 ? 50 : 80;
      return { x: colX, y: 20 };
    }
  }, []);

  // 📡 아군 오퍼레이터 공성 전술 총공격 (ALL-OUT SIEGE TACTIC - 8대 tacticalType 차별화 발동)
  const triggerPlayerSiegeTactic = useCallback(() => {
    const op = playerOperatorRef.current;
    const tactic = playerTactic;
    const tType = tactic.tacticalType;

    SoundManager.getInstance().play('boss_skill');

    const aliveP = playerTeamRef.current.filter(c => c.currentHp > 0);
    const avgAtk = aliveP.length > 0 ? aliveP.reduce((s, h) => s + h.atk, 0) / aliveP.length : 150;
    const avgLuck = aliveP.length > 0 ? aliveP.reduce((s, h) => s + h.luck, 0) / aliveP.length : 30;
    const critBonus = tType === 'burst' ? 40 : 20;
    const isSiegeCrit = Math.random() * 100 < Math.min(95, Math.max(15, gm.getCritChance(avgLuck, 1) + critBonus));
    const roundBurstMult = tType === 'burst' && Math.floor(currentRoundNumber) >= 5 ? 1.35 : 1.0;
    const siegeDmg = Math.max(120, Math.round(avgAtk * tactic.siegePower * roundBurstMult * (isSiegeCrit ? 2.2 : 1.6)));

    const invasionDR = getInvasionDRConstant();
    const curBarrier = { ...barrierStateRef.current };
    const effectiveBarrierDef = tType === 'breach' ? Math.round(curBarrier.def * 0.5) : curBarrier.def;
    const barrierDefDmg = Math.max(80, Math.round(siegeDmg * (invasionDR / (effectiveBarrierDef + invasionDR))));
    curBarrier.currentHp = Math.max(0, curBarrier.currentHp - barrierDefDmg);
    if (curBarrier.currentHp <= 0) curBarrier.isDestroyed = true;

    const curL = { ...turretLeftRef.current };
    const curR = { ...turretRightRef.current };
    const turretSplashRatio = tType === 'bombard' ? 1.0 : 0.4;
    const turretSplash = Math.round(barrierDefDmg * turretSplashRatio);
    if (!curL.isDestroyed) {
      curL.currentHp = Math.max(0, curL.currentHp - turretSplash);
      if (curL.currentHp <= 0) curL.isDestroyed = true;
    }
    if (!curR.isDestroyed) {
      curR.currentHp = Math.max(0, curR.currentHp - turretSplash);
      if (curR.currentHp <= 0) curR.isDestroyed = true;
    }

    let tacticTag = '';
    if (tType === 'breach') {
      applyInvasionStatusEffect(curBarrier, {
        id: 'breach_mark',
        name: '방벽 파쇄 표식',
        type: 'debuff',
        icon: '🔨',
        duration: 2,
        dmgTakenAmp: 0.20,
      }, 3, { skipResistCheck: true });
      tacticTag = ' [🔨방무50%·파쇄표식+20%]';
    } else if (tType === 'bombard') {
      [curBarrier, curL, curR].forEach(obj => {
        if (!obj.isDestroyed) {
          applyInvasionStatusEffect(obj, {
            id: 'burn',
            name: '융단 화상',
            type: 'debuff',
            icon: '🔥',
            duration: 2,
            value: 0.08,
          }, 4, { skipResistCheck: true });
        }
      });
      tacticTag = ' [☄️전체 100% 융단폭격·화상]';
    } else if (tType === 'emp') {
      const aliveTurrets = [curL, curR].filter(t => !t.isDestroyed);
      const targetTurret = aliveTurrets.sort((a, b) => a.currentHp - b.currentHp)[0];
      if (targetTurret) {
        applyInvasionStatusEffect(targetTurret, {
          id: 'stun',
          name: 'EMP 기절',
          type: 'debuff',
          icon: '⚡',
          duration: 1,
        }, 2, { skipResistCheck: true });
      }
      aliveTurrets.forEach(t => {
        t.statusEffects = (t.statusEffects || []).filter(e => e.type !== 'buff');
      });
      tacticTag = targetTurret ? ` [⚡${targetTurret.name} 1T 기절·버프해제]` : ' [⚡EMP 방전]';
    } else if (tType === 'burst') {
      tacticTag = Math.floor(currentRoundNumber) >= 5 ? ' [💥후반폭주+35%·치명+40%]' : ' [💥치명+40% 일격]';
    } else if (tType === 'sustain') {
      playerTeamRef.current = playerTeamRef.current.map(p => {
        if (p.currentHp <= 0) return p;
        const healAmt = Math.round(p.maxHp * 0.22);
        return {
          ...p,
          currentHp: Math.min(p.maxHp, p.currentHp + healAmt),
          statusEffects: (p.statusEffects || []).filter(e => e.type !== 'debuff'),
        };
      });
      setPlayerTeam([...playerTeamRef.current]);
      tacticTag = ' [💚결사대 HP+22%·디버프 정화]';
    } else if (tType === 'barrier_repair') {
      playerTeamRef.current = playerTeamRef.current.map(p => {
        if (p.currentHp <= 0) return p;
        const nextP = { ...p, statusEffects: [...(p.statusEffects || [])] };
        applyInvasionStatusEffect(nextP, {
          id: 'shield',
          name: '공성 방호막',
          type: 'buff',
          icon: '🛡️',
          duration: 2,
          value: Math.round(p.maxHp * 0.25),
        });
        return nextP;
      });
      setPlayerTeam([...playerTeamRef.current]);
      tacticTag = ' [🛡️아군 전원 25% 보호막]';
    } else if (tType === 'turret_boost') {
      playerTeamRef.current = playerTeamRef.current.map(p => {
        if (p.currentHp <= 0) return p;
        const nextP = { ...p, statusEffects: [...(p.statusEffects || [])] };
        applyInvasionStatusEffect(nextP, {
          id: 'buff_atk',
          name: '공성 화력 오라',
          type: 'buff',
          icon: '⚔️',
          duration: 2,
          value: 0.20,
        });
        return nextP;
      });
      setPlayerTeam([...playerTeamRef.current]);
      tacticTag = ' [🎯결사대 2T ATK+20%]';
    } else if (tType === 'counter') {
      playerTeamRef.current = playerTeamRef.current.map(p => {
        if (p.currentHp <= 0) return p;
        const healAmt = Math.round(barrierDefDmg * 0.15);
        return { ...p, currentHp: Math.min(p.maxHp, p.currentHp + healAmt) };
      });
      setPlayerTeam([...playerTeamRef.current]);
      tacticTag = ' [🩸피해 15% 공성 흡혈]';
    }

    barrierStateRef.current = curBarrier;
    setBarrierState(curBarrier);
    turretLeftRef.current = curL;
    setTurretLeft(curL);
    turretRightRef.current = curR;
    setTurretRight(curR);

    oppTeamRef.current = oppTeamRef.current.map(c => {
      if (c.id === 'turret_left') return { ...c, currentHp: curL.currentHp, statusEffects: [...curL.statusEffects] };
      if (c.id === 'turret_right') return { ...c, currentHp: curR.currentHp, statusEffects: [...curR.statusEffects] };
      if (c.id === 'barrier_hero') return { ...c, currentHp: curBarrier.currentHp, statusEffects: [...curBarrier.statusEffects] };
      return c;
    });
    setOppTeam([...oppTeamRef.current]);

    setActionBanner({
      text: `🎯 [공성 전술 · ${tType.toUpperCase()}] ${op ? op.name : '오퍼레이터'} ➔ ${tactic.siegeSkillName}!`,
      sub: `성벽 ${barrierDefDmg.toLocaleString()} 피해${tacticTag}`,
      color: '#c8aa6e',
    });

    if (op) {
      const opMetric = combatMetricsRef.current[op.id];
      if (opMetric) {
        opMetric.damageDealt += barrierDefDmg + turretSplash * 2;
        opMetric.actionsCount = (opMetric.actionsCount || 0) + 1;
        if (isSiegeCrit) opMetric.critCount += 1;
      }
    }

    setIsBarrierHit(true);
    setTimeout(() => setIsBarrierHit(false), 500);

    const barrierPos = getCombatantCardPos('dimensional_barrier', false);
    setVfxList(prev => [
      ...prev,
      {
        id: `tactic_siege_vfx_${Date.now()}`,
        type: 'fire',
        damage: barrierDefDmg,
        isCrit: isSiegeCrit,
        x: barrierPos.x,
        y: barrierPos.y,
        duration: 700,
      },
    ]);
    gm.emit('battleHitEffect', { x: barrierPos.x, y: barrierPos.y, color: 0xc8aa6e, isCrit: isSiegeCrit, type: 'fire' });

    setBattleLogs(prev => [
      ...prev.slice(-30),
      {
        round: currentRoundNumber,
        attacker: `🎯 ${op ? op.name : '오퍼레이터'}`,
        defender: '차원 왜곡 보호막',
        damage: barrierDefDmg,
        isCrit: isSiegeCrit,
        skillName: `${tactic.siegeSkillName}${tacticTag}`,
        side: 'player',
      },
    ]);

    setFeverBadges([]);
    feverBadgesRef.current = [];
  }, [playerTactic, currentRoundNumber, gm, getCombatantCardPos]);

  // 🛡️ 수성 오퍼레이터 수성 전술 총방어 (ALL-OUT DEFENSE TACTIC - 8대 tacticalType 차별화 발동)
  const triggerEnemyDefenseTactic = useCallback(() => {
    const op = oppOperatorRef.current;
    const tactic = oppTactic;
    const tType = tactic.tacticalType;

    SoundManager.getInstance().play('boss_skill');

    const curBarrier = { ...barrierStateRef.current };
    const curL = { ...turretLeftRef.current };
    const curR = { ...turretRightRef.current };
    let tacticTag = '';

    // 1. 성벽 및 타워 수복 (barrier_repair는 1.5배 대량 수복 + 실드)
    if (!curBarrier.isDestroyed) {
      const repairMult = tType === 'barrier_repair' ? 1.5 : 1.0;
      const repairAmt = Math.max(300, Math.round(curBarrier.maxHp * (tactic.defensePower * 0.08 + 0.04) * repairMult));
      curBarrier.currentHp = Math.min(curBarrier.maxHp, curBarrier.currentHp + repairAmt);

      if (tType === 'barrier_repair') {
        applyInvasionStatusEffect(curBarrier, {
          id: 'shield',
          name: '결계 절대 방벽',
          type: 'buff',
          icon: '🏰',
          duration: 2,
          value: Math.round(curBarrier.maxHp * 0.12),
        }, 3, { skipResistCheck: true });
        tacticTag = ' [🏰대량수복·12%실드]';
      } else if (tType === 'sustain') {
        applyInvasionStatusEffect(curBarrier, {
          id: 'barrier_regen_buff',
          name: '나노 성역 재생',
          type: 'buff',
          icon: '💚',
          duration: 2,
          value: 0.05,
        }, 3, { skipResistCheck: true });
        tacticTag = ' [💚2T 성벽 5% 재생]';
      } else if (tType === 'counter') {
        applyInvasionStatusEffect(curBarrier, {
          id: 'counter_thorns',
          name: '가시 성역',
          type: 'buff',
          icon: '🌵',
          duration: 2,
          value: 0.15,
        }, 3, { skipResistCheck: true });
        tacticTag = ' [🌵2T 가시성역 15% 반사]';
      }

      const barrierPos = getCombatantCardPos('dimensional_barrier', false);
      setVfxList(prev => [
        ...prev,
        {
          id: `tactic_def_heal_${Date.now()}`,
          type: 'holy_heal',
          text: `+${repairAmt.toLocaleString()} 🛡️ 결계 수복`,
          damage: 0,
          isHeal: true,
          x: barrierPos.x,
          y: barrierPos.y,
          duration: 600,
        },
      ]);
    }

    const turretHealRatio = tType === 'turret_boost' || tType === 'sustain' ? 0.25 : 0.15;
    if (!curL.isDestroyed) {
      curL.currentHp = Math.min(curL.maxHp, curL.currentHp + Math.round(curL.maxHp * turretHealRatio));
    }
    if (!curR.isDestroyed) {
      curR.currentHp = Math.min(curR.maxHp, curR.currentHp + Math.round(curR.maxHp * turretHealRatio));
    }

    if (tType === 'turret_boost') {
      [curL, curR].forEach(t => {
        if (!t.isDestroyed) {
          applyInvasionStatusEffect(t, {
            id: 'buff_atk',
            name: '포탑 과열 출력',
            type: 'buff',
            icon: '🔥',
            duration: 2,
            value: 0.35,
          }, 3, { skipResistCheck: true });
        }
      });
      tacticTag = ' [🗼포탑 2T 화력+35%·속도+30%]';
    }

    barrierStateRef.current = curBarrier;
    setBarrierState(curBarrier);
    turretLeftRef.current = curL;
    setTurretLeft(curL);
    turretRightRef.current = curR;
    setTurretRight(curR);

    // 2. 침입자 아군 타격 및 타입별 제어/약화 분기
    const aliveP = playerTeamRef.current.filter(c => c.currentHp > 0);
    const invasionDR = getInvasionDRConstant();
    const highestAtkId = aliveP.slice().sort((a, b) => b.atk - a.atk)[0]?.id;
    const lowestHpId = aliveP.slice().sort((a, b) => (a.currentHp / a.maxHp) - (b.currentHp / b.maxHp))[0]?.id;
    const resistCap = oppSynergiesRef.current?.immuneCollapseStage === 2 ? 25 : oppSynergiesRef.current?.immuneCollapseStage === 1 ? 38 : 50;

    const baseCounterDmg = Math.max(20, Math.round(55 * (tactic.defensePower + 1)));
    const updatedP = playerTeamRef.current.map(c => {
      if (c.currentHp <= 0) return c;
      const nextC: InvasionCombatant = { ...c, statusEffects: [...(c.statusEffects || [])] };
      let effectiveDef = nextC.def;
      const burnEff = nextC.statusEffects.find(e => e.id === 'burn');
      if (burnEff) effectiveDef = Math.round(effectiveDef * (1 - (burnEff.defShred ?? 0.5)));
      if (nextC.statusEffects.some(e => e.id === 'freeze')) effectiveDef = Math.round(effectiveDef * 1.4);

      let targetDmg = baseCounterDmg;
      if (tType === 'burst' && nextC.id === lowestHpId) {
        targetDmg = Math.round(baseCounterDmg * 2.4);
      } else if (tType === 'bombard') {
        targetDmg = Math.round(baseCounterDmg * 1.45);
      }

      let finalD = Math.max(10, Math.round(targetDmg * (invasionDR / (effectiveDef + invasionDR))));
      const shieldEff = nextC.statusEffects.find(e => e.id === 'shield');
      if (shieldEff && (shieldEff.value || 0) > 0) {
        const abs = Math.min(finalD, shieldEff.value || 0);
        shieldEff.value = (shieldEff.value || 0) - abs;
        finalD -= abs;
        if (shieldEff.value <= 0) nextC.statusEffects = nextC.statusEffects.filter(e => e.id !== 'shield');
      }
      nextC.currentHp = Math.max(0, nextC.currentHp - finalD);
      if (combatMetricsRef.current[nextC.id]) combatMetricsRef.current[nextC.id].damageTaken += finalD;

      if (tType === 'breach') {
        applyInvasionStatusEffect(nextC, { id: 'debuff_def', name: '방어 파쇄', type: 'debuff', icon: '🛡️', duration: 2, value: 0.25 }, 4, { resistCap });
        applyInvasionStatusEffect(nextC, { id: 'bleed', name: '파편 출혈', type: 'debuff', icon: '🩸', duration: 2, value: 0.07 }, 4, { resistCap });
      } else if (tType === 'emp' && nextC.id === highestAtkId) {
        applyInvasionStatusEffect(nextC, { id: 'stun', name: '지휘 교란 기절', type: 'debuff', icon: '💫', duration: 1 }, 2, { resistCap });
      } else if (tType === 'counter') {
        nextC.statusEffects = nextC.statusEffects.filter(e => e.type !== 'buff');
      }

      return nextC;
    });

    if (tType === 'breach' && !tacticTag) tacticTag = ' [🔨적 방깎25%·출혈]';
    if (tType === 'emp') tacticTag = ' [⚡최고 ATK 침입자 기절]';
    if (tType === 'burst') tacticTag = ' [☠️최저 HP 침입자 정밀 저격]';
    if (tType === 'bombard') tacticTag = ' [🔥전원 광역 포격 145%]';

    oppTeamRef.current = oppTeamRef.current.map(c => {
      if (c.id === 'turret_left') {
        const baseSpd = c.spd;
        return { ...c, currentHp: curL.currentHp, statusEffects: [...curL.statusEffects], spd: tType === 'turret_boost' ? Math.round(baseSpd * 1.3) : baseSpd };
      }
      if (c.id === 'turret_right') {
        const baseSpd = c.spd;
        return { ...c, currentHp: curR.currentHp, statusEffects: [...curR.statusEffects], spd: tType === 'turret_boost' ? Math.round(baseSpd * 1.3) : baseSpd };
      }
      if (c.id === 'barrier_hero') return { ...c, currentHp: curBarrier.currentHp, statusEffects: [...curBarrier.statusEffects] };
      return c;
    });
    setOppTeam([...oppTeamRef.current]);

    aliveP.forEach((p, idx) => {
      const pos = getCombatantCardPos(p.id, true);
      setTimeout(() => {
        setVfxList(prev => [
          ...prev,
          {
            id: `vfx_op_counter_${Date.now()}_${idx}`,
            type: 'lightning',
            damage: baseCounterDmg,
            x: pos.x,
            y: pos.y,
            duration: 400,
          },
        ]);
      }, idx * 60);
    });

    playerTeamRef.current = updatedP;
    setPlayerTeam(updatedP);

    setActionBanner({
      text: `🛡️ [수성 전술 · ${tType.toUpperCase()}] ${op ? op.name : '수비 오퍼레이터'} ➔ ${tactic.defenseSkillName}!`,
      sub: `${tactic.defenseDesc}${tacticTag}`,
      color: '#ff416c',
    });

    setOppFeverBadges([]);
    oppFeverBadgesRef.current = [];
  }, [oppTactic, getCombatantCardPos]);

  // ⏱️ 카운트다운 타이머
  useEffect(() => {
    SoundManager.getInstance().play('heavy_hit');
    const timer3 = setTimeout(() => {
      setCountdown(2);
      SoundManager.getInstance().play('lightning');
    }, 1000);

    const timer2 = setTimeout(() => {
      setCountdown(1);
      SoundManager.getInstance().play('fire');
    }, 2000);

    const timer1 = setTimeout(() => {
      setCountdown('ENGAGE');
      SoundManager.getInstance().play('crit');
    }, 3000);

    const timerEnd = setTimeout(() => {
      setCountdown(null);
    }, 4100);

    return () => {
      clearTimeout(timer3);
      clearTimeout(timer2);
      clearTimeout(timer1);
      clearTimeout(timerEnd);
    };
  }, []);

  // ── 2. 단일 턴 실행 (공성 루프) ───────────────────────────────────────
  // 패배·퇴각 시 침공 횟수와 퀘스트 기록을 한 번만 반영
  const settledRef = useRef(false);
  const settleLoss = useCallback(() => {
    if (settledRef.current) return;
    settledRef.current = true;
    gm.executeInvasionPlunder(target, false);
  }, [gm, target]);

  const executeSingleTurn = useCallback(async () => {
    if (isProcessingRef.current || settledRef.current) return;
    isProcessingRef.current = true;

    const currentP = [...playerTeamRef.current];
    const currentO = [...oppTeamRef.current];
    const aliveP = currentP.filter(c => c.currentHp > 0);
    const aliveO = currentO.filter(c => {
      if (c.id === 'turret_left') return !turretLeftRef.current.isDestroyed && turretLeftRef.current.currentHp > 0;
      if (c.id === 'turret_right') return !turretRightRef.current.isDestroyed && turretRightRef.current.currentHp > 0;
      if (c.id === 'barrier_hero') return !barrierStateRef.current.isDestroyed && barrierStateRef.current.currentHp > 0;
      return c.currentHp > 0;
    });

    const curBarrier = { ...barrierStateRef.current };
    const curL = { ...turretLeftRef.current };
    const curR = { ...turretRightRef.current };
    const activeSyn = oppSynergiesRef.current;
    const activeMod = oppBarrierModuleRef.current;
    const resistCap = activeSyn.immuneCollapseStage === 2 ? 25 : activeSyn.immuneCollapseStage === 1 ? 38 : 50;

    // 💀 승패 판정 2 (선행 체크): 아군 결사대 3인 전멸 -> 침공 실패 (과부하 자폭 동반 전멸 포함)
    if (aliveP.length === 0) {
      settleLoss();
      setCombatMetrics(Object.values(combatMetricsRef.current));
      setBattleResult({
        win: false,
        reason: '3인 원정 결사대가 모두 쓰러져 차원 보호막을 돌파하지 못했습니다.',
        plunderedAmount: 0,
        rewardCoins: 0,
      });
      SoundManager.getInstance().play('defeat');
      isProcessingRef.current = false;
      return;
    }

    // 🏆 승패 판정 1: 차원 보호막 HP <= 0 -> 공성측 대승리!
    if (curBarrier.currentHp <= 0) {
      settledRef.current = true;
      const result = gm.executeInvasionPlunder(target, true);
      setCombatMetrics(Object.values(combatMetricsRef.current));
      setBattleResult({
        win: true,
        reason: '차원 왜곡 보호막을 돌파하고 영지 핵심부를 함락시켰습니다!',
        plunderedAmount: result.plunderedAmount,
        rewardCoins: 0,
        plunderedItems: result.plunderedItems,
      });
      SoundManager.getInstance().play('victory');
      isProcessingRef.current = false;
      return;
    }

    // 🛡️ 승패 판정 3: 라운드 초과 (7라운드 방어 성공) -> 수성측 승리
    if (Math.floor(currentRoundNumber) > MAX_SIEGE_ROUNDS || currentRoundNumber >= MAX_SIEGE_ROUNDS + 1) {
      settleLoss();
      setCombatMetrics(Object.values(combatMetricsRef.current));
      setBattleResult({
        win: false,
        reason: `제한 라운드(${MAX_SIEGE_ROUNDS}R) 동안 차원 보호막이 방어에 성공하여 침공이 격퇴되었습니다.`,
        plunderedAmount: 0,
        rewardCoins: 0,
      });
      SoundManager.getInstance().play('defeat');
      isProcessingRef.current = false;
      return;
    }

    // 🌟 라운드 전환 훅 (유틸 Lv.15 시간 왜곡 과부하 / 에테르 과충전 4R 고갈 / 나노 매트릭스·성역 재생)
    const curFloorRound = Math.floor(currentRoundNumber);
    if (curFloorRound > lastProcessedRoundRef.current) {
      lastProcessedRoundRef.current = curFloorRound;

      // 1) 유틸 Lv.15 마스터리: 5라운드 진입 시 침입자 전원 현재 MP 20% 소실 + 스킬 쿨타임 +1턴
      if (curFloorRound >= 5 && activeSyn.utilityLv15 && !chronoOverloadUsedRef.current) {
        chronoOverloadUsedRef.current = true;
        aliveP.forEach(p => {
          p.currentMp = Math.max(0, Math.round((p.currentMp || 0) * 0.80));
          Object.keys(p.cooldowns).forEach(k => {
            if ((p.cooldowns[k] || 0) > 0) p.cooldowns[k] += 1;
          });
        });
        setActionBanner({
          text: '🌀 [유틸 Lv.15 · 시간 왜곡 과부하] 5라운드 시간 역류!',
          sub: '침입자 전원의 현재 MP 20%가 증발하고 재사용 대기시간이 +1턴 연장됩니다!',
          color: '#ffd54f',
        });
        SoundManager.getInstance().play('debuff');
      }

      // 2) 에테르 과충전 코어: 4라운드 진입 시 에너지 고갈로 DEF 하락 (-15% / Lv.3 -12%)
      if (curFloorRound >= 4 && activeMod?.id === 'aether_overcharge' && !overchargeDepletedRef.current) {
        overchargeDepletedRef.current = true;
        const dropRatio = activeMod.level === 3 ? 0.12 : 0.15;
        curBarrier.def = Math.max(10, Math.round(curBarrier.def * (1 - dropRatio)));
        barrierStateRef.current = { ...curBarrier };
        setBarrierState({ ...curBarrier });
      }

      // 3) 자가수복 나노 매트릭스 & sustain 성역 재생 버프
      if (!curBarrier.isDestroyed && curBarrier.currentHp > 0) {
        let roundHealAmt = 0;
        if (activeMod?.id === 'nano_matrix') {
          const basePct = activeMod.level === 3 ? 0.06 : activeMod.level === 2 ? 0.048 : 0.035;
          const bothTurretsDead = curL.isDestroyed && curR.isDestroyed;
          roundHealAmt += Math.round(curBarrier.maxHp * basePct * (bothTurretsDead ? 0.5 : 1.0));
        }
        const regenBuff = (curBarrier.statusEffects || []).find(e => e.id === 'barrier_regen_buff');
        if (regenBuff) {
          roundHealAmt += Math.round(curBarrier.maxHp * (regenBuff.value || 0.05));
        }
        if (roundHealAmt > 0) {
          if ((curBarrier.statusEffects || []).some(e => e.id === 'burn')) {
            roundHealAmt = Math.round(roundHealAmt * 0.7);
          }
          curBarrier.currentHp = Math.min(curBarrier.maxHp, curBarrier.currentHp + roundHealAmt);
          barrierStateRef.current = { ...curBarrier };
          setBarrierState({ ...curBarrier });
        }
      }
    }

    // 행동자 선정: 아군 3인과 생존 포탑 중 속도 기반 추첨 (전술 감속 -15% 반영)
    const getEffectiveSpd = (c: InvasionCombatant) =>
      (c.statusEffects || []).some(e => e.id === 'tactical_slow') ? Math.max(4, Math.round(c.spd * 0.85)) : c.spd;
    const allLivingCombatants = [...aliveP, ...aliveO].sort((a, b) => getEffectiveSpd(b) - getEffectiveSpd(a));
    const attacker = allLivingCombatants.length > 0
      ? allLivingCombatants[Math.floor(Math.random() * allLivingCombatants.length)]
      : aliveP[0];
    if (!attacker) {
      isProcessingRef.current = false;
      return;
    }

    setActiveCombatantId(attacker.id);
    const isAttackerPlayer = attacker.isPlayer;
    const invasionDR = getInvasionDRConstant();

    // 수성측 목록 갱신: 이번 턴에 새로 걸린 효과와 거점 HP를 유지하면서 행동자의 MP·쿨타임 변화를 반영
    const commitOppTeam = () => {
      const structures: Record<string, SiegeTargetObject> = {
        turret_left: turretLeftRef.current,
        turret_right: turretRightRef.current,
        barrier_hero: barrierStateRef.current,
      };
      const nextO = oppTeamRef.current.map(c => {
        const base = !isAttackerPlayer && c.id === attacker.id ? attacker : c;
        const st = structures[c.id];
        return st ? { ...base, currentHp: st.currentHp, statusEffects: [...(st.statusEffects || [])] } : base;
      });
      oppTeamRef.current = nextO;
      setOppTeam(nextO);
    };

    let shouldSkipTurn = false;
    const skipReasons: string[] = [];
    let hasDiedFromDot = false;

    // 🔥 상태이상 처리 (PvE BattleScreen.tsx 표준 규격 100% 동일 적용)
    if (attacker.statusEffects && attacker.statusEffects.length > 0) {
      const pos = getCombatantCardPos(attacker.id, attacker.isPlayer);

      attacker.statusEffects = attacker.statusEffects.filter(se => {
        if (se.id === 'freeze') {
          // ❄️ 결빙: 최대 HP 비례 동상 피해(기본 4%, 전술타워 5%) & 방어력 +40% 외피 & 100% 행동 불가(턴 스킵)
          const dot = Math.max(1, Math.round(attacker.maxHp * (se.value ?? 0.04)));
          attacker.currentHp = Math.max(0, attacker.currentHp - dot);
          skipReasons.push('❄️ 극저온 빙결');
          shouldSkipTurn = true;
          SoundManager.getInstance().play('ice');
          setVfxList(prev => [...prev, { id: `vfx_freeze_${Date.now()}_${Math.random()}`, type: 'slash', damage: dot, x: pos.x, y: pos.y, duration: 350 }]);
        } else if (se.id === 'poison') {
          // ☠️ 맹독: 최대 HP 비례 치명적 중독 피해 (기본 14%, 전술타워 18%)
          const dot = Math.max(1, Math.round(attacker.maxHp * (se.value ?? 0.14)));
          attacker.currentHp = Math.max(0, attacker.currentHp - dot);
          SoundManager.getInstance().play('poison');
          setVfxList(prev => [...prev, { id: `vfx_poison_${Date.now()}_${Math.random()}`, type: 'bullet', damage: dot, x: pos.x, y: pos.y, duration: 350 }]);
        } else if (se.id === 'burn') {
          // 🔥 화상: 최대 HP 비례 화염 피해(기본 8%, 전술타워 10%) & 방어력 분쇄
          const dot = Math.max(1, Math.round(attacker.maxHp * (se.value ?? 0.08)));
          attacker.currentHp = Math.max(0, attacker.currentHp - dot);
          SoundManager.getInstance().play('fire');
          setVfxList(prev => [...prev, { id: `vfx_burn_${Date.now()}_${Math.random()}`, type: 'fire', damage: dot, x: pos.x, y: pos.y, duration: 350 }]);
        } else if (se.id === 'bleed') {
          // 🩸 출혈: 최대 HP 7% 지속 피해
          const dot = Math.max(1, Math.round(attacker.maxHp * 0.07));
          attacker.currentHp = Math.max(0, attacker.currentHp - dot);
          SoundManager.getInstance().play('bleed');
          setVfxList(prev => [...prev, { id: `vfx_bleed_${Date.now()}_${Math.random()}`, type: 'slash', damage: dot, x: pos.x, y: pos.y, duration: 350 }]);
        } else if (se.id === 'stun') {
          // ⚡ 기절: 100% 행동 불가(턴 스킵)
          skipReasons.push('⚡ 전자기 기절');
          shouldSkipTurn = true;
          SoundManager.getInstance().play('stun');
        }

        se.duration = (se.duration || 1) - 1;
        return (se.duration || 0) > 0;
      });

      // 포탑 및 성벽 수호자 상태 실시간 동기화
      if (attacker.id === 'turret_left') {
        turretLeftRef.current.statusEffects = [...attacker.statusEffects];
        turretLeftRef.current.currentHp = attacker.currentHp;
        if (attacker.currentHp <= 0) turretLeftRef.current.isDestroyed = true;
        setTurretLeft({ ...turretLeftRef.current });
      } else if (attacker.id === 'turret_right') {
        turretRightRef.current.statusEffects = [...attacker.statusEffects];
        turretRightRef.current.currentHp = attacker.currentHp;
        if (attacker.currentHp <= 0) turretRightRef.current.isDestroyed = true;
        setTurretRight({ ...turretRightRef.current });
      } else if (attacker.id === 'barrier_hero') {
        barrierStateRef.current.statusEffects = [...attacker.statusEffects];
        barrierStateRef.current.currentHp = attacker.currentHp;
        if (attacker.currentHp <= 0) barrierStateRef.current.isDestroyed = true;
        setBarrierState({ ...barrierStateRef.current });
      }

      if (attacker.currentHp <= 0) {
        hasDiedFromDot = true;
      }
    }

    // DoT 지속 피해로 사망 시 즉시 턴 종료
    if (hasDiedFromDot) {
      if (attacker.id === 'turret_left') {
        turretLeftRef.current.isDestroyed = true;
        setTurretLeft({ ...turretLeftRef.current });
      } else if (attacker.id === 'turret_right') {
        turretRightRef.current.isDestroyed = true;
        setTurretRight({ ...turretRightRef.current });
      } else if (attacker.id === 'barrier_hero') {
        barrierStateRef.current.isDestroyed = true;
        setBarrierState({ ...barrierStateRef.current });
      }
      setActionBanner({
        text: `💀 [지속 피해 격멸] ${attacker.name}!`,
        sub: `중독/화상/동상/출혈 등의 치명적인 지속 피해를 견디지 못하고 쓰러졌습니다!`,
        color: '#ff416c',
      });
      setPlayerTeam([...currentP]);
      commitOppTeam();
      setTimeout(() => {
        setActiveCombatantId(null);
        isProcessingRef.current = false;
      }, Math.round(300 / battleSpeed));
      return;
    }

    // 기절 또는 결빙으로 인한 행동 불가 턴 스킵
    if (shouldSkipTurn && skipReasons.length > 0) {
      setActionBanner({
        text: `⚠️ [행동 불가] ${attacker.name}!`,
        sub: `[${skipReasons.join(', ')}] 상태로 인해 이번 턴 아무 행동도 하지 못하고 턴을 넘깁니다!`,
        color: '#ffd54f',
      });
      setPlayerTeam([...currentP]);
      commitOppTeam();
      setTimeout(() => {
        setActiveCombatantId(null);
        isProcessingRef.current = false;
        setCurrentRoundNumber(r => Number((r + 0.1).toFixed(2)));
      }, Math.round(300 / battleSpeed));
      return;
    }

    // ⚡ 유틸 연구 (tier2): 침입자 스킬 마나 소모량 +19% * tier2
    const utilTier2 = isAttackerPlayer ? (oppTowerRef.current?.utility?.tier2 || 0) : 0;
    const manaTaxMult = 1.0 + utilTier2 * 0.19;

    // 사용 가능한 스킬 선택
    const readySkills = (attacker.skills || []).filter(s => {
      if (s.id === 'basic_attack') return true;
      const effectiveCost = Math.round((s.manaCost || 0) * manaTaxMult);
      const cd = attacker.cooldowns[s.id] || 0;
      return cd === 0 && (attacker.currentMp || 0) >= effectiveCost;
    });
    const fallbackBasicSkill: Skill = (attacker.skills || []).find(s => s.id === 'basic_attack') || (attacker.skills && attacker.skills[0]) || {
      id: 'basic_attack',
      name: '기본 공격',
      description: '기본 전투 행동',
      manaCost: 0,
      cooldown: 0,
      targetType: 'single_enemy',
      power: 1.0,
      effectType: 'damage',
      icon: '⚔️',
    };
    const chosenSkill = (readySkills.length > 1 && Math.random() < 0.65
      ? readySkills[Math.floor(Math.random() * (readySkills.length - 1)) + 1]
      : readySkills[0]) || fallbackBasicSkill;

    let spentManaThisTurn = 0;
    if (chosenSkill.id !== 'basic_attack') {
      const effectiveCost = Math.round((chosenSkill.manaCost || 0) * manaTaxMult);
      spentManaThisTurn = effectiveCost;
      attacker.currentMp = Math.max(0, (attacker.currentMp || 0) - effectiveCost);
      attacker.cooldowns[chosenSkill.id] = (chosenSkill.cooldown || 2) + 1;
    }
    Object.keys(attacker.cooldowns).forEach(k => {
      if (k !== chosenSkill.id && attacker.cooldowns[k] > 0) attacker.cooldowns[k] -= 1;
    });

    // 💚×🔮 교차 시너지 [에테르 환류 순환]: 침입자 스킬 시전 시 소모 MP 비례 성벽 재생 (+2단계 시 우측 포탑 MP 회복)
    if (isAttackerPlayer && spentManaThisTurn > 0 && activeSyn.etherRefluxStage > 0 && !curBarrier.isDestroyed) {
      const refluxMult = activeSyn.etherRefluxStage === 2 ? 2.5 : 1.5;
      const refluxCap = activeSyn.etherRefluxStage === 2 ? 450 : 250;
      const refluxHeal = Math.min(refluxCap, Math.round(spentManaThisTurn * refluxMult));
      if (refluxHeal > 0) {
        curBarrier.currentHp = Math.min(curBarrier.maxHp, curBarrier.currentHp + refluxHeal);
        barrierStateRef.current = { ...curBarrier };
        setBarrierState({ ...curBarrier });
      }
      if (activeSyn.etherRefluxStage === 2) {
        oppTeamRef.current = oppTeamRef.current.map(c =>
          c.id === 'turret_right' ? { ...c, currentMp: Math.min(c.maxMp || 120, (c.currentMp || 0) + 10) } : c
        );
      }
    }

    // ─────────────────────────────────────────────────────────────
    // [분기 A] 공성측(아군)의 스킬 및 공격 -> 아군 지원/치유 or 적 성벽·타워 타겟팅 & 디버프 부여!
    // ─────────────────────────────────────────────────────────────
    if (isAttackerPlayer) {
      // 1. 아군 대상 버프/치유/보호막 스킬 판정
      const isSupportSkill =
        ['heal', 'shield', 'buff', 'regen', 'cleanse'].includes(chosenSkill.effectType || '') ||
        ['all_allies', 'single_ally', 'self'].includes(chosenSkill.targetType || '') ||
        (chosenSkill.description && (chosenSkill.description.includes('회복') || chosenSkill.description.includes('보호막') || chosenSkill.description.includes('치유') || chosenSkill.description.includes('아군 전체')) && !chosenSkill.targetType?.includes('enemy'));

      if (isSupportSkill) {
        // [지원/치유/버프 분기]
        let targetAllies: InvasionCombatant[] = [];
        if (chosenSkill.targetType === 'all_allies' || chosenSkill.description?.includes('전체') || chosenSkill.description?.includes('모든 아군')) {
          targetAllies = aliveP;
        } else if (chosenSkill.targetType === 'single_ally') {
          const lowest = aliveP.slice().sort((a, b) => (a.currentHp / a.maxHp) - (b.currentHp / b.maxHp))[0] || attacker;
          targetAllies = [lowest];
        } else {
          targetAllies = [attacker];
        }

        const isHeal = chosenSkill.effectType === 'heal' || chosenSkill.description?.includes('회복') || chosenSkill.description?.includes('치유');
        const isShield = chosenSkill.effectType === 'shield' || chosenSkill.description?.includes('보호막') || chosenSkill.description?.includes('방벽');
        const isAtkBuff = chosenSkill.effectType === 'buff' || (chosenSkill.description?.includes('공격력') && chosenSkill.description?.includes('증가'));
        const isDefBuff = chosenSkill.description?.includes('방어력') && chosenSkill.description?.includes('증가');

        let totalHealed = 0;
        targetAllies.forEach((ally, aIdx) => {
          const allyPos = getCombatantCardPos(ally.id, true);

          if (isHeal) {
            let healAmt = Math.max(25, Math.round(attacker.atk * (chosenSkill.power || 1.3)));
            // ☠️🌫️ 면역 붕괴 2단계: 맹독 상태 침입자는 치유량 -30%
            if (activeSyn.immuneCollapseStage === 2 && (ally.statusEffects || []).some(e => e.id === 'poison')) {
              healAmt = Math.max(10, Math.round(healAmt * 0.70));
            }
            ally.currentHp = Math.min(ally.maxHp, ally.currentHp + healAmt);
            totalHealed += healAmt;
            setVfxList(prev => [
              ...prev,
              {
                id: `vfx_heal_${Date.now()}_${aIdx}`,
                type: 'holy_heal',
                damage: healAmt,
                isHeal: true,
                x: allyPos.x,
                y: allyPos.y,
                duration: 500,
              },
            ]);
            SoundManager.getInstance().play('holy_spell');
          }

          if (isShield) {
            const shieldAmt = Math.max(30, Math.round(attacker.maxHp * 0.25 * (chosenSkill.power || 1.0)));
            applyInvasionStatusEffect(ally, {
              id: 'shield',
              name: '에테르 방벽',
              type: 'buff',
              icon: '🛡️',
              duration: 2,
              value: shieldAmt,
            });
            setVfxList(prev => [
              ...prev,
              {
                id: `vfx_shield_${Date.now()}_${aIdx}`,
                type: 'shield',
                damage: shieldAmt,
                x: allyPos.x,
                y: allyPos.y,
                duration: 400,
              },
            ]);
            SoundManager.getInstance().play('shield');
          }

          if (isAtkBuff) {
            applyInvasionStatusEffect(ally, {
              id: 'buff_atk',
              name: '공격력 증폭',
              type: 'buff',
              icon: '⚔️',
              duration: 2,
              value: 0.25,
            });
            SoundManager.getInstance().play('holy_spell');
          }

          if (isDefBuff) {
            applyInvasionStatusEffect(ally, {
              id: 'buff_def',
              name: '방어력 증폭',
              type: 'buff',
              icon: '🛡️',
              duration: 2,
              value: 0.30,
            });
            SoundManager.getInstance().play('shield');
          }
        });

        const mAttacker = combatMetricsRef.current[attacker.id];
        if (mAttacker) {
          mAttacker.healingDone += totalHealed;
          mAttacker.actionsCount = (mAttacker.actionsCount || 0) + 1;
        }

        addFeverBadge('extra');

        setActionBanner({
          text: `✨ [전술 지원] ${attacker.name}의 ${chosenSkill.name}!`,
          sub: `${targetAllies.map(a => a.name).join(', ')}에게 아군 전술 지원 효과 전개!`,
          color: '#38ef7d',
        });

        setBattleLogs(prev => [
          ...prev.slice(-30),
          {
            round: currentRoundNumber,
            attacker: attacker.name,
            defender: targetAllies.map(a => a.name).join(', '),
            damage: -totalHealed,
            isCrit: false,
            skillName: chosenSkill.name,
            side: 'player',
          },
        ]);

        setPlayerTeam([...currentP]);
      } else {
        // [공격 스킬 분기] -> 포지션 판정(성벽: 후열, 좌우 타워: 전열) 적용 및 타겟팅 & PvE 디버프 부여!
        const availableTargets: SiegeTargetObject[] = [];
        if (!curBarrier.isDestroyed) availableTargets.push(curBarrier);
        if (!curL.isDestroyed) availableTargets.push(curL);
        if (!curR.isDestroyed) availableTargets.push(curR);

        const posBonus = chosenSkill.positionBonus || getEffectivePositionBonus(chosenSkill);
        const aliveFrontTargets = [curL, curR].filter(t => !t.isDestroyed && t.currentHp > 0);
        const isBarrierAlive = !curBarrier.isDestroyed && curBarrier.currentHp > 0;

        const isAoeSkill =
          chosenSkill.targetType === 'all_enemies' ||
          (chosenSkill.description && (
            chosenSkill.description.includes('전체') ||
            chosenSkill.description.includes('모든 적') ||
            chosenSkill.description.includes('광역')
          ));
        let targetsToHit: SiegeTargetObject[] = [];

        if (isAoeSkill && availableTargets.length > 1) {
          // 전열/후열 특정 광역 체크
          const isFrontAoe = chosenSkill.description && (chosenSkill.description.includes('전열') && (chosenSkill.description.includes('전체') || chosenSkill.description.includes('모든')));
          const isBackAoe = chosenSkill.description && (chosenSkill.description.includes('후열') && (chosenSkill.description.includes('전체') || chosenSkill.description.includes('모든')));

          if (isFrontAoe && aliveFrontTargets.length > 0) {
            targetsToHit = aliveFrontTargets;
          } else if (isBackAoe && isBarrierAlive) {
            targetsToHit = [curBarrier];
          } else {
            targetsToHit = availableTargets;
          }
        } else {
          // 단일 타겟팅: 전열/후열 포지션 특화 엄격 적용
          if (posBonus === 'front') {
            // ⚔️ 전열 특화 스킬: 전열(좌/우 타워)을 우선 타격!
            if (aliveFrontTargets.length > 0) {
              const matchedFocus = aliveFrontTargets.find(t => t.id === selectedFocusTargetId);
              targetsToHit = [matchedFocus || aliveFrontTargets[0]];
            } else {
              // 전열 타워가 모두 파괴되었을 때만 후열(차원 왜곡 보호막) 타격
              targetsToHit = isBarrierAlive ? [curBarrier] : [];
            }
          } else if (posBonus === 'back') {
            // 🎯 후열 저격 스킬: 전열 타워를 무시하고 후열(성벽 / 차원 보호막)을 직격 관통!
            if (isBarrierAlive) {
              targetsToHit = [curBarrier];
            } else {
              // 성벽이 파괴되었을 때 남은 전열 타워 타격
              const matchedFocus = aliveFrontTargets.find(t => t.id === selectedFocusTargetId);
              targetsToHit = matchedFocus ? [matchedFocus] : (aliveFrontTargets.length > 0 ? [aliveFrontTargets[0]] : []);
            }
          } else {
            // 🌟 일반 공격 / 전후열 대응: 유저가 선택한 타겟 우선, 파괴 시 기본 타겟
            let targetObj = availableTargets.find(t => t.id === selectedFocusTargetId);
            if (!targetObj || targetObj.isDestroyed) {
              if (aliveFrontTargets.length > 0) {
                targetObj = aliveFrontTargets[0];
              } else {
                targetObj = curBarrier;
              }
            }
            targetsToHit = targetObj ? [targetObj] : (curBarrier ? [curBarrier] : []);
          }
        }

        if (targetsToHit.length > 0) {
          setActiveTargetDefenderId(targetsToHit[0].id);
        }

        let totalDmgDealt = 0;
        let anyCrit = false;
        const allDebuffsApplied: string[] = [];
        const positionBonusLogs: string[] = [];

        // 공격자 공격력 버프/디버프 연산
        let effectiveAtk = attacker.atk;
        const atkBuff = (attacker.statusEffects || []).find(e => e.id === 'buff_atk');
        if (atkBuff) effectiveAtk = Math.round(effectiveAtk * (1 + (atkBuff.value || 0.25)));
        const atkDebuff = (attacker.statusEffects || []).find(e => e.id === 'debuff_atk');
        if (atkDebuff) effectiveAtk = Math.max(10, Math.round(effectiveAtk * (1 - (atkDebuff.value || 0.30))));

        // 🌟 [기본 치명타 확률 및 적중 버프 - PVE 규격 GameManager 연동]
        const magicSchool = chosenSkill.id === 'basic_attack' ? undefined : getSkillMagicSchool(chosenSkill);
        let baseCritRate = gm.getCritChance(attacker.luck, 1); // 0~90 (%)
        if (magicSchool === 'holy') {
          baseCritRate += 30; // ✨ 신성 마법 치명타율 +30%
        }
        if (attacker.classId === 'rogue' && Math.floor(currentRoundNumber) === 1) {
          baseCritRate = 100; // 🎯 도적 1라운드 확정 치명타
        }
        if (attacker.classId === 'gunner' && attacker.position === 'back') {
          baseCritRate += 15;
        }
        if (attacker.classId === 'ghost_sniper' && attacker.position === 'back') {
          baseCritRate += 25;
        }

        const attackerHitBuff = (attacker.statusEffects || []).find(s => s.id === 'buff_hit');
        const attackerHitBonus = attackerHitBuff ? (attackerHitBuff.value || 10) : 0;

        targetsToHit.forEach((targetObj, tIdx) => {
          const isTargetFront = targetObj.id === 'turret_left' || targetObj.id === 'turret_right';
          const isTargetBack = targetObj.id === 'dimensional_barrier';
          const hasAliveFront = aliveFrontTargets.length > 0;

          // 🌟 [적중 / 회피 판정 - PVE 규격 + 위상 은폐막 모듈 회피]
          const isStructure = targetObj.id === 'dimensional_barrier';
          let isEvaded = false;
          if (!isStructure) {
            const targetEvadeBonus = Math.min(70, ((targetObj.luck || 10) * 0.3));
            const hitChance = Math.min(99, Math.max(30, 90 + (attacker.luck * 0.2) + attackerHitBonus - targetEvadeBonus));
            if (Math.random() * 100 > hitChance) {
              isEvaded = true;
            }
          } else if (activeMod?.id === 'phase_cloak') {
            const cloakActiveRound = activeMod.level === 3 ? curFloorRound <= 2 : curFloorRound === 1;
            const cloakEvadePct = activeMod.level >= 2 ? 22 : 15;
            if (cloakActiveRound && Math.random() * 100 < cloakEvadePct) {
              isEvaded = true;
            }
          }

          if (isEvaded) {
            const targetPos = getCombatantCardPos(targetObj.id, false);
            setVfxList(prev => [
              ...prev,
              {
                id: `vfx_evade_${Date.now()}_${tIdx}`,
                type: 'evade',
                damage: 0,
                text: '💨 EVADE',
                x: targetPos.x,
                y: targetPos.y,
                duration: Math.round(350 / battleSpeed),
              },
            ]);
            SoundManager.getInstance().play('evade');
            return;
          }

          // 🌟 [타겟 개별 치명타 롤링 - PVE 규격]
          let targetCritRate = baseCritRate;
          if (posBonus === 'back' && isTargetBack) {
            targetCritRate += 20; // 후열 저격 치명타율 보너스 (+20%)
          }
          if (chosenSkill.id === 'sharp_headshot') targetCritRate += 60;
          if (chosenSkill.id === 'sniper_death_sentence') targetCritRate += 70;
          targetCritRate = Math.min(100, Math.max(5, targetCritRate));

          const isCrit = Math.random() * 100 < targetCritRate;
          if (isCrit) anyCrit = true;

          // 타겟 방어력 연산 (화상 50% 분쇄, 결빙 +40%, 방어 분쇄)
          let targetDef = targetObj.def;
          const targetEffects = targetObj.statusEffects || [];
          if (targetEffects.some(e => e.id === 'burn')) {
            targetDef = Math.round(targetDef * 0.5);
          }
          if (targetEffects.some(e => e.id === 'freeze')) {
            targetDef = Math.round(targetDef * 1.4);
          }
          const defDebuff = targetEffects.find(e => e.id === 'debuff_def');
          if (defDebuff) {
            targetDef = Math.max(5, Math.round(targetDef * (1 - (defDebuff.value || 0.35))));
          }
          const defBuff = targetEffects.find(e => e.id === 'buff_def');
          if (defBuff) {
            targetDef = Math.round(targetDef * (1 + (defBuff.value || 0.25)));
          }

          const aoeMultiplier = targetsToHit.length > 1 ? 0.75 : 1.0;
          const critMultiplier = isCrit ? (attacker.classId === 'ghost_sniper' ? 2.0 : attacker.classId === 'shadow_phantom' ? 2.3 : 1.5) : 1.0;
          let rawDmg = effectiveAtk * (chosenSkill.power || 1.0) * critMultiplier * aoeMultiplier;

          // 🌟 [포지션 판정 보너스 및 페널티 연산 - PvE 규격 동일]
          // 1) 전열 특화 스킬: 전열 거점(좌/우 타워) 타격 시 +25% 피해 증폭
          if (posBonus === 'front') {
            if (isTargetFront) {
              rawDmg = rawDmg * 1.25;
              if (!positionBonusLogs.includes('전열 분쇄(+25%)')) positionBonusLogs.push('전열 분쇄(+25%)');
            }
          }
          // 2) 후열 저격 스킬: 후열 거점(성벽 / 차원 보호막) 타격 시 +20% 피해 증폭
          else if (posBonus === 'back') {
            if (isTargetBack) {
              rawDmg = rawDmg * 1.20;
              if (!positionBonusLogs.includes('후열 저격(+20%)')) positionBonusLogs.push('후열 저격(+20%)');
            }
          }
          // 3) 전열 방호선 엄호 페널티: 살아있는 전열 타워가 있는데 후열(성벽)을 일반/근접 공격으로 타격 시 25% 경감
          else if (isTargetBack && hasAliveFront && posBonus !== 'any') {
            rawDmg = rawDmg * 0.75;
            if (!positionBonusLogs.includes('전열 타워 엄호(-25%)')) positionBonusLogs.push('전열 타워 엄호(-25%)');
          }

          // 🌟 [PVE 던전 10층 규격 방어력 데미지 감소 DR 공식 연동 - K=500]
          let finalDmg = Math.max(15, Math.round(rawDmg * (invasionDR / (targetDef + invasionDR))));

          // 성벽 전용 피해 증감 버프/디버프 및 에테르 과충전 코어 (1~3R 경감)
          if (isStructure) {
            const breachMark = targetEffects.find(e => e.id === 'breach_mark');
            if (breachMark) finalDmg = Math.round(finalDmg * (1 + (breachMark.dmgTakenAmp || 0.20)));
            const nanoCoat = targetEffects.find(e => e.id === 'nano_coating');
            if (nanoCoat) finalDmg = Math.round(finalDmg * (1 - (nanoCoat.dmgReduction || 0.10)));
            if (activeMod?.id === 'aether_overcharge' && curFloorRound <= 3) {
              const earlyReduce = activeMod.level === 3 ? 0.30 : activeMod.level === 2 ? 0.25 : 0.20;
              finalDmg = Math.max(10, Math.round(finalDmg * (1 - earlyReduce)));
            }
          }

          // 보호막(shield) 버프 흡수 연산
          const shieldEff = targetEffects.find(e => e.id === 'shield');
          if (shieldEff && (shieldEff.value || 0) > 0) {
            const absorbed = Math.min(finalDmg, shieldEff.value || 0);
            shieldEff.value = (shieldEff.value || 0) - absorbed;
            finalDmg -= absorbed;
            if (shieldEff.value <= 0) {
              targetObj.statusEffects = targetObj.statusEffects.filter(e => e.id !== 'shield');
            }
          }

          // 대상 체력 감소
          targetObj.currentHp = Math.max(0, targetObj.currentHp - finalDmg);
          if (targetObj.currentHp <= 0) targetObj.isDestroyed = true;
          totalDmgDealt += finalDmg;

          // 🌵 성벽 가시 반사 코어 + counter 가시 성역 버프 반사 피해 처리
          if (isStructure && finalDmg > 0) {
            let reflectRatio = 0;
            if (activeMod?.id === 'thorn_reflect') {
              reflectRatio += activeMod.level === 3 ? 0.18 : activeMod.level === 2 ? 0.14 : 0.10;
            }
            const counterThorns = targetEffects.find(e => e.id === 'counter_thorns');
            if (counterThorns) {
              reflectRatio += counterThorns.value || 0.15;
            }
            if (reflectRatio > 0 && attacker.currentHp > 0) {
              let reflectDmg = Math.max(8, Math.round(finalDmg * reflectRatio));
              const atkShield = (attacker.statusEffects || []).find(e => e.id === 'shield');
              if (atkShield && (atkShield.value || 0) > 0) {
                const abs = Math.min(reflectDmg, atkShield.value || 0);
                atkShield.value = (atkShield.value || 0) - abs;
                reflectDmg -= abs;
                if (atkShield.value <= 0) attacker.statusEffects = attacker.statusEffects.filter(e => e.id !== 'shield');
              }
              if (reflectDmg > 0) {
                attacker.currentHp = Math.max(0, attacker.currentHp - reflectDmg);
                if (combatMetricsRef.current[attacker.id]) combatMetricsRef.current[attacker.id].damageTaken += reflectDmg;
                const atkPos = getCombatantCardPos(attacker.id, true);
                setVfxList(prev => [
                  ...prev,
                  {
                    id: `vfx_thorn_${Date.now()}_${tIdx}`,
                    type: 'slash',
                    damage: reflectDmg,
                    x: atkPos.x,
                    y: atkPos.y,
                    duration: Math.round(300 / battleSpeed),
                  },
                ]);
              }
            }

            // 🛡️ 방어 Lv.10 마스터리 [비상 결계 프로토콜]: 최초 35% 이하 도달 시 최대 HP 15% 긴급 복원 + 2T DEF+25%
            if (
              activeSyn.defenseLv10 &&
              !emergencyProtocolUsedRef.current &&
              targetObj.currentHp > 0 &&
              targetObj.currentHp / targetObj.maxHp <= 0.35
            ) {
              emergencyProtocolUsedRef.current = true;
              const emergencyHeal = Math.round(targetObj.maxHp * 0.15);
              targetObj.currentHp = Math.min(targetObj.maxHp, targetObj.currentHp + emergencyHeal);
              applyInvasionStatusEffect(targetObj, {
                id: 'buff_def',
                name: '비상 결계 방호',
                type: 'buff',
                icon: '🛡️',
                duration: 2,
                value: 0.25,
              }, 3, { skipResistCheck: true });
              if (!positionBonusLogs.includes(`비상결계(+${emergencyHeal.toLocaleString()})`)) {
                positionBonusLogs.push(`비상결계(+${emergencyHeal.toLocaleString()})`);
              }
            }

            // 💥 과부하 자폭 역장 코어: 50% 이하 & 파괴(0 HP) 직전 광역 역장 폭발
            if (activeMod?.id === 'overload_nova') {
              const shouldTriggerHalf = !overloadHalfUsedRef.current && targetObj.currentHp > 0 && targetObj.currentHp / targetObj.maxHp <= 0.50;
              const shouldTriggerFinal = !overloadFinalUsedRef.current && targetObj.currentHp <= 0;
              if (shouldTriggerHalf || shouldTriggerFinal) {
                if (shouldTriggerHalf) overloadHalfUsedRef.current = true;
                if (shouldTriggerFinal) overloadFinalUsedRef.current = true;
                const novaPct = activeMod.level === 3 ? 0.11 : activeMod.level === 2 ? 0.09 : 0.07;
                const novaCap = activeMod.level === 3 ? 850 : activeMod.level === 2 ? 650 : 450;
                const novaDmg = Math.min(novaCap, Math.round(targetObj.maxHp * novaPct));
                aliveP.forEach((p, nIdx) => {
                  let d = novaDmg;
                  const pShield = (p.statusEffects || []).find(e => e.id === 'shield');
                  if (pShield && (pShield.value || 0) > 0) {
                    const abs = Math.min(d, pShield.value || 0);
                    pShield.value = (pShield.value || 0) - abs;
                    d -= abs;
                    if (pShield.value <= 0) p.statusEffects = p.statusEffects.filter(e => e.id !== 'shield');
                  }
                  p.currentHp = Math.max(0, p.currentHp - d);
                  if (activeMod.level === 3) {
                    applyInvasionStatusEffect(p, {
                      id: 'debuff_atk',
                      name: '과부하 출력 약화',
                      type: 'debuff',
                      icon: '💥',
                      duration: 2,
                      value: 0.20,
                    }, 3, { resistCap });
                  }
                  if (combatMetricsRef.current[p.id]) combatMetricsRef.current[p.id].damageTaken += d;
                  const pPos = getCombatantCardPos(p.id, true);
                  setVfxList(prev => [
                    ...prev,
                    {
                      id: `vfx_nova_${Date.now()}_${nIdx}`,
                      type: 'fire',
                      damage: d,
                      isCrit: true,
                      x: pPos.x,
                      y: pPos.y,
                      duration: 450,
                    },
                  ]);
                });
                SoundManager.getInstance().play('boss_skill');
                if (!positionBonusLogs.includes(`과부하자폭(${novaDmg})`)) {
                  positionBonusLogs.push(`과부하자폭(${novaDmg})`);
                }
              }
            }
          }

          // 🌟 PvE 표준 상태이상 및 디버프 성벽/타워 부여 판정 (행운 비례 저항 시스템 연동)
          const sName = (chosenSkill.name || '').toLowerCase();
          const sId = (chosenSkill.id || '').toLowerCase();
          const sDesc = (chosenSkill.description || '').toLowerCase();

          // 1. 🔥 화상 (Burn)
          const isBurn = chosenSkill.effectType === 'burn' || sId.includes('flame') || sId.includes('burn') || sId.includes('meteor') || sName.includes('화염') || sName.includes('화상') || sDesc.includes('화염') || sDesc.includes('화상');
          if (isBurn) {
            const res = applyInvasionStatusEffect(targetObj, {
              id: 'burn',
              name: '작열 화상',
              type: 'debuff',
              icon: '🔥',
              duration: chosenSkill.statusDuration || 2,
              value: 0.08,
            });
            if (res.resisted) {
              if (!allDebuffsApplied.includes('🛡️화상저항')) allDebuffsApplied.push('🛡️화상저항');
            } else {
              if (!allDebuffsApplied.includes('🔥화상')) allDebuffsApplied.push('🔥화상');
            }
          }

          // 2. ☠️ 중독 (Poison)
          const isPoison = chosenSkill.effectType === 'poison' || sId.includes('poison') || sName.includes('독') || sDesc.includes('중독');
          if (isPoison) {
            const res = applyInvasionStatusEffect(targetObj, {
              id: 'poison',
              name: '맹독 부식',
              type: 'debuff',
              icon: '☠️',
              duration: chosenSkill.statusDuration || 3,
              value: 0.14,
            });
            if (res.resisted) {
              if (!allDebuffsApplied.includes('🛡️중독저항')) allDebuffsApplied.push('🛡️중독저항');
            } else {
              if (!allDebuffsApplied.includes('☠️중독')) allDebuffsApplied.push('☠️중독');
            }
          }

          // 3. ❄️ 결빙 (Freeze)
          const isFreeze = chosenSkill.effectType === 'freeze' || sId.includes('freeze') || sId.includes('blizzard') || sName.includes('빙결') || sName.includes('냉각') || sName.includes('눈보라') || sDesc.includes('빙결') || sDesc.includes('냉각') || sDesc.includes('동상');
          if (isFreeze) {
            const res = applyInvasionStatusEffect(targetObj, {
              id: 'freeze',
              name: '극저온 동결',
              type: 'debuff',
              icon: '❄️',
              duration: chosenSkill.statusDuration || 2,
              value: 0.04,
            });
            if (res.resisted) {
              if (!allDebuffsApplied.includes('🛡️결빙저항')) allDebuffsApplied.push('🛡️결빙저항');
            } else {
              if (!allDebuffsApplied.includes('❄️결빙')) allDebuffsApplied.push('❄️결빙');
            }
          }

          // 4. 💫 기절 (Stun)
          const isStun = chosenSkill.effectType === 'stun' || sDesc.includes('기절') || sDesc.includes('속박');
          if (isStun) {
            const res = applyInvasionStatusEffect(targetObj, {
              id: 'stun',
              name: '기절 무력화',
              type: 'debuff',
              icon: '💫',
              duration: chosenSkill.statusDuration || 1,
            });
            if (res.resisted) {
              if (!allDebuffsApplied.includes('🛡️기절저항')) allDebuffsApplied.push('🛡️기절저항');
            } else {
              if (!allDebuffsApplied.includes('💫기절')) allDebuffsApplied.push('💫기절');
            }
          }

          // 5. 🛡️⬇️ 방어력 분쇄 (debuff_def)
          const isDefDebuff = chosenSkill.effectType === 'debuff' || chosenSkill.effectType === 'debuff_def' || (sDesc.includes('방어력') && (sDesc.includes('분쇄') || sDesc.includes('감소') || sDesc.includes('파쇄') || sDesc.includes('약화')));
          if (isDefDebuff) {
            const res = applyInvasionStatusEffect(targetObj, {
              id: 'debuff_def',
              name: '방어력 분쇄',
              type: 'debuff',
              icon: '🛡️',
              duration: chosenSkill.statusDuration || 3,
              value: 0.35,
            });
            if (res.resisted) {
              if (!allDebuffsApplied.includes('🛡️방어저항')) allDebuffsApplied.push('🛡️방어저항');
            } else {
              if (!allDebuffsApplied.includes('🛡️방어분쇄')) allDebuffsApplied.push('🛡️방어분쇄');
            }
          }

          // 6. ⚔️⬇️ 공격력 약화 (debuff_atk)
          const isAtkDebuff = chosenSkill.effectType === 'debuff_atk' || (sDesc.includes('공격력') && (sDesc.includes('감소') || sDesc.includes('약화')));
          if (isAtkDebuff) {
            const res = applyInvasionStatusEffect(targetObj, {
              id: 'debuff_atk',
              name: '공격력 약화',
              type: 'debuff',
              icon: '⚔️',
              duration: chosenSkill.statusDuration || 2,
              value: 0.30,
            });
            if (res.resisted) {
              if (!allDebuffsApplied.includes('🛡️공격저항')) allDebuffsApplied.push('🛡️공격저항');
            } else {
              if (!allDebuffsApplied.includes('⚔️공격감소')) allDebuffsApplied.push('⚔️공격감소');
            }
          }

          // 7. 🩸 출혈 (Bleed)
          const isBleed = chosenSkill.effectType === 'bleed' || sName.includes('출혈') || sDesc.includes('출혈');
          if (isBleed) {
            const res = applyInvasionStatusEffect(targetObj, {
              id: 'bleed',
              name: '치명 출혈',
              type: 'debuff',
              icon: '🩸',
              duration: chosenSkill.statusDuration || 3,
              value: 0.07,
            });
            if (res.resisted) {
              if (!allDebuffsApplied.includes('🛡️출혈저항')) allDebuffsApplied.push('🛡️출혈저항');
            } else {
              if (!allDebuffsApplied.includes('🩸출혈')) allDebuffsApplied.push('🩸출혈');
            }
          }

          // 거점 상태 동기화
          if (targetObj.id === 'dimensional_barrier') {
            barrierStateRef.current = { ...targetObj };
            setBarrierState({ ...targetObj });
            setIsBarrierHit(true);
            setTimeout(() => setIsBarrierHit(false), 350);
            oppTeamRef.current = oppTeamRef.current.map(c => c.id === 'barrier_hero' ? { ...c, currentHp: targetObj.currentHp, statusEffects: [...targetObj.statusEffects] } : c);
            setOppTeam([...oppTeamRef.current]);
          } else if (targetObj.id === 'turret_left') {
            turretLeftRef.current = { ...targetObj };
            setTurretLeft({ ...targetObj });
            oppTeamRef.current = oppTeamRef.current.map(c => c.id === 'turret_left' ? { ...c, currentHp: targetObj.currentHp, statusEffects: [...targetObj.statusEffects] } : c);
            setOppTeam([...oppTeamRef.current]);
          } else if (targetObj.id === 'turret_right') {
            turretRightRef.current = { ...targetObj };
            setTurretRight({ ...targetObj });
            oppTeamRef.current = oppTeamRef.current.map(c => c.id === 'turret_right' ? { ...c, currentHp: targetObj.currentHp, statusEffects: [...targetObj.statusEffects] } : c);
            setOppTeam([...oppTeamRef.current]);
          }

          const targetPos = getCombatantCardPos(targetObj.id, false);
          setVfxList(prev => [
            ...prev,
            {
              id: `vfx_hit_${Date.now()}_${tIdx}`,
              type: isCrit ? 'crit_slash' : 'slash',
              damage: finalDmg,
              isCrit,
              x: targetPos.x,
              y: targetPos.y,
              duration: Math.round(350 / battleSpeed),
            },
          ]);
          gm.emit('battleHitEffect', {
            x: targetPos.x,
            y: targetPos.y,
            color: 0xc8aa6e,
            isCrit,
            type: isCrit ? 'crit_slash' : 'slash',
          });
        });

        // 메트릭스 업데이트
        const mAttacker = combatMetricsRef.current[attacker.id];
        if (mAttacker) {
          mAttacker.damageDealt += totalDmgDealt;
          mAttacker.actionsCount = (mAttacker.actionsCount || 0) + 1;
          if (anyCrit) mAttacker.critCount += 1;
        }

        // 피버 뱃지 적립
        if (anyCrit) addFeverBadge('crit');
        else if (chosenSkill.id !== 'basic_attack') addFeverBadge('extra');
        else addFeverBadge('break');

        // 🌟 아군 시전자 포지션 연계 보너스 (PvE 동일)
        if (posBonus === 'front' && attacker.position === 'front' && totalDmgDealt > 0) {
          const shieldAmt = Math.max(15, Math.floor(totalDmgDealt * 0.25));
          applyInvasionStatusEffect(attacker, {
            id: 'shield',
            name: '전열 돌격 방벽',
            type: 'buff',
            icon: '🛡️',
            duration: 2,
            value: shieldAmt,
          });
          if (!positionBonusLogs.includes('전열 돌격 방벽')) positionBonusLogs.push('전열 돌격 방벽');
        } else if (posBonus === 'back' && attacker.position === 'back' && chosenSkill.id !== 'basic_attack') {
          const refundMp = Math.max(1, Math.floor((chosenSkill.manaCost || 0) * 0.35));
          if (refundMp > 0) {
            attacker.currentMp = Math.min(attacker.maxMp, attacker.currentMp + refundMp);
            if (!positionBonusLogs.includes(`후열 마나환급(+${refundMp})`)) positionBonusLogs.push(`후열 마나환급(+${refundMp})`);
          }
        }

        // 연출 배너
        const targetNames = targetsToHit.map(t => t.id === 'dimensional_barrier' ? '🛡️ 차원 보호막(후열)' : `🗼 ${t.name}(전열)`).join(', ');
        const posBonusNotice = positionBonusLogs.length > 0 ? ` [${positionBonusLogs.join(', ')}]` : '';
        const debuffNotice = allDebuffsApplied.length > 0 ? ` [디버프: ${allDebuffsApplied.join(', ')}]` : '';
        setActionBanner({
          text: `⚔️ [공성 돌격] ${attacker.name}의 ${chosenSkill.name}!`,
          sub: `${targetNames}에 총 ${totalDmgDealt.toLocaleString()}의 공성 타격! ${anyCrit ? '💥 치명타 작열!' : ''}${posBonusNotice}${debuffNotice}`,
          color: '#c8aa6e',
        });

        // 실시간 교전 정보 패널 업데이트
        const primaryTarget = targetsToHit[0];
        if (primaryTarget) {
          setClashData({
            attacker: { ...attacker },
            defender: {
              name: primaryTarget.name,
              icon: primaryTarget.icon,
              className: primaryTarget.id === 'dimensional_barrier' ? '차원 절대 방어막 (후열)' : '영지 방어 포탑 (전열)',
              level: target.gateLevel,
              currentHp: primaryTarget.currentHp,
              maxHp: primaryTarget.maxHp,
              currentMp: 0,
              maxMp: 0,
              def: primaryTarget.def,
              classId: 'tactical_tower',
              position: primaryTarget.id === 'dimensional_barrier' ? 'back' : 'front',
            },
            skill: chosenSkill,
            damage: totalDmgDealt,
            isCrit: anyCrit,
            isPlayerAttacking: true,
          });
          setIsClashZoomed(true);
        }

        SoundManager.getInstance().play(anyCrit ? 'crit' : 'heavy_hit');

        setBattleLogs(prev => [
          ...prev.slice(-30),
          {
            round: currentRoundNumber,
            attacker: attacker.name,
            defender: targetNames,
            damage: totalDmgDealt,
            isCrit: anyCrit,
            skillName: `${chosenSkill.name}${posBonusNotice}${debuffNotice}`,
            side: 'player',
          },
        ]);
      }
    }

    // ─────────────────────────────────────────────────────────────
    // [분기 B] 수성측(포탑)의 턴 -> 좌측 화력 포탑 / 우측 전술 지원 포탑 행동 분기
    // ─────────────────────────────────────────────────────────────
    else {
      // 🛡️ 차원 왜곡 보호막 디버프 DoT 처리 (수성측 턴 개시 시 일괄 정산)
      const curB = barrierStateRef.current;
      // 성벽 수호자 본인의 턴은 위의 공통 상태이상 처리에서 이미 정산됨
      if (attacker.id !== 'barrier_hero' && curB && !curB.isDestroyed && curB.statusEffects && curB.statusEffects.length > 0) {
        let bDotTotal = 0;
        curB.statusEffects = curB.statusEffects.filter(se => {
          let dot = 0;
          if (se.id === 'burn') {
            dot = Math.max(1, Math.round(curB.maxHp * 0.08));
            SoundManager.getInstance().play('fire');
            setVfxList(prev => [...prev, { id: `vfx_b_burn_${Date.now()}_${Math.random()}`, type: 'fire', damage: dot, x: 50, y: 38, duration: 400 }]);
          } else if (se.id === 'poison') {
            dot = Math.max(1, Math.round(curB.maxHp * 0.14));
            SoundManager.getInstance().play('poison');
            setVfxList(prev => [...prev, { id: `vfx_b_poison_${Date.now()}_${Math.random()}`, type: 'bullet', damage: dot, x: 50, y: 38, duration: 400 }]);
          } else if (se.id === 'bleed') {
            dot = Math.max(1, Math.round(curB.maxHp * 0.07));
            SoundManager.getInstance().play('bleed');
            setVfxList(prev => [...prev, { id: `vfx_b_bleed_${Date.now()}_${Math.random()}`, type: 'slash', damage: dot, x: 50, y: 38, duration: 400 }]);
          } else if (se.id === 'freeze') {
            dot = Math.max(1, Math.round(curB.maxHp * 0.04));
            SoundManager.getInstance().play('ice');
            setVfxList(prev => [...prev, { id: `vfx_b_freeze_${Date.now()}_${Math.random()}`, type: 'slash', damage: dot, x: 50, y: 38, duration: 400 }]);
          }
          if (dot > 0) {
            curB.currentHp = Math.max(0, curB.currentHp - dot);
            bDotTotal += dot;
          }
          se.duration = (se.duration || 1) - 1;
          return (se.duration || 0) > 0;
        });

        if (curB.currentHp <= 0) {
          curB.isDestroyed = true;
        }
        barrierStateRef.current = { ...curB };
        setBarrierState({ ...curB });
        oppTeamRef.current = oppTeamRef.current.map(c => c.id === 'barrier_hero' ? { ...c, currentHp: curB.currentHp } : c);
        setOppTeam([...oppTeamRef.current]);
        if (bDotTotal > 0) {
          setIsBarrierHit(true);
          setTimeout(() => setIsBarrierHit(false), 300);
        }
        // 지속 피해로 성벽이 무너지면 수성측은 더 행동하지 못하고 다음 판정에서 공성측이 승리
        if (curB.isDestroyed) {
          commitOppTeam();
          setTimeout(() => {
            setActiveCombatantId(null);
            isProcessingRef.current = false;
          }, Math.round(300 / battleSpeed));
          return;
        }
      }

      if (aliveP.length === 0) {
        isProcessingRef.current = false;
        return;
      }

      const opTrait = oppOperatorRef.current?.trait || '';
      const opRole = oppOperatorRef.current?.role || '';
      const heroTrait = attacker.trait || '';
      const heroRole = attacker.role || '';

      // 🔥×❄️ 교차 시너지 [열충격 폭발] 헬퍼: 화상 + 결빙 동시 보유 시 고정 피해 (+2단계 버프 해제)
      const tryTriggerThermalShock = (defender: InvasionCombatant): string => {
        if (activeSyn.thermalShockStage <= 0 || defender.currentHp <= 0) return '';
        const hasBurn = (defender.statusEffects || []).some(e => e.id === 'burn');
        const hasFreeze = (defender.statusEffects || []).some(e => e.id === 'freeze');
        if (!hasBurn || !hasFreeze) return '';
        const pct = activeSyn.thermalShockStage === 2 ? 0.12 : 0.08;
        const cap = activeSyn.thermalShockStage === 2 ? 950 : 600;
        const shockDmg = Math.min(cap, Math.max(40, Math.round(defender.currentHp * pct)));
        defender.currentHp = Math.max(0, defender.currentHp - shockDmg);
        if (activeSyn.thermalShockStage === 2) {
          defender.statusEffects = (defender.statusEffects || []).filter(e => e.id !== 'buff_atk' && e.id !== 'buff_def');
        }
        if (combatMetricsRef.current[defender.id]) combatMetricsRef.current[defender.id].damageTaken += shockDmg;
        const dPos = getCombatantCardPos(defender.id, true);
        setVfxList(prev => [
          ...prev,
          {
            id: `vfx_thermal_${Date.now()}_${Math.random()}`,
            type: 'fire',
            damage: shockDmg,
            isCrit: true,
            x: dPos.x,
            y: dPos.y,
            duration: Math.round(400 / battleSpeed),
          },
        ]);
        return ` [🔥❄️열충격+${shockDmg}]`;
      };

      // ─────────────────────────────────────────────────────────
      // 1) 좌측 전술 화력 포탑 (leftTurretMode 연동 + 공격 Lv.10/Lv.15 마스터리 + 교차 시너지)
      // ─────────────────────────────────────────────────────────
      if (attacker.id === 'turret_left') {
        const lMode = leftTurretModeRef.current;
        const hasLowHpTarget = aliveP.some(p => p.currentHp / p.maxHp <= 0.40);
        const isFocusFire =
          lMode === 'focus_bombard'
            ? true
            : lMode === 'slow_field'
            ? false
            : hasLowHpTarget; // balanced: HP 40% 이하 빈사 타겟 있으면 집중 사격

        let effectiveTurretAtk = attacker.atk;
        const atkBuffSelf = (attacker.statusEffects || []).find(e => e.id === 'buff_atk');
        if (atkBuffSelf) effectiveTurretAtk = Math.round(effectiveTurretAtk * (1 + (atkBuffSelf.value || 0.35)));
        const atkDebuff = (attacker.statusEffects || []).find(e => e.id === 'debuff_atk');
        if (atkDebuff) effectiveTurretAtk = Math.max(10, Math.round(effectiveTurretAtk * (1 - (atkDebuff.value || 0.30))));

        // 모드-성향 시너지 (+10% ATK)
        const modeTraitBonus =
          (lMode === 'focus_bombard' && ['투사', '그림자', '혈통', '암살', '저격'].some(k => heroTrait.includes(k))) ||
          (lMode === 'slow_field' && ['비전', '신속', '달인', '감속'].some(k => heroTrait.includes(k)))
            ? 1.10
            : 1.0;

        const atkBuffTier = oppTowerRef.current?.attack?.tier1 || 0;
        const trinityDmgMult = activeSyn.arkTrinityStage >= 1 ? 1.10 : 1.0;
        const atkBuffMult = (1.0 + atkBuffTier * 0.18) * modeTraitBonus * trinityDmgMult;
        const burnTier = oppTowerRef.current?.attack?.tier2 || 0;
        const modeStatusBonus = lMode === 'focus_bombard' ? 0.10 : 0;
        const burnChance = burnTier > 0 ? Math.min(1.0, burnTier * 0.22 + modeStatusBonus) : 0;
        const poisonTier = oppTowerRef.current?.attack?.tier3 || 0;
        const poisonChance = poisonTier > 0 ? Math.min(1.0, poisonTier * 0.24 + modeStatusBonus) : 0;

        // 🌟 [방어 타워 치명타율] (balanced 모드 상황 전환 시 +15%p)
        const balancedCritBonus = lMode === 'balanced' && hasLowHpTarget ? 15 : 0;
        const turretCritRate = Math.min(65, Math.max(5, gm.getCritChance(attacker.luck, 1) + balancedCritBonus));
        const isCrit = Math.random() * 100 < turretCritRate;

        // 공격 Lv.10 마스터리: 3턴 주기 이중 화력 시퀀스 (기본 위력 65% 추가 포격)
        leftTurretTurnCountRef.current += 1;
        const isTwinVolley = activeSyn.attackLv10 && leftTurretTurnCountRef.current % 3 === 0;
        const volleyMult = isTwinVolley ? 1.65 : 1.0;
        const twinVolleyTag = isTwinVolley ? ' [💥이중포격]' : '';

        // 공격 Lv.15 마스터리 [초열 임계 포화] 적용 헬퍼
        const computeLeftDmg = (defender: InvasionCombatant, baseCoeff: number, critMult: number): number => {
          const effects = defender.statusEffects || [];
          const hasBurn = effects.some(e => e.id === 'burn');
          const hasPoison = effects.some(e => e.id === 'poison');
          const dotCount = (hasBurn ? 1 : 0) + (hasPoison ? 1 : 0);
          const meltdownAmp = activeSyn.attackLv15 && dotCount > 0 ? 1.0 + dotCount * 0.15 : 1.0;
          const rawDmg = effectiveTurretAtk * baseCoeff * critMult * atkBuffMult * meltdownAmp * volleyMult;

          let effectiveDef = defender.def;
          const burnEff = effects.find(e => e.id === 'burn');
          if (burnEff) effectiveDef = Math.round(effectiveDef * (1 - (burnEff.defShred ?? 0.5)));
          if (effects.some(e => e.id === 'freeze')) effectiveDef = Math.round(effectiveDef * 1.4);
          if (activeSyn.attackLv15 && dotCount > 0) {
            effectiveDef = Math.round(effectiveDef * 0.75); // Lv.15: DoT 대상 방어력 25% 추가 무시
          }
          return Math.max(15, Math.round(rawDmg * (invasionDR / (effectiveDef + invasionDR))));
        };

        if (isFocusFire) {
          // [약점 집중 사격] (focus_bombard: 1.55 / balanced: 1.45)
          const targetDefender = aliveP.slice().sort((a, b) => (a.currentHp / a.maxHp) - (b.currentHp / b.maxHp))[0] || aliveP[0];
          setActiveTargetDefenderId(targetDefender.id);

          const singleCoeff = lMode === 'focus_bombard' ? 1.55 : 1.45;
          const finalDmg = damageInvasionHero(targetDefender, computeLeftDmg(targetDefender, singleCoeff, isCrit ? 1.5 : 1.0));

          let debuffSuffix = '';
          if (burnTier > 0 && Math.random() < burnChance) {
            const res = applyInvasionStatusEffect(targetDefender, {
              id: 'burn',
              name: '작열 화상',
              type: 'debuff',
              icon: '🔥',
              duration: 2,
              value: 0.10,
              defShred: 0.60,
            }, 5, { resistCap });
            if (res.resisted) {
              debuffSuffix += ` [🛡️화상저항(🍀${targetDefender.luck})]`;
              SoundManager.getInstance().play('shield');
            } else {
              debuffSuffix += ' [🔥화상]';
              debuffSuffix += tryTriggerThermalShock(targetDefender);
            }
          }

          if (poisonTier > 0 && Math.random() < poisonChance) {
            const res = applyInvasionStatusEffect(targetDefender, {
              id: 'poison',
              name: '맹독 부식',
              type: 'debuff',
              icon: '☠️',
              duration: 3,
              value: 0.18,
            }, 5, { resistCap });
            if (res.resisted) {
              debuffSuffix += ` [🛡️맹독저항(🍀${targetDefender.luck})]`;
              SoundManager.getInstance().play('shield');
            } else {
              debuffSuffix += ' [☠️중독]';
            }
          }

          const mAttacker = combatMetricsRef.current[attacker.id];
          if (mAttacker) {
            mAttacker.damageDealt += finalDmg;
            mAttacker.actionsCount = (mAttacker.actionsCount || 0) + 1;
            if (isCrit) mAttacker.critCount += 1;
            if (targetDefender.currentHp <= 0) mAttacker.kills += 1;
          }
          const mDefender = combatMetricsRef.current[targetDefender.id];
          if (mDefender) mDefender.damageTaken += finalDmg;

          if (isCrit) addOppFeverBadge('crit');
          else addOppFeverBadge('break');

          setActionBanner({
            text: `🎯 [약점 집중 사격${isCrit ? ' · 치명타!' : ''}] ${attacker.name}${twinVolleyTag}!`,
            sub: `가장 취약한 [${targetDefender.name}]에게 집중 화력 포화 (${finalDmg.toLocaleString()} 피해)${debuffSuffix}!`,
            color: '#ff5722',
          });

          setClashData({
            attacker: { ...attacker },
            defender: { ...targetDefender },
            skill: { ...chosenSkill, name: `약점 집중 사격${twinVolleyTag}` },
            damage: finalDmg,
            isCrit,
            isPlayerAttacking: false,
          });
          setIsClashZoomed(true);

          const defPos = getCombatantCardPos(targetDefender.id, true);
          setVfxList(prev => [
            ...prev,
            {
              id: `vfx_focus_strike_${Date.now()}`,
              type: 'bullet',
              damage: finalDmg,
              isCrit,
              x: defPos.x,
              y: defPos.y,
              duration: Math.round(350 / battleSpeed),
            },
          ]);
          gm.emit('battleHitEffect', {
            x: defPos.x,
            y: defPos.y,
            color: 0xff3d00,
            isCrit,
            type: 'bullet',
          });
          SoundManager.getInstance().play(isCrit ? 'crit' : 'heavy_hit');

          setBattleLogs(prev => [
            ...prev.slice(-30),
            {
              round: currentRoundNumber,
              attacker: attacker.name,
              defender: targetDefender.name,
              damage: finalDmg,
              isCrit,
              skillName: `약점 집중 사격${twinVolleyTag}${debuffSuffix}`,
              side: 'enemy',
            },
          ]);
        } else {
          // [전탄 광역 폭격] (slow_field: 0.78 + 전술감속 / balanced: 0.72)
          let totalDmg = 0;
          let anyBurnApplied = false;
          let anyPoisonApplied = false;
          let anyBurnResisted = false;
          let anyPoisonResisted = false;
          let anyThermal = false;
          const aoeCoeff = lMode === 'slow_field' ? 0.78 : 0.72;

          aliveP.forEach((defender, idx) => {
            const finalDmg = damageInvasionHero(defender, computeLeftDmg(defender, aoeCoeff, isCrit ? 1.35 : 1.0));
            totalDmg += finalDmg;

            if (lMode === 'slow_field') {
              applyInvasionStatusEffect(defender, {
                id: 'tactical_slow',
                name: '감속 억제탄',
                type: 'debuff',
                icon: '❄️',
                duration: 1,
                value: 0.15,
              }, 2, { resistCap });
            }

            if (burnTier > 0 && Math.random() < burnChance) {
              const res = applyInvasionStatusEffect(defender, {
                id: 'burn',
                name: '작열 화상',
                type: 'debuff',
                icon: '🔥',
                duration: 2,
                value: 0.10,
                defShred: 0.60,
              }, 5, { resistCap });
              if (res.resisted) {
                anyBurnResisted = true;
              } else {
                anyBurnApplied = true;
                if (tryTriggerThermalShock(defender)) anyThermal = true;
              }
            }

            if (poisonTier > 0 && Math.random() < poisonChance) {
              const res = applyInvasionStatusEffect(defender, {
                id: 'poison',
                name: '맹독 부식',
                type: 'debuff',
                icon: '☠️',
                duration: 3,
                value: 0.18,
              }, 5, { resistCap });
              if (res.resisted) {
                anyPoisonResisted = true;
              } else {
                anyPoisonApplied = true;
              }
            }

            const mDef = combatMetricsRef.current[defender.id];
            if (mDef) mDef.damageTaken += finalDmg;
            if (defender.currentHp <= 0) {
              const mAtk = combatMetricsRef.current[attacker.id];
              if (mAtk) mAtk.kills += 1;
            }

            const defPos = getCombatantCardPos(defender.id, true);
            setVfxList(prev => [
              ...prev,
              {
                id: `vfx_aoe_strike_${defender.id}_${Date.now()}_${idx}`,
                type: 'bullet',
                damage: finalDmg,
                isCrit,
                x: defPos.x,
                y: defPos.y,
                duration: Math.round(350 / battleSpeed),
              },
            ]);
            gm.emit('battleHitEffect', {
              x: defPos.x,
              y: defPos.y,
              color: 0xff6d00,
              isCrit,
              type: 'bullet',
            });
          });

          const mAttacker = combatMetricsRef.current[attacker.id];
          if (mAttacker) {
            mAttacker.damageDealt += totalDmg;
            mAttacker.actionsCount = (mAttacker.actionsCount || 0) + 1;
            if (isCrit) mAttacker.critCount += 1;
          }

          if (isCrit) addOppFeverBadge('crit');
          else addOppFeverBadge('break');

          const modeTag = lMode === 'slow_field' ? ' [❄️감속억제]' : '';
          const thermalTag = anyThermal ? ' [🔥❄️열충격]' : '';
          const debuffMsg =
            modeTag +
            twinVolleyTag +
            thermalTag +
            (anyBurnApplied ? ' [🔥화상]' : anyBurnResisted ? ' [🛡️화상저항]' : '') +
            (anyPoisonApplied ? ' [🧪중독]' : anyPoisonResisted ? ' [🛡️중독저항]' : '');

          setActionBanner({
            text: `🚀 [${lMode === 'slow_field' ? '감속 억제 포격' : '전탄 광역 폭격'}${isCrit ? ' · 융단폭격!' : ''}] ${attacker.name}!`,
            sub: `침공 결사대 전원에게 일제 폭격 (총 ${totalDmg.toLocaleString()} 피해)${debuffMsg}!`,
            color: lMode === 'slow_field' ? '#40c4ff' : '#ff6d00',
          });

          SoundManager.getInstance().play('heavy_hit');

          setBattleLogs(prev => [
            ...prev.slice(-30),
            {
              round: currentRoundNumber,
              attacker: attacker.name,
              defender: '결사대 전원',
              damage: totalDmg,
              isCrit,
              skillName: `${lMode === 'slow_field' ? '감속 억제탄' : '전탄 광역 폭격'}${debuffMsg}`,
              side: 'enemy',
            },
          ]);
        }
      }

      // ─────────────────────────────────────────────────────────
      // 2) 우측 전술 지원 포탑 (rightTurretMode 연동 + 방어 Lv.15 성역 + 교차 시너지)
      // ─────────────────────────────────────────────────────────
      else if (attacker.id === 'turret_right') {
        const rMode = rightTurretModeRef.current;
        const manaCost = 15;
        const currentMp = attacker.currentMp || 0;
        const isMpSufficient = currentMp >= manaCost;

        if (isMpSufficient) {
          attacker.currentMp = Math.max(0, currentMp - manaCost);
        } else {
          attacker.currentMp = Math.min(attacker.maxMp || 120, currentMp + 45);
        }

        const tactCritRate = Math.min(60, Math.max(5, gm.getCritChance(attacker.luck, 1) + 10));
        const isTactCrit = Math.random() * 100 < tactCritRate;
        const trinityPowerMult = activeSyn.arkTrinityStage >= 1 ? 1.10 : 1.0;
        const tactPowerMult = (isTactCrit ? 1.35 : 1.0) * (isMpSufficient ? 1.0 : 0.6) * trinityPowerMult;

        let effectiveTurretAtk = attacker.atk;
        const atkBuffSelf = (attacker.statusEffects || []).find(e => e.id === 'buff_atk');
        if (atkBuffSelf) effectiveTurretAtk = Math.round(effectiveTurretAtk * (1 + (atkBuffSelf.value || 0.35)));
        const atkDebuff = (attacker.statusEffects || []).find(e => e.id === 'debuff_atk');
        if (atkDebuff) effectiveTurretAtk = Math.max(10, Math.round(effectiveTurretAtk * (1 - (atkDebuff.value || 0.30))));

        const defTier1 = oppTowerRef.current?.defense?.tier1 || 0;
        const stunTier = oppTowerRef.current?.defense?.tier2 || 0;
        const freezeTier = oppTowerRef.current?.defense?.tier3 || 0;
        const healBonusMult = (1.0 + defTier1 * 0.24) * (rMode === 'barrier_regen' ? 1.15 : 1.0);

        const curBarrier = { ...barrierStateRef.current };
        const curLeft = { ...turretLeftRef.current };
        const curRight = { ...turretRightRef.current };
        const barrierHpRatio = curBarrier.currentHp / curBarrier.maxHp;
        const leftHpRatio = curLeft.maxHp > 0 ? (curLeft.currentHp / curLeft.maxHp) : 1;

        const repairThresholdB = rMode === 'barrier_regen' ? 0.90 : rMode === 'sanctuary_heal' ? 0.55 : 0.40;
        const repairThresholdL = rMode === 'barrier_regen' ? 0.80 : 0.50;
        const needRepair = barrierHpRatio < repairThresholdB || (leftHpRatio < repairThresholdL && !curLeft.isDestroyed);

        if (needRepair) {
          // [긴급 전술 수복]
          const healBarrier = Math.round(((320 + attacker.luck * 14 + (attacker.currentMp || 0) * 0.5) * tactPowerMult * healBonusMult) + (defTier1 * 180));
          const healTurret = Math.round((180 + attacker.luck * 8) * tactPowerMult * healBonusMult);

          let modeCoatNotice = '';
          if (!curBarrier.isDestroyed) {
            curBarrier.currentHp = Math.min(curBarrier.maxHp, curBarrier.currentHp + healBarrier);
            if (rMode === 'barrier_regen') {
              applyInvasionStatusEffect(curBarrier, {
                id: 'nano_coating',
                name: '나노 방호 코팅',
                type: 'buff',
                icon: '🔧',
                duration: 1,
                dmgReduction: 0.10,
              }, 2, { skipResistCheck: true });
              modeCoatNotice = ' [🔧피해-10%]';
            }
          }
          barrierStateRef.current = curBarrier;
          setBarrierState(curBarrier);

          let turretHealedNotice = '';
          if (!curLeft.isDestroyed && curLeft.currentHp > 0) {
            curLeft.currentHp = Math.min(curLeft.maxHp, curLeft.currentHp + healTurret);
            turretHealedNotice = ` & 좌측포탑(+${healTurret.toLocaleString()} HP)`;
          }

          // 🛡️ 방어 Lv.15 마스터리 [난공불락의 성역]: 수복량의 30%만큼 파괴되지 않은 포탑에 방벽 부여
          if (activeSyn.defenseLv15) {
            const syncShield = Math.round(healBarrier * 0.30);
            [curLeft, curRight].forEach(tObj => {
              if (!tObj.isDestroyed && tObj.currentHp > 0) {
                applyInvasionStatusEffect(tObj, {
                  id: 'shield',
                  name: '성역 연동 방벽',
                  type: 'buff',
                  icon: '🏰',
                  duration: 2,
                  value: Math.min(Math.round(tObj.maxHp * 0.25), syncShield),
                }, 3, { skipResistCheck: true });
              }
            });
            turretHealedNotice += ' [🏰성역방벽]';
          }
          turretLeftRef.current = curLeft;
          setTurretLeft(curLeft);
          turretRightRef.current = curRight;
          setTurretRight(curRight);

          setActionBanner({
            text: `🔧 [긴급 전술 수복${isTactCrit ? ' · 대성공' : ''}] ${attacker.name}!`,
            sub: `차원 보호막(+${healBarrier.toLocaleString()} HP)${turretHealedNotice}${modeCoatNotice} 수복 복원!`,
            color: '#00e676',
          });
          SoundManager.getInstance().play('holy_spell');

          setBattleLogs(prev => [
            ...prev.slice(-30),
            {
              round: currentRoundNumber,
              attacker: attacker.name,
              defender: '차원 보호막/포탑',
              damage: -healBarrier,
              isCrit: isTactCrit,
              skillName: `긴급 전술 수복${modeCoatNotice}`,
              side: 'enemy',
            },
          ]);
        } else if (rMode === 'sanctuary_heal') {
          // [결계 굴절 방호막 & 정화] (sanctuary_heal 모드: DEF +35% 증폭 + 거점 디버프 1개 정화)
          const addedDef = Math.round((6 + (attacker.luck || 10) * 0.15) * tactPowerMult * 1.35);
          curBarrier.def = (curBarrier.def || 25) + addedDef;
          let cleansedMsg = '';
          const bDebuffIdx = (curBarrier.statusEffects || []).findIndex(e => e.type === 'debuff');
          if (bDebuffIdx !== -1) {
            const removed = curBarrier.statusEffects.splice(bDebuffIdx, 1)[0];
            cleansedMsg = ` · ✨[${removed.name}] 정화!`;
          } else if (!curLeft.isDestroyed) {
            const lDebuffIdx = (curLeft.statusEffects || []).findIndex(e => e.type === 'debuff');
            if (lDebuffIdx !== -1) {
              const removed = curLeft.statusEffects.splice(lDebuffIdx, 1)[0];
              cleansedMsg = ` · ✨좌포탑 [${removed.name}] 정화!`;
              turretLeftRef.current = curLeft;
              setTurretLeft(curLeft);
            }
          }
          barrierStateRef.current = curBarrier;
          setBarrierState(curBarrier);

          setActionBanner({
            text: `🛡️ [결계 방호 및 정화${isTactCrit ? ' · 극대화' : ''}] ${attacker.name}!`,
            sub: `차원 결계 방어력 +${addedDef} 상승${cleansedMsg}!`,
            color: '#c8aa6e',
          });
          SoundManager.getInstance().play('shield');

          setBattleLogs(prev => [
            ...prev.slice(-30),
            {
              round: currentRoundNumber,
              attacker: attacker.name,
              defender: '차원 보호막',
              damage: 0,
              isCrit: isTactCrit,
              skillName: '결계 굴절 방호막·정화',
              side: 'enemy',
            },
          ]);
        } else {
          // [EMP 교란 / 위상 기만 사격] (fortress_guard 우선 or barrier_regen 평시 반격)
          const isEmpAoe = rMode === 'fortress_guard' || ['비전', '제압', '파괴', '암흑', '마법', '간섭'].some(k => opTrait.includes(k) || heroTrait.includes(k));
          if (isEmpAoe) {
            let totalDmg = 0;
            aliveP.forEach((defender, idx) => {
              const def = getInvasionHeroDef(defender);
              const shockDmg = damageInvasionHero(defender, Math.max(10, Math.round((140 + attacker.luck * 7 + (attacker.currentMp || 0) * 0.3) * tactPowerMult * (invasionDR / (def + invasionDR)))));
              totalDmg += shockDmg;

              if (rMode === 'fortress_guard') {
                applyInvasionStatusEffect(defender, {
                  id: 'debuff_atk',
                  name: '위상 출력 약화',
                  type: 'debuff',
                  icon: '⚡',
                  duration: 1,
                  value: 0.15,
                }, 3, { resistCap });
              }

              const mDef = combatMetricsRef.current[defender.id];
              if (mDef) mDef.damageTaken += shockDmg;

              const defPos = getCombatantCardPos(defender.id, true);
              setVfxList(prev => [
                ...prev,
                {
                  id: `vfx_emp_shock_${defender.id}_${Date.now()}_${idx}`,
                  type: 'slash',
                  damage: shockDmg,
                  isCrit: isTactCrit,
                  x: defPos.x,
                  y: defPos.y,
                  duration: Math.round(350 / battleSpeed),
                },
              ]);
              gm.emit('battleHitEffect', {
                x: defPos.x,
                y: defPos.y,
                color: 0xc8aa6e,
                isCrit: isTactCrit,
                type: 'slash',
              });
            });

            setActionBanner({
              text: `⚡ [전자기 위상 간섭${isTactCrit ? ' · 과부하' : ''}] ${attacker.name}!`,
              sub: `침공 결사대 전원에게 EMP 펄스 방출 (총 ${totalDmg.toLocaleString()} 피해${rMode === 'fortress_guard' ? ' · 1T ATK-15%' : ''})!`,
              color: '#2979ff',
            });
            SoundManager.getInstance().play('lightning');

            setBattleLogs(prev => [
              ...prev.slice(-30),
              {
                round: currentRoundNumber,
                attacker: attacker.name,
                defender: '결사대 전원',
                damage: totalDmg,
                isCrit: isTactCrit,
                skillName: '전자기 위상 간섭',
                side: 'enemy',
              },
            ]);
          } else {
            const targetDefender = aliveP[Math.floor(Math.random() * aliveP.length)];
            setActiveTargetDefenderId(targetDefender.id);

            const def = getInvasionHeroDef(targetDefender);
            const tacticDmg = damageInvasionHero(targetDefender, Math.max(10, Math.round((160 + attacker.luck * 9 + effectiveTurretAtk * 0.6) * tactPowerMult * (invasionDR / (def + invasionDR)))));

            const mDefender = combatMetricsRef.current[targetDefender.id];
            if (mDefender) mDefender.damageTaken += tacticDmg;

            setActionBanner({
              text: `🌀 [차원 왜곡 기만] ${attacker.name}!`,
              sub: `홀로그램 미끼로 조준 센서 교란 & [${targetDefender.name}]에게 ${tacticDmg.toLocaleString()} 견제!`,
              color: '#b388ff',
            });

            const defPos = getCombatantCardPos(targetDefender.id, true);
            setVfxList(prev => [
              ...prev,
              {
                id: `vfx_decoy_strike_${Date.now()}`,
                type: 'bullet',
                damage: tacticDmg,
                isCrit: isTactCrit,
                x: defPos.x,
                y: defPos.y,
                duration: Math.round(350 / battleSpeed),
              },
            ]);
            SoundManager.getInstance().play('spell');

            setBattleLogs(prev => [
              ...prev.slice(-30),
              {
                round: currentRoundNumber,
                attacker: attacker.name,
                defender: targetDefender.name,
                damage: tacticDmg,
                isCrit: isTactCrit,
                skillName: '차원 왜곡 기만',
                side: 'enemy',
              },
            ]);
          }
        }

        // ⚡ 방어 2차 연구: 충격 전자기파 (기절 유발 판정, fortress_guard +12%p 가산)
        const ccModeBonus = rMode === 'fortress_guard' ? 0.12 : 0;
        const stunChance = stunTier > 0 ? Math.min(1.0, stunTier * 0.20 + ccModeBonus) : 0;
        if (stunTier > 0 && Math.random() < stunChance && aliveP.length > 0) {
          const stunTarget = aliveP[Math.floor(Math.random() * aliveP.length)];
          if (stunTarget) {
            const res = applyInvasionStatusEffect(stunTarget, {
              id: 'stun',
              name: '기절 무력화',
              type: 'debuff',
              icon: '💫',
              duration: 1,
            }, 5, { resistCap });
            if (res.resisted) {
              SoundManager.getInstance().play('shield');
              setActionBanner(prev => ({
                text: `${prev.text} · 🛡️ [기절 저항!]`,
                sub: `${prev.sub} | [${stunTarget.name}]이(가) 높은 행운(🍀${stunTarget.luck})으로 기절을 저항했습니다!`,
                color: '#38ef7d',
              }));
            } else {
              SoundManager.getInstance().play('stun');
              setActionBanner(prev => ({
                text: `${prev.text} · 💫 [기절 유발!]`,
                sub: `${prev.sub} | [${stunTarget.name}] 1턴간 행동 불능!`,
                color: '#ffd54f',
              }));
            }
          }
        }

        // ❄️ 방어 3차 연구: 극저온 동결 역장 (결빙 유발 판정 + 열충격 교차 시너지 체크)
        const freezeChance = freezeTier > 0 ? Math.min(1.0, freezeTier * 0.20 + ccModeBonus) : 0;
        if (freezeTier > 0 && Math.random() < freezeChance && aliveP.length > 0) {
          const appliedHeroes: string[] = [];
          const resistedHeroes: string[] = [];
          const thermalNotices: string[] = [];
          aliveP.forEach(defender => {
            const res = applyInvasionStatusEffect(defender, {
              id: 'freeze',
              name: '극저온 동결',
              type: 'debuff',
              icon: '❄️',
              duration: 2,
              value: 0.05,
            }, 5, { resistCap });
            if (res.resisted) {
              resistedHeroes.push(`${defender.name}(🍀${defender.luck})`);
            } else {
              appliedHeroes.push(defender.name);
              const tNotice = tryTriggerThermalShock(defender);
              if (tNotice) thermalNotices.push(`${defender.name}${tNotice}`);
            }
          });

          if (appliedHeroes.length > 0) {
            SoundManager.getInstance().play('ice');
          } else if (resistedHeroes.length > 0) {
            SoundManager.getInstance().play('shield');
          }

          const freezeSubNotice = [
            appliedHeroes.length > 0 ? `[${appliedHeroes.join(', ')}] 동결` : '',
            thermalNotices.length > 0 ? thermalNotices.join(' ') : '',
            resistedHeroes.length > 0 ? `🛡️[${resistedHeroes.join(', ')}] 저항` : '',
          ].filter(Boolean).join(' | ');

          setActionBanner(prev => ({
            text: `${prev.text} · ❄️ [극저온 동결!]`,
            sub: `${prev.sub} | ${freezeSubNotice}`,
            color: appliedHeroes.length > 0 ? '#80d8ff' : '#38ef7d',
          }));
        }

        const mAttacker = combatMetricsRef.current[attacker.id];
        if (mAttacker) {
          mAttacker.actionsCount = (mAttacker.actionsCount || 0) + 1;
          if (isTactCrit) mAttacker.critCount += 1;
        }

        if (isTactCrit) addOppFeverBadge('crit');
        else addOppFeverBadge('break');
      }

      // ─────────────────────────────────────────────────────────
      // 3) 🛡️ 성벽 결속 수호자 (성벽 수호자 턴)
      // 정상 턴을 진행할 때마다 공격력의 25%만큼 성벽(차원 보호막)을 수복 치유하며,
      // 이는 힐로 인정되어 피버 배지(heal)를 획득합니다.
      // ─────────────────────────────────────────────────────────
      else if (attacker.id === 'barrier_hero') {
        const curBarrier = { ...barrierStateRef.current };
        if (!curBarrier.isDestroyed) {
          const wallHealAmount = Math.max(10, Math.round(attacker.atk * 0.25));
          const prevHp = curBarrier.currentHp;
          curBarrier.currentHp = Math.min(curBarrier.maxHp, curBarrier.currentHp + wallHealAmount);
          const actualHealed = curBarrier.currentHp - prevHp;
          barrierStateRef.current = curBarrier;
          setBarrierState(curBarrier);

          // 힐량 딜미터기 기록
          const mHero = combatMetricsRef.current[attacker.id];
          if (mHero) {
            mHero.healingDone = (mHero.healingDone || 0) + (actualHealed > 0 ? actualHealed : wallHealAmount);
            mHero.actionsCount = (mHero.actionsCount || 0) + 1;
          }

          // 💖 힐 인정 피버 배지(heal) 획득
          addOppFeverBadge('heal');

          // 성벽 치유 VFX 및 사운드
          const barrierPos = getCombatantCardPos('dimensional_barrier', false);
          setVfxList(prev => [
            ...prev,
            {
              id: `vfx_barrier_heal_${Date.now()}_${Math.random()}`,
              type: 'holy_heal',
              isHeal: true,
              damage: actualHealed > 0 ? actualHealed : wallHealAmount,
              text: actualHealed > 0 ? `+${actualHealed.toLocaleString()} HP 성벽 수복` : `완전 수복 유지 (+${wallHealAmount.toLocaleString()})`,
              x: barrierPos.x || 50,
              y: barrierPos.y || 40,
              duration: Math.round(500 / battleSpeed),
            },
          ]);
          SoundManager.getInstance().play('holy_spell');

          // 실시간 교전 정보 패널 업데이트
          setClashData({
            attacker: { ...attacker },
            defender: {
              name: curBarrier.name,
              icon: curBarrier.icon,
              className: '차원 절대 방어막 (후열)',
              level: target.gateLevel,
              currentHp: curBarrier.currentHp,
              maxHp: curBarrier.maxHp,
              currentMp: 0,
              maxMp: 0,
              def: curBarrier.def,
              classId: 'tactical_tower',
              position: 'back',
            },
            skill: {
              id: 'basic_attack',
              name: '성벽 긴급 수복',
              description: '공격력의 25%만큼 성벽 내구도 수복',
              manaCost: 0,
              cooldown: 0,
              targetType: 'single_ally',
              power: 0.25,
              effectType: 'heal',
              icon: '🛡️💖',
            },
            damage: -(actualHealed > 0 ? actualHealed : wallHealAmount),
            isCrit: false,
            isPlayerAttacking: false,
          });
          setIsClashZoomed(true);

          setActionBanner({
            text: `💖 [성벽 수복] ${attacker.name}!`,
            sub: `성벽 수호자의 지원으로 성벽(차원 왜곡 보호막) +${(actualHealed > 0 ? actualHealed : wallHealAmount).toLocaleString()} HP 회복 (공격력의 25% 수복 · 힐 피버 획득!)`,
            color: '#38ef7d',
          });

          setBattleLogs(prev => [
            ...prev.slice(-30),
            {
              round: currentRoundNumber,
              attacker: attacker.name,
              defender: '차원 왜곡 보호막',
              damage: -(actualHealed > 0 ? actualHealed : wallHealAmount),
              isCrit: false,
              skillName: '성벽 긴급 수복',
              side: 'enemy',
            },
          ]);
        }
      }
    }

    setPlayerTeam([...currentP]);
    commitOppTeam();

    // 피버 만충 시 전술 스킬 발동 검사
    if (feverBadgesRef.current.length >= 5) {
      setTimeout(() => triggerPlayerSiegeTactic(), Math.round(350 / battleSpeed));
    }
    if (oppFeverBadgesRef.current.length >= 5) {
      setTimeout(() => triggerEnemyDefenseTactic(), Math.round(350 / battleSpeed));
    }

    // 턴 종료 및 라운드 증가
    const zoomDuration = Math.round(350 / battleSpeed);
    setTimeout(() => {
      setIsClashZoomed(false);
      setActiveTargetDefenderId(null);
      setActiveCombatantId(null);
      isProcessingRef.current = false;
      // 턴이 순환할 때마다 라운드 계산 (모든 유닛 행동 주기)
      setCurrentRoundNumber(r => {
        const nextR = r + 0.15;
        return Math.min(MAX_SIEGE_ROUNDS + 1, Number(nextR.toFixed(2)));
      });
    }, zoomDuration);

  }, [
    currentRoundNumber,
    battleSpeed,
    gm,
    target,
    settleLoss,
    selectedFocusTargetId,
    addFeverBadge,
    addOppFeverBadge,
    getCombatantCardPos,
    triggerPlayerSiegeTactic,
    triggerEnemyDefenseTactic,
  ]);

  // 3. 자동 전투 인터벌
  useEffect(() => {
    if (battleResult || countdown !== null) return;
    const intervalTime = Math.round(450 / battleSpeed);
    const interval = setInterval(() => {
      executeSingleTurn();
    }, intervalTime);

    return () => clearInterval(interval);
  }, [battleSpeed, battleResult, countdown, executeSingleTurn]);

  // 보호막 내구도 퍼센트
  const barrierHpPct = Math.max(0, Math.min(100, (barrierState.currentHp / barrierState.maxHp) * 100));
  const turretLeftHpPct = Math.max(0, Math.min(100, (turretLeft.currentHp / turretLeft.maxHp) * 100));
  const turretRightHpPct = Math.max(0, Math.min(100, (turretRight.currentHp / turretRight.maxHp) * 100));

  const displayRound = Math.min(MAX_SIEGE_ROUNDS, Math.floor(currentRoundNumber));

  const battleViewContent = (
    <div
      className="fixed inset-0 z-[9999] bg-[#070a14] flex flex-col items-center justify-between p-2 sm:p-3 select-none overflow-hidden text-[#cfd8e8]"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height: '100%',
        zIndex: 9999,
      }}
    >
      {/* 배경 시각 효과 */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#0e1526]/50 via-transparent to-[#0e1526]/70 pointer-events-none" />


      {/* ── 1. 상단 전장 헤더 ── */}
      <div className="w-full max-w-[560px] md:max-w-3xl lg:max-w-4xl px-3 py-2 bg-[#0e1526]/95 backdrop-blur-md border border-[#1c2944] rounded-xl shadow-lg flex items-center justify-between shrink-0 z-10">
        <div className="flex items-center gap-2">
          <span className="text-xl p-1 bg-[#ff416c22] border border-[#ff416c44] rounded-lg">🏰</span>
          <div>
            <div className="font-extrabold text-sm text-white flex items-center gap-1.5 flex-wrap">
              <span>{target.name}</span>
              {target.isBot ? (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-[#ff704322] text-[#ff7043] border border-[#ff704344] font-mono shrink-0">
                  🤖 BOT
                </span>
              ) : (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-[#c8aa6e22] text-[#c8aa6e] border border-[#c8aa6e44] font-mono shrink-0">
                  🌐 지휘관
                </span>
              )}
              <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-[#ff416c22] text-[#ff416c] border border-[#ff416c44]">
                차원 게이트 Lv.{target.gateLevel}
              </span>
              {target.defenseConcept && (
                <span className="text-[9.5px] px-1.5 py-0.2 rounded font-bold bg-[#ffd54f18] text-[#ffd54f] border border-[#ffd54f44] shrink-0">
                  {target.defenseConcept}
                </span>
              )}
            </div>
            <div className="text-[10px] text-[#8b9bb4]">
              영주: {target.ownerNickname} ({target.guildName || '자유 용병단'})
            </div>
          </div>
        </div>

        {/* 라운드 & 컨트롤 */}
        <div className="flex items-center gap-1.5">
          <div className="flex flex-col items-end">
            <span className="text-xs font-mono font-bold text-[#ffd54f] bg-[#091120] px-2.5 py-0.5 rounded-lg border border-[#1c2b48]">
              Round {displayRound} / {MAX_SIEGE_ROUNDS}
            </span>
            <span className="text-[8px] text-[#8b9bb4] mt-0.5">
              보호막 돌파 시 승리
            </span>
          </div>

          <button
            className={`px-2 py-1 rounded text-xs font-bold border transition-all cursor-pointer flex items-center gap-1 ${
              battleSpeed === 2
                ? 'bg-[#ff704322] border-[#ff7043] text-[#ff7043] shadow-[0_0_10px_rgba(255,112,67,0.4)]'
                : battleSpeed === 1.5
                ? 'bg-[#ffd54f22] border-[#ffd54f] text-[#ffd54f] shadow-[0_0_8px_rgba(255,213,79,0.35)]'
                : 'bg-[#14161c] border-[#212e48] text-[#8b9bb4] hover:border-[#ffd54f]/50 hover:text-white'
            }`}
            onClick={() => {
              setBattleSpeed(prev => {
                const next = prev === 1 ? 1.5 : prev === 1.5 ? 2 : 1;
                try {
                  localStorage.setItem('invasion_battle_speed', String(next));
                } catch {}
                return next;
              });
            }}
            title="전투 속도 전환 (1x / 1.5x / 2x)"
          >
            <span>⚡{battleSpeed}x</span>
          </button>
          <button
            className="btn btn-danger text-xs px-2.5 py-1 cursor-pointer"
            onClick={() => {
              settleLoss();
              onRetreat();
            }}
          >
            퇴각
          </button>
        </div>
      </div>

      {/* ── 2. 중앙 공성 전장 아레나 (반응형 풀와이드 차원 보호막 & 2개 타워 & 수비대) ── */}
      <div
        ref={invasionBoardRef}
        className="relative z-10 flex-1 min-h-0 w-full max-w-[560px] md:max-w-3xl lg:max-w-4xl my-auto p-1 flex flex-col justify-between gap-1 overflow-y-auto custom-scrollbar"
      >
        {/* 💥 공성 전장 보드 카드 위 1:1 정확한 위치 오버레이 */}
        <BattleVFXOverlay
          vfxList={vfxList}
          onFinish={(id) => setVfxList(prev => prev.filter(v => v.id !== id))}
          className="absolute inset-0 min-h-full min-w-full pointer-events-none z-50"
        />

        {/* ════════ 🛡️ 수성측 영역 (오퍼레이터 + 마스터리/시너지 배지 + 2대 포탑 + 차원 보호막) ════════ */}
        <div className="flex flex-col gap-1.5 w-full">
          {/* 수성 오퍼레이터 카드 */}
          <OperatorCard
            hero={oppOperator}
            tactic={oppTactic}
            side="enemy"
            isActing={activeCombatantId === oppOperator?.id}
          />

          {/* 활성 마스터리 · 교차 시너지 · 코어 모듈 요약 바 */}
          {(oppSynergies.badges.length > 0 || oppBarrierModule) && (
            <div className="flex items-center gap-1 flex-wrap px-1.5 py-1 rounded-xl bg-[#0a0f1d]/90 border border-[#1d2b44]">
              {oppBarrierModule && (
                <span
                  className="text-[8px] font-bold px-1.5 py-0.5 rounded-md border flex items-center gap-1 shrink-0"
                  style={{
                    color: BARRIER_MODULES[oppBarrierModule.id].accentColor,
                    borderColor: `${BARRIER_MODULES[oppBarrierModule.id].accentColor}66`,
                    backgroundColor: `${BARRIER_MODULES[oppBarrierModule.id].accentColor}1a`,
                  }}
                  title={BARRIER_MODULES[oppBarrierModule.id].effectByLevel[oppBarrierModule.level]}
                >
                  <span>{BARRIER_MODULES[oppBarrierModule.id].icon}</span>
                  <span>{BARRIER_MODULES[oppBarrierModule.id].name} Lv.{oppBarrierModule.level}</span>
                </span>
              )}
              {oppSynergies.badges.map((b) => (
                <span
                  key={b.id}
                  className="text-[8px] font-bold px-1.5 py-0.5 rounded-md border flex items-center gap-0.5 shrink-0"
                  style={{
                    color: b.color,
                    borderColor: `${b.color}55`,
                    backgroundColor: `${b.color}18`,
                  }}
                  title={b.desc}
                >
                  <span>{b.icon}</span>
                  <span>{b.label}</span>
                </span>
              ))}
            </div>
          )}

          {/* 좌/우 2대 전술 타워 패널 */}
          <div className="grid grid-cols-2 gap-1.5 w-full">
            {/* 좌측 전술 타워 (공격 지원 / 기본 공격 버프) */}
            <div
              data-vfx-target="turret_left"
              onClick={() => setSelectedFocusTargetId('turret_left')}
              className={`p-1.5 sm:p-2 rounded-xl border transition-all cursor-pointer relative overflow-hidden flex flex-col gap-1 ${
                activeCombatantId === 'turret_left'
                  ? 'bg-gradient-to-r from-[#381510] to-[#220d0a] border-2 border-[#ff7043] shadow-[0_0_20px_rgba(255,112,67,0.8)] ring-2 ring-[#ff7043] scale-[1.02]'
                  : turretLeft.isDestroyed
                  ? 'bg-[#121216]/60 border-[#262832] opacity-45 grayscale'
                  : selectedFocusTargetId === 'turret_left'
                  ? 'bg-gradient-to-r from-[#2a111a] to-[#1a0a14] border-2 border-[#ff7043] shadow-[0_0_15px_rgba(255,112,67,0.6)] ring-1 ring-[#ff7043]'
                  : 'bg-[#150f1e] border-[#311f38] hover:border-[#ff7043]/60'
              }`}
            >
              {selectedFocusTargetId === 'turret_left' && !turretLeft.isDestroyed && (
                <span className="absolute top-1 right-1 text-[6.5px] px-1 py-0.2 rounded bg-[#ff7043] text-black font-black uppercase tracking-wider animate-pulse z-10">
                  🎯 집중 공격
                </span>
              )}

              {/* 포탑 헤더 & 사수 포트레이트 */}
              <div className="flex items-center gap-1.5">
                <div className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-lg overflow-hidden shrink-0 border border-[#ff704355] bg-black/60 flex items-center justify-center">
                  {leftTurretHero && getHeroPortraitUrl(leftTurretHero) ? (
                    <img
                      src={getHeroPortraitUrl(leftTurretHero)}
                      alt={leftTurretHero.name}
                      className="w-full h-full object-cover object-center"
                      onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                    />
                  ) : (
                    <span className="text-base">🗼</span>
                  )}
                  <span className="absolute bottom-0 right-0 text-[6.5px] font-mono font-bold bg-black/85 px-0.5 rounded text-[#ffd54f] leading-none">
                    Lv.{leftTurretHero?.level || target.gateLevel}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[10px] sm:text-xs font-bold text-white truncate">
                        {turretLeft.name}
                      </span>
                      <span className="text-[6.5px] px-1 py-0.2 rounded font-bold bg-[#ef535025] text-[#ef5350] border border-[#ef535055] shrink-0">
                        전열
                      </span>
                    </div>
                    <span className="text-[7.5px] font-mono text-[#ff8a80] shrink-0">
                      방어 {turretLeft.def}
                    </span>
                  </div>
                  <div className="text-[7.5px] text-[#ffab91] truncate">
                    사수: {leftTurretHero?.name || '배치 사수'}
                  </div>
                </div>
              </div>

              {/* 버프 배지 */}
              <div className="flex items-center justify-between text-[7.5px] px-1 py-0.5 bg-black/40 rounded border border-white/5">
                <span className="text-[#ff7043] font-bold truncate">
                  {LEFT_TURRET_MODES[leftTurretMode].icon} {LEFT_TURRET_MODES[leftTurretMode].shortLabel}
                </span>
                <span className="font-mono text-[#ffd54f] shrink-0">
                  +{((oppTower?.attack?.tier1 || 0) * 18)}%
                </span>
              </div>

              {/* 상태이상/디버프 뱃지 */}
              {renderStatusBadges(turretLeft.statusEffects, turretLeft.isDestroyed)}

              {/* HP Bar */}
              <div className="w-full bg-black/60 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-[#ff416c] to-[#ff7043] h-full transition-all duration-300"
                  style={{ width: `${turretLeftHpPct}%` }}
                />
              </div>
              <div className="flex justify-between items-center text-[7px] font-mono">
                <span className="text-[#8b9bb4]">
                  {turretLeft.isDestroyed ? '🔥 파괴됨 (사격 중단)' : '내구도'}
                </span>
                <span className="text-white font-bold">
                  {turretLeft.currentHp.toLocaleString()} / {turretLeft.maxHp.toLocaleString()}
                </span>
              </div>
            </div>

            {/* 우측 전술 타워 (방호 지원 / 스킬 전술 버프) */}
            <div
              data-vfx-target="turret_right"
              onClick={() => setSelectedFocusTargetId('turret_right')}
              className={`p-1.5 sm:p-2 rounded-xl border transition-all cursor-pointer relative overflow-hidden flex flex-col gap-1 ${
                activeCombatantId === 'turret_right'
                  ? 'bg-gradient-to-r from-[#222a10] to-[#141c08] border-2 border-[#ffd54f] shadow-[0_0_20px_rgba(255,213,79,0.8)] ring-2 ring-[#ffd54f] scale-[1.02]'
                  : turretRight.isDestroyed
                  ? 'bg-[#121216]/60 border-[#262832] opacity-45 grayscale'
                  : selectedFocusTargetId === 'turret_right'
                  ? 'bg-gradient-to-r from-[#0c242c] to-[#0a1824] border-2 border-[#c8aa6e] shadow-[0_0_15px_rgba(200, 170, 110,0.6)] ring-1 ring-[#c8aa6e]'
                  : 'bg-[#0f1726] border-[#1d2d46] hover:border-[#c8aa6e]/60'
              }`}
            >
              {selectedFocusTargetId === 'turret_right' && !turretRight.isDestroyed && (
                <span className="absolute top-1 right-1 text-[6.5px] px-1 py-0.2 rounded bg-[#c8aa6e] text-black font-black uppercase tracking-wider animate-pulse z-10">
                  🎯 집중 공격
                </span>
              )}

              {/* 포탑 헤더 & 사수 포트레이트 */}
              <div className="flex items-center gap-1.5">
                <div className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-lg overflow-hidden shrink-0 border border-[#c8aa6e55] bg-black/60 flex items-center justify-center">
                  {rightTurretHero && getHeroPortraitUrl(rightTurretHero) ? (
                    <img
                      src={getHeroPortraitUrl(rightTurretHero)}
                      alt={rightTurretHero.name}
                      className="w-full h-full object-cover object-center"
                      onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                    />
                  ) : (
                    <span className="text-base">🗼</span>
                  )}
                  <span className="absolute bottom-0 right-0 text-[6.5px] font-mono font-bold bg-black/85 px-0.5 rounded text-[#ffd54f] leading-none">
                    Lv.{rightTurretHero?.level || target.gateLevel}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[10px] sm:text-xs font-bold text-white truncate">
                        {turretRight.name}
                      </span>
                      <span className="text-[6.5px] px-1 py-0.2 rounded font-bold bg-[#ef535025] text-[#ef5350] border border-[#ef535055] shrink-0">
                        전열
                      </span>
                    </div>
                    <span className="text-[7.5px] font-mono text-[#80deea] shrink-0">
                      방어 {turretRight.def}
                    </span>
                  </div>
                  <div className="text-[7.5px] text-[#80deea] truncate">
                    사수: {rightTurretHero?.name || '배치 사수'}
                  </div>
                </div>
              </div>

              {/* 버프 배지 */}
              <div className="flex items-center justify-between text-[7.5px] px-1 py-0.5 bg-black/40 rounded border border-white/5">
                <span className="text-[#c8aa6e] font-bold truncate">
                  {RIGHT_TURRET_MODES[rightTurretMode].icon} {RIGHT_TURRET_MODES[rightTurretMode].shortLabel}
                </span>
                <span className="font-mono text-[#ffd54f] shrink-0">
                  +{((oppTower?.defense?.tier1 || 0) * 24)}%
                </span>
              </div>

              {/* 상태이상/디버프 뱃지 */}
              {renderStatusBadges(turretRight.statusEffects, turretRight.isDestroyed)}

              {/* HP Bar */}
              <div className="w-full bg-black/60 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-[#c8aa6e] to-[#38ef7d] h-full transition-all duration-300"
                  style={{ width: `${turretRightHpPct}%` }}
                />
              </div>
              <div className="flex justify-between items-center text-[7px] font-mono">
                <span className="text-[#8b9bb4]">
                  {turretRight.isDestroyed ? '🔥 파괴됨 (사격 중단)' : '내구도'}
                </span>
                <span className="text-white font-bold">
                  {turretRight.currentHp.toLocaleString()} / {turretRight.maxHp.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* 🛡️ [핵심] 수비대 앞을 가로질러 전장 전체 너비로 최대로 뻗어 있는 차원 보호막 + 결속 수호자 */}
          <div
            data-vfx-target="dimensional_barrier"
            onClick={() => setSelectedFocusTargetId('dimensional_barrier')}
            className={`w-full p-2 sm:p-2.5 rounded-2xl border-2 transition-all duration-300 cursor-pointer relative overflow-hidden shadow-2xl flex flex-col gap-1.5 ${
              activeCombatantId === 'barrier_hero'
                ? 'bg-gradient-to-r from-[#0a2f1d]/95 via-[#0d4229]/95 to-[#082b1a]/95 border-[#38ef7d] ring-4 ring-[#38ef7d] shadow-[0_0_35px_rgba(56,239,125,0.8)] scale-[1.01]'
                : barrierState.isDestroyed
                ? 'bg-[#10141d]/70 border-[#262f40] opacity-40'
                : selectedFocusTargetId === 'dimensional_barrier'
                ? 'bg-gradient-to-r from-[#09223b]/95 via-[#0b3356]/95 to-[#081f36]/95 border-[#c8aa6e] shadow-[0_0_25px_rgba(200, 170, 110,0.7)] ring-2 ring-[#c8aa6e]'
                : 'bg-gradient-to-r from-[#071728]/90 via-[#0a233b]/90 to-[#061525]/90 border-[#c8aa6e66] shadow-[0_0_15px_rgba(200, 170, 110,0.35)] hover:border-[#c8aa6e]'
            } ${isBarrierHit ? 'animate-pulse scale-[1.01] border-[#ff1744] shadow-[0_0_35px_rgba(255,23,68,0.9)]' : ''}`}
          >
            {/* 육각형 홀로그램 배리어 배경 텍스처 오버레이 */}
            <div
              className="absolute inset-0 pointer-events-none opacity-20"
              style={{
                backgroundImage: `radial-gradient(circle at 50% 50%, #c8aa6e 10%, transparent 60%)`,
              }}
            />

            {/* 상단: 보호막 정보 및 결속 수호자 포트레이트 */}
            <div className="flex items-center justify-between relative z-10 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {/* 결속 수호자 포트레이트 */}
                <div className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl overflow-hidden shrink-0 border-2 border-[#c8aa6e] bg-black/60 flex items-center justify-center shadow-[0_0_8px_rgba(200, 170, 110,0.4)]">
                  {barrierHero && getHeroPortraitUrl(barrierHero) ? (
                    <img
                      src={getHeroPortraitUrl(barrierHero)}
                      alt={barrierHero.name}
                      className="w-full h-full object-cover object-center"
                      onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                    />
                  ) : (
                    <span className="text-xl">🛡️</span>
                  )}
                  <span className="absolute bottom-0 right-0 text-[6.5px] font-mono font-bold bg-black/85 px-0.5 rounded text-[#ffd54f] leading-none">
                    Lv.{barrierHero?.level || target.gateLevel}
                  </span>
                  <span className="absolute top-0 left-0 text-[5.5px] font-bold bg-[#c8aa6e] text-black px-0.5 rounded-br leading-none">
                    결속
                  </span>
                </div>

                <div className="min-w-0">
                  <div className="text-[11px] sm:text-xs font-black text-white flex items-center gap-1.5 flex-wrap">
                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#c8aa6e] via-[#80deea] to-[#ffffff] truncate">
                      차원 왜곡 보호막
                    </span>
                    <span className="text-[7px] px-1 py-0.2 rounded font-bold bg-[#42a5f525] text-[#42a5f5] border border-[#42a5f555] shrink-0">
                      후열
                    </span>
                    <span className="text-[7.5px] font-mono px-1 py-0.2 rounded bg-[#c8aa6e25] text-[#c8aa6e] border border-[#c8aa6e55] shrink-0">
                      방어력 {barrierState.def}
                    </span>
                  </div>
                  <div className="text-[7.5px] sm:text-[8px] text-[#80deea] truncate mt-0.5">
                    {barrierHero ? (
                      <span>
                        수호자 <strong className="text-white">{barrierHero.name}</strong> 결속 (+{barrierHeroBonus.hp.toLocaleString()} HP / +{barrierHeroBonus.def} DEF 반영 · 매 턴 공격력 25% 성벽 수복)
                      </span>
                    ) : (
                      <span>기본 차원 역장 작동 중</span>
                    )}
                  </div>
                </div>
              </div>

              {selectedFocusTargetId === 'dimensional_barrier' && (
                <span className="text-[7.5px] sm:text-[8.5px] px-2 py-0.5 rounded-full font-black bg-[#c8aa6e] text-black shadow-[0_0_12px_rgba(200, 170, 110,0.8)] animate-bounce shrink-0">
                  🎯 집중 돌파 중
                </span>
              )}
            </div>

            {/* 차원 보호막 상태이상/디버프 뱃지 */}
            {renderStatusBadges(barrierState.statusEffects, barrierState.isDestroyed)}

            {/* 대형 보호막 HP 게이지 바 */}
            <div className="relative w-full bg-black/80 rounded-full h-2.5 sm:h-3 overflow-hidden p-0.5 border border-[#c8aa6e44]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#c8aa6e] via-[#38ef7d] to-[#ffd54f] transition-all duration-300 relative shadow-[0_0_15px_rgba(200, 170, 110,0.8)]"
                style={{ width: `${barrierHpPct}%` }}
              >
                <div className="absolute inset-0 bg-white/25 animate-pulse" />
              </div>
            </div>

            {/* 정밀 내구도 수치 및 승리 조건 표기 */}
            <div className="flex items-center justify-between text-[8px] sm:text-[9px] font-mono relative z-10">
              <span className="text-[#80deea] font-bold">
                잔여 내구도: {barrierHpPct.toFixed(1)}% (돌파 시 즉시 공성 승리!)
              </span>
              <span className="text-white font-black">
                {barrierState.currentHp.toLocaleString()} / {barrierState.maxHp.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {/* ── 상시 유지되는 중앙 액션 로그 타원 배지 & 피버 게이지 ── */}
        <div className="w-full flex flex-col items-center gap-1 my-0.5">
          {/* 적군 피버 바 */}
          <div className="w-full">
            <FeverGaugeBar
              badges={oppFeverBadges}
              party={oppTeam.map(c => ({ classId: c.classId } as any))}
              label="DEFENSE FEVER"
              side="enemy"
            />
          </div>

          {/* 중앙 배지 */}
          <div className="px-3 py-1 rounded-full bg-[#0d1527ee] border border-[#c8aa6e55] shadow-xl text-center max-w-[95%] transition-all duration-300 z-10">
            <span className="text-[10px] sm:text-[11px] font-bold block truncate" style={{ color: actionBanner.color }}>
              {actionBanner.text}
            </span>
            <span className="text-[8.5px] sm:text-[9px] text-[#ffd54f] font-bold block mt-0.5 truncate">
              {actionBanner.sub}
            </span>
          </div>

          {/* 아군 피버 바 */}
          <div className="w-full">
            <FeverGaugeBar
              badges={feverBadges}
              party={playerTeam.map(c => ({ classId: c.classId } as any))}
              label="SIEGE FEVER"
              side="player"
            />
          </div>
        </div>

        {/* ════════ ⚔️ 공성측 결사대 영역 (3인 결사대 + 오퍼레이터) ════════ */}
        <div className="flex flex-col gap-1 w-full">
          {/* 아군 3인 결사대 카드 그리드 (포트레이트 교체 및 모바일 최적화) */}
          <div className="grid grid-cols-3 gap-1.5 w-full">
            {playerTeam.map((h, i) => {
              const hpPct = Math.max(0, (h.currentHp / h.maxHp) * 100);
              const mpPct = Math.max(0, (h.currentMp / h.maxMp) * 100);
              const isDead = h.currentHp <= 0;
              const isActive = activeCombatantId === h.id;
              const isTargeted = activeTargetDefenderId === h.id && !isDead;
              const portraitUrl = getHeroPortraitUrl(h);

              return (
                <div
                  key={h.id}
                  data-vfx-player={h.id}
                  data-vfx-hero={i}
                  className={`p-1.5 flex flex-col gap-1 rounded-xl transition-all duration-300 ease-out transform relative border ${
                    isDead
                      ? 'bg-[#10141d]/50 border-[#1f2533] opacity-40 grayscale'
                      : isTargeted
                      ? 'bg-[#3b0d18] border-2 border-[#ff1744] shadow-[0_0_20px_rgba(255,23,68,0.95)] scale-105 z-20'
                      : isActive
                      ? 'bg-[#0f243c] border-[#c8aa6e] shadow-[0_0_10px_rgba(200, 170, 110,0.4)] ring-1 ring-[#c8aa6e]'
                      : 'bg-[#0d1726] border-[#1a2d48]'
                  }`}
                >
                  {isTargeted && (
                    <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-[6.5px] px-1.5 py-0.2 rounded-full font-bold bg-[#ff1744] text-white z-30 animate-pulse">
                      🎯 피격
                    </span>
                  )}
                  {isActive && !isDead && (
                    <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 text-[6.5px] px-1.5 py-0.1 rounded-full font-bold bg-[#c8aa6e] text-black shadow-md z-10 animate-bounce">
                      돌격
                    </span>
                  )}

                  {/* 포트레이트 및 영웅 정보 */}
                  <div className="flex items-center gap-1.5">
                    <div className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-lg overflow-hidden shrink-0 border border-[#c8aa6e55] bg-black/60 flex items-center justify-center">
                      {portraitUrl ? (
                        <img
                          src={portraitUrl}
                          alt={h.name}
                          className="w-full h-full object-cover object-center"
                          onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                        />
                      ) : (
                        <span className="text-base">{h.icon}</span>
                      )}
                      <span className="absolute bottom-0 right-0 text-[6px] font-mono font-bold bg-black/85 px-0.5 rounded text-[#ffd54f] leading-none">
                        Lv.{h.level}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <div className="text-[9px] sm:text-[9.5px] font-bold text-white truncate">{h.name}</div>
                        <span className="text-[6.5px] font-mono text-[#c8aa6e] font-bold shrink-0">
                          {h.position === 'front' ? '전열' : '후열'}
                        </span>
                      </div>
                      <div className="text-[7.5px] text-[#80deea] truncate">{h.className}</div>
                    </div>
                  </div>

                  {/* HP Bar */}
                  <div className="w-full bg-[#102422] rounded-full h-1 overflow-hidden">
                    <div className="bg-[#38ef7d] h-full transition-all duration-300" style={{ width: `${hpPct}%` }} />
                  </div>
                  {/* MP Bar */}
                  <div className="w-full bg-[#151f33] rounded-full h-0.5 overflow-hidden">
                    <div className="bg-[#c8aa6e] h-full transition-all duration-300" style={{ width: `${mpPct}%` }} />
                  </div>

                  {/* 상태이상 뱃지 표시 */}
                  {h.statusEffects && h.statusEffects.length > 0 && !isDead && (
                    <div className="flex items-center gap-0.5 overflow-x-auto custom-scrollbar py-0.5">
                      {h.statusEffects.map((st, sidx) => (
                        <span
                          key={sidx}
                          className="text-[6.5px] px-1 py-0.2 rounded bg-black/75 border border-white/20 flex items-center gap-0.5 text-white shrink-0 font-mono shadow"
                          title={`${st.name} (${st.duration}턴)`}
                        >
                          <span>{st.icon}</span>
                          <span className="text-[#ffd54f]">{st.duration}T</span>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="text-[7px] text-right font-mono text-[#8b9bb4]">
                    {!isDead ? `${h.currentHp} / ${h.maxHp}` : '💀 DEAD'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 공성 오퍼레이터 카드 */}
          <OperatorCard
            hero={playerOperator}
            tactic={playerTactic}
            side="player"
            isActing={activeCombatantId === playerOperator?.id}
          />
        </div>
      </div>

      {/* ── 3. 🏆 침공 결과 & 30% 자원 약탈 모달 ── */}
      {battleResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/85 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-[520px] md:max-w-xl max-h-[90vh] overflow-y-auto bg-[#0f1626] border border-[#243756] rounded-2xl p-4 flex flex-col items-center text-center gap-3.5 shadow-2xl animate-scale-up custom-scrollbar">
            <div className={`text-4xl p-3 rounded-2xl border ${battleResult.win ? 'bg-[#38ef7d22] border-[#38ef7d66] text-[#38ef7d]' : 'bg-[#ff416c22] border-[#ff416c66] text-[#ff416c]'}`}>
              {battleResult.win ? '🏰💥' : '🛡️'}
            </div>

            <div>
              <h3 className={`text-xl font-black ${battleResult.win ? 'text-[#38ef7d]' : 'text-[#ff416c]'}`}>
                {battleResult.win ? '차원 보호막 돌파 성공! (공성 대승리)' : '차원 공성전 돌파 실패'}
              </h3>
              <p className="text-xs text-[#8b9bb4] mt-1 max-w-sm">
                {battleResult.reason}
              </p>
            </div>

            {/* 승리 시 30% 복합 약탈 전리품 표시 */}
            {battleResult.win && (
              <div className="w-full bg-[#0b101c] p-3 rounded-xl border border-[#1b263b] flex flex-col gap-2">
                <div className="text-xs font-bold text-[#ffd54f] flex items-center justify-center gap-1.5">
                  <span>🪙</span>
                  <span>영지 30% 전리품 약탈 완료 (고정 2종 + 카테고리별 랜덤 3종)</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 bg-[#121a2c] p-2 rounded-lg border border-[#223352]">
                  {(battleResult.plunderedItems || []).map((item, idx) => (
                    <div
                      key={idx}
                      className="p-1.5 rounded-lg bg-[#0b1120] border border-[#1d2b45] flex items-center gap-2"
                    >
                      <span className="text-lg">{item.icon}</span>
                      <div className="text-left min-w-0">
                        <div className="text-[8.5px] text-[#8b9bb4] truncate">
                          [{item.category}] {item.name}
                        </div>
                        <div className="text-xs font-black text-[#38ef7d] font-mono">
                          +{item.amount.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 📊 전투 상세 리포트 */}
            <div className="w-full text-left">
              <CombatMeterTable metrics={combatMetrics} title="⚔️ 3인 결사대 + 오퍼레이터 공성전투 리포트" />
            </div>

            <button
              className={`btn w-full py-2.5 font-bold text-sm ${battleResult.win ? 'btn-primary' : 'btn-danger'}`}
              onClick={() => onFinish(battleResult.win, battleResult.plunderedAmount, 0)}
            >
              확인 및 영지로 복귀
            </button>
          </div>
        </div>
      )}

      {/* ── 4. ⏱️ 3초 카운트다운 오버레이 ── */}
      {countdown !== null && (
        <div
          className="fixed inset-0 flex flex-col items-center justify-center p-4 select-none overflow-hidden animate-fade-in pointer-events-auto"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100%',
            height: '100%',
            zIndex: 10000,
            backgroundColor: 'rgba(5, 8, 17, 0.94)',
            backdropFilter: 'blur(10px)',
          }}
        >
          <div className="absolute w-96 h-96 rounded-full bg-gradient-to-tr from-[#ff416c55] via-[#8a2be244] to-[#c8aa6e55] blur-3xl animate-pulse pointer-events-none" />
          <div className="absolute w-72 h-72 rounded-full border-2 border-dashed border-[#c8aa6e88] animate-spin pointer-events-none" style={{ animationDuration: '6s' }} />

          {/* 상단 배너 */}
          <div className="relative z-10 flex flex-col items-center gap-1.5 mb-6 text-center animate-fade-in">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#c8aa6e25] border border-[#c8aa6e] text-[#c8aa6e] text-xs font-mono font-bold tracking-widest uppercase shadow-[0_0_20px_rgba(200, 170, 110,0.5)]">
              <span>🛡️ DIMENSIONAL SIEGE ASSAULT</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-black text-white drop-shadow-[0_2px_15px_rgba(200, 170, 110,0.8)] mt-2">
              vs {target.name}
            </h2>
            <div className="text-xs text-[#a0aec0] mt-0.5">
              영주 <span className="text-white font-bold">{target.ownerNickname}</span> · 차원 게이트 Lv.{target.gateLevel}
            </div>
          </div>

          {/* 카운트다운 */}
          <div className="relative z-10 flex items-center justify-center my-4 min-h-[180px] w-full">
            {countdown === 'ENGAGE' ? (
              <div className="flex flex-col items-center justify-center text-center w-full animate-scale-up">
                <div
                  className="text-5xl sm:text-7xl font-black font-cinzel text-transparent bg-clip-text bg-gradient-to-r from-[#ff416c] via-[#ffd54f] to-[#c8aa6e] animate-bounce text-center w-full flex justify-center items-center"
                  style={{
                    filter: 'drop-shadow(0 0 35px rgba(200, 170, 110,0.95))',
                    WebkitBackgroundClip: 'text',
                  }}
                >
                  SIEGE ENGAGE!
                </div>
                <div className="text-xs sm:text-sm font-bold text-[#ffd54f] uppercase bg-black/80 px-6 py-2 rounded-full border border-[#ffd54f] shadow-[0_0_25px_rgba(255,213,79,0.6)] text-center mt-2">
                  🔥 {MAX_SIEGE_ROUNDS}라운드 차원 보호막 돌파 작전 개시! 🔥
                </div>
              </div>
            ) : (
              <div key={countdown} className="relative flex items-center justify-center animate-scale-up">
                <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-full border-4 border-t-transparent border-b-[#ff416c] border-l-[#c8aa6e] border-r-[#ffd54f] animate-spin shadow-[0_0_35px_rgba(200, 170, 110,0.6)]" />
                <span
                  className="absolute font-black font-cinzel leading-none select-none"
                  style={{
                    fontSize: '6.5rem',
                    color: countdown === 3 ? '#ffd54f' : countdown === 2 ? '#ff416c' : '#c8aa6e',
                    textShadow: '0 0 50px rgba(200, 170, 110,0.95)',
                  }}
                >
                  {countdown}
                </span>
              </div>
            )}
          </div>

          <div className="relative z-10 mt-6 flex flex-col items-center gap-2 text-center">
            <div className="text-xs font-mono text-[#cbd5e1]">
              3인 결사대 + 1인 오퍼레이터 전술 편성 완료 · 차원 보호막 전면 진입 중
            </div>
            <div className="w-60 h-2 bg-[#141d2e] rounded-full overflow-hidden border border-[#23334d]">
              <div
                className="h-full bg-gradient-to-r from-[#c8aa6e] via-[#ffd54f] to-[#ff416c] transition-all duration-700"
                style={{
                  width: countdown === 3 ? '33%' : countdown === 2 ? '66%' : '100%',
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(battleViewContent, document.body)
    : battleViewContent;
};
