import React, { useState, useEffect, useMemo, useRef } from 'react';
import { INITIAL_BUILDINGS } from '../../data/buildings';
import { BUILDING_NAMES } from '../../i18n/dataLocales';
import { useGameManager } from '../../hooks/useGameManager';
import { useI18n } from '../../hooks/useI18n';
import { SoundManager } from '../../managers/SoundManager';
import { formatTimeLeft, formatDuration } from '../../utils/timeUtils';
import { BuildingId } from '../../types/game';
import { GameIcon } from '../GameIcon';
import { EncyclopediaBadge } from '../EncyclopediaBadge';
import { getBuildingLore, getBuildingStatusInfo, RES_NAMES_AND_ICONS } from '../../utils/buildingStatusUtils';
import { GameManager } from '../../managers/GameManager';
import { getTutorialProductionTarget, checkTutorialBuildingRestriction } from '../../data/tutorialSteps';
import { gameDialog } from '../../services/DialogService';
import { CitadelFacilityWheelNavigator } from './CitadelFacilityWheelNavigator';
import { SheetModal } from '../SheetModal';
import { useIsMobile } from '../../hooks/useIsMobile';

// 🏛️ 시설별 내부 헤더 배너 이미지 매핑
const BUILDING_IMAGE_MAP: Record<string, string> = {
  blacksmith: 'assets/menu_forge.webp',
  tavern: 'assets/menu_tavern.webp',
  infirmary: 'assets/menu_infirmary.webp',
  storage: 'assets/menu_storage.webp',
  alchemy: 'assets/menu_alchemy.webp',
  market: 'assets/menu_market.webp',
  arenaGate: 'assets/menu_arena.webp',
  explore: 'assets/menu_explore.webp',
  quests: 'assets/menu_quests.webp',
  codex: 'assets/menu_codex.webp',
  barracks: 'assets/menu_barracks.webp',
  cemetery: 'assets/menu_cemetery.webp',
  citadel: 'assets/citadel_bonfire.webp',
  lumberCamp: 'assets/menu_lumber_camp.webp',
  quarry: 'assets/menu_quarry.webp',
  butchery: 'assets/menu_butchery.webp',
  cabin: 'assets/menu_cabin.webp',
  sanctuary: 'assets/menu_sanctuary.webp',
};

interface ArkCitadelHubDrawerProps {
  onClose: () => void;
  onEnterDrawer: (drawerKey: string) => void;
  onOpenBonfireModal?: () => void;
  onOpenFacilityModal?: (buildingId: BuildingId) => void;
  inspectingBuildingId?: BuildingId | null;
  initialView?: 'banners' | 'bonfire' | 'facilities' | 'workstations';
  highlightedBuildingId?: string | null;
  onClearHighlight?: () => void;
  tutorialStepId?: string;
}

// 13종 건물 목록 상수 정의 (매 렌더 재생성 방지)
const BUILDINGS_LIST: { id: BuildingId; drawerKey?: string }[] = [
  { id: 'lumberCamp' },
  { id: 'quarry' },
  { id: 'butchery' },
  { id: 'cabin' },
  { id: 'blacksmith', drawerKey: 'forge' },
  { id: 'tavern',     drawerKey: 'tavern' },
  { id: 'infirmary',  drawerKey: 'infirmary' },
  { id: 'storage',    drawerKey: 'storage' },
  { id: 'alchemy',    drawerKey: 'alchemy' },
  { id: 'market',     drawerKey: 'market' },
  { id: 'sanctuary' },
  { id: 'arenaGate',  drawerKey: 'arena' },
];

const DEFAULT_SHORTCUT_SLOTS: (string | null)[] = ['barracks', 'cemetery', null];
const SHORTCUT_SLOTS_STORAGE_KEY = 'ark_citadel_shortcut_slots';

const getInitialShortcutSlots = (): (string | null)[] => {
  if (typeof window === 'undefined') return DEFAULT_SHORTCUT_SLOTS;
  try {
    const raw = localStorage.getItem(SHORTCUT_SLOTS_STORAGE_KEY);
    if (!raw) return DEFAULT_SHORTCUT_SLOTS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 3) {
      return parsed;
    }
  } catch (_) {}
  return DEFAULT_SHORTCUT_SLOTS;
};

