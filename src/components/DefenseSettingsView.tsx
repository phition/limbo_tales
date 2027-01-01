import React, { useState } from 'react';
import { useGameManager } from '../hooks/useGameManager';
import {
  Mercenary,
  DefenseDeck,
  TacticalTowerState,
  BarrierModuleId,
  LeftTurretMode,
  RightTurretMode,
  GameResources,
} from '../types/game';
import { CHARACTER_CLASSES } from '../data/classes';
import { resolveSiegeTactic, SiegeTacticDefinition } from '../data/siegeTactics';
import {
  BARRIER_MODULES,
  BARRIER_MODULE_LIST,
  getBarrierModuleCost,
  LEFT_TURRET_MODES,
  RIGHT_TURRET_MODES,
} from '../data/invasionSystems';
import { SoundManager } from '../managers/SoundManager';
import { CustomAssetService } from '../services/CustomAssetService';
import { I18nService } from '../i18n/I18nService';
import { GameIcon } from './GameIcon';
import { gameDialog } from '../services/DialogService';

interface DefenseSettingsViewProps {
  onNavigateToTowerResearch?: () => void;
}

export const DefenseSettingsView: React.FC<DefenseSettingsViewProps> = ({
  onNavigateToTowerResearch,
}) => {
  const tr = (k: string) => I18nService.getInstance().tr(k);
  const { state, gm } = useGameManager();
  const customAssetService = CustomAssetService.getInstance();
  const gateLevel = state.buildings['arenaGate']?.level || 0;
  const isUnlocked = gm.isMasterAccount || gateLevel >= 6;

  // 수비 세팅 및 거점 정밀 스탯 조회
  const { barrierHero, leftTurretHero, rightTurretHero, operatorHero, leftTurretMode, rightTurretMode, deck } = gm.getDefenseDeck();
  const fortressStats = gm.getFortressStats();
  const tacticalTower: TacticalTowerState = gm.getTacticalTower();

  // 상세 모달 상태: 'barrier' | 'left_turret' | 'right_turret' | 'operator' | 'tower_mode'
  const [modalType, setModalType] = useState<'barrier' | 'left_turret' | 'right_turret' | 'operator' | 'tower_mode' | null>(null);
  const [showModuleModal, setShowModuleModal] = useState(false);

  const barrierModules = gm.getBarrierModules();
  const equippedBarrierModule = fortressStats.equippedBarrierModule;

  // 🔍 거점 탑승 & 성향·클래스 전술 상세 분석 모달 상태
  const [inspectHero, setInspectHero] = useState<{
    hero: Mercenary;
    targetSlot: 'barrier' | 'left_turret' | 'right_turret' | 'operator';
  } | null>(null);

  // 모달 임시 상태
  const [tempBarrierHeroId, setTempBarrierHeroId] = useState<string>('');
  const [tempLeftTurretHeroId, setTempLeftTurretHeroId] = useState<string>('');
  const [tempRightTurretHeroId, setTempRightTurretHeroId] = useState<string>('');
  const [tempOperatorId, setTempOperatorId] = useState<string>('');
  const [tempLeftMode, setTempLeftMode] = useState<'focus_bombard' | 'slow_field' | 'balanced'>('balanced');
  const [tempRightMode, setTempRightMode] = useState<'barrier_regen' | 'sanctuary_heal' | 'fortress_guard'>('barrier_regen');

  // 오퍼레이터의 수성 전술 산출
  const activeTactic: SiegeTacticDefinition = operatorHero
    ? resolveSiegeTactic(operatorHero.trait, CHARACTER_CLASSES[operatorHero.classId]?.role)
    : resolveSiegeTactic('강철의 수호자', 'tank');

  // 타워 연구 총합 레벨
  const totalTowerLv =
    (tacticalTower.attack?.tier1 || 0) + (tacticalTower.attack?.tier2 || 0) + (tacticalTower.attack?.tier3 || 0) +
    (tacticalTower.defense?.tier1 || 0) + (tacticalTower.defense?.tier2 || 0) + (tacticalTower.defense?.tier3 || 0) +
    (tacticalTower.utility?.tier1 || 0) + (tacticalTower.utility?.tier2 || 0) + (tacticalTower.utility?.tier3 || 0);

  // 포트레이트 이미지 URL 헬퍼
  const getHeroPortraitUrl = (h: Mercenary | null) => {
    if (!h) return '';
    return CustomAssetService.getHeroPortrait(h);
  };

  // 모달 열기 핸들러
  const handleOpenModal = (type: 'barrier' | 'left_turret' | 'right_turret' | 'operator' | 'tower_mode') => {
    setTempBarrierHeroId(deck.barrierHeroId || '');
    setTempLeftTurretHeroId(deck.leftTurretHeroId || '');
    setTempRightTurretHeroId(deck.rightTurretHeroId || '');
    setTempOperatorId(deck.operatorHeroId || '');
    setTempLeftMode(deck.leftTurretMode || 'balanced');
    setTempRightMode(deck.rightTurretMode || 'barrier_regen');
    setModalType(type);
    SoundManager.getInstance().play('click');
  };

  // 모달 저장 핸들러
  const handleSaveModal = () => {
    gm.setDefenseDeck({
      barrierHeroId: tempBarrierHeroId,
      leftTurretHeroId: tempLeftTurretHeroId,
      rightTurretHeroId: tempRightTurretHeroId,
      operatorHeroId: tempOperatorId,
      leftTurretMode: tempLeftMode,
      rightTurretMode: tempRightMode,
    });
    setModalType(null);
    SoundManager.getInstance().play('equip');
  };

  // 자동 최적 편성
  const handleAutoAssign = () => {
    const success = gm.autoAssignDefenseDeck();
    if (success) {
      SoundManager.getInstance().play('equip');
    }
  };

  // 🔒 게이트 미달성 잠금 안내
  if (!isUnlocked) {
    return (
      <div className="flex flex-col items-center justify-center p-6 sm:p-8 bg-[#0a0f1d] border border-[#1b253b] rounded-2xl text-center gap-3 animate-fade-in my-2 mx-1">
        <div className="text-4xl p-3 bg-[#ff416c15] border border-[#ff416c33] rounded-2xl text-[#ff416c] animate-pulse">
          🔒
        </div>
        <div>
          <h3 className="text-base font-black text-white flex items-center justify-center gap-2">
            <span>{tr('영지 수비 부대 & 방어 타워 셋팅')}</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-[#ff416c22] text-[#ff416c] border border-[#ff416c44]">
              {tr('Gate Lv.6 필요')}
            </span>
          </h3>
          <p className="text-xs text-[#8b9bb4] max-w-sm mt-1 leading-relaxed">
            {tr('차원 앵커 게이트를 6레벨 이상으로 증축하여 영지 침공이 열리면, 3대 방어 거점(차원 보호막, 좌/우 포탑)에 용병을 탑승시켜 영지를 수호할 수 있습니다.')}
          </p>
        </div>
        <div className="text-[11px] text-[#546e7a] font-mono bg-[#060911] px-3 py-1 rounded-xl border border-[#151f33]">
          {tr('현재 차원 게이트:')} <span className="text-[#c8aa6e] font-bold">Lv.{gateLevel}</span> / 6
        </div>
      </div>
    );
  }

  const allAvailableHeroes = [...state.barracks, ...state.party].filter(
    (h, idx, arr) => h && h.id && arr.findIndex(x => x.id === h.id) === idx
  );

  const leftTurretBaseAtk = 100 + gateLevel * 15 + (tacticalTower.attack?.tier1 || 0) * 24;
  const leftTurretHeroAtk = leftTurretHero ? leftTurretHero.stats.atk : 0;
  const leftTurretTotalAtk = leftTurretBaseAtk + leftTurretHeroAtk;

  const rightTurretMaxMp = 100 + (rightTurretHero ? rightTurretHero.maxMp : 50);
  const rightTurretLuck = 10 + Math.round((tacticalTower.utility?.tier2 || 0) * 2.5) + (rightTurretHero ? rightTurretHero.stats.luck : 0);

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col gap-2.5 p-2 sm:p-3 overflow-y-auto custom-scrollbar animate-fade-in select-none pb-16">

      {/* ── 상단 헤더 & 자동 편성 바 (모바일 반응형 한 줄 압축) ── */}
      <div className="p-2.5 sm:p-3 rounded-2xl bg-gradient-to-r from-[#121c2e] via-[#0e1626] to-[#1a1124] border border-[#233554] flex items-center justify-between shadow-lg gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xl sm:text-2xl p-1 sm:p-1.5 rounded-xl bg-[#c8aa6e18] border border-[#c8aa6e44] text-[#c8aa6e] shrink-0">
            🛡️
          </span>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5 truncate">
              <span>{tr('수비 거점 결속 프로토콜')}</span>
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[#c8aa6e22] text-[#c8aa6e] border border-[#c8aa6e44] shrink-0">
                Gate Lv.{gateLevel}
              </span>
            </div>
            <div className="text-[10px] sm:text-[11px] text-[#8b9bb4] truncate">
              {tr('전열 타워는 전열 특화 스킬 대상이 되며 성벽을 엄호하고, 후열 보호막은 후열 저격 대상이 됩니다.')}
            </div>
          </div>
        </div>

        <button
          onClick={handleAutoAssign}
          className="btn btn-ghost text-[11px] sm:text-xs px-2.5 sm:px-3 py-1.5 border border-[#2a3f64] text-[#ffd54f] hover:bg-[#ffd54f15] flex items-center gap-1 font-bold cursor-pointer shrink-0"
        >
          <span>⚡</span>
          <span>{tr('자동 셋팅')}</span>
        </button>
      </div>

      {/* ════════ 1. 🛡️ 차원 왜곡 보호막 결속 (기본 7,000 HP + 탱커 체력/방어력 결속 합산) ════════ */}
      <div
        onClick={() => handleOpenModal('barrier')}
        className="p-2.5 sm:p-3 rounded-2xl bg-gradient-to-r from-[#0a1e33] via-[#091b2e] to-[#061424] border-2 border-[#c8aa6e77] hover:border-[#c8aa6e] cursor-pointer transition-all flex flex-col gap-2 shadow-[0_0_15px_rgba(200, 170, 110,0.25)] relative overflow-hidden group"
      >
        {/* 상단 타이틀 바 */}
        <div className="flex items-center justify-between border-b border-[#c8aa6e33] pb-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-base sm:text-lg">🛡️</span>
            <span className="font-extrabold text-xs sm:text-sm text-white group-hover:text-[#c8aa6e] transition-colors truncate">
              {tr('차원 왜곡 보호막 결속')}
            </span>
            <span className="text-[8px] sm:text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#42a5f525] text-[#42a5f5] border border-[#42a5f555] shrink-0">
              {tr('후열 거점')}
            </span>
            <span className="text-[8px] sm:text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#c8aa6e25] text-[#c8aa6e] border border-[#c8aa6e55] shrink-0">
              {tr('기본 2,500 HP')}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowModuleModal(true);
                SoundManager.getInstance().play('click');
              }}
              className="text-[9.5px] px-2 py-0.5 rounded-lg border font-bold flex items-center gap-1 shrink-0 transition-all cursor-pointer"
              style={{
                color: equippedBarrierModule ? BARRIER_MODULES[equippedBarrierModule.id].accentColor : '#ce93d8',
                borderColor: equippedBarrierModule ? `${BARRIER_MODULES[equippedBarrierModule.id].accentColor}66` : '#ab47bc55',
                backgroundColor: equippedBarrierModule ? `${BARRIER_MODULES[equippedBarrierModule.id].accentColor}1a` : '#ab47bc18',
              }}
            >
              <span>{equippedBarrierModule ? BARRIER_MODULES[equippedBarrierModule.id].icon : '🔮'}</span>
              <span>
                {equippedBarrierModule
                  ? `${tr(BARRIER_MODULES[equippedBarrierModule.id].name)} Lv.${equippedBarrierModule.level}`
                  : tr('코어 모듈 장착')}
              </span>
            </button>
            {barrierHero && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setInspectHero({ hero: barrierHero, targetSlot: 'barrier' });
                  SoundManager.getInstance().play('click');
                }}
                className="text-[9.5px] px-2 py-0.5 rounded-lg bg-[#c8aa6e22] border border-[#c8aa6e66] text-[#c8aa6e] hover:bg-[#c8aa6e44] font-bold flex items-center gap-1 shrink-0"
              >
                <span>🔍</span>
                <span>{tr('전술/수치 상세')}</span>
              </button>
            )}
            <span className="text-[11px] text-[#c8aa6e] font-bold flex items-center gap-0.5 shrink-0 group-hover:translate-x-0.5 transition-transform">
              <span>{tr('결속자 변경')}</span>
              <span>➔</span>
            </span>
          </div>
        </div>

        {/* 결속 용병 포트레이트 및 스탯 합산 미리보기 */}
        <div className="flex items-center gap-3">
          {/* 포트레이트 */}
          <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden shrink-0 border-2 border-[#c8aa6e] shadow-[0_0_12px_rgba(200, 170, 110,0.5)] bg-[#0e1117] flex items-center justify-center">
            {barrierHero && getHeroPortraitUrl(barrierHero) ? (
              <img
                src={getHeroPortraitUrl(barrierHero)}
                alt={barrierHero.name}
                className="w-full h-full object-cover"
              />
            ) : barrierHero ? (
              <span className="text-2xl">{CHARACTER_CLASSES[barrierHero.classId]?.skills[0]?.icon || '🛡️'}</span>
            ) : (
              <span className="text-xs text-[#3a587e] font-bold">+ {tr('결속')}</span>
            )}
            <span className="absolute bottom-0.5 right-0.5 text-[8px] font-mono font-black bg-black/85 px-1 rounded text-[#ffd54f]">
              Lv.{barrierHero?.level || 1}
            </span>
            <span className="absolute top-0.5 left-0.5 text-[6.5px] font-bold bg-[#c8aa6e] text-black px-1 rounded">
              WARDEN
            </span>
          </div>

          {/* 중앙 수치 및 역할 설명 */}
          <div className="min-w-0 flex-1 flex flex-col justify-between h-14 sm:h-16 py-0.5">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 truncate">
                <span className="text-xs sm:text-sm font-black text-white truncate">
                  {barrierHero ? barrierHero.name : tr('수호 결속자 미배치')}
                </span>
                {barrierHero && (
                  <span className="text-[9px] font-bold text-[#80deea] truncate">
                    ({tr(CHARACTER_CLASSES[barrierHero.classId]?.name || '')})
                  </span>
                )}
              </div>
              <span className="text-[9px] font-mono font-bold text-[#ffd54f] shrink-0">
                {tr('방어력')} {fortressStats.barrierDef}
              </span>
            </div>

            {/* 총 내구도 및 결속 효과 요약 배너 */}
            <div className="p-1.5 rounded-lg bg-black/50 border border-[#c8aa6e33] flex items-center justify-between text-[10px] sm:text-[11px] font-mono">
              <span className="text-[#80deea] font-bold flex items-center gap-1">
                <span>{tr('총 내구도')}:</span>
                <span className="text-white font-black">{fortressStats.barrierMaxHp.toLocaleString()} HP</span>
              </span>
              <span className="text-[9px] text-[#ffd54f] truncate">
                {barrierHero ? `${tr('용병 HP')} +${Math.round(barrierHero.maxHp * 0.35).toLocaleString()} ${tr('합산 반영')}` : tr('탱커 배치 권장')}
              </span>
            </div>

            <div className="text-[8.5px] sm:text-[9px] text-[#8b9bb4] truncate">
              {tr('※ 성벽 결속 유닛은 전투 턴을 가지며, 정상 턴마다 공격력의 25%만큼 성벽을 수복 치유합니다 (힐 피버 배지 획득).')}
            </div>
          </div>
        </div>
      </div>

      {/* ════════ 2. 🗼 좌측 전술 타워 & 3. 🗼 우측 전술 타워 (모바일 2열 나란히 배치) ════════ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">

        {/* 🗼 좌측 전술 포탑 (공격 지원 / 포탑 공격력 + 사수 공격력 합산) */}
        <div
          onClick={() => handleOpenModal('left_turret')}
          className="p-2.5 rounded-2xl bg-[#140e18] border border-[#ff704355] hover:border-[#ff7043] cursor-pointer transition-all flex flex-col gap-2 shadow group relative"
        >
          <div className="flex items-center justify-between border-b border-[#ff704333] pb-1">
            <div className="flex items-center gap-1.5 truncate">
              <span className="text-base">🗼</span>
              <span className="font-extrabold text-xs text-white group-hover:text-[#ff7043] transition-colors truncate">
                {tr('좌측 포탑 (화력 공세)')}
              </span>
              <span className="text-[7.5px] font-bold px-1 py-0.2 rounded bg-[#ef535025] text-[#ef5350] border border-[#ef535055] shrink-0">
                {tr('전열')}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenModal('tower_mode');
                }}
                className="text-[8.5px] px-1.5 py-0.5 rounded bg-[#ff704318] border border-[#ff704355] text-[#ffab91] hover:bg-[#ff704333] font-bold flex items-center gap-0.5 shrink-0 cursor-pointer"
              >
                <span>⚙️</span>
                <span>{tr('작전모드')}</span>
              </button>
              {leftTurretHero && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setInspectHero({ hero: leftTurretHero, targetSlot: 'left_turret' });
                    SoundManager.getInstance().play('click');
                  }}
                  className="text-[8.5px] px-1.5 py-0.5 rounded bg-[#ff704322] border border-[#ff704366] text-[#ff7043] hover:bg-[#ff704344] font-bold flex items-center gap-1 shrink-0"
                >
                  <span>🔍</span>
                  <span>{tr('상세')}</span>
                </button>
              )}
              <span className="text-[10px] text-[#ff7043] font-bold shrink-0 flex items-center gap-0.5">
                <span>{tr('사수 변경')}</span>
                <span>➔</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* 사수 포트레이트 */}
            <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 border-[#ff7043] bg-[#1a0f12] flex items-center justify-center">
              {leftTurretHero && getHeroPortraitUrl(leftTurretHero) ? (
                <img
                  src={getHeroPortraitUrl(leftTurretHero)}
                  alt={leftTurretHero.name}
                  className="w-full h-full object-cover"
                />
              ) : leftTurretHero ? (
                <span className="text-xl">{CHARACTER_CLASSES[leftTurretHero.classId]?.skills[0]?.icon || '⚔️'}</span>
              ) : (
                <span className="text-[10px] text-[#6b3524] font-bold">+ {tr('탑승')}</span>
              )}
              <span className="absolute bottom-0.5 right-0.5 text-[7px] font-mono font-black bg-black/85 px-1 rounded text-[#ffd54f]">
                Lv.{leftTurretHero?.level || 1}
              </span>
            </div>

            <div className="min-w-0 flex-1 flex flex-col justify-between py-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-black text-white truncate">
                  {leftTurretHero ? leftTurretHero.name : tr('사수 미배치')}
                </span>
                <span className="text-[8.5px] font-mono text-[#ff8a80] font-bold">
                  {tr('총 ATK')} {leftTurretTotalAtk}
                </span>
              </div>
              <div className="text-[8.5px] font-mono text-[#8b9bb4]">
                {tr('기본')} {leftTurretBaseAtk} + {tr('사수')} {leftTurretHeroAtk} · HP <span className="text-white font-bold">{fortressStats.leftTurretMaxHp.toLocaleString()}</span>
              </div>
              <div className="text-[8px] text-[#ffd54f] truncate">
                {LEFT_TURRET_MODES[leftTurretMode].icon} {tr(LEFT_TURRET_MODES[leftTurretMode].name)} · {tr(LEFT_TURRET_MODES[leftTurretMode].bonusText)}
              </div>
            </div>
          </div>
        </div>

        {/* 🗼 우측 전술 포탑 (전술 지원 / 마나 & 행운 기반 증폭) */}
        <div
          onClick={() => handleOpenModal('right_turret')}
          className="p-2.5 rounded-2xl bg-[#0e1015] border border-[#c8aa6e55] hover:border-[#c8aa6e] cursor-pointer transition-all flex flex-col gap-2 shadow group relative"
        >
          <div className="flex items-center justify-between border-b border-[#c8aa6e33] pb-1">
            <div className="flex items-center gap-1.5 truncate">
              <span className="text-base">🗼</span>
              <span className="font-extrabold text-xs text-white group-hover:text-[#c8aa6e] transition-colors truncate">
                {tr('우측 포탑 (전술 지원)')}
              </span>
              <span className="text-[7.5px] font-bold px-1 py-0.2 rounded bg-[#ef535025] text-[#ef5350] border border-[#ef535055] shrink-0">
                {tr('전열')}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenModal('tower_mode');
                }}
                className="text-[8.5px] px-1.5 py-0.5 rounded bg-[#c8aa6e18] border border-[#c8aa6e55] text-[#ffd54f] hover:bg-[#c8aa6e33] font-bold flex items-center gap-0.5 shrink-0 cursor-pointer"
              >
                <span>⚙️</span>
                <span>{tr('작전모드')}</span>
              </button>
              {rightTurretHero && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setInspectHero({ hero: rightTurretHero, targetSlot: 'right_turret' });
                    SoundManager.getInstance().play('click');
                  }}
                  className="text-[8.5px] px-1.5 py-0.5 rounded bg-[#ffd54f22] border border-[#ffd54f66] text-[#ffd54f] hover:bg-[#ffd54f44] font-bold flex items-center gap-1 shrink-0"
                >
                  <span>🔍</span>
                  <span>{tr('상세')}</span>
                </button>
              )}
              <span className="text-[10px] text-[#c8aa6e] font-bold shrink-0 flex items-center gap-0.5">
                <span>{tr('사수 변경')}</span>
                <span>➔</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* 사수 포트레이트 */}
            <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 border-[#c8aa6e] bg-[#0c1422] flex items-center justify-center">
              {rightTurretHero && getHeroPortraitUrl(rightTurretHero) ? (
                <img
                  src={getHeroPortraitUrl(rightTurretHero)}
                  alt={rightTurretHero.name}
                  className="w-full h-full object-cover"
                />
              ) : rightTurretHero ? (
                <span className="text-xl">{CHARACTER_CLASSES[rightTurretHero.classId]?.skills[0]?.icon || '🔮'}</span>
              ) : (
                <span className="text-[10px] text-[#2c526d] font-bold">+ {tr('탑승')}</span>
              )}
              <span className="absolute bottom-0.5 right-0.5 text-[7px] font-mono font-black bg-black/85 px-1 rounded text-[#ffd54f]">
                Lv.{rightTurretHero?.level || 1}
              </span>
            </div>

            <div className="min-w-0 flex-1 flex flex-col justify-between py-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-black text-white truncate">
                  {rightTurretHero ? rightTurretHero.name : tr('사수 미배치')}
                </span>
                <span className="text-[8.5px] font-mono text-[#80deea] font-bold">
                  MP {rightTurretMaxMp} · LUCK {rightTurretLuck}
                </span>
              </div>
              <div className="text-[8.5px] font-mono text-[#8b9bb4]">
                {tr('전술 스킬 증폭')} · HP <span className="text-white font-bold">{fortressStats.rightTurretMaxHp.toLocaleString()}</span>
              </div>
              <div className="text-[8px] text-[#80deea] truncate">
                {RIGHT_TURRET_MODES[rightTurretMode].icon} {tr(RIGHT_TURRET_MODES[rightTurretMode].name)} · {tr(RIGHT_TURRET_MODES[rightTurretMode].bonusText)}
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* ════════ 4. 📡 수성 오퍼레이터 & 수성 전술 요약 카드 ════════ */}
      <div
        onClick={() => handleOpenModal('operator')}
        className="p-2.5 sm:p-3 rounded-2xl bg-[#140d1a] border border-[#341b38] hover:border-[#ff416c] cursor-pointer transition-all flex flex-col gap-2 shadow group relative"
      >
        <div className="flex items-center justify-between border-b border-[#2d1730] pb-1">
          <div className="flex items-center gap-1.5 truncate">
            <span className="text-base">📡</span>
            <span className="font-extrabold text-xs sm:text-sm text-white group-hover:text-[#ff80ab] transition-colors truncate">
              {tr('수성 오퍼레이터 & 수성 전술')}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {operatorHero && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setInspectHero({ hero: operatorHero, targetSlot: 'operator' });
                  SoundManager.getInstance().play('click');
                }}
                className="text-[9.5px] px-2 py-0.5 rounded bg-[#ff416c22] border border-[#ff416c66] text-[#ff80ab] hover:bg-[#ff416c44] font-bold flex items-center gap-1 shrink-0"
              >
                <span>🔍</span>
                <span>{tr('전술 상세')}</span>
              </button>
            )}
            <span className="text-[10px] sm:text-[11px] text-[#ff80ab] font-bold shrink-0 flex items-center gap-0.5">
              <span>{tr('오퍼레이터 변경')}</span>
              <span>➔</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* 오퍼레이터 포트레이트 */}
          <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden shrink-0 border-2 border-[#ff416c] bg-[#1a0815] flex items-center justify-center">
            {operatorHero && getHeroPortraitUrl(operatorHero) ? (
              <img
                src={getHeroPortraitUrl(operatorHero)}
                alt={operatorHero.name}
                className="w-full h-full object-cover"
              />
            ) : operatorHero ? (
              <span className="text-2xl">{CHARACTER_CLASSES[operatorHero.classId]?.skills[0]?.icon || '👑'}</span>
            ) : (
              <span className="text-xs text-[#6b2540] font-bold">+</span>
            )}
            <span className="absolute bottom-0.5 right-0.5 text-[7px] font-mono font-black bg-black/85 px-1 rounded text-[#ffd54f]">
              Lv.{operatorHero?.level || 1}
            </span>
          </div>

          <div className="min-w-0 flex-1 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 truncate">
                <span className="text-xs font-black text-white truncate">
                  {operatorHero ? operatorHero.name : tr('수성 오퍼레이터 미지정')}
                </span>
                {operatorHero && (
                  <span className="text-[8.5px] font-bold text-[#ffd54f] px-1 py-0.2 rounded bg-[#ffd54f15] border border-[#ffd54f33] font-mono shrink-0">
                    {tr(activeTactic.trait)}
                  </span>
                )}
              </div>
              <span className="text-[9px] text-[#ce93d8] font-mono shrink-0">
                {operatorHero ? tr(CHARACTER_CLASSES[operatorHero.classId]?.name || '') : tr('선택 필요')}
              </span>
            </div>

            {/* 수성 전술 배너 */}
            <div className="p-1.5 rounded-lg bg-black/45 border border-[#ff416c33] flex items-center justify-between gap-1.5 text-[9.5px] sm:text-[10px]">
              <div className="flex items-center gap-1.5 truncate">
                <span className="text-xs shrink-0">{activeTactic.defenseIcon}</span>
                <span className="font-bold text-[#ff80ab] shrink-0">[{tr(activeTactic.defenseSkillName)}]</span>
                <span className="text-[#cfd8e8] truncate">{tr(activeTactic.defenseDesc)}</span>
              </div>
              <span className="font-mono font-bold text-[#ffd54f] shrink-0">
                {Math.round(activeTactic.defensePower * 100)}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ════════ 5. 🔬 방어 전술 타워 연구 연동 배너 ════════ */}
      <div className="p-2.5 rounded-2xl bg-[#09111c] border border-[#1b2b46] flex items-center justify-between gap-2 shadow">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg text-[#ffd54f] shrink-0">🔬</span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
              <span>{tr('영지 침공 방어 전술 타워 연구 연동')}</span>
              <span className="text-[9px] font-mono text-[#ffd54f] shrink-0">{tr('총')} Lv.{totalTowerLv} / 45</span>
            </div>
            <div className="text-[10px] text-[#8b9bb4] truncate">
              {tr('공격 1~3차(화력·화상·중독) · 방어 1~3차(수복·기절·결빙) · 유틸 1~3차(속도%·마나%·행운%)')}
            </div>
          </div>
        </div>

        {onNavigateToTowerResearch && (
          <button
            onClick={onNavigateToTowerResearch}
            className="btn btn-ghost text-[10px] sm:text-[11px] px-2.5 py-1 border border-[#2b4168] text-[#c8aa6e] hover:bg-[#c8aa6e15] shrink-0 font-bold"
          >
            {tr('연구소')} ➔
          </button>
        )}
      </div>

      {/* ════════ 팝업 상세 모달: 거점 용병 선택 또는 포탑 작전 모드 설정 ════════ */}
      {modalType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in select-none">
          <div className="relative w-full max-w-xl bg-[#0d1424] border border-[#243554] rounded-2xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
            {/* 모달 헤더 */}
            <div className="px-4 py-3 bg-gradient-to-r from-[#141e33] to-[#0d1424] border-b border-[#1f2d48] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-xl shrink-0">
                  {modalType === 'barrier' ? '🛡️' : modalType === 'left_turret' ? '🗼' : modalType === 'right_turret' ? '🗼' : modalType === 'tower_mode' ? '⚙️' : '📡'}
                </span>
                <span className="font-extrabold text-sm sm:text-base text-white truncate">
                  {modalType === 'barrier' && tr('차원 보호막 결속자 지정 (탱커 권장)')}
                  {modalType === 'left_turret' && tr('좌측 전술 포탑 사수 지정 (물리 딜러 권장)')}
                  {modalType === 'right_turret' && tr('우측 전술 포탑 사수 지정 (마법/힐러 권장)')}
                  {modalType === 'operator' && tr('수성 오퍼레이터 임명 (전술 조율)')}
                  {modalType === 'tower_mode' && tr('좌/우 전술 포탑 AI 작전 모드 설정')}
                </span>
              </div>
              <button onClick={() => setModalType(null)} className="text-gray-400 hover:text-white p-1 text-lg cursor-pointer transition-colors shrink-0">✕</button>
            </div>

            {modalType === 'tower_mode' ? (
              <div className="p-3.5 flex flex-col gap-4 overflow-y-auto custom-scrollbar">
                {/* 좌측 화력 포탑 작전 모드 */}
                <div className="flex flex-col gap-2">
                  <div className="text-xs font-extrabold text-[#ff7043] flex items-center gap-1.5">
                    <span>🗼</span>
                    <span>{tr('좌측 전술 포탑 (화력 공세) 작전 모드')}</span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {(['focus_bombard', 'slow_field', 'balanced'] as LeftTurretMode[]).map((mId) => {
                      const meta = LEFT_TURRET_MODES[mId];
                      const isSel = tempLeftMode === mId;
                      return (
                        <button
                          key={mId}
                          type="button"
                          onClick={() => {
                            setTempLeftMode(mId);
                            SoundManager.getInstance().play('click');
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            isSel
                              ? 'bg-[#2a1218] border-[#ff7043] shadow-[0_0_12px_rgba(255,112,67,0.35)]'
                              : 'bg-[#101624] border-[#1e2c44] hover:border-[#ff7043]/60'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-white flex items-center gap-1.5">
                              <span>{meta.icon}</span>
                              <span>{tr(meta.name)}</span>
                            </span>
                            <span className="text-[10px] font-mono font-bold" style={{ color: isSel ? '#38ef7d' : '#8b9bb4' }}>
                              {isSel ? tr('✓ 선택됨') : tr('선택')}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#cfd8e8] mt-1">{tr(meta.desc)}</div>
                          <div className="text-[10px] font-mono text-[#ffd54f] mt-1">✦ {tr(meta.bonusText)}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 우측 전술 지원 포탑 작전 모드 */}
                <div className="flex flex-col gap-2">
                  <div className="text-xs font-extrabold text-[#c8aa6e] flex items-center gap-1.5">
                    <span>🗼</span>
                    <span>{tr('우측 전술 포탑 (전술 지원) 작전 모드')}</span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {(['barrier_regen', 'sanctuary_heal', 'fortress_guard'] as RightTurretMode[]).map((mId) => {
                      const meta = RIGHT_TURRET_MODES[mId];
                      const isSel = tempRightMode === mId;
                      return (
                        <button
                          key={mId}
                          type="button"
                          onClick={() => {
                            setTempRightMode(mId);
                            SoundManager.getInstance().play('click');
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            isSel
                              ? 'bg-[#1b1a10] border-[#c8aa6e] shadow-[0_0_12px_rgba(200,170,110,0.35)]'
                              : 'bg-[#101624] border-[#1e2c44] hover:border-[#c8aa6e]/60'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-white flex items-center gap-1.5">
                              <span>{meta.icon}</span>
                              <span>{tr(meta.name)}</span>
                            </span>
                            <span className="text-[10px] font-mono font-bold" style={{ color: isSel ? '#38ef7d' : '#8b9bb4' }}>
                              {isSel ? tr('✓ 선택됨') : tr('선택')}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#cfd8e8] mt-1">{tr(meta.desc)}</div>
                          <div className="text-[10px] font-mono text-[#80deea] mt-1">✦ {tr(meta.bonusText)}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
            <div className="p-3.5 flex flex-col gap-3 overflow-y-auto custom-scrollbar">
              <div className="text-xs text-[#9bb0ce] bg-[#070b14] p-3 rounded-xl border border-[#162238] leading-relaxed">
                {modalType === 'barrier' && (
                  <span>
                    🛡️ {tr('성벽 결속 유닛은 보호막 내구도와 방어력을 대폭 증폭시키며, 전투 턴을 가져 정상 턴을 진행할 때마다 공격력의 25%만큼 성벽(차원 왜곡 보호막)을 수복 치유합니다. 이 행위는 힐로 인정되어 피버 배지를 획득합니다.')}
                  </span>
                )}
                {modalType === 'left_turret' && (
                  <span>
                    🗼 {tr('좌측 타워에 탑승한 사수는 타워의 생존/속도 스탯을 바탕으로 자신의 공격력과 스킬로 공격합니다. 기본 공격 버프가 발동됩니다.')}
                  </span>
                )}
                {modalType === 'right_turret' && (
                  <span>
                    🗼 {tr('우측 타워에 탑승한 사수는 타워의 생존/속도 스탯을 바탕으로 자신의 공격력과 스킬로 공격합니다. 전술 스킬 버프가 발동됩니다.')}
                  </span>
                )}
                {modalType === 'operator' && (
                  <span>
                    📡 {tr('오퍼레이터의 성향(8종)과 클래스(6종)에 따라 영지의 핵심 수성 전술이 발동됩니다.')}
                  </span>
                )}
              </div>

              {/* 보유 용병 리스트 */}
              <div className="flex items-center justify-between text-xs sm:text-sm font-bold text-white px-0.5">
                <span>{tr('보유 용병 선택 (포트레이트 또는 카드 클릭)')}</span>
                <span className="text-xs text-[#8b9bb4] font-normal">{allAvailableHeroes.length}{tr('명 보유')}</span>
              </div>
              <div className="flex flex-col gap-2 max-h-[56vh] overflow-y-auto custom-scrollbar pr-1">
                {allAvailableHeroes.map(h => {
                  const isCurrentBarrier = tempBarrierHeroId === h.id;
                  const isCurrentLeft = tempLeftTurretHeroId === h.id;
                  const isCurrentRight = tempRightTurretHeroId === h.id;
                  const isCurrentOp = tempOperatorId === h.id;

                  const isOccupiedElsewhere =
                    (modalType === 'barrier' && (isCurrentLeft || isCurrentRight || isCurrentOp)) ||
                    (modalType === 'left_turret' && (isCurrentBarrier || isCurrentRight || isCurrentOp)) ||
                    (modalType === 'right_turret' && (isCurrentBarrier || isCurrentLeft || isCurrentOp)) ||
                    (modalType === 'operator' && (isCurrentBarrier || isCurrentLeft || isCurrentRight));

                  const isSelectedForThis =
                    (modalType === 'barrier' && isCurrentBarrier) ||
                    (modalType === 'left_turret' && isCurrentLeft) ||
                    (modalType === 'right_turret' && isCurrentRight) ||
                    (modalType === 'operator' && isCurrentOp);

                  const cls = CHARACTER_CLASSES[h.classId];
                  const imgUrl = getHeroPortraitUrl(h);

                  return (
                    <div
                      key={h.id}
                      onClick={() => {
                        if (isOccupiedElsewhere) return;
                        if (!modalType) return;
                        setInspectHero({ hero: h, targetSlot: modalType });
                        SoundManager.getInstance().play('click');
                      }}
                      className={`p-3 sm:p-3.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                        isOccupiedElsewhere
                          ? 'bg-[#10141d]/50 border-[#1f2638] opacity-45 cursor-not-allowed'
                          : isSelectedForThis
                          ? 'bg-[#0f2a42] border-[#c8aa6e] shadow-[0_0_14px_rgba(200, 170, 110,0.45)]'
                          : 'bg-[#12141a] border-[#1e2a40] hover:border-[#c8aa6e]/60 hover:bg-[#151a24]'
                      }`}
                    >
                      <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                        {/* 포트레이트 (크기 확대) */}
                        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden shrink-0 border-2 border-[#2a3f64] bg-[#080d16] flex items-center justify-center shadow-md">
                          {imgUrl ? (
                            <img src={imgUrl} alt={h.name} className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-2xl">{cls?.skills?.[0]?.icon || '⚔️'}</span>
                          )}
                          <span className="absolute bottom-0.5 right-0.5 text-[8px] sm:text-[9px] font-mono font-bold bg-black/85 px-1.5 py-0.5 rounded text-[#ffd54f]">
                            Lv.{h.level}
                          </span>
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm sm:text-base font-extrabold text-white truncate">{h.name}</span>
                            <span className="text-[10px] sm:text-[11px] font-mono px-1.5 py-0.5 rounded bg-[#ffd54f15] text-[#ffd54f] border border-[#ffd54f33]">
                              {tr(h.trait || '균형잡힌 정예')}
                            </span>
                            {isOccupiedElsewhere && (
                              <span className="text-[9px] sm:text-[10px] px-2 py-0.5 rounded bg-red-950/40 text-red-300 border border-red-800/40 font-bold">
                                {tr('타 거점 배치 중')}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#8b9bb4] truncate font-mono">
                            <span className="text-[#c8aa6e] font-bold">{tr(cls?.name || '')}</span> · ⚔️{h.stats.atk} · 🛡️{h.stats.def} · ❤️{h.maxHp.toLocaleString()}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!modalType) return;
                            setInspectHero({ hero: h, targetSlot: modalType });
                            SoundManager.getInstance().play('click');
                          }}
                          className="px-3 py-2 rounded-xl bg-[#c8aa6e18] border border-[#c8aa6e55] hover:bg-[#c8aa6e33] text-[#c8aa6e] text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <span>🔍</span>
                          <span>{tr('상세/전술')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isOccupiedElsewhere) return;
                            if (modalType === 'barrier') setTempBarrierHeroId(h.id);
                            else if (modalType === 'left_turret') setTempLeftTurretHeroId(h.id);
                            else if (modalType === 'right_turret') setTempRightTurretHeroId(h.id);
                            else if (modalType === 'operator') setTempOperatorId(h.id);
                            SoundManager.getInstance().play('equip');
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            isSelectedForThis
                              ? 'bg-[#38ef7d22] border-[#38ef7d] text-[#38ef7d]'
                              : isOccupiedElsewhere
                              ? 'bg-[#10141d] border-[#1f2638] text-[#607d8b]'
                              : 'bg-[#c8aa6e22] border-[#c8aa6e88] text-white hover:bg-[#c8aa6e44]'
                          }`}
                        >
                          {isSelectedForThis ? tr('✓ 선택됨') : isOccupiedElsewhere ? tr('배치불가') : tr('선택')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            )}

            {/* 모달 풋터 */}
            <div className="px-4 py-3 bg-[#0a0f1d] border-t border-[#1f2d48] flex items-center justify-end gap-2.5 shrink-0">
              <button onClick={() => setModalType(null)} className="btn btn-ghost text-xs sm:text-sm px-4 py-2 text-[#8b9bb4]">
                {tr('취소')}
              </button>
              <button onClick={handleSaveModal} className="btn btn-primary text-xs sm:text-sm px-6 py-2 font-bold cursor-pointer">
                {tr('배치 저장')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ════════ 6. 🔍 거점 탑승 & 성향·클래스 전술 상세 분석 모달 ════════ */}
      {inspectHero && (() => {
        const h = inspectHero.hero;
        const targetSlot = inspectHero.targetSlot;
        const cls = CHARACTER_CLASSES[h.classId] || CHARACTER_CLASSES['sharpshooter'] || CHARACTER_CLASSES['squire'];
        const tactic = resolveSiegeTactic(h.trait, cls?.role);
        const imgUrl = getHeroPortraitUrl(h);

        const slotMeta = {
          barrier: {
            name: tr('차원 왜곡 보호막'),
            roleLabel: tr('수호 결속자 (탱커 권장)'),
            icon: '🛡️',
            color: '#c8aa6e',
            bgColor: '#c8aa6e18',
            borderColor: '#c8aa6e77',
            badge: tr('후열 방어선 (내구&방어 대폭 증폭)')
          },
          left_turret: {
            name: tr('좌측 공격 포탑'),
            roleLabel: tr('화력 공세 사수 (물리 딜러 권장)'),
            icon: '🗼',
            color: '#ff7043',
            bgColor: '#ff704318',
            borderColor: '#ff704377',
            badge: tr('전열 거점 (포탑+사수 화력 합산 및 요격)')
          },
          right_turret: {
            name: tr('우측 전술 포탑'),
            roleLabel: tr('전술 방호 사수 (마법/힐러 권장)'),
            icon: '🗼',
            color: '#ffd54f',
            bgColor: '#ffd54f18',
            borderColor: '#ffd54f77',
            badge: tr('전열 거점 (마나&행운 전술 스킬 증폭)')
          },
          operator: {
            name: tr('수성 오퍼레이터'),
            roleLabel: tr('전술 사령관 (전황 전략 지휘)'),
            icon: '📡',
            color: '#ff416c',
            bgColor: '#ff416c18',
            borderColor: '#ff416c77',
            badge: tr('사령탑 (성향×클래스 고유 수성 전술)')
          }
        }[targetSlot];

        // 1. 차원 보호막 수치 계산
        const baseBarrierHp = 2500 + gateLevel * 250 + totalTowerLv * 210;
        const barrierHpBonus = Math.round(h.maxHp * 0.35 * (1.0 + (tacticalTower.defense?.tier1 || 0) * 0.24));
        const finalBarrierHp = baseBarrierHp + barrierHpBonus;

        const baseBarrierDef = 25 + gateLevel * 2 + (tacticalTower.defense?.tier3 || 0) * 10;
        const barrierDefBonus = Math.round(h.stats.def * 0.5);
        const rawFinalBarrierDef = baseBarrierDef + barrierDefBonus;
        const finalBarrierDef = equippedBarrierModule?.id === 'thorn_reflect'
          ? Math.max(10, Math.round(rawFinalBarrierDef * 0.90))
          : rawFinalBarrierDef;

        // 2. 좌측 포탑 수치 계산
        const baseTurretHp = 400 + gateLevel * 100 + totalTowerLv * 126;
        const baseTurretDef = 20 + gateLevel * 2 + (tacticalTower.defense?.tier1 || 0) * 5;
        const turretSpd = 12 + Math.round((tacticalTower.utility?.tier1 || 0) * 2.5);
        const leftTurretBaseAtk = 90 + gateLevel * 12 + (tacticalTower.attack?.tier1 || 0) * 24;
        const finalLeftTurretAtk = leftTurretBaseAtk + h.stats.atk;

        // 3. 우측 포탑 수치 계산
        const rightTurretBaseMp = 120;
        const finalRightTurretMp = rightTurretBaseMp + h.maxMp;
        const rightTurretBaseLuck = 10 + Math.round((tacticalTower.utility?.tier3 || 0) * 3.6);
        const finalRightTurretLuck = rightTurretBaseLuck + h.stats.luck;

        // 현재 이미 배정된 상태인지 판정
        const isCurrentBarrier = (modalType ? tempBarrierHeroId === h.id : deck.barrierHeroId === h.id);
        const isCurrentLeft = (modalType ? tempLeftTurretHeroId === h.id : deck.leftTurretHeroId === h.id);
        const isCurrentRight = (modalType ? tempRightTurretHeroId === h.id : deck.rightTurretHeroId === h.id);
        const isCurrentOp = (modalType ? tempOperatorId === h.id : deck.operatorHeroId === h.id);

        const isCurrentlyAssignedToThis =
          (targetSlot === 'barrier' && isCurrentBarrier) ||
          (targetSlot === 'left_turret' && isCurrentLeft) ||
          (targetSlot === 'right_turret' && isCurrentRight) ||
          (targetSlot === 'operator' && isCurrentOp);

        const handleConfirmDeploy = () => {
          if (modalType) {
            if (targetSlot === 'barrier') setTempBarrierHeroId(h.id);
            else if (targetSlot === 'left_turret') setTempLeftTurretHeroId(h.id);
            else if (targetSlot === 'right_turret') setTempRightTurretHeroId(h.id);
            else if (targetSlot === 'operator') setTempOperatorId(h.id);
          } else {
            gm.setDefenseDeck({
              ...deck,
              barrierHeroId: targetSlot === 'barrier' ? h.id : deck.barrierHeroId,
              leftTurretHeroId: targetSlot === 'left_turret' ? h.id : deck.leftTurretHeroId,
              rightTurretHeroId: targetSlot === 'right_turret' ? h.id : deck.rightTurretHeroId,
              operatorHeroId: targetSlot === 'operator' ? h.id : (deck.operatorHeroId || h.id),
            });
          }
          SoundManager.getInstance().play('equip');
          setInspectHero(null);
        };

        const roleKoreanMap: Record<string, string> = {
          tank: tr('탱커 (방어 수호)'),
          dealer_phy: tr('물리 딜러 (근접 타격)'),
          gunner: tr('사수 (원거리 사격)'),
          dealer_mag: tr('마법 딜러 (비전 폭격)'),
          healer: tr('힐러 (생명 치유)'),
          berserker: tr('버서커 (광폭 공격)'),
        };

        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 bg-black/85 backdrop-blur-md animate-fade-in select-none">
            <div
              className="relative w-full max-w-lg bg-[#0a0f1d] border-2 rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
              style={{ borderColor: slotMeta.color }}
            >
              {/* 모달 상단 헤더 */}
              <div
                className="px-4 py-3 border-b flex items-center justify-between"
                style={{ backgroundColor: slotMeta.bgColor, borderColor: slotMeta.borderColor }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-2xl">{slotMeta.icon}</span>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-white flex items-center gap-2 truncate">
                      <span>[{slotMeta.name}] {tr('결속 및 전술 상세 분석')}</span>
                    </div>
                    <div className="text-[10px] text-[#cfd8e8] truncate">
                      {slotMeta.roleLabel} · {slotMeta.badge}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectHero(null)}
                  className="text-gray-400 hover:text-white p-1 text-lg font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* 모달 스크롤 바디 */}
              <div className="p-3.5 flex flex-col gap-3 overflow-y-auto custom-scrollbar text-xs">

                {/* 1. 용병 프로필 요약 카드 */}
                <div className="p-3 rounded-xl bg-[#0e1628] border border-[#1f2d48] flex items-center gap-3">
                  <div className="relative w-16 h-16 rounded-xl overflow-hidden shrink-0 border-2 border-[#c8aa6e] bg-[#070b14] flex items-center justify-center shadow-lg">
                    {imgUrl ? (
                      <img src={imgUrl} alt={h.name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-3xl">{cls?.skills?.[0]?.icon || '⚔️'}</span>
                    )}
                    <span className="absolute bottom-0 right-0 text-[8px] font-mono font-black bg-black/85 px-1 rounded text-[#ffd54f]">
                      Lv.{h.level}
                    </span>
                    <span className="absolute top-0 left-0 text-[7px] font-bold bg-[#ffd54f] text-black px-1 rounded uppercase">
                      {h.grade}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="text-sm font-black text-white truncate">{h.name}</span>
                        <span className="text-[10px] font-bold text-[#80deea]">({tr(cls?.name || '')})</span>
                      </div>
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#ffd54f15] text-[#ffd54f] border border-[#ffd54f33] shrink-0">
                        {tr(h.trait || '균형잡힌 정예')}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-[#8b9bb4] mt-0.5">
                      {tr('직업 역할')}: <strong className="text-white">{roleKoreanMap[cls?.role || 'tank'] || cls?.role}</strong>
                    </div>

                    {/* 스탯 미니 바 */}
                    <div className="grid grid-cols-3 gap-1.5 mt-2 bg-[#080d18] p-1.5 rounded-lg border border-[#162238] text-[9.5px] font-mono">
                      <div>HP <strong className="text-white">{h.maxHp.toLocaleString()}</strong></div>
                      <div>MP <strong className="text-[#64b5f6]">{h.maxMp}</strong></div>
                      <div>ATK <strong className="text-[#ff8a80]">{h.stats.atk}</strong></div>
                      <div>DEF <strong className="text-[#81c784]">{h.stats.def}</strong></div>
                      <div>SPD <strong className="text-[#ffd54f]">{h.stats.spd}</strong></div>
                      <div>LUCK <strong className="text-[#ce93d8]">{h.stats.luck}</strong></div>
                    </div>
                  </div>
                </div>

                {/* 2. 🌟 클래스 × 성향 고유 전술 시스템 (핵심!) */}
                <div className="p-3 rounded-xl bg-gradient-to-br from-[#1b1026] via-[#140c1e] to-[#0c0814] border border-[#ab47bc44] flex flex-col gap-2 shadow">
                  <div className="flex items-center justify-between border-b border-[#ab47bc33] pb-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base">🌟</span>
                      <span className="font-extrabold text-xs text-[#e1bee7]">
                        {tr('클래스')}({tr(cls?.name || '')}) × {tr('성향')}({tr(h.trait || '균형잡힌 정예')}) {tr('고유 전술')}
                      </span>
                    </div>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-[#ab47bc25] text-[#ce93d8] border border-[#ab47bc55] font-mono">
                      {tr(tactic.name)}
                    </span>
                  </div>

                  {/* 수성 전술 (방어 핵심) */}
                  <div className="p-2 rounded-lg bg-[#0b0712] border border-[#ff416c44] flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-[#ff80ab] flex items-center gap-1.5">
                        <span className="text-sm">{tactic.defenseIcon}</span>
                        <span>[{tr('수성 핵심 전술')}] {tr(tactic.defenseSkillName)}</span>
                      </span>
                      <span className="text-[9px] font-mono font-bold text-[#ffd54f] bg-[#ffd54f18] px-1.5 py-0.2 rounded border border-[#ffd54f33]">
                        {tr('계수')} {Math.round(tactic.defensePower * 100)}%
                      </span>
                    </div>
                    <p className="text-[10px] text-[#cfd8e8] leading-relaxed">
                      {tr(tactic.defenseDesc)}
                    </p>
                  </div>

                  {/* 공성 침공 전술 (공격 시) */}
                  <div className="p-2 rounded-lg bg-[#080d16] border border-[#c8aa6e33] flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-[#c8aa6e] flex items-center gap-1.5">
                        <span className="text-sm">{tactic.siegeIcon}</span>
                        <span>[{tr('공성 침공 전술')}] {tr(tactic.siegeSkillName)}</span>
                      </span>
                      <span className="text-[9px] font-mono font-bold text-[#ffd54f] bg-[#ffd54f18] px-1.5 py-0.2 rounded border border-[#ffd54f33]">
                        {tr('계수')} {Math.round(tactic.siegePower * 100)}%
                      </span>
                    </div>
                    <p className="text-[10px] text-[#8b9bb4] leading-relaxed">
                      {tr(tactic.siegeDesc)}
                    </p>
                  </div>
                </div>

                {/* 3. 📊 거점 탑승 시 최종 스펙 비교 (Before ➔ After) */}
                <div
                  className="p-3 rounded-xl border flex flex-col gap-2.5 shadow"
                  style={{ backgroundColor: slotMeta.bgColor, borderColor: slotMeta.borderColor }}
                >
                  <div className="flex items-center justify-between border-b pb-1.5" style={{ borderColor: slotMeta.borderColor }}>
                    <div className="flex items-center gap-1.5 font-black text-xs text-white">
                      <span>📊</span>
                      <span>[{slotMeta.name}] {tr('탑승 시 최종 수치 변화')}</span>
                    </div>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded font-mono" style={{ color: slotMeta.color, backgroundColor: '#00000088' }}>
                      {targetSlot === 'barrier' ? tr('후열 엄호 수호') : targetSlot === 'left_turret' ? tr('전열 화력 포격') : targetSlot === 'right_turret' ? tr('전열 전술 지원') : tr('전황 총괄 지휘')}
                    </span>
                  </div>

                  {/* 세부 슬롯별 수치 비교표 */}
                  {targetSlot === 'barrier' && (
                    <div className="flex flex-col gap-2 text-[10.5px]">
                      <div className="text-[#80deea] text-[10px] leading-relaxed">
                        🛡️ {tr('차원 보호막에 결속되어 후열에서 영지를 엄호합니다. 수호자는 직접 공격하지 않는 대신 자신의 MaxHP(35% 증폭 반영)와 방어력(50%)을 영지 전체 보호막에 가산하여 철벽을 형성합니다.')}
                      </div>

                      <div className="grid grid-cols-2 gap-2 bg-black/60 p-2.5 rounded-xl border border-[#c8aa6e33]">
                        {/* HP 비교 */}
                        <div className="flex flex-col gap-1 border-r border-[#c8aa6e22] pr-2">
                          <span className="text-[10px] font-bold text-[#8b9bb4]">{tr('보호막 총 내구도 (HP)')}</span>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-[11px] text-[#546e7a] line-through font-mono">{baseBarrierHp.toLocaleString()}</span>
                            <span className="text-sm font-black text-white font-mono">{finalBarrierHp.toLocaleString()}</span>
                          </div>
                          <span className="text-[9.5px] font-bold text-[#38ef7d] font-mono">
                            ▲ +{barrierHpBonus.toLocaleString()} HP {tr('증폭!')}
                          </span>
                        </div>

                        {/* DEF 비교 */}
                        <div className="flex flex-col gap-1 pl-1">
                          <span className="text-[10px] font-bold text-[#8b9bb4]">{tr('보호막 방어력 (DEF)')}</span>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-[11px] text-[#546e7a] line-through font-mono">{baseBarrierDef}</span>
                            <span className="text-sm font-black text-white font-mono">{finalBarrierDef}</span>
                          </div>
                          <span className="text-[9.5px] font-bold text-[#38ef7d] font-mono">
                            ▲ +{barrierDefBonus} DEF {tr('증폭!')}
                          </span>
                        </div>
                      </div>

                      <div className="p-2 rounded-lg bg-[#0e1726] border border-[#38ef7d33] text-[10px] leading-relaxed">
                        <strong className="text-[#38ef7d]">💖 {tr('성벽 수복 및 치유 피버')}:</strong>
                        <div className="text-[#cfd8e8] mt-0.5">
                          {tr('성벽 결속 유닛은 전투 턴을 가지며, 정상 턴을 진행할 때마다 자신의 공격력의 25%만큼 성벽(차원 왜곡 보호막)을 수복 치유합니다. 이 행위는 힐로 인정되어 피버 배지를 획득합니다.')}
                        </div>
                      </div>

                      <div className="text-[9px] text-[#8b9bb4] flex items-center gap-1">
                        <span>ℹ️</span>
                        <span>{tr('성벽은 후열(Back Row) 판정으로, 전열 포탑들이 건재할 경우 전열 관통/후열 저격 스킬을 제외한 일반 공격으로부터 엄호받습니다.')}</span>
                      </div>
                    </div>
                  )}

                  {targetSlot === 'left_turret' && (
                    <div className="flex flex-col gap-2 text-[10.5px]">
                      <div className="text-[#ffab91] text-[10px] leading-relaxed">
                        🗼 {tr('좌측 전술 포탑에 탑승하여 전열 요격을 전담합니다. 포탑 기본 공격력에 사수의 공격력(ATK 100%)이 합산되며, 매 턴 타워 요격 사격과 사수의 공격 스킬을 구사합니다.')}
                      </div>

                      <div className="grid grid-cols-2 gap-2 bg-black/60 p-2.5 rounded-xl border border-[#ff704333]">
                        {/* ATK 비교 */}
                        <div className="flex flex-col gap-1 border-r border-[#ff704322] pr-2">
                          <span className="text-[10px] font-bold text-[#8b9bb4]">{tr('포탑 총 공격력 (ATK)')}</span>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-[11px] text-[#546e7a] line-through font-mono">{leftTurretBaseAtk}</span>
                            <span className="text-sm font-black text-white font-mono">{finalLeftTurretAtk}</span>
                          </div>
                          <span className="text-[9.5px] font-bold text-[#ff7043] font-mono">
                            ▲ +{h.stats.atk} {tr('사수 공격력 합산!')}
                          </span>
                        </div>

                        {/* 포탑 생존 스펙 */}
                        <div className="flex flex-col gap-1 pl-1 font-mono text-[10px]">
                          <span className="text-[#8b9bb4]">{tr('포탑 내구 & 속도')}</span>
                          <div>HP: <strong className="text-white">{baseTurretHp.toLocaleString()}</strong></div>
                          <div>DEF: <strong className="text-[#81c784]">{baseTurretDef}</strong> · SPD: <strong className="text-[#ffd54f]">{turretSpd}</strong></div>
                        </div>
                      </div>

                      <div className="p-2 rounded-lg bg-[#0e0a12] border border-[#ff704322] text-[9.5px]">
                        <strong className="text-[#ffd54f]">🗼 {tr('포탑 구사 스킬')}:</strong>
                        <div className="text-[#cfd8e8] mt-0.5">
                          · [{tr('기본 사격')}] {tr('포탑 요격 사격 (화력 버프 적용)')}<br />
                          · [{tr('사수 스킬')}] {cls?.skills?.map(s => tr(s.name)).join(', ') || tr('기본 공격')}
                        </div>
                      </div>

                      <div className="text-[9px] text-[#8b9bb4] flex items-center gap-1">
                        <span>ℹ️</span>
                        <span>{tr('포탑은 전열(Front Row) 판정으로, 적의 전열 특화 스킬 대상이 되며 후열의 성벽을 방패처럼 보호합니다.')}</span>
                      </div>
                    </div>
                  )}

                  {targetSlot === 'right_turret' && (
                    <div className="flex flex-col gap-2 text-[10.5px]">
                      <div className="text-[#fff59d] text-[10px] leading-relaxed">
                        🗼 {tr('우측 전술 포탑에 탑승하여 전열 지원 및 디버프를 전담합니다. 포탑에 사수의 마나(MaxMP)와 행운(LUCK)이 가산되어 성벽/포탑 긴급 수복 및 전술 스킬 발동을 극대화합니다.')}
                      </div>

                      <div className="grid grid-cols-2 gap-2 bg-black/60 p-2.5 rounded-xl border border-[#ffd54f33]">
                        {/* MP 비교 */}
                        <div className="flex flex-col gap-1 border-r border-[#ffd54f22] pr-2">
                          <span className="text-[10px] font-bold text-[#8b9bb4]">{tr('포탑 최대 마나 (MP)')}</span>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-[11px] text-[#546e7a] line-through font-mono">{rightTurretBaseMp}</span>
                            <span className="text-sm font-black text-[#64b5f6] font-mono">{finalRightTurretMp}</span>
                          </div>
                          <span className="text-[9.5px] font-bold text-[#64b5f6] font-mono">
                            ▲ +{h.maxMp} {tr('사수 마나 합산!')}
                          </span>
                        </div>

                        {/* LUCK 비교 */}
                        <div className="flex flex-col gap-1 pl-1">
                          <span className="text-[10px] font-bold text-[#8b9bb4]">{tr('포탑 행운 (LUCK)')}</span>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-[11px] text-[#546e7a] line-through font-mono">{rightTurretBaseLuck}</span>
                            <span className="text-sm font-black text-[#ce93d8] font-mono">{finalRightTurretLuck}</span>
                          </div>
                          <span className="text-[9.5px] font-bold text-[#ce93d8] font-mono">
                            ▲ +{h.stats.luck} {tr('사수 행운 합산!')}
                          </span>
                        </div>
                      </div>

                      <div className="p-2 rounded-lg bg-[#0a1018] border border-[#ffd54f22] text-[9.5px]">
                        <strong className="text-[#ffd54f]">🗼 {tr('포탑 구사 스킬')}:</strong>
                        <div className="text-[#cfd8e8] mt-0.5">
                          · [{tr('기본 사격')}] {tr('성역 결계 사격 (방호 마력 방출)')}<br />
                          · [{tr('사수 스킬')}] {cls?.skills?.map(s => tr(s.name)).join(', ') || tr('전술 지원')}
                        </div>
                      </div>

                      <div className="text-[9px] text-[#8b9bb4] flex items-center gap-1">
                        <span>ℹ️</span>
                        <span>{tr('우측 포탑은 전열(Front Row)에서 높은 마나와 행운으로 침입자에게 감속/결빙/기절 디버프를 가하고 성벽을 치유합니다.')}</span>
                      </div>
                    </div>
                  )}

                  {targetSlot === 'operator' && (
                    <div className="flex flex-col gap-2 text-[10.5px]">
                      <div className="text-[#f48fb1] text-[10px] leading-relaxed">
                        📡 {tr('수성 사령탑으로 임명되어 매 4턴마다 영지 전체 부대에 전술 명령을 하달합니다. 오퍼레이터의 성향과 클래스 역할이 영지의 방어 전략 성패를 결정짓습니다.')}
                      </div>

                      <div className="bg-black/60 p-2.5 rounded-xl border border-[#ff416c33] flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white flex items-center gap-1.5">
                            <span>{tactic.defenseIcon}</span>
                            <span>{tr(tactic.defenseSkillName)}</span>
                          </span>
                          <span className="text-[9.5px] font-mono font-bold text-[#ffd54f]">
                            {tr('매 4턴 자동 하달')}
                          </span>
                        </div>
                        <p className="text-[10px] text-[#cfd8e8]">
                          {tr(tactic.defenseDesc)}
                        </p>
                      </div>

                      <div className="text-[9px] text-[#8b9bb4] flex items-center gap-1">
                        <span>ℹ️</span>
                        <span>{tr('오퍼레이터는 전장에 직접 전투원으로 서지 않으며, 안전한 사령실에서 아군 방어 부대 전체에 버프를 부여하고 적을 약화시킵니다.')}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 4. 용병 보유 스킬 목록 */}
                <div className="p-3 rounded-xl bg-[#0b101c] border border-[#1b273d] flex flex-col gap-2">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <span>⚔️</span>
                    <span>{h.name}{tr('의 고유 전투 스킬')}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {(cls?.skills || []).map((sk, idx) => (
                      <div key={`${sk.id}_${idx}`} className="p-2 rounded-lg bg-[#070b14] border border-[#162238] flex flex-col gap-0.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white text-[11px] flex items-center gap-1">
                            <GameIcon name={sk.id} icon={sk.icon} size={14} />
                            <span>{tr(sk.name)}</span>
                          </span>
                          <span className="text-[9px] font-mono text-[#64b5f6]">{sk.manaCost} MP</span>
                        </div>
                        <span className="text-[9.5px] text-[#8b9bb4] line-clamp-2 leading-relaxed">{tr(sk.description)}</span>
                      </div>
                    ))}
                  </div>
                </div>

              </div>

              {/* 모달 하단 버튼 */}
              <div className="px-4 py-2.5 bg-[#070b14] border-t border-[#1a253a] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setInspectHero(null)}
                  className="btn btn-ghost text-xs px-3.5 py-1.5 text-[#8b9bb4] cursor-pointer"
                >
                  {tr('닫기')}
                </button>

                <button
                  type="button"
                  onClick={handleConfirmDeploy}
                  className="btn btn-primary text-xs px-5 py-2 font-bold flex items-center gap-1.5 shadow-lg cursor-pointer"
                  style={{ backgroundColor: slotMeta.color, color: targetSlot === 'right_turret' ? '#000' : '#fff' }}
                >
                  <span>{slotMeta.icon}</span>
                  <span>{isCurrentlyAssignedToThis ? tr('현재 거점에 배치됨 (확정)') : `${tr('이 용병을')} [${slotMeta.name}]${tr('에 배치')}`}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ════════ 7. 🔮 성벽 코어 모듈 커스터마이징 모달 ════════ */}
      {showModuleModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in select-none">
          <div className="relative w-full max-w-2xl bg-[#0d1424] border border-[#ab47bc66] rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
            <div className="px-4 py-3 bg-gradient-to-r from-[#1f122a] to-[#0d1424] border-b border-[#ab47bc33] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">🔮</span>
                <div>
                  <div className="font-extrabold text-sm sm:text-base text-white">
                    {tr('성벽 코어 모듈(Barrier Module) 1슬롯 커스터마이징')}
                  </div>
                  <div className="text-[10.5px] text-[#ce93d8]">
                    {tr('성벽에 1개의 전략 코어 모듈을 장착하여 반사·과충전·은폐·자가수복·자폭 기믹을 부여합니다. (교체 무료)')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModuleModal(false)}
                className="text-gray-400 hover:text-white p-1 text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3.5 flex flex-col gap-2.5 overflow-y-auto custom-scrollbar">
              {BARRIER_MODULE_LIST.map((mod) => {
                const prog = barrierModules[mod.id];
                const isUnlockedMod = Boolean(prog?.unlocked);
                const curLv = isUnlockedMod ? ((prog?.level || 1) as 1 | 2 | 3) : 0;
                const isEquipped = equippedBarrierModule?.id === mod.id;
                const cost = getBarrierModuleCost(mod.id, curLv);
                const isMaxMod = curLv >= 3;

                const resMeta: Record<string, { icon: string; name: string }> = {
                  gold: { icon: '🪙', name: '골드' },
                  ether: { icon: '✨', name: '에테르' },
                  crystal: { icon: '🔮', name: '마법수정' },
                  void_shard: { icon: '🌌', name: '공허파편' },
                  wood: { icon: '🪵', name: '목재' },
                  stone: { icon: '🪨', name: '석재' },
                  iron: { icon: '⚙️', name: '철광' },
                  herb: { icon: '🌿', name: '약초' },
                  leather: { icon: '🧱', name: '가죽' },
                  silk: { icon: '🧵', name: '실크' },
                  coal: { icon: '⚫', name: '석탄' },
                  bone: { icon: '🦴', name: '뼈' },
                };

                let canAffordMod = true;
                for (const [rK, amt] of Object.entries(cost)) {
                  if ((state.resources[rK as keyof GameResources] || 0) < (amt as number)) {
                    canAffordMod = false;
                    break;
                  }
                }

                return (
                  <div
                    key={mod.id}
                    className={`p-3 rounded-xl border flex flex-col gap-2 transition-all ${
                      isEquipped
                        ? 'bg-[#171224] border-2 shadow-lg'
                        : 'bg-[#0a101d] border-[#1c2a42]'
                    }`}
                    style={isEquipped ? { borderColor: mod.accentColor } : undefined}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className="text-2xl p-1.5 rounded-xl border shrink-0"
                          style={{ backgroundColor: `${mod.accentColor}18`, borderColor: `${mod.accentColor}44` }}
                        >
                          {mod.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-extrabold text-sm text-white">{tr(mod.name)}</span>
                            {isUnlockedMod ? (
                              <span
                                className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded"
                                style={{ backgroundColor: `${mod.accentColor}22`, color: mod.accentColor }}
                              >
                                Lv.{curLv} / 3
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#263238] text-[#90a4ae]">
                                {tr('미제작')}
                              </span>
                            )}
                            {isEquipped && (
                              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#38ef7d22] text-[#38ef7d] border border-[#38ef7d55]">
                                ✓ {tr('장착 중')}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#cfd8e8] mt-0.5">{tr(mod.summary)}</div>
                          <div className="text-[10px] font-mono text-[#ffd54f] mt-1">
                            ✦ {tr(mod.effectByLevel[(curLv > 0 ? curLv : 1) as 1 | 2 | 3])}
                          </div>
                          <div className="text-[9.5px] text-[#ff8a80] mt-0.5">
                            ⚠️ {tr(mod.tradeOff)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 border-t border-white/5">
                      {!isMaxMod ? (
                        <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono">
                          {Object.entries(cost).map(([rK, amt]) => {
                            const owned = state.resources[rK as keyof GameResources] || 0;
                            const ok = owned >= (amt as number);
                            const rm = resMeta[rK] || { icon: '📦', name: rK };
                            return (
                              <span
                                key={rK}
                                className={`px-1.5 py-0.5 rounded border ${
                                  ok ? 'bg-[#11192a] border-[#223454] text-[#cfd8e8]' : 'bg-[#2a1016] border-[#521e28] text-[#ff5252]'
                                }`}
                              >
                                {rm.icon} {tr(rm.name)} {(amt as number).toLocaleString()}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-[10px] font-bold text-[#38ef7d] font-mono">
                          ★ {tr('최고 오버클럭 (Lv.3) 완료')}
                        </span>
                      )}

                      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                        {isUnlockedMod && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = gm.equipBarrierModule(isEquipped ? null : mod.id);
                              if (res.success) SoundManager.getInstance().play('equip');
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                              isEquipped
                                ? 'bg-[#2a151b] border-[#ff525266] text-[#ff8a80] hover:bg-[#3b1c24]'
                                : 'bg-[#38ef7d22] border-[#38ef7d88] text-[#38ef7d] hover:bg-[#38ef7d33]'
                            }`}
                          >
                            {isEquipped ? tr('장착 해제') : tr('장착하기')}
                          </button>
                        )}
                        {!isMaxMod && (
                          <button
                            type="button"
                            disabled={!canAffordMod}
                            onClick={() => {
                              const res = gm.craftOrUpgradeBarrierModule(mod.id);
                              if (!res.success) {
                                SoundManager.getInstance().play('debuff');
                                gameDialog.alert({ title: tr('모듈 제작/강화'), message: tr(res.message), icon: '⚠️' });
                              } else {
                                SoundManager.getInstance().play('build');
                              }
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                              canAffordMod
                                ? 'bg-[#c8aa6e22] border-[#c8aa6e] text-[#ffd54f] hover:bg-[#c8aa6e33]'
                                : 'bg-[#121622] border-[#1f293d] text-[#607d8b] opacity-60 cursor-not-allowed'
                            }`}
                          >
                            {curLv === 0 ? tr('제작 해금 (Lv.1)') : tr(`강화 (Lv.${curLv + 1})`)}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-4 py-2.5 bg-[#070b14] border-t border-[#1f2d48] flex items-center justify-end">
              <button
                type="button"
                onClick={() => setShowModuleModal(false)}
                className="btn btn-ghost text-xs px-4 py-1.5 text-[#8b9bb4] cursor-pointer"
              >
                {tr('닫기')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
