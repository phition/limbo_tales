import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { PhaserGame } from './PhaserGame';
import { useGameManager } from './hooks/useGameManager';
import { ResourceBar } from './components/ResourceBar';
import { SystemMenuDrawer } from './components/SystemMenuDrawer';
import { EncyclopediaModal, EncyclopediaCategory } from './components/EncyclopediaModal';
import { GuestbookModal } from './components/GuestbookModal';
import { AuthScreen } from './screens/AuthScreen';
import { CommanderAuthOverlay } from './components/CommanderAuthOverlay';
import { FirebaseService, UserProfile } from './services/FirebaseService';
import { User } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { isFullscreen } from './utils/fullscreen';
import { SoundManager } from './managers/SoundManager';
import { initNativeBridge, registerBackButtonHandler, checkPendingBackgroundTimeout } from './utils/nativeBridge';
import { CitadelScreen } from './screens/CitadelScreen';
import { ExplorationScreen } from './screens/ExplorationScreen';
import { BattleScreen } from './screens/BattleScreen';
import { ArenaScreen } from './screens/ArenaScreen';
import { GameDialogModal } from './components/GameDialogModal';
import { GoogleAdModal } from './components/GoogleAdModal';
import { AppUpdateModal } from './components/AppUpdateModal';
const VideoWatermarkStudioModal = lazy(() =>
  import('./components/VideoWatermarkStudioModal').then(m => ({ default: m.VideoWatermarkStudioModal }))
);
import { AppVersionService, VersionCheckResult } from './services/AppVersionService';
import { gameConfirm } from './services/DialogService';
import { I18nService } from './i18n/I18nService';
import { useIsMobile } from './hooks/useIsMobile';

const SCREEN_COMPONENTS: Record<string, React.ComponentType> = {
  citadel: CitadelScreen,
  exploration: ExplorationScreen,
  battle: BattleScreen,
  arena: ArenaScreen,
};


/** 🌟 앱 시작 시 잔여 세션 존재 여부 판별 (명시적 로그아웃 상태가 아니고 기존 세션/세이브 흔적이 남아있는 경우) */
const checkHasRemainingSession = (): boolean => {
  try {
    if (localStorage.getItem('auth_explicitly_logged_out') === 'true') {
      return false;
    }
    if (localStorage.getItem('limbo_has_session') === 'true') {
      return true;
    }
    if (localStorage.getItem('limbo_saved_email')) {
      return true;
    }
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('limbo_save_v1_') && !key.endsWith('_guest')) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
};

/** 🌟 세이브 데이터의 실질적인 진행도 가치(Score) 계산 함수 */
const evaluateSaveProgress = (data: Record<string, unknown> | null): number => {
  if (!data) return 0;
  let score = 0;

  // 1. 던전 해금 층수 (가장 중요: 층당 10,000점)
  const floor = Number(data.unlockedDungeonFloor || data.dungeonFloor || 1);
  score += floor * 10000;

  // 2. 보유 용병단 최고 레벨 및 총 레벨 (레벨당 1,000점)
  const barracks = (data.barracks as Array<{ level?: number }>) || [];
  const party = (data.party as Array<{ level?: number }>) || [];
  const allHeroes = [...barracks, ...party];
  let maxHeroLevel = 1;
  let totalHeroLevels = 0;
  allHeroes.forEach(h => {
    if (h && typeof h.level === 'number') {
      maxHeroLevel = Math.max(maxHeroLevel, h.level);
      totalHeroLevels += h.level;
    }
  });
  score += maxHeroLevel * 1000 + totalHeroLevels * 100;

  // 3. 건물 총 레벨 (레벨당 500점)
  const buildings = (data.buildings as Record<string, { level?: number; unlocked?: boolean }>) || {};
  Object.values(buildings).forEach(b => {
    if (b) {
      if (b.unlocked) score += 200;
      if (typeof b.level === 'number') score += b.level * 500;
    }
  });

  // 4. 보유 골드 및 에테르 (자원 척도)
  const resources = (data.resources as Record<string, number>) || {};
  const gold = Number(resources.gold || 0);
  const ether = Number(resources.ether || 0);
  score += Math.min(gold / 10, 5000) + Math.min(ether, 5000);

  // 5. 📜 심연의 백과(도감) 수집 완성도 (완성 컬렉션당 1,500점 가산 -> 도감 데이터 유실 방지)
  const codexMap = (data.codexUnlockedItems as Record<string, boolean>) || {};
  const completedCodexCount = Object.values(codexMap).filter(Boolean).length;
  score += completedCodexCount * 1500;

  // 6. ⚔️ 아비치 및 층 정화 진행도 (위상 높은 심연 정복 가치 반영)
  const aviciTier = Number(data.unlockedAviciTier || 0);
  score += aviciTier * 4000;
  const purified = (data.purifiedFloors as number[]) || [];
  score += purified.length * 2500;

  // 7. 📜 완료 퀘스트 (퀘스트당 800점)
  const quests = (data.quests as Array<{ status?: string }>) || [];
  const completedQuests = quests.filter(q => q && q.status === 'completed').length;
  score += completedQuests * 800;

  // 8. 🛡️ 장비 인벤토리, 착용 장비 및 마도서 보유 가치 (개당 100점)
  const equips = (data.equipmentInventory as unknown[]) || [];
  const books = (data.skillBookInventory as unknown[]) || [];
  let equippedCount = 0;
  allHeroes.forEach(h => {
    if (h && (h as any).equipment) {
      Object.values((h as any).equipment).forEach(eq => {
        if (eq) equippedCount++;
      });
    }
  });
  score += (equips.length + books.length + equippedCount) * 100;

  // 9. 🏆 결투장 랭킹 평점 반영
  const arenaRating = Number(data.currentArenaRating || 800);
  if (arenaRating > 800) {
    score += Math.min(5000, (arenaRating - 800) * 2);
  }

  return score;
};

