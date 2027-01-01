import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useGameManager } from '../hooks/useGameManager';
import { useI18n } from '../hooks/useI18n';
import { ActionButton } from '../components/ActionButton';
import { GameIcon } from '../components/GameIcon';
import { ArenaOpponent, CharacterClass, EquipmentItem, Mercenary, Skill, StatusEffect, STATUS_EFFECT_META } from '../types/game';
import { FirebaseService, LeaderboardEntry } from '../services/FirebaseService';
import { PlayGamesService } from '../services/PlayGamesService';
import { CHARACTER_CLASSES } from '../data/classes';
import { SoundManager } from '../managers/SoundManager';
import { GameManager } from '../managers/GameManager';
import { BattleVFXOverlay, VFXEvent, VFXType, prewarmVfxSprites } from '../components/BattleVFXOverlay';
import { generateArenaRewardEquipment, CLASS_HONOR_SHOP_DEFINITIONS, createClassHonorEquipment, recalculateEquipmentStats, getEquipmentTemplateId, WEAPON_TRAITS } from '../data/equipment';
import { Modal } from '../components/Modal';
import { getRarityColor, getRarityLabel, getRarityBorderStyle } from '../utils/rarity';
import { triggerHaptic } from '../utils/haptics';
import { registerBackButtonHandler } from '../utils/nativeBridge';
import { NEMESIS_BOSS_CONFIG } from '../data/nemesis';
import { NemesisView } from './NemesisView';
import { InvasionView } from './InvasionView';
import { FactionWarView } from './FactionWarView';
import { AttackerVisualBox } from '../components/AttackerVisualBox';
import { calculatePartySynergies } from '../data/synergies';
import { FeverBadgeType, ShowdownResult, FeverShowdownOutcome } from '../types/fever';
import { FeverGaugeBar } from '../components/FeverGaugeBar';
import {
  evaluateFeverSynergy,
  resolveFeverShowdown,
  FEVER_AFFINITY_META,
  FEVER_BADGE_META,
  FEVER_BADGE_WEIGHT,
  getWeeklyAffinityConfig,
  ALL_FEVER_SYNERGIES_CODEX,
  predictTopSynergies,
  FeverCodexItem,
  PredictedSynergy
} from '../utils/feverUtils';
import { CombatMeterTable, CombatantMetrics } from '../components/CombatMeterTable';
import { CustomAssetService, toWebp } from '../services/CustomAssetService';
import { GameDataService, ArenaEdictConfig } from '../services/GameDataService';
import { gameDialog } from '../services/DialogService';
import { getSkillMagicSchool, getElementalSubtype, resolveCombatVfxAndSfx } from '../utils/skillComboUtils';
import { SkillDetailModal } from '../components/SkillDetailModal';
import { TutorialGuideOverlay } from '../components/TutorialGuideOverlay';
import {
  FACILITY_ADVISOR_GUIDES,
  FacilityGuideKey,
  isPostEarlyTutorialState,
} from '../data/tutorialSteps';

const DEFAULT_CLASS_IMAGES: Record<string, string> = {
  aegis_valkyrie: 'assets/portraits/portrait_t2_valkyrie.webp',
  paladin: 'assets/portraits/portrait_paladin_female.webp',
  high_saintess: 'assets/portraits/portrait_t2_high_saintess.webp',
  valhalla_blade: 'assets/portraits/portrait_t2_valhalla_blade.webp',
  tactical_tower: 'assets/citadel_bonfire.webp',
};

export const CLASS_PORTRAIT_MAP: Record<string, string> = {
  // 기본 & 수호/성기사 계열
  squire: 'assets/portraits/portrait_paladin.webp',
  paladin: 'assets/portraits/portrait_paladin.webp',
  guardian: 'assets/portraits/portrait_t1_guardian.webp',
  aegis_valkyrie: 'assets/portraits/portrait_t2_valkyrie.webp',
  aegis_bastion: 'assets/portraits/portrait_t3_bastion.webp',
  fortress: 'assets/portraits/portrait_t3_bastion.webp',
  crusader_lord: 'assets/portraits/portrait_t3_bastion.webp',

  // 도적/암살 계열
  rogue: 'assets/portraits/portrait_rogue.webp',
  duelist: 'assets/portraits/portrait_t1_duelist.webp',
  assassin: 'assets/portraits/portrait_t2_shadow_phantom.webp',
  shadow_phantom: 'assets/portraits/portrait_t2_shadow_phantom.webp',
  blade_dancer: 'assets/portraits/portrait_t1_duelist.webp',
  void_strider: 'assets/portraits/portrait_t3_void_strider.webp',

  // 마법사 계열
  apprentice: 'assets/portraits/portrait_mage.webp',
  apprentice_mage: 'assets/portraits/portrait_mage.webp',
  elementalist: 'assets/portraits/portrait_mage.webp',
  arcane_scholar: 'assets/portraits/portrait_t1_scholar.webp',
  scholar: 'assets/portraits/portrait_t1_scholar.webp',
  calamity_mage: 'assets/portraits/portrait_t2_calamity_mage.webp',
  chronomancer: 'assets/portraits/portrait_t3_chrono_archon.webp',
  chrono_archon: 'assets/portraits/portrait_t3_chrono_archon.webp',

  // 사제/클레릭 계열
  acolyte: 'assets/portraits/portrait_cleric.webp',
  novice_cleric: 'assets/portraits/portrait_cleric.webp',
  cleric: 'assets/portraits/portrait_cleric.webp',
  war_priest: 'assets/portraits/portrait_t1_war_priest.webp',
  bishop: 'assets/portraits/portrait_t2_high_saintess.webp',
  high_saintess: 'assets/portraits/portrait_t2_high_saintess.webp',
  seraphic_inquisitor: 'assets/portraits/portrait_t3_seraphic_inquisitor.webp',

  // 전사/버서커/전열 딜러 계열
  vanguard: 'assets/portraits/portrait_t1_warlord.webp',
  warrior: 'assets/portraits/portrait_berserker.webp',
  berserker: 'assets/portraits/portrait_berserker.webp',
  warlord: 'assets/portraits/portrait_t1_warlord.webp',
  valhalla_blade: 'assets/portraits/portrait_t2_valhalla_blade.webp',
  iron_marshal: 'assets/portraits/portrait_t1_warlord.webp',
  valhalla_warlord: 'assets/portraits/portrait_t3_valhalla_warlord.webp',

  // 거너/궁수/원거리 딜러 계열
  gunner: 'assets/portraits/portrait_gunner.webp',
  archer: 'assets/portraits/portrait_gunner.webp',
  tactical_gunner: 'assets/portraits/portrait_gunner.webp',
  sharpshooter: 'assets/portraits/portrait_t1_sharpshooter.webp',
  aether_gun_meister: 'assets/portraits/portrait_t2_gun_meister.webp',
  gun_meister: 'assets/portraits/portrait_t2_gun_meister.webp',
  ghost_sniper: 'assets/portraits/portrait_t3_omega_deadeye.webp',
  omega_deadeye: 'assets/portraits/portrait_t3_omega_deadeye.webp',

  tactical_tower: 'assets/citadel_bonfire.webp',
};

export const getCombatantPortrait = (c: {
  classId?: string;
  id?: string;
  name?: string;
  gender?: 'male' | 'female';
  portraitUrl?: string;
  customPortraitUrl?: string;
}): string => {
  const directUrl = c.portraitUrl || c.customPortraitUrl;
  if (directUrl) return toWebp(directUrl) || directUrl;
  return CustomAssetService.getHeroPortrait(c);
};

// 🚫 이번 주 차원 칙령 금기 배지 (기본 'evade' 회피 배지 금지, 마스터 스튜디오 실시간 반영)
export const WEEKLY_BANNED_BADGE: FeverBadgeType = 'evade';
export const getWeeklyBannedBadge = (): FeverBadgeType | 'none' => {
  return GameDataService.getInstance().getArenaEdict().bannedBadge || 'evade';
};

// ⚔️ 차원 아레나 PVP 전투 스케일 밸런스 상수 (순수 3인 전투 정렬)
export const ARENA_ATK_SCALE = 1.0; 
export const ARENA_DEF_SCALE = 1.0;

export const getArenaDRConstant = (): number => {
  const baseDR = GameDataService.getInstance().getBalanceConfig().drConstant || 300;
  return Math.round(baseDR * (160 / 300));
};

interface LeaderInfoCardProps {
  leader: any | null;
  blessing: any | null;
  supporter: any | null;
  side: 'player' | 'enemy';
  isActing: boolean;
  isBot?: boolean;
}

