import React, { useState, useEffect, useCallback } from 'react';
import { useGameManager } from '../hooks/useGameManager';
import {
  InvasionTarget,
  ResourceType,
  InvasionDefenseLog,
  TacticalTowerBranch,
  TacticalTowerState,
  GameResources,
} from '../types/game';
import { CHARACTER_CLASSES } from '../data/classes';
import { SoundManager } from '../managers/SoundManager';
import { InvasionBattleScreen } from './InvasionBattleScreen';
import { gameDialog } from '../services/DialogService';
import { useI18n } from '../hooks/useI18n';
import { GoogleAdService } from '../services/GoogleAdService';
import { formatDuration } from '../utils/timeUtils';
import { CustomAssetService } from '../services/CustomAssetService';
import {
  evaluateTowerSynergies,
  BRANCH_MASTERY_DEFS,
  CROSS_SYNERGY_DEFS,
  BARRIER_MODULES,
  LEFT_TURRET_MODES,
  RIGHT_TURRET_MODES,
} from '../data/invasionSystems';

type InvasionTab = 'scout' | 'defense' | 'tower';

interface TechDefinition {
  branch: TacticalTowerBranch;
  branchName: string;
  branchIcon: string;
  accentColor: string;
  tier: 1 | 2 | 3;
  name: string;
  icon: string;
  desc: string;
  effectText: (lv: number) => string;
  nextEffectText: (lv: number) => string;
}

const TECH_DEFINITIONS: TechDefinition[] = [
  // ⚔️ 공격 전술 (좌측 화력 포탑 특화: 공업, 화상, 중독)
  {
    branch: 'attack',
    branchName: '공격 전술',
    branchIcon: '⚔️',
    accentColor: '#ff416c',
    tier: 1,
    name: '고출력 화력 증폭 (공업)',
    icon: '💥',
    desc: '좌측 화력 포탑의 공격 코어를 증폭하여 포탑 기본 공격력 및 포격 위력을 대폭 향상시킵니다.',
    effectText: (lv) => `좌측 포탑 화력 +${lv * 18}% (포탑 기본 ATK +${lv * 24})`,
    nextEffectText: (lv) => `좌측 포탑 화력 +${(lv + 1) * 18}% (포탑 기본 ATK +${(lv + 1) * 24})`,
  },
  {
    branch: 'attack',
    branchName: '공격 전술',
    branchIcon: '⚔️',
    accentColor: '#ff416c',
    tier: 2,
    name: '작열 고열탄 (화상)',
    icon: '🔥',
    desc: '좌측 화력 포탑 포격 시 대상에게 작열 화상(Burn)을 부여합니다. 대상의 방어력이 60% 분쇄되고 매 턴 대상 최대 HP 10%의 화염 지속 피해를 입힙니다.',
    effectText: (lv) => `포격 시 ${Math.min(100, lv * 22)}% 확률로 2턴간 화상 부여 (방어력 -60%, 턴당 최대 HP 10% 화염 피해)`,
    nextEffectText: (lv) => `포격 시 ${Math.min(100, (lv + 1) * 22)}% 확률로 2턴간 화상 부여 (방어력 -60%, 턴당 최대 HP 10% 화염 피해)`,
  },
  {
    branch: 'attack',
    branchName: '공격 전술',
    branchIcon: '⚔️',
    accentColor: '#ff416c',
    tier: 3,
    name: '맹독 부식탄 (중독)',
    icon: '🧪',
    desc: '좌측 화력 포탑 탄두에 치명적인 신경 맹독을 코팅하여 대상에게 맹독(Poison)을 부여합니다. 매 턴 대상 최대 HP 18%의 치명적 맹독 피해를 입힙니다.',
    effectText: (lv) => `포격 시 ${Math.min(100, lv * 24)}% 확률로 3턴간 맹독 부여 (턴당 대상 최대 HP 18% 치명적 독 피해)`,
    nextEffectText: (lv) => `포격 시 ${Math.min(100, (lv + 1) * 24)}% 확률로 3턴간 맹독 부여 (턴당 대상 최대 HP 18% 치명적 독 피해)`,
  },
  // 🛡️ 방어 전술 (우측 전술 지원 포탑 특화: 성벽 회복, 기절, 결빙)
  {
    branch: 'defense',
    branchName: '방어 전술',
    branchIcon: '🛡️',
    accentColor: '#c8aa6e',
    tier: 1,
    name: '나노 결계 복원 (성벽 회복)',
    icon: '💚',
    desc: '우측 전술 포탑의 나노 복구 장치를 증폭하여 차원 보호막 및 포탑의 회복량을 대폭 향상시키고 매 턴 재생합니다.',
    effectText: (lv) => `성벽 및 포탑 수복량 +${lv * 24}% (매 턴 차원 보호막 기본 재생 +${lv * 180} HP)`,
    nextEffectText: (lv) => `성벽 및 포탑 수복량 +${(lv + 1) * 24}% (매 턴 차원 보호막 기본 재생 +${(lv + 1) * 180} HP)`,
  },
  {
    branch: 'defense',
    branchName: '방어 전술',
    branchIcon: '🛡️',
    accentColor: '#c8aa6e',
    tier: 2,
    name: '충격 전자기파 (기절)',
    icon: '⚡',
    desc: '우측 전술 포탑이 위상 간섭 방출 시 침입자를 1턴간 완전히 행동 불가로 만드는 기절(Stun) 상태이상을 유발합니다.',
    effectText: (lv) => `전술 지원 발동 시 ${Math.min(100, lv * 20)}% 확률로 침입자 1인 기절 (1턴간 행동 불가)`,
    nextEffectText: (lv) => `전술 지원 발동 시 ${Math.min(100, (lv + 1) * 20)}% 확률로 침입자 1인 기절 (1턴간 행동 불가)`,
  },
  {
    branch: 'defense',
    branchName: '방어 전술',
    branchIcon: '🛡️',
    accentColor: '#c8aa6e',
    tier: 3,
    name: '극저온 동결 역장 (결빙)',
    icon: '❄️',
    desc: '우측 전술 포탑이 절대영도 냉각 펄스를 투사하여 침입자들을 냉각(Freeze) 상태이상에 빠뜨려 행동 불가 및 턴당 5% 동상 피해를 입힙니다. (방어력 +40%)',
    effectText: (lv) => `전술 지원 시 ${Math.min(100, lv * 20)}% 확률로 냉각 부여 (행동 불가, 방어력 +40%, 턴당 최대 HP 5% 동상 피해)`,
    nextEffectText: (lv) => `전술 지원 시 ${Math.min(100, (lv + 1) * 20)}% 확률로 냉각 부여 (행동 불가, 방어력 +40%, 턴당 최대 HP 5% 동상 피해)`,
  },
  // ⚡ 유틸 전술 (속도 % 감소, 마나 소모량 % 증가, 행운 % 감소)
  {
    branch: 'utility',
    branchName: '유틸 전술',
    branchIcon: '⚡',
    accentColor: '#ffd54f',
    tier: 1,
    name: '중력 감속 왜곡장 (속도 감소)',
    icon: '⏳',
    desc: '전장 전체에 차원 중력 왜곡장을 형성하여 침입자(적군) 전체의 속도(SPD)를 비율(%)로 지속 감속시킵니다.',
    effectText: (lv) => `침입자 전원 속도(SPD) -${lv * 6}% 감소`,
    nextEffectText: (lv) => `침입자 전원 속도(SPD) -${(lv + 1) * 6}% 감소`,
  },
  {
    branch: 'utility',
    branchName: '유틸 전술',
    branchIcon: '⚡',
    accentColor: '#ffd54f',
    tier: 2,
    name: '에테르 교란 균열 (마나 증가)',
    icon: '🔮',
    desc: '차원의 에테르 흐름을 교란하여 침입자가 스킬을 발동할 때 소모되는 마나(MP)를 비율(%)로 추가 증가시킵니다.',
    effectText: (lv) => `침입자 스킬 MP 소모량 +${lv * 19}% 증가`,
    nextEffectText: (lv) => `침입자 스킬 MP 소모량 +${(lv + 1) * 19}% 증가`,
  },
  {
    branch: 'utility',
    branchName: '유틸 전술',
    branchIcon: '⚡',
    accentColor: '#ffd54f',
    tier: 3,
    name: '불운의 위상 저주 (행운 감소)',
    icon: '🌫️',
    desc: '침입자 부대를 에워싸는 위상 저주를 투사하여 침입자 전체의 치명타 및 회피 판정 행운(LUCK)을 비율(%)로 대폭 감소시킵니다.',
    effectText: (lv) => `침입자 전원 행운(LUCK) -${lv * 13}% 감소`,
    nextEffectText: (lv) => `침입자 전원 행운(LUCK) -${(lv + 1) * 13}% 감소`,
  },
];