/** 아직 진행이 없는 초기 상태의 세이브인지 (던전 미진입, 완료 퀘스트 없음) */
const isFreshSave = (data: Record<string, unknown> | null): boolean => {
  if (!data) return true;
  const quests = (data.quests as Array<{ status?: string }>) || [];
  return !data.hasEnteredDungeon
    && Number(data.unlockedDungeonFloor || 1) <= 1
    && !quests.some(q => q?.status === 'completed');
};

const getSaveTime = (data: Record<string, unknown> | null): number =>
  Number(data?.lastSavedAt || data?.lastTickTimestamp || 0);

/**
 * 로컬과 클라우드 중 사용할 세이브 결정: 더 최근에 저장된 쪽을 사용.
 * 진행도 점수는 재화 사용이나 대원 전사로도 내려가므로 시각을 알 수 없을 때만 비교.
 * 단, 최신 쪽이 초기 상태이고 반대쪽에 진행 기록이 있으면 기록이 있는 쪽을 보존.
 */
const pickSave = (local: Record<string, unknown>, cloud: Record<string, unknown>, uid: string): 'local' | 'cloud' => {
  const localFresh = isFreshSave(local);
  const cloudFresh = isFreshSave(cloud);
  if (localFresh !== cloudFresh) return localFresh ? 'cloud' : 'local';
  const localTime = getSaveTime(local);
  const cloudTime = getSaveTime(cloud);
  if (!localTime || !cloudTime) {
    return evaluateSaveProgress(cloud) > evaluateSaveProgress(local) ? 'cloud' : 'local';
  }
  // 클라우드 저장본을 이 기기가 올렸다면 로컬이 같거나 더 최신
  if (cloudTime === Number(localStorage.getItem(`limbo_cloud_uploaded_at_${uid}`) || 0)) return 'local';
  // 로컬 저장 직후 클라우드에 올리므로 몇 초 차이는 같은 저장으로 간주
  return cloudTime > localTime + 5000 ? 'cloud' : 'local';
};