const LeaderInfoCard: React.FC<LeaderInfoCardProps> = ({
  leader,
  blessing,
  supporter,
  side,
  isActing,
  isBot,
}) => {
  const { tr } = useI18n();
  const isPlayer = side === 'player';
  const customAssetService = CustomAssetService.getInstance();
  const classId = leader?.classId || '';
  const imageUrl =
    (leader?.portraitUrl && toWebp(leader.portraitUrl)) ||
    (leader?.customPortraitUrl && toWebp(leader.customPortraitUrl)) ||
    customAssetService.getMercenaryOverride(classId) ||
    getCombatantPortrait(leader || { classId });
  const clsInfo = CHARACTER_CLASSES[classId];
  const clsName = clsInfo?.name ? tr(clsInfo.name) : leader?.className ? tr(leader.className) : (isPlayer ? tr('원정대 사령관') : tr('수비대 사령관'));
  const ultSkill = clsInfo?.specialSkill || leader?.specialSkill || clsInfo?.skills?.[0] || null;

  return (
    <div
      className={`w-full px-2.5 py-1.5 rounded-2xl border transition-all relative overflow-hidden shadow-lg ${
        isPlayer
          ? 'bg-gradient-to-r from-[#0d0f14]/95 via-[#12141a]/95 to-[#090a0d]/95 border-[#c8aa6e55] shadow-[#c8aa6e15]'
          : 'bg-gradient-to-r from-[#1c0c16]/95 via-[#270e1c]/95 to-[#140810]/95 border-[#ff416c55] shadow-[#ff416c15]'
      } ${isActing ? (isPlayer ? 'ring-2 ring-[#c8aa6e] animate-pulse' : 'ring-2 ring-[#ff416c] animate-pulse') : ''}`}
    >
      <div className="flex items-center gap-2.5">
        {/* 좌측: 오퍼레이터 포트레이트 */}
        <div
          className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-xl overflow-hidden shrink-0 border-2 ${
            isPlayer
              ? 'border-[#c8aa6e] shadow-[0_0_10px_rgba(200, 170, 110,0.4)]'
              : 'border-[#ff416c] shadow-[0_0_10px_rgba(255,65,108,0.4)]'
          } bg-[#0c1222] flex items-center justify-center`}
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={leader?.name || 'Operator'}
              decoding="async"
              className="w-full h-full object-cover object-center"
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = 'none';
              }}
            />
          ) : (
            <span className="text-xl">{clsInfo?.skills[0]?.icon || '👑'}</span>
          )}
          <span className="absolute bottom-0.5 right-0.5 text-[7px] font-mono font-black bg-black/85 px-1 py-0.2 rounded text-[#ffd54f] border border-[#ffd54f]/40 leading-none">
            Lv.{leader?.level || 1}
          </span>
          <span className="absolute top-0.5 left-0.5 text-[6px] font-bold bg-black/80 px-1 py-0.2 rounded text-[#ffd54f] leading-none">
            OP
          </span>
        </div>

        {/* 중앙: 오퍼레이터 이름 및 등급 정보, 궁극기 */}
        <div className="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`text-[8px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider shrink-0 ${
                  isPlayer
                    ? 'bg-[#c8aa6e25] text-[#c8aa6e] border border-[#c8aa6e66]'
                    : 'bg-[#ff416c25] text-[#ff80ab] border border-[#ff416c66]'
                }`}
              >
                {isPlayer ? tr('아군 오퍼레이터') : tr('상대 오퍼레이터')}
              </span>
              {!isPlayer && (
                isBot ? (
                  <span className="text-[7.5px] px-1.5 py-0.2 rounded-full font-bold bg-[#ff704325] text-[#ff7043] border border-[#ff704355] shrink-0 font-mono">
                    🤖 BOT
                  </span>
                ) : (
                  <span className="text-[7.5px] px-1.5 py-0.2 rounded-full font-bold bg-[#c8aa6e25] text-[#c8aa6e] border border-[#c8aa6e55] shrink-0 font-mono">
                    🌐 {tr('지휘관')}
                  </span>
                )
              )}
              <span className="text-xs font-black text-white truncate">
                {leader?.name ? tr(leader.name) : (isPlayer ? tr('아군 오퍼레이터') : tr('상대 오퍼레이터'))}
              </span>
              {leader?.grade && (
                <span className="text-[8px] font-bold text-[#ffd54f] shrink-0 font-mono">
                  [{leader.grade.toUpperCase()}]
                </span>
              )}
            </div>
            <span className="text-[9px] text-[#8b9bb4] shrink-0 font-mono">
              {clsName}
            </span>
          </div>

          {/* 하단: 궁극기 이름 및 가호 정보 */}
          <div className="flex items-center justify-between gap-1 text-[9px] min-w-0 mt-0.5">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span
                className={`text-[7.5px] px-1.5 py-0.2 rounded font-black tracking-wider shrink-0 flex items-center gap-0.5 ${
                  isPlayer
                    ? 'bg-[#c8aa6e22] text-[#c8aa6e] border border-[#c8aa6e55]'
                    : 'bg-[#ff416c22] text-[#ff80ab] border border-[#ff416c55]'
                }`}
              >
                <span>⚡</span>
                <span>{tr('궁극기')}</span>
              </span>
              <span
                className="text-[10px] font-extrabold text-[#ffd54f] truncate flex items-center gap-1"
                title={ultSkill?.description ? tr(ultSkill.description) : ultSkill?.name ? tr(ultSkill.name) : ''}
              >
                <span>{ultSkill?.icon || '💥'}</span>
                <span className="text-white hover:text-[#ffd54f] transition-colors">
                  {ultSkill?.name ? tr(ultSkill.name) : tr('기본 오의')}
                </span>
              </span>
            </div>
            {blessing?.name && (
              <span
                className="text-[8px] text-[#8b9bb4] truncate font-mono shrink-0 hidden sm:inline"
                title={tr(blessing.name)}
              >
                {tr('가호')}: <span className="text-[#ce93d8] font-bold">{tr(blessing.name)}</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ── 3v3 아레나 전투 참가자 인터페이스 ─────────────────────────────────────────
interface ArenaCombatant {
  id: string;
  name: string;
  classId: string;
  className: string;
  grade: string;
  level: number;
  position: 'front' | 'mid' | 'back';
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
  statusEffects: StatusEffect[];
  icon: string;
  portraitUrl?: string;
  drainPercent?: number;
  defPenetration?: number;
  damageBonus?: number;
  critRateBonus?: number;
  critDmg?: number;
  deathCountdown?: number;
  isDead?: boolean;
  isPermanentlyDead?: boolean;
  ccImmune?: boolean; // 행동 불능에서 막 벗어난 상태 (연속 기절/빙결 방지, 다음 행동 시 해제)
}

// ── ⚖️ 아레나 상태이상 공용 계산 ────────────────────────────────────────────
type ArenaEffect = StatusEffect & { value?: number };
const arenaEffects = (c: ArenaCombatant): ArenaEffect[] => (c.statusEffects || []) as ArenaEffect[];
const hasArenaEffect = (c: ArenaCombatant, ...types: string[]) => arenaEffects(c).some(e => types.includes(e.type));
const isArenaStunned = (c: ArenaCombatant) => hasArenaEffect(c, 'stun', 'freeze');

/** 공격력/방어력 강화·약화 배율 (각 25%) */
const getArenaAtkMult = (c: ArenaCombatant) =>
  (hasArenaEffect(c, 'buff_atk') ? 1.25 : 1) * (hasArenaEffect(c, 'debuff_atk') ? 0.75 : 1);
const getArenaDefMult = (c: ArenaCombatant) =>
  (hasArenaEffect(c, 'buff_def') ? 1.25 : 1) * (hasArenaEffect(c, 'debuff_def', 'debuff') ? 0.75 : 1);

/** 보호막으로 피해를 흡수하고 남은 피해와 갱신된 효과 목록을 반환 */
const absorbWithArenaShield = (effects: StatusEffect[], dmg: number): { effects: StatusEffect[]; dmg: number } => {
  let left = dmg;
  const next: StatusEffect[] = [];
  (effects as ArenaEffect[]).forEach(e => {
    if (e.type !== 'shield' || left <= 0) { next.push(e); return; }
    const pool = e.value ?? e.magnitude ?? 0;
    const used = Math.min(pool, left);
    left -= used;
    if (pool - used > 0) next.push({ ...e, value: pool - used, magnitude: pool - used } as StatusEffect);
  });
  return { effects: next, dmg: left };
};

/** 화상·출혈·중독 턴당 피해 합계 */
const getArenaDot = (c: ArenaCombatant) =>
  arenaEffects(c).filter(e => ['burn', 'bleed', 'poison'].includes(e.type)).reduce((sum, e) => sum + (e.value ?? e.magnitude ?? 0), 0);

const tickArenaEffects = (effects: StatusEffect[]): StatusEffect[] =>
  (effects || [])
    .map(eff => {
      const next = (eff.duration ?? eff.turnsLeft ?? 1) - 1;
      return { ...eff, turnsLeft: next, duration: next };
    })
    .filter(eff => eff.duration > 0);

// ── 가짜 상대 생성 ─────────────────────────────────────────────────────────
// ── 🤖 프리시즌 전 등급 AI 지휘관 봇 로스터 (브론즈 ~ 그랜드마스터) ───────────────
export interface PreseasonBotConfig {
  id: string;
  name: string;
  guild: string;
  tier: 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'master' | 'grandmaster';
  rating: number;
  level: number; // 🤖 봇 레벨 (브론즈 Lv.20 ~ 마스터 Lv.55 분포)
  classes: [string, string, string]; // 전열, 중열, 후열
  opClass: string; // 전술 오퍼레이터
  feverConcept: string; // 전술 특징
}

/** 레이팅 기반 아레나 봇 표준 레벨 계산 헬퍼 (브론즈 Lv.20 ~ 마스터/그랜드마스터 Lv.55) */
export function calcArenaBotLevelFromRating(rating: number): number {
  const clamped = Math.max(750, Math.min(2500, rating));
  return Math.max(20, Math.min(55, Math.round(20 + ((clamped - 750) / 1750) * 35)));
}

export const PRESEASON_BOT_ROSTER: PreseasonBotConfig[] = [
  // 🥉 브론즈 (Bronze: 700 ~ 990, Lv.20 ~ 24) - 기본기 훈련 및 피버 연습용
  {
    id: 'bot_bronze_1',
    name: '수습 검사 루키',
    guild: '모험가 초보자단',
    tier: 'bronze',
    rating: 760,
    level: 20,
    classes: ['squire', 'vanguard', 'squire'],
    opClass: 'squire',
    feverConcept: '기본 돌격 및 연계 기초'
  },
  {
    id: 'bot_bronze_2',
    name: '견습 수녀 릴리',
    guild: '신록의 기도원',
    tier: 'bronze',
    rating: 810,
    level: 21,
    classes: ['paladin', 'squire', 'novice_cleric'],
    opClass: 'novice_cleric',
    feverConcept: '수호 방어 및 지속 치유'
  },
  {
    id: 'bot_bronze_3',
    name: '훈련병 한스',
    guild: '성채 방위대 훈련소',
    tier: 'bronze',
    rating: 870,
    level: 22,
    classes: ['guardian', 'squire', 'archer'],
    opClass: 'guardian',
    feverConcept: '전열 방벽 & 견제 사격'
  },
  {
    id: 'bot_bronze_4',
    name: '마도 실습생 핀',
    guild: '마법 학술원 초급반',
    tier: 'bronze',
    rating: 920,
    level: 23,
    classes: ['squire', 'apprentice_mage', 'novice_cleric'],
    opClass: 'apprentice_mage',
    feverConcept: '마력 탄환 기초 연계'
  },
  {
    id: 'bot_bronze_5',
    name: '길거리 격투가 잭',
    guild: '뒷골목 자경단',
    tier: 'bronze',
    rating: 960,
    level: 24,
    classes: ['rogue', 'vanguard', 'squire'],
    opClass: 'rogue',
    feverConcept: '연속 급소 찌르기'
  },

  // 🥈 실버 (Silver: 1000 ~ 1290, Lv.25 ~ 30) - 초중급 진형 훈련용
  {
    id: 'bot_silver_1',
    name: '창술사 볼트',
    guild: '붉은 창끝 길드',
    tier: 'silver',
    rating: 1050,
    level: 25,
    classes: ['vanguard', 'tactical_gunner', 'bishop'],
    opClass: 'vanguard',
    feverConcept: '원거리 저격 및 전열 견제'
  },
  {
    id: 'bot_silver_2',
    name: '그림자 연습생',
    guild: '밤까마귀 도적단',
    tier: 'silver',
    rating: 1110,
    level: 26,
    classes: ['assassin', 'duelist', 'rogue'],
    opClass: 'assassin',
    feverConcept: '회피 기동 및 치명타 노림수'
  },
  {
    id: 'bot_silver_3',
    name: '강철 수호병 바란',
    guild: '아이언 가드 연대',
    tier: 'silver',
    rating: 1160,
    level: 28,
    classes: ['guardian', 'paladin', 'bishop'],
    opClass: 'paladin',
    feverConcept: '신성 방벽 & 철벽 수호'
  },
  {
    id: 'bot_silver_4',
    name: '성역의 순례자 엘렌',
    guild: '여명의 수도회',
    tier: 'silver',
    rating: 1210,
    level: 29,
    classes: ['paladin', 'bishop', 'novice_cleric'],
    opClass: 'bishop',
    feverConcept: '이중 치유 & 성스러운 오라'
  },
  {
    id: 'bot_silver_5',
    name: '황야의 저격수 로빈',
    guild: '은빛 화살 용병단',
    tier: 'silver',
    rating: 1260,
    level: 30,
    classes: ['guardian', 'sharpshooter', 'tactical_gunner'],
    opClass: 'sharpshooter',
    feverConcept: '정밀 조준 관통 저격'
  },

  // 🏆 골드 (Gold: 1300 ~ 1590, Lv.31 ~ 36) - 정석 조합 대결용
  {
    id: 'bot_gold_1',
    name: '철혈의 바사라',
    guild: '붉은 창끝 길드',
    tier: 'gold',
    rating: 1350,
    level: 31,
    classes: ['paladin', 'tactical_gunner', 'high_saintess'],
    opClass: 'aegis_valkyrie',
    feverConcept: '철벽 수호 & 원거리 화력 투사'
  },
  {
    id: 'bot_gold_2',
    name: '황금의 아라나',
    guild: '달빛 기사단',
    tier: 'gold',
    rating: 1410,
    level: 32,
    classes: ['aegis_valkyrie', 'elementalist', 'arcane_scholar'],
    opClass: 'bishop',
    feverConcept: '마법 변칙계 & 에테르 증폭'
  },
  {
    id: 'bot_gold_3',
    name: '진홍의 저격수 레이첼',
    guild: '비호 용병단',
    tier: 'gold',
    rating: 1460,
    level: 34,
    classes: ['vanguard', 'sharpshooter', 'shadow_phantom'],
    opClass: 'sharpshooter',
    feverConcept: '은신 기습 & 즉사 저격'
  },
  {
    id: 'bot_gold_4',
    name: '비전의 마도사 레온',
    guild: '상아탑 마도연맹',
    tier: 'gold',
    rating: 1510,
    level: 35,
    classes: ['guardian', 'elementalist', 'calamity_mage'],
    opClass: 'elementalist',
    feverConcept: '원소 폭풍 & 마력 연쇄'
  },
  {
    id: 'bot_gold_5',
    name: '질풍의 검사 렌',
    guild: '일섬 유파',
    tier: 'gold',
    rating: 1560,
    level: 36,
    classes: ['duelist', 'assassin', 'shadow_phantom'],
    opClass: 'duelist',
    feverConcept: '연속 난무 & 치명 반격'
  },

  // ⚔️ 플래티넘 (Platinum: 1600 ~ 1890, Lv.37 ~ 42) - 상급 연계 공략용
  {
    id: 'bot_plat_1',
    name: '심연의 루나',
    guild: '심연 탐험단',
    tier: 'platinum',
    rating: 1640,
    level: 37,
    classes: ['assassin', 'shadow_phantom', 'calamity_mage'],
    opClass: 'valhalla_blade',
    feverConcept: '극딜 암살 & 돌파계 포카드 노림수'
  },
  {
    id: 'bot_plat_2',
    name: '폭풍의 제라드',
    guild: '황금 독수리단',
    tier: 'platinum',
    rating: 1700,
    level: 38,
    classes: ['vanguard', 'valhalla_blade', 'bishop'],
    opClass: 'paladin',
    feverConcept: '연격 폭풍 & 성기사 가호 지속전'
  },
  {
    id: 'bot_plat_3',
    name: '철벽의 수호자 가렌',
    guild: '방주 방위사령부',
    tier: 'platinum',
    rating: 1760,
    level: 40,
    classes: ['aegis_valkyrie', 'guardian', 'high_saintess'],
    opClass: 'aegis_valkyrie',
    feverConcept: '난공불락 요새 & 기적의 치유'
  },
  {
    id: 'bot_plat_4',
    name: '시공의 마탄사 카일',
    guild: '에테르 연금단',
    tier: 'platinum',
    rating: 1810,
    level: 41,
    classes: ['tactical_gunner', 'arcane_scholar', 'calamity_mage'],
    opClass: 'tactical_gunner',
    feverConcept: '시공 탄환 난사 & 왜곡 결계'
  },
  {
    id: 'bot_plat_5',
    name: '성역의 수호희 세실리아',
    guild: '빛의 수호성당',
    tier: 'platinum',
    rating: 1860,
    level: 42,
    classes: ['aegis_valkyrie', 'paladin', 'high_saintess'],
    opClass: 'high_saintess',
    feverConcept: '신성 축복 풀하우스 연계'
  },

  // 💠 다이아몬드 (Diamond: 1900 ~ 2190, Lv.43 ~ 48) - 최정예 고수 덱
  {
    id: 'bot_dia_1',
    name: '절대방벽 볼코프',
    guild: '아이언 가디언즈',
    tier: 'diamond',
    rating: 1940,
    level: 43,
    classes: ['guardian', 'paladin', 'high_saintess'],
    opClass: 'aegis_valkyrie',
    feverConcept: '불멸의 방진 & 결계 반사'
  },
  {
    id: 'bot_dia_2',
    name: '환영술사 미라주',
    guild: '시공의 유랑단',
    tier: 'diamond',
    rating: 2000,
    level: 44,
    classes: ['shadow_phantom', 'duelist', 'arcane_scholar'],
    opClass: 'calamity_mage',
    feverConcept: '변칙계 환영 회피 & 흡혈 진혼곡'
  },
  {
    id: 'bot_dia_3',
    name: '발할라 선봉장 지그프리트',
    guild: '발할라 기사단',
    tier: 'diamond',
    rating: 2060,
    level: 46,
    classes: ['valhalla_blade', 'vanguard', 'aegis_valkyrie'],
    opClass: 'valhalla_blade',
    feverConcept: '투신 강림 & 파쇄 스트레이트'
  },
  {
    id: 'bot_dia_4',
    name: '여명의 대주교 세라핌',
    guild: '천상 성역 수도원',
    tier: 'diamond',
    rating: 2110,
    level: 47,
    classes: ['high_saintess', 'paladin', 'bishop'],
    opClass: 'high_saintess',
    feverConcept: '영원한 부활 & 성스러운 기적'
  },
  {
    id: 'bot_dia_5',
    name: '심연의 마탄황 로이드',
    guild: '블랙 불릿 여단',
    tier: 'diamond',
    rating: 2160,
    level: 48,
    classes: ['tactical_gunner', 'shadow_phantom', 'calamity_mage'],
    opClass: 'tactical_gunner',
    feverConcept: '암흑 탄환 탄막 & 파멸 광역기'
  },

  // 💎 마스터 (Master: 2200 ~ 2490, Lv.49 ~ 55) - 아레나 챔피언 덱
  {
    id: 'bot_master_1',
    name: '신벌의 발키리아',
    guild: '천상의 성역',
    tier: 'master',
    rating: 2240,
    level: 49,
    classes: ['aegis_valkyrie', 'valhalla_blade', 'high_saintess'],
    opClass: 'paladin',
    feverConcept: '성역 결계 & 기적의 소생 풀하우스'
  },
  {
    id: 'bot_master_2',
    name: '재앙의 인도자 벨리알',
    guild: '흑사자 정예대',
    tier: 'master',
    rating: 2310,
    level: 51,
    classes: ['calamity_mage', 'shadow_phantom', 'tactical_gunner'],
    opClass: 'duelist',
    feverConcept: '치명 타격 & 파쇄 스트레이트 극의'
  },
  {
    id: 'bot_master_3',
    name: '불멸의 검성 렌',
    guild: '심연의 무극관',
    tier: 'master',
    rating: 2380,
    level: 53,
    classes: ['valhalla_blade', 'duelist', 'shadow_phantom'],
    opClass: 'valhalla_blade',
    feverConcept: '무한의 검막 & 신속 섬격'
  },
  {
    id: 'bot_master_4',
    name: '공허의 지배관 에레보스',
    guild: '공허 숭배단',
    tier: 'master',
    rating: 2450,
    level: 55,
    classes: ['aegis_valkyrie', 'calamity_mage', 'arcane_scholar'],
    opClass: 'calamity_mage',
    feverConcept: '블랙홀 왜곡 & 심연 압살'
  },

  // 👑 그랜드마스터 (Grand Master: 2500+, Lv.55) - 전 서버 절대자 덱
  {
    id: 'bot_grand_1',
    name: '차원의 지배자 크로노스',
    guild: '시공간 최고평의회',
    tier: 'grandmaster',
    rating: 2560,
    level: 55,
    classes: ['aegis_valkyrie', 'calamity_mage', 'high_saintess'],
    opClass: 'valhalla_blade',
    feverConcept: '5색 무지개 전술의 극의 (Grand Maestro)'
  },
  {
    id: 'bot_grand_2',
    name: '무한의 수호룡 테라',
    guild: '용혈의 성채',
    tier: 'grandmaster',
    rating: 2640,
    level: 55,
    classes: ['aegis_valkyrie', 'guardian', 'paladin'],
    opClass: 'aegis_valkyrie',
    feverConcept: '절대 무적의 용린 결계'
  },
  {
    id: 'bot_grand_3',
    name: '황혼의 심판자 오리온',
    guild: '별빛 천구관',
    tier: 'grandmaster',
    rating: 2730,
    level: 55,
    classes: ['valhalla_blade', 'calamity_mage', 'shadow_phantom'],
    opClass: 'tactical_gunner',
    feverConcept: '초신성 폭발 & 영혼 흡수'
  }
];

import { PGS_ACHIEVEMENTS, PGS_LEADERBOARDS, getTierFromRating } from '../constants/playGamesIds';
export { getTierFromRating };

// ── 등급 사다리 기반 대진표 생성 (유저 등급 맞춤 대진 + 상위 승급 도전 배치) ─────────────
function generateOpponents(myRank: number, myRating: number, gateLevel: number = 1): ArenaOpponent[] {
  const userTier = getTierFromRating(myRating);
  const TIER_ORDER: PreseasonBotConfig['tier'][] = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master', 'grandmaster'];
  const curTierIdx = TIER_ORDER.indexOf(userTier);
  const nextTierIdx = Math.min(TIER_ORDER.length - 1, curTierIdx + 1);
  const prevTierIdx = Math.max(0, curTierIdx - 1);

  const curPool = PRESEASON_BOT_ROSTER.filter(b => b.tier === userTier);
  const nextPool = PRESEASON_BOT_ROSTER.filter(b => b.tier === TIER_ORDER[nextTierIdx]);
  const prevPool = PRESEASON_BOT_ROSTER.filter(b => b.tier === TIER_ORDER[prevTierIdx]);

  function pickUnique<T extends { id: string }>(pool: T[], count: number, excludeIds: Set<string>): T[] {
    const available = pool.filter(item => !excludeIds.has(item.id));
    const shuffled = [...available].sort(() => Math.random() - 0.5);
    const selected = shuffled.slice(0, count);
    selected.forEach(item => excludeIds.add(item.id));
    return selected;
  }

  const pickedIds = new Set<string>();
  let selectedBots: PreseasonBotConfig[] = [];

  if (userTier === 'bronze') {
    // 🥉 브론즈: 동급 브론즈 4명 + 상위 실버 승급 도전 3명 (총 7명)
    const bronzeBots = pickUnique(curPool, 4, pickedIds);
    const silverChallenges = pickUnique(nextPool, 3, pickedIds);
    selectedBots = [...bronzeBots, ...silverChallenges];
  } else if (userTier === 'grandmaster') {
    // 👑 그랜드마스터: 마스터 4명 + 그랜드마스터 3명 (총 7명)
    const masterBots = pickUnique(prevPool, 4, pickedIds);
    const grandBots = pickUnique(curPool, 3, pickedIds);
    selectedBots = [...masterBots, ...grandBots];
  } else {
    // 🥈~💎 실버~마스터: 워밍업 2명 + 동급 3명 + 상위 티어 승급 도전 2명 (총 7명)
    const warmupBots = pickUnique(prevPool.length > 0 ? prevPool : curPool, 2, pickedIds);
    const peerBots = pickUnique(curPool, 3, pickedIds);
    const promotionChallenges = pickUnique(nextPool, 2, pickedIds);
    selectedBots = [...warmupBots, ...peerBots, ...promotionChallenges];
  }

  // 예외 방어: 7명이 안 채워졌을 경우 전체 로스터에서 추가 보충
  if (selectedBots.length < 7) {
    const remaining = pickUnique(PRESEASON_BOT_ROSTER, 7 - selectedBots.length, pickedIds);
    selectedBots = [...selectedBots, ...remaining];
  }

  // 레이팅 오름차순 정렬 (1번: 가장 만만한/워밍업 상대 ~ 7번: 최고 승급 도전전)
  selectedBots.sort((a, b) => a.rating - b.rating);

  return selectedBots.map((cfg, i) => {
    // 랭크 추산 (레이팅 기반 자연스러운 순위 부여)
    let oppRank = 500;
    if (cfg.rating >= 2500) {
      oppRank = Math.max(1, Math.floor(5 - (cfg.rating - 2500) / 50 + (Math.random() * 2 - 1)));
    } else if (cfg.rating >= 2200) {
      oppRank = Math.max(6, Math.floor(30 - (cfg.rating - 2200) / 12.5 + (Math.random() * 4 - 2)));
    } else if (cfg.rating >= 1900) {
      oppRank = Math.max(31, Math.floor(80 - (cfg.rating - 1900) / 6 + (Math.random() * 6 - 3)));
    } else if (cfg.rating >= 1600) {
      oppRank = Math.max(81, Math.floor(180 - (cfg.rating - 1600) / 3 + (Math.random() * 10 - 5)));
    } else if (cfg.rating >= 1300) {
      oppRank = Math.max(181, Math.floor(320 - (cfg.rating - 1300) / 2.14 + (Math.random() * 14 - 7)));
    } else if (cfg.rating >= 1000) {
      oppRank = Math.max(321, Math.floor(500 - (cfg.rating - 1000) / 1.67 + (Math.random() * 20 - 10)));
    } else {
      oppRank = Math.max(501, Math.floor(1000 - (cfg.rating - 800) * 2.5 + (Math.random() * 20 - 10)));
    }

    const botGateLevel = Math.max(1, Math.min(10, gateLevel + (i % 2 === 0 ? 0 : 1)));
    const isPromotion = TIER_ORDER.indexOf(cfg.tier) > curTierIdx;
    const botLevel = cfg.level || calcArenaBotLevelFromRating(cfg.rating);

    // 3인 선발 + 1인 오퍼레이터 덱 생성
    const allRoleClasses = [...cfg.classes, cfg.opClass];
    const mockDeck: Mercenary[] = allRoleClasses.map((clsId, idx) => {
      const cls = CHARACTER_CLASSES[clsId] || CHARACTER_CLASSES['squire'];
      const pos: 'front' | 'mid' | 'back' = idx === 0 ? 'front' : idx === 1 ? 'mid' : 'back';
      const isOp = idx === 3;

      return {
        id: `opp_hero_${cfg.id}_${idx}`,
        name: isOp ? `[OP] ${cfg.name}의 ${cls.name}` : `${cfg.name}의 ${cls.name}`,
        title: cls.name,
        classId: clsId,
        grade: cfg.tier === 'master' || cfg.tier === 'grandmaster' ? 'legend' : cfg.tier === 'diamond' ? 'epic' : cfg.tier === 'platinum' ? 'hero' : 'veteran',
        level: botLevel,
        exp: 0,
        expToNext: 100,
        currentHp: Math.round(cls.baseStats.hp * 1.5),
        maxHp: Math.round(cls.baseStats.hp * 1.5),
        currentMp: cls.baseStats.mp,
        maxMp: cls.baseStats.mp,
        position: pos,
        stats: { ...cls.baseStats },
        equippedSkills: cls.skills.map(s => s.id),
        learnedSkills: cls.skills.map(s => s.id),
        equipment: {},
        statusEffects: [],
        portraitPromptKey: cls.promptKey,
      };
    });

    return {
      id: `opp_${cfg.id}_${Date.now()}_${i}`,
      name: cfg.name,
      rank: oppRank,
      rating: cfg.rating,
      defenseDeck: mockDeck,
      guild: cfg.guild,
      gateLevel: botGateLevel,
      isBot: true,
      isPromotion,
    };
  });
}

// ── 7개 표준 랭크 뱃지 (브론즈 ~ 그랜드마스터) ──────────────────────────────
export function getRankBadge(rating: number): { label: string; color: string; border: string; bg: string; icon: string; iconKey: string } {
  if (rating >= 2500) return { label: 'Grand Master', color: '#ff1744', border: '#ff174488', bg: '#ff174422', icon: '👑', iconKey: 'rank_grandmaster' };
  if (rating >= 2200) return { label: 'Master', color: '#e040fb', border: '#e040fb88', bg: '#e040fb22', icon: '💎', iconKey: 'rank_master' };
  if (rating >= 1900) return { label: 'Diamond', color: '#c8aa6e', border: '#c8aa6e88', bg: '#c8aa6e22', icon: '💠', iconKey: 'rank_diamond' };
  if (rating >= 1600) return { label: 'Platinum', color: '#00e676', border: '#00e67688', bg: '#00e67622', icon: '⚔️', iconKey: 'rank_platinum' };
  if (rating >= 1300) return { label: 'Gold', color: '#ffd54f', border: '#ffd54f88', bg: '#ffd54f22', icon: '🏆', iconKey: 'rank_gold' };
  if (rating >= 1000) return { label: 'Silver', color: '#b0bec5', border: '#b0bec588', bg: '#b0bec522', icon: '🛡️', iconKey: 'rank_silver' };
  return { label: 'Bronze', color: '#cd7f32', border: '#cd7f3288', bg: '#cd7f3222', icon: '🥉', iconKey: 'rank_bronze' };
}

type Tab = 'match' | 'ranking' | 'shop';

interface CombatLogItem {
  round: number;
  attacker: string;
  defender: string;
  damage: number;
  isCrit: boolean;
  skillName?: string;
  side: 'player' | 'enemy';
}

export interface ArenaScreenProps {
  isDrawer?: boolean;
  onClose?: () => void;
  onModeChange?: (mode: 'hub' | 'arena' | 'nemesis' | 'invasion' | 'factionWar') => void;
}

export const ArenaScreen: React.FC<ArenaScreenProps> = ({ isDrawer = false, onClose, onModeChange }) => {
  const { tr } = useI18n();
  /** 한국어 템플릿({0},{1}…)을 번역한 뒤 값을 끼워 넣는 헬퍼 (값은 호출 측에서 미리 번역) */
  const fmtTr = (tpl: string, ...args: Array<string | number>) =>
    tr(tpl).replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
  const { state, gm, navigateTo } = useGameManager();

  const handleClose = useCallback(() => {
    try { SoundManager.getInstance().play('click'); } catch {}
    gm.emit('phaserSceneChange', 'citadel');
    if (onClose) onClose();
    else navigateTo('citadel');
  }, [onClose, navigateTo, gm]);

  const gateLevel = gm.isMasterAccount ? 10 : (state.buildings['arenaGate']?.level || 0);
  const isGateBuilt = gateLevel >= 1;
  const isNemesisUnlocked = gateLevel >= 3;
  const isInvasionUnlocked = gateLevel >= 6;

  const [gateMode, setGateMode] = useState<'hub' | 'arena' | 'nemesis' | 'invasion' | 'factionWar'>('hub');
  const [standaloneGuideKey, setStandaloneGuideKey] = useState<FacilityGuideKey | null>(null);

  useEffect(() => {
    if (isDrawer) return;
    const postTutorial = isPostEarlyTutorialState({
      hasReturnedFromDungeon: state.hasReturnedFromDungeon,
      unlockedDungeonFloor: state.unlockedDungeonFloor,
    });
    if (!postTutorial) return;

    const targetKey: FacilityGuideKey | null =
      gateMode === 'hub' ? 'arena_hub'
      : gateMode === 'arena' ? 'arena_pvp'
      : gateMode === 'nemesis' ? 'nemesis'
      : gateMode === 'invasion' ? 'invasion'
      : null;

    if (!targetKey || gm.hasSeenFacilityGuide(targetKey)) {
      setStandaloneGuideKey(null);
      return;
    }
    const timer = setTimeout(() => {
      if (!gm.hasSeenFacilityGuide(targetKey)) {
        setStandaloneGuideKey(targetKey);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [isDrawer, gateMode, state.hasReturnedFromDungeon, state.unlockedDungeonFloor, gm]);

  const handleDismissStandaloneGuide = useCallback(() => {
    if (standaloneGuideKey) {
      gm.markFacilityGuideSeen(standaloneGuideKey);
    }
    setStandaloneGuideKey(null);
  }, [standaloneGuideKey, gm]);
  const [tab, setTab] = useState<Tab>('match');
  const [opponents, setOpponents] = useState<ArenaOpponent[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [isLoadingLb, setIsLoadingLb] = useState(false);

  const handleSetGateMode = useCallback((newMode: 'hub' | 'arena' | 'nemesis' | 'invasion' | 'factionWar') => {
    setGateMode(newMode);
    if (onModeChange) onModeChange(newMode);
  }, [onModeChange]);

  useEffect(() => {
    if (onModeChange) onModeChange('hub');
  }, [onModeChange]);

  // 게이트 레벨에 따른 개방 모드 자동 보정 (차원 전쟁은 마스터 계정 전용)
  useEffect(() => {
    if (gateMode === 'factionWar' && !gm.isMasterAccount) {
      handleSetGateMode('hub');
    } else if (gateMode === 'invasion' && !isInvasionUnlocked) {
      handleSetGateMode('hub');
    } else if (gateMode === 'nemesis' && !isNemesisUnlocked) {
      handleSetGateMode('hub');
    }
  }, [gateMode, isNemesisUnlocked, isInvasionUnlocked, gm.isMasterAccount, handleSetGateMode]);

  // ── ⚔️ 3v3+1+1 차원 아레나 몰입형 인터랙티브 전장 상태 ──
  const [activeBattleOpp, setActiveBattleOpp] = useState<ArenaOpponent | null>(null);
  const [countdown, setCountdown] = useState<number | 'ENGAGE' | null>(null);
  const [playerTeam, setPlayerTeam] = useState<ArenaCombatant[]>([]);
  const [oppTeam, setOppTeam] = useState<ArenaCombatant[]>([]);
  const [activeCombatantId, setActiveCombatantId] = useState<string | null>(null);
  const [targetEnemyId, setTargetEnemyId] = useState<string | null>(null);
  const [isAuto] = useState(true);
  const [battleSpeed, setBattleSpeed] = useState<1.5 | 2>(2);
  const [battleRound, setBattleRound] = useState(1);
  const [vfxList, setVfxList] = useState<VFXEvent[]>([]);
  const [actionBanner, setActionBanner] = useState<{ text: string; sub: string; color: string } | null>(null);
  const [battleLogs, setBattleLogs] = useState<CombatLogItem[]>([]);
  const [turnTick, setTurnTick] = useState(0);
  const [combatMetrics, setCombatMetrics] = useState<CombatantMetrics[]>([]);
  const combatMetricsRef = useRef<Record<string, CombatantMetrics>>({});

  // 👑 리더 & 🛡️ 서포터 상태 (아군 및 적군)
  const [playerLeader, setPlayerLeader] = useState<Mercenary | null>(null);
  const [playerSupporter, setPlayerSupporter] = useState<Mercenary | null>(null);

  const [oppLeader, setOppLeader] = useState<Mercenary | null>(null);
  const [oppSupporter, setOppSupporter] = useState<Mercenary | null>(null);
  const [oppLeaderBlessing, setOppLeaderBlessing] = useState<any | null>(null);

  // 🔥 피버 게이지 (아군 및 적군)
  const [feverBadges, setFeverBadges] = useState<FeverBadgeType[]>([]);
  const [oppFeverBadges, setOppFeverBadges] = useState<FeverBadgeType[]>([]);
  const [isLeaderUltCutin, setIsLeaderUltCutin] = useState(false);
  const [isOppLeaderUltCutin, setIsOppLeaderUltCutin] = useState(false);
  const [isShowdownCutin, setIsShowdownCutin] = useState(false);
  const isShowdownCutinRef = useRef(false);
  const [showdownResult, setShowdownResult] = useState<ShowdownResult | null>(null);
  // 🃏 피버 쇼다운 순차 배지 오픈 & 승자 광채 연출 상태
  const [showdownPlayerBadges, setShowdownPlayerBadges] = useState<FeverBadgeType[]>([]);
  const [showdownOppBadges, setShowdownOppBadges] = useState<FeverBadgeType[]>([]);
  const [showdownRevealIndex, setShowdownRevealIndex] = useState(0); // 0 ~ 5 (오픈된 배지 수)
  const [isShowdownEvaluated, setIsShowdownEvaluated] = useState(false); // 족보 판정 및 승자 광채 발동
  const [isCodexModalOpen, setIsCodexModalOpen] = useState(false);
  const [selectedSkillForModal, setSelectedSkillForModal] = useState<Skill | null>(null);
  const [acquiredEquipModal, setAcquiredEquipModal] = useState<{
    item: EquipmentItem;
    sourceName: string;
    isBox: boolean;
  } | null>(null);
  const weeklyAffinity = useMemo(() => getWeeklyAffinityConfig(), []);
  const [arenaEdict, setArenaEdict] = useState<ArenaEdictConfig>(() => GameDataService.getInstance().getArenaEdict());

  useEffect(() => {
    // 🔮 아레나 진입 시 및 원격 실시간 칙령 변경 시 즉시 갱신
    GameDataService.getInstance().syncRemoteOverrides().then(() => {
      setArenaEdict(GameDataService.getInstance().getArenaEdict());
    });
    const unsub = GameDataService.getInstance().onUpdate(() => {
      setArenaEdict(GameDataService.getInstance().getArenaEdict());
    });
    const handleEdictUpdated = (newEdict?: ArenaEdictConfig) => {
      if (newEdict) {
        setArenaEdict(newEdict);
      } else {
        setArenaEdict(GameDataService.getInstance().getArenaEdict());
      }
    };
    gm.on('arena_edict_updated', handleEdictUpdated);

    return () => {
      unsub();
      gm.off('arena_edict_updated', handleEdictUpdated);
    };
  }, []);
  const bannedBadgeLabel = useMemo(() => {
    switch (arenaEdict.bannedBadge) {
      case 'evade': return tr('💨 EVADE (회피 뱃지 획득 불가)');
      case 'crit': return tr('💥 CRIT (치명 뱃지 획득 불가)');
      case 'break': return tr('💫 BREAK (파쇄 뱃지 획득 불가)');
      case 'guard': return tr('🛡️ GUARD (수호 뱃지 획득 불가)');
      case 'heal': return tr('✨ HEAL (치유 뱃지 획득 불가)');
      case 'none':
      default:
        return tr('🚫 금지 배지 없음');
    }
  }, [arenaEdict.bannedBadge, tr]);

  // 🏆 피버콜 3회 승리 즉시 제압 카운터 (3-Win Domination)
  const [playerFeverWins, setPlayerFeverWins] = useState(0);
  const [oppFeverWins, setOppFeverWins] = useState(0);
  const playerFeverWinsRef = useRef(0);
  const oppFeverWinsRef = useRef(0);

  // ⚡ 피버콜 선언(선완성) 및 3턴 유예 타임아웃 관리
  const [feverCallLead, setFeverCallLead] = useState<'player' | 'opp' | null>(null);
  const feverCallLeadRef = useRef<'player' | 'opp' | null>(null);
  const [feverCallCountdown, setFeverCallCountdown] = useState<number>(3);
  const feverCallCountdownRef = useRef<number>(3);

  // 📜 전투 중 발생한 피버콜 대결 히스토리 (결투 종료 리포트 출력용)
  const [feverCallHistory, setFeverCallHistory] = useState<{
    round: number;
    playerSynergy: { id: string; name: string; icon: string; summary: string };
    oppSynergy: { id: string; name: string; icon: string; summary: string };
    playerBadges: FeverBadgeType[];
    oppBadges: FeverBadgeType[];
    playerScore: number;
    oppScore: number;
    outcome: FeverShowdownOutcome;
    isTimeout?: boolean;
    bannerTitle: string;
  }[]>([]);
  const feverCallHistoryRef = useRef<{
    round: number;
    playerSynergy: { id: string; name: string; icon: string; summary: string };
    oppSynergy: { id: string; name: string; icon: string; summary: string };
    playerBadges: FeverBadgeType[];
    oppBadges: FeverBadgeType[];
    playerScore: number;
    oppScore: number;
    outcome: FeverShowdownOutcome;
    isTimeout?: boolean;
    bannerTitle: string;
  }[]>([]);
  const [isFeverReportExpanded, setIsFeverReportExpanded] = useState(false);

  // 🏃 속도(SPD) 기반 턴 순서 큐
  const [roundQueue, setRoundQueue] = useState<string[]>([]);
  const roundQueueRef = useRef<string[]>([]);

  // ── 상/하단 공격자 비주얼 상태 ──
  const [lastPlayerAttacker, setLastPlayerAttacker] = useState<ArenaCombatant | null>(null);
  const [lastEnemyAttacker, setLastEnemyAttacker] = useState<ArenaCombatant | null>(null);

  // ── 대전 상태 동기화용 Refs ──
  const isProcessingRef = useRef(false);
  const playerTeamRef = useRef<ArenaCombatant[]>([]);
  const oppTeamRef = useRef<ArenaCombatant[]>([]);
  const targetEnemyIdRef = useRef<string | null>(null);
  const activeCombatantIdRef = useRef<string | null>(null);
  const isAutoRef = useRef(true);
  const activeBattleOppRef = useRef<ArenaOpponent | null>(null);
  const playerLeaderRef = useRef<Mercenary | null>(null);
  const playerSupporterRef = useRef<Mercenary | null>(null);
  const oppLeaderRef = useRef<Mercenary | null>(null);
  const oppSupporterRef = useRef<Mercenary | null>(null);
  const feverBadgesRef = useRef<FeverBadgeType[]>([]);
  const oppFeverBadgesRef = useRef<FeverBadgeType[]>([]);

  // 대전 최종 결과
  const [finalReward, setFinalReward] = useState<{
    win: boolean;
    ratingDelta: number;
    coins: number;
    equipment: EquipmentItem | null;
    streak: number;
    expGained: number;
    levelUps: string[];
  } | null>(null);
  const finalRewardRef = useRef<typeof finalReward>(null);
  const isBattleEndedRef = useRef(false);

  playerTeamRef.current = playerTeam;
  oppTeamRef.current = oppTeam;
  targetEnemyIdRef.current = targetEnemyId;
  activeCombatantIdRef.current = activeCombatantId;
  isAutoRef.current = isAuto;
  finalRewardRef.current = finalReward;
  activeBattleOppRef.current = activeBattleOpp;
  playerLeaderRef.current = playerLeader;
  playerSupporterRef.current = playerSupporter;
  oppLeaderRef.current = oppLeader;
  oppSupporterRef.current = oppSupporter;
  feverBadgesRef.current = feverBadges;
  oppFeverBadgesRef.current = oppFeverBadges;

  const fb = FirebaseService.getInstance();
  const badge = getRankBadge(state.currentArenaRating);
  const isTop10 = state.currentArenaRank <= 10 || state.pveBuffActive;
  const streak = state.arenaStreak || 0;

  // 🌌 5인 차원 부대 편성 검증 및 덱 정보
  const squadCheck = useMemo(() => {
    return gm.isDimensionalSquadReady();
  }, [state.invasionState, state.barracks, state.party, turnTick, gm]);

  const dimDeck = useMemo(() => {
    return gm.getDimensionalDeck();
  }, [state.invasionState, state.barracks, state.party, turnTick, gm]);

  // 🎯 3인 부대 기반 달성 가능성 높은 추천 족보 TOP 3 계산
  const predictedSynergies = useMemo(() => {
    return predictTopSynergies(dimDeck.mainHeroes);
  }, [dimDeck.mainHeroes]);

  const allAvailableHeroes = useMemo(() => {
    return [...state.barracks, ...state.party].filter((h, idx, arr) => h && h.id && arr.findIndex(x => x.id === h.id) === idx);
  }, [state.barracks, state.party]);

  // 👑 리더의 가호 및 심연의 백과 도감 보너스, 3인 진형 시너지 계산
  const playerLeaderBlessing = useMemo(() => {
    return playerLeader ? gm.getLeaderBlessing(playerLeader) : null;
  }, [playerLeader, gm]);

  const codexBonus = useMemo(() => {
    return gm.getCodexBonus();
  }, [gm, state.codexUnlockedItems]);

  const activePartySynergies = useMemo(() => {
    const living = playerTeam.filter(c => c.currentHp > 0);
    return calculatePartySynergies(living.map(c => ({ classId: c.classId, position: c.position } as any)));
  }, [playerTeam]);

  // ⚔️ 영웅 개별 전투력 계산 헬퍼 (공격력 x 3 + 방어력 x 2 + 체력 / 5)
  const getHeroCombatPower = useCallback((m?: Mercenary | null): number => {
    if (!m) return 0;
    const atk = m.stats?.atk || 10;
    const def = m.stats?.def || 10;
    const hp = m.maxHp || 100;
    return Math.round(atk * 3 + def * 2 + hp / 5);
  }, []);

  // 👥 4인 차원 부대 편성 (3인 선발 + 1인 전술 오퍼레이터/리더)
  const dimensionalSquad = useMemo(() => {
    const all = [...state.barracks, ...state.party].filter((h, idx, arr) => h && h.id && arr.findIndex(x => x.id === h.id) === idx);

    // 1. 오퍼레이터 확정 (지정된 operatorHero > leaderHero > playerLeader > 4번째 영웅)
    let opHero = dimDeck.operatorHero || dimDeck.leaderHero || null;
    if (!opHero && playerLeader && all.some(h => h.id === playerLeader.id)) {
      opHero = playerLeader;
    }

    // 2. 선발 3인 확정 (지정된 mainHeroes > 미지정 시 op 제외한 영웅들)
    const mains: (Mercenary | null)[] = [];
    if (dimDeck.mainHeroes && dimDeck.mainHeroes.length > 0) {
      for (const h of dimDeck.mainHeroes) {
        if (mains.length < 3 && (!opHero || h.id !== opHero.id)) {
          mains.push(h);
        }
      }
    }

    // 3. 만약 opHero가 아직 없으면 남은 영웅 중에서 선발
    if (!opHero) {
      const candidate = all.find(h => !mains.some(m => m && m.id === h.id));
      if (candidate) opHero = candidate;
    }

    // 4. 선발 3인이 부족하면 opHero를 제외한 남은 영웅으로 채움
    for (const h of all) {
      if (mains.length >= 3) break;
      if (h.id !== opHero?.id && !mains.some(m => m && m.id === h.id)) {
        mains.push(h);
      }
    }

    while (mains.length < 3) {
      mains.push(null);
    }

    const slots: Array<{ hero: Mercenary | null; role: 'main' | 'operator'; slotIndex: number; label: string }> = [
      { hero: mains[0], role: 'main', slotIndex: 0, label: tr('선발 1') },
      { hero: mains[1], role: 'main', slotIndex: 1, label: tr('선발 2') },
      { hero: mains[2], role: 'main', slotIndex: 2, label: tr('선발 3') },
      { hero: opHero, role: 'operator', slotIndex: 3, label: tr('오퍼레이터') },
    ];

    const heroes = [mains[0], mains[1], mains[2], opHero].filter((h): h is Mercenary => Boolean(h));
    const totalCp = heroes.reduce((sum, h) => sum + getHeroCombatPower(h), 0);

    return {
      mains,
      operator: opHero,
      slots,
      heroes,
      totalCp,
    };
  }, [dimDeck, playerLeader, state.barracks, state.party, getHeroCombatPower]);

  const nemesisState = state.nemesisState || gm.nemesisState;
  const bossMaxHp = nemesisState?.maxBossHp || NEMESIS_BOSS_CONFIG.maxHp;
  const bossCurrentHp = nemesisState?.currentBossHp ?? bossMaxHp;
  const bossHpPercent = Math.max(0, Math.min(100, (bossCurrentHp / bossMaxHp) * 100));
  const nemesisDailyAttempts = nemesisState?.dailyAttempts ?? 3;
  const nemesisTotalDamage = nemesisState?.totalDamage || 0;

  const tacticalTower = useMemo(() => gm.getTacticalTower(), [gm, state.invasionState, turnTick]);
  const tacticalTowerLevel = [tacticalTower.attack, tacticalTower.defense, tacticalTower.utility]
    .reduce((sum, b) => sum + (b?.tier1 || 0) + (b?.tier2 || 0) + (b?.tier3 || 0), 0);
  const isPeaceShieldActive = Boolean(state.invasionState?.peaceShieldActive);
  const invasionWins = state.invasionState?.totalWins || 0;
  const totalInvasions = state.invasionState?.totalInvasions || 0;

  // 상대 풀 로드 (차원 앵커 게이트 레벨 반영 + 실제 유저 데이터 우선 매칭 + 부족 시 봇 보충)
  // ── 🛡️ [프리시즌 고정] 유저풀 집계 전까지 전 등급 AI 봇 대진표 매칭 ──
  const refreshOpponents = useCallback(() => {
    setOpponents(generateOpponents(state.currentArenaRank, state.currentArenaRating, gateLevel));
  }, [state.currentArenaRank, state.currentArenaRating, gateLevel]);

  // 🏁 전투 완전 종료 처리 (승패 확정 시 백그라운드 전투/타이머/턴 즉시 중단)
  const finishBattle = useCallback((isWin: boolean) => {
    if (isBattleEndedRef.current || finalRewardRef.current) return;
    isBattleEndedRef.current = true;
    isProcessingRef.current = true; // 영구 잠금: 이후 어떤 턴이나 AI도 동작하지 않음
    activeCombatantIdRef.current = null;
    setActiveCombatantId(null);
    setIsShowdownCutin(false);
    isShowdownCutinRef.current = false;
    setIsLeaderUltCutin(false);
    setIsOppLeaderUltCutin(false);

    const opp = activeBattleOppRef.current;
    if (!opp) return;

    const rewardResult = gm.claimArenaMatchRewards(opp, isWin);
    const finalData = { ...rewardResult, win: isWin };
    finalRewardRef.current = finalData;
    setFinalReward(finalData);
    setCombatMetrics(Object.values(combatMetricsRef.current));
    try {
      SoundManager.getInstance().play(isWin ? 'victory' : 'defeat');
    } catch (_) {}
    refreshOpponents();
  }, [gm, refreshOpponents]);

  useEffect(() => {
    refreshOpponents();
  }, [refreshOpponents]);

  // ── 🏆 프리시즌 AI 전술 훈련 리그 순위표 로드 ──────────────────────────
  const fetchLeaderboard = useCallback(async () => {
    setIsLoadingLb(true);
    // 플레이어 정보 생성
    const playerEntry: LeaderboardEntry = {
      rank: 0,
      nickname: '내 원정단 (지휘관)',
      rating: state.currentArenaRating,
      level: Math.max(1, Math.floor(state.currentArenaRating / 75)),
      leaderTitle: '방주 성채 수호단',
      gateLevel: gateLevel,
      isPlayer: true,
    };

    // 프리시즌 봇 로스터를 기반으로 순위표 엔트리 생성
    const botEntries: LeaderboardEntry[] = PRESEASON_BOT_ROSTER.map((b) => ({
      rank: 0,
      nickname: `${b.name} (${b.guild})`,
      rating: b.rating,
      level: b.level || calcArenaBotLevelFromRating(b.rating),
      leaderTitle: '',
      gateLevel: Math.max(1, Math.min(10, Math.floor(b.rating / 250))),
      isPlayer: false,
    }));

    // 레이팅 내림차순 정렬 후 순위 부여
    const combined = [playerEntry, ...botEntries].sort((a, b) => b.rating - a.rating);
    const rankedList: LeaderboardEntry[] = combined.map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }));

    setLeaderboard(rankedList);
    setIsLoadingLb(false);
  }, [state.currentArenaRating, gateLevel]);

  useEffect(() => {
    if (tab === 'ranking') {
      fetchLeaderboard();
    }
  }, [tab, fetchLeaderboard]);

  // ── ⚔️ 3v3 아레나 전투 시작 (진영 초기화) ──────────────────────────────────
  const startPvpSimulation = (opp: ArenaOpponent) => {
    const check = gm.isDimensionalSquadReady();
    if (!check.isReady) {
      SoundManager.getInstance().play('debuff');
      gameDialog.alert({
        title: '⚔️ 차원 3인 부대 편성 필요',
        message: check.reason || '차원 아레나 결투는 3인 부대(전열/중열/후열)가 모두 편성되어야 진행할 수 있습니다.',
        icon: '⚠️',
      });
      return;
    }

    setActiveBattleOpp(opp);
    setCountdown(3);
    setBattleLogs([]);
    setFinalReward(null);
    finalRewardRef.current = null;
    isBattleEndedRef.current = false;
    setBattleRound(1);
    setActionBanner(null);
    setVfxList([]);
    setFeverBadges([]);
    setOppFeverBadges([]);
    setShowdownPlayerBadges([]);
    setShowdownOppBadges([]);
    setShowdownRevealIndex(0);
    setIsShowdownEvaluated(false);
    setIsShowdownCutin(false);
    isShowdownCutinRef.current = false;
    setPlayerFeverWins(0);
    playerFeverWinsRef.current = 0;
    setOppFeverWins(0);
    oppFeverWinsRef.current = 0;
    setFeverCallLead(null);
    feverCallLeadRef.current = null;
    setFeverCallCountdown(3);
    feverCallCountdownRef.current = 3;
    setFeverCallHistory([]);
    feverCallHistoryRef.current = [];
    setIsFeverReportExpanded(false);
    setIsLeaderUltCutin(false);
    setIsOppLeaderUltCutin(false);
    gm.emit('arenaBattleStateChanged', true);
    gm.emit('phaserSceneChange', 'arena_battle');
    try {
      SoundManager.getInstance().playBgm('battle');
    } catch (_) {}

    // 1. 아군 3+1 덱 파싱 (3인 선발 + 1인 전술 오퍼레이터)
    const { mainHeroes, operatorHero, leaderHero } = gm.getDimensionalDeck();
    const activePlayerOp = operatorHero || leaderHero;
    setPlayerLeader(activePlayerOp);
    setPlayerSupporter(null);

    // 2. 적군 3+1 덱 파싱 (opp.defenseDeck 기준 3선발 + 1인 오퍼레이터)
    const oDeck = opp.defenseDeck || [];
    const oppMainHeroes = oDeck.slice(0, 3);
    const oppOperatorHero = oDeck[3] || null;
    setOppLeader(oppOperatorHero);
    setOppSupporter(null);

    // 적 오퍼레이터 가호 보너스 계산 (동등한 전투 조건)
    const oppLeaderBlessing = oppOperatorHero ? gm.getOperatorBlessing(oppOperatorHero) : null;
    setOppLeaderBlessing(oppLeaderBlessing);

    // 🌟 [PVE 통일성] 클래스 고유 스킬, 장착 마도서 스킬, 특수 궁극기 및 무기 인챈트 스킬을 PVE와 100% 동일하게 해석
    const buildHeroCombatSkills = (h: any, cls: CharacterClass, gmInstance: GameManager): Skill[] => {
      const skills: Skill[] = [];

      // 1. 기본 공격 (Basic Attack) - 무기 인챈트 스킬 부여 시 해당 스킬 우선 적용
      const weaponEnchantSkill = h.equipment?.weapon?.prefix?.grantedSkill;
      if (weaponEnchantSkill) {
        skills.push(weaponEnchantSkill);
      } else {
        skills.push({
          id: 'basic_attack',
          name: '기본 공격',
          description: '단일 대상에게 100% 위력의 물리 기본 공격을 가합니다. (마나 소모 없음)',
          manaCost: 0,
          cooldown: 0,
          targetType: 'single_enemy',
          power: 1.0,
          effectType: 'damage',
          icon: '⚔️',
        });
      }

      // 2. 클래스 고유 특수 오의 / 궁극기 (Special Skill)
      if (cls.specialSkill) {
        const resSpec = gmInstance.resolveSkillData(cls.specialSkill.id, h);
        skills.push(resSpec || cls.specialSkill);
      }

      // 3. 영웅이 장착한 액티브 스킬 (Equipped Grimoire / Learned Skills)
      if (h.equippedSkills && h.equippedSkills.length > 0) {
        h.equippedSkills.forEach((sid: string) => {
          const resolved = gmInstance.resolveSkillData(sid, h);
          if (resolved && !skills.some(s => s.id === resolved.id)) {
            skills.push(resolved);
          }
        });
      }

      // 4. 부족한 슬롯은 클래스 기본 스킬로 보충
      cls.skills.forEach(s => {
        if (!skills.some(existing => existing.id === s.id)) {
          const resNormal = gmInstance.resolveSkillData(s.id, h);
          skills.push(resNormal || s);
        }
      });

      return skills;
    };

    // 3. 아군 3인 선발 전투원 빌드
    // 상대와 동일하게 오퍼레이터(리더) 가호를 공격력/방어력/HP에 반영
    const pLeaderHero = leaderHero || operatorHero;
    const pBuffs = pLeaderHero ? gm.getLeaderBlessing(pLeaderHero)?.buffs : undefined;
    const pAll = pBuffs?.allStatsBonus || 1.0;
    const pCombatants: ArenaCombatant[] = mainHeroes.map((h, idx) => {
      const base = gm.getHeroEffectiveStats(h);
      const eff = {
        ...base,
        atk: Math.round(base.atk * (pBuffs?.atkBonus || 1.0) * pAll),
        def: Math.round(base.def * (pBuffs?.defBonus || 1.0) * pAll),
        maxHp: Math.round(base.maxHp * (pBuffs?.maxHpBonus || 1.0) * pAll),
      };
      const cls = CHARACTER_CLASSES[h.classId] || CHARACTER_CLASSES['squire'];
      const allSkills: Skill[] = buildHeroCombatSkills(h, cls, gm);
      return {
        id: h.id,
        name: h.name,
        classId: h.classId,
        className: cls.name,
        grade: h.grade,
        level: h.level,
        position: idx === 0 ? 'front' : idx === 1 ? 'mid' : 'back',
        currentHp: eff.maxHp,
        maxHp: eff.maxHp,
        currentMp: eff.maxMp,
        maxMp: eff.maxMp,
        atk: eff.atk,
        def: eff.def,
        spd: eff.spd,
        luck: eff.luck,
        skills: allSkills,
        isPlayer: true,
        cooldowns: {},
        statusEffects: [],
        icon: allSkills[1]?.icon || cls.skills[0]?.icon || '⚔️',
        portraitUrl: getCombatantPortrait(h),
        drainPercent: eff.drainPercent,
        defPenetration: eff.defPenetration,
        damageBonus: eff.damageBonus,
        critRateBonus: eff.critRateBonus,
        critDmg: eff.critDmg,
      };
    });

    // 4. 적군 3인 선발 전투원 빌드 (레벨 성장치, 레이팅 스케일, 리더 가호 반영)
    const oCombatants: ArenaCombatant[] = oppMainHeroes.map((h, idx) => {
      const cls = CHARACTER_CLASSES[h.classId] || CHARACTER_CLASSES['squire'];
      const allSkills: Skill[] = buildHeroCombatSkills(h, cls, gm);

      const lvlBonus = 1 + (h.level - 1) * 0.08;
      const ratingScale = Math.max(1.0, opp.rating / 1000);
      const oppAtkBonus = oppLeaderBlessing?.buffs?.atkBonus || 1.0;
      const oppDefBonus = oppLeaderBlessing?.buffs?.defBonus || 1.0;
      const oppHpBonus = oppLeaderBlessing?.buffs?.maxHpBonus || (oppLeaderBlessing?.buffs as any)?.hpBonus || 1.0;
      const oppAllBonus = oppLeaderBlessing?.buffs?.allStatsBonus || 1.0;

      const maxHp = Math.round((cls.baseStats.hp * lvlBonus * 2.3 + h.level * 25) * ratingScale * oppHpBonus * oppAllBonus);
      const maxMp = cls.baseStats.mp;
      const calcAtk = Math.round((cls.baseStats.atk * lvlBonus * 1.5 + h.level * 5) * ratingScale * oppAtkBonus * oppAllBonus);
      const calcDef = Math.round((cls.baseStats.def * lvlBonus * 1.3 + h.level * 3) * ratingScale * oppDefBonus * oppAllBonus);
      const calcSpd = Math.round(cls.baseStats.spd * (1 + (h.level - 1) * 0.03));

      return {
        id: `opp_${idx}_${h.classId}`,
        name: h.name,
        classId: h.classId,
        className: cls.name,
        grade: h.grade || 'veteran',
        level: h.level,
        position: idx === 0 ? 'front' : idx === 1 ? 'mid' : 'back',
        currentHp: maxHp,
        maxHp: maxHp,
        currentMp: maxMp,
        maxMp: maxMp,
        atk: calcAtk,
        def: calcDef,
        spd: calcSpd,
        luck: cls.baseStats.luck,
        skills: allSkills,
        isPlayer: false,
        cooldowns: {},
        statusEffects: [],
        icon: allSkills[1]?.icon || cls.skills[0]?.icon || '👾',
        portraitUrl: getCombatantPortrait(h),
      };
    });

    playerTeamRef.current = pCombatants;
    oppTeamRef.current = oCombatants;
    targetEnemyIdRef.current = oCombatants[0]?.id || null;
    setPlayerTeam(pCombatants);
    setOppTeam(oCombatants);
    setTargetEnemyId(oCombatants[0]?.id || null);
    if (pCombatants.length > 0) setLastPlayerAttacker(pCombatants[0]);
    if (oCombatants.length > 0) setLastEnemyAttacker(oCombatants[0]);

    // ⚡ [성능 최적화] 전장 돌입 직후 전투원 포트레이트 및 전체 39종 VFX 스프라이트 사전 캐싱 (0ms 지연)
    try {
      const combatImages: (string | undefined)[] = [];
      pCombatants.forEach(c => combatImages.push(toWebp(c.portraitUrl) || getCombatantPortrait(c)));
      oCombatants.forEach(c => combatImages.push(toWebp(c.portraitUrl) || getCombatantPortrait(c)));
      if (activePlayerOp) combatImages.push(getCombatantPortrait(activePlayerOp));
      if (oppOperatorHero) combatImages.push(getCombatantPortrait(oppOperatorHero));
      CustomAssetService.preloadImages(combatImages);
      prewarmVfxSprites();
    } catch (_) {}

    // 📊 전투 딜미터기 메트릭스 초기화 (3인 선발 + 1인 오퍼레이터 구성)
    const initMetrics: Record<string, CombatantMetrics> = {};
    pCombatants.forEach(c => {
      initMetrics[c.id] = {
        id: c.id,
        name: c.name,
        className: c.className,
        classId: c.classId,
        grade: c.grade,
        level: c.level,
        icon: c.icon,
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
    if (activePlayerOp) {
      initMetrics[activePlayerOp.id] = {
        id: activePlayerOp.id,
        name: `${activePlayerOp.name} (⚡오퍼레이터)`,
        className: CHARACTER_CLASSES[activePlayerOp.classId]?.name || '오퍼레이터',
        classId: activePlayerOp.classId,
        grade: activePlayerOp.grade,
        level: activePlayerOp.level,
        icon: '⚡',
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
    oCombatants.forEach(c => {
      initMetrics[c.id] = {
        id: c.id,
        name: c.name,
        className: c.className,
        classId: c.classId,
        grade: c.grade,
        level: c.level,
        icon: c.icon,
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
    if (oppOperatorHero) {
      initMetrics['opp_operator'] = {
        id: 'opp_operator',
        name: `${oppOperatorHero.name} (⚡상대 오퍼레이터)`,
        className: CHARACTER_CLASSES[oppOperatorHero.classId]?.name || '오퍼레이터',
        classId: oppOperatorHero.classId,
        grade: oppOperatorHero.grade,
        level: oppOperatorHero.level,
        icon: '⚡',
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

    // 🏃 속도(SPD) 내림차순으로 전체 턴 순서 큐 생성 (정통 속도 기반 턴제 진행)
    const allSorted = [...pCombatants, ...oCombatants].sort((a, b) => b.spd - a.spd || b.luck - a.luck);
    const queueIds = allSorted.map(c => c.id);
    roundQueueRef.current = queueIds;
    setRoundQueue(queueIds);
    activeCombatantIdRef.current = queueIds[0] || null;
    setActiveCombatantId(queueIds[0] || null);

    isProcessingRef.current = false;
    setTurnTick(0);
  };

  // ⏱️ 차원 아레나 3초 카운트다운 타이머 (영지 침공과 동일한 몰입형 카운트 인트로)
  useEffect(() => {
    if (!activeBattleOpp || countdown === null) return;
    if (countdown === 3) {
      SoundManager.getInstance().play('heavy_hit');
      const timer3 = setTimeout(() => {
        setCountdown(2);
        SoundManager.getInstance().play('lightning');
      }, 1000);
      return () => clearTimeout(timer3);
    }
    if (countdown === 2) {
      const timer2 = setTimeout(() => {
        setCountdown(1);
        SoundManager.getInstance().play('fire');
      }, 1000);
      return () => clearTimeout(timer2);
    }
    if (countdown === 1) {
      const timer1 = setTimeout(() => {
        setCountdown('ENGAGE');
        SoundManager.getInstance().play('crit');
      }, 1000);
      return () => clearTimeout(timer1);
    }
    if (countdown === 'ENGAGE') {
      const timerEnd = setTimeout(() => {
        setCountdown(null);
      }, 1100);
      return () => clearTimeout(timerEnd);
    }
  }, [countdown, activeBattleOpp]);

  // 🔥 아군 피버 뱃지 추가 헬퍼 (주간 금지 배지 필터링)
  const addFeverBadge = useCallback((badgeType: FeverBadgeType) => {
    const banned = getWeeklyBannedBadge();
    if (banned !== 'none' && badgeType === banned) return;
    if (feverBadgesRef.current.length >= 5) return;
    const next = [...feverBadgesRef.current, badgeType];
    feverBadgesRef.current = next;
    setFeverBadges(next);
    if (next.length >= 5 && feverCallLeadRef.current === null && oppFeverBadgesRef.current.length < 5) {
      feverCallLeadRef.current = 'player';
      feverCallCountdownRef.current = 3;
      setFeverCallLead('player');
      setFeverCallCountdown(3);
    }
  }, []);

  // 💀 적군 피버 뱃지 추가 헬퍼 (주간 금지 배지 필터링)
  const addOppFeverBadge = useCallback((badgeType: FeverBadgeType) => {
    const banned = getWeeklyBannedBadge();
    if (banned !== 'none' && badgeType === banned) return;
    if (oppFeverBadgesRef.current.length >= 5) return;
    const next = [...oppFeverBadgesRef.current, badgeType];
    oppFeverBadgesRef.current = next;
    setOppFeverBadges(next);
    if (next.length >= 5 && feverCallLeadRef.current === null && feverBadgesRef.current.length < 5) {
      feverCallLeadRef.current = 'opp';
      feverCallCountdownRef.current = 3;
      setFeverCallLead('opp');
      setFeverCallCountdown(3);
    }
  }, []);

  // 💥 2단계: 피버콜 승부 판정 연출이 사라진 후 궁극기 연출 폭발 및 전투 재개
  const executeFeverUltimateAfterShowdown = useCallback((
    showdown: ShowdownResult,
    isPlayerDomination: boolean,
    isOppDomination: boolean
  ) => {
    if (isBattleEndedRef.current || finalRewardRef.current) return;

    const isPlayerWin = showdown.outcome === 'player_win';
    const isOppWin = showdown.outcome === 'opp_win';
    const isClash = showdown.outcome === 'clash';

    const pCombatants = playerTeamRef.current;
    const oCombatants = oppTeamRef.current;

    // 👑 아군 전술 오퍼레이터 및 궁극기 파싱
    const dimDeck = gm.getDimensionalDeck();
    const activeOperator = playerLeaderRef.current || dimDeck.operatorHero || dimDeck.leaderHero;
    const opCls = activeOperator ? CHARACTER_CLASSES[activeOperator.classId] : null;
    const opSpecialSkill = opCls ? (opCls.specialSkill || opCls.skills[0]) : null;
    const opBonusDmg = activeOperator ? Math.round((activeOperator.stats.atk || 120) * (isClash ? 0.8 : 1.5)) : 0;

    // 배지 슬롯 정산 (쇼다운 종료 즉시 비움)
    setFeverBadges([]);
    feverBadgesRef.current = [];
    setOppFeverBadges([]);
    oppFeverBadgesRef.current = [];

    // 사운드 및 배너 연출
    try {
      SoundManager.getInstance().play(isPlayerDomination ? 'victory' : isPlayerWin ? 'boss_skill' : isOppWin ? 'heavy_hit' : 'slash');
    } catch (_) {}

    if (isPlayerDomination) {
      setActionBanner({
        text: '🏆 [피버 전술 압도 (FEVER DOMINATION)]',
        sub: fmtTr('피버콜 3회 승리 달성! 오퍼레이터 [{0}]의 전술 폭격으로 적 결투 부대를 완전히 제압했습니다!', tr(activeOperator?.name || '지휘관')),
        color: '#ffd54f'
      });
    } else if (isOppDomination) {
      setActionBanner({
        text: '💀 [적군 피버 전술 압도]',
        sub: '적의 피버콜 3회 성공으로 결투에서 패배했습니다.',
        color: '#ff416c'
      });
    } else {
      setActionBanner({
        text: `${showdown.icon} ${showdown.bannerTitle}`,
        sub: isPlayerWin && opSpecialSkill
          ? fmtTr('[오퍼레이터 궁극기] {0}의 [{1}] 전탄 발사! ({2})', tr(activeOperator?.name || ''), tr(opSpecialSkill.name), tr(showdown.playerSynergy.name))
          : `${tr(showdown.bannerSub)} (${tr(showdown.playerSynergy.name)} vs ${tr(showdown.oppSynergy.name)})`,
        color: isPlayerWin ? '#c8aa6e' : isOppWin ? '#ff416c' : '#ffd54f'
      });
    }

    // 컷인 배너 활성화
    if (isPlayerWin || isPlayerDomination) {
      setIsLeaderUltCutin(true);
    } else if (isOppWin || isOppDomination) {
      setIsOppLeaderUltCutin(true);
    }

    // 1. 아군 공격/효과 적용 (아군 승리 또는 동급 격돌)
    if (isPlayerWin || isClash) {
      const syn = showdown.playerSynergy;
      const pLeader = pCombatants.find(c => c.currentHp > 0) || pCombatants[0];
      const baseAtk = pLeader?.atk || 120;
      const mult = (syn.powerMult || 1.4) * (isClash ? 0.6 : 1.0);
      const critMult = syn.critRateBonus >= 0.5 ? 1.6 : 1.2;
      const finalDmg = isPlayerDomination ? 999999 : Math.round(baseAtk * mult * critMult) + opBonusDmg;

      const livingOpp = oCombatants.filter(c => c.currentHp > 0);
      const updatedOpp = oCombatants.map(c => {
        if (c.currentHp <= 0) return c;
        const newHp = isPlayerDomination ? 0 : Math.max(0, c.currentHp - finalDmg);
        return {
          ...c,
          currentHp: newHp,
          statusEffects: syn.stunTurns > 0 ? [
            ...c.statusEffects,
            { id: 'fever_stun', name: '그로기', type: 'stun', duration: syn.stunTurns, turnsLeft: syn.stunTurns, totalTurns: syn.stunTurns, magnitude: 1, source: 'fever', icon: '💫' } as unknown as StatusEffect
          ] : c.statusEffects
        };
      });

      // 전투 로그 기록
      setBattleLogs(prev => [
        ...prev,
        {
          round: battleRound,
          attacker: activeOperator ? `오퍼레이터 ${activeOperator.name}` : (pLeader?.name || '아군 리더'),
          defender: '적 전체',
          damage: finalDmg,
          isCrit: true,
          skillName: isPlayerDomination
            ? '🏆 피버 3승 즉시 제압 (Domination)'
            : opSpecialSkill
            ? `피버 연계 [${syn.name} + ${opSpecialSkill.name}]`
            : syn.name,
          side: 'player'
        }
      ]);

      // VFX 출력
      const opVfxPair = resolveCombatVfxAndSfx(
        opSpecialSkill || 'basic',
        activeOperator?.classId || pLeader?.classId,
        true,
        2
      );
      livingOpp.forEach((t, i) => {
        const idx = Math.max(0, oCombatants.findIndex(c => c.id === t.id));
        const colX = idx === 0 ? 20 : idx === 1 ? 50 : 80;
        setTimeout(() => {
          setVfxList(prev => [...prev, {
            id: `vfx_showdown_p_${Date.now()}_${t.id}_${i}`,
            type: opVfxPair.vfx,
            damage: finalDmg,
            isCrit: true,
            tier: 2,
            x: colX,
            y: 24,
            duration: 700
          }]);
          gm.emit('battleHitEffect', { x: colX, y: 24, color: 0xc8aa6e, isCrit: true, type: opVfxPair.vfx });
        }, i * 70);
      });
      try {
        if (opVfxPair.sfx) SoundManager.getInstance().play(opVfxPair.sfx, { x: 50 });
        else SoundManager.getInstance().play('crit', { x: 50 });
      } catch (_) {}

      // 아군 부활 / 회복 효과 적용
      let updatedPTeam = [...pCombatants];
      if (syn.reviveFallen) {
        const deadIdx = updatedPTeam.findIndex(c => c.currentHp <= 0);
        if (deadIdx >= 0) {
          const targetHero = updatedPTeam[deadIdx];
          const reviveHp = Math.round(targetHero.maxHp * (syn.reviveHpPct || 0.5));
          updatedPTeam[deadIdx] = { ...targetHero, currentHp: reviveHp, statusEffects: [], isDead: false, isPermanentlyDead: false, deathCountdown: undefined };
        }
      }
      if (syn.partyShieldPct > 0) {
        updatedPTeam = updatedPTeam.map(c => c.currentHp <= 0 ? c : {
          ...c,
          statusEffects: [
            ...c.statusEffects,
            { id: 'fever_shield', name: '에테르 방벽', type: 'shield', duration: 2, turnsLeft: 2, totalTurns: 2, magnitude: Math.round(c.maxHp * syn.partyShieldPct), source: 'fever', icon: '🛡️' } as unknown as StatusEffect
          ]
        });
      }

      oppTeamRef.current = updatedOpp;
      setOppTeam(updatedOpp);
      playerTeamRef.current = updatedPTeam;
      setPlayerTeam(updatedPTeam);

      // 📊 아군 오퍼레이터 딜미터기 기록 갱신
      if (activeOperator && combatMetricsRef.current[activeOperator.id]) {
        const mOp = combatMetricsRef.current[activeOperator.id];
        mOp.actionsCount = (mOp.actionsCount || 0) + 1;
        const totalOpDmg = finalDmg * livingOpp.length;
        mOp.damageDealt += totalOpDmg;
        mOp.combosTriggered += 1;
        if (syn.partyShieldPct > 0 || syn.reviveFallen) {
          mOp.healingDone += Math.round(finalDmg * 0.3);
        }
        livingOpp.forEach(t => {
          if (t.currentHp <= finalDmg || isPlayerDomination) {
            mOp.kills += 1;
          }
          if (combatMetricsRef.current[t.id]) {
            combatMetricsRef.current[t.id].damageTaken += isPlayerDomination ? t.currentHp : Math.min(t.currentHp, finalDmg);
          }
        });
      }
    }

    // 2. 적군 공격/효과 적용 (적군 승리 또는 동급 격돌)
    if (!isPlayerDomination && (isOppWin || isClash)) {
      const syn = showdown.oppSynergy;
      const oLeader = oCombatants.find(c => c.currentHp > 0) || oCombatants[0];
      const baseAtk = oLeader?.atk || 120;
      const mult = (syn.powerMult || 1.4) * (isClash ? 0.6 : 1.0);
      const critMult = syn.critRateBonus >= 0.5 ? 1.5 : 1.2;
      const finalDmg = isOppDomination ? 999999 : Math.round(baseAtk * mult * critMult);

      const livingP = playerTeamRef.current.filter(c => c.currentHp > 0);
      const updatedP = playerTeamRef.current.map(c => {
        if (c.currentHp <= 0) return c;
        const newHp = isOppDomination ? 0 : Math.max(0, c.currentHp - finalDmg);
        return { ...c, currentHp: newHp };
      });

      // VFX 출력
      const oppOpSpecialSkill = oppLeader ? (CHARACTER_CLASSES[oppLeader.classId]?.specialSkill || null) : null;
      const oppOpVfxPair = resolveCombatVfxAndSfx(
        oppOpSpecialSkill || 'basic',
        oppLeader?.classId || oLeader?.classId,
        true,
        2
      );
      livingP.forEach((t, i) => {
        const idx = Math.max(0, playerTeamRef.current.findIndex(c => c.id === t.id));
        const colX = idx === 0 ? 20 : idx === 1 ? 50 : 80;
        setTimeout(() => {
          setVfxList(prev => [...prev, {
            id: `vfx_showdown_o_${Date.now()}_${t.id}_${i}`,
            type: oppOpVfxPair.vfx,
            damage: finalDmg,
            isCrit: true,
            tier: 2,
            x: colX,
            y: 74,
            duration: 700
          }]);
          gm.emit('battleHitEffect', { x: colX, y: 74, color: 0xff416c, isCrit: true, type: oppOpVfxPair.vfx });
        }, i * 70);
      });
      try {
        if (oppOpVfxPair.sfx) SoundManager.getInstance().play(oppOpVfxPair.sfx, { x: 50 });
        else SoundManager.getInstance().play('crit', { x: 50 });
      } catch (_) {}

      playerTeamRef.current = updatedP;
      setPlayerTeam(updatedP);

      // 📊 상대 오퍼레이터 딜미터기 기록 갱신
      if (combatMetricsRef.current['opp_operator']) {
        const mOppOp = combatMetricsRef.current['opp_operator'];
        mOppOp.actionsCount = (mOppOp.actionsCount || 0) + 1;
        const totalOppDmg = finalDmg * livingP.length;
        mOppOp.damageDealt += totalOppDmg;
        mOppOp.combosTriggered += 1;
        livingP.forEach(t => {
          if (t.currentHp <= finalDmg || isOppDomination) {
            mOppOp.kills += 1;
          }
          if (combatMetricsRef.current[t.id]) {
            combatMetricsRef.current[t.id].damageTaken += isOppDomination ? t.currentHp : Math.min(t.currentHp, finalDmg);
          }
        });
      }
    }

    // 4. 궁극기 연출 지속(1.6초) 후 승패 체크 및 전투 재개
    setTimeout(() => {
      if (isBattleEndedRef.current || finalRewardRef.current) return;

      setIsLeaderUltCutin(false);
      setIsOppLeaderUltCutin(false);

      const oppRemains = oppTeamRef.current.filter(c => c.currentHp > 0);
      const pRemains = playerTeamRef.current.filter(c => c.currentHp > 0);

      if (oppRemains.length === 0 || isPlayerDomination) {
        finishBattle(true);
        return;
      } else if (pRemains.length === 0 || isOppDomination) {
        finishBattle(false);
        return;
      }

      // 🏃 전투 재개! 다음 턴 진행
      isProcessingRef.current = false;
      setTurnTick(t => t + 1);
    }, 1600);
  }, [gm, gateLevel, battleRound, finishBattle]);

  // ⚔️🔥 1단계: 피버 콜 (Fever Call) 대결 판정 및 컷인 개시 (필드 전투 일시 정지)
  const triggerFeverShowdown = useCallback((isTimeout = false, timeoutWinner?: 'player' | 'opp') => {
    if (isBattleEndedRef.current || finalRewardRef.current) return;
    const pCombatants = playerTeamRef.current;
    const oCombatants = oppTeamRef.current;
    if (pCombatants.length === 0 || oCombatants.length === 0) return;

    // ⚔️ [핵심 룰] 정상 발동 시 양측 모두 5개 완충 시에만 발동! (타임아웃 시에는 완성 측 승리로 발동)
    if (!isTimeout) {
      if (feverBadgesRef.current.length < 5 || oppFeverBadgesRef.current.length < 5) {
        return;
      }
    }

    if (isShowdownCutinRef.current) return;
    isShowdownCutinRef.current = true;

    // ⏸️ 필드 전투 즉시 일시 정지 (턴 및 AI 정지)
    isProcessingRef.current = true;

    // 피버콜 리드 및 카운트다운 초기화
    feverCallLeadRef.current = null;
    setFeverCallLead(null);
    feverCallCountdownRef.current = 3;
    setFeverCallCountdown(3);

    const playerParty = pCombatants.map(c => ({
      classId: c.classId,
      currentHp: c.currentHp,
      maxHp: c.maxHp
    } as any));
    const oppParty = oCombatants.map(c => ({
      classId: c.classId,
      currentHp: c.currentHp,
      maxHp: c.maxHp
    } as any));

    let showdown: ShowdownResult;
    if (isTimeout && timeoutWinner) {
      const isPlayerWin = timeoutWinner === 'player';
      const playerSynergy = evaluateFeverSynergy(feverBadgesRef.current, playerParty);
      const oppSynergy = evaluateFeverSynergy(oppFeverBadgesRef.current, oppParty);
      showdown = {
        outcome: isPlayerWin ? 'player_win' : 'opp_win',
        playerSynergy,
        oppSynergy,
        playerAffinity: 'neutral',
        oppAffinity: 'neutral',
        playerScore: isPlayerWin ? 100 : 0,
        oppScore: isPlayerWin ? 0 : 100,
        bannerTitle: isPlayerWin ? '상대 피버콜 시간 초과 (3턴 미완성) - 아군 부전승!' : '아군 피버콜 시간 초과 (3턴 미완성) - 상대 부전승!',
        bannerSub: isPlayerWin ? '상대가 3턴 내에 피버를 완성하지 못해 실격 처리되었습니다.' : '아군이 3턴 내에 피버를 완성하지 못해 실격 처리되었습니다.',
        narrative: isPlayerWin
          ? `상대가 3턴 내에 피버를 완성하지 못해 시간 초과로 실격 패배했습니다! 아군 [${playerSynergy.name}] 피버콜 완성에 따른 완승!`
          : `3턴 내에 아군 피버를 완성하지 못해 시간 초과로 실격 처리되었습니다. 상대 [${oppSynergy.name}] 피버콜 완성에 따른 패배...`,
        icon: isPlayerWin ? '🏆' : '💀'
      };
    } else {
      showdown = resolveFeverShowdown(
        feverBadgesRef.current,
        oppFeverBadgesRef.current,
        playerParty,
        oppParty
      );
    }

    // 🃏 쇼다운 배지 스냅샷 캡처 및 순차 오픈 시퀀스 시작
    const pBadgesSnapshot = [...feverBadgesRef.current];
    const oBadgesSnapshot = [...oppFeverBadgesRef.current];
    setShowdownPlayerBadges(pBadgesSnapshot);
    setShowdownOppBadges(oBadgesSnapshot);
    setShowdownRevealIndex(0);
    setIsShowdownEvaluated(false);

    setShowdownResult(showdown);
    setIsShowdownCutin(true);

    // 📜 피버콜 대결 히스토리 기록 (아레나 리포트 출력용)
    const historyEntry = {
      round: feverCallHistoryRef.current.length + 1,
      playerSynergy: {
        id: showdown.playerSynergy.id,
        name: showdown.playerSynergy.name,
        icon: showdown.playerSynergy.icon,
        summary: showdown.playerSynergy.summary,
      },
      oppSynergy: {
        id: showdown.oppSynergy.id,
        name: showdown.oppSynergy.name,
        icon: showdown.oppSynergy.icon,
        summary: showdown.oppSynergy.summary,
      },
      playerBadges: [...pBadgesSnapshot],
      oppBadges: [...oBadgesSnapshot],
      playerScore: showdown.playerScore,
      oppScore: showdown.oppScore,
      outcome: showdown.outcome,
      isTimeout,
      bannerTitle: showdown.bannerTitle,
    };
    feverCallHistoryRef.current = [...feverCallHistoryRef.current, historyEntry];
    setFeverCallHistory(feverCallHistoryRef.current);

    const isPlayerWin = showdown.outcome === 'player_win';
    const isOppWin = showdown.outcome === 'opp_win';

    // 🏆 피버콜 승리 카운트 갱신
    let newPlayerWins = playerFeverWinsRef.current;
    let newOppWins = oppFeverWinsRef.current;
    if (isPlayerWin) {
      newPlayerWins += 1;
      playerFeverWinsRef.current = newPlayerWins;
      setPlayerFeverWins(newPlayerWins);
    } else if (isOppWin) {
      newOppWins += 1;
      oppFeverWinsRef.current = newOppWins;
      setOppFeverWins(newOppWins);
    }

    const isPlayerDomination = newPlayerWins >= 3;
    const isOppDomination = newOppWins >= 3;

    // 🃏 5개 뱃지 순차적 오픈 타이머 (220ms 간격)
    for (let i = 1; i <= 5; i++) {
      setTimeout(() => {
        if (isBattleEndedRef.current || finalRewardRef.current) return;
        setShowdownRevealIndex(i);
        try {
          SoundManager.getInstance().play(i === 5 ? 'heavy_hit' : 'equip');
        } catch (_) {}
      }, i * 220);
    }

    // ⚡ 5개 배지 전체 오픈 완료 후 1.35초 시점에 족보 확정 및 승자 광채 방출!
    setTimeout(() => {
      if (isBattleEndedRef.current || finalRewardRef.current) return;
      setIsShowdownEvaluated(true);
      try {
        if (isPlayerWin) {
          SoundManager.getInstance().play('boss_skill');
        } else if (isOppWin) {
          SoundManager.getInstance().play('heavy_hit');
        } else {
          SoundManager.getInstance().play('slash');
        }
      } catch (_) {}
    }, 1350);

    // 🎬 3.0초 후: 피버콜 연출 닫힘 ➔ 연출이 사라진 직후 궁극기 연출부터 전투 재개!
    setTimeout(() => {
      if (isBattleEndedRef.current || finalRewardRef.current) return;
      setIsShowdownCutin(false);
      isShowdownCutinRef.current = false;
      setShowdownResult(null);
      setShowdownRevealIndex(0);
      setIsShowdownEvaluated(false);

      // 💥 피버콜 연출이 사라진 직후 2단계 궁극기 연출 폭발 실행!
      executeFeverUltimateAfterShowdown(showdown, isPlayerDomination, isOppDomination);
    }, 3000);
  }, [executeFeverUltimateAfterShowdown]);

  const triggerLeaderUltimate = useCallback(() => {
    if (feverBadgesRef.current.length >= 5 && oppFeverBadgesRef.current.length >= 5) {
      triggerFeverShowdown();
    }
  }, [triggerFeverShowdown]);

  // 💀 적군 리더 궁극기 자동 발동 실행 함수 (피버 쇼다운 통합)
  const triggerOppLeaderUltimate = useCallback(() => {
    if (feverBadgesRef.current.length >= 5 && oppFeverBadgesRef.current.length >= 5) {
      triggerFeverShowdown();
    }
  }, [triggerFeverShowdown]);

  // 🩸 지속 피해 적용 (보호막 무시, HP가 0이 되면 사경 돌입)
  const applyArenaDot = useCallback((me: ArenaCombatant, dot: number) => {
    const dmg = Math.min(me.currentHp, Math.max(1, Math.round(dot)));
    me.currentHp -= dmg;
    if (combatMetricsRef.current[me.id]) combatMetricsRef.current[me.id].damageTaken += dmg;
    const side = me.isPlayer ? playerTeamRef.current : oppTeamRef.current;
    const idx = Math.max(0, side.findIndex(c => c.id === me.id));
    setVfxList(prev => [...prev, {
      id: `arena_dot_${Date.now()}_${me.id}`,
      type: 'status_bleed',
      damage: dmg,
      x: idx === 0 ? 20 : idx === 1 ? 50 : 80,
      y: me.isPlayer ? 74 : 24,
      duration: 500,
    }]);
    if (me.currentHp <= 0 && me.deathCountdown === undefined) {
      me.deathCountdown = 3;
      me.isDead = true;
      gm.addLog(`💀 [사경 위기] ${me.name}이(가) 지속 피해로 쓰러져 사경을 헤맵니다! (3턴 유예)`, me.isPlayer ? 'danger' : 'normal');
    }
  }, [gm]);

  // ── 턴 액션 실행 (광역기 다중 타겟 및 정상 공방 처리) ──────────────────────
  const executeCombatMove = useCallback((attacker: ArenaCombatant, skill: Skill, target: ArenaCombatant) => {
    const opp = activeBattleOppRef.current;
    if (!opp || finalRewardRef.current || isBattleEndedRef.current) return;

    // 공격자 상태 기록
    if (attacker.isPlayer) {
      setLastPlayerAttacker(attacker);
    } else {
      setLastEnemyAttacker(attacker);
    }

    // 1. 쿨다운 1턴씩 감소 & 마나 및 쿨다운 적용
    const nextCooldowns = { ...attacker.cooldowns };
    Object.keys(nextCooldowns).forEach(sid => {
      if (nextCooldowns[sid] > 0) nextCooldowns[sid] -= 1;
    });

    let currentMp = attacker.currentMp;
    if (skill.manaCost > 0) {
      currentMp = Math.max(0, currentMp - skill.manaCost);
    }
    if (skill.cooldown && skill.cooldown > 0) {
      nextCooldowns[skill.id] = skill.cooldown;
    }
    if (skill.id === 'basic_attack') {
      currentMp = Math.min(attacker.maxMp, currentMp + 15);
    }

    // 상태이상 지속시간 감소
    const nextStatusEffects = tickArenaEffects(attacker.statusEffects);
    const dotDamage = getArenaDot(attacker); // 행동을 마친 뒤 적용
    const isBlinded = hasArenaEffect(attacker, 'blind');

    const updatedAttacker: ArenaCombatant = {
      ...attacker,
      currentMp,
      cooldowns: nextCooldowns,
      statusEffects: nextStatusEffects,
      ccImmune: false,
    };

    // 2. 광역기(AOE) 판별 및 대상 유닛 목록 선정
    const isAoeAllEnemies = skill.targetType === 'all_enemies';
    const isAoeAllAllies = skill.targetType === 'all_allies';
    const isAoe = isAoeAllEnemies || isAoeAllAllies;

    const currentP = playerTeamRef.current;
    const currentO = oppTeamRef.current;

    let targetUnits: ArenaCombatant[] = [];
    if (isAoeAllEnemies) {
      targetUnits = (attacker.isPlayer ? currentO : currentP).filter(c => c.currentHp > 0);
    } else if (isAoeAllAllies) {
      targetUnits = (attacker.isPlayer ? currentP : currentO).filter(c => c.currentHp > 0);
    } else {
      targetUnits = [target];
    }

    // 3. 데미지 또는 회복 계산
    const ARENA_ATK_SCALE = 0.70; // 긴장감 있는 상호 공방 계수
    const effectiveAtk = attacker.atk * ARENA_ATK_SCALE * getArenaAtkMult(attacker);
    const isHealing = skill.effectType === 'heal';
    const isShield = skill.effectType === 'shield';

    let totalDamageDealt = 0;
    let anyCrit = false;

    // 각 대상별 결과 계산
    const targetResults: { unitId: string; newHp: number; dmg: number; isCrit: boolean; isHeal: boolean; isShield: boolean; addedEffect?: any }[] = [];

    targetUnits.forEach((t) => {
      if (isHealing) {
        const healAmt = Math.round(effectiveAtk * (skill.power || 1.0) * 1.4);
        const addedEffect = skill.effectType === 'regen' ? {
          id: `eff_${Date.now()}_regen_${t.id}`,
          type: 'regen',
          name: '재생',
          icon: '🌱',
          duration: skill.statusDuration || 2,
          value: Math.round(healAmt * 0.3)
        } : undefined;
        targetResults.push({
          unitId: t.id,
          newHp: Math.min(t.maxHp, t.currentHp + healAmt),
          dmg: healAmt,
          isCrit: false,
          isHeal: true,
          isShield: false,
          addedEffect
        });
      } else if (isShield) {
        const shieldAmt = Math.round(effectiveAtk * 0.8);
        targetResults.push({
          unitId: t.id,
          newHp: t.currentHp,
          dmg: shieldAmt,
          isCrit: false,
          isHeal: false,
          isShield: true,
          addedEffect: {
            id: `eff_${Date.now()}_shield_${t.id}`,
            type: 'shield',
            name: '보호막',
            icon: '🛡️',
            duration: skill.statusDuration || 2,
            value: shieldAmt
          }
        });
      } else if (skill.effectType === 'buff') {
        const buffType = skill.name.includes('방어') ? 'buff_def' : 'buff_atk';
        targetResults.push({
          unitId: t.id,
          newHp: t.currentHp,
          dmg: 0,
          isCrit: false,
          isHeal: false,
          isShield: false,
          addedEffect: {
            id: `eff_${Date.now()}_buff_${t.id}`,
            type: buffType,
            name: skill.name,
            icon: buffType === 'buff_def' ? '🛡️' : '⚔️',
            duration: skill.statusDuration || 2,
            value: 0.25
          }
        });
      } else {
        // 💨 회피 (Dodge / Evade) 판정
        const evadeChance = Math.min(0.25, Math.max(0.04, (t.spd * 0.001) + (t.luck * 0.001)));
        const isEvaded = Math.random() < evadeChance || (isBlinded && Math.random() < 0.5);
        if (isEvaded) {
          if (combatMetricsRef.current[t.id]) {
            combatMetricsRef.current[t.id].dodges += 1;
          }
          targetResults.push({
            unitId: t.id,
            newHp: t.currentHp,
            dmg: 0,
            isCrit: false,
            isHeal: false,
            isShield: false,
            isEvade: true,
          } as any);
          return;
        }

        const magicSchool = getSkillMagicSchool(skill);
        let critChance = Math.min(0.75, (gm.getCritChance(attacker.luck, 1) / 100) + ((attacker.critRateBonus || 0) / 100));
        if (magicSchool === 'holy') {
          critChance = Math.min(1.0, critChance + 0.30); // ✨ 신성: 치명타 확률 30% 상승
        }
        if (skill.positionBonus === 'back' && t.position === 'back') {
          critChance = Math.min(1.0, critChance + 0.20); // 🎯 후열 저격: 치명타 판정 전에 반영
        }
        const isCrit = Math.random() < critChance;
        if (isCrit) anyCrit = true;
        const critMultiplier = attacker.critDmg || 1.5;

        let effectiveDef = t.def * ARENA_DEF_SCALE * getArenaDefMult(t); // 🛡️ 방어력 스케일 및 강화/약화 적용
        if (magicSchool === 'dark') {
          effectiveDef = effectiveDef * 0.80; // 🔮 암흑: 기본 방어 관통 20%
        }
        if (skill.piercePct) {
          effectiveDef = effectiveDef * Math.max(0, 1 - (skill.piercePct / 100)); // 🎯 스킬 방어 관통 반영
        }
        if (attacker.defPenetration) {
          effectiveDef = effectiveDef * Math.max(0, 1 - (attacker.defPenetration / 100)); // 🗡️ 장비 방어 관통 반영
        }
        if (attacker.classId === 'omega_deadeye') {
          effectiveDef = effectiveDef * 0.50; // 🎯 오메가 데드아이: 상시 방어 관통 50%
        }
        const defFactor = 1 - (effectiveDef / (effectiveDef + getArenaDRConstant()));
        let baseAtkPower = effectiveAtk;
        if (attacker.damageBonus && attacker.damageBonus > 0) {
          baseAtkPower = baseAtkPower * (1 + attacker.damageBonus / 100); // 💎 장비 피해량 증폭 반영
        }
        let rawDmg = baseAtkPower * (skill.power || 1.0) * defFactor * (0.95 + Math.random() * 0.12);
        if (magicSchool === 'dark') {
          rawDmg = rawDmg * 1.20; // 🔮 암흑: 용병(PvP) 대상 20% 추가 데미지
        }
        // 🎯 [포지션 특화 보너스] PVE와 동일하게 전열 특화 및 후열 저격 반영
        if (skill.positionBonus === 'front' && t.position === 'front') {
          rawDmg *= 1.25;
        } else if (skill.positionBonus === 'back' && t.position === 'back') {
          rawDmg *= 1.20;
        }
        const minDmg = Math.max(15, Math.floor(baseAtkPower * 0.25));
        let dmg = Math.max(minDmg, Math.floor(rawDmg * (isCrit ? critMultiplier : 1.0)));

        // 🩸 [흡혈 (Life Steal / Drain) 판정] PVE와 동일하게 흡혈 스킬 또는 장비 흡혈 옵션 발동 시 시전자 체력 회복
        const isDrainSkill = skill.effectType === 'drain' || Boolean(skill.description && (skill.description.includes('흡혈') || skill.description.includes('생명력 흡수')));
        const gearDrainPct = attacker.drainPercent || 0;
        const totalDrainPct = (isDrainSkill ? 35 : 0) + gearDrainPct;
        if (totalDrainPct > 0 && dmg > 0) {
          const drainHeal = Math.min(updatedAttacker.maxHp - updatedAttacker.currentHp, Math.round(dmg * (totalDrainPct / 100)));
          if (drainHeal > 0) {
            updatedAttacker.currentHp += drainHeal;
          }
        }

        // 🛡️ [서포터 원호 방어 (Assist Guard)]
        // 방어자 측 후방 서포터가 원호 방어 전개 (치명타 피격 시 또는 35% 확률, 생존 시에만 발동)
        const defSupporter = t.isPlayer ? playerSupporterRef.current : oppSupporterRef.current;
        const isDefSupporterAlive = defSupporter && (defSupporter.currentHp === undefined || defSupporter.currentHp > 0) && !defSupporter.isDead;
        let isAssistGuarded = false;
        if (isDefSupporterAlive && (isCrit || Math.random() < 0.35)) {
          const guardReduction = 0.50; // 원호 데미지 50%로 조정 (50% 경감 및 50% 분담)
          const blockedDmg = Math.floor(dmg * guardReduction);
          dmg = Math.max(10, dmg - blockedDmg);
          isAssistGuarded = true;

          const defSuppId = t.isPlayer ? defSupporter.id : 'opp_supporter';
          if (combatMetricsRef.current[defSuppId]) {
            combatMetricsRef.current[defSuppId].actionsCount = (combatMetricsRef.current[defSuppId].actionsCount || 0) + 1;
            const suppDef = (defSupporter as any).def || 50;
            const suppTakenDmg = Math.max(1, Math.round(blockedDmg * (100 / (100 + suppDef * ARENA_DEF_SCALE))));
            combatMetricsRef.current[defSuppId].damageTaken = (combatMetricsRef.current[defSuppId].damageTaken || 0) + suppTakenDmg;
            if (defSupporter.currentHp !== undefined) {
              defSupporter.currentHp = Math.max(0, defSupporter.currentHp - suppTakenDmg);
              if (defSupporter.currentHp <= 0) {
                defSupporter.isDead = true;
              }
            }
          }
        }

        // 암살자 고유 추가타
        if (attacker.classId === 'assassin' && isCrit) {
          const extraRate = Math.min(0.80, 0.30 + (attacker.luck || 0) * 0.0025);
          if (Math.random() < extraRate) {
            const extraDmg = Math.max(10, Math.floor(effectiveAtk * 0.70 * defFactor));
            dmg += extraDmg;
          }
        }

        // 상태이상 부여 검사
        let addedEffect: any = undefined;
        if (skill.effectType === 'burn') {
          addedEffect = { id: `eff_${Date.now()}_burn_${t.id}`, type: 'burn', name: '화상', icon: '🔥', duration: skill.statusDuration || 2, value: Math.round(effectiveAtk * 0.2) };
        } else if (skill.effectType === 'bleed') {
          addedEffect = { id: `eff_${Date.now()}_bleed_${t.id}`, type: 'bleed', name: '출혈', icon: '🩸', duration: skill.statusDuration || 2, value: Math.round(effectiveAtk * 0.25) };
        } else if (skill.effectType === 'stun') {
          addedEffect = { id: `eff_${Date.now()}_stun_${t.id}`, type: 'stun', name: '기절', icon: '⚡', duration: skill.statusDuration || 1 };
        } else if (skill.effectType === 'freeze') {
          addedEffect = { id: `eff_${Date.now()}_freeze_${t.id}`, type: 'freeze', name: '빙결', icon: '❄️', duration: skill.statusDuration || 1 };
        } else if (skill.effectType === 'poison') {
          addedEffect = { id: `eff_${Date.now()}_poison_${t.id}`, type: 'poison', name: '중독', icon: '🧪', duration: skill.statusDuration || 2, value: Math.round(effectiveAtk * 0.2) };
        } else if (skill.effectType === 'blind') {
          addedEffect = { id: `eff_${Date.now()}_blind_${t.id}`, type: 'blind', name: '실명', icon: '👁️', duration: skill.statusDuration || 2 };
        } else if (skill.effectType === 'debuff_atk') {
          addedEffect = { id: `eff_${Date.now()}_datk_${t.id}`, type: 'debuff_atk', name: '공격력 약화', icon: '📉', duration: skill.statusDuration || 2 };
        } else if (skill.effectType === 'debuff_def') {
          addedEffect = { id: `eff_${Date.now()}_ddef_${t.id}`, type: 'debuff_def', name: '방어력 약화', icon: '💔', duration: skill.statusDuration || 2 };
        } else if (skill.effectType === 'debuff') {
          addedEffect = { id: `eff_${Date.now()}_debuff_${t.id}`, type: 'debuff', name: '약화', icon: '💀', duration: skill.statusDuration || 2 };
        } else if (magicSchool === 'elemental') {
          // 🔮 원소 마법: 해당 원소 상태 이상 추가 부여
          const elem = getElementalSubtype(skill);
          if (elem === 'fire') {
            addedEffect = { id: `eff_${Date.now()}_burn_${t.id}`, type: 'burn', name: '화상', icon: '🔥', duration: 2, value: Math.round(effectiveAtk * 0.2) };
          } else if (elem === 'ice') {
            addedEffect = { id: `eff_${Date.now()}_freeze_${t.id}`, type: 'freeze', name: '빙결', icon: '❄️', duration: 1 };
          } else if (elem === 'lightning') {
            addedEffect = { id: `eff_${Date.now()}_stun_${t.id}`, type: 'stun', name: '기절', icon: '⚡', duration: 1 };
          }
        }

        // 막 행동 불능에서 벗어난 대상은 연속으로 기절/빙결되지 않음
        if (addedEffect && t.ccImmune && (addedEffect.type === 'stun' || addedEffect.type === 'freeze')) {
          addedEffect = undefined;
        }

        // 🛡️ 보호막 선흡수
        const absorbed = absorbWithArenaShield(t.statusEffects || [], dmg);
        const shieldAbsorbed = dmg - absorbed.dmg;
        dmg = absorbed.dmg;

        totalDamageDealt += dmg;
        targetResults.push({
          unitId: t.id,
          newHp: Math.max(0, t.currentHp - dmg),
          dmg,
          isCrit,
          isHeal: false,
          isShield: false,
          isAssistGuarded,
          shieldAbsorbed,
          addedEffect,
        } as any);
      }
    });

    // 📊 딜미터기 메트릭스 업데이트
    const mRef = combatMetricsRef.current;
    const mAttacker = mRef[attacker.id];
    if (mAttacker) {
      mAttacker.actionsCount = (mAttacker.actionsCount || 0) + 1;
      if (isHealing || isShield) {
        mAttacker.healingDone += totalDamageDealt;
      } else {
        mAttacker.damageDealt += totalDamageDealt;
      }
      if (anyCrit) mAttacker.critCount += 1;
      if (skill.effectType && ['burn', 'bleed', 'stun', 'freeze', 'debuff'].includes(skill.effectType)) {
        mRef[attacker.id].combosTriggered += 1;
      }
    }

    targetResults.forEach(res => {
      if (mRef[res.unitId]) {
        if (!res.isHeal && !res.isShield && !(res as any).isEvade) {
          mRef[res.unitId].damageTaken += res.dmg;
          if (res.newHp <= 0 && (currentP.find(c => c.id === res.unitId)?.currentHp! > 0 || currentO.find(c => c.id === res.unitId)?.currentHp! > 0)) {
            if (mRef[attacker.id]) mRef[attacker.id].kills += 1;
          }
        }
      }
    });

    // 4. 피버 뱃지 적립 (동등한 조건으로 아군 및 적군 모두 적립)
    const allySide = attacker.isPlayer ? currentP : currentO;
    const livingAlliesCount = allySide.filter(c => c.id !== attacker.id && c.currentHp > 0 && !c.isPermanentlyDead && c.deathCountdown === undefined).length;

    if (attacker.isPlayer) {
      if (isHealing) addFeverBadge('heal');
      else if (isShield) addFeverBadge('guard');
      else if (anyCrit) addFeverBadge('crit');
      else if (skill.id !== 'basic_attack') addFeverBadge('extra');
      else if (livingAlliesCount > 0) addFeverBadge('assist');
      else addFeverBadge('break');
    } else {
      if (isHealing) addOppFeverBadge('heal');
      else if (isShield) addOppFeverBadge('guard');
      else if (anyCrit) addOppFeverBadge('crit');
      else if (skill.id !== 'basic_attack') addOppFeverBadge('extra');
      else if (livingAlliesCount > 0) addOppFeverBadge('assist');
      else addOppFeverBadge('break');
    }

    // 5. 던전처럼 각 타겟의 패널 카드 위에 PVE 통일 VFX 및 SFX 동시/시차 폭발 연출
    const skillTier = (attacker.level >= 60 ? 2 : attacker.level >= 30 ? 1 : 0) as 0 | 1 | 2;
    const resolvedCombatPair = resolveCombatVfxAndSfx(
      skill.id === 'basic_attack' ? 'basic' : skill,
      attacker.classId,
      isAoe,
      skillTier
    );

    targetResults.forEach((res, i) => {
      const tgt = targetUnits.find(u => u.id === res.unitId);
      if (!tgt) return;

      const sideTeam = tgt.isPlayer ? currentP : currentO;
      const tIdx = Math.max(0, sideTeam.findIndex(c => c.id === tgt.id));
      const colX = tIdx === 0 ? 20 : tIdx === 1 ? 50 : 80;
      const rowY = tgt.isPlayer ? 74 : 24;

      setTimeout(() => {
        const vfxId = `vfx_${Date.now()}_${tgt.id}_${i}`;
        if ((res as any).isEvade) {
          if (tgt.isPlayer) addFeverBadge('evade');
          else addOppFeverBadge('evade');
          setVfxList(prev => [...prev, {
            id: vfxId,
            type: 'evade',
            text: '💨 EVADE',
            x: colX,
            y: rowY,
            duration: 450,
          }]);
          SoundManager.getInstance().play('evade', { x: colX });
        } else if (res.isHeal) {
          setVfxList(prev => [...prev, {
            id: vfxId,
            type: isAoe ? 'holy_heal_aoe' : 'holy_heal',
            damage: res.dmg,
            isHeal: true,
            tier: skillTier,
            x: colX,
            y: rowY,
            duration: 550,
          }]);
          SoundManager.getInstance().play('heal', { x: colX });
        } else if (res.isShield) {
          setVfxList(prev => [...prev, {
            id: vfxId,
            type: 'shield',
            isShield: true,
            tier: skillTier,
            x: colX,
            y: rowY,
            duration: 550,
          }]);
          SoundManager.getInstance().play('shield', { x: colX });
        } else if ((res as any).isAssistGuarded) {
          setVfxList(prev => [...prev, {
            id: vfxId,
            type: 'shield',
            damage: res.dmg,
            isBlock: true,
            text: '🛡️ 원호 방어',
            x: colX,
            y: rowY,
            duration: 550,
          }]);
          SoundManager.getInstance().play('shield', { x: colX });
        } else {
          let targetVfx: VFXType = resolvedCombatPair.vfx;
          if (res.isCrit && targetVfx === 'slash') {
            targetVfx = 'crit_slash';
          }
          setVfxList(prev => [...prev, {
            id: vfxId,
            type: targetVfx,
            damage: res.dmg,
            isCrit: res.isCrit,
            tier: skillTier,
            statusEffect: res.addedEffect?.type,
            x: colX,
            y: rowY,
            duration: 550,
          }]);
          gm.emit('battleHitEffect', {
            x: colX,
            y: rowY,
            color: attacker.isPlayer ? 0xc8aa6e : 0xff416c,
            isCrit: res.isCrit,
            type: targetVfx,
          });
          // 💥 피격 타이밍에 맞춘 묵직하고 강렬한 타격 SFX 출력
          const hitSfx = res.isCrit ? 'crit' : (resolvedCombatPair.sfx || 'heavy_hit');
          SoundManager.getInstance().play(hitSfx, { x: colX });
        }
      }, isAoe ? i * 70 : 0);
    });

    // 6. 전투 로그 및 배너 기록
    const targetNames = targetUnits.map(u => u.name).join(', ');
    const logItem: CombatLogItem = {
      round: battleRound,
      attacker: attacker.name,
      defender: isAoe ? `${targetUnits.length}명 전체` : target.name,
      damage: totalDamageDealt,
      isCrit: anyCrit,
      skillName: skill.name,
      side: attacker.isPlayer ? 'player' : 'enemy',
    };
    setBattleLogs(prev => [logItem, ...prev.slice(0, 19)]);

    // 중계창 배너: 봇/대원 이름과 스킬명을 각각 번역한 뒤 문장에 끼워 넣음 (이름 번역 누락 방지)
    const trTargetNames = targetUnits.map(u => tr(u.name)).join(', ');
    setActionBanner({
      text: `${tr(attacker.name)} ➔ ${tr(skill.name)} ${isAoe ? tr('[광역 전체기]') : ''}`,
      sub: isHealing
        ? `❤️ ${fmtTr('{0} 회복!', trTargetNames)}`
        : `💥 ${isAoe ? fmtTr('{0}인에게 총 -{1} 피해', targetUnits.length, totalDamageDealt) : fmtTr('{0}에게 -{1} 피해', tr(target.name), totalDamageDealt)} ${anyCrit ? '[CRIT!]' : ''}`,
      color: attacker.isPlayer ? '#c8aa6e' : '#ff416c',
    });

    // 7. 팀 상태 동기화 (최신 ref 기반)
    let nextP = currentP.map(c => {
      const res = targetResults.find(r => r.unitId === c.id);
      const isAttacker = c.id === updatedAttacker.id;
      const base = isAttacker ? updatedAttacker : c;
      if (res) {
        const effects = absorbWithArenaShield(base.statusEffects || [], (res as any).shieldAbsorbed || 0).effects;
        if (res.addedEffect) effects.push(res.addedEffect);
        let deathCountdown = base.deathCountdown;
        let isDead = base.isDead;
        let isPermanentlyDead = base.isPermanentlyDead;

        if (res.newHp <= 0) {
          if (deathCountdown === undefined && !isPermanentlyDead) {
            deathCountdown = 3;
            isDead = true;
            const tIdx = Math.max(0, currentP.findIndex(u => u.id === c.id));
            const colX = tIdx === 0 ? 20 : tIdx === 1 ? 50 : 80;
            const rowY = 74;
            setTimeout(() => {
              setVfxList(prev => [...prev, {
                id: `death_door_${Date.now()}_${c.id}`,
                type: 'status_bleed',
                damage: 0,
                text: `💀 ${tr('사경 위기')} (3${tr('턴')})!`,
                x: colX,
                y: rowY,
                duration: 750,
              }]);
              SoundManager.getInstance().play('defeat');
            }, 300);
            gm.addLog(`💀 [사경 위기] 아군 ${c.name} 대원이 치명상을 입고 쓰러져 사경을 헤맵니다! (3턴 유예)`, 'danger');
          }
        } else if (res.newHp > 0 && (deathCountdown !== undefined || isDead)) {
          deathCountdown = undefined;
          isDead = false;
        }

        return { ...base, currentHp: res.newHp, statusEffects: effects, deathCountdown, isDead, isPermanentlyDead };
      }
      return base;
    });

    let nextO = currentO.map(c => {
      const res = targetResults.find(r => r.unitId === c.id);
      const isAttacker = c.id === updatedAttacker.id;
      const base = isAttacker ? updatedAttacker : c;
      if (res) {
        const effects = absorbWithArenaShield(base.statusEffects || [], (res as any).shieldAbsorbed || 0).effects;
        if (res.addedEffect) effects.push(res.addedEffect);
        let deathCountdown = base.deathCountdown;
        let isDead = base.isDead;
        let isPermanentlyDead = base.isPermanentlyDead;

        if (res.newHp <= 0) {
          if (deathCountdown === undefined && !isPermanentlyDead) {
            deathCountdown = 3;
            isDead = true;
            const tIdx = Math.max(0, currentO.findIndex(u => u.id === c.id));
            const colX = tIdx === 0 ? 20 : tIdx === 1 ? 50 : 80;
            const rowY = 24;
            setTimeout(() => {
              setVfxList(prev => [...prev, {
                id: `death_door_${Date.now()}_${c.id}`,
                type: 'status_bleed',
                damage: 0,
                text: `💀 ${tr('사경 위기')} (3${tr('턴')})!`,
                x: colX,
                y: rowY,
                duration: 750,
              }]);
              SoundManager.getInstance().play('defeat');
            }, 300);
            gm.addLog(`💀 [사경 위기] 적군 ${c.name}이(가) 치명상을 입고 쓰러져 사경을 헤맵니다! (3턴 유예)`, 'normal');
          }
        } else if (res.newHp > 0 && (deathCountdown !== undefined || isDead)) {
          deathCountdown = undefined;
          isDead = false;
        }

        return { ...base, currentHp: res.newHp, statusEffects: effects, deathCountdown, isDead, isPermanentlyDead };
      }
      return base;
    });

    // ⚔️/💖 [서포터 전술 원호: 원호 추가타 or 원호 치유]
    // 공격자 측 서포터가 40% 확률로 후방 지원 발동 (생존 시에만 발동, 힐러는 아군 치유, 딜러/탱커는 추가타)
    const atkSupporter = attacker.isPlayer ? playerSupporterRef.current : oppSupporterRef.current;
    const isAtkSupporterAlive = atkSupporter && (atkSupporter.currentHp === undefined || atkSupporter.currentHp > 0) && !atkSupporter.isDead;
    if (!isBattleEndedRef.current && isAtkSupporterAlive && Math.random() < 0.40) {
      const suppCls = CHARACTER_CLASSES[atkSupporter.classId] || CHARACTER_CLASSES['squire'];
      const isHealer = suppCls.role === 'healer' || suppCls.skills.some(s => s.effectType === 'heal');
      const suppEff = attacker.isPlayer
        ? gm.getHeroEffectiveStats(atkSupporter)
        : {
            atk: Math.round(((suppCls.baseStats.atk * 1.5 + (atkSupporter.level || 10) * 5) * Math.max(1.0, (activeBattleOppRef.current?.rating || 1000) / 1000))),
            def: Math.round(suppCls.baseStats.def * 1.2),
            maxHp: Math.round(suppCls.baseStats.hp * 2.0)
          };

      const suppMetricId = attacker.isPlayer ? atkSupporter.id : 'opp_supporter';
      if (isHealer) {
        // 💖 원호 치유: 체력 비율 가장 낮은 아군 회복
        const allyTeam = attacker.isPlayer ? nextP : nextO;
        const livingAllies = allyTeam.filter(c => c.currentHp > 0);
        if (livingAllies.length > 0) {
          const sortedAllies = [...livingAllies].sort((a, b) => (a.currentHp / a.maxHp) - (b.currentHp / b.maxHp));
          const healTarget = sortedAllies[0];
          const healAmt = Math.round(suppEff.atk * 0.9 * 1.3);
          healTarget.currentHp = Math.min(healTarget.maxHp, healTarget.currentHp + healAmt);

          const aIdx = Math.max(0, allyTeam.findIndex(c => c.id === healTarget.id));
          const colX = aIdx === 0 ? 20 : aIdx === 1 ? 50 : 80;
          const rowY = healTarget.isPlayer ? 74 : 24;

          setTimeout(() => {
            if (isBattleEndedRef.current || finalRewardRef.current) return;
            setVfxList(prev => [...prev, {
              id: `supp_assist_heal_${Date.now()}`,
              type: 'holy_heal',
              text: `+${healAmt} 💖 원호 치유`,
              damage: 0,
              isHeal: true,
              x: colX,
              y: rowY,
              duration: 550,
            }]);
            SoundManager.getInstance().play('heal');
          }, 300);

          if (attacker.isPlayer) addFeverBadge('heal');
          else addOppFeverBadge('heal');

          if (mRef[suppMetricId]) {
            mRef[suppMetricId].healingDone += healAmt;
            mRef[suppMetricId].actionsCount = (mRef[suppMetricId].actionsCount || 0) + 1;
          }
        }
      } else {
        // ⚔️ 원호 추가타: 타겟에게 추가 타격
        const mainTarget = targetUnits.find(u => u.currentHp > 0) || target;
        const targetSide = mainTarget.isPlayer ? nextP : nextO;
        const liveTarget = targetSide.find(c => c.id === mainTarget.id);
        if (liveTarget && liveTarget.currentHp > 0) {
          const rawAssistDmg = Math.max(20, Math.round(suppEff.atk * 0.65));
          const effectiveDef = liveTarget.def * ARENA_DEF_SCALE * getArenaDefMult(liveTarget); // 🛡️ 방어력 50% 너프 적용
          const assistAbsorb = absorbWithArenaShield(liveTarget.statusEffects || [], Math.max(10, Math.floor(rawAssistDmg * (1 - (effectiveDef / (effectiveDef + getArenaDRConstant()))))));
          const assistDmg = assistAbsorb.dmg;
          liveTarget.statusEffects = assistAbsorb.effects;
          liveTarget.currentHp = Math.max(0, liveTarget.currentHp - assistDmg);

          const tIdx = Math.max(0, targetSide.findIndex(c => c.id === liveTarget.id));
          const colX = tIdx === 0 ? 20 : tIdx === 1 ? 50 : 80;
          const rowY = liveTarget.isPlayer ? 74 : 24;

          const suppVfxPair = resolveCombatVfxAndSfx('basic', atkSupporter?.classId, false, 1);
          setTimeout(() => {
            if (isBattleEndedRef.current || finalRewardRef.current) return;
            setVfxList(prev => [...prev, {
              id: `supp_assist_strike_${Date.now()}`,
              type: suppVfxPair.vfx,
              damage: assistDmg,
              text: `-${assistDmg} 💥 원호 추가타`,
              x: colX,
              y: rowY,
              duration: 500,
            }]);
            SoundManager.getInstance().play(suppVfxPair.sfx || 'heavy_hit');
          }, 300);

          if (attacker.isPlayer) addFeverBadge('assist');
          else addOppFeverBadge('assist');

          if (mRef[suppMetricId]) {
            mRef[suppMetricId].damageDealt += assistDmg;
            mRef[suppMetricId].actionsCount = (mRef[suppMetricId].actionsCount || 0) + 1;
            if (liveTarget.currentHp <= 0) mRef[suppMetricId].kills += 1;
          }
        }
      }
    }

    // 🩸 행동을 마친 유닛의 화상·출혈·중독 지속 피해
    if (dotDamage > 0) {
      const me = (attacker.isPlayer ? nextP : nextO).find(c => c.id === attacker.id);
      if (me && me.currentHp > 0) applyArenaDot(me, dotDamage);
    }

    // 원호 추가타로 쓰러진 유닛도 사경 유예를 적용
    [...nextP, ...nextO].forEach(c => {
      if (c.currentHp <= 0 && c.deathCountdown === undefined && !c.isPermanentlyDead) {
        c.deathCountdown = 3;
        c.isDead = true;
      }
    });

    // 팀 상태 동기화 (난입 없이 3선발 그대로 유지)
    playerTeamRef.current = nextP;
    oppTeamRef.current = nextO;
    setPlayerTeam(nextP);
    setOppTeam(nextO);

    // 8. ⚔️ [핵심 룰] 피버콜(Fever Call) 발동 및 3턴 유예 타임아웃 검사:
    if (feverBadgesRef.current.length >= 5 && oppFeverBadgesRef.current.length >= 5) {
      setTimeout(() => {
        if (isBattleEndedRef.current || finalRewardRef.current) return;
        triggerFeverShowdown(false);
      }, 400);
    } else if (feverCallLeadRef.current !== null && !isShowdownCutinRef.current) {
      feverCallCountdownRef.current -= 1;
      const remainTurns = feverCallCountdownRef.current;
      setFeverCallCountdown(remainTurns);
      if (remainTurns <= 0) {
        // 3턴 타임아웃 만료! 미완성 측 실격 패배, 선언 측 부전승!
        const winner = feverCallLeadRef.current;
        feverCallLeadRef.current = null;
        setFeverCallLead(null);
        feverCallCountdownRef.current = 3;
        setFeverCallCountdown(3);
        setTimeout(() => {
          if (isBattleEndedRef.current || finalRewardRef.current) return;
          triggerFeverShowdown(true, winner);
        }, 400);
      }
    }

    // 9. 승패 검증 (즉시 결과창 팝업)
    // 💀 마지막 남은 용병이 사경에 돌입(currentHp <= 0)하면 그 즉시 패배!
    const pLiving = nextP.filter(c => c.currentHp > 0);
    const oLiving = nextO.filter(c => c.currentHp > 0);

    if (oLiving.length === 0 || pLiving.length === 0) {
      finishBattle(oLiving.length === 0);
      return;
    }

    // 타겟 사망 시 다음 적 자동 타겟팅
    const activeTargetDied = targetResults.some(r => r.unitId === targetEnemyIdRef.current && r.newHp <= 0);
    if (activeTargetDied) {
      const nextTarget = oLiving[0];
      if (nextTarget) {
        targetEnemyIdRef.current = nextTarget.id;
        setTargetEnemyId(nextTarget.id);
      }
    }

    // 10. 🏃 속도(SPD) 기반 정통 턴제 순서 전진
    // 현재 활성 유닛(생존자 + 사경 유예자)들로 큐 필터링
    const isUnitActive = (c: ArenaCombatant) => !c.isPermanentlyDead && (c.currentHp > 0 || (c.deathCountdown !== undefined && c.deathCountdown > 0));
    const currentQueue = roundQueueRef.current.filter(id => {
      const u = [...nextP, ...nextO].find(c => c.id === id);
      return u && isUnitActive(u);
    });

    const curIdx = currentQueue.indexOf(attacker.id);
    let nextId: string | null = null;

    if (curIdx >= 0 && curIdx < currentQueue.length - 1) {
      // 이번 라운드에 아직 행동하지 않은 다음 속도 순위 유닛
      nextId = currentQueue[curIdx + 1];
      roundQueueRef.current = currentQueue;
    } else {
      // 라운드 종료! 새 라운드 시작 -> 활성 참가자 전원을 spd 순으로 재정렬
      setBattleRound(r => r + 1);
      const allActive = [...nextP, ...nextO].filter(isUnitActive);
      const sortedNew = allActive.sort((a, b) => b.spd - a.spd || b.luck - a.luck);
      const newQueue = sortedNew.map(c => c.id);
      roundQueueRef.current = newQueue;
      setRoundQueue(newQueue);
      nextId = newQueue[0] || null;
    }

    activeCombatantIdRef.current = nextId;
    setActiveCombatantId(nextId);
    setTurnTick(t => t + 1);
  }, [battleRound, gm, addFeverBadge, addOppFeverBadge, triggerLeaderUltimate, triggerOppLeaderUltimate, finishBattle, battleSpeed, applyArenaDot]);

  // 💫 기절/빙결된 유닛의 턴 처리: 행동 없이 지속 피해와 지속 턴만 정산하고 다음 순서로 진행
  const skipStunnedTurn = useCallback((unitId: string) => {
    const teamRef = playerTeamRef.current.some(c => c.id === unitId) ? playerTeamRef : oppTeamRef;
    const nextTeam = teamRef.current.map(c => {
      if (c.id !== unitId) return c;
      const cooldowns = { ...c.cooldowns };
      Object.keys(cooldowns).forEach(k => { if (cooldowns[k] > 0) cooldowns[k] -= 1; });
      const next: ArenaCombatant = { ...c, cooldowns, ccImmune: true, statusEffects: tickArenaEffects(c.statusEffects).filter(e => e.type !== 'stun' && e.type !== 'freeze') };
      const dot = getArenaDot(c);
      if (dot > 0) applyArenaDot(next, dot);
      return next;
    });
    const me = nextTeam.find(c => c.id === unitId);
    teamRef.current = nextTeam;
    if (teamRef === playerTeamRef) setPlayerTeam(nextTeam); else setOppTeam(nextTeam);
    if (me) {
      setActionBanner({ text: `💫 ${tr(me.name)} ➔ ${tr('행동 불가')}`, sub: tr('기절/빙결 상태로 이번 턴을 넘깁니다.'), color: '#ffd54f' });
    }

    const pAlive = playerTeamRef.current.some(c => c.currentHp > 0);
    const oAlive = oppTeamRef.current.some(c => c.currentHp > 0);
    if (!pAlive || !oAlive) {
      finishBattle(!oAlive);
      return;
    }

    const isUnitActive = (c: ArenaCombatant) => !c.isPermanentlyDead && (c.currentHp > 0 || (c.deathCountdown !== undefined && c.deathCountdown > 0));
    const all = [...playerTeamRef.current, ...oppTeamRef.current].filter(isUnitActive);
    const queue = roundQueueRef.current.filter(id => all.some(c => c.id === id));
    const idx = queue.indexOf(unitId);
    let nextId: string | null;
    if (idx >= 0 && idx < queue.length - 1) {
      nextId = queue[idx + 1];
      roundQueueRef.current = queue;
    } else {
      setBattleRound(r => r + 1);
      const newQueue = all.sort((a, b) => b.spd - a.spd || b.luck - a.luck).map(c => c.id);
      roundQueueRef.current = newQueue;
      setRoundQueue(newQueue);
      nextId = newQueue[0] || null;
    }
    activeCombatantIdRef.current = nextId;
    setActiveCombatantId(nextId);
    setTurnTick(t => t + 1);
  }, [applyArenaDot, finishBattle, tr]);

  // ── 턴 자동 진행 루프 (스킬 연계 최우선 콤보 AI & Auto Battle) ──────────────────────────────
  useEffect(() => {
    // ⏸️ 카운트다운 중이거나 피버콜 쇼다운 진행 중이거나 궁극기 컷인 연출 중일 때는 전투 완전 일시 정지!
    if (isBattleEndedRef.current || !activeBattleOpp || finalReward || !activeCombatantId || isShowdownCutin || isLeaderUltCutin || isOppLeaderUltCutin || countdown !== null) return;
    if (isProcessingRef.current) return;

    const pTeam = playerTeamRef.current;
    const oTeam = oppTeamRef.current;
    const pLiving = pTeam.filter(c => c.currentHp > 0);
    const oLiving = oTeam.filter(c => c.currentHp > 0);
    if (pLiving.length === 0 || oLiving.length === 0) {
      finishBattle(oLiving.length === 0);
      return;
    }

    const isUnitActive = (c: ArenaCombatant) => !c.isPermanentlyDead && (c.currentHp > 0 || (c.deathCountdown !== undefined && c.deathCountdown > 0));
    const allActive = [...pTeam, ...oTeam].filter(isUnitActive);
    if (allActive.length === 0) return;

    const currentAttacker = allActive.find(c => c.id === activeCombatantId);
    if (!currentAttacker) {
      const fallback = allActive[0];
      if (fallback) {
        activeCombatantIdRef.current = fallback.id;
        setActiveCombatantId(fallback.id);
      }
      return;
    }

    // 💀 [사경(Death's Door) 턴 처리]: 체력이 0 이하인 영웅의 사경 헤맴 연출 및 카운트다운
    if (currentAttacker.currentHp <= 0 && currentAttacker.deathCountdown !== undefined && currentAttacker.deathCountdown > 0) {
      isProcessingRef.current = true;
      const delay = battleSpeed === 2 ? 400 : 750;

      let fired = false;
      const dyingTimer = setTimeout(() => {
        fired = true;
        try {
          if (!activeBattleOppRef.current || finalRewardRef.current || isBattleEndedRef.current) return;
          const side = currentAttacker.isPlayer ? playerTeamRef.current : oppTeamRef.current;
          const me = side.find(c => c.id === currentAttacker.id);
          if (!me) return;

          me.deathCountdown = (me.deathCountdown || 1) - 1;
          const remaining = me.deathCountdown;
          const tIdx = Math.max(0, side.findIndex(c => c.id === me.id));
          const colX = tIdx === 0 ? 20 : tIdx === 1 ? 50 : 80;
          const rowY = me.isPlayer ? 74 : 24;

          if (remaining <= 0) {
            me.isPermanentlyDead = true;
            me.deathCountdown = 0;
            me.isDead = true;
            setVfxList(prev => [...prev, {
              id: `dead_vfx_${Date.now()}_${me.id}`,
              type: 'status_stun',
              damage: 0,
              text: '⚰️ 완전 사망',
              x: colX,
              y: rowY,
              duration: 600,
            }]);
            SoundManager.getInstance().play('defeat');
            gm.addLog(`⚰️ [영면] ${me.name}이(가) 3턴간의 사경 끝에 완전히 전사했습니다...`, me.isPlayer ? 'danger' : 'reward');
          } else {
            setVfxList(prev => [...prev, {
              id: `dying_vfx_${Date.now()}_${me.id}`,
              type: 'status_bleed',
              damage: 0,
              text: `💀 ${tr('사경 헤맴')} (${remaining}${tr('턴')})`,
              x: colX,
              y: rowY,
              duration: 800,
            }]);
            SoundManager.getInstance().play('hero_hurt');
            gm.addLog(`💀 [사경 헤맴] ${me.name}이(가) 위독한 상태로 사경을 헤매고 있습니다! (완전 사망까지 ${remaining}턴)`, me.isPlayer ? 'danger' : 'normal');
          }

          if (currentAttacker.isPlayer) {
            setPlayerTeam([...playerTeamRef.current]);
          } else {
            setOppTeam([...oppTeamRef.current]);
          }

          // 턴 큐 전진
          const curQ = roundQueueRef.current.filter(id => {
            const u = [...playerTeamRef.current, ...oppTeamRef.current].find(c => c.id === id);
            return u && isUnitActive(u);
          });
          const cIdx = curQ.indexOf(me.id);
          let nxtId: string | null = null;
          if (cIdx >= 0 && cIdx < curQ.length - 1) {
            nxtId = curQ[cIdx + 1];
            roundQueueRef.current = curQ;
          } else {
            setBattleRound(r => r + 1);
            const allActiveAfter = [...playerTeamRef.current, ...oppTeamRef.current].filter(isUnitActive);
            const sortedNew = allActiveAfter.sort((a, b) => b.spd - a.spd || b.luck - a.luck);
            const newQ = sortedNew.map(c => c.id);
            roundQueueRef.current = newQ;
            setRoundQueue(newQ);
            nxtId = newQ[0] || null;
          }

          // 승패 확인 (생존자가 없는 팀 즉시 패배)
          const pLiving = playerTeamRef.current.filter(c => c.currentHp > 0);
          const oLiving = oppTeamRef.current.filter(c => c.currentHp > 0);
          if (oLiving.length === 0 || pLiving.length === 0) {
            finishBattle(oLiving.length === 0);
            return;
          }

          activeCombatantIdRef.current = nxtId;
          setActiveCombatantId(nxtId);
          setTurnTick(t => t + 1);
        } finally {
          if (!isBattleEndedRef.current) {
            isProcessingRef.current = false;
          }
        }
      }, delay);
      return () => {
        clearTimeout(dyingTimer);
        // 배속 변경 등으로 실행 전에 취소되면 잠금을 풀어 다음 렌더에서 같은 유닛이 이어서 행동
        if (!fired && !isBattleEndedRef.current) isProcessingRef.current = false;
      };
    }

    // 💫 기절/빙결: 자동·수동 모두 행동 불가
    if (isArenaStunned(currentAttacker)) {
      isProcessingRef.current = true;
      let fired = false;
      const stunTimer = setTimeout(() => {
        fired = true;
        try {
          if (!activeBattleOppRef.current || finalRewardRef.current || isBattleEndedRef.current) return;
          skipStunnedTurn(currentAttacker.id);
        } finally {
          if (!isBattleEndedRef.current) isProcessingRef.current = false;
        }
      }, battleSpeed === 2 ? 320 : 600);
      return () => {
        clearTimeout(stunTimer);
        if (!fired && !isBattleEndedRef.current) isProcessingRef.current = false;
      };
    }

    // 수동 모드이고 플레이어 턴인 경우: 플레이어 스킬 입력 대기
    if (currentAttacker.isPlayer && !isAuto) {
      return;
    }

    isProcessingRef.current = true;
    const delay = battleSpeed === 2 ? 320 : 600;

    let fired = false;
    const timer = setTimeout(() => {
      fired = true;
      try {
        if (!activeBattleOppRef.current || finalRewardRef.current || isBattleEndedRef.current) return;

        const latestP = playerTeamRef.current;
        const latestO = oppTeamRef.current;
        const living = [...latestP, ...latestO].filter(c => c.currentHp > 0);
        const attacker = living.find(c => c.id === activeCombatantIdRef.current);
        if (!attacker) {
          const fallback = living[0];
          if (fallback) {
            activeCombatantIdRef.current = fallback.id;
            setActiveCombatantId(fallback.id);
          }
          return;
        }

        // 🧠 스킬 연계 최우선 알고리즘 (Combo Chain AI)
        // 1. 사용 가능한 스킬 목록 추출
        const availableSkills = attacker.skills.filter(s => {
          const cd = attacker.cooldowns[s.id] || 0;
          return cd <= 0 && attacker.currentMp >= s.manaCost;
        });

        // 2. 가중치 점수 평가
        const allyTeam = attacker.isPlayer ? latestP : latestO;
        const enemyTeam = attacker.isPlayer ? latestO : latestP;
        const allyLiving = allyTeam.filter(c => c.currentHp > 0);
        const enemyLiving = enemyTeam.filter(c => c.currentHp > 0);
        const lowestAllyHpRatio = allyLiving.length > 0
          ? Math.min(...allyLiving.map(c => c.currentHp / c.maxHp))
          : 1.0;

        let bestSkill = attacker.skills[0];
        let bestScore = -999;

        for (const s of availableSkills) {
          let score = (s.power || 1.0) * 10;

          // 치유/보호막 우선 판정 (아군 위급 시 가산점)
          if (s.effectType === 'heal' || s.effectType === 'shield') {
            if (lowestAllyHpRatio < 0.40) score += 60; // 초위급 시 힐 최우선
            else if (lowestAllyHpRatio < 0.70) score += 25;
            else score -= 15; // 체력 충분할 때 힐 낭비 방지
          }

          // 상태이상 연계 셋업 및 피니셔 가산점
          if (s.effectType === 'bleed' || s.effectType === 'stun' || s.effectType === 'burn' || s.effectType === 'freeze' || s.effectType === 'debuff') {
            score += 35; // 선제 디버프/셋업 유도
          }

          // 적 빈사 시 고위력 피니셔 스킬 우선
          const hasDyingEnemy = enemyLiving.some(e => (e.currentHp / e.maxHp) < 0.35);
          if (hasDyingEnemy && s.effectType === 'damage') {
            score += (s.power || 1.0) * 20;
          }

          // 기본 공격은 MP 없을 때만
          if (s.id === 'basic_attack') {
            score = 5;
          }

          if (score > bestScore) {
            bestScore = score;
            bestSkill = s;
          }
        }

        const selectedSkill = bestSkill;

        // 3. 타겟 선택 (스킬 목적에 따른 스마트 타겟팅)
        const isAllySkill = selectedSkill.effectType === 'heal' || selectedSkill.effectType === 'shield' || selectedSkill.effectType === 'buff';
        let selectedTarget: ArenaCombatant | undefined;

        if (attacker.isPlayer) {
          if (isAllySkill) {
            selectedTarget = [...allyLiving].sort((a, b) => (a.currentHp / a.maxHp) - (b.currentHp / b.maxHp))[0] || attacker;
          } else {
            // 유저가 찍은 타겟이 있으면 우선, 없으면 적 중 가장 체력 비율이 낮은 적(점사 피니시)
            selectedTarget = enemyLiving.find(c => c.id === targetEnemyIdRef.current)
              || [...enemyLiving].sort((a, b) => (a.currentHp / a.maxHp) - (b.currentHp / b.maxHp))[0];
          }
        } else {
          if (isAllySkill) {
            selectedTarget = [...allyLiving].sort((a, b) => (a.currentHp / a.maxHp) - (b.currentHp / b.maxHp))[0] || attacker;
          } else {
            // 적 AI: 아군 중 가장 체력이 적은 대상을 집중 점사 (스킬 연계 마무리)
            selectedTarget = [...enemyLiving].sort((a, b) => (a.currentHp / a.maxHp) - (b.currentHp / b.maxHp))[0] || enemyLiving[0];
          }
        }

        if (attacker && selectedSkill && selectedTarget) {
          executeCombatMove(attacker, selectedSkill, selectedTarget);
        }
      } finally {
        if (!isBattleEndedRef.current) {
          isProcessingRef.current = false;
        }
      }
    }, delay);

    return () => {
      clearTimeout(timer);
      if (!fired && !isBattleEndedRef.current) isProcessingRef.current = false;
    };
  }, [activeBattleOpp, finalReward, activeCombatantId, isAuto, battleSpeed, turnTick, isShowdownCutin, isLeaderUltCutin, isOppLeaderUltCutin, countdown, executeCombatMove, finishBattle, skipStunnedTurn]);

  // 📱 결투 중 뒤로가기: 화면만 닫혀 패배가 기록되지 않는 문제를 막고 기권 여부를 확인
  useEffect(() => {
    if (!activeBattleOpp || finalReward) return;
    return registerBackButtonHandler(() => {
      gameDialog.confirm({
        title: `🏳️ ${tr('결투 기권')}`,
        message: tr('지금 나가면 패배로 기록됩니다. 기권하시겠습니까?'),
        confirmText: tr('기권하기'),
        cancelText: tr('계속 전투'),
      }).then(ok => { if (ok) finishBattle(false); });
      return true;
    });
  }, [activeBattleOpp, finalReward, finishBattle, tr]);

  // 🛡️ [아레나 멈춤 방지 워치독]: 만약 2.5초 이상 턴이 멈춰 있으면 강제 복구 및 다음 턴 진행
  useEffect(() => {
    // ⏸️ 카운트다운 중이거나 피버콜 쇼다운 진행 중이거나 궁극기 연출 중일 때는 워치독 개입 금지
    if (isBattleEndedRef.current || !activeBattleOpp || finalReward || !activeCombatantId || isShowdownCutin || isLeaderUltCutin || isOppLeaderUltCutin || countdown !== null) return;
    const watchdog = setTimeout(() => {
      if (isBattleEndedRef.current || finalRewardRef.current) return;
      if (isProcessingRef.current) {
        console.warn('⚠️ [아레나 멈춤 방지 워치독] 2.5초간 응답 없음 감지 -> 강제 플래그 해제 및 턴 진행');
        isProcessingRef.current = false;
        const living = [...playerTeamRef.current, ...oppTeamRef.current].filter(c => c.currentHp > 0);
        if (living.length > 0) {
          const curIdx = living.findIndex(c => c.id === activeCombatantIdRef.current);
          const next = living[(curIdx + 1) % living.length];
          if (next) {
            activeCombatantIdRef.current = next.id;
            setActiveCombatantId(next.id);
            setTurnTick(t => t + 1);
          }
        }
      }
    }, 2500);
    return () => clearTimeout(watchdog);
  }, [activeBattleOpp, finalReward, activeCombatantId, turnTick, isShowdownCutin, isLeaderUltCutin, isOppLeaderUltCutin, countdown]);

  // ── ⏩ 즉시 결과 확인 (Skip) ──────────────────────────────────────────────
  const handleInstantSkip = () => {
    if (isBattleEndedRef.current || !activeBattleOpp || finalReward) return;
    setCountdown(null);
    isProcessingRef.current = false;

    let pTeam = [...playerTeamRef.current];
    let oTeam = [...oppTeamRef.current];
    let maxTurns = 40;

    while (maxTurns > 0 && pTeam.some(c => c.currentHp > 0) && oTeam.some(c => c.currentHp > 0)) {
      maxTurns--;
      const pAlive = pTeam.filter(c => c.currentHp > 0);
      const oAlive = oTeam.filter(c => c.currentHp > 0);
      if (pAlive.length === 0 || oAlive.length === 0) break;

      // 1. 플레이어 공격 (0.40x 너프 반영, 상대 방어력 50% 너프 적용)
      const pAttacker = pAlive[Math.floor(Math.random() * pAlive.length)];
      const oTarget = oAlive[0];
      const pDmg = Math.max(12, Math.floor((pAttacker.atk * 0.40) * 1.3 - (oTarget.def * ARENA_DEF_SCALE) * 0.3));
      oTarget.currentHp = Math.max(0, oTarget.currentHp - pDmg);

      if (oTeam.every(c => c.currentHp <= 0)) break;

      // 2. 적군 반격 (0.40x 너프 반영, 아군 방어력 50% 너프 적용)
      const oAttacker = oAlive[Math.floor(Math.random() * oAlive.length)];
      const pTarget = pAlive[0];
      const oDmg = Math.max(10, Math.floor((oAttacker.atk * 0.40) * 1.15 - (pTarget.def * ARENA_DEF_SCALE) * 0.3));
      pTarget.currentHp = Math.max(0, pTarget.currentHp - oDmg);
    }

    const isWin = oTeam.every(c => c.currentHp <= 0) || pTeam.reduce((sum, c) => sum + c.currentHp, 0) >= oTeam.reduce((sum, c) => sum + c.currentHp, 0);
    finishBattle(isWin);
  };

  // ── 수동 스킬 클릭 실행 ──────────────────────────────────────────────────
  const handleManualSkillClick = (skill: Skill) => {
    if (isBattleEndedRef.current || isProcessingRef.current || finalReward || isShowdownCutin || isLeaderUltCutin || isOppLeaderUltCutin) return;
    const attacker = playerTeamRef.current.find(c => c.id === activeCombatantIdRef.current);
    if (!attacker) return;

    const isAllySkill = skill.effectType === 'heal' || skill.effectType === 'shield' || skill.effectType === 'buff';
    let target: ArenaCombatant | undefined;
    if (isAllySkill) {
      const pAlive = playerTeamRef.current.filter(c => c.currentHp > 0);
      target = [...pAlive].sort((a, b) => (a.currentHp / a.maxHp) - (b.currentHp / b.maxHp))[0] || attacker;
    } else {
      const oAlive = oppTeamRef.current.filter(c => c.currentHp > 0);
      target = oAlive.find(c => c.id === targetEnemyIdRef.current) || oAlive[0];
    }

    if (attacker && target) {
      isProcessingRef.current = true;
      executeCombatMove(attacker, skill, target);
      setTimeout(() => {
        if (!isBattleEndedRef.current) {
          isProcessingRef.current = false;
        }
      }, 150);
    }
  };

  // ── 🎖️ 차원 아레나 명예 암시장 장비 획득 & 영지 로그 연동 & 커스텀 모달 오픈 ──
  const handleEquipmentAcquired = (equip: EquipmentItem, sourceName: string, isBox: boolean) => {
    gm.addEquipmentToInventory(equip);
    const rarityLabel = getRarityLabel(equip.rarity);
    const rarityUpper = (equip.rarity || 'RARE').toUpperCase();

    if (isBox) {
      // 🏰 영지 로그 (citadelLogs)
      gm.addLog(`🎁 [명예 암시장] [${sourceName}] 개봉: [${rarityLabel}] ${equip.name} 획득! (영지 장비함 보관)`, 'reward', 'citadel');
      // 🌌 아레나 로그 (arenaLogs)
      gm.addLog(`🎁 [명예 암시장] [${sourceName}]을(를) 개봉하여 [${rarityUpper}] ${equip.name}을(를) 획득했습니다!`, 'reward', 'arena');
    } else {
      // 🏰 영지 로그 (citadelLogs)
      gm.addLog(`🎖️ [명예 암시장] 무구 구매: [${rarityLabel}] ${equip.name} 획득! (영지 장비함 보관)`, 'reward', 'citadel');
      // 🌌 아레나 로그 (arenaLogs)
      gm.addLog(`🎖️ [명예 암시장] [${sourceName}] [${rarityUpper}]을(를) 구매하여 장비함에 보관했습니다!`, 'reward', 'arena');
    }

    // 🔊 사운드 및 진동 피드백
    SoundManager.getInstance().play('equip');
    triggerHaptic('heavyHit');

    // 🪟 커스텀 모달 오픈
    setAcquiredEquipModal({ item: equip, sourceName, isBox });
  };

  // ── 🎖️ 명예 상점 아이템 구매 ──────────────────────────────────────────
  const handleBuyShopItem = (itemKey: string, cost: number, name: string) => {
    if ((state.arenaCoins ?? 0) < cost) {
      gm.addLog('투사의 인장이 부족합니다!', 'danger');
      return;
    }

    gm.spendArenaCoins(cost);

    // 1. 티어별 장비 보급함 (상자 개봉 -> 커스텀 모달 & 영지 로그 표기)
    if (itemKey === 'glory_chest_silver') {
      const equip = generateArenaRewardEquipment(900, 45, 0);
      handleEquipmentAcquired(equip, name, true);
    } else if (itemKey === 'glory_chest_gold') {
      const equip = generateArenaRewardEquipment(1150, 30, 0);
      handleEquipmentAcquired(equip, name, true);
    } else if (itemKey === 'glory_chest_platinum') {
      const equip = generateArenaRewardEquipment(1450, 15, 0);
      handleEquipmentAcquired(equip, name, true);
    } else if (itemKey === 'glory_chest_diamond') {
      const equip = generateArenaRewardEquipment(1750, 8, 0);
      handleEquipmentAcquired(equip, name, true);
    } else if (itemKey === 'glory_chest_master') {
      const equip = generateArenaRewardEquipment(2050, 3, 0);
      handleEquipmentAcquired(equip, name, true);
    }
    // 2. 클래스별 전용 희귀/에픽 장비 (장비 구매 -> 커스텀 모달 & 영지 로그 표기)
    else if (CLASS_HONOR_SHOP_DEFINITIONS[itemKey]) {
      const equip = createClassHonorEquipment(itemKey);
      if (equip) {
        handleEquipmentAcquired(equip, name, false);
      }
    }
    // 3. 직군별 투사의 무기 & 판금갑 (병기창 5~7레벨 기준 상향 및 '투사' 고유 특성 반영)
    else if (itemKey === 'glory_sword') {
      const hasPrefix = Math.random() < 0.20;
      const prefix = hasPrefix ? {
        id: 'prefix_glory_fierce',
        name: '맹렬한',
        type: 'prefix' as const,
        rarity: 'epic' as const,
        stats: { atk: 15, luck: 8 },
        description: '공격력 +15, 행운 +8'
      } : undefined;
      const sword: EquipmentItem = {
        id: `equip_glory_sword_${Date.now()}`,
        templateId: 'equip_arena_sword',
        name: prefix ? `[${prefix.name}] 투사의 처형검` : '투사의 처형검',
        baseName: '투사의 처형검',
        slot: 'weapon',
        weaponType: 'sword',
        weaponTrait: WEAPON_TRAITS.sword,
        level: 0,
        rarity: 'epic',
        baseStats: { atk: 44, def: 12, hp: 110, luck: 8, defPenetration: 30 },
        stats: { atk: 44, def: 12, hp: 110, luck: 8, defPenetration: 30 },
        prefix,
        description: '차원 투기장에서 승리를 거듭한 지휘관에게 수여되는 결전 명검. [투사 특성: 방어 관통 30%]',
        icon: '🗡️'
      };
      sword.stats = recalculateEquipmentStats(sword, 0);
      handleEquipmentAcquired(sword, name, false);
    } else if (itemKey === 'glory_gun') {
      const hasPrefix = Math.random() < 0.20;
      const prefix = hasPrefix ? {
        id: 'prefix_glory_precise',
        name: '정밀한',
        type: 'prefix' as const,
        rarity: 'epic' as const,
        stats: { atk: 14, spd: 5, luck: 6 },
        description: '공격력 +14, 속도 +5, 행운 +6'
      } : undefined;
      const gun: EquipmentItem = {
        id: `equip_glory_gun_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        templateId: 'equip_arena_gun',
        name: prefix ? `[${prefix.name}] 투사의 결전 마총` : '투사의 결전 마총',
        baseName: '투사의 결전 마총',
        slot: 'weapon',
        weaponType: 'gun',
        weaponTrait: WEAPON_TRAITS.gun,
        level: 0,
        rarity: 'epic',
        baseStats: { atk: 34, spd: 8, luck: 9, mp: 34, defPenetration: 30 },
        stats: { atk: 34, spd: 8, luck: 9, mp: 34, defPenetration: 30 },
        prefix,
        description: '고열 에테르 탄환을 고속 연사하는 차원 아레나 제식 마총. [투사 특성: 방어 관통 30%]',
        icon: '🔫'
      };
      gun.stats = recalculateEquipmentStats(gun, 0);
      handleEquipmentAcquired(gun, name, false);
    } else if (itemKey === 'glory_plate') {
      const hasSuffix = Math.random() < 0.20;
      const suffix = hasSuffix ? {
        id: 'suffix_glory_guard',
        name: '수호',
        type: 'suffix' as const,
        rarity: 'epic' as const,
        stats: { def: 16, hp: 90 },
        description: '방어력 +16, HP +90'
      } : undefined;
      const plate: EquipmentItem = {
        id: `equip_glory_plate_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        templateId: 'equip_arena_plate',
        name: suffix ? `투사의 불패 판금갑 [${suffix.name}]` : '투사의 불패 판금갑',
        baseName: '투사의 불패 판금갑',
        slot: 'armor',
        level: 0,
        rarity: 'epic',
        baseStats: { def: 46, hp: 260, atk: 10, luck: 6, statusResist: 10 },
        stats: { def: 46, hp: 260, atk: 10, luck: 6, statusResist: 10 },
        suffix,
        description: '어떠한 맹공도 버텨내는 불패의 투사 중장갑주. [투사 특성: 저항 10%]',
        icon: '🛡️'
      };
      plate.stats = recalculateEquipmentStats(plate, 0);
      handleEquipmentAcquired(plate, name, false);
    }
    // 3. 자원/악세서리/유물 및 인챈트/촉매/보급품 묶음
    else if (itemKey === 'food_pack') {
      gm.modifyResource('food', 25);
      gm.addLog(`🎖️ [명예 상점] 특제 보급 식량 세트를 구매했습니다! (식량 +25)`, 'reward');
    } else if (itemKey === 'torch_pack') {
      gm.modifyResource('coal', 20);
      gm.addLog(`🎖️ [명예 상점] 에테르 횃불 세트를 구매했습니다! (석탄 +20)`, 'reward');
    } else if (itemKey === 'pure_prefix') {
      gm.modifyResource('pure_prefix_stone', 1);
      gm.addLog(`🎖️ [명예 상점] 순수 접두 마도석 1개를 획득했습니다!`, 'reward');
    } else if (itemKey === 'pure_suffix') {
      gm.modifyResource('pure_suffix_stone', 1);
      gm.addLog(`🎖️ [명예 상점] 순수 접미 마도석 1개를 획득했습니다!`, 'reward');
    }
    // 🔮 촉매마도석 묶음 세트
    else if (itemKey === 'prefix_stone_pack_10') {
      gm.modifyResource('prefix_stone', 10);
      gm.addLog(`🎖️ [명예 상점] 일반 접두석 10개를 획득했습니다!`, 'reward');
    } else if (itemKey === 'suffix_stone_pack_10') {
      gm.modifyResource('suffix_stone', 10);
      gm.addLog(`🎖️ [명예 상점] 일반 접미석 10개를 획득했습니다!`, 'reward');
    } else if (itemKey === 'pure_prefix_pack_10') {
      gm.modifyResource('pure_prefix_stone', 10);
      gm.addLog(`🎖️ [명예 상점] 순수 접두 마도석 10개를 획득했습니다!`, 'reward');
    } else if (itemKey === 'pure_suffix_pack_10') {
      gm.modifyResource('pure_suffix_stone', 10);
      gm.addLog(`🎖️ [명예 상점] 순수 접미 마도석 10개를 획득했습니다!`, 'reward');
    } else if (itemKey === 'pure_mana_stone_pack_5') {
      gm.modifyResource('pure_mana_stone', 5);
      gm.addLog(`🎖️ [명예 상점] 순수 마도석 5개를 획득했습니다!`, 'reward');
    } else if (itemKey === 'void_shard_pack_5') {
      gm.modifyResource('void_shard', 5);
      gm.addLog(`🎖️ [명예 상점] 공허 파편 5개를 획득했습니다!`, 'reward');
    }
    // 📦 강화 보급품 5개 / 10개 묶음 세트
    else if (itemKey.startsWith('enhanced_') && (itemKey.endsWith('_pack_5') || itemKey.endsWith('_pack_10'))) {
      const match = itemKey.match(/^(enhanced_[a-z_]+)_pack_(5|10)$/);
      if (match) {
        const supplyKey = match[1];
        const qty = parseInt(match[2], 10);
        gm.addCitadelSupply(supplyKey, qty);
        gm.addLog(`🎖️ [명예 상점] [${name}]을(를) 구매하여 성채 창고에 보관했습니다! (+${qty}개)`, 'reward');
      }
    }
    else if (itemKey === 'glory_amulet') {
      const amulet: EquipmentItem = {
        id: `equip_glory_amulet_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        templateId: 'equip_arena_amulet',
        name: '투사의 용맹 목걸이',
        baseName: '투사의 용맹 목걸이',
        slot: 'accessory',
        level: 0,
        rarity: 'rare',
        baseStats: { hp: 180, def: 18, luck: 9, spd: 6, mp: 32, hpRegenPercent: 5 },
        stats: { hp: 180, def: 18, luck: 9, spd: 6, mp: 32, hpRegenPercent: 5 },
        description: '차원 투기장에서 용맹을 증명한 투사에게 수여되는 펜던트. [투사 특성: 턴당 체력 재생 5%]',
        icon: '📿'
      };
      amulet.stats = recalculateEquipmentStats(amulet, 0);
      handleEquipmentAcquired(amulet, name, false);
    } else if (itemKey === 'glory_ring') {
      const hasPrefix = Math.random() < 0.20;
      const prefix = hasPrefix ? {
        id: 'prefix_glory',
        name: '투사의',
        type: 'prefix' as const,
        rarity: 'legendary' as const,
        stats: { atk: 15, luck: 9 },
        description: '공격력 +15, 행운 +9'
      } : undefined;
      const ring: EquipmentItem = {
        id: `equip_glory_ring_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        templateId: 'equip_arena_ring',
        name: prefix ? `[${prefix.name}] 투사의 영광 반지` : '투사의 영광 반지',
        baseName: '투사의 영광 반지',
        slot: 'accessory',
        level: 0,
        rarity: 'legendary',
        baseStats: { atk: 28, def: 18, luck: 16, spd: 7, mp: 50, hpRegenPercent: 5 },
        stats: { atk: 28, def: 18, luck: 16, spd: 7, mp: 50, hpRegenPercent: 5 },
        prefix,
        description: '차원 투기장에서 승리를 거듭한 지휘관에게 수여되는 전설의 반지. [투사 특성: 턴당 체력 재생 5%]',
        icon: '💍'
      };
      ring.stats = recalculateEquipmentStats(ring, 0);
      handleEquipmentAcquired(ring, name, false);
    } else if (itemKey === 'overlord_crown') {
      const hasPrefix = Math.random() < 0.25;
      const hasSuffix = Math.random() < 0.20;
      const prefix = hasPrefix ? {
        id: 'prefix_overlord',
        name: '패왕의',
        type: 'prefix' as const,
        rarity: 'legendary' as const,
        stats: { atk: 32, luck: 15 },
        description: '공격력 +32, 행운 +15'
      } : undefined;
      const suffix = hasSuffix ? {
        id: 'suffix_dimension',
        name: '차원의',
        type: 'suffix' as const,
        rarity: 'legendary' as const,
        stats: { def: 27, hp: 158 },
        description: '방어력 +27, 최대 HP +158'
      } : undefined;
      const prefixPart = prefix ? `[${prefix.name}] ` : '';
      const suffixPart = suffix ? ` [${suffix.name}]` : '';
      const crown: EquipmentItem = {
        id: `equip_overlord_crown_${Date.now()}`,
        name: `${prefixPart}차원 패왕의 주권 관${suffixPart}`,
        baseName: '차원 패왕의 주권 관',
        slot: 'accessory',
        level: 0,
        rarity: 'legendary',
        baseStats: { atk: 75, def: 60, luck: 30, spd: 14, hp: 380, mp: 160, hpRegenPercent: 5, statusResist: 10, defPenetration: 30 },
        stats: { atk: 75, def: 60, luck: 30, spd: 14, hp: 380, mp: 160, hpRegenPercent: 5, statusResist: 10, defPenetration: 30 },
        prefix,
        suffix,
        description: '차원 게이트 10레벨의 극한을 뚫고 모든 차원을 평정한 절대 패왕의 신화 보관. [투사 패왕 특성: 관통 30% / 저항 10% / 체력 재생 5%]',
        icon: '👑'
      };
      crown.stats = recalculateEquipmentStats(crown, 0);
      handleEquipmentAcquired(crown, name, false);
    }

    gm.saveGame();
  };

  const [shopCategory, setShopCategory] = useState<'all' | 'equip' | 'box' | 'material' | 'supply'>('all');

  const SHOP_ITEMS = [
    // ── 1. 티어별 확정 장비 보급 상자 ──
    {
      key: 'glory_chest_silver',
      name: '[실버] 투사의 장비 보급함',
      desc: '실버 등급 투사를 위한 희귀(Rare) 제식 무구 1종 확정',
      cost: 200,
      icon: '📦',
      tag: '실버 상자',
      category: 'box' as const,
      reqGateLv: 1,
    },
    {
      key: 'glory_chest_gold',
      name: '[골드] 투사의 결전 무구함',
      desc: '골드 등급 투사를 위한 희귀~에픽(Epic) 무구 1종 확정',
      cost: 450,
      icon: '🎁',
      tag: '골드 상자',
      category: 'box' as const,
      reqGateLv: 3,
    },
    {
      key: 'glory_chest_platinum',
      name: '[플래티넘] 사령관 아티팩트 상자',
      desc: '플래티넘 사령관을 위한 에픽(Epic) 무구 1종 확정',
      cost: 850,
      icon: '💎',
      tag: '플래티넘 상자',
      category: 'box' as const,
      reqGateLv: 5,
    },
    {
      key: 'glory_chest_diamond',
      name: '[다이아몬드] 지휘관 성유물함',
      desc: '다이아몬드 전사를 위한 에픽~전설(Legendary) 결전 무구 확정',
      cost: 1400,
      icon: '👑',
      tag: '다이아 상자',
      category: 'box' as const,
      reqGateLv: 7,
    },
    {
      key: 'glory_chest_master',
      name: '[마스터] 패왕의 신화 무기고',
      desc: '최상위 마스터를 위한 전설(Legendary) 무구 1종 확정',
      cost: 2500,
      icon: '🌌',
      tag: '신화 무기고',
      category: 'box' as const,
      reqGateLv: 9,
    },

    // ── 2. 클래스별 전용 명예 장비 (희귀 / 에픽 각 1종, 총 12종) ──
    ...Object.values(CLASS_HONOR_SHOP_DEFINITIONS).map(def => ({
      key: def.key,
      name: def.name,
      desc: def.desc,
      cost: def.cost,
      icon: def.icon,
      tag: `[${def.className}] ${def.grade === 'rare' ? '희귀' : '에픽'}`,
      category: 'equip' as const,
      reqGateLv: def.reqGateLv,
    })),
    {
      key: 'glory_amulet',
      name: '희귀 장신구: 투사의 용맹 목걸이',
      desc: 'HP+180, DEF+18, LUK+9, SPD+6, [투사] 재생+5%',
      cost: 450,
      icon: '📿',
      tag: '희귀 장신구',
      category: 'equip' as const,
      reqGateLv: 4,
    },
    {
      key: 'glory_ring',
      name: '전설 장신구: 투사의 영광 반지',
      desc: 'ATK+28, DEF+18, LUK+16, SPD+7, MP+50, [투사] 재생+5%',
      cost: 800,
      icon: '💍',
      tag: '전설 장비',
      category: 'equip' as const,
      reqGateLv: 5,
    },
    {
      key: 'overlord_crown',
      name: '신화 아티팩트: 차원 패왕의 주권 관',
      desc: 'ATK+75, DEF+60, CRIT+30%, SPD+14, HP+380, MP+160, 관통+30%, 저항+10%, 재생+5%',
      cost: 3000,
      icon: '👑',
      tag: '신화 장비',
      category: 'equip' as const,
      reqGateLv: 10,
    },

    // ── 3. 재료 / 촉매 마도석 묶음 세트 ──
    {
      key: 'prefix_stone_pack_10',
      iconKey: 'prefix_stone',
      name: '일반 접두석 묶음 세트 (10개)',
      desc: '장비에 일반 접두어 마법을 부여할 수 있는 접두석 10개 묶음',
      cost: 150,
      icon: '💎',
      tag: '접두석 x10',
      category: 'material' as const,
      reqGateLv: 1,
    },
    {
      key: 'suffix_stone_pack_10',
      iconKey: 'suffix_stone',
      name: '일반 접미석 묶음 세트 (10개)',
      desc: '장비에 일반 접미어 마법을 부여할 수 있는 접미석 10개 묶음',
      cost: 150,
      icon: '💎',
      tag: '접미석 x10',
      category: 'material' as const,
      reqGateLv: 1,
    },
    {
      key: 'pure_prefix_pack_10',
      iconKey: 'pure_prefix_stone',
      name: '순수 접두석 묶음 세트 (10개)',
      desc: '+7강 이상 장비에 파괴적 상위 접두어를 부여하는 순수 접두 마도석 10개 묶음',
      cost: 750,
      icon: '🔮',
      tag: '순수접두 x10',
      category: 'material' as const,
      reqGateLv: 2,
    },
    {
      key: 'pure_suffix_pack_10',
      iconKey: 'pure_suffix_stone',
      name: '순수 접미석 묶음 세트 (10개)',
      desc: '+7강 이상 장비에 수호/생명 상위 접미어를 부여하는 순수 접미 마도석 10개 묶음',
      cost: 750,
      icon: '🔮',
      tag: '순수접미 x10',
      category: 'material' as const,
      reqGateLv: 2,
    },
    {
      key: 'pure_mana_stone_pack_5',
      iconKey: 'pure_mana_stone',
      name: '순수 마도석 세트 (5개)',
      desc: '고농축 순수 에테르가 응축된 순수 마도석 5개 묶음',
      cost: 350,
      icon: '💠',
      tag: '순수마도석 x5',
      category: 'material' as const,
      reqGateLv: 2,
    },
    {
      key: 'void_shard_pack_5',
      iconKey: 'void_shard',
      name: '공허 파편 세트 (5개)',
      desc: '차원의 틈새에서 추출된 신비로운 공허 파편 5개 묶음',
      cost: 250,
      icon: '🌌',
      tag: '공허파편 x5',
      category: 'material' as const,
      reqGateLv: 3,
    },

    // ── 4. 보급품 & 강화 보급품 묶음 세트 ──
    {
      key: 'food_pack',
      iconKey: 'food',
      name: '특제 원정 보급 식량 세트',
      desc: '심연 탐험 시 허기를 달래주는 전술 보급 식량 +25개',
      cost: 100,
      icon: '🍖',
      tag: '보급품',
      category: 'supply' as const,
      reqGateLv: 1,
    },
    {
      key: 'torch_pack',
      iconKey: 'torch',
      name: '에테르 횃불 연료 세트',
      desc: '심연의 흑무를 밝혀주는 고열 제련 석탄 +20개',
      cost: 100,
      icon: '🔥',
      tag: '보급품',
      category: 'supply' as const,
      reqGateLv: 1,
    },
    // 강화 횃불
    {
      key: 'enhanced_torch_pack_5',
      iconKey: 'enhanced_torch',
      name: '에테르 횃불 세트 (5개)',
      desc: '심연의 어둠 피해를 무효화하는 에테르 횃불 5개 묶음',
      cost: 120,
      icon: '✨🔥',
      tag: '강화보급 x5',
      category: 'supply' as const,
      reqGateLv: 1,
    },
    {
      key: 'enhanced_torch_pack_10',
      iconKey: 'enhanced_torch',
      name: '에테르 횃불 대형 세트 (10개)',
      desc: '심연의 어둠 피해를 무효화하는 에테르 횃불 10개 대용량 묶음',
      cost: 220,
      icon: '✨🔥',
      tag: '강화보급 x10',
      category: 'supply' as const,
      reqGateLv: 1,
    },
    // 강화 식량
    {
      key: 'enhanced_food_pack_5',
      iconKey: 'enhanced_food',
      name: '던전 도시락 세트 (5개)',
      desc: '파티 허기 회복 및 사기를 진작시키는 던전 도시락 5개 묶음',
      cost: 120,
      icon: '🍱✨',
      tag: '강화보급 x5',
      category: 'supply' as const,
      reqGateLv: 1,
    },
    {
      key: 'enhanced_food_pack_10',
      iconKey: 'enhanced_food',
      name: '던전 도시락 대형 세트 (10개)',
      desc: '파티 허기 회복 및 사기를 진작시키는 던전 도시락 10개 대용량 묶음',
      cost: 220,
      icon: '🍱✨',
      tag: '강화보급 x10',
      category: 'supply' as const,
      reqGateLv: 1,
    },
    // 강화 곡괭이
    {
      key: 'enhanced_pickaxe_pack_5',
      iconKey: 'enhanced_pickaxe',
      name: '심연 곡괭이 세트 (5개)',
      desc: '희귀 광맥을 파괴 없이 온전히 채굴하는 심연 곡괭이 5개 묶음',
      cost: 150,
      icon: '⛏️✨',
      tag: '강화보급 x5',
      category: 'supply' as const,
      reqGateLv: 1,
    },
    {
      key: 'enhanced_pickaxe_pack_10',
      iconKey: 'enhanced_pickaxe',
      name: '심연 곡괭이 대형 세트 (10개)',
      desc: '희귀 광맥을 파괴 없이 온전히 채굴하는 심연 곡괭이 10개 대용량 묶음',
      cost: 280,
      icon: '⛏️✨',
      tag: '강화보급 x10',
      category: 'supply' as const,
      reqGateLv: 1,
    },
    // 강화 붕대
    {
      key: 'enhanced_bandage_pack_5',
      iconKey: 'enhanced_bandage',
      name: '성유 붕대 세트 (5개)',
      desc: '출혈과 중상을 즉시 치료하는 성유 붕대 5개 묶음',
      cost: 150,
      icon: '🩹✨',
      tag: '강화보급 x5',
      category: 'supply' as const,
      reqGateLv: 1,
    },
    {
      key: 'enhanced_bandage_pack_10',
      iconKey: 'enhanced_bandage',
      name: '성유 붕대 대형 세트 (10개)',
      desc: '출혈과 중상을 즉시 치료하는 성유 붕대 10개 대용량 묶음',
      cost: 280,
      icon: '🩹✨',
      tag: '강화보급 x10',
      category: 'supply' as const,
      reqGateLv: 1,
    },
    // 강화 성수
    {
      key: 'enhanced_holy_water_pack_5',
      iconKey: 'enhanced_holy_water',
      name: '여신의 성수 세트 (5개)',
      desc: '심연의 저주와 악성 상태이상을 정화하는 성수 5개 묶음',
      cost: 180,
      icon: '💧✨',
      tag: '강화보급 x5',
      category: 'supply' as const,
      reqGateLv: 2,
    },
    {
      key: 'enhanced_holy_water_pack_10',
      iconKey: 'enhanced_holy_water',
      name: '여신의 성수 대형 세트 (10개)',
      desc: '심연의 저주와 악성 상태이상을 정화하는 성수 10개 대용량 묶음',
      cost: 320,
      icon: '💧✨',
      tag: '강화보급 x10',
      category: 'supply' as const,
      reqGateLv: 2,
    },
    // 강화 열쇠
    {
      key: 'enhanced_key_pack_5',
      iconKey: 'enhanced_key',
      name: '황금 열쇠 세트 (5개)',
      desc: '심연의 모든 고대 황금 보물상자를 해제하는 황금 열쇠 5개 묶음',
      cost: 200,
      icon: '🗝️✨',
      tag: '강화보급 x5',
      category: 'supply' as const,
      reqGateLv: 2,
    },
    {
      key: 'enhanced_key_pack_10',
      iconKey: 'enhanced_key',
      name: '황금 열쇠 대형 세트 (10개)',
      desc: '심연의 모든 고대 황금 보물상자를 해제하는 황금 열쇠 10개 대용량 묶음',
      cost: 360,
      icon: '🗝️✨',
      tag: '강화보급 x10',
      category: 'supply' as const,
      reqGateLv: 2,
    },
    // 강화 귀환 닻
    {
      key: 'enhanced_rift_anchor_pack_5',
      iconKey: 'enhanced_rift_anchor',
      name: '심연의 닻 세트 (5개)',
      desc: '심연 어디서든 즉시 안전 귀환 균열을 여는 심연의 닻 5개 묶음',
      cost: 250,
      icon: '⚓✨',
      tag: '강화보급 x5',
      category: 'supply' as const,
      reqGateLv: 3,
    },
    {
      key: 'enhanced_rift_anchor_pack_10',
      iconKey: 'enhanced_rift_anchor',
      name: '심연의 닻 대형 세트 (10개)',
      desc: '심연 어디서든 즉시 안전 귀환 균열을 여는 심연의 닻 10개 대용량 묶음',
      cost: 450,
      icon: '⚓✨',
      tag: '강화보급 x10',
      category: 'supply' as const,
      reqGateLv: 3,
    },
  ];

  const filteredShopItems = SHOP_ITEMS.filter(item => {
    if (shopCategory === 'all') return true;
    return item.category === shopCategory;
  });

  const activeAttacker = playerTeam.find(c => c.id === activeCombatantId);
  const isMyTurn = activeAttacker && activeAttacker.isPlayer && !finalReward;

  // 🔒 1. 차원 앵커 게이트 미건설 상태 진입 방어
  if (!isGateBuilt) {
    return (
      <div className="flex-1 min-h-0 w-full max-w-full flex flex-col items-center justify-center p-6 bg-[#080c16] text-center gap-4 animate-fade-in">
        <div className="w-16 h-16 rounded-2xl bg-[#ff416c15] border border-[#ff416c44] flex items-center justify-center text-3xl shadow-lg shadow-[#ff416c15]">
          🏆
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="text-base font-bold text-white tracking-wide">{tr('차원 앵커 게이트 미건설')}</div>
          <div className="text-xs text-[#8b9bb4] max-w-[290px] leading-relaxed">
            {tr('차원의 관문이 아직 닫혀 있습니다.')}<br />
            {tr('성채(Citadel)에서 영혼의 제단(Lv.1)을 먼저 세운 후 차원 앵커 게이트를 건설하여 3v3 아레나, 네메시스, 영지 침공을 개방하십시오.')}
          </div>
        </div>
        <ActionButton
          label={isDrawer ? tr('✕ 닫기') : tr('🏰 방주 성채로 돌아가기')}
          variant="primary"
          size="md"
          className="px-6 font-bold"
          onClick={handleClose}
        />
      </div>
    );
  }

  // 👥 차원 부대 4인 슬롯 렌더러 (3선발 + 1오퍼레이터 / 오퍼레이터 금빛 프레임 특화)
  const renderSquadSlots = useCallback((theme: {
    accent: string;
    border: string;
    badgeBg: string;
    badgeText: string;
  }) => (
    <div className="grid grid-cols-4 gap-1.5 w-full">
      {dimensionalSquad.slots.map((slot) => {
        const m = slot.hero;
        const isOp = slot.role === 'operator';
        return (
          <div key={slot.slotIndex} className="relative flex flex-col items-center min-w-0">
            {/* 상단 역할 뱃지 */}
            <span
              className={`text-[8px] font-mono px-1 py-0.2 rounded font-bold mb-1 truncate max-w-full ${
                isOp
                  ? 'bg-gradient-to-r from-[#ffd54f33] to-[#b8975833] text-[#ffd54f] border border-[#ffd54f88] shadow-xs shadow-[#ffd54f33]'
                  : `${theme.badgeBg} ${theme.badgeText} border ${theme.border}`
              }`}
            >
              {isOp ? '👑 OP' : slot.label}
            </span>

            {/* 초상화 프레임 (오퍼레이터: 찬란한 금빛 프레임) */}
            <div
              className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden shrink-0 transition-all ${
                isOp
                  ? 'border-2 border-[#ffd54f] shadow-[0_0_12px_rgba(255,213,79,0.55)] ring-2 ring-[#ffd54f44] bg-gradient-to-b from-[#2a1e0d] to-[#140e06]'
                  : `border ${theme.border} bg-[#0c0d12]`
              }`}
            >
              {m ? (
                <img
                  src={getCombatantPortrait(m)}
                  alt={m.name}
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-xs text-[#506078] bg-[#0c0d12]">
                  {isOp ? <span className="text-[#ffd54f]/50 text-sm">👑</span> : <span>+</span>}
                </div>
              )}

              {m && (
                <span
                  className={`absolute bottom-0 right-0 px-1 py-0.2 text-[8px] font-bold font-mono rounded-tl ${
                    isOp ? 'bg-black/90 text-[#ffd54f]' : 'bg-black/80 text-[#ffd54f]'
                  }`}
                >
                  Lv.{m.level}
                </span>
              )}
            </div>

            {/* 용병 이름 및 클래스 */}
            <span
              className={`text-[9.5px] truncate w-full text-center mt-1 ${
                isOp ? 'text-[#ffd54f] font-bold' : 'text-[#cfd8e8] font-medium'
              }`}
              title={m ? tr(m.name) : tr('미편성')}
            >
              {m ? tr(m.name) : tr('미편성')}
            </span>
            <span className="text-[8px] text-[#8b9bb4] truncate w-full text-center">
              {m ? tr(CHARACTER_CLASSES[m.classId]?.name || m.classId) : '-'}
            </span>
          </div>
        );
      })}
    </div>
  ), [dimensionalSquad, getCombatantPortrait]);

  return (
    <div className="flex-1 min-h-0 w-full max-w-full flex flex-col bg-transparent overflow-hidden overflow-x-hidden relative">

      {/* ── 🌌 차원 게이트 상단 시네마틱 이미지 창 (드로어 모드가 아닐 때만 렌더링) ── */}
      {!isDrawer && (
        <div className="relative w-full h-36 sm:h-44 md:h-48 bg-[#0a0b0e] border-b border-[#3d372e] shrink-0 overflow-hidden select-none">
          <img
            src="assets/menu_arena.webp"
            alt={tr('차원 게이트')}
            className="absolute inset-0 w-full h-full object-cover filter brightness-100 contrast-105 saturate-110"
          />
          {/* 상단 텍스트 가독성 확보용 소프트 비네팅 */}
          <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#08090b]/85 via-[#08090b]/35 to-transparent pointer-events-none" />
          {/* 하단 연결 은은한 그라데이션 */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0a0d14] via-transparent to-transparent pointer-events-none" />

          {/* 좌측 상단 시설 타이틀 & 레벨 뱃지 */}
          <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-20 max-w-[calc(100%-140px)] pointer-events-auto">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base md:text-lg font-black text-[#ededed] tracking-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] flex items-center gap-1.5">
                <span className="text-[#ffd54f]">🏆</span>
                <span>{tr('차원 앵커 게이트')}</span>
                <span className="text-[11px] sm:text-xs font-normal text-[#a0aec0] font-sans hidden sm:inline">(Dimensional Gate)</span>
              </h2>
              <span className="px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-bold bg-[#b89758]/30 text-[#ffd54f] border border-[#b89758]/70 backdrop-blur-md shadow-sm font-mono">
                Lv.{gateLevel}
              </span>
            </div>
            <p className="text-[10px] sm:text-xs text-[#cfd8e8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] line-clamp-1 mt-0.5 font-medium">
              {tr('차원 아레나 · 네메시스 월드 레이드 · 영지 침공전 종합 관제실')}
            </p>
          </div>

          {/* 우측 상단 액션 버튼 */}
          <div className="absolute top-3 right-3 sm:top-4 sm:right-4 z-20 flex items-center gap-2 pointer-events-auto">
            <button
              onClick={() => {
                try { SoundManager.getInstance().play('click'); } catch {}
                gm.emit('openGuestbook');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 border border-[#ffd54f]/50 hover:border-[#ffd54f] text-[#ffd54f] text-xs font-bold transition-all shadow-md flex items-center gap-1 cursor-pointer active:scale-95"
              title={tr('차원 메세지(D.M) 열기')}
            >
              <span>📢</span>
              <span className="hidden sm:inline">{tr('차원 메세지')}</span>
              <span className="sm:hidden">D.M</span>
            </button>

            {gateMode !== 'hub' && (
              <button
                onClick={() => {
                  try { SoundManager.getInstance().play('click'); } catch {}
                  handleSetGateMode('hub');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 border border-[#ffd54f]/70 hover:border-[#ffd54f] text-[#ffd54f] text-xs font-bold transition-all shadow-md flex items-center gap-1 cursor-pointer active:scale-95"
              >
                <span>←</span>
                <span className="hidden sm:inline">{tr('게이트 허브')}</span>
                <span className="sm:hidden">{tr('허브')}</span>
              </button>
            )}
            <button
              onClick={() => {
                try { SoundManager.getInstance().play('click'); } catch {}
                handleClose();
              }}
              className="px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 border border-[#b89758]/60 hover:border-[#b89758] text-[#e0e0e0] hover:text-white text-xs font-bold transition-all shadow-md flex items-center gap-1 cursor-pointer active:scale-95"
              title={tr('방주 성채로 귀환')}
            >
              <span>🏰</span>
              <span className="hidden sm:inline">{tr('성채 귀환')}</span>
            </button>
          </div>
        </div>
      )}

      {/* ── 게이트 세부 뷰(아레나, 네메시스, 침공) 진입 시 상단 서브 네비게이션 바 ── */}
      {gateMode !== 'hub' && (
        <div className="px-3 py-1.5 shrink-0 w-full max-w-full z-10 bg-[#090d16] border-b border-[#1a2538] flex items-center justify-between gap-2 shadow-sm animate-fade-in">
          <button
            onClick={() => {
              try { SoundManager.getInstance().play('click'); } catch {}
              handleSetGateMode('hub');
            }}
            className="px-2.5 py-1 rounded-lg bg-[#141b2d] hover:bg-[#1f2942] border border-[#ffd54f]/50 hover:border-[#ffd54f] text-xs font-bold text-[#ffd54f] flex items-center gap-1.5 transition-all shrink-0 cursor-pointer active:scale-95 shadow-sm"
          >
            <span>←</span>
            <span>{tr('차원 게이트 허브로')}</span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => {
                try { SoundManager.getInstance().play('click'); } catch {}
                gm.emit('openGuestbook');
              }}
              className="px-2 py-1 rounded-md text-[11px] font-bold text-[#ffd54f] bg-[#ffd54f15] border border-[#ffd54f44] hover:bg-[#ffd54f33] transition-all flex items-center gap-1 cursor-pointer active:scale-95 shadow-xs"
              title={tr('차원 메세지(D.M) 교신')}
            >
              <span>📢</span>
              <span className="hidden sm:inline">{tr('차원 메세지')}</span>
              <span className="sm:hidden">D.M</span>
            </button>

            <div className="p-0.5 rounded-lg bg-[#070a12] border border-[#1a2538] flex items-center gap-1">
              {/* 아레나 탭 */}
              <button
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all flex items-center gap-1 ${
                  gateMode === 'arena'
                    ? 'bg-gradient-to-r from-[#ff416c] to-[#ff4b2b] text-white shadow-sm'
                    : 'text-[#8b9bb4] hover:text-white hover:bg-[#131d30]'
                }`}
                onClick={() => {
                  try { SoundManager.getInstance().play('click'); } catch {}
                  handleSetGateMode('arena');
                  gm.emit('phaserSceneChange', 'arena');
                }}
              >
                <span>⚔️</span>
                <span className="hidden sm:inline">{tr('차원 아레나')}</span>
                <span className="sm:hidden">{tr('아레나')}</span>
              </button>

              {/* 네메시스 탭 */}
              <button
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all flex items-center gap-1 ${
                  !isNemesisUnlocked
                    ? 'text-[#506078] opacity-60'
                    : gateMode === 'nemesis'
                    ? 'bg-gradient-to-r from-[#8a2be2] to-[#4a0e78] text-white shadow-sm'
                    : 'text-[#8b9bb4] hover:text-white hover:bg-[#131d30]'
                }`}
                onClick={() => {
                  if (!isNemesisUnlocked) {
                    gameDialog.alert({
                      title: tr('차원 관문 미개방'),
                      message: `${tr('차원 네메시스 월드 레이드는 차원 앵커 게이트 Lv.3 이상부터 개방됩니다.')}\n(${tr('현재 게이트 레벨')}: Lv.${gateLevel})`,
                      icon: '🔒',
                    });
                    return;
                  }
                  try { SoundManager.getInstance().play('click'); } catch {}
                  handleSetGateMode('nemesis');
                  gm.emit('phaserSceneChange', 'arena');
                }}
              >
                <span>🌌</span>
                <span>{tr('네메시스')}</span>
                {!isNemesisUnlocked && <span className="text-[9px] text-[#90a4ae]">🔒Lv.3</span>}
              </button>

              {/* 영지 침공 탭 */}
              <button
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all flex items-center gap-1 ${
                  !isInvasionUnlocked
                    ? 'text-[#506078] opacity-60'
                    : gateMode === 'invasion'
                    ? 'bg-gradient-to-r from-[#e53e3e] via-[#dd6b20] to-[#d69e2e] text-white shadow-sm'
                    : 'text-[#8b9bb4] hover:text-white hover:bg-[#131d30]'
                }`}
                onClick={() => {
                  if (!isInvasionUnlocked) {
                    gameDialog.alert({
                      title: tr('차원 관문 미개방'),
                      message: `${tr('차원 영지 침공은 차원 앵커 게이트 Lv.6 이상부터 개방됩니다.')}\n(${tr('현재 게이트 레벨')}: Lv.${gateLevel})`,
                      icon: '🔒',
                    });
                    return;
                  }
                  try { SoundManager.getInstance().play('click'); } catch {}
                  handleSetGateMode('invasion');
                  gm.emit('phaserSceneChange', 'invasion');
                }}
              >
                <span>🏰</span>
                <span className="hidden sm:inline">{tr('영지 침공')}</span>
                <span className="sm:hidden">{tr('침공')}</span>
                {!isInvasionUnlocked && <span className="text-[9px] text-[#90a4ae]">🔒Lv.6</span>}
              </button>

              {gm.isMasterAccount && (
                <button
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all flex items-center gap-1 ${
                    gateMode === 'factionWar'
                      ? 'bg-gradient-to-r from-[#ffd54f] via-[#b7791f] to-[#a855f7] text-[#05070e] shadow-sm'
                      : 'text-[#ffd54f] hover:text-white hover:bg-[#1e182e]'
                  }`}
                  onClick={() => {
                    try { SoundManager.getInstance().play('click'); } catch {}
                    handleSetGateMode('factionWar');
                  }}
                >
                  <span>🌌</span>
                  <span className="hidden sm:inline">{tr('성좌 전쟁')}</span>
                  <span className="sm:hidden">{tr('성좌')}</span>
                  <span className="text-[8px] px-1 py-0.5 rounded bg-[#ffd54f]/20 text-[#ffd54f] border border-[#ffd54f]/40">M</span>
                </button>
              )}
            </div>

            {/* ✕ 닫기 버튼 */}
            {isDrawer && (
              <button
                type="button"
                onClick={handleClose}
                className="w-7 h-7 flex items-center justify-center rounded-lg bg-[#08090b]/80 hover:bg-[#2a1618] border border-[#4a2426] text-[#c56060] hover:text-[#e07b7b] hover:border-[#85383b] transition-all cursor-pointer font-bold shadow-sm active:scale-95 text-xs shrink-0"
                title={tr('성채로 닫기')}
              >
                ✕
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── 🌀 1. 차원 게이트 허브 화면 (gateMode === 'hub') ── */}
      {gateMode === 'hub' ? (
        <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-4 py-3 sm:py-4 bg-[#0a0d14] flex flex-col gap-4">
          {/* 가이드 배너 */}
          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-[#141b2d] via-[#101420] to-[#141b2d] border border-[#23334d] shadow-sm shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xl">🌀</span>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-white tracking-wide">
                  {tr('차원 관문 작전 허브')}
                </div>
                <div className="text-[11px] text-[#8b9bb4] truncate">
                  {tr('다차원의 균열 너머 전장을 선택하여 출격하십시오. 편성 부대와 전황이 실시간 연동됩니다.')}
                </div>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <span className="text-xs text-[#ffd54f] font-mono font-bold">
                {tr('게이트 상태')}: 🟢 ACTIVE
              </span>
            </div>
          </div>

          {/* 콘텐츠 선택 카드 그리드 */}
          <div className={`gap-3.5 sm:gap-4 items-stretch ${isDrawer ? 'flex flex-col' : gm.isMasterAccount ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4' : 'grid grid-cols-1 md:grid-cols-3'}`}>
            {/* ── 🏆 카드 1: 차원 아레나 (4인 결투) ── */}
            <div
              onClick={() => {
                try { SoundManager.getInstance().play('click'); } catch {}
                handleSetGateMode('arena');
                gm.emit('phaserSceneChange', 'arena');
              }}
              className="group relative rounded-2xl bg-gradient-to-b from-[#18131d] via-[#120f18] to-[#0d0a12] border border-[#ff416c44] hover:border-[#ff416c] transition-all duration-300 shadow-lg hover:shadow-[0_0_24px_rgba(255,65,108,0.25)] flex flex-col justify-between overflow-hidden cursor-pointer p-4"
            >
              <div className="absolute -top-12 -right-12 w-28 h-28 bg-[#ff416c]/15 rounded-full blur-2xl group-hover:bg-[#ff416c]/25 transition-all pointer-events-none" />

              <div>
                {/* 헤더 */}
                <div className="flex items-center justify-between gap-1.5 mb-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-[#ff416c25] text-[#ff416c] border border-[#ff416c55] font-mono">
                      🏆 4인 차원 결투
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1f1929] text-[#ffd54f] border border-[#ffd54f33] font-mono truncate max-w-[130px]">
                      📜 {arenaEdict.edictName ? tr(arenaEdict.edictName) : tr('자유 결투')}
                    </span>
                  </div>
                  <span className="text-xs text-[#ff8a80] group-hover:translate-x-0.5 transition-transform font-bold">
                    ▶
                  </span>
                </div>

                <h3 className="text-base font-black text-white group-hover:text-[#ffd54f] transition-colors flex items-center gap-1.5">
                  <span>⚔️ {tr('차원 아레나')}</span>
                </h3>
                <p className="text-[11px] text-[#8b9bb4] mt-0.5">
                  {tr('3인 선발 결투 및 오퍼레이터 피버 쇼다운 대결')}
                </p>

                {/* 4인 출전 정예 부대 슬롯 */}
                <div className="my-3 p-3 rounded-xl bg-black/40 border border-[#ff416c22] group-hover:border-[#ff416c44] transition-all">
                  <div className="text-[10px] text-[#ff8a80] font-bold uppercase tracking-wider mb-2 flex items-center justify-between">
                    <span>👥 {tr('4인 출전 정예 부대')}</span>
                    <span className="text-[#ffd54f] font-mono font-bold">CP ⚡ {dimensionalSquad.totalCp.toLocaleString()}</span>
                  </div>
                  {renderSquadSlots({
                    accent: '#ff416c',
                    border: 'border-[#ff416c44]',
                    badgeBg: 'bg-[#ff416c20]',
                    badgeText: 'text-[#ff8a80]',
                  })}
                </div>

                {/* 콘텐츠 현황 정보 */}
                <div className="space-y-1.5 text-xs text-[#cfd8e8] py-1 border-t border-[#ff416c15]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8b9bb4] flex items-center gap-1">
                      <span>{badge.icon}</span>
                      <span>{tr('랭크')}</span>
                    </span>
                    <span className="font-bold font-mono" style={{ color: badge.color }}>
                      {badge.label} (#{state.currentArenaRank}) · {state.currentArenaRating}P
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8b9bb4] flex items-center gap-1">
                      <span>🔥</span>
                      <span>{tr('전적 현황')}</span>
                    </span>
                    <span className="font-mono text-[11px] text-[#e0e0e0]">
                      {streak > 0 ? (
                        <span className="text-[#ff7043] font-bold">{streak}{tr('연승 질주 중')}</span>
                      ) : (
                        tr('결투 준비 완료')
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* 하단 진입 버튼 */}
              <div className="mt-4 pt-2">
                <button
                  className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#ff416c] to-[#ff4b2b] hover:from-[#ff527b] hover:to-[#ff5c3e] text-white font-bold text-xs shadow-md shadow-[#ff416c33] transition-all flex items-center justify-center gap-1.5 active:scale-95"
                >
                  <span>⚔️</span>
                  <span>{tr('상대 매칭 목록 확인 ▶')}</span>
                </button>
              </div>
            </div>

            {/* ── 🌌 카드 2: 네메시스 월드 보스 (Lv.3 이상) ── */}
            <div
              onClick={() => {
                if (!isNemesisUnlocked) {
                  gameDialog.alert({
                    title: tr('차원 관문 미개방'),
                    message: `${tr('차원 네메시스 월드 레이드는 차원 앵커 게이트 Lv.3 이상부터 개방됩니다.')}\n(${tr('현재 게이트 레벨')}: Lv.${gateLevel})\n\n${tr('성채에서 차원 앵커 게이트를 증축해주세요.')}`,
                    icon: '🔒',
                  });
                  return;
                }
                try { SoundManager.getInstance().play('click'); } catch {}
                handleSetGateMode('nemesis');
                gm.emit('phaserSceneChange', 'arena');
              }}
              className={`group relative rounded-2xl bg-gradient-to-b from-[#181024] via-[#120b1b] to-[#0d0714] border transition-all duration-300 shadow-lg flex flex-col justify-between overflow-hidden p-4 ${
                !isNemesisUnlocked
                  ? 'border-[#3d2b5244] opacity-80 cursor-pointer'
                  : 'border-[#8a2be244] hover:border-[#8a2be2] hover:shadow-[0_0_24px_rgba(138,43,226,0.25)] cursor-pointer'
              }`}
            >
              <div className="absolute -top-12 -right-12 w-28 h-28 bg-[#8a2be2]/15 rounded-full blur-2xl group-hover:bg-[#8a2be2]/25 transition-all pointer-events-none" />

              <div>
                {/* 헤더 */}
                <div className="flex items-center justify-between gap-1.5 mb-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-[#8a2be225] text-[#e0aaff] border border-[#8a2be255] font-mono">
                      🌌 협동 RAID
                    </span>
                    {isNemesisUnlocked ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-950/80 text-[#d8b4fe] border border-purple-500/40 font-mono">
                        VOID BOSS
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1e2538] text-[#90a4ae] border border-[#2d3a54] font-mono">
                        🔒 Lv.3 해금
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-[#c084fc] group-hover:translate-x-0.5 transition-transform font-bold">
                    {isNemesisUnlocked ? '▶' : '🔒'}
                  </span>
                </div>

                <h3 className="text-base font-black text-white group-hover:text-[#e0aaff] transition-colors flex items-center gap-1.5">
                  <span>🌌 {tr('차원 네메시스')}</span>
                </h3>
                <p className="text-[11px] text-[#8b9bb4] mt-0.5">
                  {tr('전 지휘관 협동 고대 차원 균열 괴수 토벌')}
                </p>

                {/* 4인 토벌대 프리뷰 */}
                <div className="my-3 p-3 rounded-xl bg-black/40 border border-[#8a2be222] group-hover:border-[#8a2be244] transition-all">
                  <div className="text-[10px] text-[#e0aaff] font-bold uppercase tracking-wider mb-2 flex items-center justify-between">
                    <span>👥 {tr('4인 보스 토벌 원정대')}</span>
                    <span className="text-[#ffd54f] font-mono font-bold">CP ⚡ {dimensionalSquad.totalCp.toLocaleString()}</span>
                  </div>
                  {renderSquadSlots({
                    accent: '#8a2be2',
                    border: 'border-[#8a2be255]',
                    badgeBg: 'bg-[#8a2be220]',
                    badgeText: 'text-[#d8b4fe]',
                  })}
                </div>

                {/* 보스 상태 및 인포그래픽 */}
                <div className="space-y-1.5 text-xs text-[#cfd8e8] py-1 border-t border-[#8a2be215]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8b9bb4] flex items-center gap-1">
                      <span>👾</span>
                      <span>{tr('출현 보스')}</span>
                    </span>
                    <span className="font-bold text-white text-[11px] truncate max-w-[150px]">
                      {tr(NEMESIS_BOSS_CONFIG.name)} (P{nemesisState?.phase || 1})
                    </span>
                  </div>

                  {/* 보스 잔여 체력바 */}
                  <div className="w-full">
                    <div className="flex items-center justify-between text-[10px] mb-1">
                      <span className="text-[#a0aec0]">{tr('보스 잔여 체력')}</span>
                      <span className="font-mono font-bold text-[#e0aaff]">
                        {bossHpPercent.toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#161224] border border-[#3b2752] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#8a2be2] via-[#c084fc] to-[#f472b6] transition-all duration-500 rounded-full"
                        style={{ width: `${bossHpPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-[#8b9bb4] flex items-center gap-1">
                      <span>🔥</span>
                      <span>{tr('오늘 잔여 도전')}</span>
                    </span>
                    <span className="font-mono font-bold text-[#38ef7d]">
                      {nemesisDailyAttempts} / 3{tr('회')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8b9bb4] flex items-center gap-1">
                      <span>💥</span>
                      <span>{tr('나의 누적 딜량')}</span>
                    </span>
                    <span className="font-mono text-[#ffd54f] font-bold text-[11px]">
                      {nemesisTotalDamage.toLocaleString()} DMG
                    </span>
                  </div>
                </div>
              </div>

              {/* 하단 진입 버튼 */}
              <div className="mt-4 pt-2">
                {isNemesisUnlocked ? (
                  <button
                    className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#8a2be2] to-[#6b21a8] hover:from-[#9d3bf0] hover:to-[#7e22ce] text-white font-bold text-xs shadow-md shadow-[#8a2be233] transition-all flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <span>🌌</span>
                    <span>{tr('월드 보스 토벌실 입장 ▶')}</span>
                  </button>
                ) : (
                  <button
                    className="w-full py-2.5 px-3 rounded-xl bg-[#1b1726] border border-[#392b4d] text-[#8e859f] font-bold text-xs transition-all flex items-center justify-center gap-1.5"
                  >
                    <span>🔒</span>
                    <span>{tr('게이트 Lv.3 증축 필요')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* ── 🏰 카드 3: 영지 침공전 (Lv.6 이상) ── */}
            <div
              onClick={() => {
                if (!isInvasionUnlocked) {
                  gameDialog.alert({
                    title: tr('차원 관문 미개방'),
                    message: `${tr('차원 영지 침공(4인 원정대 약탈전)은 차원 앵커 게이트 Lv.6 이상부터 개방됩니다.')}\n(${tr('현재 게이트 레벨')}: Lv.${gateLevel})\n\n${tr('성채에서 차원 앵커 게이트를 증축해주세요.')}`,
                    icon: '🔒',
                  });
                  return;
                }
                try { SoundManager.getInstance().play('click'); } catch {}
                handleSetGateMode('invasion');
                gm.emit('phaserSceneChange', 'invasion');
              }}
              className={`group relative rounded-2xl bg-gradient-to-b from-[#1c140e] via-[#140e0a] to-[#0e0a07] border transition-all duration-300 shadow-lg flex flex-col justify-between overflow-hidden p-4 ${
                !isInvasionUnlocked
                  ? 'border-[#4a352044] opacity-80 cursor-pointer'
                  : 'border-[#dd6b2044] hover:border-[#dd6b20] hover:shadow-[0_0_24px_rgba(221,107,32,0.25)] cursor-pointer'
              }`}
            >
              <div className="absolute -top-12 -right-12 w-28 h-28 bg-[#dd6b20]/15 rounded-full blur-2xl group-hover:bg-[#dd6b20]/25 transition-all pointer-events-none" />

              <div>
                {/* 헤더 */}
                <div className="flex items-center justify-between gap-1.5 mb-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-[#dd6b2025] text-[#fbd38d] border border-[#dd6b2055] font-mono">
                      🏰 4인 공성·수성
                    </span>
                    {isInvasionUnlocked ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/80 text-[#ffd54f] border border-amber-500/40 font-mono">
                        SIEGE
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1e2538] text-[#90a4ae] border border-[#2d3a54] font-mono">
                        🔒 Lv.6 해금
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-[#f6ad55] group-hover:translate-x-0.5 transition-transform font-bold">
                    {isInvasionUnlocked ? '▶' : '🔒'}
                  </span>
                </div>

                <h3 className="text-base font-black text-white group-hover:text-[#ffd54f] transition-colors flex items-center gap-1.5">
                  <span>🏰 {tr('영지 침공전')}</span>
                </h3>
                <p className="text-[11px] text-[#8b9bb4] mt-0.5">
                  {tr('적 거점 요새 공성 약탈 및 아군 성채 방어전')}
                </p>

                {/* 4인 수성/공성 부대 프리뷰 */}
                <div className="my-3 p-3 rounded-xl bg-black/40 border border-[#dd6b2022] group-hover:border-[#dd6b2044] transition-all">
                  <div className="text-[10px] text-[#fbd38d] font-bold uppercase tracking-wider mb-2 flex items-center justify-between">
                    <span>🛡️ {tr('4인 수성/공성 정예군')}</span>
                    <span className="text-[#ffd54f] font-mono font-bold">CP ⚡ {dimensionalSquad.totalCp.toLocaleString()}</span>
                  </div>
                  {renderSquadSlots({
                    accent: '#dd6b20',
                    border: 'border-[#dd6b2055]',
                    badgeBg: 'bg-[#dd6b2020]',
                    badgeText: 'text-[#fbd38d]',
                  })}
                </div>

                {/* 방어 및 침공 현황 */}
                <div className="space-y-1.5 text-xs text-[#cfd8e8] py-1 border-t border-[#dd6b2015]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8b9bb4] flex items-center gap-1">
                      <span>🗼</span>
                      <span>{tr('전술 방어 타워')}</span>
                    </span>
                    <span className="font-bold font-mono text-[#ffd54f]">
                      Lv.{tacticalTowerLevel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8b9bb4] flex items-center gap-1">
                      <span>🛡️</span>
                      <span>{tr('방어 태세')}</span>
                    </span>
                    <span className={`text-[11px] font-bold ${isPeaceShieldActive ? 'text-[#38ef7d]' : 'text-[#ffd54f]'}`}>
                      {isPeaceShieldActive ? tr('평화 보호막 가동 중') : tr('정상 방어 태세')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8b9bb4] flex items-center gap-1">
                      <span>⚔️</span>
                      <span>{tr('침공 전적')}</span>
                    </span>
                    <span className="font-mono text-[11px] text-[#e0e0e0]">
                      {invasionWins}{tr('승')} / {totalInvasions}{tr('전')}
                    </span>
                  </div>
                </div>
              </div>

              {/* 하단 진입 버튼 */}
              <div className="mt-4 pt-2">
                {isInvasionUnlocked ? (
                  <button
                    className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#dd6b20] to-[#b7791f] hover:from-[#ed8936] hover:to-[#d69e2e] text-white font-bold text-xs shadow-md shadow-[#dd6b2033] transition-all flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <span>🏰</span>
                    <span>{tr('침공 및 방어 작전실 입장 ▶')}</span>
                  </button>
                ) : (
                  <button
                    className="w-full py-2.5 px-3 rounded-xl bg-[#211a14] border border-[#4d3826] text-[#9f8c79] font-bold text-xs transition-all flex items-center justify-center gap-1.5"
                  >
                    <span>🔒</span>
                    <span>{tr('게이트 Lv.6 증축 필요')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* ── 🌌 카드 4: 차원 성좌 전쟁: 영토 쟁탈전 (마스터 계정 전용) ── */}
            {gm.isMasterAccount && (
              <div
                onClick={() => {
                  try { SoundManager.getInstance().play('click'); } catch {}
                  handleSetGateMode('factionWar');
                }}
                className="group relative rounded-2xl bg-gradient-to-b from-[#1a1528] via-[#110e1c] to-[#0a0812] border border-[#ffd54f66] hover:border-[#ffd54f] transition-all duration-300 shadow-lg hover:shadow-[0_0_28px_rgba(255,213,79,0.28)] flex flex-col justify-between overflow-hidden cursor-pointer p-4"
              >
                <div className="absolute -right-8 -top-8 w-28 h-28 rounded-full bg-[#ffd54f18] blur-2xl pointer-events-none group-hover:bg-[#ffd54f30] transition-all" />

                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#ffd54f33] to-[#a855f722] border border-[#ffd54f88] flex items-center justify-center text-xl shadow-inner">
                        🌌
                      </div>
                      <div>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#ffd54f22] text-[#ffd54f] border border-[#ffd54f55]">
                          👑 MASTER ONLY · RvR
                        </span>
                        <h3 className="text-base font-extrabold text-white mt-0.5 tracking-tight">
                          {tr('차원 성좌 전쟁')}
                        </h3>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[#d6c9ef] leading-relaxed mb-3">
                    {tr('3대 초차원 세력이 6각 성좌 거점과 21개 차원 수호 관문을 돌파하여 중앙 [아카식 크라운 코어]의 패권을 다투는 시즌제 영토 쟁탈전입니다.')}
                  </p>

                  <div className="space-y-1.5 p-2.5 rounded-xl bg-[#09070f]/90 border border-[#ffd54f33] text-[11px] mb-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[#a39bb5]">{tr('작전 구조')}</span>
                      <span className="font-bold text-[#ffd54f]">{tr('3세력 · 6내곽 거점 · 21관문')}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#a39bb5]">{tr('핵심 규칙')}</span>
                      <span className="font-bold text-[#38bdf8]">{tr('인접 2거점 교두보 법칙')}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#a39bb5]">{tr('패권 보상')}</span>
                      <span className="font-bold text-[#ff9a9e]">{tr('각성 확률 +2% · 파괴방지 파편')}</span>
                    </div>
                  </div>
                </div>

                <div>
                  <button
                    className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#d69e2e] via-[#b7791f] to-[#805ad5] hover:from-[#ecc94b] hover:to-[#9f7aea] text-white font-bold text-xs shadow-md shadow-[#ffd54f33] transition-all flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <span>🌌</span>
                    <span>{tr('성좌 영토 작전실 입장 ▶')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 성채 복귀 버튼 */}
          <div className="pt-2 pb-4">
            <ActionButton
              label={isDrawer ? tr('✕ 닫기 (성채 복귀)') : tr('🏰 방주 성채로 귀환')}
              variant="ghost"
              className="w-full py-2.5 text-xs font-bold"
              onClick={handleClose}
            />
          </div>
        </div>
      ) : gateMode === 'factionWar' && gm.isMasterAccount ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2">
            <FactionWarView />
          </div>
          <div className="px-3 py-1.5 shrink-0 w-full max-w-full border-t border-[#15171d] bg-[#090e18] flex items-center gap-2">
            <ActionButton
              label={tr('← 차원 게이트 허브')}
              variant="secondary"
              className="flex-1 py-1.5 text-xs font-bold"
              onClick={() => {
                try { SoundManager.getInstance().play('click'); } catch {}
                handleSetGateMode('hub');
              }}
            />
            <ActionButton
              label={isDrawer ? tr('✕ 닫기 (성채 복귀)') : tr('🏰 방주 성채로 귀환')}
              variant="ghost"
              className="flex-1 py-1.5 text-xs font-bold"
              onClick={handleClose}
            />
          </div>
        </div>
      ) : gateMode === 'invasion' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2">
            <InvasionView />
          </div>
          <div className="px-3 py-1.5 shrink-0 w-full max-w-full border-t border-[#15171d] bg-[#090e18] flex items-center gap-2">
            <ActionButton
              label={tr('← 차원 게이트 허브')}
              variant="secondary"
              className="flex-1 py-1.5 text-xs font-bold"
              onClick={() => {
                try { SoundManager.getInstance().play('click'); } catch {}
                handleSetGateMode('hub');
              }}
            />
            <ActionButton
              label={isDrawer ? tr('✕ 닫기 (성채 복귀)') : tr('🏰 방주 성채로 귀환')}
              variant="ghost"
              className="flex-1 py-1.5 text-xs font-bold"
              onClick={handleClose}
            />
          </div>
        </div>
      ) : gateMode === 'nemesis' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <NemesisView />
          <div className="px-3 py-1.5 shrink-0 w-full max-w-full border-t border-[#15171d] bg-[#090e18] flex items-center gap-2">
            <ActionButton
              label={tr('← 차원 게이트 허브')}
              variant="secondary"
              className="flex-1 py-1.5 text-xs font-bold"
              onClick={() => {
                try { SoundManager.getInstance().play('click'); } catch {}
                handleSetGateMode('hub');
              }}
            />
            <ActionButton
              label={isDrawer ? tr('✕ 닫기 (성채 복귀)') : tr('🏰 방주 성채로 귀환')}
              variant="ghost"
              className="flex-1 py-1.5 text-xs font-bold"
              onClick={handleClose}
            />
          </div>
        </div>
      ) : (
        <>
          {/* 👑 Top 10 랭커 PVE 버프 활성화 배너 */}
      {isTop10 && (
        <div className="px-3 pt-2 w-full max-w-full shrink-0">
          <div className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#ffd54f33] via-[#ff416c33] to-[#ffd54f33] border border-[#ffd54f] flex items-center justify-between shadow-lg shadow-[#ffd54f22] animate-pulse">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className="text-base shrink-0">👑</span>
              <div className="min-w-0">
                <span className="text-xs font-bold text-[#ffd54f] truncate block">{tr('Top 10 랭커 전용 PVE 버프 발동 중')}</span>
                <span className="text-[10px] text-[#ffdd88] truncate block">{tr('전 파티원 ATK/HP +15% · 식량 소모 -20% · 희귀 드랍률 +25%')}</span>
              </div>
            </div>
            <span className="text-xs font-bold text-[#ff416c] font-mono shrink-0 ml-2">Rank #{state.currentArenaRank}</span>
          </div>
        </div>
      )}

      {/* 지휘관 랭크 & 재화 헤더 카드 */}
      <div className="px-3 pt-2 w-full max-w-full shrink-0">
        <div className="panel-accent p-3 flex items-center justify-between relative overflow-hidden">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 shadow-md overflow-hidden"
              style={{ background: badge.bg, border: `2px solid ${badge.border}` }}
              title={`랭크 아이콘: ${badge.label}`}
            >
              <GameIcon name={badge.iconKey} icon={badge.icon} size={28} inline={false} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-cinzel text-sm font-bold truncate" style={{ color: badge.color }}>
                  {badge.label}
                </span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#1e293b] text-[#c8aa6e] font-mono font-bold shrink-0">
                  Rank #{state.currentArenaRank}
                </span>
                {streak > 1 && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#ff416c22] border border-[#ff416c88] text-[#ff416c] font-mono font-bold animate-pulse shrink-0">
                    🔥 {streak}연승
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-xl font-bold font-mono text-white leading-none">{state.currentArenaRating}</span>
                <span className="text-[10px] text-[#8b9bb4]">MMR</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-end shrink-0 pl-2">
            <span className="text-[10px] text-[#8b9bb4]">{tr('보유 투사의 인장')}</span>
            <div className="flex items-center gap-1 mt-0.5">
              <span className="text-sm">🪙</span>
              <span className="font-mono text-sm font-bold text-[#ffd54f]">{state.arenaCoins ?? 0}</span>
            </div>
            <span className="text-[9px] text-[#c8aa6e]">{tr('인장 획득 ➔ 명예 상점에서 장비 교환')}</span>
          </div>
        </div>
      </div>

      {/* 탭 내비게이션 (3단 탭) */}
      <div className="px-3 pt-2 flex gap-1.5 shrink-0 w-full max-w-full">
        {[
          { key: 'match', label: tr('⚔️ 차원 매칭') },
          { key: 'ranking', label: tr('🏆 클라우드 랭킹') },
          { key: 'shop', label: tr('🎖️ 명예 암시장') },
        ].map(t => (
          <button
            key={t.key}
            className={`btn flex-1 text-xs py-2 transition-all ${tab === t.key ? 'btn-primary font-bold shadow-md shadow-[#42321955]' : 'btn-ghost text-[#8b9bb4]'}`}
            onClick={() => setTab(t.key as Tab)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 탭 내용 영역 */}
      <div className="flex-1 min-h-0 px-3 pt-2 pb-1 overflow-y-auto overflow-x-hidden w-full max-w-full">
        {/* ── 1. 매칭 탭 ── */}
        {tab === 'match' && (
          <div className="flex flex-col gap-2.5 w-full max-w-full">
            {/* 🌌 내 3인 차원 결투 부대 미편성 시에만 컴팩트 안내 배너 노출 */}
            {!squadCheck.isReady && (
              <div className="p-3 rounded-xl bg-gradient-to-r from-[#2c1216] via-[#1f0f15] to-[#120d18] border border-[#ef535088] shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-2xl p-1.5 rounded-lg bg-black/40 border border-[#ef535044] shrink-0">⚠️</span>
                  <div className="min-w-0">
                    <div className="font-extrabold text-xs text-[#ff8a80] flex items-center gap-1.5 flex-wrap">
                      <span>{tr('차원 3인 결투 부대 미편성')}</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-black/50 text-[#ffd54f] font-mono font-bold border border-[#ffd54f33]">
                        {tr('현재')} {squadCheck.count}/3{tr('인 배치')}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#cfd8dc] mt-0.5 leading-relaxed">
                      {tr('차원 아레나는 전열/중열/후열 3인 부대가 모두 배치되어야 결투를 치를 수 있습니다.')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                  {allAvailableHeroes.length >= 3 ? (
                    <button
                      className="btn btn-primary text-xs px-3 py-1.5 font-bold flex items-center gap-1 shadow-md shadow-[#c8aa6e33] cursor-pointer"
                      onClick={() => {
                        const ok = gm.autoAssignDimensionalDeck();
                        if (ok) {
                          SoundManager.getInstance().play('equip');
                          setTurnTick(t => t + 1);
                        }
                      }}
                    >
                      <span>⚡</span>
                      <span>{tr('3인 자동 편성')}</span>
                    </button>
                  ) : (
                    <button
                      className="btn btn-ghost text-xs px-3 py-1.5 text-[#ffd54f] border border-[#ffd54f55] hover:bg-[#ffd54f15] font-bold cursor-pointer"
                      onClick={() => {
                        navigateTo('citadel');
                        gm.emit('openTavernDrawer');
                      }}
                    >
                      🍻 {tr('주점에서 영입')}
                    </button>
                  )}
                  <button
                    className="btn btn-ghost text-xs px-2.5 py-1.5 text-[#c8aa6e] border border-[#c8aa6e44] hover:bg-[#c8aa6e18] font-bold cursor-pointer"
                    onClick={() => {
                      navigateTo('citadel');
                      gm.emit('openDimensionalBarracks');
                    }}
                  >
                    🏛️ {tr('부대 직접 편성')}
                  </button>
                </div>
              </div>
            )}

            {/* 연승 보너스 알림 카드 */}
            {streak > 0 && (
              <div className="p-2 rounded-xl bg-gradient-to-r from-[#ff416c15] via-[#ffd54f15] to-[#ff416c15] border border-[#ff416c55] flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs">
                  <span>🔥</span>
                  <span className="font-bold text-[#ffdd88]">{tr('투사의 연속 승리 특전:')}</span>
                  <span className="font-mono text-[#ff416c] font-bold">{streak}{tr('연승 진행 중!')}</span>
                </div>
                <span className="text-[10px] text-[#ffd54f] font-bold">{tr('장비 강화 보너스 & 추가 인장 획득')}</span>
              </div>
            )}

            {/* 🌱 프리시즌 AI 전술 훈련 리그 안내 배너 */}
            <div className="p-3 rounded-xl bg-gradient-to-r from-[#c8aa6e18] via-[#38ef7d15] to-[#c8aa6e18] border border-[#c8aa6e55] flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-xl shrink-0">🌱</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-white">{tr('프리시즌 AI 전술 훈련 리그 진행 중')}</span>
                    <span className="text-[9px] px-1.5 py-0.2 rounded font-mono font-bold bg-[#38ef7d22] text-[#38ef7d] border border-[#38ef7d66]">
                      PRE-SEASON
                    </span>
                  </div>
                  <span className="text-[10px] text-[#b0bec5] truncate block mt-0.5">
                    {tr('브론즈부터 마스터까지 전 등급 AI 봇이 균등 배치되어 3인 홀덤 & 피버 전략을 연습할 수 있습니다.')}
                  </span>
                </div>
              </div>
            </div>

            {/* 🔮 이번 주 차원 칙령 배너 (블러핑 앤 쇼다운 기본 룰 + 금지 뱃지 & 조커 통합 표기) */}
            <div className="p-3 rounded-xl bg-gradient-to-r from-[#170e28] via-[#24133b] to-[#120a21] border border-[#7e57c266] flex flex-col gap-2 shadow-md">
              <div className="flex items-center justify-between text-xs gap-2">
                <div className="flex items-center gap-1.5 font-bold text-[#d1c4e9] flex-wrap">
                  <span>🔮</span>
                  <span>{tr('이번 주의 차원 칙령:')}</span>
                  <span className="text-[#ffd54f] font-black">【{tr(arenaEdict.edictName)}】</span>
                  {/* 금지 뱃지 칙령 영역에 직접 표시 */}
                  <span className="text-[9.5px] font-mono font-bold text-[#ff8a80] bg-[#ff525222] px-2 py-0.5 rounded border border-[#ff525244] ml-0.5">
                    🚫 {bannedBadgeLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    className="text-[9.5px] font-mono px-2 py-0.5 rounded-full bg-[#c8aa6e18] hover:bg-[#c8aa6e33] text-[#c8aa6e] border border-[#c8aa6e44] font-bold flex items-center gap-1 cursor-pointer transition-all"
                    onClick={() => {
                      navigateTo('citadel');
                      gm.emit('openDimensionalBarracks');
                    }}
                    title={tr('성채 병영의 차원 결투 부대 편성 화면으로 이동')}
                  >
                    <span>🏛️</span>
                    <span>{tr('부대 편성')}</span>
                  </button>
                  <button
                    className="text-[9.5px] font-mono px-2 py-0.5 rounded-full bg-[#7e57c233] hover:bg-[#7e57c255] text-[#ce93d8] border border-[#7e57c255] font-bold flex items-center gap-1 cursor-pointer transition-all"
                    onClick={() => setIsCodexModalOpen(true)}
                  >
                    <span>📜 {tr('족보 도감 열람')}</span>
                  </button>
                </div>
              </div>

              {/* 기본 룰 (블러핑 앤 쇼다운) & 조커 규칙 & 상성 순환 */}
              <div className="flex items-center justify-between text-[10.5px] bg-black/40 rounded-lg px-2.5 py-1.5 border border-[#7e57c233] flex-wrap gap-1">
                <div className="flex items-center gap-1 text-[#ffd54f]">
                  <span>⚖️</span>
                  <span className="font-bold">{tr(weeklyAffinity.title)}:</span>
                  <span className="font-mono font-bold text-[#80d8ff] tracking-tight ml-1">
                    {tr(weeklyAffinity.relationText)}
                  </span>
                </div>
                <span className="text-[10px] text-[#80d8ff] font-medium flex items-center gap-1">
                  <span>🃏</span>
                  <span>{tr(arenaEdict.jokerRule)}</span>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-[#8b9bb4] px-1">
              <span className="flex items-center gap-1.5">
                <span className="text-[#c8aa6e]">⚔️</span>
                <span className="font-bold text-white">{tr('도전 가능한 AI 봇 대진표')}</span>
                <span className="text-[9.5px] text-[#8b9bb4]">
                  ({tr('내 등급')} <strong className="text-white">[{tr(getRankBadge(state.currentArenaRating).label)}]</strong> {tr('맞춤 대진 & 상위 승급전')})
                </span>
              </span>
              <button
                className="text-[11px] text-[#c8aa6e] hover:underline flex items-center gap-1 cursor-pointer"
                onClick={refreshOpponents}
              >
                🔄 {tr('새로고침')}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
              {opponents.map(opp => {
                const oppBadge = getRankBadge(opp.rating);
                const ratingGainDelta = Math.max(15, Math.floor((opp.rating - state.currentArenaRating) / 25 + 30));
                return (
                  <div key={opp.id} className="panel p-3 flex flex-col gap-2.5 border border-[#1f2738] hover:border-[#c8aa6e44] transition-all bg-[#0e1320] rounded-xl w-full max-w-full overflow-hidden">
                    
                    {/* 카드 상단: 지휘관 정보 & 레이팅 & 도전 버튼 */}
                    <div className="flex items-center justify-between gap-2 w-full">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-sm text-white truncate">{tr(opp.name)}</span>
                          {opp.isBot ? (
                            <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-[#ff704325] text-[#ff7043] border border-[#ff704355] shrink-0 font-mono flex items-center gap-0.5">
                              🤖 BOT
                            </span>
                          ) : (
                            <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-[#c8aa6e25] text-[#c8aa6e] border border-[#c8aa6e55] shrink-0 font-mono flex items-center gap-0.5">
                              🌐 {tr('지휘관')}
                            </span>
                          )}
                          <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-bold shrink-0 flex items-center gap-1" style={{ background: oppBadge.bg, color: oppBadge.color, border: `1px solid ${oppBadge.border}` }}>
                            <GameIcon name={oppBadge.iconKey} icon={oppBadge.icon} size={12} inline={false} />
                            {tr(oppBadge.label)}
                          </span>
                          {opp.isPromotion && (
                            <span className="text-[9.5px] px-1.5 py-0.2 rounded-full font-bold bg-[#ff980025] text-[#ffd54f] border border-[#ff980066] shrink-0 font-mono flex items-center gap-0.5 animate-pulse">
                              🔥 {tr('승급 도전')}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8b9bb4] mt-0.5 truncate">{tr(opp.guild)} · Rank #{opp.rank}</div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="font-mono text-xs font-bold text-[#ffd54f]">{opp.rating} P</div>
                          <span className="text-[9px] text-[#38ef7d] font-mono block">+{ratingGainDelta} P</span>
                        </div>
                        <ActionButton
                          label={tr('⚔️ 결투 시작')}
                          variant={squadCheck.isReady ? 'primary' : 'ghost'}
                          size="sm"
                          className={`px-3 py-1.5 text-xs font-bold shrink-0 ${
                            squadCheck.isReady ? 'shadow-md shadow-[#c8aa6e22]' : 'opacity-80 border border-[#ef535044] text-[#ff8a80]'
                          }`}
                          onClick={() => startPvpSimulation(opp)}
                        />
                      </div>
                    </div>

                    {/* 카드 하단: 방어 진형 3인 덱 칩 (홀덤 실루엣: 2 공개 + 1 히든) */}
                    <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-lg bg-[#141b2b] border border-[#222d42] w-full">
                      {opp.defenseDeck.slice(0, 3).map((hero, idx) => {
                        const isHidden = idx === 2; // 후열 블라인드
                        return (
                          <div
                            key={idx}
                            className={`flex flex-col items-center justify-center gap-0.5 text-[9px] px-1 py-1.5 rounded border min-w-0 text-center ${
                              isHidden
                                ? 'bg-gradient-to-br from-[#211233] to-[#120a1c] border-[#7e57c266] text-[#ce93d8]'
                                : 'bg-[#1a2338] border-[#2c3b59] text-[#cfd8dc]'
                            }`}
                          >
                            <span className="text-[9px] font-bold text-[#c8aa6e] shrink-0">
                              {idx === 0 ? tr('전열') : idx === 1 ? tr('중열') : `${tr('후열')} ❓`}
                            </span>
                            <span className="font-semibold truncate w-full">
                              {isHidden ? tr('❓ [비공개]') : tr(hero.title)}
                            </span>
                            <span className="text-[8px] font-mono shrink-0 text-[#8b9bb4]">
                              {isHidden ? tr('히든 실루엣') : `Lv.${hero.level}`}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── 2. 프리시즌 랭킹 탭 ── */}
        {tab === 'ranking' && (
          <div className="flex flex-col gap-2 w-full max-w-full">
            <div className="flex items-center justify-between text-xs text-[#8b9bb4] px-1">
              <span className="flex items-center gap-1.5 font-bold text-[#b0bec5]">
                <span className="text-[#38ef7d]">🌱</span>
                <span>{tr('프리시즌 AI 전술 훈련 리그 순위표')}</span>
                <span className="text-[9px] px-1.5 py-0.2 rounded font-mono font-bold bg-[#38ef7d22] text-[#38ef7d] border border-[#38ef7d55]">
                  AI LEAGUE
                </span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  className="text-[11px] text-[#c8aa6e] hover:underline flex items-center gap-1 cursor-pointer"
                  onClick={fetchLeaderboard}
                  disabled={isLoadingLb}
                >
                  {isLoadingLb ? tr('동기화 중...') : tr('🔄 갱신')}
                </button>
                {PlayGamesService.getInstance().isAvailable() && !fb.isEmailPasswordUser() && (
                  <button
                    type="button"
                    className="text-[11px] text-[#38ef7d] hover:underline flex items-center gap-1 cursor-pointer font-bold"
                    onClick={() => PlayGamesService.getInstance().showLeaderboard(PGS_LEADERBOARDS.DIMENSIONAL_OUTLAW)}
                    title="Google Play Games 차원의 무법자 리더보드 열기"
                  >
                    <span>🎮</span>
                    <span>{tr('PGS 순위표')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* 내 순위 핀 카드 */}
            <div className="panel-accent p-3 flex items-center gap-2.5 border-2 border-[#c8aa6e] bg-[#0c1b29] w-full max-w-full">
              <div className="font-mono text-base font-bold w-8 text-center text-[#c8aa6e] shrink-0">
                #{leaderboard.find(e => e.isPlayer)?.rank || state.currentArenaRank}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-xs text-white truncate">{tr('내 원정단 (지휘관)')}</span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-[#c8aa6e22] text-[#c8aa6e] font-bold shrink-0">ME</span>
                </div>
                <div className="text-[10px] text-[#8b9bb4] truncate">{tr('방주 성채 수호단')}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-xs font-mono font-bold text-[#ffd54f]">{state.currentArenaRating} P</div>
                <div className="text-[9px]" style={{ color: badge.color }}>{tr(badge.label)}</div>
              </div>
            </div>

            {/* 글로벌 랭킹 목록 */}
            <div className="flex flex-col gap-1.5 mt-1 w-full max-w-full">
              {leaderboard.map((entry) => {
                const rankColor = entry.rank === 1 ? '#ffd700' : entry.rank === 2 ? '#c0c0c0' : entry.rank === 3 ? '#cd7f32' : entry.rank <= 10 ? '#ff7b25' : '#8b9bb4';
                const rankIcon = entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`;
                const entryBadge = getRankBadge(entry.rating);

                return (
                  <div
                    key={`${entry.rank}_${entry.nickname}`}
                    className={`panel p-2.5 flex items-center gap-2.5 transition-all w-full max-w-full ${entry.isPlayer ? 'border-[#c8aa6e] bg-[#0d1f2d]' : 'border-[#1a2338] bg-[#0b101c]'}`}
                  >
                    <div className="font-mono text-sm font-bold w-7 text-center shrink-0" style={{ color: rankColor }}>
                      {rankIcon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-xs text-white truncate notranslate" translate="no" data-no-translate="true">{entry.nickname}</span>
                        {entry.isPlayer ? (
                          <span className="text-[8.5px] px-1.5 py-0.2 rounded font-bold bg-[#c8aa6e22] text-[#c8aa6e] font-mono shrink-0">
                            ME
                          </span>
                        ) : (
                          <span className="text-[8.5px] px-1.5 py-0.2 rounded font-bold bg-[#ff704322] text-[#ff7043] border border-[#ff704344] font-mono shrink-0">
                            🤖 {tr('AI 봇')}
                          </span>
                        )}
                        <span className="text-[9px] text-[#8b9bb4] shrink-0">Lv.{entry.level}</span>
                      </div>
                      <div className="text-[10px] text-[#6e82a0] truncate">{tr(entry.leaderTitle)}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-[#ffd54f]">{entry.rating} P</div>
                      <div className="text-[9px] flex items-center justify-end gap-1" style={{ color: entryBadge.color }}>
                        <GameIcon name={entryBadge.iconKey} icon={entryBadge.icon} size={11} inline={false} />
                        {tr(entryBadge.label)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── 3. 명예의 암시장 상점 탭 ── */}
        {tab === 'shop' && (
          <div className="flex flex-col gap-2.5 w-full max-w-full">
            {/* 상점 헤더 */}
            <div className="p-2.5 rounded-xl bg-[#141d30] border border-[#23324d] flex items-center justify-between w-full">
              <div className="min-w-0 flex-1 mr-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-[#ffd54f] block truncate">{tr('명예의 암시장')}</span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-[#7c4dff33] text-[#b388ff] border border-[#7c4dff66] font-mono font-bold shrink-0">
                    {`${tr('게이트')} Lv.${gateLevel}`}
                  </span>
                </div>
                <span className="text-[10px] text-[#8b9bb4] block truncate">
                  {tr('게이트 증축에 따라 상위 장비·보급함·마도석이 개방됩니다.')}
                </span>
              </div>
              <div className="flex items-center gap-1 bg-[#0b101c] px-2 py-1 rounded-lg border border-[#ffd54f44] shrink-0">
                <span className="text-sm">🪙</span>
                <span className="font-mono text-xs font-bold text-[#ffd54f]">{state.arenaCoins ?? 0}</span>
              </div>
            </div>

            {/* 🏷️ 카테고리 필터 탭 */}
            <div className="flex gap-1 overflow-x-auto pb-0.5 no-scrollbar">
              {[
                { key: 'all', label: tr('전체') },
                { key: 'box', label: tr('🎁 장비 보급함') },
                { key: 'equip', label: tr('⚔️ 투사 무구') },
                { key: 'material', label: tr('💎 촉매/마도석') },
                { key: 'supply', label: tr('🍖 보급품') },
              ].map(cat => (
                <button
                  key={cat.key}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${shopCategory === cat.key ? 'bg-[#5c4524] text-[#f3e5c8] border border-[#876739] shadow-sm' : 'bg-[#141a29] text-[#8b9bb4] hover:text-white border border-[#1f2b42]'}`}
                  onClick={() => setShopCategory(cat.key as any)}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* 아이템 목록 */}
            <div className="flex flex-col gap-2 w-full max-w-full">
              {filteredShopItems.map(item => {
                const isUnlocked = gm.isMasterAccount || gateLevel >= item.reqGateLv;
                const canAfford = (state.arenaCoins ?? 0) >= item.cost && isUnlocked;

                return (
                  <div
                    key={item.key}
                    className={`panel p-2.5 flex items-center justify-between gap-2 w-full max-w-full transition-all ${isUnlocked ? 'bg-[#0d121f] border border-[#1e293b]' : 'bg-[#090d17] border border-[#161f30] opacity-60'}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-9 h-9 rounded-lg bg-[#141b2b] border border-[#25334d] flex items-center justify-center text-lg shrink-0">
                        {isUnlocked ? (
                          <GameIcon name={(item as any).iconKey || item.key} icon={item.icon} size={22} />
                        ) : '🔒'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`font-bold text-xs truncate ${isUnlocked ? 'text-white' : 'text-[#8b9bb4]'}`}>
                            {tr(item.name)}
                          </span>
                          <span className="text-[9px] px-1 py-0.2 rounded bg-[#c8aa6e22] text-[#c8aa6e] font-bold shrink-0">
                            {tr(item.tag)}
                          </span>
                          {!isUnlocked && (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-[#ef535022] text-[#ef5350] border border-[#ef535044] font-mono font-bold shrink-0">
                              {tr('게이트')} Lv.{item.reqGateLv} {tr('필요')}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#8b9bb4] truncate mt-0.5">{tr(item.desc)}</div>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2 pl-1">
                      <div className="flex items-center gap-0.5 font-mono text-xs font-bold text-[#ffd54f]">
                        <span>🪙</span>
                        <span>{item.cost}</span>
                      </div>
                      <ActionButton
                        label={isUnlocked ? tr('교환') : tr('잠김')}
                        variant={canAfford ? 'success' : 'ghost'}
                        size="sm"
                        disabled={!canAfford}
                        className="px-2.5 py-1 text-xs font-bold"
                        onClick={() => handleBuyShopItem(item.key, item.cost, item.name)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 성채 복귀 및 허브 복귀 버튼 바 */}
      <div className="px-3 py-2 shrink-0 w-full max-w-full flex items-center gap-2">
        <ActionButton
          label={tr('← 차원 게이트 허브')}
          variant="secondary"
          className="flex-1 py-2 text-xs font-bold"
          onClick={() => {
            try { SoundManager.getInstance().play('click'); } catch {}
            handleSetGateMode('hub');
          }}
        />
        <ActionButton
          label={isDrawer ? tr('✕ 닫기 (성채 복귀)') : tr('🏰 방주 성채로 귀환')}
          variant="ghost"
          className="flex-1 py-2 text-xs font-bold"
          onClick={handleClose}
        />
      </div>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════ */}
      {/* ⚔️ 차원 아레나 3v3 실시간 몰입형 인터랙티브 전장 모달                     */}
      {/* ══════════════════════════════════════════════════════════════════════ */}
      {activeBattleOpp && (
        <div className="fixed inset-0 z-50 bg-[#070a14]/85 backdrop-blur-[2px] flex flex-col items-center justify-between p-2 sm:p-3 animate-fade-in select-none">
          {/* 전장 헤더 */}
          <div className="w-full max-w-[500px] md:max-w-2xl lg:max-w-4xl flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#0e1016] border border-[#1e2d48] shadow-lg shrink-0 z-10">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-base">⚔️</span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                  <span>vs {tr(activeBattleOpp.name)}</span>
                  {activeBattleOpp.isBot ? (
                    <span className="text-[9px] px-1.5 py-0.2 rounded-full font-bold bg-[#ff704325] text-[#ff7043] border border-[#ff704355] font-mono shrink-0">
                      🤖 BOT
                    </span>
                  ) : (
                    <span className="text-[9px] px-1.5 py-0.2 rounded-full font-bold bg-[#c8aa6e25] text-[#c8aa6e] border border-[#c8aa6e55] font-mono shrink-0">
                      🌐 {tr('지휘관')}
                    </span>
                  )}
                  <span className="text-[#ffd54f] font-mono font-normal">({activeBattleOpp.rating}P)</span>
                </div>
                <span className="text-[10px] text-[#8b9bb4] truncate block">
                  {tr(`3v3 차원 아레나 제${battleRound}라운드 · 속도(SPD) 턴제 교전`)}
                </span>
              </div>
            </div>

            {/* 전투 제어 컨트롤러 (1.5x / 2.0x 배속 전환 & 스킵, 수동 버튼 제거) */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                className="px-2.5 py-1 rounded text-[10px] font-bold bg-[#14161c] text-[#ffd54f] border border-[#212e48] hover:border-[#ffd54f]/50 transition-all cursor-pointer"
                onClick={() => setBattleSpeed(s => (s === 2 ? 1.5 : 2))}
              >
                ⚡ {battleSpeed}x
              </button>
              <button
                className="px-2.5 py-1 rounded text-[10px] font-bold bg-[#ff416c22] text-[#ff416c] border border-[#ff416c66] hover:bg-[#ff416c44] cursor-pointer"
                onClick={handleInstantSkip}
              >
                ⏭️ {tr('스킵')}
              </button>
            </div>
          </div>

          {/* 🏆 피버콜 3승 선착 스코어보드 (Fever 3-Win Domination) */}
          <div className="w-full max-w-[500px] md:max-w-2xl lg:max-w-4xl flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#090d19]/90 border border-amber-500/40 shadow-lg text-xs mt-1 z-10 backdrop-blur-sm">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-[#c8aa6e] text-[11px] flex items-center gap-1">
                <span>🛡️</span>
                <span>{tr('아군 피버')}</span>
              </span>
              <div className="flex items-center gap-1 text-sm bg-black/40 px-1.5 py-0.5 rounded border border-[#c8aa6e]/30">
                {[0, 1, 2].map(i => (
                  <span
                    key={i}
                    className={i < playerFeverWins ? 'text-amber-400 drop-shadow-[0_0_6px_rgba(255,213,79,0.8)]' : 'text-stone-700'}
                  >
                    {i < playerFeverWins ? '⭐' : '☆'}
                  </span>
                ))}
              </div>
            </div>

            <span className="text-[10px] font-black text-amber-300 bg-amber-950/60 px-2 py-0.5 rounded border border-amber-500/50 font-mono tracking-wider shadow-inner">
              ⚡ {tr('피버 3선승')} ⚡
            </span>

            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1 text-sm bg-black/40 px-1.5 py-0.5 rounded border border-red-500/30">
                {[0, 1, 2].map(i => (
                  <span
                    key={i}
                    className={i < oppFeverWins ? 'text-red-400 drop-shadow-[0_0_6px_rgba(255,82,82,0.8)]' : 'text-stone-700'}
                  >
                    {i < oppFeverWins ? '🔴' : '⚪'}
                  </span>
                ))}
              </div>
              <span className="font-extrabold text-red-400 text-[11px] flex items-center gap-1">
                <span>{tr('상대 피버')}</span>
                <span>⚔️</span>
              </span>
            </div>
          </div>

          {/* ⚔️🔥 피버 쇼다운 (Fever Showdown) 몰입형 순차 뱃지 오픈 & 승자 광채 오버레이 */}
          {isShowdownCutin && showdownResult && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/85 backdrop-blur-md animate-fade-in pointer-events-auto cursor-pointer"
              onClick={() => {
                if (!isShowdownEvaluated) {
                  setShowdownRevealIndex(5);
                  setIsShowdownEvaluated(true);
                } else {
                  setIsShowdownCutin(false);
                  isShowdownCutinRef.current = false;
                  setShowdownResult(null);
                  setShowdownRevealIndex(0);
                  setIsShowdownEvaluated(false);
                  executeFeverUltimateAfterShowdown(showdownResult, playerFeverWins >= 3, oppFeverWins >= 3);
                }
              }}
              title="화면을 터치하면 궁극기 연출로 즉시 스킵됩니다"
            >
              <div
                className={`relative w-full max-w-md p-4 sm:p-5 rounded-3xl border-2 transition-all duration-500 flex flex-col gap-3 text-center shadow-2xl overflow-hidden ${
                  !isShowdownEvaluated
                    ? 'bg-[#0d0f14] border-[#c8aa6e66] shadow-[0_0_40px_rgba(200, 170, 110,0.25)]'
                    : showdownResult.outcome === 'player_win'
                    ? 'bg-gradient-to-b from-[#0a1e36] via-[#081526] to-[#040912] border-[#c8aa6e] shadow-[0_0_60px_rgba(200, 170, 110,0.7)]'
                    : showdownResult.outcome === 'opp_win'
                    ? 'bg-gradient-to-b from-[#2e0911] via-[#1a050a] to-[#0d0205] border-[#ff1744] shadow-[0_0_60px_rgba(255,23,68,0.7)]'
                    : 'bg-gradient-to-b from-[#2a220a] via-[#171305] to-[#0c0902] border-[#ffd54f] shadow-[0_0_60px_rgba(255,213,79,0.7)]'
                }`}
                onClick={(e) => e.stopPropagation()}
              >
                {/* 승리 시 배경 방사형 광채 레이어 */}
                {isShowdownEvaluated && (
                  <div
                    className="absolute inset-0 pointer-events-none opacity-30 mix-blend-screen animate-pulse"
                    style={{
                      background: showdownResult.outcome === 'player_win'
                        ? 'radial-gradient(circle at center, #c8aa6e 0%, transparent 70%)'
                        : showdownResult.outcome === 'opp_win'
                        ? 'radial-gradient(circle at center, #ff1744 0%, transparent 70%)'
                        : 'radial-gradient(circle at center, #ffd54f 0%, transparent 70%)'
                    }}
                  />
                )}

                {/* 1. 상단 헤더: FEVER CALL & 진행 인디케이터 */}
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xl animate-spin">🔥</span>
                    <span className="font-black text-sm text-white tracking-widest uppercase font-cinzel">
                      FEVER CALL
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-mono">
                    {!isShowdownEvaluated ? (
                      <span className="text-[#c8aa6e] font-bold animate-pulse flex items-center gap-1">
                        <span>🃏</span>
                        <span>{tr('배지 오픈')} {showdownRevealIndex}/5</span>
                      </span>
                    ) : (
                      <span className={`font-extrabold px-2 py-0.5 rounded-full ${
                        showdownResult.outcome === 'player_win'
                          ? 'bg-[#c8aa6e22] text-[#c8aa6e] border border-[#c8aa6e88]'
                          : showdownResult.outcome === 'opp_win'
                          ? 'bg-[#ff174422] text-[#ff5252] border border-[#ff174488]'
                          : 'bg-[#ffd54f22] text-[#ffd54f] border border-[#ffd54f88]'
                      }`}>
                        {showdownResult.outcome === 'player_win' ? tr('🎉 아군 승리') : showdownResult.outcome === 'opp_win' ? tr('💀 적군 승리') : tr('⚡ 전술 무승부')}
                      </span>
                    )}
                  </div>
                </div>

                {/* ── 2. 적군 결투 부대 (ENEMY SIDE) ── */}
                <div className={`p-2.5 rounded-2xl border transition-all duration-500 flex flex-col gap-2 relative ${
                  isShowdownEvaluated && showdownResult.outcome === 'opp_win'
                    ? 'bg-gradient-to-r from-[#3b0d18] via-[#521322] to-[#3b0d18] border-[#ff1744] shadow-[0_0_35px_rgba(255,23,68,0.95)] ring-2 ring-[#ff5252]'
                    : isShowdownEvaluated && showdownResult.outcome === 'player_win'
                    ? 'bg-[#120a10]/60 border-[#2b1822] opacity-45 grayscale'
                    : 'bg-[#150d18] border-[#38203c]'
                }`}>
                  <div className="flex items-center justify-between text-xs px-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs">💀</span>
                      <span className="font-bold text-[#ff80ab] text-[11px]">{tr('상대 결투 부대')}</span>
                    </div>
                    {isShowdownEvaluated && (
                      <span className="text-[10px] font-mono text-[#ff80ab]">
                        {tr('점수')} {showdownResult.oppScore} P
                      </span>
                    )}
                  </div>

                  {/* 5개 뱃지 슬롯 (순차 오픈) */}
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0, 1, 2, 3, 4].map((idx) => {
                      const isRevealed = idx < showdownRevealIndex;
                      const badgeType = showdownOppBadges[idx];
                      const meta = badgeType ? FEVER_BADGE_META[badgeType] : null;

                      return (
                        <div
                          key={idx}
                          className={`h-11 rounded-xl flex flex-col items-center justify-center gap-0.5 border transition-all duration-300 text-center ${
                            isRevealed && meta
                              ? 'scale-100 rotate-0 shadow-md animate-scale-up'
                              : 'scale-95 bg-[#1f1124] border-[#43234d] text-stone-600'
                          }`}
                          style={isRevealed && meta ? {
                            background: meta.bg,
                            borderColor: meta.borderColor,
                            color: meta.color
                          } : {}}
                        >
                          {isRevealed && meta ? (
                            <>
                              <span className="text-sm leading-none drop-shadow">{meta.icon}</span>
                              <span className="text-[7.5px] font-black tracking-tight">{meta.shortLabel}</span>
                            </>
                          ) : (
                            <span className="text-xs font-mono font-bold text-purple-400/50">🎴</span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* 적군 족보 배너 (승리 시 광채 연출) */}
                  <div className={`py-1.5 px-3 rounded-xl border flex items-center justify-between transition-all duration-500 ${
                    !isShowdownEvaluated
                      ? 'bg-black/40 border-stone-800 text-stone-500'
                      : showdownResult.outcome === 'opp_win'
                      ? 'bg-gradient-to-r from-[#ff174455] via-[#ff525244] to-[#ff174455] border-[#ff1744] text-white shadow-lg shadow-[#ff174488]'
                      : 'bg-black/50 border-stone-800 text-stone-400'
                  }`}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm">{isShowdownEvaluated ? showdownResult.oppSynergy.icon : '❓'}</span>
                      <span className="font-extrabold text-xs truncate">
                        {isShowdownEvaluated ? tr(showdownResult.oppSynergy.name) : tr('족보 분석 중...')}
                      </span>
                    </div>
                    {isShowdownEvaluated && showdownResult.outcome === 'opp_win' && (
                      <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-[#ff1744] text-white font-mono animate-bounce shrink-0">
                        👑 WINNER
                      </span>
                    )}
                  </div>
                </div>

                {/* ── ⚡ VS 상성 판정 바 (중앙 격돌) ── */}
                <div className="flex items-center justify-center gap-2 py-0.5">
                  <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#ffd54f66]" />
                  <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 border border-[#ffd54f55] shadow-md">
                    <span className="text-xs">⚖️</span>
                    <span className="text-[10px] font-mono font-bold text-[#ffd54f] tracking-tight">
                      {tr(showdownResult.bannerTitle)}
                    </span>
                  </div>
                  <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#ffd54f66]" />
                </div>

                {/* ── 3. 아군 결투 부대 (PLAYER SIDE) ── */}
                <div className={`p-2.5 rounded-2xl border transition-all duration-500 flex flex-col gap-2 relative ${
                  isShowdownEvaluated && showdownResult.outcome === 'player_win'
                    ? 'bg-gradient-to-r from-[#0d2847] via-[#103a68] to-[#0d2847] border-[#c8aa6e] shadow-[0_0_40px_rgba(200, 170, 110,0.95)] ring-2 ring-[#c8aa6e]'
                    : isShowdownEvaluated && showdownResult.outcome === 'opp_win'
                    ? 'bg-[#0a121e]/60 border-[#14233a] opacity-45 grayscale'
                    : 'bg-[#0d1829] border-[#1d3558]'
                }`}>
                  <div className="flex items-center justify-between text-xs px-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs">🛡️</span>
                      <span className="font-bold text-[#80d8ff] text-[11px]">{tr('내 차원 결투 부대')}</span>
                    </div>
                    {isShowdownEvaluated && (
                      <span className="text-[10px] font-mono text-[#80d8ff]">
                        {tr('점수')} {showdownResult.playerScore} P
                      </span>
                    )}
                  </div>

                  {/* 5개 뱃지 슬롯 (순차 오픈) */}
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0, 1, 2, 3, 4].map((idx) => {
                      const isRevealed = idx < showdownRevealIndex;
                      const badgeType = showdownPlayerBadges[idx];
                      const meta = badgeType ? FEVER_BADGE_META[badgeType] : null;

                      return (
                        <div
                          key={idx}
                          className={`h-11 rounded-xl flex flex-col items-center justify-center gap-0.5 border transition-all duration-300 text-center ${
                            isRevealed && meta
                              ? 'scale-100 rotate-0 shadow-md animate-scale-up'
                              : 'scale-95 bg-[#111319] border-[#242730] text-[#c8aa6e]/50'
                          }`}
                          style={isRevealed && meta ? {
                            background: meta.bg,
                            borderColor: meta.borderColor,
                            color: meta.color
                          } : {}}
                        >
                          {isRevealed && meta ? (
                            <>
                              <span className="text-sm leading-none drop-shadow">{meta.icon}</span>
                              <span className="text-[7.5px] font-black tracking-tight">{meta.shortLabel}</span>
                            </>
                          ) : (
                            <span className="text-xs font-mono font-bold text-[#c8aa6e]/50">🎴</span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* 아군 족보 배너 (승리 시 눈부신 황금/청록 광채) */}
                  <div className={`py-1.5 px-3 rounded-xl border flex items-center justify-between transition-all duration-500 ${
                    !isShowdownEvaluated
                      ? 'bg-black/40 border-stone-800 text-stone-500'
                      : showdownResult.outcome === 'player_win'
                      ? 'bg-gradient-to-r from-[#c8aa6e44] via-[#ffd54f33] to-[#c8aa6e44] border-[#c8aa6e] text-white shadow-lg shadow-[#c8aa6e99]'
                      : 'bg-black/50 border-stone-800 text-stone-400'
                  }`}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm">{isShowdownEvaluated ? showdownResult.playerSynergy.icon : '❓'}</span>
                      <span className={`font-extrabold text-xs truncate ${
                        isShowdownEvaluated && showdownResult.outcome === 'player_win' ? 'text-[#ffd54f] drop-shadow-[0_0_8px_rgba(255,213,79,0.8)]' : ''
                      }`}>
                        {isShowdownEvaluated ? tr(showdownResult.playerSynergy.name) : tr('족보 분석 중...')}
                      </span>
                    </div>
                    {isShowdownEvaluated && showdownResult.outcome === 'player_win' && (
                      <span className="text-[9px] font-black px-2 py-0.5 rounded bg-gradient-to-r from-[#c8aa6e] to-[#ffd54f] text-black font-mono animate-bounce shrink-0 shadow-md">
                        👑 WINNER!
                      </span>
                    )}
                  </div>
                </div>

                {/* ── 4. 하단: 해설 및 오퍼레이터 궁극기 연계 ── */}
                {isShowdownEvaluated && (
                  <div className="p-2.5 rounded-xl bg-black/60 border border-white/10 flex flex-col gap-1 text-center animate-fade-in">
                    <div className="text-[11px] text-white font-bold truncate">
                      {tr(showdownResult.narrative)}
                    </div>
                    {showdownResult.outcome === 'player_win' && (
                      <div className="text-[10px] text-[#ffd54f] font-mono flex items-center justify-center gap-1">
                        <span>💥</span>
                        <span>{tr('전술 오퍼레이터 궁극기 연계 발동!')}</span>
                      </div>
                    )}
                    <span className="text-[8.5px] text-stone-400 mt-0.5">{tr('화면을 터치하면 즉시 전장으로 이어집니다.')}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 👑 아군 리더 궁극기 컷인 배너 오버레이 */}
          {isLeaderUltCutin && (
            <div className="absolute inset-x-0 top-1/4 z-50 flex items-center justify-center p-3 animate-bounce pointer-events-none">
              <div className="bg-gradient-to-r from-[#b8860b] via-[#ffd700] to-[#b8860b] p-[2px] rounded-2xl shadow-[0_0_35px_rgba(255,215,0,0.8)]">
                <div className="bg-[#120e06] px-6 py-3 rounded-2xl flex items-center gap-3">
                  <span className="text-4xl animate-spin">👑</span>
                  <div>
                    <div className="text-xs font-bold text-[#ffe082]">TACTICAL OPERATOR ULTIMATE</div>
                    <div className="text-lg font-black text-white">{playerLeader?.name ? `${tr(playerLeader.name)}${tr('의 궁극기 폭발!')}` : tr('전술 오퍼레이터의 궁극기 폭발!')}</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 💀 적군 리더 궁극기 컷인 배너 오버레이 */}
          {isOppLeaderUltCutin && (
            <div className="absolute inset-x-0 top-1/4 z-50 flex items-center justify-center p-3 animate-bounce pointer-events-none">
              <div className="bg-gradient-to-r from-[#880e4f] via-[#ff1744] to-[#880e4f] p-[2px] rounded-2xl shadow-[0_0_35px_rgba(255,23,68,0.8)]">
                <div className="bg-[#1a050d] px-6 py-3 rounded-2xl flex items-center gap-3">
                  <span className="text-4xl animate-spin">💀</span>
                  <div>
                    <div className="text-xs font-bold text-[#ff80ab]">ENEMY OPERATOR ULTIMATE</div>
                    <div className="text-lg font-black text-white">{oppLeader?.name ? `${tr(oppLeader.name)}${tr('의 심연 궁극기 발동!')}` : tr('상대 오퍼레이터의 심연 궁극기 발동!')}</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── 1. 적 진영 (적 리더/서포터 + 적 공격자 이미지창 + 3인 필드 카드) ── */}
          <div className="w-full max-w-[500px] md:max-w-2xl lg:max-w-4xl my-auto flex flex-col gap-1.5 relative">
            {/* 💥 전장 보드 카드 위 1:1 정확한 위치 오버레이 */}
            <BattleVFXOverlay
              vfxList={vfxList}
              onFinish={(id) => setVfxList(prev => prev.filter(v => v.id !== id))}
              className="absolute inset-0 pointer-events-none z-50"
            />
            {/* 상단 적 리더 & 서포터 정보 패널 */}
            <LeaderInfoCard
              leader={oppLeader}
              blessing={oppLeaderBlessing}
              supporter={oppSupporter}
              side="enemy"
              isActing={activeCombatantId === oppLeader?.id}
              isBot={activeBattleOpp.isBot}
            />

            {/* 상단 적 공격자 이미지창 */}
            <AttackerVisualBox
              attacker={lastEnemyAttacker}
              side="enemy"
              title={tr('상대 아레나 방어자')}
              isActing={activeCombatantId === lastEnemyAttacker?.id}
            />

            {/* 적 3인 선발 필드 카드 */}
            <div className="grid grid-cols-3 gap-1.5">
              {oppTeam.map((c) => {
                const isDying = c.currentHp <= 0 && c.deathCountdown !== undefined && c.deathCountdown > 0 && !c.isPermanentlyDead;
                const isDead = c.isPermanentlyDead || (c.currentHp <= 0 && !isDying);
                const isAlive = c.currentHp > 0;
                const isTarget = c.id === targetEnemyId;
                const hpPct = Math.max(0, (c.currentHp / c.maxHp) * 100);
                const mpPct = Math.max(0, (c.currentMp / c.maxMp) * 100);
                const isTurn = c.id === activeCombatantId;

                return (
                  <div
                    key={c.id}
                    className={`panel p-2 flex flex-col gap-0.5 rounded-xl transition-all cursor-pointer relative ${
                      isTarget ? 'border-2 border-[#ff416c] shadow-lg shadow-[#ff416c33] bg-[#1a0f1c]' : 'border border-[#261f33] bg-[#120d1c]'
                    } ${isTurn ? 'ring-2 ring-[#ffd54f] animate-pulse' : ''} ${isDying ? 'border-2 border-[#ff9800] ring-1 ring-[#ff9800] bg-[#221010]' : ''} ${isDead ? 'opacity-40 grayscale' : ''}`}
                    onClick={() => isAlive && setTargetEnemyId(c.id)}
                  >
                    {isTarget && isAlive && (
                      <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-[8px] px-1.5 py-0.1 rounded-full font-bold bg-[#ff416c] text-white shadow-md z-10">
                        TARGET
                      </span>
                    )}

                    {isDying && (
                      <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-[7.5px] px-1.5 py-0.2 rounded-full font-bold bg-[#ff9800] text-black shadow-md z-10 animate-pulse border border-[#ffd54f]">
                        {tr(`💀 사경 (${c.deathCountdown ?? 0}T)`)}
                      </span>
                    )}

                    {/* 버프 & 디버프 상태이상 배지 목록 */}
                    {c.statusEffects && c.statusEffects.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap mb-0.5">
                        {c.statusEffects.map((eff, eIdx) => {
                          const meta = STATUS_EFFECT_META[eff.type];
                          const isBuff = eff.type.startsWith('buff_') || eff.type === 'shield' || eff.type === 'regen' || eff.type === 'riposte' || eff.type === 'immunity' || eff.type === 'stealth' || eff.type === 'buff';
                          const turns = eff.duration ?? eff.turnsLeft ?? 1;
                          const label = eff.name || meta?.label || eff.type;
                          const icon = eff.icon || meta?.icon || (isBuff ? '✨' : '💀');
                          return (
                            <span
                              key={eIdx}
                              className={`text-[8px] px-1 py-0.2 rounded font-bold flex items-center gap-0.5 ${
                                isBuff
                                  ? 'bg-[#c8aa6e22] text-[#c8aa6e] border border-[#c8aa6e44]'
                                  : 'bg-[#ff416c22] text-[#ff416c] border border-[#ff416c44]'
                              }`}
                              title={`${tr(label)} (${turns}${tr('턴')})`}
                            >
                              <span>{icon}</span>
                              <span className="font-mono text-[7px]">{turns}T</span>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-1">
                      <div
                        className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden shrink-0 border-2 ${
                          isDead
                            ? 'border-[#455a64] grayscale opacity-50 bg-[#121824]'
                            : isDying
                            ? 'border-[#ff9800] ring-2 ring-[#ff9800]/70 animate-pulse bg-[#2a1010]'
                            : isTarget
                            ? 'border-[#ff416c] ring-2 ring-[#ff416c]/70 shadow-[0_0_10px_rgba(255,65,108,0.7)] bg-[#240e1c]'
                            : isTurn
                            ? 'border-[#ffd54f] ring-2 ring-[#ffd54f]/70 shadow-[0_0_10px_rgba(255,213,79,0.7)] animate-pulse bg-[#241c10]'
                            : 'border-[#ff416c66] bg-[#160c18] shadow-sm'
                        } flex items-center justify-center transition-all`}
                      >
                        <img
                          src={toWebp(c.portraitUrl) || getCombatantPortrait(c)}
                          alt={c.name}
                          decoding="async"
                          className={`w-full h-full object-cover object-top ${isDead ? 'grayscale' : ''}`}
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none';
                          }}
                        />
                        <span className="text-xs absolute pointer-events-none -z-0 opacity-80 select-none">
                          {c.icon}
                        </span>
                        {isDead && (
                          <div className="absolute inset-0 bg-black/60 flex items-center justify-center text-[10px]">
                            💀
                          </div>
                        )}
                      </div>
                      <span className="text-[8px] font-mono text-[#ff80ab] font-bold px-1.5 py-0.5 rounded bg-[#ff416c15] border border-[#ff416c33]">
                        {c.position === 'front' ? tr('전열') : c.position === 'mid' ? tr('중열') : tr('후열')}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-white truncate">{tr(c.name.split('의 ')[1] || c.name)}</div>
                      <div className="text-[9px] text-[#b39ddb] truncate">{tr(c.className)} Lv.{c.level}</div>
                    </div>

                    {/* HP Bar */}
                    <div className="w-full bg-[#26152a] rounded-full h-1.5 overflow-hidden mt-0.5">
                      <div className="bg-[#ff416c] h-full transition-all duration-300" style={{ width: `${hpPct}%` }} />
                    </div>
                    {/* MP Bar */}
                    <div className="w-full bg-[#151f33] rounded-full h-1 overflow-hidden">
                      <div className="bg-[#42a5f5] h-full transition-all duration-300" style={{ width: `${mpPct}%` }} />
                    </div>

                    <div className="text-[8px] text-right font-mono text-[#8b9bb4]">
                      {isAlive ? `${c.currentHp}/${c.maxHp}` : isDying ? <span className="text-[#ffeb3b] font-bold">💀 {tr(`사경 (${c.deathCountdown ?? 0}턴)`)}</span> : '⚰️ DEAD'}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 💀 적군 피버 게이지 (적 진영 카드 바로 아래, 중앙 로그를 사이에 두고 아군 피버와 마주보도록 배치) */}
            <div className="flex flex-col gap-1 w-full mt-0.5">
              <FeverGaugeBar
                badges={oppFeverBadges}
                party={oppTeam.map(c => ({ classId: c.classId } as any))}
                label={
                  oppFeverBadges.length >= 5
                    ? "ENEMY FEVER [피버 콜!]"
                    : "ENEMY FEVER"
                }
                side="enemy"
                isBluffing={true}
                revealAll={isShowdownCutin}
                showEffectDescription={false}
              />
            </div>

            {/* ── 2. 중앙 배틀 아레나 (액션 배너 & 피버콜 3턴 유예 현황) ── */}
            <div className="h-10 w-full relative flex flex-col items-center justify-center pointer-events-none my-1">
              {actionBanner ? (
                <div className="px-4 py-1 rounded-full bg-[#0d1527ee] border border-[#c8aa6e66] shadow-xl animate-scale-up text-center max-w-[90%] z-20">
                  <span className="text-xs font-bold block" style={{ color: actionBanner.color }}>
                    {tr(actionBanner.text)}
                  </span>
                  <span className="text-[10px] text-[#ffdd88] font-bold block mt-0.5">
                    {tr(actionBanner.sub)}
                  </span>
                </div>
              ) : feverCallLead === 'player' ? (
                <div className="px-3 py-1 rounded-full bg-[#ffd54f15] border border-[#ffd54f55] text-center z-10 animate-pulse">
                  <span className="text-[10px] font-bold text-[#ffd54f]">
                    ⚡ {tr('아군 [피버 콜!]')} ({tr('상대 유예:')} {feverCallCountdown}{tr('턴 남음')})
                  </span>
                </div>
              ) : feverCallLead === 'opp' ? (
                <div className="px-3 py-1 rounded-full bg-[#ff416c15] border border-[#ff416c55] text-center z-10 animate-pulse">
                  <span className="text-[10px] font-bold text-[#ff80ab]">
                    ⚠️ {tr('상대 [피버 콜!]')} ({tr('아군 유예:')} {feverCallCountdown}{tr('턴 남음')})
                  </span>
                </div>
              ) : null}
            </div>

            {/* ── 🔥 아군 피버 게이지 ── */}
            <div className="flex flex-col gap-1 w-full">
              <FeverGaugeBar
                badges={feverBadges}
                party={playerTeam.map(c => ({ classId: c.classId } as any))}
                label={
                  feverBadges.length >= 5
                    ? "PLAYER FEVER [피버 콜!]"
                    : "PLAYER FEVER"
                }
                side="player"
                isBluffing={true}
                revealAll={isShowdownCutin}
                showEffectDescription={false}
              />
            </div>

            {/* ── 3. 아군 진영 (3인 필드 카드) ── */}
            <div className="grid grid-cols-3 gap-1.5">
              {playerTeam.map((c) => {
                const isDying = c.currentHp <= 0 && c.deathCountdown !== undefined && c.deathCountdown > 0 && !c.isPermanentlyDead;
                const isDead = c.isPermanentlyDead || (c.currentHp <= 0 && !isDying);
                const isAlive = c.currentHp > 0;
                const isTurn = c.id === activeCombatantId;
                const hpPct = Math.max(0, (c.currentHp / c.maxHp) * 100);
                const mpPct = Math.max(0, (c.currentMp / c.maxMp) * 100);

                return (
                  <div
                    key={c.id}
                    className={`panel p-2 flex flex-col gap-0.5 rounded-xl transition-all relative ${
                      isTurn ? 'border-2 border-[#c8aa6e] shadow-lg shadow-[#c8aa6e33] bg-[#0c1e30]' : 'border border-[#1a2d48] bg-[#0d1726]'
                    } ${isDying ? 'border-2 border-[#ff9800] ring-1 ring-[#ff9800] bg-[#1c150c]' : ''} ${isDead ? 'opacity-40 grayscale' : ''}`}
                  >
                    {isTurn && isAlive && (
                      <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-[8px] px-1.5 py-0.1 rounded-full font-bold bg-[#c8aa6e] text-black shadow-md animate-bounce z-10">
                        TURN
                      </span>
                    )}

                    {isDying && (
                      <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-[7.5px] px-1.5 py-0.2 rounded-full font-bold bg-[#ff9800] text-black shadow-md z-10 animate-pulse border border-[#ffd54f]">
                        {tr(`💀 사경 (${c.deathCountdown ?? 0}T)`)}
                      </span>
                    )}

                    {/* 버프 & 디버프 상태이상 배지 목록 */}
                    {c.statusEffects && c.statusEffects.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap mb-0.5">
                        {c.statusEffects.map((eff, eIdx) => {
                          const meta = STATUS_EFFECT_META[eff.type];
                          const isBuff = eff.type.startsWith('buff_') || eff.type === 'shield' || eff.type === 'regen' || eff.type === 'riposte' || eff.type === 'immunity' || eff.type === 'stealth' || eff.type === 'buff';
                          const turns = eff.duration ?? eff.turnsLeft ?? 1;
                          const label = eff.name || meta?.label || eff.type;
                          const icon = eff.icon || meta?.icon || (isBuff ? '✨' : '💀');
                          return (
                            <span
                              key={eIdx}
                              className={`text-[8px] px-1 py-0.2 rounded font-bold flex items-center gap-0.5 ${
                                isBuff
                                  ? 'bg-[#c8aa6e22] text-[#c8aa6e] border border-[#c8aa6e44]'
                                  : 'bg-[#ff416c22] text-[#ff416c] border border-[#ff416c44]'
                              }`}
                              title={`${tr(label)} (${turns}${tr('턴')})`}
                            >
                              <span>{icon}</span>
                              <span className="font-mono text-[7px]">{turns}T</span>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-1">
                      <div
                        className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden shrink-0 border-2 ${
                          isDead
                            ? 'border-[#455a64] grayscale opacity-50 bg-[#121824]'
                            : isDying
                            ? 'border-[#ff9800] ring-2 ring-[#ff9800]/70 animate-pulse bg-[#2a1010]'
                            : isTurn
                            ? 'border-[#c8aa6e] ring-2 ring-[#c8aa6e]/70 shadow-[0_0_10px_rgba(200, 170, 110,0.7)] animate-pulse bg-[#0a1e30]'
                            : 'border-[#c8aa6e66] bg-[#0c1626] shadow-sm'
                        } flex items-center justify-center transition-all`}
                      >
                        <img
                          src={toWebp(c.portraitUrl) || getCombatantPortrait(c)}
                          alt={c.name}
                          decoding="async"
                          className={`w-full h-full object-cover object-top ${isDead ? 'grayscale' : ''}`}
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none';
                          }}
                        />
                        <span className="text-xs absolute pointer-events-none -z-0 opacity-80 select-none">
                          {c.icon}
                        </span>
                        {isDead && (
                          <div className="absolute inset-0 bg-black/60 flex items-center justify-center text-[10px]">
                            💀
                          </div>
                        )}
                      </div>
                      <span className="text-[8px] font-mono text-[#c8aa6e] font-bold px-1.5 py-0.5 rounded bg-[#c8aa6e15] border border-[#c8aa6e33]">
                        {c.position === 'front' ? tr('전열') : c.position === 'mid' ? tr('중열') : tr('후열')}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-white truncate">{tr(c.name)}</div>
                      <div className="text-[9px] text-[#80deea] truncate">{tr(c.className)} Lv.{c.level}</div>
                    </div>

                    {/* HP Bar */}
                    <div className="w-full bg-[#102422] rounded-full h-1.5 overflow-hidden mt-0.5">
                      <div className="bg-[#38ef7d] h-full transition-all duration-300" style={{ width: `${hpPct}%` }} />
                    </div>
                    {/* MP Bar */}
                    <div className="w-full bg-[#151f33] rounded-full h-1 overflow-hidden">
                      <div className="bg-[#c8aa6e] h-full transition-all duration-300" style={{ width: `${mpPct}%` }} />
                    </div>

                    <div className="text-[8px] text-right font-mono text-[#8b9bb4]">
                      {isAlive ? `${c.currentHp}/${c.maxHp}` : isDying ? <span className="text-[#ffeb3b] font-bold">💀 {tr(`사경 (${c.deathCountdown ?? 0}턴)`)}</span> : '⚰️ DEAD'}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 하단 아군 공격자 이미지창 */}
            <AttackerVisualBox
              attacker={lastPlayerAttacker}
              side="player"
              title={tr('아군 차원 투사')}
              isActing={activeCombatantId === lastPlayerAttacker?.id}
            />

            {/* 하단 아군 리더 & 서포터 정보 패널 */}
            <LeaderInfoCard
              leader={playerLeader}
              blessing={playerLeaderBlessing}
              supporter={playerSupporter}
              side="player"
              isActing={activeCombatantId === playerLeader?.id}
            />
          </div>

          {/* ── 4. 하단 액션 커맨드 바 (수동 플레이 시 스킬 직접 조작) ── */}
          <div className="w-full max-w-[500px] md:max-w-2xl lg:max-w-4xl shrink-0">
            {isMyTurn && !isAuto ? (
              <div className="panel p-2.5 rounded-xl bg-[#0a1220] border border-[#c8aa6e55] flex flex-col gap-2 animate-fade-in shadow-2xl">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm">{activeAttacker?.icon}</span>
                    <span className="font-bold text-[#c8aa6e]">{activeAttacker?.name ? `${tr(activeAttacker.name)}${tr('의 행동 선택')}` : tr('행동 선택')}</span>
                    <span className="text-[10px] text-[#8b9bb4] font-mono">({activeAttacker?.currentMp} MP)</span>
                  </div>
                  <span className="text-[10px] text-[#ffd54f]">{tr('타겟')}: {tr(oppTeam.find(c => c.id === targetEnemyId)?.name || '상대')}</span>
                </div>

                {/* 스킬 버튼 그리드 */}
                <div className={`grid ${activeAttacker?.skills && activeAttacker.skills.length > 3 ? 'grid-cols-4' : 'grid-cols-3'} gap-1.5`}>
                  {activeAttacker?.skills.map((skill, sIdx) => {
                    const cd = activeAttacker.cooldowns[skill.id] || 0;
                    const canAfford = activeAttacker.currentMp >= skill.manaCost && cd <= 0;

                    return (
                      <div key={`${skill.id}_${sIdx}`} className="relative group">
                        <button
                          disabled={!canAfford}
                          title={`${tr(skill.name)}\n${tr(skill.description || '')}\n${tr('마나')}: ${skill.manaCost} MP | ${tr('쿨타임')}: ${skill.cooldown}${tr('턴')}`}
                          className={`w-full p-2 rounded-lg flex flex-col items-center justify-center gap-0.5 transition-all text-center ${
                            canAfford
                              ? 'bg-[#14233c] hover:bg-[#1a3154] border border-[#234272] text-white cursor-pointer active:scale-95'
                              : 'bg-[#0f1724] border border-[#182335] text-[#556987] opacity-60 cursor-not-allowed'
                          }`}
                          onClick={() => handleManualSkillClick(skill)}
                        >
                          <GameIcon name={skill.id} icon={skill.icon} size={20} />
                          <span className="text-xs font-bold truncate max-w-full">{tr(skill.name)}</span>
                          <span className="text-[9px] font-mono text-[#64b5f6]">
                            {cd > 0 ? `${cd} ${tr('턴 대기')}` : skill.manaCost > 0 ? `${skill.manaCost} MP` : '0 MP'}
                          </span>
                        </button>
                        {/* 스킬 정보 상세 보기 버튼 (PVE 통일성) */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSkillForModal(skill);
                          }}
                          className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#0a1526]/80 text-[#8ba3c7] hover:text-[#c8aa6e] hover:bg-[#1a2d48] flex items-center justify-center text-[9px] font-bold border border-[#243b5e]/50 cursor-pointer"
                          title={tr('스킬 정보 상세 보기')}
                        >
                          ℹ️
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="panel px-3 py-1.5 rounded-xl bg-[#090e1a]/85 border border-[#1a253a]/80 flex items-center justify-between text-[10px] shadow-md">
                <span className="text-[#8b9bb4] flex items-center gap-1.5 font-medium">
                  <span className="animate-spin">⚔️</span> <span>{tr('차원 결투 진행 중')}</span>
                </span>
                <span className="text-[#38ef7d] font-mono flex items-center gap-1 text-[9px] font-bold">
                  <span>{isAuto ? tr('▶️ 자동 전투 연계') : tr('⏸️ 상대 행동 중')}</span>
                </span>
              </div>
            )}
          </div>

          {/* ── 🔍 스킬 상세 정보 모달 (PVE 통일) ── */}
          {selectedSkillForModal && (
            <SkillDetailModal
              skill={selectedSkillForModal}
              hero={activeAttacker as unknown as Mercenary}
              gm={gm}
              canCast={
                activeAttacker
                  ? activeAttacker.currentMp >= selectedSkillForModal.manaCost &&
                    (activeAttacker.cooldowns[selectedSkillForModal.id] || 0) <= 0 &&
                    !isProcessingRef.current &&
                    !isBattleEndedRef.current
                  : false
              }
              onCast={() => {
                const sk = selectedSkillForModal;
                setSelectedSkillForModal(null);
                handleManualSkillClick(sk);
              }}
              onClose={() => setSelectedSkillForModal(null)}
            />
          )}

          {/* ════════════════════════════════════════════════════════════════ */}
          {/* 🏆 아레나 결투 결과 & 등급별 장비 전리품 획득 모달                 */}
          {/* ════════════════════════════════════════════════════════════════ */}
          {finalReward && (
            <div className="fixed inset-0 z-60 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 animate-fade-in">
              <div className="relative panel-accent w-full max-w-[520px] md:max-w-xl max-h-[90vh] overflow-y-auto p-4 bg-[#0e1117] border border-[#333d4e] rounded-2xl shadow-2xl flex flex-col gap-3 text-center animate-scale-up custom-scrollbar">
                
                {/* 헤더 승패 배너 */}
                <div className={`py-2 px-3 rounded-xl border-2 ${finalReward.win ? 'bg-[#38ef7d18] border-[#38ef7d] text-[#38ef7d]' : 'bg-[#ef535018] border-[#ef5350] text-[#ef5350]'}`}>
                  <div className="text-xl font-bold font-cinzel tracking-wide">
                    {finalReward.win ? '🎉 VICTORY' : '💀 DEFEAT'}
                  </div>
                  <div className="text-xs font-mono text-white mt-0.5">
                    {finalReward.win ? tr('차원 결투 대승리!') : tr('차원 결투 패배...')}
                  </div>
                </div>

                {/* 결과 요약 스탯 카드 */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-[#131d30] p-2 rounded-lg border border-[#21314f]">
                    <span className="text-[10px] text-[#8b9bb4] block">{tr('레이팅 변화')}</span>
                    <span className={`text-sm font-bold font-mono ${finalReward.ratingDelta > 0 ? 'text-[#38ef7d]' : 'text-[#ef5350]'}`}>
                      {finalReward.ratingDelta > 0 ? `+${finalReward.ratingDelta}` : finalReward.ratingDelta} P
                    </span>
                  </div>
                  <div className="bg-[#131d30] p-2 rounded-lg border border-[#21314f]">
                    <span className="text-[10px] text-[#8b9bb4] block">{tr('투사의 인장')}</span>
                    <span className="text-sm font-bold font-mono text-[#ffd54f]">
                      +{finalReward.coins} 🪙
                    </span>
                  </div>
                  <div className="bg-[#131d30] p-2 rounded-lg border border-[#21314f]">
                    <span className="text-[10px] text-[#8b9bb4] block">{tr('연승 기록')}</span>
                    <span className="text-sm font-bold font-mono text-[#ff416c]">
                      {finalReward.streak}{tr('연승 🔥')}
                    </span>
                  </div>
                </div>

                {/* 🔥 피버 콜 대결 리포트 (Fever Call Report - 접기/펼치기 지원) */}
                <div className="p-3 rounded-2xl bg-[#090f1d] border border-amber-500/40 shadow-xl flex flex-col gap-2.5 text-left transition-all">
                  <div
                    onClick={() => setIsFeverReportExpanded(prev => !prev)}
                    className={`flex items-center justify-between cursor-pointer select-none hover:opacity-90 transition-all ${
                      isFeverReportExpanded ? 'border-b border-white/10 pb-1.5' : ''
                    }`}
                    title={isFeverReportExpanded ? tr('클릭하여 리포트 접기') : tr('클릭하여 리포트 펼치기')}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-base">🔥</span>
                      <span className="font-bold text-xs text-white">{tr('피버 콜 격돌 리포트')}</span>
                      <span className="text-[10px] font-mono text-amber-400 bg-amber-950/60 px-1.5 py-0.2 rounded border border-amber-800">
                        {tr('총')} {feverCallHistory.length}{tr('회 격돌')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-[10px] font-mono text-stone-400">
                        {tr('아군')} <span className="text-[#c8aa6e] font-bold">{playerFeverWins}{tr('승')}</span> : <span className="text-rose-400 font-bold">{oppFeverWins}{tr('승')}</span> {tr('상대')}
                      </div>
                      <span className="text-[10px] font-bold text-amber-400/90 bg-black/50 px-1.5 py-0.5 rounded border border-amber-500/30 flex items-center gap-1">
                        <span>{isFeverReportExpanded ? tr('▲ 접기') : tr('▼ 펼치기')}</span>
                      </span>
                    </div>
                  </div>

                  {isFeverReportExpanded && (
                    feverCallHistory.length > 0 ? (
                      <div className="flex flex-col gap-2 animate-fade-in">
                        {feverCallHistory.map((entry, idx) => {
                          const isPlayerWin = entry.outcome === 'player_win';
                          const isOppWin = entry.outcome === 'opp_win';

                          return (
                            <div
                              key={idx}
                              className={`p-2.5 rounded-xl border flex flex-col gap-1.5 transition-all ${
                                isPlayerWin
                                  ? 'bg-gradient-to-r from-[#12141a] via-[#0e1015] to-[#12141a] border-[#c8aa6e]/50'
                                  : isOppWin
                                  ? 'bg-gradient-to-r from-[#290d16] via-[#1a070e] to-[#290d16] border-rose-500/50'
                                  : 'bg-stone-900/80 border-stone-700'
                              }`}
                            >
                              {/* 회차 및 승패 뱃지 */}
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-bold text-stone-300 flex items-center gap-1.5">
                                  <span className="text-amber-400">⚡ #{entry.round}{tr('차 피버콜 격돌')}</span>
                                  {entry.isTimeout && (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                      ⏱️ {tr('3턴 유예 타임아웃')}
                                    </span>
                                  )}
                                </span>
                                <span
                                  className={`text-[9.5px] font-extrabold px-2 py-0.5 rounded-full font-mono ${
                                    isPlayerWin
                                      ? 'bg-[#c8aa6e]/20 text-[#c8aa6e] border border-[#c8aa6e]/50'
                                      : isOppWin
                                      ? 'bg-rose-500/20 text-rose-300 border border-rose-400/50'
                                      : 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                                  }`}
                                >
                                  {isPlayerWin ? tr('👑 아군 승리') : isOppWin ? tr('💀 상대 승리') : tr('⚡ 전술 무승부')}
                                </span>
                              </div>

                              {/* 양측 족보 및 배지 대조 */}
                              <div className="grid grid-cols-2 gap-2 text-xs mt-0.5">
                                {/* 아군 피버 */}
                                <div className={`p-2 rounded-lg border flex flex-col gap-1 ${
                                  isPlayerWin ? 'bg-black/40 border-[#c8aa6e]/30' : 'bg-black/30 border-stone-800'
                                }`}>
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] text-[#c8aa6e] font-bold flex items-center gap-1">
                                    <span>🛡️</span> <span>{tr('아군 피버')}</span>
                                  </span>
                                  <span className="text-[10px] font-mono text-[#c8aa6e] font-bold">
                                    {entry.playerScore} P
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-sm shrink-0">{entry.playerSynergy.icon}</span>
                                  <span className="font-extrabold text-white text-xs truncate">
                                    {tr(entry.playerSynergy.name)}
                                  </span>
                                </div>
                                <div className="text-[9.5px] text-stone-400 truncate">
                                  {tr(entry.playerSynergy.summary)}
                                </div>
                                {/* 5개 배지 나열 */}
                                <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                  {entry.playerBadges.map((b, bIdx) => {
                                    const bMeta = FEVER_BADGE_META[b];
                                    return (
                                      <span
                                        key={bIdx}
                                        className="text-[8px] px-1 py-0.2 rounded bg-black/60 border border-stone-700 text-stone-300 font-mono flex items-center gap-0.5"
                                        title={bMeta ? tr(bMeta.label) : b}
                                      >
                                        <span>{bMeta?.icon}</span>
                                        <span>{bMeta?.shortLabel}</span>
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* 상대 피버 */}
                              <div className={`p-2 rounded-lg border flex flex-col gap-1 ${
                                isOppWin ? 'bg-rose-950/40 border-rose-500/30' : 'bg-black/30 border-stone-800'
                              }`}>
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] text-rose-400 font-bold flex items-center gap-1">
                                    <span>💀</span> <span>{tr('상대 피버')}</span>
                                  </span>
                                  <span className="text-[10px] font-mono text-rose-300 font-bold">
                                    {entry.oppScore} P
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-sm shrink-0">{entry.oppSynergy.icon}</span>
                                  <span className="font-extrabold text-white text-xs truncate">
                                    {tr(entry.oppSynergy.name)}
                                  </span>
                                </div>
                                <div className="text-[9.5px] text-stone-400 truncate">
                                  {tr(entry.oppSynergy.summary)}
                                </div>
                                {/* 5개 배지 나열 */}
                                <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                  {entry.oppBadges.map((b, bIdx) => {
                                    const bMeta = FEVER_BADGE_META[b];
                                    return (
                                      <span
                                        key={bIdx}
                                        className="text-[8px] px-1 py-0.2 rounded bg-black/60 border border-stone-700 text-stone-300 font-mono flex items-center gap-0.5"
                                        title={bMeta ? tr(bMeta.label) : b}
                                      >
                                        <span>{bMeta?.icon}</span>
                                        <span>{bMeta?.shortLabel}</span>
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>

                            {/* 대결 요약 배너 */}
                            <div className="text-[10px] text-stone-400 px-1 truncate">
                              💡 {tr(entry.bannerTitle)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-stone-900/40 border border-stone-800 text-center text-xs text-stone-400 flex items-center justify-center gap-2 animate-fade-in">
                      <span>ℹ️</span>
                      <span>{tr('이번 결투에서는 피버 완충 전 승패가 결정되어 피버콜이 발생하지 않았습니다.')}</span>
                    </div>
                  )
                )}
              </div>

                {/* 📊 전투 상세 리포트 (MVP 배지, 딜량 점유율, 회복/방어/회피/연계) */}
                <div className="text-left">
                  <CombatMeterTable metrics={combatMetrics} title="⚔️ 차원 아레나 전투 리포트 (3인 파티 + 1인 오퍼레이터)" />
                </div>

                {/* 🎖️ 명예 암시장 안내 카드 (인장 모아서 장비 교환) */}
                <div className="p-3 rounded-xl bg-gradient-to-r from-[#121b2d] to-[#172238] border border-[#26385a] flex items-center justify-between text-left">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-2xl shrink-0">🎖️</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {tr('명예 암시장 오픈')}
                      </div>
                      <div className="text-[10px] text-[#8b9bb4] truncate">
                        {tr('획득한 인장으로 등급별 장비함 및 무구를 구매하세요')}
                      </div>
                    </div>
                  </div>
                  <button
                    className="px-2.5 py-1.5 rounded-lg bg-[#c8aa6e22] text-[#c8aa6e] border border-[#c8aa6e66] text-xs font-bold hover:bg-[#c8aa6e44] transition-all shrink-0 ml-2"
                    onClick={() => {
                      isBattleEndedRef.current = false;
                      finalRewardRef.current = null;
                      setActiveBattleOpp(null);
                      setCountdown(null);
                      setFinalReward(null);
                      gm.emit('arenaBattleStateChanged', false);
                      gm.emit('phaserSceneChange', 'arena');
                      SoundManager.getInstance().playBgm('citadel');
                      setTab('shop');
                    }}
                  >
                    {tr('상점 이동 ➔')}
                  </button>
                </div>

                {/* 레벨업 알림 */}
                {finalReward.levelUps && finalReward.levelUps.length > 0 && (
                  <div className="p-2 rounded-lg bg-[#38ef7d15] border border-[#38ef7d44] text-[11px] text-[#38ef7d] font-bold">
                    {tr(`🎉 영웅 레벨업 달성: ${finalReward.levelUps.map(n => tr(n)).join(', ')}`)}
                  </div>
                )}

                {/* 확인 및 닫기 버튼 */}
                <ActionButton
                  label={tr('🏆 결투 결과 확인 (아레나 로비 복귀)')}
                  variant="primary"
                  className="w-full py-2.5 font-bold shadow-lg shadow-[#42321955]"
                  onClick={() => {
                    isBattleEndedRef.current = false;
                    finalRewardRef.current = null;
                    setActiveBattleOpp(null);
                    setCountdown(null);
                    setFinalReward(null);
                    gm.emit('arenaBattleStateChanged', false);
                    gm.emit('phaserSceneChange', 'arena');
                    SoundManager.getInstance().playBgm('citadel');
                  }}
                />
              </div>
            </div>
          )}

          {/* ── ⏱️ 3초 카운트다운 오버레이 (영지 침공과 동일한 아레나 인트로) ── */}
          {countdown !== null && (
            <div
              className="fixed inset-0 flex flex-col items-center justify-center p-4 select-none overflow-hidden animate-fade-in pointer-events-auto cursor-pointer"
              onClick={() => setCountdown(null)}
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
              <div className="absolute w-96 h-96 rounded-full bg-gradient-to-tr from-[#3b82f655] via-[#8a2be244] to-[#ffd54f55] blur-3xl animate-pulse pointer-events-none" />
              <div className="absolute w-72 h-72 rounded-full border-2 border-dashed border-[#ffd54f88] animate-spin pointer-events-none" style={{ animationDuration: '6s' }} />

              {/* 상단 배너 */}
              <div className="relative z-10 flex flex-col items-center gap-1.5 mb-6 text-center animate-fade-in">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#ffd54f25] border border-[#ffd54f] text-[#ffd54f] text-xs font-mono font-bold tracking-widest uppercase shadow-[0_0_20px_rgba(255,213,79,0.5)]">
                  <span>⚔️ DIMENSIONAL ARENA DUEL</span>
                </div>
                <h2 className="text-3xl sm:text-4xl font-black text-white drop-shadow-[0_2px_15px_rgba(255,213,79,0.8)] mt-2">
                  vs {tr(activeBattleOpp.name)}
                </h2>
                <div className="text-xs text-[#a0aec0] mt-0.5">
                  {tr('상대 레이팅')} <span className="text-[#ffd54f] font-bold font-mono">{activeBattleOpp.rating}P</span> · {tr('랭킹')} <span className="text-white font-bold font-mono">#{activeBattleOpp.rank}</span> {activeBattleOpp.isBot ? tr('(차원 허상 AI)') : tr('(방주 사령관)')}
                </div>
              </div>

              {/* 카운트다운 */}
              <div className="relative z-10 flex items-center justify-center my-4 min-h-[180px] w-full">
                {countdown === 'ENGAGE' ? (
                  <div className="flex flex-col items-center justify-center text-center w-full animate-scale-up">
                    <div
                      className="text-5xl sm:text-7xl font-black font-cinzel text-transparent bg-clip-text bg-gradient-to-r from-[#00d2ff] via-[#ffd54f] to-[#ff416c] animate-bounce text-center w-full flex justify-center items-center"
                      style={{
                        filter: 'drop-shadow(0 0 35px rgba(255,213,79,0.95))',
                        WebkitBackgroundClip: 'text',
                      }}
                    >
                      ARENA ENGAGE!
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-[#ffd54f] uppercase bg-black/80 px-6 py-2 rounded-full border border-[#ffd54f] shadow-[0_0_25px_rgba(255,213,79,0.6)] text-center mt-2">
                      ⚔️ {tr('차원 아레나 3v3 랭킹 결투 개시!')} ⚔️
                    </div>
                  </div>
                ) : (
                  <div key={countdown} className="relative flex items-center justify-center animate-scale-up">
                    <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-full border-4 border-t-transparent border-b-[#ff416c] border-l-[#00d2ff] border-r-[#ffd54f] animate-spin shadow-[0_0_35px_rgba(255,213,79,0.6)]" />
                    <span
                      className="absolute font-black font-cinzel leading-none select-none"
                      style={{
                        fontSize: '6.5rem',
                        color: countdown === 3 ? '#ffd54f' : countdown === 2 ? '#00d2ff' : '#ff416c',
                        textShadow: '0 0 50px rgba(255,213,79,0.95)',
                      }}
                    >
                      {countdown}
                    </span>
                  </div>
                )}
              </div>

              {/* 결투장 진입 프로그레스 바 */}
              <div className="relative z-10 mt-6 flex flex-col items-center gap-2.5 text-center animate-fade-in">
                <div className="text-xs font-mono text-[#cbd5e1] font-bold flex items-center gap-1.5">
                  <span className="text-[#38ef7d]">✓</span>
                  <span>{tr('결투 준비 완료 · 차원 결투장 진입 중...')}</span>
                </div>
                <div className="w-64 h-2 bg-[#141d2e] rounded-full overflow-hidden border border-[#23334d] shadow-[0_0_12px_rgba(0,210,255,0.2)]">
                  <div
                    className="h-full bg-gradient-to-r from-[#00d2ff] via-[#ffd54f] to-[#ff416c] transition-all duration-700"
                    style={{
                      width: countdown === 3 ? '33%' : countdown === 2 ? '66%' : '100%',
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCountdown(null);
                  }}
                  className="mt-2 px-4 py-1.5 rounded-full bg-[#ffd54f15] hover:bg-[#ffd54f30] border border-[#ffd54f55] text-xs font-bold text-[#ffd54f] transition-all cursor-pointer flex items-center gap-1.5 shadow-lg animate-pulse"
                >
                  <span>⚡</span>
                  <span>{tr('터치하여 결투 바로 시작')}</span>
                </button>
              </div>
            </div>
          )}

        </div>
      )}

      {/* 📜 피버 족보 & 상성 대도감 (Grand Codex Modal) */}
      {isCodexModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#14161f] border-2 border-[#ffcc00]/50 rounded-2xl shadow-2xl overflow-hidden text-stone-200">
            {/* 모달 헤더 */}
            <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-[#241a10] via-[#1c2236] to-[#121624] border-b border-[#ffcc00]/30">
              <div className="flex items-center gap-3">
                <span className="text-3xl">📜</span>
                <div>
                  <h2 className="text-xl font-bold text-[#ffdd66] tracking-wide flex items-center gap-2">
                    {tr('차원 아레나: 피버 족보 & 상성 대도감')}
                    <span className="text-xs px-2 py-0.5 rounded bg-[#ffcc00]/20 text-[#ffcc00] border border-[#ffcc00]/40 font-mono">
                      GRAND CODEX
                    </span>
                  </h2>
                  <p className="text-xs text-stone-400">
                    {tr('3인의 수호자가 엮어내는 전술 포커의 위계와 주간 차원율의 상성을 한눈에 확인하십시오.')}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsCodexModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-stone-800/80 hover:bg-stone-700 text-stone-400 hover:text-white transition-colors"
                title={tr('닫기')}
              >
                ✕
              </button>
            </div>

            {/* 모달 본문 (스크롤) */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar text-sm">
              {/* 섹션 1: 이번 주의 차원율 및 상성 규칙 */}
              <div className="p-4 rounded-xl bg-gradient-to-br from-[#15171f] to-[#111319] border border-[#c8aa6e]/30">
                <div className="flex items-center justify-between mb-3 border-b border-[#c8aa6e]/20 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🌌</span>
                    <span className="font-bold text-[#c8aa6e] text-base">{tr('이번 주의 차원율:')} {tr(weeklyAffinity.title)}</span>
                  </div>
                  <span className="text-xs text-[#c8aa6e]/80 bg-black/60 px-2 py-0.5 rounded border border-[#876739]">
                    {tr('매주 월요일 00:00 순환')}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 my-3">
                  <div className="p-3 rounded-lg bg-black/40 border border-stone-800 flex flex-col items-center text-center">
                    <span className="text-xs text-stone-400 font-semibold mb-1">{tr('상성 순환 구조')}</span>
                    <span className="text-xs font-bold text-amber-300 tracking-wider">
                      {tr(weeklyAffinity.relationText)}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-black/40 border border-stone-800 flex flex-col items-center text-center">
                    <span className="text-xs text-stone-400 font-semibold mb-1">{tr('상성 우위 특전')}</span>
                    <span className="text-xs text-emerald-400 font-bold">
                      {tr('족보 맞대결 시 판정 계급 +1단계 보너스')}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-black/40 border border-red-900/40 flex flex-col items-center text-center">
                    <span className="text-xs text-red-400 font-semibold mb-1">{tr('🚫 이번 주 금기 배지')}</span>
                    <span className="text-xs text-red-300 font-bold">
                      {bannedBadgeLabel}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-400 bg-black/30 p-2.5 rounded border border-stone-800/80 leading-relaxed">
                  💡 <strong className="text-stone-300">{tr('상성 판정 원리:')}</strong> {tr('양측이 완성한 피버 족보의 계열(돌파/수호/변칙)을 대조하여 우위인 쪽은 족보 판정에서 1단계 높은 족보로 인정받습니다.')}
                </p>
              </div>

              {/* 섹션 2: 배지 가중치 총점제 (하이 카드 판정) */}
              <div className="p-4 rounded-xl bg-gradient-to-br from-[#241d14] to-[#171410] border border-amber-500/30">
                <div className="flex items-center justify-between mb-2 border-b border-amber-500/20 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">⚖️</span>
                    <span className="font-bold text-amber-300 text-base">{tr('배지 가중치 총점표 (High Card Score)')}</span>
                  </div>
                  <span className="text-xs text-amber-400/80 bg-amber-950/60 px-2 py-0.5 rounded border border-amber-800">
                    {tr('노페어(전술 파동) 발생 시 적용')}
                  </span>
                </div>
                <p className="text-xs text-stone-400 mb-3">
                  {tr('양측 모두 유효한 족보를 완성하지 못해 [전술 파동(High Card)]으로 격돌할 경우, 게이지 5칸에 누적된 배지들의 개별 가중치 총점을 합산하여 승패를 결정합니다.')}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {[
                    { badge: 'extra', label: tr('연계 (Extra)'), score: 35, desc: tr('스킬 콤보·추가타'), color: 'border-purple-500/40 bg-purple-950/30 text-purple-300' },
                    { badge: 'counter', label: tr('반격 (Counter)'), score: 30, desc: tr('적 턴 반격 반응'), color: 'border-orange-500/40 bg-orange-950/30 text-orange-300' },
                    { badge: 'crit', label: tr('치명 (Crit)'), score: 25, desc: tr('회심의 일격'), color: 'border-red-500/40 bg-red-950/30 text-red-300' },
                    { badge: 'break', label: tr('파쇄 (Break)'), score: 20, desc: tr('방어 분쇄·실드 관통'), color: 'border-yellow-500/40 bg-yellow-950/30 text-yellow-300' },
                    { badge: 'guard', label: tr('방어 (Guard)'), score: 15, desc: tr('철벽 방어·막기'), color: 'border-blue-500/40 bg-blue-950/30 text-blue-300' },
                    { badge: 'assist', label: tr('지원 (Assist)'), score: 15, desc: tr('아군 버프·정화'), color: 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300' },
                    { badge: 'heal', label: tr('치유 (Heal)'), score: 10, desc: tr('생명력 회복'), color: 'border-pink-500/40 bg-pink-950/30 text-pink-300' },
                    { badge: 'evade', label: tr('회피 (Evade)'), score: 10, desc: tr('완전 회피 기동'), color: 'border-[#c8aa6e]/40 bg-black/30 text-[#c8aa6e]' },
                  ].map((item) => (
                    <div key={item.badge} className={`p-2 rounded-lg border flex flex-col justify-between ${item.color}`}>
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-bold">{item.label}</span>
                        <span className="font-mono font-black text-amber-300 text-sm">{item.score}{tr('점')}</span>
                      </div>
                      <span className="text-[10px] text-stone-400">{item.desc}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 섹션 3: 12종 포커 피버 시너지 족보 전체 목록 */}
              <div>
                <div className="flex items-center justify-between mb-3 border-b border-stone-800 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🃏</span>
                    <span className="font-bold text-white text-base">{tr('차원 피버 12대 전술 족보 (Synergy Rankings)')}</span>
                  </div>
                  <span className="text-xs text-stone-400">{tr('위계 순위 높은 순 정렬')}</span>
                </div>

                <div className="space-y-2.5">
                  {ALL_FEVER_SYNERGIES_CODEX.map((synergy, idx) => {
                    const affinityMeta = FEVER_AFFINITY_META[synergy.affinity];
                    return (
                      <div
                        key={synergy.id}
                        className="p-3 rounded-xl bg-stone-900/70 border border-stone-800 hover:border-amber-500/50 transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start sm:items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-black/60 border border-stone-700 flex flex-col items-center justify-center shrink-0">
                            <span className="text-[10px] text-stone-400 font-mono">RANK</span>
                            <span className="text-xs font-black text-amber-400 font-mono">#{idx + 1}</span>
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-stone-100 text-sm">{tr(synergy.name)}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-stone-300 font-mono">
                                {tr(synergy.handRankLabel)}
                              </span>
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded border font-semibold flex items-center gap-1"
                                style={{
                                  backgroundColor: `${affinityMeta.color}1a`,
                                  borderColor: `${affinityMeta.color}66`,
                                  color: affinityMeta.color
                                }}
                              >
                                {affinityMeta.icon} {tr(affinityMeta.label)}
                              </span>
                            </div>
                            <div className="text-xs text-stone-400 mt-0.5">
                              {tr(synergy.summary)}
                            </div>
                          </div>
                        </div>

                        <div className="sm:text-right shrink-0 bg-black/40 px-3 py-1.5 rounded-lg border border-stone-800/80 w-full sm:w-auto">
                          <div className="text-[10px] text-stone-500 font-semibold">{tr('필요 배지 조건')}</div>
                          <div className="text-xs text-amber-300/95 font-mono">{tr(synergy.requiredBadges)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 모달 푸터 */}
            <div className="px-6 py-3 bg-[#11131c] border-t border-stone-800 flex justify-end">
              <ActionButton
                label={tr('확인 (닫기)')}
                variant="secondary"
                className="px-6 py-1.5 text-xs font-bold"
                onClick={() => setIsCodexModalOpen(false)}
              />
            </div>
          </div>
        </div>
      )}

      {/* 🎖️ 명예 암시장 장비 구매 / 상자 개봉 획득 커스텀 모달 */}
      {acquiredEquipModal && (
        <Modal
          open={!!acquiredEquipModal}
          onClose={() => setAcquiredEquipModal(null)}
          zIndex="z-[100]"
          maxWidth="max-w-[95vw] sm:max-w-[480px]"
          title={
            <div className="flex items-center gap-2">
              <span className="text-base">{acquiredEquipModal.isBox ? '📦' : '🎖️'}</span>
              <span className="font-bold text-sm text-[#ffd54f]">
                {acquiredEquipModal.isBox ? '상자 개봉 무구 획득 확인' : '명예 암시장 무구 구매 확인'}
              </span>
            </div>
          }
          footer={
            <div className="w-full flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#38ef7d] flex items-center gap-1 font-medium">
                <span>🏰</span>
                <span>영지 로그 및 장비함 등록 완료</span>
              </span>
              <ActionButton
                label="확인 완료"
                variant="primary"
                className="px-5 py-1.5 text-xs font-bold shadow-md shadow-[#c8aa6e33]"
                onClick={() => setAcquiredEquipModal(null)}
              />
            </div>
          }
        >
          {(() => {
            const eq = acquiredEquipModal.item;
            const rarityColor = getRarityColor(eq.rarity);
            const rarityKo = getRarityLabel(eq.rarity);
            const slotName = eq.slot === 'weapon' ? '무기' : eq.slot === 'armor' ? '방어구' : '장신구';
            const slotEmoji = eq.slot === 'weapon' ? '⚔️' : eq.slot === 'armor' ? '🛡️' : '💍';

            return (
              <div className="flex flex-col gap-3 py-1 animate-fade-in text-stone-200">
                {/* 획득 출처 안내 */}
                <div className="text-center px-3 py-2 rounded-xl bg-[#141b2b] border border-[#23334d]">
                  <div className="text-xs text-[#8b9bb4]">
                    {acquiredEquipModal.isBox ? (
                      <>
                        [<strong className="text-[#ffd54f]">{acquiredEquipModal.sourceName}</strong>] 개봉 결과
                      </>
                    ) : (
                      <>
                        명예 암시장 [<strong className="text-[#c8aa6e]">{acquiredEquipModal.sourceName}</strong>] 구매 완료
                      </>
                    )}
                  </div>
                  <div className="text-[13px] font-bold text-white mt-0.5">
                    {acquiredEquipModal.isBox
                      ? '차원의 상자 속에서 미지의 무구가 출현했습니다!'
                      : '차원 투사의 무구가 성채 장비함으로 인도되었습니다.'}
                  </div>
                </div>

                {/* 메인 장비 카드 */}
                <div
                  className="relative p-4 rounded-2xl border flex flex-col gap-3 bg-gradient-to-b from-[#151c2e] via-[#0f1422] to-[#0a0d17] shadow-xl overflow-hidden"
                  style={getRarityBorderStyle(eq.rarity)}
                >
                  {/* 상단 뱃지 라인 */}
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-[#1e293b] text-[#cbd5e1] border border-[#334155] font-semibold flex items-center gap-1">
                      <span>{slotEmoji}</span>
                      <span>{slotName}</span>
                    </span>
                    <span
                      className="text-[10.5px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider"
                      style={{
                        color: rarityColor,
                        backgroundColor: `${rarityColor}20`,
                        border: `1px solid ${rarityColor}60`,
                      }}
                    >
                      ★ {rarityKo} ({eq.rarity.toUpperCase()})
                    </span>
                  </div>

                  {/* 장비 아이콘 및 명칭 */}
                  <div className="flex items-center gap-3.5">
                    <div
                      className="w-16 h-16 rounded-xl border-2 flex items-center justify-center shrink-0 shadow-lg relative bg-[#0b0e17]"
                      style={{ borderColor: rarityColor, boxShadow: `0 0 16px ${rarityColor}44` }}
                    >
                      <GameIcon
                        name={eq.templateId || getEquipmentTemplateId(eq) || eq.id || eq.baseName || 'item_chest'}
                        icon={eq.icon || slotEmoji}
                        size={40}
                      />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1">
                      <div
                        className="text-base sm:text-lg font-black leading-tight break-words drop-shadow-sm"
                        style={{ color: rarityColor }}
                      >
                        {eq.name}
                      </div>
                      <div className="text-[11px] text-[#8b9bb4] mt-0.5">
                        기본형: {eq.baseName || eq.name}
                        {eq.level > 0 && <span className="ml-1 text-[#ffd54f] font-bold">+{eq.level}</span>}
                      </div>
                    </div>
                  </div>

                  {/* 접두 / 접미 인챈트 정보 */}
                  {(eq.prefix || eq.suffix) && (
                    <div className="flex flex-col gap-1 p-2 rounded-lg bg-[#0b0f1a]/80 border border-[#1f2b42] text-[11px]">
                      {eq.prefix && (
                        <div className="flex items-center gap-1.5 text-[#64b5f6]">
                          <span className="px-1.5 py-0.2 rounded bg-[#1e3a8a33] border border-[#1e3a8a66] font-bold text-[9.5px]">접두어</span>
                          <span className="font-bold">{eq.prefix.name}</span>
                          <span className="text-[#93c5fd] font-mono text-[10px]">
                            {eq.prefix.description || Object.entries(eq.prefix.stats || {}).map(([k, v]) => `${k.toUpperCase()} +${v}`).join(', ')}
                          </span>
                        </div>
                      )}
                      {eq.suffix && (
                        <div className="flex items-center gap-1.5 text-[#ce93d8]">
                          <span className="px-1.5 py-0.2 rounded bg-[#581c8733] border border-[#581c8766] font-bold text-[9.5px]">접미어</span>
                          <span className="font-bold">{eq.suffix.name}</span>
                          <span className="text-[#e9d5ff] font-mono text-[10px]">
                            {eq.suffix.description || Object.entries(eq.suffix.stats || {}).map(([k, v]) => `${k.toUpperCase()} +${v}`).join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 세부 능력치 그리드 */}
                  {eq.stats && Object.keys(eq.stats).length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1 border-t border-[#1f2738]/80">
                      {eq.stats.atk !== undefined && eq.stats.atk > 0 && (
                        <div className="flex items-center justify-between px-2 py-1 rounded bg-[#182030] text-[11px]">
                          <span className="text-[#8b9bb4]">공격력</span>
                          <span className="font-bold text-[#ff7043] font-mono">+{eq.stats.atk}</span>
                        </div>
                      )}
                      {eq.stats.def !== undefined && eq.stats.def > 0 && (
                        <div className="flex items-center justify-between px-2 py-1 rounded bg-[#182030] text-[11px]">
                          <span className="text-[#8b9bb4]">방어력</span>
                          <span className="font-bold text-[#42a5f5] font-mono">+{eq.stats.def}</span>
                        </div>
                      )}
                      {eq.stats.hp !== undefined && eq.stats.hp > 0 && (
                        <div className="flex items-center justify-between px-2 py-1 rounded bg-[#182030] text-[11px]">
                          <span className="text-[#8b9bb4]">최대 HP</span>
                          <span className="font-bold text-[#66bb6a] font-mono">+{eq.stats.hp}</span>
                        </div>
                      )}
                      {eq.stats.mp !== undefined && eq.stats.mp > 0 && (
                        <div className="flex items-center justify-between px-2 py-1 rounded bg-[#182030] text-[11px]">
                          <span className="text-[#8b9bb4]">최대 MP</span>
                          <span className="font-bold text-[#26c6da] font-mono">+{eq.stats.mp}</span>
                        </div>
                      )}
                      {eq.stats.spd !== undefined && eq.stats.spd > 0 && (
                        <div className="flex items-center justify-between px-2 py-1 rounded bg-[#182030] text-[11px]">
                          <span className="text-[#8b9bb4]">행동 속도</span>
                          <span className="font-bold text-[#ffd54f] font-mono">+{eq.stats.spd}</span>
                        </div>
                      )}
                      {eq.stats.luck !== undefined && eq.stats.luck > 0 && (
                        <div className="flex items-center justify-between px-2 py-1 rounded bg-[#182030] text-[11px]">
                          <span className="text-[#8b9bb4]">행운(치명타)</span>
                          <span className="font-bold text-[#ab47bc] font-mono">+{eq.stats.luck}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 장비 설명 (플레이버 텍스트) */}
                  {eq.description && (
                    <div className="text-[10.5px] text-[#94a3b8] italic leading-relaxed pt-1 border-t border-[#1f2738]/60">
                      "{eq.description}"
                    </div>
                  )}
                </div>

                {/* 하단 시스템 통보 팁 */}
                <div className="text-[10px] text-[#8b9bb4] flex items-center justify-between px-1">
                  <span>※ 방주 성채로 귀환 시 즉시 착용 및 강화/인챈트 가능</span>
                  <span className="text-[#38ef7d]">기록됨 ✓</span>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {!isDrawer && standaloneGuideKey && FACILITY_ADVISOR_GUIDES[standaloneGuideKey] && (
        <TutorialGuideOverlay
          currentStepId={FACILITY_ADVISOR_GUIDES[standaloneGuideKey].id}
          customStep={FACILITY_ADVISOR_GUIDES[standaloneGuideKey]}
          isFacilityGuide={true}
          isOpen={true}
          onAdvanceStep={handleDismissStandaloneGuide}
          onSkipTutorial={handleDismissStandaloneGuide}
        />
      )}

    </div>
  );
};