export const ArkCitadelHubDrawer: React.FC<ArkCitadelHubDrawerProps> = ({
  onClose,
  onEnterDrawer,
  onOpenBonfireModal,
  onOpenFacilityModal,
  inspectingBuildingId,
  initialView = 'banners',
  highlightedBuildingId,
  onClearHighlight,
  tutorialStepId,
}) => {
  const { state, gm, navigateTo } = useGameManager();
  const { tr, lang } = useI18n();
  const isMobile = useIsMobile();

  // 뷰 상태: 3대 마스터 배너 ➔ 성화 조작 ➔ 초간결 시설 목록 ➔ 성채 진입 카드 목록
  const [activeView, setActiveView] = useState<'banners' | 'bonfire' | 'facilities' | 'workstations'>(initialView);
  const bodyScrollRef = useRef<HTMLDivElement>(null);

  // ⚡ 성채 시설 진입 카드 휠과 연동되는 사령부 바로가기 슬롯 3개
  const [shortcutSlots, setShortcutSlots] = useState<(string | null)[]>(getInitialShortcutSlots);

  const handleSaveShortcutSlot = (slotIdx: number, facilityKey: string) => {
    setShortcutSlots(prev => {
      const next = [...prev];
      for (let i = 0; i < next.length; i++) {
        if (next[i] === facilityKey && i !== slotIdx) {
          next[i] = null;
        }
      }
      next[slotIdx] = facilityKey;
      try {
        localStorage.setItem(SHORTCUT_SLOTS_STORAGE_KEY, JSON.stringify(next));
      } catch (_) {}
      return next;
    });
  };

  const handleClearShortcutSlot = (slotIdx: number) => {
    setShortcutSlots(prev => {
      const next = [...prev];
      next[slotIdx] = null;
      try {
        localStorage.setItem(SHORTCUT_SLOTS_STORAGE_KEY, JSON.stringify(next));
      } catch (_) {}
      return next;
    });
  };

  // 시설 관리에서 특정 건물을 터치했을 때 열리는 [건설·증축·입장 통합 모달] (onOpenFacilityModal 미제공 시 로컬 폴백)
  const [selectedBuildingId, setSelectedBuildingId] = useState<BuildingId | null>(null);

  // 🏛️ 시설 선택 핸들러 (통합 최상위 포털 모달 호출)
  const handleSelectBuilding = (buildingId: BuildingId) => {
    handlePlayClick();
    if (onOpenFacilityModal) {
      onOpenFacilityModal(buildingId);
    } else {
      setSelectedBuildingId(buildingId);
    }
  };

  // 외부 initialView 변경 시 동기화
  useEffect(() => {
    if (initialView) {
      setActiveView(initialView);
    }
  }, [initialView]);

  // 뷰 전환 시 스크롤 위치 최상단 초기화 및 레이아웃 안정화
  useEffect(() => {
    if (bodyScrollRef.current && activeView !== 'workstations') {
      bodyScrollRef.current.scrollTop = 0;
    }
    if (activeView === 'bonfire') {
      gm.emit('facilityGuideTrigger', 'bonfire');
    }
  }, [activeView, gm]);

  // 튜토리얼 스텝 전환 시 해당 전용 뷰 자동 동기화
  useEffect(() => {
    if (tutorialStepId === 'TUTORIAL_BUILD_REFINERY' || tutorialStepId === 'TUTORIAL_BUILD_TAVERN') {
      setActiveView('facilities');
    } else if (tutorialStepId === 'TUTORIAL_ENTER_TAVERN') {
      setActiveView('workstations');
    }
  }, [tutorialStepId]);

  // 외부 강조 건물 지정 시 시설 목록으로 전환 후 해당 건물 모달 즉시 노출
  useEffect(() => {
    if (highlightedBuildingId) {
      setActiveView('facilities');
      if (onOpenFacilityModal) {
        onOpenFacilityModal(highlightedBuildingId as BuildingId);
      } else {
        setSelectedBuildingId(highlightedBuildingId as BuildingId);
      }
    }
  }, [highlightedBuildingId, onOpenFacilityModal]);

  const hasWarmth = gm.bonfireWarmthTime > 0 && gm.bonfireStacks >= 5;
  const warmthTimeStr = gm.bonfireWarmthTime > 0
    ? formatTimeLeft(gm.bonfireWarmthTime, lang)
    : `${gm.bonfireStacks || 0}/5`;

  // 현재 진행 중인 건설/증축 건물이 존재하는지 확인
  const hasActiveConstruction = useMemo(() => {
    return Object.values(state.buildings || {}).some(b => Boolean(b && b.construction));
  }, [state.buildings]);

  // 건설 시작/완료 등 건물 상태 변화 즉시 현재 시각 동기화 (초기 프레임 0% 멈춤 방지)
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
  }, [state.buildings]);

  // 실제로 건설 중이거나 성화 온기가 켜진 상태일 때만 타이머 구동 (불필요한 0.5초 전체 리렌더 화면 떨림 방지)
  useEffect(() => {
    if (!hasActiveConstruction && !hasWarmth) return;
    setNow(Date.now());
    const intervalMs = hasActiveConstruction ? 150 : 1000;
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [hasActiveConstruction, hasWarmth]);

  const buildingsList = BUILDINGS_LIST;

  // 완공 시설 수 및 증축 가능 수 계산
  const totalBuiltCount = Object.values(state.buildings || {}).filter(b => b && b.level > 0).length;
  const upgradeableCount = useMemo(() => {
    let count = 0;
    buildingsList.forEach(item => {
      const b = state.buildings[item.id];
      if (!b || !b.unlocked) return;
      const curLv = b.maxLevel || b.level;
      if (curLv >= 10 || b.construction) return;
      const cost = gm.getBuildingUpgradeCost(item.id, curLv);
      const canAfford = Object.entries(cost).every(
        ([k, v]) => (state.resources as unknown as Record<string, number>)[k] >= (v as number)
      );
      const prereq = gm.checkBuildingPrerequisites(item.id, curLv + 1);
      if (canAfford && prereq.allowed) count++;
    });
    return count;
  }, [state.buildings, state.resources, gm, buildingsList]);

  // 완료되어 보상 수령 가능한 퀘스트 건수 집계
  const claimableQuestCount = useMemo(() => {
    return (state.quests || []).filter(
      q => q.status === 'active' && q.objectives.length > 0 && q.objectives.every(o => o.isCompleted)
    ).length;
  }, [state.quests]);

  // 📜 도감 등록 가능 개수 및 컬렉션 수집 건수 집계
  const registerableCodexCount = useMemo(() => {
    return gm.getRegisterableCodexCount();
  }, [state.resources, state.citadelSupplies, state.equipmentInventory, state.skillBookInventory, state.codexUnlockedItems, gm]);

  const unlockedCodexCount = useMemo(() => {
    return Object.keys(gm.codexUnlockedItems || {}).length;
  }, [state.codexUnlockedItems, gm]);

  const codexBadge = registerableCodexCount > 0 
    ? tr('{0}건 등록 가능', registerableCodexCount) 
    : (unlockedCodexCount > 0 
        ? tr('{0}종 수집', unlockedCodexCount) 
        : null);

  // ⚔️ 원정대 편성 인원 수 & 🪦 묘지 안치 영령 수 집계
  const partyCount = (state.party || []).filter(Boolean).length;
  const cemeteryCount = (state.cemetery || []).length;

  // 성채 활동 시설 12종 (상단 배너 아트 에셋 매핑)
  const WORKSTATION_ITEMS: Array<{
    key: string;
    name: string;
    sub: string;
    icon: string;
    image: string;
    isBuilt: boolean;
    buildingId?: BuildingId;
    badge?: string | null;
  }> = [
    { key: 'quests',    name: tr('지휘관 퀘스트 & 작전 지도'), sub: tr('메인 스토리 임무 완수 및 단계별 시설 연계'), icon: '📜', image: 'assets/menu_quests.webp', isBuilt: true, badge: claimableQuestCount > 0 ? tr('{0}건 완료', claimableQuestCount) : null },
    { key: 'explore',   name: tr('심연 강하 차원 관문'), sub: tr('침묵의 회랑 1~5층 MUD 던전 출격 및 전술 보급품 편성'), icon: '🌌', image: 'assets/menu_explore.webp', isBuilt: true, badge: tr('출격 가능') },
    { key: 'barracks',  name: tr('원정단 병영 & 작전실'), sub: tr('4인 파티 편성, 진형 배치, 전직 관리'), icon: '⚔️', image: 'assets/menu_barracks.webp', isBuilt: true },
    { key: 'codex',     name: tr('심연의 백과 & 회고록'), sub: tr('오파츠·서사 일지·신화 유물 컬렉션 및 영구 패시브 연구'), icon: '📜', image: 'assets/menu_codex.webp', isBuilt: true, badge: codexBadge },
    { key: 'forge',     name: tr('심연의 병기창'), sub: tr('무기·방어구 단조, 장비 강화, 침식 정화'), icon: '⚒️', image: 'assets/menu_forge.webp', isBuilt: (state.buildings['blacksmith']?.level || 0) >= 1, buildingId: 'blacksmith' },
    { key: 'tavern',    name: tr('방랑자의 라운지'), sub: tr('방랑 용병 모집 계약 및 고용 풀 갱신'), icon: '🍺', image: 'assets/menu_tavern.webp', isBuilt: (state.buildings['tavern']?.level || 0) >= 1, buildingId: 'tavern', badge: (state.tavernCandidates || []).length > 0 ? 'NEW' : null },
    { key: 'infirmary', name: tr('생체 복원 병동'), sub: tr('전투 부상 대원 입원 치료 및 완치'), icon: '🏥', image: 'assets/menu_infirmary.webp', isBuilt: (state.buildings['infirmary']?.level || 0) >= 1, buildingId: 'infirmary', badge: (state.infirmaryPatients || []).length > 0 ? tr('{0}인 치료', state.infirmaryPatients.length) : null },
    { key: 'storage',   name: tr('방주 중앙 병참고'), sub: tr('전 군수 물자 및 장비·보급품 보관함'), icon: '🏛️', image: 'assets/menu_storage.webp', isBuilt: (state.buildings['storage']?.level || 0) >= 1, buildingId: 'storage' },
    { key: 'alchemy',   name: tr('에테르 연금 공방'), sub: tr('마도 스킬 비전서 강화 및 장비 룬 인챈트'), icon: '🧪', image: 'assets/menu_alchemy.webp', isBuilt: (state.buildings['alchemy']?.level || 0) >= 1, buildingId: 'alchemy' },
    { key: 'market',    name: tr('황혼의 블랙 마켓'), sub: tr('17종 군수물자 거래 및 유지비 주기 연장'), icon: '⚖️', image: 'assets/menu_market.webp', isBuilt: (state.buildings['market']?.level || 0) >= 1, buildingId: 'market' },
    { key: 'cemetery',  name: tr('성채 묘지'), sub: tr('전사한 영령 안치, 추모 EXP 버프 및 가호'), icon: '🪦', image: 'assets/menu_cemetery.webp', isBuilt: true, badge: (state.cemetery || []).length > 0 ? tr('{0}위 안치', state.cemetery.length) : null },
    { key: 'arena',     name: tr('차원 아레나 & 게이트'), sub: tr('차원 아레나 결투 및 네메시스 침공전'), icon: '🏆', image: 'assets/menu_arena.webp', isBuilt: (state.buildings['arenaGate']?.level || 0) >= 1, buildingId: 'arenaGate' },
  ];

  interface TransitionBannerInfo {
    key: string;
    title: string;
    image: string;
    rect: { top: number; left: number; width: number; height: number };
    animating: boolean;
  }
  const [transitionBanner, setTransitionBanner] = useState<TransitionBannerInfo | null>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  const handlePlayClick = () => {
    try { SoundManager.getInstance().play('click'); } catch {}
  };

  const handleWorkstationClick = (
    item: typeof WORKSTATION_ITEMS[0],
    cardEl: HTMLElement
  ) => {
    const isLocked = !item.isBuilt;
    if (isLocked) {
      try { SoundManager.getInstance().play('debuff'); } catch {}
      gameDialog.confirm({
        title: tr('시설 미건설'),
        message: `${item.name} ${tr('시설은 아직 건설되지 않았습니다.')}\n\n${tr('성채 시설 관리 화면으로 이동하여 건설하시겠습니까?')}`,
        confirmText: tr('건설하러 가기'),
        cancelText: tr('닫기'),
        icon: '🔒',
      }).then(confirmed => {
        if (confirmed) {
          setActiveView('facilities');
          if (item.buildingId) {
            handleSelectBuilding(item.buildingId);
          }
        }
      });
      return;
    }

    handlePlayClick();

    // 🚀 카드 상단 배너 이미지가 상단 모달 헤더 위치로 승강하는 전환 애니메이션 구동
    if (drawerRef.current && cardEl) {
      const bannerImg = cardEl.querySelector('.facility-banner-img') as HTMLElement | null;
      const targetRect = (bannerImg || cardEl).getBoundingClientRect();
      const containerRect = drawerRef.current.getBoundingClientRect();

      setTransitionBanner({
        key: item.key,
        title: item.name,
        image: item.image,
        rect: {
          top: targetRect.top - containerRect.top,
          left: targetRect.left - containerRect.left,
          width: targetRect.width,
          height: targetRect.height,
        },
        animating: false,
      });

      // 다음 프레임에서 상단 헤더 위치(top: 0, w: 100%, h: 220px)로 트랜지션 발동
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTransitionBanner(prev => prev ? { ...prev, animating: true } : null);
        });
      });

      // 260ms 후 실제 시설 진입 (모달 오픈)
      setTimeout(() => {
        setTransitionBanner(null);
        onEnterDrawer(item.key);
      }, 260);
    } else {
      onEnterDrawer(item.key);
    }
  };

  // 🛡️ 튜토리얼 중 생산 시설 복원 단계 목표 및 제한 검사
  const tutorialProdTarget = useMemo(() => {
    return getTutorialProductionTarget(tutorialStepId || '', state.buildings, state.quests);
  }, [tutorialStepId, state.buildings, state.quests]);

  const selectedBuildingData = selectedBuildingId
    ? (state.buildings?.[selectedBuildingId] || INITIAL_BUILDINGS[selectedBuildingId] || null)
    : null;
  // 🏛️ 건물 건설·증축 모달 닫기 핸들러
  const handleCloseBuildingModal = () => {
    handlePlayClick();
    setSelectedBuildingId(null);
    onClearHighlight?.();
  };

  const tutorialRestriction = useMemo(() => {
    if (!selectedBuildingId || !selectedBuildingData) return { isRestricted: false };
    return checkTutorialBuildingRestriction(
      tutorialStepId || '',
      selectedBuildingId,
      selectedBuildingData.level,
      state.buildings,
      state.quests
    );
  }, [tutorialStepId, selectedBuildingId, selectedBuildingData, state.buildings, state.quests]);
  const selectedCost = selectedBuildingId && selectedBuildingData ? gm.getBuildingUpgradeCost(selectedBuildingId, selectedBuildingData.level) : {};
  const selectedCanAfford = selectedBuildingData ? Object.entries(selectedCost).every(
    ([k, v]) => (state.resources as unknown as Record<string, number>)[k] >= (v as number)
  ) : false;
  const selectedIsMax = selectedBuildingData ? (selectedBuildingData.maxLevel || selectedBuildingData.level) >= 10 : false;
  const selectedPrereq = selectedBuildingId && selectedBuildingData ? gm.checkBuildingPrerequisites(selectedBuildingId, (selectedBuildingData.maxLevel || selectedBuildingData.level) + 1) : { allowed: true };
  const selectedDrawerKey = selectedBuildingId ? buildingsList.find(b => b.id === selectedBuildingId)?.drawerKey : undefined;

  const selectedIsConstructing = !!selectedBuildingData?.construction;
  const selectedEffectiveNow = selectedIsConstructing
    ? Math.max(now, selectedBuildingData!.construction!.startedAt)
    : now;
  const selectedRemainSec = selectedIsConstructing
    ? Math.max(1, Math.ceil((selectedBuildingData!.construction!.startedAt + selectedBuildingData!.construction!.durationMs - selectedEffectiveNow) / 1000))
    : 0;
  const selectedProgressPct = selectedIsConstructing
    ? Math.min(100, Math.max(3, Math.floor(((selectedEffectiveNow - selectedBuildingData!.construction!.startedAt) / Math.max(1, selectedBuildingData!.construction!.durationMs)) * 100)))
    : 0;
  const selectedStatusInfo = selectedBuildingId && selectedBuildingData ? getBuildingStatusInfo(selectedBuildingId, selectedBuildingData.level, hasWarmth) : null;
  const selectedLore = selectedBuildingId && selectedBuildingData ? getBuildingLore(selectedBuildingId, selectedBuildingData.level) : '';
  const selectedNextLevel = selectedBuildingData ? Math.min(10, selectedBuildingData.level + 1) : 1;
  const selectedNextUpkeep = selectedBuildingId ? gm.getBuildingUpkeep(selectedBuildingId, selectedNextLevel) : { amount: 0, resName: '', resIcon: '', isDiscounted: false, originalAmount: 0, secondaryAmount: 0, secondaryIcon: '', secondaryName: '' };
  const upkeepSec = gm.getUpkeepIntervalSeconds();

  return (
    <div className="absolute inset-0 z-40 flex items-end md:relative md:inset-auto md:w-[620px] lg:w-[700px] xl:w-[780px] md:h-full md:shrink-0 md:z-20 select-none">
      {/* ── 배경 어두운 백드롭 (모바일 전용 백드롭, 데스크탑은 좌측 뷰가 노출되도록 숨김) ── */}
      <div
        className="absolute inset-0 bg-[#08090b]/85 md:hidden"
        onClick={() => {
          handlePlayClick();
          onClose();
        }}
      />

      {/* ── 슬라이드업 바텀시트(모바일) / 사이드 드로어(PC) ── */}
      <div
        ref={drawerRef}
        className="relative z-10 flex flex-col w-full h-full bg-[#0a0c10] border-t md:border-t-0 md:border-l border-[#3d372e] shadow-[0_-8px_32px_rgba(0,0,0,0.85)] rounded-t-2xl md:rounded-none overflow-hidden animate-drawer-enter"
        style={{
          backgroundImage: "linear-gradient(rgba(10, 12, 16, 0.45), rgba(6, 8, 12, 0.65)), url('assets/ark_citadel_hub.webp')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* 🚀 시설 카드 클릭 시 상단 워크스테이션 모달 헤더로 승강하는 전환 배너 */}
        {transitionBanner && (
          <div
            className="absolute z-50 overflow-hidden pointer-events-none transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] border-b border-[#b89758] shadow-[0_16px_40px_rgba(0,0,0,0.95)]"
            style={{
              top: transitionBanner.animating ? 0 : transitionBanner.rect.top,
              left: transitionBanner.animating ? 0 : transitionBanner.rect.left,
              width: transitionBanner.animating ? '100%' : transitionBanner.rect.width,
              height: transitionBanner.animating ? (window.innerWidth >= 768 ? 224 : 128) : transitionBanner.rect.height,
              borderRadius: transitionBanner.animating ? '0px' : '16px',
            }}
          >
            <img
              src={transitionBanner.image}
              alt={transitionBanner.title}
              className="w-full h-full object-cover filter brightness-100 contrast-105 saturate-110"
            />
            {/* 상단 및 하단 그라데이션 */}
            <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#08090b]/80 via-[#08090b]/30 to-transparent pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#121418] via-transparent to-transparent pointer-events-none" />
            <div className="absolute top-4 left-4 z-20">
              <h2 className="text-sm sm:text-base font-extrabold text-[#ededed] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                {transitionBanner.title}
              </h2>
            </div>
          </div>
        )}
        {/* 모바일 상단 드래그 핸들 */}
        <div 
          className="md:hidden flex items-center justify-center py-2 bg-[#0d0f14] shrink-0"
        >
          <div className="w-10 h-1 rounded-full bg-[#3d372e]" />
        </div>

        {/* ── 상단 사령부 헤더 ── */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#0a0b0e]/95 border-b border-[#242732] shrink-0">
        <div className="flex items-center gap-2">
          {activeView !== 'banners' && (
            <button
              type="button"
              onClick={() => {
                handlePlayClick();
                setActiveView('banners');
              }}
              className="px-2 py-1 rounded bg-[#1a1c22] border border-[#3d372e] text-[#dcc496] font-bold text-xs hover:bg-[#232733] transition-colors cursor-pointer mr-1"
            >
              ← {tr('뒤로')}
            </button>
          )}
          <span className="text-xl">🏰</span>
          <div>
            <h2 className="text-sm md:text-base font-bold text-[#ededed] tracking-tight">
              {activeView === 'bonfire' && tr('방주의 성화')}
              {activeView === 'facilities' && tr('방주 시설 관리 (건설 & 증축)')}
              {activeView === 'workstations' && tr('성채 시설 진입')}
              {activeView === 'banners' && tr('방주 성채 사령부 (Citadel Command)')}
            </h2>
            <p className="text-[11px] text-[#9da3af]">
              {activeView === 'banners' && tr('성채의 신성한 성화, 13종 인프라 및 핵심 활동 관리')}
              {activeView === 'bonfire' && tr('목재를 공헌하여 전 성채 생산 +15% 및 버프를 활성화합니다.')}
              {activeView === 'facilities' && tr('성채 건물의 단계적 건설 및 증축 현황을 확인합니다.')}
              {activeView === 'workstations' && tr('입장 가능한 실제 활동 시설로 즉시 진입합니다.')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            handlePlayClick();
            onClose();
          }}
          className="w-8 h-8 flex items-center justify-center rounded-lg bg-[#181113] border border-[#4a2426] text-[#c56060] hover:text-[#e07b7b] hover:bg-[#2a1618] hover:border-[#85383b] transition-colors cursor-pointer font-bold shadow-xs active:scale-95"
          title={tr('닫기 (Esc)')}
        >
          ✕
        </button>
      </div>

      {/* ── 본문 콘텐츠 영역 ── */}
      <div
        ref={bodyScrollRef}
        className={`flex-1 min-h-0 ${
          activeView === 'workstations'
            ? 'overflow-hidden flex flex-col p-1 sm:p-2'
            : 'overflow-y-auto overscroll-contain [scrollbar-gutter:stable] tg-scrollbar p-3.5 md:p-4 space-y-3.5'
        }`}
      >
        
        {/* ═════════════════════════════════════════════════════════════
            VIEW 1: 3대 마스터 배너 메인 화면 (Step 2)
            ═════════════════════════════════════════════════════════════ */}
        {activeView === 'banners' && (
          <div className="flex flex-col gap-3.5 max-w-xl mx-auto w-full pt-1">
            
            {/* 🔥 【배너 1】 방주의 성화 카드 */}
            <div
              onClick={() => {
                handlePlayClick();
                if (onOpenBonfireModal) {
                  onClose();
                  onOpenBonfireModal();
                } else {
                  setActiveView('bonfire');
                }
              }}
              className={`relative overflow-hidden p-3.5 rounded-xl cursor-pointer transition-colors border bg-[#0d0f14] group ${
                hasWarmth
                  ? 'border-[#b89758]/70 shadow-[0_0_16px_rgba(184,151,88,0.25)] hover:border-[#dcc496]'
                  : 'border-[#3d372e]/65 hover:border-[#5a4b35]'
              }`}
            >
              <div 
                className="absolute inset-0 bg-cover bg-center transition-transform duration-700 ease-out group-hover:scale-105 pointer-events-none"
                style={{
                  backgroundImage: "url('assets/citadel_bonfire.webp')",
                  filter: hasWarmth ? 'brightness(0.35) contrast(1.15)' : 'brightness(0.2) grayscale(0.8)',
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0d0f14]/90 via-[#0d0f14]/75 to-[#0d0f14]/50 pointer-events-none" />
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl leading-none drop-shadow">🔥</span>
                    <h3 className="text-sm font-bold text-[#dcc496] tracking-tight">
                      {tr('【방주의 성화】')}
                    </h3>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold ${
                    hasWarmth
                      ? 'bg-[#b89758]/25 text-[#dcc496] border border-[#b89758]/50 animate-pulse'
                      : 'bg-[#242732]/80 text-[#9da3af] border border-[#3d4252]/70'
                  }`}>
                    {hasWarmth ? `${tr('온기 가동 중')} (${warmthTimeStr})` : `${tr('성화 꺼짐')} (${warmthTimeStr})`}
                  </span>
                </div>
                <p className="text-[11px] text-[#9da3af] leading-relaxed">
                  {hasWarmth
                    ? tr('✨ 전 성채 생산량 +15%, 전투 EXP +20%, 성채 용병 지속 재생 온기 버프 활성화 중')
                    : tr('영목(목재)을 공헌하여 거점의 불씨를 지피고 온기 3대 버프를 활성화하십시오.')}
                </p>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#2a2720]/70 text-[11px] text-[#b89758] font-bold">
                  <span>{tr('영목 줍기 & 불씨 지피기')}</span>
                  <span>{tr('성화 관리 바로가기')} ▶</span>
                </div>
              </div>
            </div>

            {/* 🏛️ 【배너 2】 방주 시설 관리 카드 */}
            <div
              onClick={() => {
                handlePlayClick();
                setActiveView('facilities');
              }}
              data-tutorial-target={
                activeView === 'banners' && (tutorialStepId === 'TUTORIAL_BUILD_REFINERY' || tutorialStepId === 'TUTORIAL_BUILD_TAVERN')
                  ? (tutorialStepId === 'TUTORIAL_BUILD_REFINERY' ? 'build-refinery' : 'build-tavern')
                  : undefined
              }
              className="relative overflow-hidden p-3.5 rounded-xl border border-[#3d372e]/65 hover:border-[#b89758] cursor-pointer transition-all shadow-md group"
            >
              <div 
                className="absolute inset-0 bg-cover bg-center transition-transform duration-700 ease-out group-hover:scale-105 pointer-events-none"
                style={{
                  backgroundImage: "url('assets/ark_citadel_hub.webp')",
                  filter: 'brightness(0.25) contrast(1.15)',
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0d0f14]/90 via-[#0d0f14]/75 to-[#0d0f14]/50 pointer-events-none" />
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl leading-none drop-shadow">🏛️</span>
                    <h3 className="text-sm font-bold text-[#ededed] group-hover:text-[#dcc496] tracking-tight">
                      {tr('【방주 시설 관리】')}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-[#1f2330]/80 text-[#9da3af] border border-[#2c3245]/70">
                      {tr('완공')} {totalBuiltCount}/13
                    </span>
                    {upgradeableCount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-[#b89758]/20 text-[#dcc496] font-bold border border-[#b89758]/40 animate-pulse">
                        {tr('증축 가능')} {upgradeableCount}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-[#9da3af] leading-relaxed">
                  {tr('13종 성채 건물의 단계적 건설 및 증축 현황을 초간결 목록으로 확인하고 관리합니다.')}
                </p>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#262933]/70 text-[11px] text-[#b89758] font-bold">
                  <span>{tr('전체 성채 시설 건설 & 증축 목록')}</span>
                  <span>{tr('목록 열기 ▶')}</span>
                </div>
              </div>
            </div>

            {/* 🏰 【배너 3】 성채 시설 진입 카드 */}
            <div
              onClick={() => {
                handlePlayClick();
                setActiveView('workstations');
              }}
              data-tutorial-target={
                activeView === 'banners' && tutorialStepId === 'TUTORIAL_ENTER_TAVERN'
                  ? 'enter-tavern'
                  : undefined
              }
              className="relative overflow-hidden p-3.5 rounded-xl border border-[#3d372e]/65 hover:border-[#a875d4] cursor-pointer transition-all shadow-md group"
            >
              <div 
                className="absolute inset-0 bg-cover bg-center transition-transform duration-700 ease-out group-hover:scale-105 pointer-events-none"
                style={{
                  backgroundImage: "url('assets/menu_barracks.webp')",
                  filter: 'brightness(0.28) contrast(1.15)',
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0d0f14]/90 via-[#0d0f14]/75 to-[#0d0f14]/50 pointer-events-none" />
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl leading-none drop-shadow">🏰</span>
                    <h3 className="text-sm font-bold text-[#ededed] group-hover:text-[#e0b8ff] tracking-tight">
                      {tr('【성채 시설 진입】')}
                    </h3>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#2a1e35]/80 text-[#ce93d8] font-bold text-[11px] border border-[#5c377d]/70">
                    {tr('활동 거점 12종')}
                  </span>
                </div>
                <p className="text-[11px] text-[#9da3af] leading-relaxed">
                  {tr('퀘스트, 심연 강하, 병영, 대장간, 주점, 차원 게이트 등 실제 내부 패널 진입이 가능한 시설로 즉시 입장합니다.')}
                </p>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#292233]/70 text-[11px] text-[#ce93d8] font-bold">
                  <span>{tr('퀘스트·심연강하·병영·차원게이트')}</span>
                  <span>{tr('거점 입장 ▶')}</span>
                </div>
              </div>
            </div>

            {/* ── 구분선 ── */}
            <div className="relative py-1 flex items-center justify-center">
              <div className="w-full border-t border-[#3d372e]/60" />
            </div>

            {/* ⚡ 지름길 섹션 헤더 (성채 시설 진입 카드 휠에서 등록된 빠른 배너) */}
            <div className="flex items-center justify-between px-1 pt-1 pb-0.5">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-black text-[#ffd54f] flex items-center gap-1 tracking-tight">
                  <span>⚡</span>
                  <span>{tr('지름길')}</span>
                </span>
                <span className="text-[10px] text-[#8b9bb4]">
                  {tr('(시설 진입 휠에서 등록한 빠른 바로가기)')}
                </span>
              </div>
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#b89758]/15 text-[#dcc496] border border-[#b89758]/30">
                {shortcutSlots.filter(Boolean).length}/3
              </span>
            </div>

            {/* ⚡ 등록된 지름길 슬롯 배너 목록 (성채 시설 진입 카드 휠과 1:1 연동) */}
            {shortcutSlots.map((slotKey, slotIdx) => {
              if (!slotKey) return null;
              const item = WORKSTATION_ITEMS.find(it => it.key === slotKey);
              if (!item) return null;

              const isBarracks = item.key === 'barracks';
              const isCemetery = item.key === 'cemetery';

              const subText = isBarracks
                ? tr('3인 원정대 파티 편성, 출격 대원 교체 및 진형 배치를 관리합니다.')
                : isCemetery
                ? tr('전투 중 전사한 영령들의 묘비 안치 현황 및 영령의 가호·추모 버프를 확인합니다.')
                : item.sub;

              const badgeText = isBarracks
                ? tr('{0}/3인 편성', state.party.length)
                : isCemetery
                ? (cemeteryCount > 0 ? tr('{0}위 안치', cemeteryCount) : tr('안치자 없음'))
                : item.badge || (item.buildingId && state.buildings[item.buildingId] ? `Lv.${state.buildings[item.buildingId]?.level}` : null);

              const footerActionText = isBarracks
                ? tr('대원 교체 & 진형 배치')
                : isCemetery
                ? tr('전사 영령 안치 & 추모')
                : (item.isBuilt ? tr('거점 바로가기') : tr('시설 건설 필요'));

              return (
                <div
                  key={`shortcut-banner-${slotIdx}-${item.key}`}
                  onClick={() => {
                    handlePlayClick();
                    if (item.isBuilt) {
                      onEnterDrawer(item.key);
                    } else {
                      handleWorkstationClick(item, document.body);
                    }
                  }}
                  className="relative p-3.5 rounded-xl border border-[#3d372e]/65 hover:border-[#b89758] cursor-pointer transition-colors shadow-md bg-[#12141a]/95 group"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-2xl leading-none drop-shadow shrink-0">{item.icon}</span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[9.5px] font-mono px-1.5 py-0.2 rounded bg-[#b89758]/20 text-[#dcc496] border border-[#b89758]/40 font-bold shrink-0">
                          #{slotIdx + 1}
                        </span>
                        <h3 className="text-sm font-bold text-[#ededed] group-hover:text-[#dcc496] tracking-tight truncate">
                          【{item.name}】
                        </h3>
                      </div>
                    </div>
                    {badgeText && (
                      <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-[#1f2330]/80 text-[#9da3af] border border-[#2c3245]/70 shrink-0 ml-2">
                        {tr(badgeText)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#9da3af] leading-relaxed line-clamp-2">
                    {subText}
                  </p>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#262933]/70 text-[11px] text-[#b89758] font-bold">
                    <span>{footerActionText}</span>
                    <span>{item.name} {tr('바로가기')} ▶</span>
                  </div>
                </div>
              );
            })}

          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════
            VIEW 2: 방주의 성화 온기 관리 (Step 3-A)
            ═════════════════════════════════════════════════════════════ */}
        {activeView === 'bonfire' && (
          <div className="flex flex-col gap-3.5 max-w-lg mx-auto w-full pt-1">
            {/* 성화 게이지 카드 */}
            <div className="rounded-2xl bg-[#161820]/95 border border-[#3d372e]/80 flex flex-col overflow-hidden shadow-xl">
              {/* 성화 일러스트 배너 (꺼져있을 땐 그레이스케일, 켜지면 따뜻한 풀컬러 복원) */}
              <div className="relative w-full h-36 sm:h-44 overflow-hidden bg-[#07090e] border-b border-[#242b3b]">
                <img
                  src="assets/citadel_bonfire.webp"
                  alt={tr('신성한 방주의 성화')}
                  className={`w-full h-full object-cover transition-all duration-700 ease-out ${
                    hasWarmth
                      ? 'grayscale-0 brightness-110 contrast-105 saturate-125'
                      : 'grayscale brightness-[0.48] contrast-110'
                  }`}
                  style={{
                    transition: 'filter 0.7s cubic-bezier(0.16, 1, 0.3, 1), transform 0.6s cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#161820] via-transparent to-black/40 pointer-events-none" />
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className={`text-4xl sm:text-5xl drop-shadow-[0_0_24px_rgba(255,123,37,0.7)] transition-all duration-500 ${hasWarmth ? 'scale-110' : 'scale-90 opacity-70 filter grayscale'}`}>
                    🔥
                  </span>
                  <div className={`mt-2 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold shadow-md backdrop-blur-xs transition-colors duration-500 ${
                    hasWarmth
                      ? 'bg-[#b89758]/35 text-[#ffd54f] border border-[#ffd54f]/70 animate-pulse'
                      : 'bg-black/75 text-[#8896ab] border border-[#3d4252]'
                  }`}>
                    {hasWarmth ? `${tr('온기 잔여 시간')}: ${warmthTimeStr}` : `${tr('현재 불씨 스택')}: ${gm.bonfireStacks || 0}/5`}
                  </div>
                </div>
              </div>

              <div className="p-4 flex flex-col items-center text-center">
                <h3 className="text-base font-bold text-[#dcc496] mb-1">
                  {tr('신성한 방주의 성화')}
                </h3>
                <p className="text-xs text-[#9da3af] max-w-md leading-relaxed mb-3">
                  {hasWarmth
                    ? tr('신성한 온기가 방주 거점 전역을 보호하고 있습니다. (전 성채 생산량 +15%, 전투 EXP +20%, 성채 용병 지속 회복)')
                    : tr('영목(목재)을 단계별로 바쳐 성화를 완충하면 5분간 온기 3대 버프가 지속됩니다.')}
                </p>

              {/* 온기 스택 시각화 */}
              <div className="flex items-center gap-2 mb-3">
                {[1, 2, 3, 4, 5].map(step => (
                  <div
                    key={step}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs border ${
                      step <= (gm.bonfireStacks || 0)
                        ? 'bg-[#b89758] text-[#08090b] border-[#dcc496] shadow-[0_0_8px_rgba(184,151,88,0.5)]'
                        : 'bg-[#101216] text-[#585e6b] border-[#242732]'
                    }`}
                  >
                    {step}
                  </div>
                ))}
              </div>

              <div className="text-xs font-mono font-bold text-[#b89758] mb-4">
                {hasWarmth ? `${tr('온기 잔여 시간')}: ${warmthTimeStr}` : `${tr('현재 불씨 스택')}: ${gm.bonfireStacks || 0}/5`}
              </div>

              {/* 조작 버튼 그룹: 영목 줍기 & 불씨 지피기 */}
              <div className="flex flex-col sm:flex-row gap-2.5 w-full">
                <button
                  type="button"
                  onClick={() => {
                    handlePlayClick();
                    gm.gatherWood();
                  }}
                  className="flex-1 py-2.5 px-3 rounded-lg bg-[#1a1c24] border border-[#3d4252] text-[#ededed] font-bold text-xs hover:border-[#b89758] hover:text-[#dcc496] transition-all cursor-pointer"
                >
                  🪵 {tr('영목 줍기 (+1~3 목재)')}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handlePlayClick();
                    gm.stokeFire();
                  }}
                  disabled={(state.resources?.wood || 0) < ([5, 10, 15, 20, 25][state.bonfireStacks] || 5)}
                  className="flex-1 py-2.5 px-3 rounded-lg tg-btn-gold text-xs font-bold cursor-pointer"
                >
                  🔥 {hasWarmth ? tr('온기 시간 연장 (+30초)') : tr('불씨 지피기')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

        {/* ═════════════════════════════════════════════════════════════
            VIEW 3: 초간결 린(Lean) 시설 관리 목록 (Step 3-B)
            - 건설 재료 나열을 배제한 깔끔한 리스트
            ═════════════════════════════════════════════════════════════ */}
        {activeView === 'facilities' && (
          <div className="flex flex-col gap-2.5 max-w-3xl mx-auto w-full">
            {/* 🏛️ 방주 3대 핵심 인프라 시너지 현황 위젯 */}
            {(() => {
              const syn = gm.getInfraSynergies();
              const butcheryLv = state.buildings['butchery']?.level || 0;
              const marketLv = state.buildings['market']?.level || 0;
              const alchemyLv = state.buildings['alchemy']?.level || 0;

              return (
                <div className="p-3 bg-[#0e1422]/95 border border-[#202c42] rounded-xl flex flex-col gap-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#c8aa6e] font-bold flex items-center gap-1.5">
                      <span>🏛️</span>
                      <span>{tr('핵심 인프라 테크 시너지')}</span>
                      <EncyclopediaBadge query="인프라" tab="systems" label={tr('시너지 백과')} compact />
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                    {/* 🥩 대량 배급제 */}
                    <div className={`p-2 rounded-lg border text-center flex flex-col items-center justify-center transition-colors ${
                      syn.foodSynergy
                        ? 'bg-[#1b2b22]/90 border-[#38ef7d66] text-[#38ef7d]' : 'bg-[#141822]/90 border-[#222b3d] text-[#8b9bb4] opacity-75'
                    }`}>
                      <div className="flex items-center gap-1 text-[11px] font-bold">
                        <span>🥩</span>
                        <span>{tr('대량 배급제')}</span>
                      </div>
                      <div className="text-[9px] mt-0.5">
                        {syn.foodSynergy ? tr('식량 유지비 -30%') : `${tr('정제소 Lv.5 필요')} (${butcheryLv}/5)`}
                      </div>
                      <div className="text-[8px] font-mono mt-0.5 font-bold">
                        {syn.foodSynergy ? `● ${tr('활성화됨')}` : `○ ${tr('미달성')}`}
                      </div>
                    </div>

                    {/* ⚖️ 상업 네트워크 */}
                    <div className={`p-2 rounded-lg border text-center flex flex-col items-center justify-center transition-colors ${
                      syn.goldSynergy
                        ? 'bg-[#2b2716]/90 border-[#ffd54f66] text-[#ffd54f]' : 'bg-[#141822]/90 border-[#222b3d] text-[#8b9bb4] opacity-75'
                    }`}>
                      <div className="flex items-center gap-1 text-[11px] font-bold">
                        <span>⚖️</span>
                        <span>{tr('상업 네트워크')}</span>
                      </div>
                      <div className="text-[9px] mt-0.5">
                        {syn.goldSynergy ? tr('골드 유지비 -25% & 최대 50만G') : `${tr('블랙마켓 Lv.5 필요')} (${marketLv}/5)`}
                      </div>
                      <div className="text-[8px] font-mono mt-0.5 font-bold">
                        {syn.goldSynergy ? `● ${tr('활성화됨')}` : `○ ${tr('미달성')}`}
                      </div>
                    </div>

                    {/* 🧪 에테르 환류관 */}
                    <div className={`p-2 rounded-lg border text-center flex flex-col items-center justify-center transition-colors ${
                      syn.etherSynergy
                        ? 'bg-[#171920]/90 border-[#c8aa6e66] text-[#c8aa6e]' : 'bg-[#141822]/90 border-[#222b3d] text-[#8b9bb4] opacity-75'
                    }`}>
                      <div className="flex items-center gap-1 text-[11px] font-bold">
                        <span>🧪</span>
                        <span>{tr('에테르 환류관')}</span>
                      </div>
                      <div className="text-[9px] mt-0.5">
                        {syn.etherSynergy ? tr('마도 에테르 -25%') : `${tr('연금공방 Lv.6 필요')} (${alchemyLv}/6)`}
                      </div>
                      <div className="text-[8px] font-mono mt-0.5 font-bold">
                        {syn.etherSynergy ? `● ${tr('활성화됨')}` : `○ ${tr('미달성')}`}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="px-1 py-0.5 text-[11px] text-[#9da3af] flex items-center justify-between">
              <span>{tr('시설을 터치하면 상세 효과 확인 및 건설/증축/입장이 가능합니다.')}</span>
              <span className="font-bold text-[#b89758]">{totalBuiltCount}/13 완공</span>
            </div>

            {/* 📜 튜토리얼 주요 생산 시설 순차 재건 진행 배너 */}
            {tutorialProdTarget && (
              <div className="p-3 sm:p-3.5 rounded-xl bg-gradient-to-r from-[#1c1a14] via-[#242018] to-[#1a1c24] border border-[#ffd54f]/50 shadow-lg flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">📜</span>
                    <span className="text-xs font-bold text-[#ffd54f]">{tr('튜토리얼 생산 시설 재건 지침')}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-black bg-[#ffd54f]/20 text-[#ffd54f] border border-[#ffd54f]/30">
                    {tutorialProdTarget.stepName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#d8e3f5]">
                  <span className="min-w-0 truncate">
                    {tr('현재 복원 목표')}: <strong className="text-[#ffd54f]">[{tutorialProdTarget.targetName}]</strong>
                    {!tutorialProdTarget.isUnlocked && (
                      <span className="text-[#ff7043] ml-1.5 font-bold">({tr('퀘스트 보상 수령 필요')})</span>
                    )}
                  </span>
                  {tutorialProdTarget.isUnlocked ? (
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectBuilding(tutorialProdTarget.targetId);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#ffd54f] to-[#ffb300] text-black font-extrabold text-[11px] shadow hover:brightness-110 active:scale-95 cursor-pointer shrink-0"
                    >
                      {tr('목표 시설 선택')} ➔
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        handlePlayClick();
                        onEnterDrawer('quests');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#2a1714] border border-[#ff7043] text-[#ffab91] font-extrabold text-[11px] shadow hover:brightness-110 active:scale-95 cursor-pointer shrink-0"
                    >
                      {tr('퀘스트 확인')} ➔
                    </button>
                  )}
                </div>
              </div>
            )}

            {buildingsList.map(item => {
              const b = state.buildings[item.id];
              if (!b) return null;
              const isBuilt = b.level > 0;
              const curLv = b.maxLevel || b.level;
              const isMax = curLv >= 10;
              const isConstructing = !!b.construction;
              const effectiveNow = isConstructing ? Math.max(now, b.construction!.startedAt) : now;
              const remainSec = isConstructing
                ? Math.max(1, Math.ceil((b.construction!.startedAt + b.construction!.durationMs - effectiveNow) / 1000))
                : 0;
              const progressPct = isConstructing
                ? Math.min(100, Math.max(3, Math.floor(((effectiveNow - b.construction!.startedAt) / Math.max(1, b.construction!.durationMs)) * 100)))
                : 0;
              const targetLv = b.construction?.targetLevel || b.level + 1;
              const cost = gm.getBuildingUpgradeCost(item.id, curLv);
              const canAfford = Object.entries(cost).every(
                ([k, v]) => (state.resources as unknown as Record<string, number>)[k] >= (v as number)
              );
              const prereq = gm.checkBuildingPrerequisites(item.id, curLv + 1);

              const isHighlighted = highlightedBuildingId === item.id;
              const isTutorialTarget = Boolean(tutorialProdTarget && tutorialProdTarget.targetId === item.id && !isBuilt);
              const isModalOpenForThis = selectedBuildingId === item.id || inspectingBuildingId === item.id;

              return (
                <div
                  key={item.id}
                  id={`citadel-building-row-${item.id}`}
                  data-tutorial-target={
                    !isModalOpenForThis
                      ? (item.id === 'butchery' && !isBuilt && (tutorialStepId === 'TUTORIAL_BUILD_REFINERY' || !tutorialStepId)
                        ? 'build-refinery'
                        : item.id === 'tavern' && !isBuilt && tutorialStepId === 'TUTORIAL_BUILD_TAVERN'
                        ? 'build-tavern'
                        : isTutorialTarget
                        ? 'tutorial-production-target'
                        : undefined)
                      : undefined
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectBuilding(item.id);
                  }}
                  className={`flex flex-col justify-center p-3.5 sm:p-4 min-h-[76px] sm:min-h-[82px] rounded-xl border transition-colors cursor-pointer ${
                    isTutorialTarget
                      ? 'ring-2 ring-[#ffd54f] border-[#ffd54f] shadow-[0_0_16px_rgba(255,213,79,0.35)] bg-[#1e1c16]/95'
                      : isHighlighted ? 'ring-2 ring-[#b89758] shadow-[0_0_12px_rgba(184,151,88,0.5)]' : ''
                  } ${
                    isConstructing
                      ? 'bg-[#181510]/95 border-[#b89758]/80 shadow-[0_0_12px_rgba(184,151,88,0.2)]'
                      : isBuilt
                      ? 'bg-[#12151e]/95 border-[#3d372e]/80 hover:border-[#b89758] hover:bg-[#181d2a]'
                      : 'bg-[#0a0d14]/85 border-[#202738]/75 opacity-75 hover:opacity-100 hover:bg-[#101420]'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center gap-3 min-w-0 pr-2">
                      <div className="w-10 h-10 rounded-xl bg-[#0a0d14] border border-[#3d372e]/70 flex items-center justify-center shrink-0 shadow-inner">
                        <GameIcon name={b.id} icon={b.icon} size={24} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs sm:text-sm text-[#ededed] truncate">
                            {(BUILDING_NAMES as any)[item.id]?.[lang]?.name || tr(b.name)}
                          </span>
                          {isTutorialTarget && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-black bg-gradient-to-r from-[#ffd54f] to-[#b89758] text-[#08090b] shadow-xs animate-pulse">
                              ⭐ {tr('튜토리얼 목표')}
                            </span>
                          )}
                          {isBuilt ? (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-[#b89758]/15 text-[#dcc496] border border-[#b89758]/30">
                              Lv.{b.level}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-[#262933] text-[#9da3af]">
                              {tr('미건설')}
                            </span>
                          )}
                          {item.drawerKey && isBuilt && (
                            <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-[#2a1e35] text-[#ce93d8] border border-[#ce93d8]/30">
                              {tr('입장 가능')}
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-[#9da3af] truncate mt-0.5">
                          {(BUILDING_NAMES as any)[item.id]?.[lang]?.desc || tr(b.description || '방주 거점 필수 인프라 시설')}
                        </p>
                      </div>
                    </div>

                    {/* 우측 간결 상태 뱃지 */}
                    <div className="flex items-center gap-2 shrink-0">
                      {isTutorialTarget && !isConstructing && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-[#ffd54f]/20 text-[#ffd54f] border border-[#ffd54f]/40 flex items-center gap-1 animate-pulse">
                          <span>🔨</span>
                          <span>{tr('필수 건설')}</span>
                        </span>
                      )}
                      {isConstructing ? (
                        <span className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold font-mono tabular-nums bg-[#b89758]/20 text-[#ffd54f] border border-[#b89758]/50 flex items-center gap-1">
                          <span>🔨</span>
                          <span>{progressPct}% ({formatTimeLeft(remainSec, lang)})</span>
                        </span>
                      ) : isMax ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#262933] text-[#9da3af]">
                          {tr('최고 레벨')}
                        </span>
                      ) : !prereq.allowed ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#1e222d] text-[#78889e]">
                          {tr('선행 필요')}
                        </span>
                      ) : canAfford ? (
                        <span className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-[#52784c]/20 text-[#9cd494] border border-[#52784c]/40 flex items-center gap-1">
                          <span>⬆</span>
                          <span>{tr('증축 가능')}</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] text-[#585e6b]">
                          {tr('재료 부족')}
                        </span>
                      )}
                      <span className="text-[#b89758] text-xs font-bold">▶</span>
                    </div>
                  </div>

                  {/* 🔨 공사 진행 중일 때 하단 실시간 진행 프로그래스바 (모바일 웹뷰 키프레임 락 및 높이 증발 방지) */}
                  {isConstructing && (
                    <div className="w-full mt-2.5 pt-2 border-t border-[#b89758]/35 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span className="text-[#ffd54f] font-bold flex items-center gap-1.5">
                          <span className="w-4 h-4 inline-flex items-center justify-center shrink-0 leading-none animate-spin text-xs">⚙️</span>
                          <span>{tr('공사 진행 중')} (Lv.{b.level} ➔ Lv.{targetLv})</span>
                        </span>
                        <span className="text-[#f5ecd7] font-bold">
                          ⏳ {formatTimeLeft(remainSec, lang)} ({progressPct}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-[#08090b] rounded-full overflow-hidden border border-[#b89758]/50">
                        <div
                          className="h-full bg-gradient-to-r from-[#b89758] via-[#ffd54f] to-[#e6c88b] rounded-full transition-[width] duration-150 ease-linear shadow-[0_0_8px_rgba(255,213,79,0.5)]"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════
            VIEW 4: 성채 활동 시설 12종 세로 3D 휠 네비게이터 (중앙 배치 & 가속 휠)
            ═════════════════════════════════════════════════════════════ */}
        {activeView === 'workstations' && (
          <div className="flex-1 w-full h-full relative overflow-hidden flex items-center justify-center min-h-[360px]">
            <CitadelFacilityWheelNavigator
              items={WORKSTATION_ITEMS}
              onSelect={handleWorkstationClick}
              tutorialStepId={tutorialStepId}
              buildingLevels={Object.fromEntries(
                Object.entries(state.buildings || {}).map(([k, v]) => [k, v?.level])
              )}
              registerableCodexCount={registerableCodexCount}
              shortcutSlots={shortcutSlots}
              onSaveShortcutSlot={handleSaveShortcutSlot}
              onClearShortcutSlot={handleClearShortcutSlot}
            />
          </div>
        )}

      </div>
      {/* ═════════════════════════════════════════════════════════════
          【건설·증축·입장 전용 커스텀 모달 (SheetModal)】 (리스트 아이템 터치 시 오픈)
          모바일/폴더블(갤럭시 폴드 커버화면 등)에서 100% 가득 찬 깔끔한 시트 및
          블러/키프레임 배제로 안드로이드 웹뷰 합성 글리치 원천 방지
          ═════════════════════════════════════════════════════════════ */}
      {selectedBuildingId && selectedBuildingData && (
        <SheetModal
          open={!!selectedBuildingId}
          onClose={handleCloseBuildingModal}
          zIndex="z-[150]"
          maxWidth="max-w-[92vw] sm:max-w-[480px] md:max-w-[540px]"
          title={
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-black/60 border border-[#b89758]/50 flex items-center justify-center shrink-0">
                <GameIcon name={selectedBuildingData.id} icon={selectedBuildingData.icon} size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-sm sm:text-base text-[#f3e5c8] truncate">
                    {tr(selectedBuildingData.name)}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#b89758]/20 text-[#ffd54f] border border-[#b89758]/40">
                    Lv.{selectedBuildingData.level}/10
                  </span>
                </div>
                <div className="text-[11px] text-[#cfd8e8]/75 truncate font-normal mt-0.5">
                  {tr(selectedBuildingData.description)}
                </div>
              </div>
            </div>
          }
          footer={
            <div className="flex items-center justify-between w-full gap-2">
              {/* 좌측: 시설 바로 입장 (해당 건물이 입장 가능한 경우) */}
              {selectedDrawerKey && selectedBuildingData.level > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    handlePlayClick();
                    setSelectedBuildingId(null);
                    onClose();
                    onEnterDrawer(selectedDrawerKey);
                  }}
                  className="py-1.5 px-3 rounded-lg bg-[#2a1e35] border border-[#a875d4] text-[#e0b8ff] font-bold text-xs hover:bg-[#352545] transition-all cursor-pointer flex items-center gap-1.5 shadow-sm shrink-0"
                >
                  <span>🚪</span>
                  <span>{tr('시설 바로 입장')}</span>
                </button>
              ) : <div />}

              {/* 우측: 닫기 & 건설/증축 실행 버튼 */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCloseBuildingModal}
                  className="py-1.5 px-3 rounded-lg bg-[#1a1c24] border border-[#3d4252] text-[#9da3af] hover:text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  {tr('닫기')}
                </button>

                {selectedIsConstructing ? (
                  <button
                    type="button"
                    disabled
                    className="py-1.5 px-3.5 rounded-lg bg-[#c8aa6e1a] border border-[#c8aa6e88] text-[#c8aa6e] font-bold text-xs opacity-75 cursor-not-allowed animate-pulse"
                  >
                    🔨 {tr('공사 진행 중')} ({formatDuration(selectedRemainSec, lang)})
                  </button>
                ) : tutorialRestriction.isRestricted ? (
                  <button
                    type="button"
                    onClick={() => {
                      handlePlayClick();
                      gm.addLog(`⚠️ [튜토리얼 지침] ${tutorialRestriction.message}`, 'system');
                    }}
                    className="py-1.5 px-3.5 rounded-lg bg-[#2a1714] border border-[#ff7043]/60 text-[#ffab91] font-extrabold text-xs cursor-not-allowed opacity-90 flex items-center gap-1.5 shadow-inner"
                    title={tutorialRestriction.message}
                  >
                    <span>🔒</span>
                    <span>{tr('생산 시설 우선 복원 필요')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-tutorial-target={
                      selectedBuildingId === 'butchery' && selectedBuildingData.level === 0 && (tutorialStepId === 'TUTORIAL_BUILD_REFINERY' || !tutorialStepId)
                        ? 'build-refinery'
                        : selectedBuildingId === 'tavern' && selectedBuildingData.level === 0 && tutorialStepId === 'TUTORIAL_BUILD_TAVERN'
                        ? 'build-tavern'
                        : tutorialProdTarget && selectedBuildingId === tutorialProdTarget.targetId && selectedBuildingData.level === 0
                        ? 'tutorial-confirm-build'
                        : undefined
                    }
                    data-tutorial-confirm-build="true"
                    disabled={selectedIsMax || !selectedPrereq.allowed || !selectedCanAfford}
                    onClick={() => {
                      handlePlayClick();
                      if (!selectedIsMax && selectedPrereq.allowed && gm.buildBuilding(selectedBuildingId)) {
                        setSelectedBuildingId(null);
                        onClearHighlight?.();
                      }
                    }}
                    className={`py-1.5 px-3.5 rounded-lg text-xs font-bold transition-all shadow-md ${
                      selectedCanAfford && !selectedIsMax && selectedPrereq.allowed
                        ? 'tg-btn-gold cursor-pointer hover:brightness-110 active:scale-95'
                        : 'bg-[#1b1e28] border border-[#2e3344] text-[#616a7d] cursor-not-allowed opacity-60'
                    }`}
                  >
                    {selectedIsMax
                      ? tr('★ 최고 레벨')
                      : (!selectedPrereq.allowed
                        ? tr('선행 조건 필요')
                        : (selectedBuildingData.level > 0 ? tr('⚡ 레벨업 공사 시작') : tr('🔨 건설 시작')))}
                  </button>
                )}
              </div>
            </div>
          }
        >
          <div className="flex flex-col gap-3 text-xs">
            {/* 🖼️ 시설 배너 이미지가 존재하는 시설인 경우에만 렌더링 (미존재 시설은 깔끔하게 생략하여 검은 공백 방지) */}
            {BUILDING_IMAGE_MAP[selectedBuildingData.id] && (
              <div className="relative w-full h-24 sm:h-28 rounded-xl overflow-hidden border border-[#3d372e]/60 shrink-0">
                <img
                  src={BUILDING_IMAGE_MAP[selectedBuildingData.id]}
                  alt={selectedBuildingData.name}
                  className={`w-full h-full object-cover ${
                    selectedBuildingData.level === 0 ? 'grayscale brightness-75' : 'brightness-95 contrast-105'
                  }`}
                  onError={(e) => {
                    const parent = (e.currentTarget as HTMLElement).parentElement;
                    if (parent) parent.style.display = 'none';
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#141720] via-transparent to-transparent pointer-events-none" />
              </div>
            )}

            {/* 🔒 튜토리얼 생산 시설 우선 복원 지침 배너 */}
            {tutorialRestriction.isRestricted && (
              <div className="p-3 rounded-xl bg-[#2a1714] border border-[#ff7043]/70 flex items-start gap-2.5 shadow-md">
                <span className="text-xl shrink-0">🛡️</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-[#ff8a65]">
                      {tr('방주 통제실 튜토리얼 지침')}
                    </span>
                    <span className="px-1.5 py-0.2 rounded text-[9.5px] font-black bg-[#ff7043]/25 text-[#ffab91] border border-[#ff7043]/40">
                      {tr('진행 필수')}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#ffd0c2] leading-relaxed mt-1">
                    {tr(tutorialRestriction.message || '우선 나머지 생산 시설 건설을 완료해 주십시오.')}
                  </p>
                  {tutorialRestriction.target && tutorialRestriction.target.targetId !== selectedBuildingId && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectBuilding(tutorialRestriction.target!.targetId);
                      }}
                      className="mt-2 py-1 px-2.5 rounded-lg bg-gradient-to-r from-[#ff7043] to-[#e64a19] text-[#08090b] font-black text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-md active:scale-95 hover:brightness-110"
                    >
                      <span>{tr(`목표 시설 [${tutorialRestriction.target.targetName}] 건설로 이동`)}</span>
                      <span>➔</span>
                    </button>
                  )}
                  {tutorialRestriction.target && !tutorialRestriction.target.isUnlocked && (
                    <button
                      type="button"
                      onClick={() => {
                        handlePlayClick();
                        onEnterDrawer('quests');
                      }}
                      className="mt-2 py-1 px-2.5 rounded-lg bg-[#2a1714] border border-[#ff7043] text-[#ffab91] font-black text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-md active:scale-95 hover:brightness-110"
                    >
                      <span>{tr('지휘관 퀘스트 보상 수령하러 가기')}</span>
                      <span>➔</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 🔨 공사 진행 중 안내 배너 */}
            {selectedIsConstructing && (
              <div className="p-3 rounded-xl bg-[#0a1424] border border-[#c8aa6e66] flex flex-col gap-2 shadow-md">
                <div className="flex items-center justify-between text-xs font-bold text-[#c8aa6e] tabular-nums">
                  <span className="flex items-center gap-1.5">
                    <span className="w-4 h-4 inline-flex items-center justify-center shrink-0 leading-none animate-spin text-xs">⚙️</span>
                    <span>Lv.{selectedBuildingData.construction!.targetLevel} {selectedBuildingData.level === 0 ? tr('신축 공사 진행 중...') : tr('증축 공사 진행 중...')}</span>
                  </span>
                  <span className="font-mono">{formatTimeLeft(selectedRemainSec, lang)} ({selectedProgressPct}%)</span>
                </div>
                <div className="w-full bg-[#050c18] rounded-full h-2.5 overflow-hidden border border-[#c8aa6e44]">
                  <div
                    className="bg-gradient-to-r from-[#c8aa6e] to-[#00f2fe] h-full transition-[width] duration-150 ease-linear shadow-[0_0_8px_#c8aa6e]"
                    style={{ width: `${selectedProgressPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* 🔒 테크트리 선행 미달 경고 배너 */}
            {!selectedPrereq.allowed && !selectedIsMax && (
              <div className="p-3 rounded-xl bg-[#2a1412] border border-[#ef535066] text-xs text-[#ff8a80] flex items-center gap-2.5 shadow-sm">
                <span className="text-xl">🔒</span>
                <div>
                  <div className="font-bold text-[#ef5350]">{tr('테크트리 선행 조건 미달')}</div>
                  <div className="text-[11px] text-[#cfd8dc] mt-0.5">{selectedPrereq.reason}</div>
                </div>
              </div>
            )}

            {/* 📜 상단: 시설 서사 및 배경 로어 */}
            <div className="p-3 rounded-xl bg-[#0d121c] border border-[#202738] flex flex-col gap-1.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-[#c8aa6e] font-bold">📜 {tr('시설 서사 및 배경')}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#c8aa6e22] text-[#c8aa6e]">
                  {selectedBuildingData.level > 0 ? `현재 Lv.${selectedBuildingData.level}` : tr('미건설 시설')}
                </span>
              </div>
              <div className="text-[11px] text-[#cfd8dc] leading-relaxed">
                {selectedLore}
              </div>
            </div>

            {/* ✨ 중단 1: 현재 가동 효과 */}
            {selectedStatusInfo && (
              <div className="p-3 rounded-xl bg-[#0a1816] border border-[#1e3e34] flex flex-col gap-1 shadow-xs">
                <div className="flex items-center justify-between text-[#9cd494] font-bold text-xs">
                  <span>✨ {tr('현재 가동 효과')} (Lv.{selectedBuildingData.level})</span>
                  {selectedStatusInfo.badge && (
                    <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-[#38ef7d22] text-[#38ef7d] border border-[#38ef7d44]">
                      {selectedStatusInfo.badge}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#e0e6ed] mt-0.5 font-medium leading-relaxed">
                  {selectedStatusInfo.currentText}
                </div>
              </div>
            )}

            {/* 🔮 중단 2: 다음 단계 승급 프리뷰 & 유지비 표기 */}
            {selectedStatusInfo && (
              <div className="p-3 rounded-xl bg-[#181326] border border-[#2d2244] flex flex-col gap-1 shadow-xs">
                <div className="text-[#ffd54f] font-bold text-xs flex items-center justify-between">
                  <span>🔮 {tr('다음 레벨 특전')} (Lv.{selectedNextLevel})</span>
                  {selectedIsMax ? (
                    <span className="text-[10px] text-[#8b9bb4]">MAX</span>
                  ) : (selectedNextUpkeep.amount > 0 || (selectedNextUpkeep.secondaryAmount && selectedNextUpkeep.secondaryAmount > 0)) ? (
                    <span className="text-[10px] font-mono text-[#ff8a80]">
                      ({[
                        selectedNextUpkeep.amount > 0 ? `${selectedNextUpkeep.resIcon} -${selectedNextUpkeep.amount}` : '',
                        selectedNextUpkeep.secondaryAmount && selectedNextUpkeep.secondaryAmount > 0 ? `${selectedNextUpkeep.secondaryIcon} -${selectedNextUpkeep.secondaryAmount}` : ''
                      ].filter(Boolean).join(', ')}/{upkeepSec}초)
                    </span>
                  ) : null}
                </div>
                <div className="text-[11px] text-[#ffd54f] mt-0.5 leading-relaxed font-medium">
                  {selectedStatusInfo.nextText}
                  {!selectedIsMax && selectedNextUpkeep.amount > 0 && selectedBuildingData.level < 4 && (
                    <span className="text-[10px] text-[#ff8a80] block mt-0.5">
                      * 4레벨부터 {upkeepSec}초마다 {selectedNextUpkeep.resIcon} {selectedNextUpkeep.resName} {selectedNextUpkeep.amount}개 유지비 소모 (Lv.1~3 무료 유지)
                    </span>
                  )}
                  {!selectedIsMax && (selectedBuildingId === 'lumberCamp' || selectedBuildingId === 'quarry') && selectedNextLevel >= 5 && (
                    <span className="text-[10px] text-[#c8aa6e] block mt-0.5 font-mono">
                      ⚙️ 시설 특화: 골드 유지비 -{Math.min(42, (selectedNextLevel - 4) * 7)}% 고유 감면 적용{selectedBuildingId === 'quarry' && selectedNextLevel >= 7 ? ' (30% 식량 분담)' : ''}
                    </span>
                  )}
                  {!selectedIsMax && selectedNextUpkeep.isDiscounted && (
                    <span className="text-[10px] text-[#38ef7d] block mt-0.5">
                      ✓ 인프라 시너지 감면 적용 중 (정가: {selectedNextUpkeep.originalAmount} ➔ 할인가: {selectedNextUpkeep.amount})
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* ⚡ / 🔨 하단: 강화 소모 자원 (커스텀 에셋 아이콘 & 충족 녹색 / 부족 적색 뱃지) */}
            {!selectedIsMax && (
              <div className="p-3 rounded-xl bg-[#0e1118] border border-[#222d42] flex flex-col gap-2 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#ededed]">
                    {selectedBuildingData.level > 0 ? tr('⚡ 증축 필요 자원') : tr('🔨 신축 필요 자원')}
                  </span>
                  <span className={selectedCanAfford ? 'text-[10px] text-[#9cd494] font-bold' : 'text-[10px] text-[#ff8585] font-bold animate-pulse'}>
                    {selectedCanAfford ? tr('✅ 모든 재료 보유') : tr('⚠️ 일부 자원 부족')}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {Object.entries(selectedCost).map(([resKey, reqAmt]) => {
                    const curAmt = (state.resources as unknown as Record<string, number>)[resKey] || 0;
                    const isEnough = curAmt >= (reqAmt as number);
                    const gmMeta = GameManager.getResourceMeta(resKey as any);
                    const meta = RES_NAMES_AND_ICONS[resKey] || (gmMeta?.name ? { label: gmMeta.name, icon: gmMeta.icon } : { label: resKey, icon: '📦' });

                    return (
                      <div
                        key={resKey}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-mono text-xs font-bold transition-all ${
                          isEnough
                            ? 'bg-[#1b2b20]/90 border-[#38ef7d66] text-[#9cd494]'
                            : 'bg-[#2b1719]/90 border-[#ef535066] text-[#ff8585] animate-pulse'
                        }`}
                      >
                        <GameIcon name={resKey} icon={meta.icon} size={16} />
                        <span className="font-sans text-[11px]">{tr(meta.label)}</span>
                        <span>{curAmt.toLocaleString()}/{(reqAmt as number).toLocaleString()}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </SheetModal>
      )}

      </div>
    </div>
  );
};