export const InvasionView: React.FC = () => {
  const { tr, lang } = useI18n();
  const { state, gm } = useGameManager();
  const gateLevel = state.buildings['arenaGate']?.level || 0;
  const isUnlocked = gm.isMasterAccount || gateLevel >= 6;

  const [activeTab, setActiveTab] = useState<InvasionTab>('scout');
  const [targets, setTargets] = useState<InvasionTarget[]>([]);
  const [isLoadingTargets, setIsLoadingTargets] = useState(false);

  // ── 🎯 상대 상세 정찰 모달 상태 & 위상 은폐 스캔 기록 ──
  const [inspectTarget, setInspectTarget] = useState<InvasionTarget | null>(null);
  const [scannedTargetIds, setScannedTargetIds] = useState<string[]>([]);

  // ── 🗼 전술 타워 테크 상세 연구 모달 상태 ──
  const [selectedTech, setSelectedTech] = useState<TechDefinition | null>(null);

  // ── ⚔️ 진행 중인 침공 전장 상태 ──
  const [activeBattleTarget, setActiveBattleTarget] = useState<InvasionTarget | null>(null);

  // 타워 상태 갱신 트리거
  const [towerVersion, setTowerVersion] = useState(0);

  // 🛡️ 차원 왜곡 평화 보호막 실시간 카운트다운 타이머 & 광고 로딩 상태
  const [, setTimerTick] = useState(0);
  const [isAdLoading, setIsAdLoading] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimerTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const remainingShieldSec = gm.getPeaceShieldRemainingSeconds();
  const isPeaceShieldActive = gm.isPeaceShieldActive();

  const formatShieldDuration = (sec: number) => {
    return formatDuration(sec, lang, true);
  };

  const handleTogglePeaceShield = () => {
    const res = gm.togglePeaceShield();
    if (!res.success) {
      SoundManager.getInstance().play('debuff');
      gameDialog.alert({
        title: tr('🛡️ 차원 왜곡 평화 보호막'),
        message: tr(res.message),
        icon: '⚠️',
      });
    } else {
      SoundManager.getInstance().play(res.active ? 'shield' : 'click');
    }
  };

  const handleAddShieldWithAd = async () => {
    if (isAdLoading) return;
    setIsAdLoading(true);
    try {
      const res = await GoogleAdService.getInstance().showRewardedAd({
        placement: 'invasion',
        title: tr('차원 왜곡 평화 보호막 충전'),
        description: tr('후원사 영상을 시청하고 평화 보호막 시간 6시간(21,600초)을 충전합니다.'),
        rewardText: tr('평화 보호막 +6시간 충전'),
      });
      if (res.rewarded) {
        gm.addPeaceShieldWithAd();
        SoundManager.getInstance().play('reward');
      }
    } finally {
      setIsAdLoading(false);
    }
  };

  // 타겟 목록 로드
  const loadTargets = useCallback(async () => {
    setIsLoadingTargets(true);
    try {
      setTargets(await gm.getInvasionTargets());
    } finally {
      setIsLoadingTargets(false);
    }
  }, [gm]);

  useEffect(() => {
    if (isUnlocked) {
      loadTargets();
    }
  }, [isUnlocked, loadTargets]);

  useEffect(() => {
    gm.emit('phaserSceneChange', 'invasion');
    return () => {
      gm.emit('phaserSceneChange', 'arena');
    };
  }, [gm]);

  // ── ⚔️ 침공 시작 핸들러 ──────────────────────────────────────────────
  const handleStartInvasion = (target: InvasionTarget) => {
    if (gm.isPeaceShieldActive()) {
      SoundManager.getInstance().play('debuff');
      gameDialog.alert({
        title: tr('🛡️ 차원 왜곡 평화 보호막 가동 중'),
        message: tr('차원 왜곡 평화 보호막이 켜져 있는 동안에는 다른 영지를 공격할 수 없습니다.\n보호막을 해제한 후 공격해 주세요.'),
        icon: '⚠️',
      });
      return;
    }
    const squadCheck = gm.isDimensionalSquadReady();
    if (!squadCheck.isReady) {
      SoundManager.getInstance().play('debuff');
      gameDialog.alert({
        title: tr('⚔️ 차원 공성 부대 편성 필요'),
        message: tr(squadCheck.reason || '차원 영지 침공은 3인 결사대 + 1인 오퍼레이터가 모두 편성되어야 진행할 수 있습니다.'),
        icon: '⚠️',
      });
      return;
    }
    setInspectTarget(null);
    setActiveBattleTarget(target);
  };

  // ── 🗼 방어 전술 타워 업그레이드 실행 ──────────────────────────────────
  const handleUpgradeTower = (branch: TacticalTowerBranch, tier: 1 | 2 | 3) => {
    const res = gm.upgradeTacticalTower(branch, tier);
    if (!res.success) {
      alert(tr(res.message));
      return;
    }
    SoundManager.getInstance().play('build');
    setTowerVersion((v) => v + 1);
  };

  // ── 🔒 차원 게이트 Lv.6 미만 잠금 안내 화면 ──
  if (!isUnlocked) {
    return (
      <div className="flex flex-col items-center justify-center p-8 bg-[#0a0f1d] border border-[#1b253b] rounded-2xl text-center gap-4 animate-fade-in my-2">
        <div className="text-5xl p-4 bg-[#ff416c15] border border-[#ff416c33] rounded-3xl text-[#ff416c] animate-pulse">
          🏰
        </div>
        <div>
          <h3 className="text-lg font-black text-white flex items-center justify-center gap-2">
            <span>{tr('차원 영지 침공 & 자원 약탈')}</span>
            <span className="text-xs px-2 py-0.5 rounded font-mono bg-[#ff416c22] text-[#ff416c] border border-[#ff416c44]">
              {tr('Gate Lv.6 필요')}
            </span>
          </h3>
          <p className="text-xs text-[#8b9bb4] max-w-md mt-1.5 leading-relaxed">
            {tr('차원 앵커 게이트를')} <span className="text-[#ffd54f] font-bold">{tr('6레벨')}</span> {tr('이상으로 증축하면, 3인 결사대 + 1인 오퍼레이터 차원 공성 부대를 결성하여 다른 사령관의 영지를 침공하고 차원 보호막을 돌파하여 영지 자원의')} <span className="text-[#ff416c] font-bold">{tr('30%를 약탈')}</span>{tr('하는 엔드 전략 컨텐츠가 영구 해금됩니다.')}
          </p>
        </div>
        <div className="text-xs text-[#546e7a] font-mono bg-[#060911] px-4 py-2 rounded-xl border border-[#151f33]">
          {tr('현재 차원 게이트 레벨:')} <span className="text-[#c8aa6e] font-bold">Lv.{gateLevel}</span> / 6
        </div>
      </div>
    );
  }

  // ── ⚔️ 활성화된 5v5 전투 화면 ──
  if (activeBattleTarget) {
    return (
      <InvasionBattleScreen
        target={activeBattleTarget}
        onFinish={(isWin) => {
          setActiveBattleTarget(null);
          if (isWin) {
            loadTargets();
          }
        }}
        onRetreat={() => {
          setActiveBattleTarget(null);
        }}
      />
    );
  }

  const peaceShieldUntil = state.invasionState?.peaceShieldUntil || 0;
  const isShieldActive = peaceShieldUntil > Date.now();
  const shieldMinutesLeft = isShieldActive ? Math.ceil((peaceShieldUntil - Date.now()) / 60000) : 0;
  const tacticalTower: TacticalTowerState = gm.getTacticalTower();

  // 심연 연구 재료 보유량
  const curGold = state.resources.gold || 0;
  const curEther = state.resources.ether || 0;
  const curCrystal = state.resources.crystal || 0;
  const curVoidShard = state.resources.void_shard || 0;

  return (
    <div className="flex flex-col gap-3 animate-fade-in pb-12">
      {/* ── 상단 헤더 바 (간소화) ── */}
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#121b30] via-[#0d1424] to-[#181126] border border-[#223252] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-3">
          <span className="text-3xl p-2 rounded-xl bg-[#ff416c22] border border-[#ff416c44] text-[#ff416c]">
            🏰
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-extrabold text-white">{tr('차원 영지 침공')}</h2>
            </div>
            <p className="text-[11px] text-[#8b9bb4] mt-0.5">
              {tr('상대 영지를 정찰하여 자원 30%를 약탈하고, 방어 전술 타워를 연구하여 내 영지를 결속하세요.')}
            </p>
          </div>
        </div>

        {/* 내 영지 평화 보호막 현황 및 토글/충전 */}
        <div className="flex items-center gap-2 self-end sm:self-center">
          <div
            className={`px-3 py-1.5 rounded-xl border flex items-center gap-2.5 text-xs transition-all ${
              isPeaceShieldActive
                ? 'bg-[#c8aa6e18] border-[#c8aa6e66] text-[#c8aa6e] shadow-md shadow-[#c8aa6e15]'
                : remainingShieldSec > 0
                ? 'bg-[#101728] border-[#22324f] text-[#8b9bb4]'
                : 'bg-[#1c1218] border-[#3f1f28] text-[#ff8a80]'
            }`}
          >
            <span className={isPeaceShieldActive ? 'animate-pulse text-base' : 'text-base'}>🛡️</span>
            <div>
              <div className="text-[9px] flex items-center gap-1.5 font-bold">
                <span className={isPeaceShieldActive ? 'text-[#ffd54f]' : 'text-[#8b9bb4]'}>
                  {tr('차원 왜곡 평화 보호막')}
                </span>
                <span
                  className={`text-[8.5px] px-1.5 py-0.2 rounded font-mono font-bold ${
                    isPeaceShieldActive
                      ? 'bg-[#38ef7d22] text-[#38ef7d] border border-[#38ef7d44]'
                      : 'bg-[#8b9bb422] text-[#8b9bb4] border border-[#8b9bb444]'
                  }`}
                >
                  {isPeaceShieldActive ? tr('ON (가동 중)') : tr('OFF (정지)')}
                </span>
              </div>
              <div className="font-bold font-mono text-xs flex items-center gap-2 mt-0.5">
                <span className={isPeaceShieldActive ? 'text-[#38ef7d]' : 'text-white'}>
                  {formatShieldDuration(remainingShieldSec)}
                </span>
                {isPeaceShieldActive && (
                  <span className="text-[9px] text-[#ff8a80] font-normal">
                    ({tr('적 영지 침공 불가')})
                  </span>
                )}
              </div>
            </div>
            {/* 켜기/끄기 또는 광고 충전 버튼 */}
            {remainingShieldSec > 0 ? (
              <button
                className={`btn text-xs px-2.5 py-1 font-bold ml-1 rounded-lg transition-all ${
                  isPeaceShieldActive
                    ? 'btn-ghost border border-[#ef535066] text-[#ef5350] hover:bg-[#ef535015]'
                    : 'btn-primary bg-[#c8aa6e] hover:bg-[#dfc082] text-black font-extrabold'
                }`}
                onClick={handleTogglePeaceShield}
              >
                {isPeaceShieldActive ? tr('보호막 끄기') : tr('보호막 켜기')}
              </button>
            ) : (
              <button
                className="btn btn-primary text-xs px-2.5 py-1 font-bold ml-1 rounded-lg bg-gradient-to-r from-[#00b4db] to-[#0083b0] text-white border border-[#00e5ff66] animate-pulse flex items-center gap-1"
                onClick={handleAddShieldWithAd}
                disabled={isAdLoading}
              >
                <span>📺</span>
                <span>{isAdLoading ? tr('...') : tr('광고 +6시간')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── 탭 네비게이션 (이모지 제거, 방어기록 표기) ── */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {[
          { key: 'scout', label: tr('영지 정찰') },
          { key: 'defense', label: tr('방어기록') },
          { key: 'tower', label: tr('방어 전술 타워') },
        ].map((tab) => (
          <button
            key={tab.key}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
              activeTab === tab.key
                ? 'bg-[#ff416c] text-white shadow-lg shadow-[#ff416c33]'
                : 'bg-[#101728] border border-[#1f2d48] text-[#8b9bb4] hover:text-white hover:bg-[#18233c]'
            }`}
            onClick={() => setActiveTab(tab.key as InvasionTab)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ════════ 1. 🏰 상대 영지 정찰 (한 줄 반응형 가로 리스트) ════════ */}
      {activeTab === 'scout' && (
        <div className="flex flex-col gap-2 animate-fade-in">
          {/* 평화 보호막 가동 중 알림 배너 */}
          {isPeaceShieldActive && (
            <div className="p-3 rounded-xl bg-[#ff980015] border border-[#ff980044] text-xs text-[#ffd54f] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-base">🛡️</span>
                <span>
                  <strong>{tr('차원 왜곡 평화 보호막 가동 중')}:</strong>{' '}
                  {tr('보호막이 켜져 있는 동안에는 다른 영지를 공격할 수 없습니다. 침공하려면 보호막을 해제하세요.')}
                </span>
              </div>
              <button
                className="btn btn-ghost text-xs px-3 py-1 border border-[#ff980088] text-[#ffd54f] hover:bg-[#ff980022] font-bold shrink-0 self-end sm:self-center"
                onClick={handleTogglePeaceShield}
              >
                {tr('보호막 해제하고 침공하기')}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between bg-[#0b101c] p-2.5 rounded-xl border border-[#1b263b] text-xs text-[#8b9bb4]">
            <span>{tr('🎯 정찰할 사령관을 선택하여 부대 편성을 확인하고 목표 자원(30%)을 약탈하세요.')}</span>
            <button
              className="btn btn-ghost text-xs px-3 py-1 border border-[#233554] text-[#c8aa6e]"
              disabled={isLoadingTargets}
              onClick={loadTargets}
            >
              {isLoadingTargets ? tr('정찰 중...') : tr('🔄 새로고침')}
            </button>
          </div>

          {/* 한 줄 가로길이 반응형 리스트 */}
          <div className="flex flex-col gap-1.5 w-full">
            {targets.map((t) => (
              <div
                key={t.id}
                onClick={() => {
                  setInspectTarget(t);
                }}
                className="w-full p-2.5 sm:p-3 rounded-xl bg-[#0e1016] border border-[#1f2d48] hover:border-[#c8aa6e] cursor-pointer transition-all flex items-center justify-between shadow hover:shadow-[#c8aa6e]/20 group"
              >
                {/* 좌측: 아바타 + 사령관 닉네임 + 영지명 + 게이트 레벨 */}
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className="text-xl sm:text-2xl p-1.5 sm:p-2 rounded-xl bg-[#141d30] border border-[#233454] shrink-0 group-hover:border-[#c8aa6e66] transition-colors">
                    {t.avatarIcon || '🏰'}
                  </div>
                  <div className="min-w-0 truncate">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs sm:text-sm text-white group-hover:text-[#c8aa6e] transition-colors truncate notranslate" translate="no" data-no-translate="true">
                        {t.ownerNickname}
                      </span>
                      {t.isBot ? (
                        <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-[#ff704322] text-[#ff7043] border border-[#ff704344] font-mono shrink-0">
                          {tr('🤖 BOT')}
                        </span>
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-[#c8aa6e22] text-[#c8aa6e] border border-[#c8aa6e44] font-mono shrink-0">
                          {tr('🌐 지휘관')}
                        </span>
                      )}
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#ff416c22] text-[#ff416c] border border-[#ff416c44] shrink-0">
                        Lv.{t.gateLevel}
                      </span>
                      {t.defenseConcept && (
                        <span className="text-[9.5px] px-1.5 py-0.2 rounded font-bold bg-[#ffd54f18] text-[#ffd54f] border border-[#ffd54f44] shrink-0">
                          {tr(t.defenseConcept)}
                        </span>
                      )}
                      {t.guildName && (
                        <span className="text-[10px] text-[#8b9bb4] hidden md:inline truncate">
                          ({tr(t.guildName)})
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#8b9bb4] truncate mt-0.5">
                      {tr('영지:')} <span className="text-[#cfd8e8]">{tr(t.name)}</span>
                    </div>
                  </div>
                </div>

                {/* 우측: 방어 전투력 + 보호막/침공상태 + 화살표 */}
                <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
                  <div className="text-right">
                    <div className="text-[9px] sm:text-[10px] text-[#8b9bb4]">{tr('방어 전투력')}</div>
                    <div className="text-xs sm:text-sm font-black text-[#ffd54f] font-mono">
                      ⚡ {t.defensePower.toLocaleString()}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {t.isShielded ? (
                      <span className="text-[9px] sm:text-[10px] px-2 py-0.5 rounded bg-[#c8aa6e22] text-[#c8aa6e] border border-[#c8aa6e44]">
                        {tr('🛡️ 보호막')}
                      </span>
                    ) : (
                      <span className="text-[9px] sm:text-[10px] px-2 py-0.5 rounded bg-[#38ef7d22] text-[#38ef7d] border border-[#38ef7d44]">
                        {tr('침공 가능')}
                      </span>
                    )}
                    <span className="text-[9px] sm:text-[10px] text-[#607d8b] group-hover:text-[#c8aa6e] flex items-center gap-0.5">
                      {tr('상세 정찰 ➔')}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ════════ 2. 📜 방어 기록 & 복수전 탭 ════════ */}
      {activeTab === 'defense' && (
        <div className="flex flex-col gap-3 animate-fade-in">
          {/* 차원 왜곡 평화 보호막 제어 패널 */}
          <div className="p-4 rounded-xl bg-gradient-to-r from-[#0d1527] to-[#121c33] border border-[#223554] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs shadow-md">
            <div className="flex-1">
              <div className="font-bold text-white flex items-center gap-2 text-sm">
                <span className={isPeaceShieldActive ? 'text-lg animate-pulse' : 'text-lg'}>🛡️</span>
                <span className="text-[#ffd54f]">{tr('차원 왜곡 평화 보호막')}</span>
                <span
                  className={`text-[9.5px] px-2 py-0.5 rounded font-mono font-bold ${
                    isPeaceShieldActive
                      ? 'bg-[#38ef7d22] text-[#38ef7d] border border-[#38ef7d44]'
                      : 'bg-[#8b9bb422] text-[#8b9bb4] border border-[#8b9bb444]'
                  }`}
                >
                  {isPeaceShieldActive ? tr('가동 중 (피침공 면역 / 공격 불가)') : tr('대기 중 (침공 가능 / 시간 보존)')}
                </span>
              </div>
              <p className="text-[11px] text-[#8b9bb4] mt-1 leading-relaxed">
                {tr('기본 6시간 제공되며, 켜고 끌 때마다 잔여 시간이 차감되거나 보존됩니다. 보호막이 켜져 있는 동안에는 다른 영지를 공격할 수 없으며, 6시간이 모두 소모되면 광고를 1회 볼 때마다 6시간이 추가 충전됩니다.')}
              </p>
              <div className="mt-2 flex items-center gap-2 font-mono text-xs">
                <span className="text-[#8b9bb4]">{tr('잔여 보호 시간')}:</span>
                <span className={`font-bold ${isPeaceShieldActive ? 'text-[#38ef7d]' : remainingShieldSec > 0 ? 'text-[#ffd54f]' : 'text-[#ef5350]'}`}>
                  {formatShieldDuration(remainingShieldSec)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {remainingShieldSec > 0 ? (
                <button
                  className={`btn text-xs px-4 py-2 font-bold rounded-xl transition-all ${
                    isPeaceShieldActive
                      ? 'btn-ghost border border-[#ef535066] text-[#ef5350] hover:bg-[#ef535015]'
                      : 'btn-primary bg-[#c8aa6e] hover:bg-[#dfc082] text-black font-extrabold shadow-md shadow-[#c8aa6e33]'
                  }`}
                  onClick={handleTogglePeaceShield}
                >
                  {isPeaceShieldActive ? tr('🛡️ 보호막 끄기 (시간 보존)') : tr('🛡️ 보호막 켜기 (영지 보호)')}
                </button>
              ) : null}
              {remainingShieldSec <= 0 && (
                <button
                  className="btn btn-primary text-xs px-4 py-2 font-bold rounded-xl bg-gradient-to-r from-[#00b4db] to-[#0083b0] text-white border border-[#00e5ff66] shadow-md shadow-[#00e5ff22] flex items-center gap-1.5 animate-pulse"
                  onClick={handleAddShieldWithAd}
                  disabled={isAdLoading}
                >
                  <span>📺</span>
                  <span>{isAdLoading ? tr('광고 준비 중...') : tr('광고 시청하고 6시간 충전')}</span>
                </button>
              )}
            </div>
          </div>

          {/* 방어 로그 목록 */}
          <div className="flex flex-col gap-2">
            {state.invasionState?.defenseLogs && state.invasionState.defenseLogs.length > 0 ? (
              state.invasionState.defenseLogs.map((log: InvasionDefenseLog) => (
                <div
                  key={log.id}
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs ${
                    log.isVictory ? 'bg-[#0b1726] border-[#1f3f38]' : 'bg-[#1a0f18] border-[#3f1f28]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl">{log.isVictory ? '🛡️' : '💀'}</span>
                    <div>
                      <div className="font-bold text-white flex items-center gap-1.5">
                        <span className={log.isVictory ? 'text-[#38ef7d]' : 'text-[#ff416c]'}>
                          {log.isVictory ? tr('방어 성공!') : tr('영지 함락 (약탈당함)')}
                        </span>
                        <span className="text-[#8b9bb4] font-normal">{tr(`침공자: ${log.attackerName}`)}</span>
                      </div>
                      <div className="text-[10px] text-[#8b9bb4] mt-0.5">
                        {new Date(log.timestamp).toLocaleString()}
                        {log.plunderedResource && (
                          <span className="text-[#ff416c] font-bold ml-2">
                            {tr(`약탈 손실: -${log.plunderedResource.amount.toLocaleString()} ${log.plunderedResource.name}`)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {log.canRevenge && !log.revenged && (
                    <button
                      className="btn btn-danger text-xs px-3 py-1.5 font-bold flex items-center gap-1 shrink-0 self-end sm:self-center"
                      onClick={() => {
                        const revengeTarget: InvasionTarget = {
                          id: log.attackerUid || `rev_${log.id}`,
                          name: `${log.attackerName}의 침공 영지`,
                          ownerNickname: log.attackerName,
                          gateLevel: 6,
                          bonfireLevel: 7,
                          rating: 1400,
                          defensePower: 25000,
                          defenseSquad: log.targetSquadSnapshot || targets[0]?.defenseSquad || [],
                          estateResources: {
                            gold: 35000,
                            wood: 25000,
                            stone: 18000,
                            iron: 15000,
                            food: 12000,
                            ether: 2500,
                          },
                          isShielded: false,
                        };
                        setInspectTarget(revengeTarget);
                      }}
                    >
                      <span>⚔️</span>
                      <span>{tr('즉시 복수전')}</span>
                    </button>
                  )}
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-xs text-[#546e7a] bg-[#0a0b10] rounded-xl border border-[#172033]">
                {tr('🛡️ 아직 내 영지에 침공한 적 침략자가 없습니다. 평화로운 상태입니다.')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════════ 3. 🗼 방어 전술 타워 탭 (아이콘/이름 미니멀 노드 + 클릭 시 상세 연구 모달) ════════ */}
      {activeTab === 'tower' && (
        <div className="flex flex-col gap-3 animate-fade-in">
          {/* 상단: 심연 연구 재료 보유 바 */}
          <div className="p-3 bg-[#0a101d] rounded-xl border border-[#1b273d] flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 text-xs">
            <div>
              <div className="font-extrabold text-white flex items-center gap-1.5">
                <span>🗼</span>
                <span>{tr('영지 방어 전술 타워 연구소')}</span>
              </div>
              <p className="text-[11px] text-[#8b9bb4] mt-0.5">
                {tr('수비 시 발동되는 3대 전술 효과를 강화합니다. 각 테크를 눌러 상세 효과를 확인하고 심연 재료로 연구하세요.')}
              </p>
            </div>

            {/* 심연 자원 보유 현황 뱃지 */}
            <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono bg-[#060a14] px-3 py-1.5 rounded-xl border border-[#17243c]">
              <span className="text-[#ffd54f]">🪙 {(curGold >= 1000 ? `${(curGold / 1000).toFixed(1)}k` : curGold)}</span>
              <span className="text-[#81d4fa]">✨ {(curEther >= 1000 ? `${(curEther / 1000).toFixed(1)}k` : curEther)}</span>
              <span className="text-[#ce93d8]">{tr(`🔮 ${curCrystal.toLocaleString()}개`)}</span>
              <span className="text-[#b39ddb]">{tr(`🌌 ${curVoidShard.toLocaleString()}개`)}</span>
            </div>
          </div>

          {/* 3대 계통 카드 (이름과 아이콘 중심 미니멀 테크 버튼 배치) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(['attack', 'defense', 'utility'] as TacticalTowerBranch[]).map((branch) => {
              const branchTechs = TECH_DEFINITIONS.filter((t) => t.branch === branch);
              const branchName = branchTechs[0]?.branchName || '';
              const branchIcon = branchTechs[0]?.branchIcon || '';
              const accentColor = branchTechs[0]?.accentColor || '#c8aa6e';
              const branchSum =
                (tacticalTower[branch]?.tier1 || 0) +
                (tacticalTower[branch]?.tier2 || 0) +
                (tacticalTower[branch]?.tier3 || 0);
              const branchMasteries = BRANCH_MASTERY_DEFS.filter((m) => m.branch === branch);

              return (
                <div
                  key={branch}
                  className="p-3.5 rounded-2xl bg-[#0d1424] border flex flex-col gap-3 shadow-md"
                  style={{ borderColor: `${accentColor}33` }}
                >
                  {/* 계통 헤더 */}
                  <div className="flex items-center justify-between pb-2 border-b border-[#1b263b]">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-xl p-1.5 rounded-lg"
                        style={{ backgroundColor: `${accentColor}18`, border: `1px solid ${accentColor}44` }}
                      >
                        {branchIcon}
                      </span>
                      <h3 className="font-extrabold text-sm text-white" style={{ color: accentColor }}>
                        {tr(branchName)}
                      </h3>
                    </div>
                    <span className="text-[10px] font-mono text-[#8b9bb4]">
                      Lv.{branchSum} / 15
                    </span>
                  </div>

                  {/* 계통 마스터리 (Lv.10 / Lv.15) 마일스톤 바 */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {branchMasteries.map((m) => {
                      const unlocked = branchSum >= m.threshold;
                      return (
                        <div
                          key={m.id}
                          title={`${m.effect} (대응: ${m.counterHint})`}
                          className={`p-1.5 rounded-xl border text-[10px] flex flex-col gap-0.5 transition-all ${
                            unlocked
                              ? 'bg-[#121c2e] shadow-sm'
                              : 'bg-[#080c15] border-[#162033] opacity-55'
                          }`}
                          style={unlocked ? { borderColor: `${accentColor}77` } : undefined}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-extrabold text-white truncate flex items-center gap-1">
                              <span>{m.icon}</span>
                              <span className="truncate">{tr(m.name)}</span>
                            </span>
                            <span
                              className="text-[9px] font-mono font-bold px-1 rounded shrink-0"
                              style={{
                                backgroundColor: unlocked ? `${accentColor}25` : '#1a2333',
                                color: unlocked ? accentColor : '#607d8b',
                              }}
                            >
                              {unlocked ? '✓ ' : ''}Lv.{m.threshold}
                            </span>
                          </div>
                          <div className="text-[9px] text-[#9bb0ce] line-clamp-2 leading-snug">
                            {tr(m.effect)}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* 1차 / 2차 / 3차 테크 미니 버튼 (이름 + 아이콘 + 레벨) */}
                  <div className="flex flex-col gap-2">
                    {branchTechs.map((tech) => {
                      const key = `tier${tech.tier}` as 'tier1' | 'tier2' | 'tier3';
                      const currentLv = tacticalTower[tech.branch][key] || 0;
                      const prevLv =
                        tech.tier === 1
                          ? 1
                          : tacticalTower[tech.branch][`tier${(tech.tier - 1) as 1 | 2}`] || 0;
                      const isLocked = tech.tier > 1 && prevLv < 1;
                      const isMax = currentLv >= 5;

                      return (
                        <div
                          key={tech.tier}
                          onClick={() => setSelectedTech(tech)}
                          className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                            isLocked
                              ? 'bg-[#0a0b10] border-[#151f30] opacity-50'
                              : isMax
                              ? 'bg-[#0f1f1d] border-[#38ef7d55] hover:border-[#38ef7d]'
                              : 'bg-[#101828] border-[#1d2c44] hover:border-[#c8aa6e] hover:bg-[#142035]'
                          } shadow group`}
                        >
                          {/* 좌측: 티어 배지 + 아이콘 + 이름 */}
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-xl p-1 rounded-lg bg-[#090b0e] border border-[#19263c] shrink-0">
                              {tech.icon}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[9px] font-bold font-mono px-1 py-0.2 rounded bg-[#172238] text-[#c8aa6e] shrink-0">
                                  {tr(`${tech.tier}차`)}
                                </span>
                                <span className="font-bold text-xs text-white group-hover:text-[#c8aa6e] transition-colors truncate">
                                  {tr(tech.name)}
                                </span>
                              </div>
                              <div className="text-[10px] text-[#8b9bb4] truncate mt-0.5">
                                {isLocked ? (
                                  <span className="text-[#ff7043]">{tr(`🔒 선행 ${tech.tier - 1}차 Lv.1 필요`)}</span>
                                ) : isMax ? (
                                  <span className="text-[#38ef7d]">{tr('★ 최고 연구 단계 (Lv.5)')}</span>
                                ) : (
                                  <span className="text-[#cfd8e8]">{tr(tech.effectText(currentLv))}</span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* 우측: 레벨 뱃지 및 상태 화살표 */}
                          <div className="flex items-center gap-2 shrink-0">
                            <div className="flex flex-col items-end">
                              <span
                                className="font-mono text-xs font-black"
                                style={{ color: currentLv > 0 ? accentColor : '#607d8b' }}
                              >
                                Lv.{currentLv}
                              </span>
                              <div className="flex gap-0.5">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <span
                                    key={star}
                                    className="text-[8px]"
                                    style={{ color: star <= currentLv ? accentColor : '#37474f' }}
                                  >
                                    ◆
                                  </span>
                                ))}
                              </div>
                            </div>
                            <span className="text-xs text-[#546e7a] group-hover:text-[#c8aa6e] transition-colors">
                              ➔
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* ✨ 교차 연구 시너지 (Cross-Tech Synergy) 패널 */}
          {(() => {
            const mySyn = evaluateTowerSynergies(tacticalTower);
            const stageMap: Record<string, 0 | 1 | 2> = {
              thermal_shock: mySyn.thermalShockStage,
              immune_collapse: mySyn.immuneCollapseStage,
              ether_reflux: mySyn.etherRefluxStage,
              ark_trinity: mySyn.arkTrinityStage,
            };

            return (
              <div className="p-3.5 rounded-2xl bg-[#0b1220] border border-[#223454] flex flex-col gap-2.5 shadow-md">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">✨</span>
                    <span className="font-extrabold text-xs sm:text-sm text-white">
                      {tr('교차 연구 시너지 & 방주 삼위일체')}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#142038] text-[#ffd54f] border border-[#253a60]">
                      {tr(`총 연구 Lv.${mySyn.totalLv} / 45`)}
                    </span>
                  </div>
                  <span className="text-[10px] text-[#8b9bb4]">
                    {tr('서로 다른 계통을 함께 연구하면 복합 시너지 효과가 자동 해금됩니다.')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {CROSS_SYNERGY_DEFS.map((syn) => {
                    const stage = stageMap[syn.id] || 0;
                    const isActive = stage > 0;
                    return (
                      <div
                        key={syn.id}
                        className={`p-2.5 rounded-xl border flex flex-col gap-1 transition-all ${
                          isActive ? 'bg-[#121c30]' : 'bg-[#080c16] border-[#172135] opacity-65'
                        }`}
                        style={isActive ? { borderColor: `${syn.accentColor}77` } : undefined}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-extrabold text-xs text-white flex items-center gap-1 truncate">
                            <span>{syn.icon}</span>
                            <span className="truncate">{tr(syn.name)}</span>
                          </span>
                          <span
                            className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded shrink-0"
                            style={{
                              backgroundColor: stage === 2 ? `${syn.accentColor}30` : stage === 1 ? `${syn.accentColor}1a` : '#1a2333',
                              color: isActive ? syn.accentColor : '#607d8b',
                            }}
                          >
                            {stage === 2 ? tr('2단계 공명') : stage === 1 ? tr('1단계 활성') : tr('미활성')}
                          </span>
                        </div>
                        <div className="text-[9.5px] font-mono text-[#c8aa6e] truncate">
                          {tr(syn.requirementLabel)}
                        </div>
                        <div className="text-[9.5px] text-[#cfd8e8] leading-snug">
                          {tr(syn.stage1Desc)}
                        </div>
                        <div className="text-[9.5px] text-[#ffd54f] leading-snug">
                          {tr(syn.stage2Desc)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ════════ 🎯 상대 영지 정찰 상세 모달 ════════ */}
      {inspectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-xl bg-[#0d1424] border border-[#243554] rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
            {/* 모달 헤더 */}
            <div className="px-4 py-3 bg-gradient-to-r from-[#141e33] to-[#0d1424] border-b border-[#1f2d48] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl p-1.5 rounded-lg bg-[#18233a] border border-[#273859]">
                  {inspectTarget.avatarIcon || '🏰'}
                </span>
                <div>
                  <div className="font-extrabold text-sm text-white flex items-center gap-1.5 flex-wrap">
                    <span>{tr(inspectTarget.name)}</span>
                    {inspectTarget.isBot ? (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-[#ff704322] text-[#ff7043] border border-[#ff704344] font-mono shrink-0">
                        {tr('🤖 BOT')}
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-[#c8aa6e22] text-[#c8aa6e] border border-[#c8aa6e44] font-mono shrink-0">
                        {tr('🌐 지휘관')}
                      </span>
                    )}
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#ff416c22] text-[#ff416c] border border-[#ff416c44]">
                      {tr(`게이트 Lv.${inspectTarget.gateLevel}`)}
                    </span>
                    {inspectTarget.defenseConcept && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-[#ffd54f22] text-[#ffd54f] border border-[#ffd54f44]">
                        {tr(inspectTarget.defenseConcept)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#8b9bb4]">
                    {tr('사령관:')} <span className="text-white font-bold notranslate" translate="no" data-no-translate="true">{inspectTarget.ownerNickname}</span>
                    {inspectTarget.guildName ? ` (${tr(inspectTarget.guildName)})` : ''}
                  </div>
                </div>
              </div>

              <button
                className="text-gray-400 hover:text-white p-1 rounded-lg text-lg"
                onClick={() => setInspectTarget(null)}
              >
                ✕
              </button>
            </div>

            {/* 모달 바디 (스크롤) */}
            <div className="p-4 flex flex-col gap-3.5 overflow-y-auto">
              {/* 전투력 비교 바 */}
              <div className="bg-[#090e1a] p-3 rounded-xl border border-[#162238] flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-[#8b9bb4]">{tr('상대 방어 총 전투력')}</div>
                  <div className="text-base font-black text-[#ffd54f] font-mono">
                    ⚡ {inspectTarget.defensePower.toLocaleString()}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-[#8b9bb4]">{tr('보호막 상태')}</div>
                  <div className="text-xs font-bold font-mono">
                    {inspectTarget.isShielded ? (
                      <span className="text-[#c8aa6e]">{tr('🛡️ 보호막 작동 중 (침공 불가)')}</span>
                    ) : (
                      <span className="text-[#38ef7d]">{tr('⚡ 침공 가능')}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* 상대 부대 편성 (3인 수비대 + 1인 오퍼레이터) */}
              <div className="bg-[#090e1a] p-3 rounded-xl border border-[#162238] flex flex-col gap-2">
                <div className="text-xs font-bold text-white flex items-center justify-between">
                  <span>{tr('🛡️ 상대 방어 부대 편성')}</span>
                  <span className="text-[10px] font-mono text-[#c8aa6e]">{tr('3인 결사대 + 1인 오퍼레이터')}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {inspectTarget.defenseSquad.slice(0, 4).map((h, i) => {
                    const isOperator = i === 3;
                    const cls = CHARACTER_CLASSES[h.classId];
                    const portraitUrl = CustomAssetService.getHeroPortrait(h);
                    const slotTitle = i === 0 ? tr('🛡️ 성벽 결속') : i === 1 ? tr('🗼 좌측 사수') : i === 2 ? tr('🗼 우측 사수') : tr('👑 오퍼레이터');
                    const slotColor = i === 0 ? '#80deea' : i === 1 ? '#ff7043' : i === 2 ? '#c8aa6e' : '#ff80ab';
                    const slotBg = i === 0 ? '#102436' : i === 1 ? '#2c1410' : i === 2 ? '#241a10' : '#381428';

                    return (
                      <div
                        key={i}
                        className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center relative ${
                          isOperator
                            ? 'bg-[#1f1220] border-[#ff416c66]'
                            : 'bg-[#12141a] border-[#1e2a40]'
                        }`}
                      >
                        <span
                          className="text-[8.5px] font-black px-1.5 py-0.2 rounded mb-1 truncate max-w-full"
                          style={{
                            color: slotColor,
                            backgroundColor: slotBg,
                          }}
                        >
                          {slotTitle}
                        </span>

                        {/* 용병 포트레이트 */}
                        <div className="relative w-12 h-12 sm:w-13 sm:h-13 rounded-xl overflow-hidden my-1 border border-[#c8aa6e55] bg-[#0c1222] flex items-center justify-center shadow-md">
                          {portraitUrl ? (
                            <img
                              src={portraitUrl}
                              alt={h.name}
                              className="w-full h-full object-cover object-center"
                              onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                            />
                          ) : (
                            <span className="text-2xl">{cls?.skills?.[0]?.icon || '⚔️'}</span>
                          )}
                          <span className="absolute bottom-0 right-0 text-[7px] font-mono font-black bg-black/85 px-1 py-0.2 rounded text-[#ffd54f] leading-none">
                            Lv.{h.level}
                          </span>
                        </div>

                        <span className="text-[10.5px] font-bold text-white truncate w-full">
                          {h.name}
                        </span>
                        <span className="text-[9px] text-[#8b9bb4] truncate w-full">
                          {tr(cls?.name || '용병')}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="p-2 rounded-lg bg-[#0d1726] border border-[#c8aa6e33] flex items-center justify-between text-xs">
                  <span className="text-[#c8aa6e] font-bold flex items-center gap-1.5">
                    <span>🛡️</span>
                    <span>{tr('차원 왜곡 보호막 & 2대 전술 타워 방호')}</span>
                  </span>
                  <span className="text-[11px] font-mono text-[#ffd54f]">
                    {tr(`예상 내구도 ${Math.round(inspectTarget.defensePower * 1.5).toLocaleString()} HP`)}
                  </span>
                </div>
              </div>

              {/* 🗼 상대 영지 방어 전술 타워 · 작전 모드 · 성벽 코어 모듈 현황 */}
              {(() => {
                const targetTower = inspectTarget.tacticalTower || {
                  attack: { tier1: Math.min(3, Math.max(1, inspectTarget.gateLevel - 5)), tier2: Math.min(3, Math.max(0, inspectTarget.gateLevel - 6)), tier3: 0 },
                  defense: { tier1: Math.min(3, Math.max(1, inspectTarget.gateLevel - 5)), tier2: Math.min(3, Math.max(0, inspectTarget.gateLevel - 6)), tier3: 0 },
                  utility: { tier1: Math.min(3, Math.max(1, inspectTarget.gateLevel - 5)), tier2: Math.min(3, Math.max(0, inspectTarget.gateLevel - 6)), tier3: 0 },
                };
                const totalTowerLv =
                  targetTower.attack.tier1 + targetTower.attack.tier2 + targetTower.attack.tier3 +
                  targetTower.defense.tier1 + targetTower.defense.tier2 + targetTower.defense.tier3 +
                  targetTower.utility.tier1 + targetTower.utility.tier2 + targetTower.utility.tier3;

                const bMod = inspectTarget.barrierModule || null;
                const isCloaked = bMod?.id === 'phase_cloak' && !scannedTargetIds.includes(inspectTarget.id);
                const lModeMeta = LEFT_TURRET_MODES[inspectTarget.leftTurretMode || 'balanced'];
                const rModeMeta = RIGHT_TURRET_MODES[inspectTarget.rightTurretMode || 'barrier_regen'];
                const targetSynergies = evaluateTowerSynergies(targetTower);
                const canScanGold = (state.resources.gold || 0) >= 5000;

                return (
                  <div className="bg-[#090e1a] p-3 rounded-xl border border-[#162238] flex flex-col gap-2">
                    <div className="text-xs font-bold text-white flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#c8aa6e]">🗼</span>
                        <span>{tr('상대 방어 전술 타워 구축 현황')}</span>
                      </div>
                      <span className="text-[10px] font-mono text-[#ffd54f]">
                        {isCloaked ? tr('총 Lv.?? / 45 (은폐됨)') : tr(`총 Lv.${totalTowerLv} / 45`)}
                      </span>
                    </div>

                    {/* 성벽 코어 모듈 & 포탑 작전 모드 배너 */}
                    <div className="flex items-center justify-between gap-2 flex-wrap p-2 rounded-lg bg-[#0d1526] border border-[#1c2b48] text-[10px]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {bMod ? (
                          <span
                            className="px-1.5 py-0.5 rounded border font-bold flex items-center gap-1"
                            style={{
                              color: BARRIER_MODULES[bMod.id].accentColor,
                              borderColor: `${BARRIER_MODULES[bMod.id].accentColor}55`,
                              backgroundColor: `${BARRIER_MODULES[bMod.id].accentColor}15`,
                            }}
                          >
                            <span>{BARRIER_MODULES[bMod.id].icon}</span>
                            <span>{tr(BARRIER_MODULES[bMod.id].name)} Lv.{bMod.level}</span>
                          </span>
                        ) : (
                          <span className="text-[#607d8b] font-mono">{tr('성벽 코어 모듈 미장착')}</span>
                        )}
                        <span className="px-1.5 py-0.5 rounded bg-[#161220] border border-[#ff704344] text-[#ffab91] font-mono">
                          {isCloaked ? tr('좌포탑: ???') : `${lModeMeta.icon} ${tr(lModeMeta.shortLabel)}`}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#161510] border border-[#c8aa6e44] text-[#ffd54f] font-mono">
                          {isCloaked ? tr('우포탑: ???') : `${rModeMeta.icon} ${tr(rModeMeta.shortLabel)}`}
                        </span>
                      </div>

                      {isCloaked && (
                        <button
                          type="button"
                          disabled={!canScanGold}
                          onClick={() => {
                            if ((state.resources.gold || 0) < 5000) return;
                            gm.modifyResource('gold', -5000);
                            setScannedTargetIds((prev) => [...prev, inspectTarget.id]);
                            SoundManager.getInstance().play('spell');
                          }}
                          className={`px-2 py-1 rounded-lg font-bold border text-[10px] cursor-pointer ${
                            canScanGold
                              ? 'bg-[#ab47bc22] border-[#ce93d8] text-[#e1bee7] hover:bg-[#ab47bc44]'
                              : 'bg-[#131824] border-[#263244] text-[#607d8b] opacity-60 cursor-not-allowed'
                          }`}
                        >
                          🛰️ {tr('위상 스캔 (5,000G)')}
                        </button>
                      )}
                    </div>

                    {/* 활성 마스터리 & 교차 시너지 배지 */}
                    {!isCloaked && targetSynergies.badges.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap">
                        {targetSynergies.badges.map((b) => (
                          <span
                            key={b.id}
                            title={b.desc}
                            className="text-[9.5px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-0.5"
                            style={{
                              color: b.color,
                              borderColor: `${b.color}55`,
                              backgroundColor: `${b.color}15`,
                            }}
                          >
                            <span>{b.icon}</span>
                            <span>{tr(b.label)}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {/* ⚔️ 공격 전술 */}
                      <div className="p-2 rounded-xl bg-[#121624] border border-[#ff416c33] flex flex-col gap-1.5">
                        <div className="flex items-center justify-between border-b border-[#ff416c22] pb-1">
                          <span className="font-bold text-[#ff416c] flex items-center gap-1 text-[11px]">
                            <span>⚔️</span>
                            <span>{tr('공격 전술')}</span>
                          </span>
                        </div>
                        <div className="flex flex-col gap-1 text-[10px] font-mono">
                          <div className="flex justify-between items-center text-[#cfd8e8]">
                            <span className="text-[#8b9bb4]">{tr('1차(화력증폭)')}</span>
                            <span className="font-bold text-[#ff416c]">{isCloaked ? 'Lv.?' : `Lv.${targetTower.attack.tier1}`}</span>
                          </div>
                          <div className="flex justify-between items-center text-[#cfd8e8]">
                            <span className="text-[#8b9bb4]">{tr('2차(작열화상)')}</span>
                            <span className="font-bold text-[#ff416c]">{isCloaked ? 'Lv.?' : `Lv.${targetTower.attack.tier2}`}</span>
                          </div>
                          <div className="flex justify-between items-center text-[#cfd8e8]">
                            <span className="text-[#8b9bb4]">{tr('3차(맹독부식)')}</span>
                            <span className="font-bold text-[#ff416c]">{isCloaked ? 'Lv.?' : `Lv.${targetTower.attack.tier3}`}</span>
                          </div>
                        </div>
                      </div>

                      {/* 🛡️ 방어 전술 */}
                      <div className="p-2 rounded-xl bg-[#0f1926] border border-[#c8aa6e33] flex flex-col gap-1.5">
                        <div className="flex items-center justify-between border-b border-[#c8aa6e22] pb-1">
                          <span className="font-bold text-[#c8aa6e] flex items-center gap-1 text-[11px]">
                            <span>🛡️</span>
                            <span>{tr('방어 전술')}</span>
                          </span>
                        </div>
                        <div className="flex flex-col gap-1 text-[10px] font-mono">
                          <div className="flex justify-between items-center text-[#cfd8e8]">
                            <span className="text-[#8b9bb4]">{tr('1차(결계복원)')}</span>
                            <span className="font-bold text-[#c8aa6e]">{isCloaked ? 'Lv.?' : `Lv.${targetTower.defense.tier1}`}</span>
                          </div>
                          <div className="flex justify-between items-center text-[#cfd8e8]">
                            <span className="text-[#8b9bb4]">{tr('2차(충격기절)')}</span>
                            <span className="font-bold text-[#c8aa6e]">{isCloaked ? 'Lv.?' : `Lv.${targetTower.defense.tier2}`}</span>
                          </div>
                          <div className="flex justify-between items-center text-[#cfd8e8]">
                            <span className="text-[#8b9bb4]">{tr('3차(동결역장)')}</span>
                            <span className="font-bold text-[#c8aa6e]">{isCloaked ? 'Lv.?' : `Lv.${targetTower.defense.tier3}`}</span>
                          </div>
                        </div>
                      </div>

                      {/* ⚡ 유틸 전술 */}
                      <div className="p-2 rounded-xl bg-[#1c1a16] border border-[#ffd54f33] flex flex-col gap-1.5">
                        <div className="flex items-center justify-between border-b border-[#ffd54f22] pb-1">
                          <span className="font-bold text-[#ffd54f] flex items-center gap-1 text-[11px]">
                            <span>⚡</span>
                            <span>{tr('유틸 전술')}</span>
                          </span>
                        </div>
                        <div className="flex flex-col gap-1 text-[10px] font-mono">
                          <div className="flex justify-between items-center text-[#cfd8e8]">
                            <span className="text-[#8b9bb4]">{tr('1차(속도감속)')}</span>
                            <span className="font-bold text-[#ffd54f]">{isCloaked ? 'Lv.?' : `Lv.${targetTower.utility.tier1}`}</span>
                          </div>
                          <div className="flex justify-between items-center text-[#cfd8e8]">
                            <span className="text-[#8b9bb4]">{tr('2차(마나증가)')}</span>
                            <span className="font-bold text-[#ffd54f]">{isCloaked ? 'Lv.?' : `Lv.${targetTower.utility.tier2}`}</span>
                          </div>
                          <div className="flex justify-between items-center text-[#cfd8e8]">
                            <span className="text-[#8b9bb4]">{tr('3차(행운저주)')}</span>
                            <span className="font-bold text-[#ffd54f]">{isCloaked ? 'Lv.?' : `Lv.${targetTower.utility.tier3}`}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* 약탈 전리품 안내 (고정 2종 + 카테고리별 랜덤 3종, 각 30% 약탈) */}
              <div className="bg-[#090e1a] p-3 rounded-xl border border-[#162238] flex flex-col gap-2">
                <div className="text-xs font-bold text-white flex items-center justify-between">
                  <span>{tr('🪙 약탈 전리품 안내 (침공 승리 시 각 30% 약탈)')}</span>
                  <span className="text-[#38ef7d] font-mono font-bold text-xs">{tr('고정 2종 + 카테고리별 랜덤 3종')}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-lg bg-[#101728] border border-[#1e2d48] flex items-center gap-2">
                    <span className="text-xl">💰</span>
                    <div>
                      <div className="text-[10px] text-[#ffd54f] font-bold">{tr('고정 약탈 (30%)')}</div>
                      <div className="text-[11px] text-[#cfd8e8]">{tr('골드 🪙 · 에테르 ✨')}</div>
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#101728] border border-[#1e2d48] flex items-center gap-2">
                    <span className="text-xl">📦</span>
                    <div>
                      <div className="text-[10px] text-[#c8aa6e] font-bold">{tr('영지 생산자원 1종 랜덤 (30%)')}</div>
                      <div className="text-[11px] text-[#cfd8e8]">{tr('목재🪵, 석재🪨, 철광⚙️, 식량🍖')}</div>
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#101728] border border-[#1e2d48] flex items-center gap-2">
                    <span className="text-xl">🌿</span>
                    <div>
                      <div className="text-[10px] text-[#38ef7d] font-bold">{tr('파밍 재료 1종 랜덤 (30%)')}</div>
                      <div className="text-[11px] text-[#cfd8e8]">{tr('약초🌿, 가죽🧱, 실크🧵, 석탄⚫, 뼈🦴')}</div>
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#101728] border border-[#1e2d48] flex items-center gap-2">
                    <span className="text-xl">🔮</span>
                    <div>
                      <div className="text-[10px] text-[#ce93d8] font-bold">{tr('심연 재료 1종 랜덤 (30%)')}</div>
                      <div className="text-[11px] text-[#cfd8e8]">{tr('마법수정🔮, 공허파편🌌, 접두석💎, 접미석💠')}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 모달 풋터 */}
            <div className="px-4 py-3 bg-[#0a0f1d] border-t border-[#1f2d48] flex items-center justify-end gap-2">
              <button
                className="btn btn-ghost text-xs px-4 py-2 text-[#8b9bb4]"
                onClick={() => setInspectTarget(null)}
              >
                {tr('취소')}
              </button>
              <button
                className="btn btn-primary text-xs px-6 py-2.5 font-bold flex items-center gap-2 shadow-lg shadow-[#c8aa6e]/20"
                disabled={inspectTarget.isShielded || isPeaceShieldActive}
                onClick={() => handleStartInvasion(inspectTarget)}
                title={isPeaceShieldActive ? tr('차원 왜곡 평화 보호막 가동 중에는 다른 영지를 공격할 수 없습니다.') : undefined}
              >
                <span>⚔️</span>
                <span>{isPeaceShieldActive ? tr('🛡️ 평화 보호막 가동 중 (침공 불가)') : tr('원정대 출격 및 침공 시작')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ════════ 🗼 방어 전술 타워 테크 상세 연구 모달 ════════ */}
      {selectedTech && (() => {
        const key = `tier${selectedTech.tier}` as 'tier1' | 'tier2' | 'tier3';
        const currentLv = tacticalTower[selectedTech.branch][key] || 0;
        const prevLv =
          selectedTech.tier === 1
            ? 1
            : tacticalTower[selectedTech.branch][`tier${(selectedTech.tier - 1) as 1 | 2}`] || 0;
        const isLocked = selectedTech.tier > 1 && prevLv < 1;
        const isMax = currentLv >= 5;
        const cost = gm.getTacticalTowerUpgradeCost(selectedTech.branch, selectedTech.tier, currentLv);

        // 자원 충분 여부 체크
        let canAfford = true;
        for (const [rKey, amt] of Object.entries(cost)) {
          if ((state.resources[rKey as keyof GameResources] || 0) < (amt as number)) {
            canAfford = false;
            break;
          }
        }

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-fade-in">
            <div className="relative w-full max-w-md bg-[#0d1424] border border-[#243554] rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
              {/* 모달 헤더 */}
              <div
                className="px-4 py-3 bg-gradient-to-r from-[#141e33] to-[#0d1424] border-b border-[#1f2d48] flex items-center justify-between"
                style={{ borderTop: `3px solid ${selectedTech.accentColor}` }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="text-2xl p-1.5 rounded-xl border"
                    style={{
                      backgroundColor: `${selectedTech.accentColor}18`,
                      borderColor: `${selectedTech.accentColor}44`,
                    }}
                  >
                    {selectedTech.icon}
                  </span>
                  <div>
                    <div className="font-extrabold text-sm text-white flex items-center gap-1.5">
                      <span>{tr(selectedTech.name)}</span>
                      <span
                        className="text-[10px] font-mono px-1.5 py-0.2 rounded font-bold"
                        style={{
                          backgroundColor: `${selectedTech.accentColor}22`,
                          color: selectedTech.accentColor,
                          border: `1px solid ${selectedTech.accentColor}44`,
                        }}
                      >
                        {tr(`${selectedTech.branchName} · ${selectedTech.tier}차 테크`)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#8b9bb4] mt-0.5">
                      {tr('연구 단계:')} <span className="font-bold text-white">Lv.{currentLv}</span> / 5
                    </div>
                  </div>
                </div>

                <button
                  className="text-gray-400 hover:text-white p-1 rounded-lg text-lg"
                  onClick={() => setSelectedTech(null)}
                >
                  ✕
                </button>
              </div>

              {/* 모달 바디 */}
              <div className="p-4 flex flex-col gap-3.5 overflow-y-auto">
                {/* 레벨 표시기 */}
                <div className="bg-[#090e1a] p-3 rounded-xl border border-[#162238] flex items-center justify-between">
                  <div>
                    <div className="text-[10px] text-[#8b9bb4]">{tr('현재 연구 상태')}</div>
                    <div
                      className="text-sm font-black font-mono mt-0.5"
                      style={{ color: currentLv > 0 ? selectedTech.accentColor : '#78909c' }}
                    >
                      {currentLv > 0 ? tr(`Lv.${currentLv} 강화 활성`) : tr('미연구 (Lv.0)')}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <span
                        key={star}
                        className="text-lg"
                        style={{ color: star <= currentLv ? selectedTech.accentColor : '#263238' }}
                      >
                        ◆
                      </span>
                    ))}
                  </div>
                </div>

                {/* 기술 설명 */}
                <div className="p-3 bg-[#0a101d] rounded-xl border border-[#172338] text-xs text-[#cfd8e8] leading-relaxed">
                  {tr(selectedTech.desc)}
                </div>

                {/* 효과 비교 박스 */}
                <div className="bg-[#090e1a] p-3 rounded-xl border border-[#162238] flex flex-col gap-2 text-xs">
                  <div className="font-bold text-white flex items-center justify-between">
                    <span>{tr('전술 효과 수치')}</span>
                  </div>
                  <div className="flex flex-col gap-1.5 font-mono text-[11px]">
                    <div className="flex items-center justify-between bg-[#12141a] p-2 rounded-lg border border-[#1c2a40]">
                      <span className="text-[#8b9bb4]">{tr('현재 효과:')}</span>
                      <span className="text-[#38ef7d] font-bold">
                        {currentLv > 0 ? tr(selectedTech.effectText(currentLv)) : tr('미적용')}
                      </span>
                    </div>
                    {!isMax && (
                      <div className="flex items-center justify-between bg-[#141b2a] p-2 rounded-lg border border-[#233550]">
                        <span className="text-[#ffd54f]">{tr(`다음 레벨 (Lv.${currentLv + 1}):`)}</span>
                        <span className="text-[#ffd54f] font-bold">
                          {tr(selectedTech.nextEffectText(currentLv))}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 선행 기술 잠금 체크 */}
                {isLocked && (
                  <div className="p-3 bg-[#241316] rounded-xl border border-[#4d1f27] text-xs text-[#ff5252] flex items-center gap-2">
                    <span>🔒</span>
                    <span>{tr(`선행 기술인 ${selectedTech.tier - 1}차 테크를 1레벨 이상 먼저 연구해야 활성화됩니다.`)}</span>
                  </div>
                )}

                {/* 소모 심연 연구 재료 */}
                {!isMax && (
                  <div className="bg-[#090e1a] p-3 rounded-xl border border-[#162238] flex flex-col gap-2">
                    <div className="text-xs font-bold text-white flex items-center justify-between">
                      <span>{tr('필요 심연 연구 재료')}</span>
                      <span className="text-[10px] text-[#8b9bb4]">{tr('소모 자원 / 보유량')}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                      {Object.entries(cost).map(([rKey, amt]) => {
                        const curAmt = state.resources[rKey as keyof GameResources] || 0;
                        const hasEnough = curAmt >= (amt as number);
                        const icons: Record<string, { icon: string; name: string }> = {
                          gold: { icon: '🪙', name: '골드' },
                          ether: { icon: '✨', name: '에테르' },
                          crystal: { icon: '🔮', name: '마법 수정' },
                          void_shard: { icon: '🌌', name: '공허 파편' },
                        };
                        const meta = icons[rKey] || { icon: '📦', name: rKey };

                        return (
                          <div
                            key={rKey}
                            className={`p-2 rounded-lg border flex items-center justify-between ${
                              hasEnough
                                ? 'bg-[#12141a] border-[#1d2a40] text-white'
                                : 'bg-[#261016] border-[#4a1c24] text-[#ff5252]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span>{meta.icon}</span>
                              <span className="text-[11px]">{tr(meta.name)}</span>
                            </div>
                            <div className="text-right text-[11px]">
                              <span className="font-bold">{(amt as number).toLocaleString()}</span>
                              <span className="text-[9px] opacity-70 ml-1">
                                / {curAmt >= 1000 ? `${(curAmt / 1000).toFixed(1)}k` : curAmt}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 모달 풋터 */}
              <div className="px-4 py-3 bg-[#0a0f1d] border-t border-[#1f2d48] flex items-center justify-end gap-2">
                <button
                  className="btn btn-ghost text-xs px-4 py-2 text-[#8b9bb4]"
                  onClick={() => setSelectedTech(null)}
                >
                  {tr('닫기')}
                </button>

                {isMax ? (
                  <div className="px-4 py-2 rounded-xl bg-[#122b22] text-[#38ef7d] font-bold text-xs border border-[#1e4e3b]">
                    {tr('★ 최고 레벨 연구 완료')}
                  </div>
                ) : (
                  <button
                    className={`btn text-xs px-6 py-2.5 font-bold flex items-center gap-2 shadow-lg ${
                      !isLocked && canAfford
                        ? 'btn-primary shadow-[#c8aa6e]/20'
                        : 'btn-ghost opacity-50 cursor-not-allowed'
                    }`}
                    disabled={isLocked || !canAfford}
                    onClick={() => {
                      handleUpgradeTower(selectedTech.branch, selectedTech.tier);
                    }}
                  >
                    <span>⚡</span>
                    <span>{tr(`연구 진행 (Lv.${currentLv + 1} 달성)`)}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