export const App: React.FC = () => {
  const { state, gm } = useGameManager();
  const [menuOpen, setMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideInitialTab, setGuideInitialTab] = useState<EncyclopediaCategory>('all');
  const [guideInitialQuery, setGuideInitialQuery] = useState('');
  const [guestbookOpen, setGuestbookOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  // 📱 모바일/클라이언트 앱 버전 체크 및 업데이트 모달 상태
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  // 🎬 AI 영상 워터마크 제거 스튜디오 (URL 파라미터 ?tool=watermark, ?studio=delogo 연동 - 모바일 빌드 및 일반 계정 제외)
  const [watermarkStudioOpen, setWatermarkStudioOpen] = useState(() => {
    if (Capacitor.isNativePlatform() || typeof window === 'undefined') return false;
    const p = new URLSearchParams(window.location.search);
    return p.has('watermark') || p.get('tool') === 'watermark' || p.get('studio') === 'delogo' || p.get('page') === 'watermark-remover';
  });
  const [updateCheckResult, setUpdateCheckResult] = useState<VersionCheckResult | null>(null);

  // 📱 앱 구동 시 최신 버전 확인 (자동)
  useEffect(() => {
    let isMounted = true;
    const checkAppVersion = async () => {
      try {
        const vs = AppVersionService.getInstance();
        const res = await vs.checkUpdate();
        if (!isMounted) return;
        setUpdateCheckResult(res);

        if (res.hasUpdate) {
          // 강제 업데이트이거나 오늘 하루 건너뛰기가 설정되지 않은 경우 모달 팝업
          if (res.isForceUpdate || !vs.isDismissedForToday()) {
            setUpdateModalOpen(true);
          }
        }
      } catch (err) {
        console.warn('[App] App version check failed:', err);
      }
    };

    // UI 및 Auth 안정화 후 1.5초 뒤 백그라운드 체크
    const timer = setTimeout(checkAppVersion, 1500);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, []);

  // 📱 시스템 메뉴 또는 인게임 수동 버전 확인 이벤트 구독
  useEffect(() => {
    const handleManualVersionCheck = async () => {
      const vs = AppVersionService.getInstance();
      vs.resetDismiss();
      const res = await vs.checkUpdate();
      setUpdateCheckResult(res);
      if (res.hasUpdate) {
        setUpdateModalOpen(true);
      } else {
        gm.addLog(`[버전 확인] 현재 최신 버전(v${res.currentVersion})을 이용 중입니다.`, 'system');
      }
    };
    gm.on('checkAppVersion', handleManualVersionCheck);
    return () => {
      gm.off('checkAppVersion', handleManualVersionCheck);
    };
  }, [gm]);

  // 🌐 전역 다국어 DOM 번역 엔진 초기화
  useEffect(() => {
    I18nService.getInstance().initDomTranslator();
  }, []);

  // 📖 전역 백과사전 다이렉트 검색 이벤트 구독
  useEffect(() => {
    const handleOpenEnc = (data: any) => {
      // 튜토리얼 진행 중에는 백과사전 모달 팝업 방지
      try {
        const tutState = localStorage.getItem('ark_tutorial_state');
        if (tutState) {
          const parsed = JSON.parse(tutState);
          if (parsed?.isActive) return;
        }
      } catch (_) {}

      if (data?.tab) setGuideInitialTab(data.tab);
      if (data?.query !== undefined) setGuideInitialQuery(data.query);
      setGuideOpen(true);
    };
    gm.on('openEncyclopedia', handleOpenEnc);
    return () => {
      gm.off('openEncyclopedia', handleOpenEnc);
    };
  }, [gm]);

  const isMobile = useIsMobile();
  const isLargeScreen = !isMobile;

  // 📋 전역 방명록 (게시판) 모달 오픈 이벤트 구독
  useEffect(() => {
    const handleOpenGuestbook = () => {
      // 대형 화면에서는 성채 좌측 뷰포트에 인라인으로 열리므로 전역 모달 생략
      if (isMobile) {
        setGuestbookOpen(true);
      }
    };
    gm.on('openGuestbook', handleOpenGuestbook);
    return () => {
      gm.off('openGuestbook', handleOpenGuestbook);
    };
  }, [gm, isMobile]);

  // 🌟 [지휘관 확인 중....] 오버레이 연출 상태
  const [isVerifyingCommander, setIsVerifyingCommander] = useState(() => checkHasRemainingSession());
  const [commanderAuthCompleted, setCommanderAuthCompleted] = useState(false);
  const [syncStatusDetail, setSyncStatusDetail] = useState('방주 원정대 세션 및 성채 기록 동기화 중...');

  useEffect(() => {
    const fb = FirebaseService.getInstance();

    // 🛡️ iframe / 차단 환경 안전 타이머 (최대 3초 내에 auth 응답 없을 시 게스트로 강제 진입)
    const safetyTimer = setTimeout(() => {
      setAuthChecked((prev) => {
        if (!prev) {
          console.warn('⚠️ [App] Auth 대기 시간 초과(3초) - 로컬 게스트 모드로 자동 시작합니다.');
          setIsVerifyingCommander(false);
          gm.setCurrentUser('guest');
          const hasLocal = gm.loadGame();
          if (!hasLocal) {
            gm.initDefaultData();
          }
          gm.finishAccountLoad(false);
          checkPendingBackgroundTimeout(gm);
          gm.emit('resourcesChanged');
          return true;
        }
        return prev;
      });
    }, 3000);

    // ☁️ 클라우드 확인에 실패한 채 시작했을 때, 연결이 돌아오면 다시 확인한 뒤 업로드를 허용
    let cloudRetryTimer: ReturnType<typeof setInterval> | null = null;
    const stopCloudRetry = () => {
      if (cloudRetryTimer) clearInterval(cloudRetryTimer);
      cloudRetryTimer = null;
    };
    const startCloudRetry = (uid: string, baseLocal: Record<string, unknown> | null) => {
      stopCloudRetry();
      let busy = false;
      cloudRetryTimer = setInterval(async () => {
        if (busy) return;
        if (gm.getCurrentUserId() !== uid) {
          stopCloudRetry();
          return;
        }
        busy = true;
        try {
          const cloud = await fb.loadProgress();
          if (gm.getCurrentUserId() !== uid || !cloudRetryTimer) return;
          if (cloud && (!baseLocal || pickSave(baseLocal, cloud, uid) === 'cloud')) {
            // 전투 중에 데이터가 바뀌지 않도록 성채에 있을 때만 적용
            if (gm.currentScreen !== 'citadel') return;
            stopCloudRetry();
            const current = localStorage.getItem(gm.getSaveKey());
            if (current) localStorage.setItem(`${gm.getSaveKey()}_backup`, current);
            gm.applyCloudProgress(cloud);
            gm.finishAccountLoad(true);
            gm.saveGame();
            gm.addLog('☁️ 연결이 복구되어 클라우드에 저장된 더 최근의 방주 기록을 불러왔습니다.', 'system', 'citadel');
          } else {
            stopCloudRetry();
            gm.finishAccountLoad(true);
            gm.saveToCloud();
          }
        } catch (_) {
          // 아직 연결되지 않음 -> 다음 주기에 다시 시도
        } finally {
          busy = false;
        }
      }, 20000);
    };

    const unsubscribe = fb.onAuthChange(async (user, profile) => {
      clearTimeout(safetyTimer);
      stopCloudRetry();
      if (user) {
        setIsVerifyingCommander(true);
        localStorage.setItem('limbo_has_session', 'true');
        setCurrentUser(user);
        setUserProfile(profile);

        // 3. 게스트 데이터 승계는 오직 [최초 게스트 플레이 후 첫 회원가입 전환] 시에만 허용 (로그아웃 후 다른 계정 로그인 시 혼합 원천 차단)
        // 계정 상태를 초기화하기 전에 먼저 읽어 둠
        const wasExplicitlyLoggedOut = localStorage.getItem('auth_explicitly_logged_out') === 'true';
        const guestRaw = !wasExplicitlyLoggedOut ? (localStorage.getItem('limbo_save_v1_guest') || localStorage.getItem(gm.getSaveKeyForUid('guest'))) : null;

        // 🛡️ 이전 계정 잔여 메모리 및 비동기 저장 타이머 완전 초기화
        gm.cancelPendingCloudSave();
        gm.clearForLogout();
        gm.setCurrentUser(user.uid);

        // 1. 로컬 저장소 세이브 확인
        const localSaveKey = gm.getSaveKey();
        const localRaw = localStorage.getItem(localSaveKey);
        let localData: Record<string, unknown> | null = null;
        if (localRaw) {
          try {
            localData = JSON.parse(localRaw) as Record<string, unknown>;
          } catch (_) {}
        }

        // 2. 클라우드 세이브 확인
        setSyncStatusDetail('방주 클라우드 데이터 확인 및 최신 세이브 동기화 중...');
        let cloudData: Record<string, unknown> | null = null;
        let cloudLoadFailed = false;
        try {
          cloudData = await fb.loadProgress();
        } catch (e) {
          console.warn('⚠️ [세이브 동기화] 클라우드 데이터 로드 통신 실패 (네트워크 장애 등):', e);
          cloudLoadFailed = true;
        }
        if (gm.getCurrentUserId() !== user.uid) return; // 확인하는 동안 계정이 바뀜

        let offerPendingGuestSave = false;
        let guestData: Record<string, unknown> | null = null;
        if (guestRaw) {
          try {
            guestData = JSON.parse(guestRaw) as Record<string, unknown>;
          } catch (_) {}
        }

        const localScore = evaluateSaveProgress(localData);
        const cloudScore = evaluateSaveProgress(cloudData);
        const guestScore = evaluateSaveProgress(guestData);

        const localTime = getSaveTime(localData);
        const cloudTime = getSaveTime(cloudData);

        console.log(`📊 [세이브 정밀 비교] 계정: ${user.email || user.uid}`);
        console.log(`  - 로컬 진행도: ${localScore}점 (시간: ${localTime ? new Date(localTime).toLocaleTimeString() : '없음'})`);
        console.log(`  - 클라우드 진행도: ${cloudScore}점 (시간: ${cloudTime ? new Date(cloudTime).toLocaleTimeString() : '없음'})`);
        console.log(`  - 게스트 진행도: ${guestScore}점`);

        // 이 시점부터 로컬 저장 허용. 클라우드 업로드는 클라우드 내용을 확인한 경우에만 허용
        gm.finishAccountLoad(!cloudLoadFailed);
        if (cloudLoadFailed) {
          startCloudRetry(user.uid, localData);
          if (localData) {
            console.log('💾 [세이브 동기화] 네트워크 장애 발생 -> 로컬 캐시 데이터 적용 (클라우드 덮어쓰기 방지)');
            gm.loadGame();
          } else if (guestData && !isFreshSave(guestData)) {
            console.log('💾 [세이브 동기화] 클라우드 응답 지연 -> 로컬 게스트 진행 데이터를 우선 적용합니다.');
            gm.applyCloudProgress(guestData);
            gm.saveGame();
          } else {
            console.warn('⚠️ [세이브 동기화] 클라우드 응답 지연 및 로컬 데이터 없음 -> 기본 초기 데이터로 로컬 시작');
            const hasLocal = gm.loadGame();
            if (!hasLocal) {
              gm.initDefaultData();
              gm.saveGame();
            }
          }
        } else if (cloudData && localData) {
          // 양쪽 모두 데이터가 존재할 때: 더 최근에 저장된 쪽을 적용 (판정 기준은 pickSave 참고)
          const mergeCloudNonDestructiveIntoLocal = () => {
            gm.restoreAndMergeCodexSafeguard(
              cloudData.codexUnlockedItems as any,
              cloudData.codexUnlockOrder as any,
              cloudData.codexUnlockedTimestamps as any
            );
            if (cloudData.bossClearTimes && typeof cloudData.bossClearTimes === 'object') {
              const incomingTimes = cloudData.bossClearTimes as Record<number, number>;
              const mergedTimes = { ...(gm.bossClearTimes || {}) };
              Object.entries(incomingTimes).forEach(([floor, time]) => {
                const f = Number(floor);
                if (!mergedTimes[f] || (time > 0 && time < mergedTimes[f])) {
                  mergedTimes[f] = time;
                }
              });
              gm.bossClearTimes = mergedTimes;
            }
            if (cloudData.purifiedFloors && Array.isArray(cloudData.purifiedFloors)) {
              gm.purifiedFloors = Array.from(new Set([...(gm.purifiedFloors || []), ...((cloudData.purifiedFloors as number[]) || []).map(Number)])).filter(n => !isNaN(n));
            }
            if (cloudData.unlockedDungeonFloor) {
              gm.unlockedDungeonFloor = Math.max(gm.unlockedDungeonFloor || 1, Number(cloudData.unlockedDungeonFloor || 1));
            }
            if (cloudData.unlockedAviciTier !== undefined) {
              gm.unlockedAviciTier = Math.max(gm.unlockedAviciTier || 0, Number(cloudData.unlockedAviciTier || 0));
            }
            if (cloudData.cemetery && Array.isArray(cloudData.cemetery)) {
              const incoming = cloudData.cemetery as any[];
              const map = new Map((gm.cemetery || []).map(h => [h.id, h]));
              incoming.forEach(h => {
                if (h && h.id && !map.has(h.id)) {
                  map.set(h.id, h);
                }
              });
              gm.cemetery = Array.from(map.values()).slice(0, 10);
            }
          };

          if (pickSave(localData, cloudData, user.uid) === 'cloud') {
            console.log('☁️ [세이브 동기화] 클라우드 저장이 더 최근이므로 클라우드 데이터를 적용합니다.');
            gm.loadGame();
            gm.applyCloudProgress(cloudData);
            // 다른 기기에서 이어서 진행한 기록이므로 이 기기에 남은 전투 화면은 사용하지 않음
            gm.currentScreen = 'citadel';
            gm.currentMonsters = [];
            gm.clearDungeonSession();
            gm.saveGame();
          } else {
            console.log('💾 [세이브 동기화] 로컬 저장이 최신이므로 로컬 데이터를 적용하고 클라우드에 동기화합니다.');
            gm.loadGame();
            mergeCloudNonDestructiveIntoLocal();
            gm.saveGame();
            gm.saveToCloud();
          }
        } else if (cloudData) {
          console.log('☁️ [세이브 동기화] 새 기기/환경 접속 -> 클라우드 진행 데이터 복원');
          gm.applyCloudProgress(cloudData);
          gm.saveGame();
        } else if (localData) {
          console.log('💾 [세이브 동기화] 로컬 데이터 복원 및 클라우드 업로드');
          gm.loadGame();
          gm.saveToCloud();
        } else if (guestData && !isFreshSave(guestData)) {
          // 🚀 신규 계정 첫 로그인인데 이전 게스트 세이브가 존재하는 경우 -> 1회 자동 승계 후 게스트 세이브 소거
          console.log(`🚀 [게스트 데이터 마이그레이션] 이전 게스트 진행 데이터(점수: ${guestScore})를 새 지휘관 계정(${user.uid})으로 1회 승계합니다.`);
          gm.clearForLogout();
          gm.setCurrentUser(user.uid);
          gm.finishAccountLoad(true);
          gm.applyCloudProgress(guestData);
          gm.saveGame();
          gm.saveToCloud();
          try {
            localStorage.removeItem('limbo_save_v1_guest');
            localStorage.removeItem(gm.getSaveKeyForUid('guest'));
          } catch (_) {}
          gm.addLog('[원정대 인계 완료] 이전 게스트로 탐험하던 방주 기록이 지휘관 계정에 안전하게 귀속되었습니다!', 'reward');
        } else {
          // 진짜 신규 사용자
          console.log('🌱 [세이브 동기화] 저장 데이터 없음 -> 신규 방주 원정 시작');
          const hasLocal = gm.loadGame();
          if (!hasLocal) {
            gm.initDefaultData();
            gm.saveGame();
            gm.saveToCloud();
            offerPendingGuestSave = !fb.isAnonymousUser();
          }
        }
        if (import.meta.env.DEV) {
          // 전역 콘솔 수동 복구 및 업그레이드 함수 바인딩 (PC 개발/테스트 전용)
          (window as any).__setupFloor3 = () => {
            console.log('✨ [수동 복원 트리거] 3층 상태로 전환합니다.');
            gm.setupFloor3Progress();
          };
          (window as any).__applyCommanderMaxUpgrade = () => {
            console.log('👑 [수동 복원 트리거] 지휘관 최고 전력 상태로 전환합니다.');
            gm.applyCommanderMaxUpgrade();
          };
        }

        checkPendingBackgroundTimeout(gm);

        // 지휘관 확인 및 동기화 완료 연출 -> 성채로 부드럽게 진입
        setSyncStatusDetail('생체 인증 동기화 완료. 방주 성채로 진입합니다.');
        setCommanderAuthCompleted(true);
        setTimeout(() => {
          setIsVerifyingCommander(false);
          setAuthChecked(true);
        }, 500);

        // 📜 게스트로 플레이한 뒤 로그아웃하고 새 계정을 만든 경우: 보관해 둔 게스트 기록을 이어받을지 확인
        if (offerPendingGuestSave) {
          let pending: Record<string, unknown> | null = null;
          try {
            pending = JSON.parse(localStorage.getItem('limbo_pending_guest_save') || 'null');
          } catch (_) {}
          if (pending && !isFreshSave(pending)) {
            const pendingSave = pending;
            setTimeout(async () => {
              const ok = await gameConfirm({
                title: '게스트 기록 이어받기',
                message: `이 기기에 게스트로 플레이한 기록이 있습니다. (심연 ${Number(pendingSave.unlockedDungeonFloor || 1)}층)\n새 계정으로 이어받을까요?`,
                icon: '📜',
                confirmText: '이어받기',
                cancelText: '새로 시작',
              });
              if (!ok || gm.getCurrentUserId() !== user.uid) return;
              gm.applyCloudProgress(pendingSave);
              gm.saveGame();
              gm.saveToCloud();
              localStorage.removeItem('limbo_pending_guest_save');
              localStorage.removeItem('limbo_pending_guest_uid');
              gm.addLog('[원정대 인계 완료] 이전 게스트로 탐험하던 방주 기록이 지휘관 계정에 안전하게 귀속되었습니다!', 'reward');
            }, 1500);
          }
        }
      } else {
        localStorage.removeItem('limbo_has_session');
        setCurrentUser(null);
        setUserProfile(null);
        setIsVerifyingCommander(false);
        setAuthChecked(true);

        // 🛡️ 로그아웃 시 지휘관 메모리 및 타이머 완전 클리어
        gm.cancelPendingCloudSave();
        gm.clearForLogout();
        gm.setCurrentUser('guest');
        if (import.meta.env.DEV) {
          (window as any).__applyCommanderMaxUpgrade = () => {
            console.log('👑 [수동 복원 트리거] 지휘관 최고 전력 상태로 전환합니다.');
            gm.applyCommanderMaxUpgrade();
          };
        }
        gm.emit('resourcesChanged');
        gm.emit('buildingUpdated');
        gm.emit('partyUpdated', gm.party);
        gm.emit('questUpdated');
        gm.emit('inventoryUpdated', gm.equipmentInventory);
      }
    });

    return () => {
      clearTimeout(safetyTimer);
      stopCloudRetry();
      unsubscribe();
    };
  }, [gm]);

  // 🌟 [전체화면/창모드 전환 토스트]: 모드 전환 시 하단에 안내 메시지 노출 후 정확히 1초 뒤 자동 소멸
  const [fullscreenToast, setFullscreenToast] = useState<{ icon: string; text: string } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const handleFullscreenChange = () => {
      const isFs = isFullscreen();
      const msg = isFs
        ? '전체 화면 모드로 전환되었습니다'
        : '창 모드로 전환되었습니다 (ESC)';

      setFullscreenToast({
        icon: isFs ? '🖥️' : '🗗',
        text: msg,
      });

      // ⏱️ 1초(1000ms) 후 자동으로 토스트 메시지 제거
      timer = setTimeout(() => {
        setFullscreenToast(null);
      }, 1000);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  // 🚪 게임 종료 확인 대화상자 처리
  const isExitConfirmOpenRef = useRef(false);

  const requestGameExit = useCallback(async () => {
    if (isExitConfirmOpenRef.current) return;
    isExitConfirmOpenRef.current = true;
    try {
      const confirmed = await gameConfirm({
        title: '게임 종료',
        message: '게임을 종료할까요?\n(진행 중인 모든 상태는 자동으로 안전하게 저장됩니다)',
        icon: '🚪',
        confirmText: '종료',
        cancelText: '계속하기',
        tone: 'danger',
      });
      if (confirmed) {
        gm.saveGame();
        if (Capacitor.isNativePlatform()) {
          CapApp.exitApp();
        } else {
          window.close();
        }
      }
    } finally {
      isExitConfirmOpenRef.current = false;
    }
  }, [gm]);

  // 📱 모바일 네이티브 브릿지 (상태바, 세로 고정, 뒤로가기 버튼) 초기화 및 백그라운드 초과 복구
  useEffect(() => {
    initNativeBridge(requestGameExit); // 중단된 던전 세션 복원은 계정 데이터를 불러온 뒤에 수행
  }, [requestGameExit]);

  useEffect(() => {
    const unregister = registerBackButtonHandler(async () => {
      // 1. 최상위 메뉴창들 (가이드, 방명록, 시스템 메뉴 드로어)
      if (guideOpen) {
        setGuideOpen(false);
        return true;
      }
      if (guestbookOpen) {
        setGuestbookOpen(false);
        return true;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return true;
      }

      // 2. ⚔️ 던전 탐험('exploration') 또는 전투('battle') 화면:
      // 뒤로 돌아가는 것(성채 복귀 등)을 완전히 차단하고 "게임을 종료할까요?" 모달 표시
      if (state.currentScreen === 'exploration' || state.currentScreen === 'battle') {
        requestGameExit();
        return true;
      }

      // 3. 🏰 성채('citadel') 화면에서도 뒤로가기 시 게임 종료 확인 모달 표시
      if (state.currentScreen === 'citadel') {
        requestGameExit();
        return true;
      }

      // 4. 아레나 등 기타 화면에서는 성채로 복귀
      if (state.currentScreen === 'arena') {
        gm.navigateTo('citadel');
        return true;
      }

      return false;
    });
    return () => unregister();
  }, [guideOpen, guestbookOpen, menuOpen, state.currentScreen, gm, requestGameExit]);

  // 🎵 상황별 배경 음악(BGM) 중앙 자동 전환 관리
  useEffect(() => {
    if (!authChecked) return;

    if (!currentUser) {
      SoundManager.getInstance().playBgm('citadel');
      return;
    }

    if (state.currentScreen === 'citadel') {
      SoundManager.getInstance().playBgm('citadel');
    } else if (state.currentScreen === 'exploration') {
      SoundManager.getInstance().playBgm('dungeon');
    } else if (state.currentScreen === 'battle') {
      const isBoss = (gm.currentMonsters || []).some(m => m.type === 'boss');
      SoundManager.getInstance().playBgm(isBoss ? 'boss' : 'battle');
    } else if (state.currentScreen === 'arena') {
      SoundManager.getInstance().playBgm('battle');
    }
  }, [authChecked, currentUser, state.currentScreen, gm.currentMonsters]);

  // 🌟 브라우저 탭 활성화/복귀 시 오프라인 시간 경과 자동 정산 및 백그라운드 초과 복구
  useEffect(() => {
    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        checkPendingBackgroundTimeout(gm);
        const report = gm.processOfflineProgress();
        if (report) {
          gm.emit('resourcesChanged');
          gm.emit('buildingUpdated');
          gm.emit('partyUpdated', gm.party);
          gm.emit('update');
        }
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [gm]);

  // 📢 전 차원 시스템 공지/메시지 토스트 알림 상태
  const [systemAnnouncement, setSystemAnnouncement] = useState<{ id: string; text: string } | null>(null);
  const seenSystemMsgIdsRef = useRef<Set<string>>(new Set());
  const initialMountTimeRef = useRef<number>(Date.now());

  useEffect(() => {
    // 1. 로컬 GameManager의 systemBroadcast 이벤트 수신 (내가 각성에 성공했을 때 즉시 연출)
    const handleLocalBroadcast = (text: string) => {
      const msgId = `local_${Date.now()}_${Math.random()}`;
      seenSystemMsgIdsRef.current.add(msgId);
      setSystemAnnouncement({ id: msgId, text });
    };
    gm.on('systemBroadcast', handleLocalBroadcast);

    // 2. Firebase RTDB를 통한 실시간 전 차원 시스템 메세지 감지 (타 지휘관 또는 서버 방송)
    const fb = FirebaseService.getInstance();
    const unsubscribeFb = fb.listenGuestbookMessages((messages) => {
      if (!messages || messages.length === 0) return;
      const now = Date.now();
      const newSysMsg = messages.find(m => 
        m.authorName === '시스템' &&
        !seenSystemMsgIdsRef.current.has(m.id) &&
        m.createdAt >= Math.max(initialMountTimeRef.current - 5000, now - 15000)
      );

      if (newSysMsg) {
        seenSystemMsgIdsRef.current.add(newSysMsg.id);
        setSystemAnnouncement({ id: newSysMsg.id, text: newSysMsg.content });
      }
    });

    return () => {
      gm.off('systemBroadcast', handleLocalBroadcast);
      unsubscribeFb();
    };
  }, [gm]);

  // 시스템 공지 6초 후 자동 소멸
  useEffect(() => {
    if (!systemAnnouncement) return;
    const timer = setTimeout(() => {
      setSystemAnnouncement(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [systemAnnouncement]);

  // 🌟 1. 잔여 세션이 존재하여 '지휘관 확인 중....' 오버레이 연출 중인 경우
  if (isVerifyingCommander) {
    return (
      <CommanderAuthOverlay
        subMessage={syncStatusDetail}
        isCompleted={commanderAuthCompleted}
      />
    );
  }

  // 🌟 2. Firebase Auth 초기 상태 확인 중 (세션 없는 첫 방문 또는 대기 중)
  if (!authChecked) {
    return (
      <div className="w-full h-full min-h-screen bg-[#08090d] flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 border-3 border-[#c8aa6e] border-t-transparent rounded-full animate-spin" />
        <div className="text-xs font-mono text-[#c8aa6e] tracking-wider">CONNECTING TO LIMBO ARK...</div>
      </div>
    );
  }

  // 미인증 상태 -> 로그인/회원가입 화면 노출
  if (!currentUser) {
    return (
      <>
        <AuthScreen
          onLoginSuccess={(profile) => {
            try {
              localStorage.removeItem('auth_explicitly_logged_out');
            } catch (_) {}
            setUserProfile(profile);
          }}
        />
        {/* 🌟 창 및 전체 화면 모드 전환 시 하단 토스트 알림 (1초 후 자동 소멸) */}
        {fullscreenToast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999] pointer-events-none animate-fade-in transition-all">
            <div className="px-4 py-2 rounded-full bg-[#0d0f14ee] border border-[#c8aa6e88] text-white text-xs font-bold shadow-[0_4px_25px_rgba(200, 170, 110,0.4)] backdrop-blur-md flex items-center gap-2 tracking-wide">
              <span className="text-sm">{fullscreenToast.icon}</span>
              <span className="text-[#e2e8f0]">{fullscreenToast.text}</span>
            </div>
          </div>
        )}
      </>
    );
  }

  // 🏰 큰 화면일 때는 던전 탐험(exploration)과 전투(battle)도 CitadelScreen의 우측 패널 내부에서 렌더링
  const isDesktopSplitScreen = isLargeScreen && (state.currentScreen === 'exploration' || state.currentScreen === 'battle');
  const ActiveScreen = isDesktopSplitScreen ? CitadelScreen : (SCREEN_COMPONENTS[state.currentScreen] ?? CitadelScreen);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#0b0d13' }}>
      {/* Phaser 배경 레이어 (z-index: 0) */}
      <PhaserGame activeScene={state.currentScreen} />

      {/* React UI 레이어 (z-index: 10) */}
      <div
        id="ui-layer"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 10,
          display: 'flex',
          alignItems: 'stretch',
          justifyContent: 'center',
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          paddingLeft: 'env(safe-area-inset-left, 0px)',
          paddingRight: 'env(safe-area-inset-right, 0px)',
          boxSizing: 'border-box',
        }}
      >
        <div className="game-column w-full flex flex-col h-full overflow-hidden">
          {/* 전역 최상단 자원 바: 모닥불 표시 + 햄버거 메뉴 버튼 */}
          <ResourceBar
            resources={state.resources}
            bonfireStacks={state.bonfireStacks}
            bonfireWarmthTime={state.bonfireWarmthTime}
            onOpenMenu={() => setMenuOpen(true)}
          />
          <div className="flex-1 min-h-0 relative flex flex-col overflow-hidden">
            <ActiveScreen key={isDesktopSplitScreen || state.currentScreen === 'citadel' ? 'citadel-shell' : state.currentScreen} />
          </div>
        </div>
      </div>

      {/* 우측 슬라이드 인 시스템 메뉴 드로어 */}
      <SystemMenuDrawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onOpenGuide={() => setGuideOpen(true)}
        onOpenGuestbook={() => setGuestbookOpen(true)}
      />

      {/* 📖 방주 백과사전 & 종합 도감 (Searchable Encyclopedia & Guide) */}
      <EncyclopediaModal
        open={guideOpen}
        initialTab={guideInitialTab}
        initialSearchQuery={guideInitialQuery}
        onClose={() => setGuideOpen(false)}
      />

      {/* 📋 방주 지휘관 방명록 (게시판) 모달 */}
      <GuestbookModal
        open={guestbookOpen}
        onClose={() => setGuestbookOpen(false)}
        currentUserProfile={userProfile}
      />

      {/* 🌟 창 및 전체 화면 모드 전환 시 하단 토스트 알림 (1초 후 자동 소멸) */}
      {fullscreenToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999] pointer-events-none animate-fade-in transition-all">
          <div className="px-4 py-2 rounded-full bg-[#0d0f14ee] border border-[#c8aa6e88] text-white text-xs font-bold shadow-[0_4px_25px_rgba(200, 170, 110,0.4)] backdrop-blur-md flex items-center gap-2 tracking-wide">
            <span className="text-sm">{fullscreenToast.icon}</span>
            <span className="text-[#e2e8f0]">{fullscreenToast.text}</span>
          </div>
        </div>
      )}

      {/* 📢 전 차원 시스템 메세지 실시간 플로팅 배너 */}
      {systemAnnouncement && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[99999] max-w-[95vw] w-auto pointer-events-auto animate-slide-down transition-all">
          <div className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#1c1228]/95 via-[#1a1c29]/95 to-[#1c1228]/95 border-2 border-[#ffd54f88] shadow-[0_8px_32px_rgba(0,0,0,0.85),0_0_20px_rgba(255,213,79,0.35)] backdrop-blur-md flex items-center gap-2.5 text-white">
            <span className="text-xl animate-bounce shrink-0">📢</span>
            <div className="flex flex-col min-w-0">
              <div className="text-[10px] font-bold text-[#ffd54f] tracking-wider uppercase flex items-center gap-1 font-mono">
                <span>🌌 전 차원 시스템 공지</span>
                <span className="text-[9px] px-1.5 py-0.2 rounded bg-[#ffd54f22] text-[#ffe082] border border-[#ffd54f44]">SYSTEM MESSAGE</span>
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-[#f3e5c8] drop-shadow-md truncate">
                {systemAnnouncement.text}
              </div>
            </div>
            <button
              onClick={() => setSystemAnnouncement(null)}
              className="text-[#8b9bb4] hover:text-white text-xs ml-2 cursor-pointer p-1"
              aria-label="닫기"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* 🌟 인게임 커스텀 알림/확인 모달 다이얼로그 */}
      <GameDialogModal />

      {/* 🎬 전역 Google AdMob / 보상형 광고 재생 모달 */}
      <GoogleAdModal />

      {/* 🎬 AI 영상 워터마크 제거 스튜디오 모달 (URL 또는 메뉴에서 직접 실행 - 모바일 빌드 제외) */}
      {!Capacitor.isNativePlatform() && watermarkStudioOpen && (
        <Suspense fallback={null}>
          <VideoWatermarkStudioModal
            open={watermarkStudioOpen}
            onClose={() => setWatermarkStudioOpen(false)}
          />
        </Suspense>
      )}

      {/* 📱 모바일 앱 구글 플레이 스토어 버전 업데이트 알림 모달 */}
      <AppUpdateModal
        open={updateModalOpen}
        isForceUpdate={updateCheckResult?.isForceUpdate || false}
        currentVersion={updateCheckResult?.currentVersion || '1.1.2'}
        remoteInfo={updateCheckResult?.remoteInfo || null}
        onClose={() => setUpdateModalOpen(false)}
      />
    </div>
  );
};
