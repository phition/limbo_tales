import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  signOut,
  updateProfile,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  User
} from 'firebase/auth';
import { getWithTimeout } from '../utils/firebaseRead';
import { ref, set, get, child, update, query, limitToLast, orderByChild, startAt, onValue, runTransaction, push, Unsubscribe } from 'firebase/database';
import { auth, db } from './firebaseConfig';
import { ArenaOpponent, Mercenary } from '../types/game';
import { CHARACTER_CLASSES } from '../data/classes';
import { NEMESIS_BOSS_CONFIG, NEMESIS_CYCLE_CONSTANTS } from '../data/nemesis';
import { Capacitor } from '@capacitor/core';
import { PlayGamesService } from './PlayGamesService';

/** 🛡️ Firebase RTDB 노드 키로 안전하게 변환 (., #, $, [, ], / 치환) */
export function toSafeDbKey(str: string): string {
  return encodeURIComponent((str || '').trim()).replace(/\./g, '%2E');
}

/**
 * 🎖️ 기본 지휘관 호출부호(콜사인) 생성 함수
 * 규칙: [지휘관]+#4자리숫자+알파벳 (예: 지휘관#4829K)
 */
export function generateDefaultCommanderCallsign(uid?: string): string {
  let numStr: string;
  let letter: string;
  if (uid) {
    const digits = uid.replace(/\D/g, '');
    if (digits.length >= 4) {
      numStr = digits.slice(-4);
    } else {
      let hash = 0;
      for (let i = 0; i < uid.length; i++) {
        hash = ((hash << 5) - hash) + uid.charCodeAt(i);
        hash |= 0;
      }
      numStr = String(Math.abs(hash) % 10000).padStart(4, '0');
    }
    let charCode = 0;
    for (let i = 0; i < uid.length; i++) {
      charCode = (charCode * 31 + uid.charCodeAt(i)) % 26;
    }
    letter = String.fromCharCode(65 + Math.abs(charCode));
  } else {
    numStr = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    letter = String.fromCharCode(65 + Math.floor(Math.random() * 26));
  }
  return `지휘관#${numStr}${letter}`;
}

/**
 * 🎖️ 지휘관 닉네임 결정 헬퍼 함수
 * 유저가 이름을 그대로 두고('지휘관') 가입하거나 비워둔 경우 [지휘관]+#4자리숫자+알파벳 순번을 부여합니다.
 */
export function resolveCommanderNickname(rawNickname: string | undefined | null, uid: string): string {
  const trimmed = (rawNickname || '').trim();
  if (!trimmed || trimmed === '지휘관' || trimmed.startsWith('지휘관_')) {
    return generateDefaultCommanderCallsign(uid);
  }
  return trimmed;
}

export interface DungeonVisitRecord {
  uid: string;
  callsign: string;
  floor: number;
  timestamp: number;
  squad: Array<{
    id: string;
    name: string;
    classId: string;
    level: number;
    grade: string;
    position: 'front' | 'mid' | 'back';
    stats: {
      atk: number;
      def: number;
      spd: number;
      luck: number;
      maxHp: number;
      maxMp: number;
      critRateBonus?: number;
      critDmg?: number;
    };
    equippedSkills?: string[];
  }>;
}

export interface CommanderAttackNotice {
  id: string;
  attackerCallsign: string;
  defenderCallsign: string;
  attackerWon: boolean;
  floor: number;
  timestamp: number;
}

export interface LeaderboardEntry {
  rank: number;
  nickname: string;
  rating: number;
  level: number;
  leaderTitle: string;
  gateLevel?: number; // 🏰 차원 앵커 게이트 레벨
  isPlayer?: boolean;
}

export interface UserProfile {
  uid: string;
  email: string | null;
  nickname: string;
  isAnonymous: boolean;
  createdAt: number;
  lastLoginAt: number;
  lastSavedAt?: number;
  callsignChanged?: boolean; // 🎖️ 콜사인 1회 변경 여부
  callsignChangedAt?: number;
  playGamesPlayerId?: string; // 🎮 Google Play Games 플레이어 ID
}

export interface GuestbookMessage {
  id: string;
  uid: string;
  authorName: string;
  content: string; // 최대 100자
  createdAt: number;
}

/** 🎖️ 콜사인 최대 표시 폭 (한글 1자 = 2, 영문/숫자/밑줄 1자 = 1 → 한글 최대 6자) */
export const CALLSIGN_MAX_WIDTH = 12;

/** 🎖️ 콜사인 표시 폭 계산 (한글 2, 그 외 1) */
export function getCallsignWidth(text: string): number {
  let width = 0;
  for (const ch of text || '') {
    width += /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(ch) ? 2 : 1;
  }
  return width;
}

export class FirebaseService {
  private static instance: FirebaseService;
  private currentUser: User | null = null;
  private cachedProfile: UserProfile | null = null;
  private authListeners: Array<(user: User | null, profile: UserProfile | null) => void> = [];
  private cachedGuestbookMessages: GuestbookMessage[] = (() => {
    try {
      const saved = localStorage.getItem('limbo_cached_guestbook');
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return [];
  })();
  private guestbookListeners: Array<(messages: GuestbookMessage[]) => void> = [];
  private guestbookSubscribed: boolean = false;

  /**
   * 💾 로컬 스토리지에 프로필 캐시 영구 저장
   */
  public saveLocalCachedProfile(profile: UserProfile): void {
    try {
      if (!profile || !profile.uid) return;
      localStorage.setItem(`limbo_profile_${profile.uid}`, JSON.stringify(profile));
      localStorage.setItem('limbo_profile_last', JSON.stringify(profile));
    } catch (_) {}
  }

  /**
   * 📂 로컬 스토리지에서 캐시된 프로필 복원
   */
  public loadLocalCachedProfile(uid?: string): UserProfile | null {
    try {
      if (uid) {
        const raw = localStorage.getItem(`limbo_profile_${uid}`);
        if (raw) return JSON.parse(raw) as UserProfile;
      }
      const lastRaw = localStorage.getItem('limbo_profile_last');
      if (lastRaw) return JSON.parse(lastRaw) as UserProfile;
    } catch (_) {}
    return null;
  }

  private mockLeaderboard: LeaderboardEntry[] = [
    { rank: 1, nickname: '아스트라', rating: 2150, level: 45, leaderTitle: '발키리' },
    { rank: 2, nickname: '그림자군주', rating: 2040, level: 42, leaderTitle: '그림자 망령' },
    { rank: 3, nickname: '카이저', rating: 1980, level: 40, leaderTitle: '아크 메이지' },
    { rank: 4, nickname: '발할라', rating: 1920, level: 38, leaderTitle: '성기사' },
    { rank: 5, nickname: '스칼렛', rating: 1870, level: 37, leaderTitle: '암살자' },
    { rank: 6, nickname: '셀레스트', rating: 1810, level: 36, leaderTitle: '성령의 구원자' },
    { rank: 7, nickname: '블랙로터스', rating: 1750, level: 35, leaderTitle: '대마도사' },
    { rank: 8, nickname: '오리온', rating: 1690, level: 33, leaderTitle: '중장 보병' },
    { rank: 9, nickname: '네오시안', rating: 1640, level: 32, leaderTitle: '저격수' },
    { rank: 10, nickname: '루나', rating: 1590, level: 30, leaderTitle: '원소 학도' },
  ];

  private authInitialChecked: boolean = false;

  private constructor() {
    // 🛡️ iframe/서드파티 환경 대비: 2.5초 내에 onAuthStateChanged 응답이 없으면 안전하게 fallback
    const safetyTimer = setTimeout(() => {
      if (!this.authInitialChecked) {
        console.warn('⚠️ [FirebaseService] Auth 초기화 안전 타임아웃(2.5s) 경과 - 게스트 모드로 안전 진입합니다.');
        this.authInitialChecked = true;
        this.notifyAuthListeners();
      }
    }, 2500);

    try {
      onAuthStateChanged(auth, async (user) => {
        clearTimeout(safetyTimer);
        try {
          let explicitlyLoggedOut = false;
          try {
            explicitlyLoggedOut = localStorage.getItem('auth_explicitly_logged_out') === 'true';
          } catch (_) {}

          if (explicitlyLoggedOut) {
            this.currentUser = null;
            this.cachedProfile = null;
            if (user) {
              await signOut(auth).catch(() => {});
            }
            this.authInitialChecked = true;
            this.notifyAuthListeners();
            return;
          }

          this.currentUser = user;
          if (user) {
            try {
              localStorage.setItem('limbo_has_session', 'true');
              localStorage.removeItem('auth_explicitly_logged_out');
              if (user.providerData?.some(p => p.providerId === 'password')) {
                localStorage.setItem('auth_provider', 'email');
              } else if (user.providerData?.some(p => p.providerId === 'google.com') || user.email?.startsWith('playgames:')) {
                localStorage.setItem('auth_provider', 'google');
              }
            } catch (_) {}

            // 기존 로컬 캐시가 있으면 먼저 즉시 로드하여 UI 깜빡임 방지
            const localSaved = this.loadLocalCachedProfile(user.uid);
            if (localSaved) {
              this.cachedProfile = localSaved;
            }
            
            // 프로필 원격 동기화 (네트워크 지연 시 로컬 캐시 안전 보존)
            try {
              const profilePromise = this.fetchUserProfile(user.uid, user.email, user.displayName);
              const timeoutPromise = new Promise<UserProfile | null>((res) => setTimeout(() => res(null), 4000));
              const fetched = await Promise.race([profilePromise, timeoutPromise]);
              if (fetched) {
                this.cachedProfile = fetched;
                this.saveLocalCachedProfile(fetched);
              }
            } catch (err) {
              console.warn('⚠️ [FirebaseService] 사용자 프로필 로딩 예외:', err);
              if (!this.cachedProfile && localSaved) {
                this.cachedProfile = localSaved;
              }
            }
          } else {
            this.cachedProfile = null;
          }
        } catch (innerErr) {
          console.error('⚠️ [FirebaseService] onAuthStateChanged 내부 오류:', innerErr);
        } finally {
          this.authInitialChecked = true;
          this.notifyAuthListeners();
        }
      });
    } catch (e) {
      console.error('⚠️ [FirebaseService] onAuthStateChanged 등록 실패 (샌드박스 제한):', e);
      clearTimeout(safetyTimer);
      this.authInitialChecked = true;
      this.notifyAuthListeners();
    }
  }

  public static getInstance(): FirebaseService {
    if (!FirebaseService.instance) {
      FirebaseService.instance = new FirebaseService();
    }
    return FirebaseService.instance;
  }

  public onAuthChange(callback: (user: User | null, profile: UserProfile | null) => void): () => void {
    this.authListeners.push(callback);
    if (this.authInitialChecked) {
      callback(this.currentUser, this.cachedProfile);
    }
    return () => {
      this.authListeners = this.authListeners.filter(cb => cb !== callback);
    };
  }

  public onAuthStateChanged(callback: (user: User | null, profile: UserProfile | null) => void): () => void {
    return this.onAuthChange(callback);
  }

  private notifyAuthListeners(): void {
    this.authListeners.forEach(cb => cb(this.currentUser, this.cachedProfile));
  }

  /**
   * ⏱️ Promise 타임아웃 래퍼 (지정 시간 초과 시 에러 발생)
   */
  private withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage = '서버 응답 시간이 초과되었습니다.'): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        const err: any = new Error(timeoutMessage);
        err.code = 'auth/timeout';
        reject(err);
      }, ms);
      promise
        .then((val) => {
          clearTimeout(timer);
          resolve(val);
        })
        .catch((err) => {
          clearTimeout(timer);
          reject(err);
        });
    });
  }

  /**
   * 🛡️ Promise 안전 폴백 타임아웃 래퍼 (DB 지연/무응답 시 지정 시간 후 fallback 반환하여 블로킹 방지)
   */
  private withTimeoutFallback<T>(promise: Promise<T>, ms: number, fallback: T, label = 'DB 작업'): Promise<T> {
    return new Promise<T>((resolve) => {
      const timer = setTimeout(() => {
        console.warn(`⚠️ [FirebaseService] ${label} 타임아웃(${ms}ms) - 로컬 폴백으로 즉시 진행합니다.`);
        resolve(fallback);
      }, ms);
      promise
        .then((val) => {
          clearTimeout(timer);
          resolve(val);
        })
        .catch((err) => {
          clearTimeout(timer);
          console.warn(`⚠️ [FirebaseService] ${label} 예외 무시:`, err);
          resolve(fallback);
        });
    });
  }

  /**
   * 🌟 로그인 상태 확인 (현재 인증된 사용자 반환)
   */
  public async ensureUser(): Promise<User | null> {
    if (this.currentUser) return this.currentUser;
    if (auth.currentUser) {
      this.currentUser = auth.currentUser;
      return this.currentUser;
    }
    if (typeof auth.authStateReady === 'function') {
      try {
        await this.withTimeoutFallback(auth.authStateReady(), 2000, undefined, 'authStateReady');
        if (auth.currentUser) {
          this.currentUser = auth.currentUser;
          return this.currentUser;
        }
      } catch (_) {}
    }
    return this.currentUser || auth.currentUser || null;
  }

  public getCurrentUser(): User | null {
    return this.currentUser;
  }

  public getCachedProfile(): UserProfile | null {
    return this.cachedProfile;
  }

  /**
   * 🎖️ 현재 지휘관 콜사인(호출부호) 획득
   * 1순위: cachedProfile.nickname
   * 2순위: loadLocalCachedProfile()?.nickname
   * 3순위: currentUser?.displayName
   * 4순위: Firebase UID 기반 순번 '지휘관XXXX'
   */
  public getCommanderCallsign(): string {
    const fromCache = this.cachedProfile?.nickname?.trim();
    if (fromCache && fromCache !== '지휘관' && fromCache !== '방주 지휘관') return fromCache;

    const fromLocal = (this.loadLocalCachedProfile(this.currentUser?.uid) || this.loadLocalCachedProfile())?.nickname?.trim();
    if (fromLocal && fromLocal !== '지휘관' && fromLocal !== '방주 지휘관') return fromLocal;

    const fromDisplayName = this.currentUser?.displayName?.trim();
    if (fromDisplayName && fromDisplayName !== '지휘관' && fromDisplayName !== '방주 지휘관') return fromDisplayName;

    if (this.currentUser?.uid) {
      return resolveCommanderNickname('지휘관', this.currentUser.uid);
    }
    return fromCache || fromLocal || '지휘관';
  }

  /** 👑 마스터(관리자) 권한 판별 (모바일 네이티브 빌드에서는 보안 및 스토어 심사 준수를 위해 완전 비활성화) */
  public isMasterUser(): boolean {
    if (Capacitor.isNativePlatform()) {
      return false;
    }
    const user = this.currentUser || auth.currentUser;
    if (user?.uid === 'oiTgwYUgTBSNsuLo0rNt5jg7d423') return true;
    const email = user?.email;
    if (!email) return false;
    const cleanEmail = email.toLowerCase().trim();
    return Boolean(user?.emailVerified) && cleanEmail.endsWith('@bumpcat.net');
  }

  /** 👤 익명(게스트) 계정 여부 판별 */
  public isAnonymousUser(): boolean {
    const user = this.currentUser || auth.currentUser;
    if (!user) return true;
    if (user.isAnonymous) return true;
    if (this.cachedProfile?.isAnonymous) return true;
    return false;
  }

  /** 👤 익명(게스트) 계정 여부 판별 (isAnonymousUser 별칭) */
  public isAnonymous(): boolean {
    return this.isAnonymousUser();
  }

  /** 🌐 현재 로그인한 계정이 구글 계정(OAuth 또는 Play Games)인지 여부 판별 */
  public isGoogleUser(): boolean {
    const user = this.currentUser || auth.currentUser;
    if (!user || user.isAnonymous) return false;
    const hasGoogleProvider = user.providerData?.some(p => p.providerId === 'google.com');
    const hasPlayGamesId = Boolean(this.cachedProfile?.playGamesPlayerId);
    const hasPlayGamesEmail = Boolean(user.email?.startsWith('playgames:'));
    const isGoogleAuth = localStorage.getItem('auth_provider') === 'google';
    return Boolean(hasGoogleProvider || hasPlayGamesId || hasPlayGamesEmail || isGoogleAuth);
  }

  /** 📧 현재 로그인한 계정이 이메일/비밀번호 기반 계정인지 여부 판별 */
  public isEmailPasswordUser(): boolean {
    const user = this.currentUser || auth.currentUser;
    if (!user || user.isAnonymous) return false;
    if (this.isGoogleUser()) return false;
    const isPasswordProvider = user.providerData?.some(p => p.providerId === 'password');
    const hasRegularEmail = Boolean(user.email && !user.email.startsWith('playgames:') && user.email.includes('@'));
    const isEmailAuth = localStorage.getItem('auth_provider') === 'email';
    return Boolean(isPasswordProvider || hasRegularEmail || isEmailAuth);
  }

  /** Firebase Auth 에러 코드를 친절한 한국어 안내문으로 변환 */
  public getFriendlyErrorMessage(err: any): string {
    if (typeof err === 'string' && err.trim().length > 0) {
      return err;
    }
    const code = err?.code || '';
    const msg = err?.message || '';

    if (code === 'auth/timeout') {
      return "서버 응답 시간이 초과되었습니다. 네트워크 연결 상태를 확인하거나(디버그 빌드인 경우 Firebase 승인 도메인/API 키 제한 설정 확인), 게스트 모드로 먼저 입성해 주세요.";
    }
    if (code === 'auth/operation-not-allowed') {
      return "⚠️ Firebase 콘솔에서 [이메일/비밀번호] 인증이 비활성화되어 있습니다.\nFirebase Console > Authentication > Sign-in method에서 '이메일/비밀번호'를 [사용 설정]해 주세요.";
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/invalid-login-credentials') {
      return "이메일 또는 비밀번호가 올바르지 않습니다. 처음 접속하신다면 [신규 가입] 탭에서 계정을 등록해 주세요.";
    }
    if (code === 'auth/user-not-found') {
      return "등록되지 않은 지휘관 계정입니다. [신규 가입] 탭에서 계정을 생성해 주세요.";
    }
    if (code === 'auth/email-already-in-use') {
      return "이미 등록된 이메일 계정입니다. [로그인] 탭에서 로그인해 주세요.";
    }
    if (code === 'auth/weak-password') {
      return "비밀번호는 보안을 위해 최소 6자 이상이어야 합니다.";
    }
    if (code === 'auth/invalid-email') {
      return "유효하지 않은 이메일 형식입니다. (예: user@example.com)";
    }
    if (code === 'auth/too-many-requests') {
      return "접속 시도가 너무 많아 일시적으로 제한되었습니다. 잠시 후 다시 시도해 주세요.";
    }
    if (code === 'auth/network-request-failed') {
      return "인터넷 연결이 불안정합니다. 네트워크 상태를 확인해 주세요.";
    }
    return msg || '인증 처리 중 오류가 발생했습니다.';
  }


  /**
   * 🔑 이메일/비밀번호 직접 로그인
   */
  public async signInWithEmail(email: string, pass: string): Promise<{ success: boolean; error?: string; code?: string }> {
    this.currentUser = null;
    this.cachedProfile = null;
    const cleanEmail = email.trim();
    const cleanPass = pass.trim();
    if (!cleanEmail || !cleanPass) {
      return { success: false, error: '이메일과 비밀번호를 모두 입력해 주세요.' };
    }

    localStorage.removeItem('auth_explicitly_logged_out');
    localStorage.setItem('auth_provider', 'email');
    try {
      const cred = await this.withTimeout(
        signInWithEmailAndPassword(auth, cleanEmail, cleanPass),
        8000,
        '인증 서버 응답 시간이 초과되었습니다.'
      );
      this.currentUser = cred.user;
      const fallbackProfile: UserProfile = {
        uid: cred.user.uid,
        email: cred.user.email,
        nickname: resolveCommanderNickname(cred.user.displayName || cleanEmail.split('@')[0] || '지휘관', cred.user.uid),
        isAnonymous: false,
        createdAt: Date.now(),
        lastLoginAt: Date.now(),
      };
      this.cachedProfile = await this.withTimeoutFallback(
        this.fetchUserProfile(cred.user.uid, cred.user.email, cred.user.displayName || '지휘관'),
        4000,
        fallbackProfile,
        '로그인 프로필 조회'
      );
      this.saveLocalCachedProfile(this.cachedProfile);
      this.notifyAuthListeners();
      return { success: true };
    } catch (err: any) {
      console.error('[Firebase Auth] Sign in failed:', err);
      return { success: false, error: this.getFriendlyErrorMessage(err), code: err?.code };
    }
  }

  /**
   * 📝 신규 지휘관 등록 (회원가입)
   */
  public async signUpWithEmail(email: string, pass: string, nickname: string = '지휘관'): Promise<{ success: boolean; error?: string; code?: string }> {
    const cleanEmail = email.trim();
    const cleanPass = pass.trim();

    if (!cleanEmail || !cleanPass) {
      return { success: false, error: '이메일과 비밀번호를 모두 입력해 주세요.' };
    }
    if (cleanPass.length < 6) {
      return { success: false, error: '비밀번호는 최소 6자 이상이어야 합니다.' };
    }

    localStorage.removeItem('auth_explicitly_logged_out');
    localStorage.setItem('auth_provider', 'email');
    try {
      const cred = await this.withTimeout(
        createUserWithEmailAndPassword(auth, cleanEmail, cleanPass),
        8000,
        '회원가입 서버 응답 시간이 초과되었습니다.'
      );
      this.currentUser = cred.user;

      // 🎖️ 유저가 '지휘관'을 그대로 두거나 비워둔 경우 [지휘관]+#4자리숫자+알파벳 순번 부여 (예: 지휘관#4829K)
      const cleanNick = resolveCommanderNickname(nickname, cred.user.uid);

      await this.withTimeoutFallback(
        updateProfile(cred.user, { displayName: cleanNick }),
        2000,
        undefined,
        'Auth 프로필 닉네임 갱신'
      );

      const profileData: UserProfile = {
        uid: cred.user.uid,
        email: cred.user.email,
        nickname: cleanNick,
        isAnonymous: false,
        createdAt: Date.now(),
        lastLoginAt: Date.now(),
        callsignChanged: false,
      };

      await this.withTimeoutFallback(
        set(ref(db, `users/${cred.user.uid}/profile`), profileData),
        2500,
        undefined,
        'RTDB 신규 프로필 생성'
      );

      // 콜사인 고속 조회 인덱스 등록 (safeKey 인코딩 적용)
      try {
        const safeKey = toSafeDbKey(cleanNick);
        await set(ref(db, `callsigns/${safeKey}`), cred.user.uid).catch(() => {});
      } catch (_) {}

      this.cachedProfile = profileData;
      this.saveLocalCachedProfile(profileData);
      this.incrementUserAccountCount(false);
      this.updateRecentActiveUser();
      this.notifyAuthListeners();
      return { success: true };
    } catch (err: any) {
      console.error('[Firebase Auth] Sign up failed:', err);
      return { success: false, error: this.getFriendlyErrorMessage(err), code: err?.code };
    }
  }

  /**
   * 🎮 Android Google Play 게임즈 서비스 v2 로그인 및 프로필 연동
   */
  public async signInWithPlayGames(customNickname?: string): Promise<{ success: boolean; isNewUser: boolean; error?: string }> {
    localStorage.removeItem('auth_explicitly_logged_out');
    localStorage.setItem('auth_provider', 'google');
    const pgs = PlayGamesService.getInstance();
    if (!pgs.isAvailable()) {
      return { success: false, isNewUser: false, error: 'Google Play 게임즈 서비스는 Android 기기에서만 지원됩니다.' };
    }

    try {
      let pgResult = await pgs.checkIsAuthenticated();
      if (!pgResult.isAuthenticated) {
        pgResult = await pgs.signIn();
      }
      if (!pgResult.isAuthenticated || !pgResult.playerId) {
        return {
          success: false,
          isNewUser: false,
          error: 'Google Play 게임즈 인증에 실패했습니다. (디버그 APK의 경우 Play Console에 디버그 SHA-1 인증서 지문이 등록되어 있는지 확인해 주세요.)'
        };
      }

      // Firebase Auth 세션 확보 (5초 타임아웃 적용, 실패 시에도 Play Games 로컬 세션으로 진행 가능하도록 폴백)
      let fbUser = auth.currentUser;
      if (!fbUser) {
        try {
          const cred = await this.withTimeout(
            signInAnonymously(auth),
            5000,
            'Firebase 세션 연결 시간 초과'
          );
          fbUser = cred.user;
        } catch (anonErr) {
          console.warn('⚠️ [PlayGames] Firebase 익명 세션 생성 타임아웃/실패 - Play Games 단독 프로필로 진입합니다:', anonErr);
          const fallbackUid = `pg_${pgResult.playerId}`;
          const finalNickname = resolveCommanderNickname(customNickname?.trim() || pgResult.displayName || '지휘관', fallbackUid);
          this.currentUser = { uid: fallbackUid, email: `playgames:${pgResult.playerId}`, displayName: finalNickname, isAnonymous: false } as User;
          this.cachedProfile = {
            uid: fallbackUid,
            email: `playgames:${pgResult.playerId}`,
            nickname: finalNickname,
            isAnonymous: false,
            playGamesPlayerId: pgResult.playerId,
            createdAt: Date.now(),
            lastLoginAt: Date.now(),
          };
          this.notifyAuthListeners();
          return { success: true, isNewUser: false };
        }
      }
      this.currentUser = fbUser;

      let isNewUser = false;
      let snapshot: any = null;
      let querySuccess = false;
      try {
        snapshot = await this.withTimeoutFallback(
          get(child(ref(db), `users/${fbUser.uid}/profile`)),
          4000,
          null,
          'PlayGames 프로필 조회'
        );
        if (snapshot !== null) querySuccess = true;
      } catch (_) {}

      if (querySuccess && snapshot && snapshot.exists()) {
        const existingProfile = snapshot.val() as UserProfile;
        // 기존 닉네임이 존재하면 절대 덮어쓰지 않고 유지 (단, 콜사인 변경 이력이 없고 기본 '지휘관'인 경우만 보정)
        let nick = existingProfile.nickname;
        if (!nick) {
          nick = resolveCommanderNickname(pgResult.displayName || '지휘관', fbUser.uid);
        } else if (nick === '지휘관' && !existingProfile.callsignChanged) {
          nick = resolveCommanderNickname('지휘관', fbUser.uid);
        }
        const updatedProfile: UserProfile = {
          ...existingProfile,
          uid: existingProfile.uid || fbUser.uid,
          nickname: nick,
          isAnonymous: false,
          playGamesPlayerId: pgResult.playerId,
          lastLoginAt: Date.now(),
        };
        await this.withTimeoutFallback(
          update(ref(db, `users/${fbUser.uid}/profile`), {
            nickname: nick,
            isAnonymous: false,
            playGamesPlayerId: pgResult.playerId,
            lastLoginAt: Date.now(),
          }),
          2000,
          undefined,
          'PlayGames 프로필 업데이트'
        );
        this.cachedProfile = updatedProfile;
        this.saveLocalCachedProfile(updatedProfile);
      } else if (!querySuccess || snapshot === null) {
        // 통신 타임아웃/오류 시 기존 로컬 캐시 유지 (DB 덮어쓰기 금지)
        const localSaved = this.loadLocalCachedProfile(fbUser.uid);
        if (localSaved) {
          this.cachedProfile = localSaved;
        } else {
          const nick = resolveCommanderNickname(customNickname?.trim() || pgResult.displayName || '지휘관', fbUser.uid);
          this.cachedProfile = {
            uid: fbUser.uid,
            email: fbUser.email || `playgames:${pgResult.playerId}`,
            nickname: nick,
            isAnonymous: false,
            playGamesPlayerId: pgResult.playerId,
            createdAt: Date.now(),
            lastLoginAt: Date.now(),
            callsignChanged: false
          };
          this.saveLocalCachedProfile(this.cachedProfile);
        }
      } else {
        // snapshot !== null && !snapshot.exists(): 확정된 신규 유저 생성
        isNewUser = true;
        const candidate = (customNickname && customNickname.trim())
          || pgResult.displayName?.trim()
          || '지휘관';
        const finalNickname = resolveCommanderNickname(candidate, fbUser.uid);
        await this.withTimeoutFallback(
          updateProfile(fbUser, { displayName: finalNickname }),
          2000,
          undefined,
          'PlayGames displayName 갱신'
        );

        const profileData: UserProfile = {
          uid: fbUser.uid,
          email: fbUser.email || `playgames:${pgResult.playerId}`,
          nickname: finalNickname,
          isAnonymous: false,
          playGamesPlayerId: pgResult.playerId,
          createdAt: Date.now(),
          lastLoginAt: Date.now(),
          callsignChanged: false
        };
        await this.withTimeoutFallback(
          set(ref(db, `users/${fbUser.uid}/profile`), profileData),
          2500,
          undefined,
          'PlayGames 신규 프로필 저장'
        );
        this.cachedProfile = profileData;
        this.saveLocalCachedProfile(profileData);
        this.incrementUserAccountCount(false);
      }

      this.updateRecentActiveUser();
      this.notifyAuthListeners();
      return { success: true, isNewUser };
    } catch (err: any) {
      console.error('[Firebase Auth] Play Games sign-in failed:', err);
      return { success: false, isNewUser: false, error: err?.message || 'Play 게임즈 로그인 중 오류가 발생했습니다.' };
    }
  }

  /**
   * 🌐 구글 계정으로 로그인 또는 회원가입
   * @param customNickname 가입 시 사용자가 지정한 닉네임 (미지정 또는 '지휘관'일 경우 UID 순번 번호 자동 생성)
   */
  public async signInWithGoogle(customNickname?: string): Promise<{ success: boolean; isNewUser: boolean; error?: string }> {
    localStorage.removeItem('auth_explicitly_logged_out');
    localStorage.setItem('auth_provider', 'google');
    // Android 네이티브 앱에서는 WebView 팝업 제한을 피하고 공식 Google Play 게임즈 서비스 v2 SDK를 통해 인증 수행
    if (PlayGamesService.getInstance().isAvailable()) {
      return this.signInWithPlayGames(customNickname);
    }
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      this.currentUser = cred.user;

      // Realtime Database에서 기존 프로필 확인 (4초 타임아웃)
      let isNewUser = false;
      let snapshot: any = null;
      let querySuccess = false;
      try {
        snapshot = await this.withTimeoutFallback(
          get(child(ref(db), `users/${cred.user.uid}/profile`)),
          4000,
          null,
          'Google 프로필 조회'
        );
        if (snapshot !== null) querySuccess = true;
      } catch (_) {}

      if (querySuccess && snapshot && snapshot.exists()) {
        const existingProfile = snapshot.val() as UserProfile;
        let nick = existingProfile.nickname;
        // 콜사인이 이미 변경된 계정은 절대 닉네임을 변경하지 않음
        if (!nick) {
          nick = resolveCommanderNickname('지휘관', cred.user.uid);
        } else if (nick === '지휘관' && !existingProfile.callsignChanged) {
          nick = resolveCommanderNickname('지휘관', cred.user.uid);
        }
        await this.withTimeoutFallback(
          update(ref(db, `users/${cred.user.uid}/profile`), {
            nickname: nick,
            lastLoginAt: Date.now()
          }),
          2000,
          undefined,
          'Google 로그인 시간 갱신'
        );
        const updatedProfile: UserProfile = {
          ...existingProfile,
          uid: existingProfile.uid || cred.user.uid,
          nickname: nick,
          lastLoginAt: Date.now()
        };
        this.cachedProfile = updatedProfile;
        this.saveLocalCachedProfile(updatedProfile);
      } else if (!querySuccess || snapshot === null) {
        // 통신 타임아웃/오류 시 기존 로컬 캐시 유지
        const localSaved = this.loadLocalCachedProfile(cred.user.uid);
        if (localSaved) {
          this.cachedProfile = localSaved;
        } else {
          const candidate = (customNickname && customNickname.trim()) || cred.user.displayName?.trim() || '지휘관';
          this.cachedProfile = {
            uid: cred.user.uid,
            email: cred.user.email,
            nickname: resolveCommanderNickname(candidate, cred.user.uid),
            isAnonymous: false,
            createdAt: Date.now(),
            lastLoginAt: Date.now(),
            callsignChanged: false
          };
          this.saveLocalCachedProfile(this.cachedProfile);
        }
      } else {
        // snapshot !== null && !snapshot.exists(): 확정된 신규 유저 생성
        isNewUser = true;
        // 신규 유저 생성: 전달받은 닉네임이 있으면 사용, 없으면 Google displayName, 없으면 '지휘관'
        const candidate = (customNickname && customNickname.trim())
          || cred.user.displayName?.trim()
          || '지휘관';
        const finalNickname = resolveCommanderNickname(candidate, cred.user.uid);

        await this.withTimeoutFallback(
          updateProfile(cred.user, { displayName: finalNickname }),
          2000,
          undefined,
          'Google displayName 설정'
        );

        const profileData: UserProfile = {
          uid: cred.user.uid,
          email: cred.user.email,
          nickname: finalNickname,
          isAnonymous: false,
          createdAt: Date.now(),
          lastLoginAt: Date.now(),
          callsignChanged: false
        };

        await this.withTimeoutFallback(
          set(ref(db, `users/${cred.user.uid}/profile`), profileData),
          2500,
          undefined,
          'Google 신규 프로필 저장'
        );

        this.cachedProfile = profileData;
        this.saveLocalCachedProfile(profileData);
        this.incrementUserAccountCount(false);
      }

      this.updateRecentActiveUser();
      this.notifyAuthListeners();
      return { success: true, isNewUser };
    } catch (err: any) {
      console.error('[Firebase Auth] Google sign-in failed:', err);
      if (err?.code === 'auth/popup-closed-by-user') {
        return { success: false, isNewUser: false, error: '구글 인증 창이 닫혔습니다.' };
      }
      if (err?.code === 'auth/popup-blocked') {
        return { success: false, isNewUser: false, error: '브라우저 팝업이 차단되었습니다. 팝업을 허용해 주세요.' };
      }
      if (err?.code === 'auth/cancelled-popup-request') {
        return { success: false, isNewUser: false, error: '인증 요청이 취소되었습니다.' };
      }
      return { success: false, isNewUser: false, error: this.getFriendlyErrorMessage(err) };
    }
  }

  /**
   * 🌟 스마트 로그인 / 자동 회원가입
   * - 먼저 기존 계정 로그인을 시도합니다.
   * - 계정이 없거나(auth/user-not-found / auth/invalid-credential) 신규 이메일이면 자동으로 회원가입을 진행합니다.
   */
  public async smartAuth(
    email: string,
    pass: string,
    nickname: string = '지휘관'
  ): Promise<{ success: boolean; isNewUser: boolean; error?: string }> {
    const cleanEmail = email.trim();
    const cleanPass = pass.trim();

    if (!cleanEmail || !cleanPass) {
      return { success: false, isNewUser: false, error: '이메일과 비밀번호를 모두 입력해 주세요.' };
    }

    try {
      // 1. 로그인 우선 시도
      const cred = await this.withTimeout(
        signInWithEmailAndPassword(auth, cleanEmail, cleanPass),
        8000,
        '인증 서버 응답 시간이 초과되었습니다.'
      );
      this.currentUser = cred.user;
      const fallbackProfile: UserProfile = {
        uid: cred.user.uid,
        email: cred.user.email,
        nickname: resolveCommanderNickname(nickname, cred.user.uid),
        isAnonymous: false,
        createdAt: Date.now(),
        lastLoginAt: Date.now(),
      };
      this.cachedProfile = await this.withTimeoutFallback(
        this.fetchUserProfile(cred.user.uid, cred.user.email, nickname),
        3000,
        fallbackProfile,
        '스마트 로그인 프로필 조회'
      );
      return { success: true, isNewUser: false };
    } catch (loginErr: any) {
      const code = loginErr.code || '';
      console.log('[Firebase Auth] Login attempt code:', code);

      // 계정 미존재 또는 미가입 자격 증명인 경우 -> 자동 회원가입 시도
      if (
        code === 'auth/user-not-found' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/invalid-login-credentials'
      ) {
        try {
          const createCred = await this.withTimeout(
            createUserWithEmailAndPassword(auth, cleanEmail, cleanPass),
            8000,
            '회원가입 서버 응답 시간이 초과되었습니다.'
          );
          this.currentUser = createCred.user;

          // 🎖️ 유저가 '지휘관'을 그대로 두거나 비워둔 경우 UID 순번 숫자 부여
          const finalNick = resolveCommanderNickname(nickname, createCred.user.uid);

          await this.withTimeoutFallback(
            updateProfile(createCred.user, { displayName: finalNick }),
            2000,
            undefined,
            '스마트 가입 닉네임 갱신'
          );

          // Realtime Database에 초기 프로필 생성
          const profileData: UserProfile = {
            uid: createCred.user.uid,
            email: createCred.user.email,
            nickname: finalNick,
            isAnonymous: false,
            createdAt: Date.now(),
            lastLoginAt: Date.now(),
          };

          await this.withTimeoutFallback(
            set(ref(db, `users/${createCred.user.uid}/profile`), profileData),
            2500,
            undefined,
            '스마트 가입 프로필 저장'
          );

          this.cachedProfile = profileData;
          this.incrementUserAccountCount(false);
          this.updateRecentActiveUser();
          this.notifyAuthListeners();
          return { success: true, isNewUser: true };
        } catch (signupErr: any) {
          if (signupErr.code === 'auth/email-already-in-use') {
            return { success: false, isNewUser: false, error: '비밀번호가 일치하지 않습니다. 비밀번호를 다시 확인하세요.' };
          }
          if (signupErr.code === 'auth/weak-password') {
            return { success: false, isNewUser: false, error: '비밀번호는 최소 6자 이상이어야 합니다.' };
          }
          return { success: false, isNewUser: false, error: this.getFriendlyErrorMessage(signupErr) };
        }
      }

      if (code === 'auth/wrong-password') {
        return { success: false, isNewUser: false, error: '비밀번호가 올바르지 않습니다.' };
      }
      if (code === 'auth/invalid-email') {
        return { success: false, isNewUser: false, error: '유효한 이메일 형식이 아닙니다.' };
      }

      return { success: false, isNewUser: false, error: this.getFriendlyErrorMessage(loginErr) };
    }
  }

  /**
   * 익명(게스트) 로그인 (Firebase 응답 지연/실패 시 로컬 오프라인 게스트 세션으로 즉시 진입 보장)
   */
  public async signInGuest(): Promise<{ success: boolean; error?: string }> {
    localStorage.removeItem('auth_explicitly_logged_out');
    localStorage.setItem('auth_provider', 'guest');
    try {
      const cred = await this.withTimeout(
        signInAnonymously(auth),
        4500,
        '익명 인증 서버 응답 시간 초과'
      );
      this.currentUser = cred.user;
      // 익명 유저라도 기존에 변경한 콜사인이 있는지 RTDB 조회
      const defaultNick = `방랑 지휘관_${cred.user.uid.slice(0, 5)}`;
      const profile = await this.fetchUserProfile(cred.user.uid, null, defaultNick);
      this.cachedProfile = profile;
      this.saveLocalCachedProfile(profile);
      this.notifyAuthListeners();
      return { success: true };
    } catch (err: any) {
      console.warn('[Firebase Auth] 온라인 익명 인증 지연/실패 -> 오프라인 로컬 게스트 세션으로 즉시 진입합니다:', err);
      const localGuestUid = 'guest';
      this.currentUser = { uid: localGuestUid, email: null, isAnonymous: true } as User;
      const localSaved = this.loadLocalCachedProfile(localGuestUid);
      this.cachedProfile = localSaved || {
        uid: localGuestUid,
        email: null,
        nickname: '방랑 지휘관_로컬',
        isAnonymous: true,
        createdAt: Date.now(),
        lastLoginAt: Date.now(),
        callsignChanged: false
      };
      this.saveLocalCachedProfile(this.cachedProfile);
      this.notifyAuthListeners();
      return { success: true };
    }
  }

  /**
   * 로그아웃
   */
  public async logout(): Promise<void> {
    // 🛡️ 익명(게스트) 유저의 로그아웃인 경우, 이후 계정 연결을 위해 로컬 세이브 백업 보존
    const isAnon = this.isAnonymousUser();
    const currentUid = this.currentUser?.uid;
    if (isAnon && currentUid) {
      try {
        const guestSave = localStorage.getItem(`LIMBO_TALES_SAVE_V08_${currentUid}`) || localStorage.getItem('LIMBO_TALES_SAVE_V08_guest');
        if (guestSave) {
          localStorage.setItem('limbo_pending_guest_save', guestSave);
          localStorage.setItem('limbo_pending_guest_uid', currentUid);
        }
      } catch (_) {}
    }

    localStorage.setItem('auth_explicitly_logged_out', 'true');
    localStorage.removeItem('limbo_has_session');
    localStorage.removeItem('auth_provider');
    // 🛡️ 로그아웃 시 이전 계정 이메일 및 기억하기 캐시를 즉시 제거하여 새 계정 로그인을 방해하지 않음
    localStorage.removeItem('limbo_saved_email');
    localStorage.removeItem('limbo_remember_email');
    this.currentUser = null;
    this.cachedProfile = null;
    await this.withTimeoutFallback(signOut(auth), 2000, undefined, 'signOut');
    this.notifyAuthListeners();
  }

  /**
   * Realtime Database에서 사용자 프로필 불러오기/생성 (각 단계 4초 안전 타임아웃 적용)
   */
  private async fetchUserProfile(uid: string, email: string | null, fallbackNickname?: string | null): Promise<UserProfile> {
    const localSaved = this.loadLocalCachedProfile(uid);

    let snapshot: any = null;
    let fetchSuccess = false;
    try {
      snapshot = await this.withTimeoutFallback(
        get(child(ref(db), `users/${uid}/profile`)),
        4000,
        null,
        'fetchUserProfile 조회'
      );
      if (snapshot !== null) {
        fetchSuccess = true;
      }
    } catch (err) {
      console.warn('[Firebase DB] fetchUserProfile error:', err);
    }

    if (fetchSuccess && snapshot && snapshot.exists()) {
      const val = snapshot.val() as UserProfile;
      if (val) {
        const profile: UserProfile = {
          ...val,
          uid: val.uid || uid,
          email: val.email !== undefined ? val.email : email,
          nickname: (localSaved?.callsignChanged && localSaved.nickname) ? localSaved.nickname : (val.nickname || resolveCommanderNickname(fallbackNickname, uid)),
          callsignChanged: Boolean(val.callsignChanged || localSaved?.callsignChanged),
          callsignChangedAt: val.callsignChangedAt || localSaved?.callsignChangedAt,
          isAnonymous: val.isAnonymous ?? !email,
          lastLoginAt: Date.now()
        };

        // 마지막 로그인 및 콜사인 상태 안전 동기화
        update(ref(db, `users/${uid}/profile`), {
          nickname: profile.nickname,
          callsignChanged: profile.callsignChanged,
          lastLoginAt: Date.now()
        }).catch(() => {});

        this.updateRecentActiveUser();
        this.saveLocalCachedProfile(profile);
        return profile;
      }
    }

    // 🛡️ [네트워크 오류/타임아웃 방어]: DB 조회가 지연/실패한 경우 절대 set()으로 덮어쓰지 않고 로컬 프로필 유지
    if (!fetchSuccess || snapshot === null) {
      if (localSaved && localSaved.nickname) {
        console.log('🛡️ [Firebase DB] 통신 지연으로 로컬 캐시 프로필 유지:', localSaved.nickname);
        return localSaved;
      }
      const candidate = fallbackNickname || (email ? email.split('@')[0] : '지휘관');
      const tempProfile: UserProfile = {
        uid,
        email,
        nickname: resolveCommanderNickname(candidate, uid),
        isAnonymous: !email,
        createdAt: Date.now(),
        lastLoginAt: Date.now(),
        callsignChanged: false
      };
      return tempProfile;
    }

    // snapshot !== null && !snapshot.exists(): DB에서 해당 노드가 전혀 없는 신규 계정임이 확인된 경우에만 기본 프로필 생성
    const candidate = fallbackNickname || (email ? email.split('@')[0] : '지휘관');
    const finalNick = resolveCommanderNickname(candidate, uid);

    const defaultProfile: UserProfile = {
      uid,
      email,
      nickname: finalNick,
      isAnonymous: !email,
      createdAt: Date.now(),
      lastLoginAt: Date.now(),
      callsignChanged: false
    };

    await this.withTimeoutFallback(
      set(ref(db, `users/${uid}/profile`), defaultProfile),
      2500,
      undefined,
      'fetchUserProfile 신규 프로필 생성'
    );

    this.saveLocalCachedProfile(defaultProfile);
    this.incrementUserAccountCount(defaultProfile.isAnonymous);
    this.updateRecentActiveUser();
    return defaultProfile;
  }

  /**
   * ☁️ Realtime Database에 게임 진행 데이터 저장 (Cloud Save) + 시도/성공 이중 로깅 & 핑(Ping) 측정
   */
  public async saveProgress(progressData: Record<string, unknown>): Promise<boolean> {
    const user = await this.ensureUser();
    if (!user || user.uid === 'guest' || this.isAnonymousUser()) {
      // 🛡️ 로그인되지 않은 게스트 상태이거나 익명 계정이면 조용히 클라우드 저장 건너뜀 (불필요한 콘솔 경고 방지)
      return false;
    }
    const uid = user.uid;
    const startTime = performance.now();

    try {
      const userProgressRef = ref(db, `users/${uid}/progress`);
      // Firebase RTDB는 undefined 속성을 엄격히 금지하므로 JSON 직렬화를 통해 모든 undefined를 안전하게 제거
      const payload = JSON.parse(JSON.stringify({
        ...progressData,
        lastSavedAt: Date.now()
      }));

      // 데이터 크기(KB) 계산
      const payloadSizeKb = (new Blob([JSON.stringify(payload)]).size / 1024).toFixed(2);

      // 1️⃣ [저장 시도 단계 콘솔 출력 - 이중 체크 1단계]
      console.log(
        `%c🚀 [1/2 클라우드 저장 시도 시작] 크기: ${payloadSizeKb} KB | 시간: ${new Date().toLocaleTimeString()}`,
        'color: #c8aa6e; font-weight: bold; background: #0e1015; padding: 2px 6px; border-radius: 4px; border: 1px solid #c8aa6e44;'
      );

      // 이 기기가 올린 저장임을 다음 접속 때 알아볼 수 있도록 시각을 기록
      try {
        localStorage.setItem(`limbo_cloud_uploaded_at_${uid}`, String(payload.lastSavedAt));
      } catch (_) {}

      await this.withTimeout(set(userProgressRef, payload), 6000, '클라우드 세이브 업로드 시간 초과');

      // 프로필 저장 타임스탬프 갱신 (비동기 논블로킹)
      update(ref(db, `users/${uid}/profile`), {
        lastSavedAt: Date.now()
      }).catch(() => {});

      // 📊 서버단 10층 통계 및 초경량 활동 인덱스 갱신 (비동기 논블로킹)
      const unlockedFloor = Number((progressData as any).unlockedDungeonFloor || (progressData as any).dungeonFloor || 1);
      const aviciTier = Number((progressData as any).unlockedAviciTier || 0);
      const buildings = (progressData as any).buildings || (progressData as any).building || {};
      const cabinLevel = Number(buildings.cabin?.level ?? (progressData as any).cabinLevel ?? 0);
      this.trackDungeonFloorStats(uid, unlockedFloor, aviciTier).catch(() => {});
      this.updateRecentActiveUser({
        dungeonFloor: Number((progressData as any).dungeonFloor || 1),
        unlockedDungeonFloor: unlockedFloor,
        unlockedAviciTier: aviciTier,
        cabinLevel: cabinLevel,
      }).catch(() => {});

      const pingMs = Math.round(performance.now() - startTime);

      // 2️⃣ [저장 성공 완료 단계 콘솔 출력 - 이중 체크 2단계]
      console.log(
        `%c☁️ [2/2 클라우드 저장 완료!] 핑(응답속도): ${pingMs}ms | 크기: ${payloadSizeKb} KB`,
        'color: #38ef7d; font-weight: bold; background: #0c1a14; padding: 2px 6px; border-radius: 4px; border: 1px solid #38ef7d44;'
      );
      return true;
    } catch (err: any) {
      const pingMs = Math.round(performance.now() - startTime);
      console.error(
        `%c❌ [클라우드 저장 실패!] 응답 소요: ${pingMs}ms | 에러 코드: ${err?.code || 'UNKNOWN'} | 메시지: ${err?.message || err}`,
        'color: #ff5252; font-weight: bold; background: #1a0c0c; padding: 2px 6px; border-radius: 4px; border: 1px solid #ff525244;',
        err
      );
      return false;
    }
  }

  /**
   * 📡 파이어베이스 실시간 핑(Ping) 왕복 레이턴시 단독 측정 함수
   */
  public async measurePing(): Promise<number> {
    const user = await this.ensureUser();
    if (!user || user.uid === 'guest') return -1;
    const t0 = performance.now();
    try {
      await this.withTimeout(set(ref(db, `users/${user.uid}/ping`), Date.now()), 3000, 'Ping timeout');
      const ping = Math.round(performance.now() - t0);
      console.log(`%c📡 [Firebase 핑 측정] 왕복 레이턴시: ${ping}ms`, 'color: #c8aa6e; font-mono;');
      return ping;
    } catch (e) {
      console.warn('⚠️ [Firebase 핑 측정 실패]', e);
      return -1;
    }
  }

  /**
   * 📥 Realtime Database에서 게임 진행 데이터 불러오기 (Cloud Load - 3.5초 안전 타임아웃 적용)
   */
  public async loadProgress(): Promise<Record<string, unknown> | null> {
    const user = await this.ensureUser();
    if (!user || user.uid === 'guest') return null;
    const uid = user.uid;
    try {
      const snapshot = await this.withTimeout(
        get(child(ref(db), `users/${uid}/progress`)),
        3500,
        '클라우드 세이브 로드 시간 초과'
      );
      if (snapshot.exists()) {
        console.log('[Firebase RTDB] Cloud load successful');
        return snapshot.val() as Record<string, unknown>;
      }
      console.log('[Firebase RTDB] No cloud data found');
      return null;
    } catch (err) {
      console.error('[Firebase RTDB] Cloud load failed:', err);
      throw err;
    }
  }

  /**
   * 🗑️ Realtime Database에서 사용자 진행 데이터 완전 초기화 (Cloud Wipe)
   */
  public async deleteProgress(): Promise<boolean> {
    const user = await this.ensureUser();
    if (!user) return false;
    const uid = user.uid;
    try {
      await set(ref(db, `users/${uid}/progress`), null);
      await set(ref(db, `arena_leaderboard/${uid}`), null);
      console.log('[Firebase RTDB] Cloud progress wiped');
      return true;
    } catch (err) {
      console.error('[Firebase RTDB] Cloud progress delete failed:', err);
      return false;
    }
  }

  /**
   * 🏆 아레나 방어 덱 및 랭킹 데이터 동기화
   * - gateLevel < 1 (앵커 게이트 미건설)인 경우 리더보드/매칭풀에서 즉시 제거
   */
  
  /**
   * 🗺️ 1시간 내 던전 방문 기록 등록 (Firebase Realtime DB)
   */
  public async recordDungeonVisit(floor: number, party: any[], gm?: any): Promise<void> {
    const profile = this.cachedProfile;
    const callsign = profile?.nickname || '방주 지휘관';
    const uid = this.currentUser ? this.currentUser.uid : 'guest_' + (localStorage.getItem('guest_commander_id') || '001');

    try {
      const safeSquad = (Array.isArray(party) ? party : []).filter(Boolean).map(h => {
        const eff = gm ? gm.getHeroEffectiveStats(h) : (h.stats || {});
        return {
          id: h.id || 'hero',
          name: h.name || '대원',
          classId: h.classId || 'squire',
          level: h.level || 1,
          grade: h.grade || 'rookie',
          position: h.position || 'mid',
          stats: {
            atk: Math.round(eff.atk || 25),
            def: Math.round(eff.def || 10),
            spd: Math.round(eff.spd || 12),
            luck: Math.round(eff.luck || 10),
            maxHp: Math.round(eff.maxHp || 120),
            maxMp: Math.round(eff.maxMp || 40),
            critRateBonus: eff.critRateBonus || 0,
            critDmg: eff.critDmg || 1.5
          },
          equippedSkills: Array.isArray(h.equippedSkills) ? [...h.equippedSkills] : []
        };
      });

      const record: DungeonVisitRecord = {
        uid,
        callsign,
        floor,
        timestamp: Date.now(),
        squad: safeSquad
      };

      // 1. Firebase RTDB에 등록
      await set(ref(db, `dungeon_recent_visits/${uid}`), record).catch(() => {});

      // 2. 로컬 캐시에도 보관 (오프라인/게스트 폴백용)
      try {
        const localList: DungeonVisitRecord[] = JSON.parse(localStorage.getItem('limbo_recent_visits') || '[]');
        const filtered = localList.filter(r => r.uid !== uid && (Date.now() - r.timestamp) < 3600000);
        filtered.push(record);
        localStorage.setItem('limbo_recent_visits', JSON.stringify(filtered.slice(-15)));
      } catch (_) {}
    } catch (err) {
      console.warn('[Firebase RTDB] Dungeon visit record error:', err);
    }
  }

  /**
   * 🗺️ 1시간 내에 던전을 방문했던 다른 지휘관 기록 조회 (본인 제외)
   */
  public async getRecentDungeonVisitors(excludeUid?: string): Promise<DungeonVisitRecord[]> {
    const myUid = excludeUid || (this.currentUser ? this.currentUser.uid : 'guest_' + (localStorage.getItem('guest_commander_id') || '001'));
    const oneHourAgo = Date.now() - 3600000;
    const results: DungeonVisitRecord[] = [];

    try {
      const visitsRef = query(ref(db, 'dungeon_recent_visits'), orderByChild('timestamp'), limitToLast(20));
      const snap = await getWithTimeout(visitsRef);
      if (snap.exists()) {
        const val = snap.val() as Record<string, DungeonVisitRecord>;
        Object.values(val).forEach(rec => {
          if (rec && rec.uid !== myUid && rec.timestamp >= oneHourAgo && Array.isArray(rec.squad) && rec.squad.length > 0) {
            results.push(rec);
          }
        });
      }
    } catch (err) {
      console.warn('[Firebase RTDB] Fetch recent dungeon visitors warning:', err);
    }

    // 로컬 폴백 병합
    try {
      const localList: DungeonVisitRecord[] = JSON.parse(localStorage.getItem('limbo_recent_visits') || '[]');
      localList.forEach(rec => {
        if (rec && rec.uid !== myUid && rec.timestamp >= oneHourAgo && !results.some(r => r.uid === rec.uid)) {
          results.push(rec);
        }
      });
    } catch (_) {}

    return results;
  }

  /**
   * ⚔️ 습격 전투 발생 결과 노티 등록 (피습격자의 피격 알림 저장)
   */
  public async sendCommanderAttackNotice(notice: Omit<CommanderAttackNotice, 'id' | 'timestamp'> & { targetUid: string }): Promise<void> {
    const fullNotice: CommanderAttackNotice = {
      id: 'atk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      attackerCallsign: notice.attackerCallsign,
      defenderCallsign: notice.defenderCallsign,
      attackerWon: notice.attackerWon,
      floor: notice.floor,
      timestamp: Date.now()
    };

    try {
      if (notice.targetUid && !notice.targetUid.startsWith('guest_') && !notice.targetUid.startsWith('mock_')) {
        await push(ref(db, `commander_attack_notices/${notice.targetUid}`), fullNotice).catch(() => {});
      }
    } catch (_) {}

    // 로컬 테스트 및 시뮬레이션을 위해 로컬 알림 큐에도 보관
    try {
      const key = `limbo_pending_notices_${notice.targetUid}`;
      const notices: CommanderAttackNotice[] = JSON.parse(localStorage.getItem(key) || '[]');
      notices.push(fullNotice);
      localStorage.setItem(key, JSON.stringify(notices.slice(-10)));
    } catch (_) {}
  }

  /**
   * 📬 자신에게 온 습격 피격 알림 목록 수신 및 소모
   */
  public async consumeCommanderAttackNotices(): Promise<CommanderAttackNotice[]> {
    const myUid = this.currentUser ? this.currentUser.uid : 'guest_' + (localStorage.getItem('guest_commander_id') || '001');
    const notices: CommanderAttackNotice[] = [];

    // 1. Firebase RTDB 확인
    try {
      if (this.currentUser) {
        const noticeRef = ref(db, `commander_attack_notices/${myUid}`);
        const snap = await getWithTimeout(noticeRef);
        if (snap.exists()) {
          const val = snap.val() as Record<string, CommanderAttackNotice>;
          Object.values(val).forEach(n => {
            if (n && n.attackerCallsign) notices.push(n);
          });
          await set(noticeRef, null).catch(() => {});
        }
      }
    } catch (_) {}

    // 2. 로컬 큐 확인
    try {
      const key = `limbo_pending_notices_${myUid}`;
      const localNotices: CommanderAttackNotice[] = JSON.parse(localStorage.getItem(key) || '[]');
      localNotices.forEach(n => {
        if (!notices.some(item => item.id === n.id)) {
          notices.push(n);
        }
      });
      localStorage.removeItem(key);
    } catch (_) {}

    return notices;
  }

  public async syncArenaLeaderboard(rating: number, rank: number, gateLevel: number = 0, defenseDeck: unknown[] = []): Promise<void> {
    if (!this.currentUser) return;
    const uid = this.currentUser.uid;
    
    // 차원 앵커 게이트가 없으면 아레나 리더보드/매칭풀에 등록되지 않음 (기존 데이터 삭제)
    if (gateLevel < 1) {
      try {
        await set(ref(db, `arena_leaderboard/${uid}`), null);
      } catch (_) {}
      return;
    }

    const nickname = this.cachedProfile?.nickname || '지휘관';
    try {
      // 순환 참조 방지 및 가벼운 덱 정보만 직렬화
      const safeDeck = Array.isArray(defenseDeck) ? defenseDeck.map((h: any) => ({
        id: h?.id || 'hero',
        name: h?.name || '대원',
        classId: h?.classId || 'squire',
        level: h?.level || 1,
        grade: h?.grade || 'rookie',
        stats: h?.stats ? { atk: h.stats.atk || 10, def: h.stats.def || 5, spd: h.stats.spd || 10, crit: h.stats.crit || 5 } : { atk: 10, def: 5, spd: 10, crit: 5 }
      })) : [];

      await set(ref(db, `arena_leaderboard/${uid}`), {
        uid,
        nickname,
        rating: Math.round(rating),
        rank: Math.max(1, Math.round(rank)),
        gateLevel,
        defenseDeck: safeDeck,
        updatedAt: Date.now()
      });

      // 📊 아레나 등급 카운터 및 최근 활동 인덱스 갱신 (비동기 논블로킹)
      this.trackArenaTierStats(uid, Math.round(rating), gateLevel).catch(() => {});
      this.updateRecentActiveUser({
        arenaRating: Math.round(rating),
        arenaGateLevel: gateLevel
      }).catch(() => {});
    } catch (err) {
      console.warn('[Firebase RTDB] Arena leaderboard sync warning:', err);
    }
  }

  /**
   * 🏆 리더보드 조회 (실시간 DB 데이터 + 목업 폴백)
   * - 차원 앵커 게이트를 건설한 유저(gateLevel >= 1)만 표시
   */
  public async getLeaderboard(): Promise<LeaderboardEntry[]> {
    try {
      const lbRef = query(ref(db, 'arena_leaderboard'), orderByChild('rating'), limitToLast(30));
      const snapshot = await getWithTimeout(lbRef);
      if (snapshot.exists()) {
        const data = snapshot.val() as Record<string, { uid: string; nickname: string; rating: number; rank?: number; gateLevel?: number; defenseDeck?: any[] }>;
        const entries: LeaderboardEntry[] = Object.values(data)
          .filter(entry => entry && (entry.gateLevel ?? 0) >= 1)
          .map((entry, idx) => ({
            rank: idx + 1,
            nickname: entry.nickname,
            rating: entry.rating,
            level: 20 + Math.floor(entry.rating / 100),
            leaderTitle: '심연의 탐색자',
            gateLevel: entry.gateLevel ?? 1,
            isPlayer: this.currentUser ? entry.uid === this.currentUser.uid : false
          }));

        if (entries.length > 0) {
          entries.sort((a, b) => b.rating - a.rating);
          entries.forEach((e, i) => { e.rank = i + 1; });
          return entries;
        }
      }
    } catch (err) {
      console.warn('[Firebase RTDB] getLeaderboard fallback to mock:', err);
    }

    return this.mockLeaderboard;
  }

  /**
   * ⚔️ 아레나 상대 목록 조회 (차원 앵커 게이트 건설 유저만 매칭 + 내 게이트 레벨 기준 정렬 + 부족 시 봇 생성 및 뱃지 부여)
   */
  public async getArenaOpponents(myRating: number = 1200, myRank: number = 20, myGateLevel: number = 1, limit: number = 5): Promise<ArenaOpponent[]> {
    const opponents: ArenaOpponent[] = [];
    const myUid = this.currentUser?.uid;

    try {
      // 1. Firebase arena_leaderboard에서 실제 유저 목록 쿼리 (최대 30명)
      const lbRef = query(ref(db, 'arena_leaderboard'), orderByChild('rating'), limitToLast(30));
      const snapshot = await getWithTimeout(lbRef);

      if (snapshot.exists()) {
        const data = snapshot.val() as Record<string, {
          uid: string;
          nickname: string;
          rating: number;
          rank?: number;
          gateLevel?: number;
          defenseDeck?: any[];
          updatedAt?: number;
        }>;

        // 앵커 게이트 미건설 유저(gateLevel < 1) 제외 및 본인 제외
        const realUsers = Object.values(data).filter(u => u && u.uid && u.uid !== myUid && (u.gateLevel ?? 0) >= 1);

        // 내 차원 앵커 게이트 레벨과 가깝고 레이팅이 유사한 순서로 우선 정렬
        realUsers.sort((a, b) => {
          const gateDiffA = Math.abs((a.gateLevel || 1) - myGateLevel);
          const gateDiffB = Math.abs((b.gateLevel || 1) - myGateLevel);
          if (gateDiffA !== gateDiffB) {
            return gateDiffA - gateDiffB;
          }
          return Math.abs(a.rating - myRating) - Math.abs(b.rating - myRating);
        });

        for (const user of realUsers.slice(0, limit)) {
          let deck: Mercenary[] = [];
          if (Array.isArray(user.defenseDeck) && user.defenseDeck.length > 0) {
            deck = user.defenseDeck.map((h: any, idx: number) => {
              const cls = CHARACTER_CLASSES[h.classId] || CHARACTER_CLASSES['squire'];
              const pos = idx < 2 ? 'front' : idx === 2 ? 'mid' : 'back';
              const lv = h.level || Math.max(1, Math.floor((user.rating || 1000) / 80));
              return {
                id: h.id || `opp_h_${idx}`,
                name: h.name || `${user.nickname}의 ${cls.name}`,
                title: cls.name,
                classId: h.classId || 'squire',
                grade: h.grade || 'veteran',
                level: lv,
                exp: 0,
                expToNext: 100,
                currentHp: (h.stats?.hp || cls.baseStats.hp) * 2,
                maxHp: (h.stats?.hp || cls.baseStats.hp) * 2,
                currentMp: cls.baseStats.mp,
                maxMp: cls.baseStats.mp,
                position: pos,
                stats: {
                  atk: h.stats?.atk || cls.baseStats.atk,
                  def: h.stats?.def || cls.baseStats.def,
                  spd: h.stats?.spd || cls.baseStats.spd,
                  luck: h.stats?.luck || cls.baseStats.luck,
                },
                equippedSkills: cls.skills.map(s => s.id),
                learnedSkills: cls.skills.map(s => s.id),
                equipment: {},
                statusEffects: [],
                portraitPromptKey: cls.promptKey,
              } as Mercenary;
            });
          }

          // 덱에 최소 5명이 없으면 기본 클래스로 보충
          if (deck.length < 5) {
            const defaultClasses = ['paladin', 'valhalla_blade', 'high_saintess', 'tactical_gunner', 'elementalist'];
            while (deck.length < 5) {
              const clsId = defaultClasses[deck.length % defaultClasses.length];
              const cls = CHARACTER_CLASSES[clsId] || CHARACTER_CLASSES['squire'];
              const idx = deck.length;
              const pos = idx < 2 ? 'front' : idx === 2 ? 'mid' : 'back';
              deck.push({
                id: `opp_h_fill_${idx}`,
                name: `${user.nickname}의 ${cls.name}`,
                title: cls.name,
                classId: clsId,
                grade: 'veteran',
                level: Math.max(1, Math.floor((user.rating || 1000) / 80)),
                exp: 0,
                expToNext: 100,
                currentHp: cls.baseStats.hp * 2,
                maxHp: cls.baseStats.hp * 2,
                currentMp: cls.baseStats.mp,
                maxMp: cls.baseStats.mp,
                position: pos,
                stats: { ...cls.baseStats },
                equippedSkills: cls.skills.map(s => s.id),
                learnedSkills: cls.skills.map(s => s.id),
                equipment: {},
                statusEffects: [],
                portraitPromptKey: cls.promptKey,
              } as Mercenary);
            }
          }

          opponents.push({
            id: `real_${user.uid}`,
            name: user.nickname || '방주 지휘관',
            rank: user.rank || Math.max(1, myRank - 2 + opponents.length),
            rating: user.rating || myRating,
            defenseDeck: deck,
            guild: '심연 개척 원정대',
            gateLevel: user.gateLevel || 1,
            isBot: false, // 🌐 실제 유저!
          });
        }
      }
    } catch (err) {
      console.warn('[Firebase RTDB] getArenaOpponents error, falling back:', err);
    }

    // 2. 실제 유저가 부족할 경우 봇 아키타입으로 보충
    const botArchetypes = [
      { name: '철혈의 바사라', guild: '붉은 창끝 길드', classes: ['paladin', 'guardian', 'high_saintess', 'tactical_gunner', 'elementalist'] },
      { name: '심연의 루나', guild: '심연 탐험단', classes: ['assassin', 'shadow_phantom', 'calamity_mage', 'berserker', 'war_priest'] },
      { name: '폭풍의 제라드', guild: '황금 독수리단', classes: ['vanguard', 'berserker', 'valhalla_blade', 'sharpshooter', 'bishop'] },
      { name: '황금의 아라나', guild: '달빛 기사단', classes: ['aegis_valkyrie', 'elementalist', 'high_saintess', 'arcane_scholar', 'paladin'] },
      { name: '어둠의 클레오', guild: '무명의 소굴', classes: ['tactical_gunner', 'arcane_scholar', 'bishop', 'duelist', 'guardian'] },
      { name: '성전의 카시안', guild: '은빛 여명회', classes: ['paladin', 'valhalla_blade', 'war_priest', 'aegis_valkyrie', 'sharpshooter'] },
      { name: '흑염의 모건', guild: '재의 방주단', classes: ['calamity_mage', 'elementalist', 'berserker', 'assassin', 'shadow_phantom'] },
    ];

    let botIdx = 0;
    while (opponents.length < limit) {
      const cfg = botArchetypes[botIdx % botArchetypes.length];
      const i = opponents.length;
      const oppRank = Math.max(1, myRank - 4 + i * 2);
      const oppRating = Math.max(900, myRating - 120 + i * 60 + Math.floor(Math.random() * 40));
      const botGateLevel = Math.max(1, Math.min(10, myGateLevel + (i % 3 === 0 ? 0 : i % 3 === 1 ? (myGateLevel < 10 ? 1 : -1) : (myGateLevel > 1 ? -1 : 1))));

      const botLevel = Math.max(20, Math.min(55, Math.round(20 + ((Math.max(750, Math.min(2500, oppRating)) - 750) / 1750) * 35)));

      const mockDeck: Mercenary[] = cfg.classes.map((clsId, idx) => {
        const cls = CHARACTER_CLASSES[clsId] || CHARACTER_CLASSES['squire'];
        const pos = idx < 2 ? 'front' : idx === 2 ? 'mid' : 'back';
        return {
          id: `bot_hero_${i}_${idx}`,
          name: `${cfg.name}의 ${cls.name}`,
          title: cls.name,
          classId: clsId,
          grade: oppRating >= 2200 ? 'legend' : oppRating >= 1900 ? 'epic' : oppRating >= 1600 ? 'hero' : 'veteran',
          level: botLevel,
          exp: 0,
          expToNext: 100,
          currentHp: cls.baseStats.hp * 2,
          maxHp: cls.baseStats.hp * 2,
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

      opponents.push({
        id: `bot_${botIdx}_${Date.now()}`,
        name: cfg.name,
        rank: oppRank,
        rating: oppRating,
        defenseDeck: mockDeck,
        guild: cfg.guild,
        gateLevel: botGateLevel,
        isBot: true, // 🤖 봇!
      });

      botIdx++;
    }

    return opponents;
  }

  /**
   * 🌌 월드 보스: 네메시스 실시간 동기화 리스너 등록
   * 모든 지휘관이 공유하는 네메시스 전체 체력, 부위별 체력, 6시간 요격 윈도우 정보를 실시간 수신
   */
  public subscribeNemesisWorldBoss(callback: (bossData: WorldBossNemesisData) => void): Unsubscribe {
    const bossRef = ref(db, 'world_boss/nemesis');
    return onValue(bossRef, (snapshot) => {
      if (snapshot.exists()) {
        callback(snapshot.val() as WorldBossNemesisData);
      } else {
        // 데이터가 아직 없으면 최초 기본값으로 초기화
        this.initNemesisWorldBoss().then((initialData) => {
          if (initialData) callback(initialData);
        }).catch(() => {});
      }
    }, (err) => {
      console.warn('[Firebase RTDB] Nemesis world boss listen error:', err);
    });
  }

  /**
   * 🌌 월드 보스: 네메시스 데이터 초기 생성 또는 조회
   */
  public async initNemesisWorldBoss(): Promise<WorldBossNemesisData> {
    const bossRef = ref(db, 'world_boss/nemesis');
            const now = Date.now();
        const d = new Date(now);
        const daysSinceWed = (d.getDay() + 7 - 3) % 7;
        const wedTimestamp = new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysSinceWed, 0, 0, 0, 0).getTime();
        const headCfg = NEMESIS_BOSS_CONFIG.parts.head;
    const bodyCfg = NEMESIS_BOSS_CONFIG.parts.body;
    const tailCfg = NEMESIS_BOSS_CONFIG.parts.tail;
    const totalMaxHp = NEMESIS_BOSS_CONFIG.maxHp;

    const initialData: WorldBossNemesisData = {
      currentBossHp: totalMaxHp,
      maxBossHp: totalMaxHp,
      parts: {
        head: { id: 'head', name: headCfg.name, position: 'front', currentHp: headCfg.maxHp, maxHp: headCfg.maxHp, isDefeated: false },
        body: { id: 'body', name: bodyCfg.name, position: 'mid', currentHp: bodyCfg.maxHp, maxHp: bodyCfg.maxHp, isDefeated: false },
        tail: { id: 'tail', name: tailCfg.name, position: 'back', currentHp: tailCfg.maxHp, maxHp: tailCfg.maxHp, isDefeated: false }
      },
      phase: 1,
      cycleStartTime: wedTimestamp,
      lastPlunderCheckTime: now,
      windowStartHp: totalMaxHp,
      isDefeated: false,
      updatedAt: now,
      lastAttackerNickname: '성채 수호대'
    };

    try {
      await set(bossRef, initialData);
    } catch (e) {
      console.warn('[Firebase RTDB] Init Nemesis World Boss failed:', e);
    }
    return initialData;
  }

  /**
   * 🌌 월드 보스: 토벌 피해량 원자적(Atomic) 반영 (모든 지휘관 공유)
   */
  public async recordNemesisWorldBossDamage(
    totalDmg: number,
    partDamages: { head?: number; body?: number; tail?: number } = {},
    attackerNickname: string = '지휘관'
  ): Promise<WorldBossNemesisData | null> {
    const bossRef = ref(db, 'world_boss/nemesis');

    try {
      const result = await runTransaction(bossRef, (currentData: WorldBossNemesisData | null) => {
        const now = Date.now();
        const headCfg = NEMESIS_BOSS_CONFIG.parts.head;
        const bodyCfg = NEMESIS_BOSS_CONFIG.parts.body;
        const tailCfg = NEMESIS_BOSS_CONFIG.parts.tail;
        const totalMaxHp = NEMESIS_BOSS_CONFIG.maxHp;

        if (!currentData) {
          currentData = {
            currentBossHp: totalMaxHp,
            maxBossHp: totalMaxHp,
            parts: {
              head: { id: 'head', name: headCfg.name, position: 'front', currentHp: headCfg.maxHp, maxHp: headCfg.maxHp, isDefeated: false },
              body: { id: 'body', name: bodyCfg.name, position: 'mid', currentHp: bodyCfg.maxHp, maxHp: bodyCfg.maxHp, isDefeated: false },
              tail: { id: 'tail', name: tailCfg.name, position: 'back', currentHp: tailCfg.maxHp, maxHp: tailCfg.maxHp, isDefeated: false }
            },
            phase: 1,
            cycleStartTime: now,
            lastPlunderCheckTime: now,
            windowStartHp: totalMaxHp,
            isDefeated: false,
            updatedAt: now,
            lastAttackerNickname: attackerNickname
          };
        }

        // 🌌 매주 수요일 설정된 최대 체력으로 정기 초기화
        const d = new Date(now);
        const daysSinceWed = (d.getDay() + 7 - 3) % 7;
        const wedTimestamp = new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysSinceWed, 0, 0, 0, 0).getTime();

        if (!currentData.cycleStartTime || currentData.cycleStartTime < wedTimestamp) {
          currentData.cycleStartTime = wedTimestamp;
          currentData.parts = {
            head: { id: 'head', name: headCfg.name, position: 'front', currentHp: headCfg.maxHp, maxHp: headCfg.maxHp, isDefeated: false },
            body: { id: 'body', name: bodyCfg.name, position: 'mid', currentHp: bodyCfg.maxHp, maxHp: bodyCfg.maxHp, isDefeated: false },
            tail: { id: 'tail', name: tailCfg.name, position: 'back', currentHp: tailCfg.maxHp, maxHp: tailCfg.maxHp, isDefeated: false }
          };
          currentData.maxBossHp = totalMaxHp;
          currentData.currentBossHp = totalMaxHp;
          currentData.windowStartHp = totalMaxHp;
          currentData.phase = 1;
          currentData.isDefeated = false;
          delete currentData.defeatedTime; // RTDB 트랜잭션은 undefined 값을 허용하지 않음
        }

        // 6시간 주기 만료 검사 ➔ 요격 윈도우 갱신
        const lastPlunder = currentData.lastPlunderCheckTime || currentData.cycleStartTime || now;
        if (now - lastPlunder >= NEMESIS_CYCLE_CONSTANTS.PLUNDER_INTERVAL_MS) {
          const intervals = Math.floor((now - lastPlunder) / NEMESIS_CYCLE_CONSTANTS.PLUNDER_INTERVAL_MS);
          currentData.lastPlunderCheckTime = lastPlunder + intervals * NEMESIS_CYCLE_CONSTANTS.PLUNDER_INTERVAL_MS;
          currentData.windowStartHp = currentData.currentBossHp;
        }

        // 피해 적용 (부위별 및 전체 체력)
        if (currentData.parts) {
          (['head', 'body', 'tail'] as const).forEach(k => {
            const part = currentData!.parts[k];
            const pDmg = partDamages[k] || 0;
            if (part && pDmg > 0) {
              part.currentHp = Math.max(0, (part.currentHp || 0) - pDmg);
              if (part.currentHp <= 0) {
                part.isDefeated = true;
                part.currentHp = 0;
              }
            }
          });
          currentData.currentBossHp = Object.values(currentData.parts).reduce(
            (sum, p) => sum + (p.isDefeated ? 0 : Math.max(0, p.currentHp)),
            0
          );
        } else {
          currentData.currentBossHp = Math.max(0, (currentData.currentBossHp || totalMaxHp) - totalDmg);
        }

        // 페이즈 전환 검사
        const hpRatio = currentData.currentBossHp / (currentData.maxBossHp || totalMaxHp);
        if (hpRatio <= 0.3) currentData.phase = 3;
        else if (hpRatio <= 0.7) currentData.phase = 2;
        else currentData.phase = 1;

        if (currentData.currentBossHp <= 0) {
          currentData.isDefeated = true;
          currentData.defeatedTime = now;
        }

        currentData.updatedAt = now;
        currentData.lastAttackerNickname = attackerNickname;
        return currentData;
      });

      if (result.committed && result.snapshot.exists()) {
        return result.snapshot.val() as WorldBossNemesisData;
      }
      return null;
    } catch (err) {
      console.warn('[Firebase RTDB] Record Nemesis World Boss damage failed:', err);
      return null;
    }
  }

  /**
   * 🌌 월드 보스: 네메시스 체력 100% 완전 복구 (실시간 DB 동기화)
   * 이번 주기의 보스가 이미 서버에 있으면 다른 지휘관들의 누적 피해를 지우지 않도록 그대로 둡니다.
   * force는 마스터 도구의 수동 복구에만 사용합니다.
   */
  public async restoreNemesisWorldBossHp(cycleStartTimeOverride?: number, force: boolean = false): Promise<WorldBossNemesisData | null> {
    const bossRef = ref(db, 'world_boss/nemesis');
    try {
      const result = await runTransaction(bossRef, (currentData: WorldBossNemesisData | null) => {
        const now = Date.now();
        const headCfg = NEMESIS_BOSS_CONFIG.parts.head;
        const bodyCfg = NEMESIS_BOSS_CONFIG.parts.body;
        const tailCfg = NEMESIS_BOSS_CONFIG.parts.tail;
        const totalMaxHp = NEMESIS_BOSS_CONFIG.maxHp;

        if (!force && currentData?.cycleStartTime && cycleStartTimeOverride && currentData.cycleStartTime >= cycleStartTimeOverride) {
          return undefined; // 이미 이번 주기로 초기화됨 → 트랜잭션 중단
        }

        return {
          currentBossHp: totalMaxHp,
          maxBossHp: totalMaxHp,
          parts: {
            head: { id: 'head', name: headCfg.name, position: 'front', currentHp: headCfg.maxHp, maxHp: headCfg.maxHp, isDefeated: false },
            body: { id: 'body', name: bodyCfg.name, position: 'mid', currentHp: bodyCfg.maxHp, maxHp: bodyCfg.maxHp, isDefeated: false },
            tail: { id: 'tail', name: tailCfg.name, position: 'back', currentHp: tailCfg.maxHp, maxHp: tailCfg.maxHp, isDefeated: false }
          },
          phase: 1,
          cycleStartTime: cycleStartTimeOverride || (Date.now() - ((new Date().getDay() + 4) % 7) * 86400000),
          lastPlunderCheckTime: now,
          windowStartHp: totalMaxHp,
          isDefeated: false,
          updatedAt: now,
          lastAttackerNickname: '성채 수호대'
        };
      });

      if (result.snapshot.exists()) {
        return result.snapshot.val() as WorldBossNemesisData;
      }
      return null;
    } catch (err) {
      console.warn('[Firebase RTDB] Restore Nemesis World Boss HP failed:', err);
      return null;
    }
  }

  // ─────────────────────────────────────────────────────────────
  // 🎖️ 지휘관 콜사인 1회 수정 및 중복 검증
  // ─────────────────────────────────────────────────────────────

  /**
   * 🔍 콜사인 사용 가능 여부 및 중복 검증
   */
  public async checkCallsignAvailable(candidate: string): Promise<{ available: boolean; reason?: string }> {
    const trimmed = (candidate || '').trim();
    if (!trimmed) {
      return { available: false, reason: '콜사인을 입력해 주세요.' };
    }
    if (trimmed.length < 2 || getCallsignWidth(trimmed) > CALLSIGN_MAX_WIDTH) {
      return { available: false, reason: '콜사인은 2자 이상, 최대 한글 6자(영문·숫자 12자) 이하로 입력해 주세요.' };
    }

    const validRegex = /^[a-zA-Z0-9가-힣_#]+$/;
    if (!validRegex.test(trimmed)) {
      return { available: false, reason: '콜사인에는 한글, 영문, 숫자, 밑줄(_), 샵(#)만 사용할 수 있습니다.' };
    }

    const currentNick = this.cachedProfile?.nickname;
    if (currentNick && currentNick.toLowerCase() === trimmed.toLowerCase()) {
      return { available: false, reason: '현재 사용 중인 콜사인과 동일합니다.' };
    }

    try {
      // 1. callsigns 노드 조회 (safeKey 인코딩을 통해 # 등 특수문자 안전 처리)
      const safeKey = toSafeDbKey(trimmed);
      const callsignSnap = await getWithTimeout(child(ref(db), `callsigns/${safeKey}`));
      if (callsignSnap.exists()) {
        const ownerUid = callsignSnap.val();
        if (ownerUid !== this.currentUser?.uid) {
          return { available: false, reason: '이미 다른 지휘관이 사용 중인 콜사인입니다.' };
        }
      }

      // 2. arena_leaderboard 노드에서 중복 확인 (등록 전 유저 대비, 권한 제한 시 안전 무시)
      try {
        const arenaSnap = await getWithTimeout(ref(db, 'arena_leaderboard'));
        if (arenaSnap.exists()) {
          const val = arenaSnap.val();
          for (const u in val) {
            if (u !== this.currentUser?.uid && val[u]?.nickname?.toLowerCase() === trimmed.toLowerCase()) {
              return { available: false, reason: '이미 다른 지휘관이 사용 중인 콜사인입니다.' };
            }
          }
        }
      } catch (arenaErr) {
        // 리더보드 읽기 권한이 제한된 환경에서도 callsigns 검증으로 안전하게 진행
      }

      return { available: true };
    } catch (err: any) {
      console.warn('⚠️ [checkCallsignAvailable] 검증 중 오류:', err);
      return { available: true };
    }
  }

  /**
   * 🎖️ 지휘관 콜사인 1회 수정 등록
   */
  public async updateCommanderCallsign(newCallsign: string): Promise<{ success: boolean; error?: string }> {
    if (!this.currentUser) {
      return { success: false, error: '인증된 지휘관 로그인이 필요합니다.' };
    }

    const uid = this.currentUser.uid;
    const profile = this.cachedProfile || this.loadLocalCachedProfile(uid);

    if (profile?.callsignChanged) {
      return { success: false, error: '지휘관 콜사인은 계정당 1회만 변경할 수 있습니다.' };
    }

    const check = await this.checkCallsignAvailable(newCallsign);
    if (!check.available) {
      return { success: false, error: check.reason };
    }

    const trimmed = newCallsign.trim();
    const oldNick = profile?.nickname;

    try {
      // 1. callsigns 노드 등록 (safeKey 인코딩 적용)
      try {
        const safeKey = toSafeDbKey(trimmed);
        await set(ref(db, `callsigns/${safeKey}`), uid);
        if (oldNick && oldNick !== trimmed) {
          const oldSafeKey = toSafeDbKey(oldNick);
          await set(ref(db, `callsigns/${oldSafeKey}`), null).catch(() => {});
        }
      } catch (cErr: any) {
        console.warn('⚠️ [callsigns] 인덱스 노드 쓰기 경고:', cErr);
        // 서버가 거부했다면 그 사이 다른 지휘관이 선점한 콜사인이므로 1회 변경권을 쓰지 않고 중단
        if (/permission.denied/i.test(`${cErr?.code ?? ''} ${cErr?.message ?? ''}`)) {
          return { success: false, error: '이미 다른 지휘관이 사용 중인 콜사인입니다.' };
        }
      }

      // 2. users/{uid}/profile 업데이트 (핵심 데이터)
      await update(ref(db, `users/${uid}/profile`), {
        uid,
        nickname: trimmed,
        callsignChanged: true,
        callsignChangedAt: Date.now()
      });

      // 3. Auth displayName 갱신
      await updateProfile(this.currentUser, { displayName: trimmed }).catch(() => {});

      // 4. 아레나 리더보드 동기화 (기존 항목이 있을 때만 안전 업데이트)
      try {
        const arenaRef = ref(db, `arena_leaderboard/${uid}`);
        const arenaSnap = await getWithTimeout(arenaRef);
        if (arenaSnap.exists()) {
          await update(arenaRef, { nickname: trimmed }).catch(() => {});
        }
      } catch (_) {}

      // 5. 로컬 캐시 갱신 및 localStorage 즉시 영구 저장
      const updatedProfile: UserProfile = {
        ...(this.cachedProfile || {
          uid,
          email: this.currentUser.email,
          isAnonymous: this.currentUser.isAnonymous,
          createdAt: Date.now(),
          lastLoginAt: Date.now()
        }),
        uid,
        nickname: trimmed,
        callsignChanged: true,
        callsignChangedAt: Date.now()
      };
      this.cachedProfile = updatedProfile;
      this.saveLocalCachedProfile(updatedProfile);

      // 6. GameManager 세이브에도 즉시 동기화
      try {
        const { GameManager } = await import('../managers/GameManager');
        const gm = GameManager.getInstance();
        gm.saveGame();
      } catch (_) {}

      this.notifyAuthListeners();
      return { success: true };
    } catch (err: any) {
      console.error('⚠️ [updateCommanderCallsign] 실패:', err);
      return { success: false, error: err.message || '콜사인 변경 중 오류가 발생했습니다.' };
    }
  }

  // ─────────────────────────────────────────────────────────────
  // 📋 방주 지휘관 방명록 (게시판) 실시간 동기화 & 최대 200개 유지
  // ─────────────────────────────────────────────────────────────

  public getCachedGuestbookMessages(): GuestbookMessage[] {
    return this.cachedGuestbookMessages;
  }

  /**
   * 🔔 모든 등록된 리스너에게 캐시된 방명록 브로드캐스트 + 로컬스토리지 백업
   */
  private notifyGuestbookListeners(): void {
    const msgs = this.cachedGuestbookMessages;
    try {
      // 로컬 스토리지 비대화 방지: 오프라인 미리보기용 최근 10개만 경량 캐싱
      localStorage.setItem('limbo_cached_guestbook', JSON.stringify(msgs.slice(0, 10)));
    } catch (_) {}
    this.guestbookListeners.forEach((cb) => {
      try {
        cb(msgs);
      } catch (cbErr) {
        console.error('⚠️ [Firebase] 방명록 리스너 콜백 예외:', cbErr);
      }
    });
  }

  /**
   * 🔄 RTDB 스냅샷 또는 REST JSON 객체를 GuestbookMessage[] 목록으로 변환 (최신순 내림차순 정렬)
   */
  private parseGuestbookSnapshot(snapshot: any): GuestbookMessage[] {
    const list: GuestbookMessage[] = [];
    if (snapshot && typeof snapshot.forEach === 'function') {
      snapshot.forEach((childSnap: any) => {
        const val = childSnap.val();
        if (val && typeof val === 'object') {
          list.push({
            id: childSnap.key || val.id || '',
            uid: val.uid || '',
            authorName: val.authorName || '방주 지휘관',
            content: val.content || '',
            createdAt: Number(val.createdAt) || 0
          });
        }
      });
    } else if (snapshot && typeof snapshot.val === 'function') {
      const data = snapshot.val();
      if (data && typeof data === 'object') {
        Object.entries(data).forEach(([key, val]: [string, any]) => {
          if (val && typeof val === 'object') {
            list.push({
              id: key || val.id || '',
              uid: val.uid || '',
              authorName: val.authorName || '방주 지휘관',
              content: val.content || '',
              createdAt: Number(val.createdAt) || 0
            });
          }
        });
      }
    } else if (snapshot && typeof snapshot === 'object') {
      Object.entries(snapshot).forEach(([key, val]: [string, any]) => {
        if (val && typeof val === 'object') {
          list.push({
            id: key || val.id || '',
            uid: val.uid || '',
            authorName: val.authorName || '방주 지휘관',
            content: val.content || '',
            createdAt: Number(val.createdAt) || 0
          });
        }
      });
    }

    // 최신 글이 항상 위로 올라오도록 정렬 (createdAt 내림차순)
    list.sort((a, b) => b.createdAt - a.createdAt);
    return list.slice(0, 200);
  }

  /**
   * ⚡ 방명록 수동/즉시 1회 페치 (RTDB get() 우선, 실패 시 REST API 폴백)
   */
  public async fetchGuestbookMessages(): Promise<GuestbookMessage[]> {
    try {
      const guestbookRef = ref(db, 'guestbook');
      const snap = await getWithTimeout(guestbookRef);
      if (snap.exists()) {
        const list = this.parseGuestbookSnapshot(snap);
        this.cachedGuestbookMessages = list;
        this.notifyGuestbookListeners();
        return list;
      }
    } catch (dbErr) {
      console.warn('⚠️ [Firebase] get(guestbook) 실패, REST API fallback 시도:', dbErr);
      try {
        const resp = await fetch('https://limbo-cbcc4-default-rtdb.asia-southeast1.firebasedatabase.app/guestbook.json');
        if (resp.ok) {
          const json = await resp.json();
          if (json && typeof json === 'object') {
            const list = this.parseGuestbookSnapshot(json);
            this.cachedGuestbookMessages = list;
            this.notifyGuestbookListeners();
            return list;
          }
        }
      } catch (restErr) {
        console.warn('⚠️ [Firebase] REST fallback 실패:', restErr);
      }
    }
    return this.cachedGuestbookMessages;
  }

  /**
   * 📡 방명록 실시간 구독 (단순 ref 구독으로 인덱스 제약 제거 & 즉시 1회 페칭 보장)
   */
  public listenGuestbookMessages(callback: (messages: GuestbookMessage[]) => void): () => void {
    this.guestbookListeners.push(callback);
    // 1. 현재 캐시 즉각 전달
    callback(this.cachedGuestbookMessages);

    // 2. 비동기 1회 즉시 페치 (서버 최신본 즉각 갱신)
    this.fetchGuestbookMessages().catch(() => {});

    // 3. 실시간 onValue 구독 (ref(db, 'guestbook') 직접 감시)
    if (!this.guestbookSubscribed) {
      this.guestbookSubscribed = true;
      try {
        const guestbookRef = ref(db, 'guestbook');
        onValue(guestbookRef, (snapshot) => {
          if (snapshot.exists()) {
            const list = this.parseGuestbookSnapshot(snapshot);
            this.cachedGuestbookMessages = list;
            this.notifyGuestbookListeners();
          } else {
            this.cachedGuestbookMessages = [];
            this.notifyGuestbookListeners();
          }
        }, (error) => {
          console.warn('⚠️ [Firebase] 방명록 실시간 수신 경고:', error);
          this.guestbookSubscribed = false; // 에러 발생 시 재시도 가능하도록 플래그 해제
        });
      } catch (e) {
        console.warn('⚠️ [Firebase] 방명록 구독 시작 예외:', e);
        this.guestbookSubscribed = false;
      }
    }

    return () => {
      this.guestbookListeners = this.guestbookListeners.filter((cb) => cb !== callback);
    };
  }

  /**
   * ✍️ 방명록 글 등록 (최대 100자, 낙관적 UI 즉시 반영 및 200개 초과 자동 정리)
   */
  public async addGuestbookMessage(rawContent: string, customAuthorName?: string): Promise<{ success: boolean; error?: string }> {
    // 🚫 익명(게스트) 지휘관은 차원 메세지 등록 불가
    if (this.isAnonymousUser()) {
      return {
        success: false,
        error: '익명(게스트) 지휘관은 차원 메세지를 작성할 수 없습니다. 정식 계정(Google 또는 이메일)으로 로그인해 주세요.'
      };
    }

    const clean = (rawContent || '').trim();
    if (!clean) {
      return { success: false, error: '차원 메세지 내용을 입력해 주세요.' };
    }
    if (clean.length > 100) {
      return { success: false, error: '차원 메세지는 최대 100자까지 작성할 수 있습니다.' };
    }

    const callsign = this.getCommanderCallsign();
    const authorName = (customAuthorName && customAuthorName.trim() && customAuthorName.trim() !== '지휘관' && customAuthorName.trim() !== '방주 지휘관')
      ? customAuthorName.trim()
      : callsign;
    const uid = this.currentUser?.uid || 'anonymous';

    try {
      const guestbookRef = ref(db, 'guestbook');
      const newMsgRef = push(guestbookRef);
      const newMsg: GuestbookMessage = {
        id: newMsgRef.key!,
        uid,
        authorName,
        content: clean,
        createdAt: Date.now()
      };

      await set(newMsgRef, newMsg);

      // ⚡ 낙관적 UI: 작성된 새 글을 캐시 맨 위에 즉시 추가하고 모든 리스너에 통지
      this.cachedGuestbookMessages = [
        newMsg,
        ...this.cachedGuestbookMessages.filter((m) => m.id !== newMsg.id)
      ].slice(0, 200);
      this.notifyGuestbookListeners();

      // 🧹 파이어베이스에 최대 200개 유지 -> 초과 시 오래된 글 자동 삭제
      this.cleanupOldGuestbookMessages().catch((e) => {
        console.warn('⚠️ [cleanupOldGuestbookMessages] 자동 정리 경고:', e);
      });

      return { success: true };
    } catch (err: any) {
      console.error('⚠️ [addGuestbookMessage] 차원 메세지 전송 실패:', err);
      return { success: false, error: err.message || '차원 메세지 전송 중 오류가 발생했습니다.' };
    }
  }

  /**
   * 📢 전 차원 시스템 공지/메세지 브로드캐스트 (장비 각성 성공 등)
   */
  public async broadcastSystemMessage(content: string, authorName = '시스템'): Promise<{ success: boolean; error?: string }> {
    const clean = (content || '').trim();
    if (!clean) {
      return { success: false, error: '내용이 없습니다.' };
    }

    const uid = this.currentUser?.uid || 'system';

    try {
      const guestbookRef = ref(db, 'guestbook');
      const newMsgRef = push(guestbookRef);
      const newMsg: GuestbookMessage = {
        id: newMsgRef.key!,
        uid,
        authorName,
        content: clean,
        createdAt: Date.now()
      };

      await set(newMsgRef, newMsg);

      // ⚡ 낙관적 UI: 작성된 새 글을 캐시 맨 위에 즉시 추가하고 모든 리스너에 통지
      this.cachedGuestbookMessages = [
        newMsg,
        ...this.cachedGuestbookMessages.filter((m) => m.id !== newMsg.id)
      ].slice(0, 200);
      this.notifyGuestbookListeners();

      this.cleanupOldGuestbookMessages().catch((e) => {
        console.warn('⚠️ [cleanupOldGuestbookMessages] 자동 정리 경고:', e);
      });

      return { success: true };
    } catch (err: any) {
      console.warn('⚠️ [broadcastSystemMessage] 차원 시스템 메세지 전송 경고 (로컬 캐시 반영):', err);
      // 오프라인/게스트 상태에서도 로컬 캐시 및 D.M 티커에 즉시 반영
      const localMsg: GuestbookMessage = {
        id: `sys_${Date.now()}`,
        uid,
        authorName,
        content: clean,
        createdAt: Date.now()
      };
      this.cachedGuestbookMessages = [
        localMsg,
        ...this.cachedGuestbookMessages.filter((m) => m.id !== localMsg.id)
      ].slice(0, 200);
      this.notifyGuestbookListeners();
      return { success: false, error: err?.message };
    }
  }

  /**
   * 🧹 방명록 최대 200개 초과 시 오래된 글 자동 정리
   */
  private async cleanupOldGuestbookMessages(): Promise<void> {
    try {
      const guestbookRef = ref(db, 'guestbook');
      const snapshot = await getWithTimeout(guestbookRef);
      if (snapshot.exists()) {
        const all: { key: string; createdAt: number }[] = [];
        snapshot.forEach((childSnap) => {
          const val = childSnap.val();
          all.push({
            key: childSnap.key!,
            createdAt: Number(val?.createdAt) || 0
          });
        });

        if (all.length > 200) {
          // 등록 일시 오름차순 (가장 오래된 글 먼저)
          all.sort((a, b) => a.createdAt - b.createdAt);
          const removeCount = all.length - 200;
          const toRemove = all.slice(0, removeCount);
          const updates: Record<string, null> = {};
          for (const item of toRemove) {
            updates[item.key] = null;
          }
          await update(guestbookRef, updates);
          console.log(`🧹 [Firebase] 방명록 200개 초과 항목 ${removeCount}개 자동 삭제 완료`);
        }
      }
    } catch (err) {
      console.warn('⚠️ [cleanupOldGuestbookMessages] 정리 실패:', err);
    }
  }

  /**
   * 📈 신규 계정 생성 시 system_stats 노드 원자적(Transaction) 증가
   */
  public async incrementUserAccountCount(isAnonymous: boolean): Promise<void> {
    try {
      runTransaction(ref(db, 'system_stats/totalUsers'), (count) => (count || 0) + 1).catch(() => {});
      const subKey = isAnonymous ? 'system_stats/anonymousUsers' : 'system_stats/authenticatedUsers';
      runTransaction(ref(db, subKey), (count) => (count || 0) + 1).catch(() => {});
    } catch (err) {
      console.warn('⚠️ [incrementUserAccountCount] 트랜잭션 오류:', err);
    }
  }

  /**
   * 🌀 10층 도달 및 돌파 시 system_stats 서버 카운터 원자적 증가
   */
  public async trackDungeonFloorStats(uid: string, unlockedFloor: number, _aviciTier: number = 0): Promise<void> {
    if (!uid || uid === 'guest') return;
    try {
      // 🌀 최고 도달 층수는 unlockedFloor 기준으로만 판별 (무간도 티어 기본값 1 왜곡 배제)
      const maxFloor = unlockedFloor;

      const reachedKey = `limbo_stat_reached10_${uid}`;
      if (maxFloor >= 10 && !localStorage.getItem(reachedKey)) {
        localStorage.setItem(reachedKey, '1');
        runTransaction(ref(db, 'system_stats/reachedFloor10'), (count) => (count || 0) + 1).catch(() => {});
      }

      const clearedKey = `limbo_stat_cleared10_${uid}`;
      if (maxFloor >= 11 && !localStorage.getItem(clearedKey)) {
        localStorage.setItem(clearedKey, '1');
        runTransaction(ref(db, 'system_stats/clearedFloor10'), (count) => (count || 0) + 1).catch(() => {});
      }
    } catch (_) {}
  }

  /**
   * ⚔️ 아레나 등급 변동 시 티어별 카운터 트랜잭션 가감
   */
  public async trackArenaTierStats(uid: string, rating: number, gateLevel: number): Promise<void> {
    if (!uid || uid === 'guest' || gateLevel < 1) return;
    try {
      const getTierKey = (r: number) => {
        if (r >= 2500) return 'grandmaster';
        if (r >= 2200) return 'master';
        if (r >= 1900) return 'diamond';
        if (r >= 1600) return 'platinum';
        if (r >= 1300) return 'gold';
        if (r >= 1000) return 'silver';
        return 'bronze';
      };

      const newTier = getTierKey(rating);
      const tierCacheKey = `limbo_stat_arenatier_${uid}`;
      const prevTier = localStorage.getItem(tierCacheKey);

      if (prevTier !== newTier) {
        localStorage.setItem(tierCacheKey, newTier);

        runTransaction(ref(db, `system_stats/arenaTiers/${newTier}`), (c) => (c || 0) + 1).catch(() => {});

        if (prevTier && prevTier !== 'unranked') {
          runTransaction(ref(db, `system_stats/arenaTiers/${prevTier}`), (c) => Math.max(0, (c || 1) - 1)).catch(() => {});
        } else {
          runTransaction(ref(db, 'system_stats/totalArenaParticipants'), (c) => (c || 0) + 1).catch(() => {});
        }
      }
    } catch (_) {}
  }

  /**
   * ⚡ 초경량 최근 활동 인덱스 노드 업데이트 (`recent_active_users/${uid}`)
   */
  public async updateRecentActiveUser(summary?: Partial<UserStatsSummary>): Promise<void> {
    const user = this.currentUser || auth.currentUser;
    if (!user || user.uid === 'guest') return;
    const uid = user.uid;
    try {
      const profile = this.cachedProfile || this.loadLocalCachedProfile(uid);
      const nickname = summary?.nickname || profile?.nickname || '지휘관';
      const isAnonymous = summary?.isAnonymous ?? profile?.isAnonymous ?? this.isAnonymousUser();
      const now = Date.now();

      const payload = {
        uid,
        nickname,
        email: profile?.email || null,
        isAnonymous,
        lastActiveAt: now,
        dungeonFloor: summary?.dungeonFloor || 1,
        unlockedDungeonFloor: summary?.unlockedDungeonFloor || 1,
        unlockedAviciTier: summary?.unlockedAviciTier || 0,
        cabinLevel: summary?.cabinLevel ?? 0,
        arenaRating: summary?.arenaRating || 0,
        arenaGateLevel: summary?.arenaGateLevel || 0,
        updatedAt: now
      };

      update(ref(db, `recent_active_users/${uid}`), JSON.parse(JSON.stringify(payload))).catch(() => {});
    } catch (_) {}
  }

  /**
   * 📊 마스터 전용: Firebase 사용자 통계 집계 대시보드 데이터 조회
   * 
   * [최적화 아키텍처 - 자원 절감 모드 선택]:
   * 1. 초경량 모드 (Server Counter & Index):
   *    - system_stats 노드 (카운터) + recent_active_users 노드 (상위 10명 및 3일 쿼리)
   *    - 전송 데이터량: ~2 KB (전체 users 노드 대비 99.9% 절감!)
   *    - 응답 속도: < 100ms
   * 
   * 2. 풀 스캔 & 동기화 모드 (Full Scan & Seeding):
   *    - system_stats 노드가 없거나 마스터가 forceFullScan(재집계 동기화)을 요청한 경우
   *    - 전체 users 노드를 1회 전수 조사하여 정확한 수치를 system_stats 및 recent_active_users에 자동 시딩
   */
  public async fetchMasterUserStatistics(forceFullScan: boolean = false): Promise<MasterUserStatistics> {
    if (!this.isMasterUser()) {
      throw new Error('마스터 계정만 접근할 수 있는 통계 데이터입니다.');
    }

    const now = Date.now();
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    const THREE_DAYS_MS = 3 * ONE_DAY_MS;
    const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;

    // ⚡ 1. 자원 절약형: 서버단 카운터 + 경량 인덱스 모드 시도 (forceFullScan 아닐 때)
    if (!forceFullScan) {
      try {
        const statsSnap = await getWithTimeout(ref(db, 'system_stats'));
        if (statsSnap.exists()) {
          const statsVal = statsSnap.val() || {};
          // 🏕️ 오두막(cabin) Lv.1 이하 제외 및 무간도 티어 왜곡 배제 필터링이 적용되지 않은 구버전 통계인 경우 자동 풀 스캔 갱신
          if (statsVal.filterVersion !== 'cabin_lv2_plus') {
            return await this.rebuildSystemStats();
          }

          const authenticatedUsers = Number(statsVal.authenticatedUsers || 0);
          const anonymousUsers = Number(statsVal.anonymousUsers || 0);
          const botUsers = Number(statsVal.botUsers || 0);
          const totalUsers = Math.max(Number(statsVal.totalUsers || 0), authenticatedUsers + anonymousUsers + botUsers);

          if (totalUsers > 0) {
            // recent_active_users 노드에서 전체 활성 사용자 쿼리
            const recentSnap = await getWithTimeout(ref(db, 'recent_active_users'));
            let allUsersList: UserStatsSummary[] = [];

            if (recentSnap.exists()) {
              const recentVal = recentSnap.val() as Record<string, any>;
              allUsersList = Object.values(recentVal)
                .map((u: any) => {
                  const isAnon = Boolean(u.isAnonymous);
                  const isBot = Boolean(u.isSuspectedBot || u.isBot) || isSuspectedGoogleBot({
                    email: u.email,
                    nickname: u.nickname,
                    isAnonymous: isAnon,
                    createdAt: u.createdAt,
                    lastActiveAt: u.lastActiveAt,
                    dungeonFloor: u.dungeonFloor,
                    unlockedDungeonFloor: u.unlockedDungeonFloor,
                    arenaRating: u.arenaRating,
                    hasArenaDeck: u.hasArenaDeck
                  });
                  const accountType: 'authenticated' | 'anonymous' | 'bot' = isBot ? 'bot' : (isAnon ? 'anonymous' : 'authenticated');

                  const rawUnlocked = Number(u.unlockedDungeonFloor || 0);
                  const rawCurrent = Number(u.dungeonFloor || 0);
                  const avici = Number(u.unlockedAviciTier || 0);
                  const cabinLevel = Number(u.cabinLevel || 0);
                  // 🌀 최고 도달 층수는 unlockedDungeonFloor 기준으로 정밀 집계 (무간도 티어 기본값 1 왜곡 배제)
                  const calculatedFloor = Math.max(1, rawUnlocked, rawCurrent);

                  return {
                    uid: u.uid,
                    nickname: u.nickname || '지휘관',
                    email: u.email || null,
                    isAnonymous: isAnon,
                    isSuspectedBot: isBot,
                    accountType,
                    createdAt: u.createdAt || u.lastActiveAt || 0,
                    lastActiveAt: u.lastActiveAt || 0,
                    lastLoginAt: u.lastActiveAt || 0,
                    lastSavedAt: u.lastActiveAt || 0,
                    dungeonFloor: rawCurrent,
                    unlockedDungeonFloor: calculatedFloor,
                    unlockedAviciTier: avici,
                    cabinLevel,
                    arenaRating: Number(u.arenaRating || 0),
                    arenaRank: Number(u.arenaRank || 0),
                    arenaGateLevel: Number(u.arenaGateLevel || 0),
                    hasArenaDeck: Boolean(u.arenaGateLevel >= 1)
                  };
                })
                .filter(u => u.cabinLevel === undefined || u.cabinLevel > 1)
                .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
            }

            // recent_active_users가 비어있거나 전체 사용자의 50% 미만인 경우 전체 풀 스캔 실행
            if (allUsersList.length === 0 || allUsersList.length < totalUsers * 0.5) {
              return await this.rebuildSystemStats();
            }

            // 3일 이내 재접속 계정 정밀 집계 및 층수 분포 집계
            let activeWithin3Days = 0;
            const floorDistribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0, 11: 0 };
            allUsersList.forEach(u => {
              if (isReconnectedWithin3Days(u)) {
                activeWithin3Days++;
              }
              const bucket = Math.min(11, u.unlockedDungeonFloor);
              floorDistribution[bucket] = (floorDistribution[bucket] || 0) + 1;
            });
            const inactiveOver3Days = Math.max(0, totalUsers - activeWithin3Days);

            // 24시간 및 7일 활성 집계
            let activeWithin24Hours = 0;
            let activeWithin7Days = 0;
            allUsersList.forEach(u => {
              const diff = now - u.lastActiveAt;
              if (u.lastActiveAt > 0 && diff <= ONE_DAY_MS) activeWithin24Hours++;
              if (u.lastActiveAt > 0 && diff <= SEVEN_DAYS_MS) activeWithin7Days++;
            });

            const arenaTiers = {
              grandmaster: Number(statsVal.arenaTiers?.grandmaster || 0),
              master: Number(statsVal.arenaTiers?.master || 0),
              diamond: Number(statsVal.arenaTiers?.diamond || 0),
              platinum: Number(statsVal.arenaTiers?.platinum || 0),
              gold: Number(statsVal.arenaTiers?.gold || 0),
              silver: Number(statsVal.arenaTiers?.silver || 0),
              bronze: Number(statsVal.arenaTiers?.bronze || 0),
              unranked: Number(statsVal.arenaTiers?.unranked || 0)
            };

            const totalArenaParticipants = Number(statsVal.totalArenaParticipants || (
              arenaTiers.grandmaster + arenaTiers.master + arenaTiers.diamond +
              arenaTiers.platinum + arenaTiers.gold + arenaTiers.silver + arenaTiers.bronze
            ));

            console.log('⚡ [fetchMasterUserStatistics] 초경량 서버 카운터 모드로 로드 완료 (전체 유저 명부 포함)');

            return {
              totalUsers,
              authenticatedUsers,
              anonymousUsers,
              botUsers,
              activeWithin3Days,
              inactiveOver3Days,
              activeWithin24Hours,
              activeWithin7Days,
              clearedFloor10: Number(statsVal.clearedFloor10 || 0),
              reachedFloor10: Number(statsVal.reachedFloor10 || 0),
              floorDistribution: statsVal.floorDistribution || floorDistribution,
              arenaTiers,
              totalArenaParticipants,
              recentTopUsers: allUsersList.slice(0, 10),
              allUsers: allUsersList,
              fetchedAt: now,
              dataSource: 'server_counter'
            };
          }
        }
      } catch (counterErr) {
        console.warn('⚠️ [fetchMasterUserStatistics] 서버 카운터 읽기 실패, 풀 스캔으로 전환:', counterErr);
      }
    }

    // 🔄 2. 풀 스캔 & 동기화 (Full Scan & Seeding)
    console.log('🔄 [fetchMasterUserStatistics] 전체 노드 전수 조사 및 서버 카운터 동기화(Seeding) 시작...');
    return await this.rebuildSystemStats();
  }

  /**
   * 🔄 전체 노드 전수 조사 후 system_stats 및 recent_active_users 노드 자동 동기화(Seeding)
   */
  public async rebuildSystemStats(): Promise<MasterUserStatistics> {
    const now = Date.now();
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    const THREE_DAYS_MS = 3 * ONE_DAY_MS;
    const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;

    let rawUsers: Record<string, any> = {};
    let rawArena: Record<string, any> = {};
    let rawCallsigns: Record<string, string> = {};
    let isUsersNodeRestricted = false;

    try {
      const [usersSnap, arenaSnap, callsignsSnap] = await Promise.allSettled([
        get(ref(db, 'users')),
        get(ref(db, 'arena_leaderboard')),
        get(ref(db, 'callsigns'))
      ]);

      if (usersSnap.status === 'fulfilled' && usersSnap.value.exists()) {
        rawUsers = usersSnap.value.val() || {};
      } else if (usersSnap.status === 'rejected') {
        isUsersNodeRestricted = true;
        console.warn('⚠️ [rebuildSystemStats] /users 루트 노드 읽기 권한 거부(Permission Denied). Firebase 콘솔의 database.rules.json에서 "users": { ".read": true } 배포가 필요합니다.');
      }
      if (arenaSnap.status === 'fulfilled' && arenaSnap.value.exists()) {
        rawArena = arenaSnap.value.val() || {};
      }
      if (callsignsSnap.status === 'fulfilled' && callsignsSnap.value.exists()) {
        rawCallsigns = callsignsSnap.value.val() || {};
      }
    } catch (err) {
      console.warn('⚠️ [rebuildSystemStats] 초기 노드 조회 예외:', err);
    }

    const allKnownUids = new Set<string>([
      ...Object.keys(rawUsers),
      ...Object.keys(rawArena),
      ...Object.values(rawCallsigns)
    ]);

    if (Object.keys(rawUsers).length === 0 && allKnownUids.size > 0) {
      const fallbackPromises = Array.from(allKnownUids).map(async (uid) => {
        try {
          const [pSnap, progSnap] = await Promise.allSettled([
            get(child(ref(db), `users/${uid}/profile`)),
            get(child(ref(db), `users/${uid}/progress`))
          ]);
          return {
            uid,
            profile: pSnap.status === 'fulfilled' && pSnap.value.exists() ? pSnap.value.val() : null,
            progress: progSnap.status === 'fulfilled' && progSnap.value.exists() ? progSnap.value.val() : null
          };
        } catch {
          return { uid, profile: null, progress: null };
        }
      });
      const results = await Promise.all(fallbackPromises);
      for (const res of results) {
        if (res.profile || res.progress) {
          rawUsers[res.uid] = { profile: res.profile, progress: res.progress };
        }
      }
    }

    const userSummaries: UserStatsSummary[] = [];
    const combinedUids = new Set<string>([
      ...Object.keys(rawUsers),
      ...Object.keys(rawArena),
      ...Object.values(rawCallsigns)
    ]);

    const uidToCallsign: Record<string, string> = {};
    for (const [nick, ownerUid] of Object.entries(rawCallsigns)) {
      if (ownerUid) uidToCallsign[ownerUid] = nick;
    }

    let authenticatedUsers = 0;
    let anonymousUsers = 0;
    let botUsers = 0;
    let activeWithin24Hours = 0;
    let activeWithin3Days = 0;
    let inactiveOver3Days = 0;
    let activeWithin7Days = 0;
    let reachedFloor10 = 0;
    let clearedFloor10 = 0;
    const floorDistribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0, 11: 0 };

    const arenaTiers = {
      grandmaster: 0,
      master: 0,
      diamond: 0,
      platinum: 0,
      gold: 0,
      silver: 0,
      bronze: 0,
      unranked: 0
    };
    let totalArenaParticipants = 0;

    const seedingRecentUsers: Record<string, any> = {};

    for (const uid of combinedUids) {
      if (!uid || uid === 'guest') continue;

      const userNode = rawUsers[uid] || {};
      const profile = userNode.profile || {};
      const progress = userNode.progress || {};
      const arenaEntry = rawArena[uid] || {};

      // 🏕️ building 내 cabin 의 level 확인: 1 이하인 계정은 통계에서 완전히 제외
      const buildings = progress.buildings || progress.building || {};
      const cabinLevel = Number(buildings.cabin?.level ?? progress.cabinLevel ?? 0);
      if (cabinLevel <= 1) {
        continue;
      }

      const nickname = profile.nickname || arenaEntry.nickname || uidToCallsign[uid] || `지휘관_${uid.slice(0, 5)}`;
      const email = profile.email || null;
      const isAnonymous = profile.isAnonymous ?? (!email && !profile.playGamesPlayerId);

      const createdAt = profile.createdAt || arenaEntry.updatedAt || 0;
      const lastLoginAt = profile.lastLoginAt || 0;
      const lastSavedAt = Math.max(profile.lastSavedAt || 0, progress.lastSavedAt || 0);
      const arenaUpdatedAt = arenaEntry.updatedAt || 0;

      const lastActiveAt = Math.max(lastLoginAt, lastSavedAt, arenaUpdatedAt, createdAt);

      const rawUnlocked = Number(progress.unlockedDungeonFloor || 0);
      const rawCurrent = Number(progress.dungeonFloor || 0);
      const aviciTier = Number(progress.unlockedAviciTier || 0);
      const maxPurified = Array.isArray(progress.purifiedFloors) && progress.purifiedFloors.length > 0
        ? Math.max(...progress.purifiedFloors.map((f: any) => Number(f) || 0))
        : 0;

      // 🌀 최고 도달 층수는 unlockedDungeonFloor 기준으로 정밀 집계 (무간도 티어 기본값 1 왜곡 배제)
      let calculatedFloor = Math.max(1, rawUnlocked, rawCurrent);
      if (maxPurified > 0) {
        calculatedFloor = Math.max(calculatedFloor, maxPurified + 1);
      }

      const gateLevel = arenaEntry.gateLevel ?? (progress.buildings?.arenaGate?.level ?? 0);
      const rating = arenaEntry.rating ?? progress.currentArenaRating ?? 0;
      const rank = arenaEntry.rank ?? progress.currentArenaRank ?? 0;
      const hasArenaDeck = Array.isArray(arenaEntry.defenseDeck) && arenaEntry.defenseDeck.length > 0;

      // 🤖 구글 사전 출시 보고서 / 검수봇 계정 판별
      const isBot = isSuspectedGoogleBot({
        email,
        nickname,
        isAnonymous,
        createdAt,
        lastActiveAt,
        dungeonFloor: rawCurrent,
        unlockedDungeonFloor: calculatedFloor,
        arenaRating: rating,
        hasArenaDeck
      });

      let accountType: 'authenticated' | 'anonymous' | 'bot';
      if (isBot) {
        botUsers++;
        accountType = 'bot';
      } else if (isAnonymous) {
        anonymousUsers++;
        accountType = 'anonymous';
      } else {
        authenticatedUsers++;
        accountType = 'authenticated';
      }

      const timeSinceActive = now - lastActiveAt;
      if (lastActiveAt > 0 && timeSinceActive <= ONE_DAY_MS) {
        activeWithin24Hours++;
      }
      // 🟢 최근 3일 이내 재접속(리텐션 활성) 계정 정밀 판별
      if (isReconnectedWithin3Days({
        createdAt,
        lastActiveAt,
        lastLoginAt,
        lastSavedAt,
        dungeonFloor: rawCurrent,
        unlockedDungeonFloor: calculatedFloor,
        arenaRating: rating,
        isSuspectedBot: isBot,
        accountType
      })) {
        activeWithin3Days++;
      } else {
        inactiveOver3Days++;
      }
      if (lastActiveAt > 0 && timeSinceActive <= SEVEN_DAYS_MS) {
        activeWithin7Days++;
      }

      if (calculatedFloor >= 10) {
        reachedFloor10++;
      }
      if (calculatedFloor >= 11) {
        clearedFloor10++;
      }
      const floorBucket = Math.min(11, calculatedFloor);
      floorDistribution[floorBucket] = (floorDistribution[floorBucket] || 0) + 1;

      const isParticipant = gateLevel >= 1 || arenaEntry.rating !== undefined || (progress.currentArenaRating && progress.currentArenaRating > 0);

      if (isParticipant && rating > 0) {
        totalArenaParticipants++;
        if (rating >= 2500) arenaTiers.grandmaster++;
        else if (rating >= 2200) arenaTiers.master++;
        else if (rating >= 1900) arenaTiers.diamond++;
        else if (rating >= 1600) arenaTiers.platinum++;
        else if (rating >= 1300) arenaTiers.gold++;
        else if (rating >= 1000) arenaTiers.silver++;
        else arenaTiers.bronze++;
      } else {
        arenaTiers.unranked++;
      }

      const summaryObj: UserStatsSummary = {
        uid,
        nickname,
        email,
        isAnonymous,
        isSuspectedBot: isBot,
        accountType,
        createdAt,
        lastActiveAt,
        lastLoginAt,
        lastSavedAt,
        dungeonFloor: rawCurrent,
        unlockedDungeonFloor: calculatedFloor,
        unlockedAviciTier: aviciTier,
        cabinLevel,
        arenaRating: rating,
        arenaRank: rank,
        arenaGateLevel: gateLevel,
        hasArenaDeck
      };

      userSummaries.push(summaryObj);

      seedingRecentUsers[uid] = {
        uid,
        nickname,
        email,
        isAnonymous,
        isSuspectedBot: isBot,
        accountType,
        lastActiveAt,
        dungeonFloor: rawCurrent,
        unlockedDungeonFloor: calculatedFloor,
        unlockedAviciTier: aviciTier,
        cabinLevel,
        arenaRating: rating,
        arenaGateLevel: gateLevel,
        updatedAt: lastActiveAt
      };
    }

    const sortedByActive = [...userSummaries].sort((a, b) => b.lastActiveAt - a.lastActiveAt);
    const recentTopUsers = sortedByActive.slice(0, 10);

    const statsPayload = {
      filterVersion: 'cabin_lv2_plus',
      totalUsers: userSummaries.length,
      authenticatedUsers,
      anonymousUsers,
      botUsers,
      clearedFloor10,
      reachedFloor10,
      floorDistribution,
      arenaTiers,
      totalArenaParticipants,
      lastSyncedAt: now
    };

    // 🚀 서버단 노드에 동기화 저장 (비동기)
    try {
      await update(ref(db, 'system_stats'), statsPayload);
      if (Object.keys(seedingRecentUsers).length > 0) {
        // 기존 cabinLevel <= 1 인 계정을 완전히 제거하기 위해 set으로 덮어씀
        await set(ref(db, 'recent_active_users'), seedingRecentUsers);
      }
      console.log('✅ [rebuildSystemStats] system_stats 및 recent_active_users 동기화 완료! (오두막 Lv.2+ 필터 및 무간도 왜곡 배제)');
    } catch (saveErr) {
      console.warn('⚠️ [rebuildSystemStats] 서버 카운터 노드 저장 경고:', saveErr);
    }

    return {
      totalUsers: userSummaries.length,
      authenticatedUsers,
      anonymousUsers,
      botUsers,
      activeWithin3Days,
      inactiveOver3Days,
      activeWithin24Hours,
      activeWithin7Days,
      clearedFloor10,
      reachedFloor10,
      floorDistribution,
      arenaTiers,
      totalArenaParticipants,
      recentTopUsers,
      allUsers: sortedByActive,
      fetchedAt: now,
      dataSource: 'full_scan_synced',
      isUsersNodeRestricted,
      filterVersion: 'cabin_lv2_plus'
    };
  }
}

/**
 * 🟢 최근 3일 이내 재접속(리텐션 활성) 계정 감지 헬퍼
 * - 단순 단발성 크롤러/봇이나 1회성 설치 후 이탈한 계정을 배제
 * - 가입 후 일정 시간(10분 이상) 경과 후 재방문했거나, 2층 이상 진행/아레나 참여 기록이 있는 실제 복귀 유저
 */
export function isReconnectedWithin3Days(user: {
  createdAt?: number;
  lastActiveAt?: number;
  lastLoginAt?: number;
  lastSavedAt?: number;
  dungeonFloor?: number;
  unlockedDungeonFloor?: number;
  arenaRating?: number;
  isSuspectedBot?: boolean;
  accountType?: string;
}): boolean {
  if (user.isSuspectedBot || user.accountType === 'bot') return false;
  const now = Date.now();
  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
  const lastActive = user.lastActiveAt || 0;
  if (lastActive <= 0 || (now - lastActive > THREE_DAYS_MS)) return false;

  const created = user.createdAt || 0;
  // 생성 시점 정보가 없거나 3일 이전에 생성된 계정인데 최근 3일 이내 활동했다면 확정적 재접속
  if (!created || (now - created > THREE_DAYS_MS)) return true;

  // 3일 이내에 신규 가입한 계정인 경우:
  // 가입 시점과 마지막 활동/로그인/세이브 시점 간격이 10분 이상이거나,
  // 던전 2층 이상 진행 또는 아레나 참여 등 실질적인 재방문 플레이가 확인되는 경우 재접속으로 판별
  const activeSpan = lastActive - created;
  const floor = Math.max(user.dungeonFloor || 1, user.unlockedDungeonFloor || 1);
  const rating = user.arenaRating || 0;

  return activeSpan >= 10 * 60 * 1000 || floor >= 2 || rating > 0;
}

/**
 * 🤖 구글 사전 출시 보고서 크롤러 / 검수봇 계정 감지 헬퍼
 * - Google Play 검수봇 이메일/닉네임 명시적 패턴
 * - 단발성 크롤러 행동 패턴 (가입 1시간 이상 경과, 체류 3분 미만, 1층 미진행, 아레나 미참여)
 */
export function isSuspectedGoogleBot(user: {
  email?: string | null;
  nickname?: string;
  isAnonymous?: boolean;
  createdAt?: number;
  lastActiveAt?: number;
  dungeonFloor?: number;
  unlockedDungeonFloor?: number;
  arenaRating?: number;
  hasArenaDeck?: boolean;
}): boolean {
  const email = (user.email || '').toLowerCase();
  const nick = (user.nickname || '').toLowerCase();

  // 1. 명시적 구글/테스트랩/크롤러 이메일 또는 닉네임
  if (
    email.includes('google.com') ||
    email.includes('testlab') ||
    email.includes('cloudtest') ||
    email.includes('firebase') ||
    email.includes('crawler') ||
    email.includes('app-test') ||
    email.includes('googleplay')
  ) {
    return true;
  }

  if (
    nick.includes('testlab') ||
    nick.includes('crawler') ||
    nick.includes('bot_') ||
    nick.includes('google_test') ||
    nick.includes('robo_')
  ) {
    return true;
  }

  // 2. 단발성 로보(Robo) 크롤러 특성 분석
  const cTime = user.createdAt || 0;
  const aTime = user.lastActiveAt || 0;
  const durationMs = Math.abs(aTime - cTime);
  const floor = Math.max(user.dungeonFloor || 1, user.unlockedDungeonFloor || 1);
  const rating = user.arenaRating || 0;
  const hasDeck = Boolean(user.hasArenaDeck);

  // 생성된 지 1시간 이상 경과했는데, 총 체류 시간이 3분(180,000ms) 미만이고 1층에 머물러 있으며 아레나도 없는 단발성 계정
  if (cTime > 0 && aTime > 0 && durationMs < 180000 && floor <= 1 && rating === 0 && !hasDeck) {
    const ageMs = Date.now() - cTime;
    if (ageMs > 3600000) {
      return true;
    }
  }

  return false;
}

export interface UserStatsSummary {
  uid: string;
  nickname: string;
  email: string | null;
  isAnonymous: boolean;
  isSuspectedBot?: boolean;
  accountType: 'authenticated' | 'anonymous' | 'bot';
  createdAt: number;
  lastActiveAt: number;
  lastLoginAt: number;
  lastSavedAt: number;
  dungeonFloor: number;
  unlockedDungeonFloor: number;
  unlockedAviciTier: number;
  cabinLevel?: number;
  arenaRating: number;
  arenaRank: number;
  arenaGateLevel: number;
  hasArenaDeck: boolean;
}

export interface MasterUserStatistics {
  totalUsers: number;
  authenticatedUsers: number;
  anonymousUsers: number;
  botUsers: number;
  activeWithin3Days: number;
  inactiveOver3Days: number;
  activeWithin24Hours: number;
  activeWithin7Days: number;
  clearedFloor10: number;
  reachedFloor10: number;
  floorDistribution?: Record<number, number>;
  arenaTiers: {
    grandmaster: number;
    master: number;
    diamond: number;
    platinum: number;
    gold: number;
    silver: number;
    bronze: number;
    unranked: number;
  };
  totalArenaParticipants: number;
  recentTopUsers: UserStatsSummary[];
  allUsers: UserStatsSummary[];
  fetchedAt: number;
  dataSource?: 'server_counter' | 'full_scan_synced';
  isUsersNodeRestricted?: boolean;
  filterVersion?: string;
}

export interface WorldBossNemesisData {
  currentBossHp: number;
  maxBossHp: number;
  parts: {
    head: { id: 'head'; name: string; position: 'front'; currentHp: number; maxHp: number; isDefeated: boolean };
    body: { id: 'body'; name: string; position: 'mid'; currentHp: number; maxHp: number; isDefeated: boolean };
    tail: { id: 'tail'; name: string; position: 'back'; currentHp: number; maxHp: number; isDefeated: boolean };
  };
  phase: number;
  cycleStartTime: number;
  lastPlunderCheckTime: number;
  windowStartHp: number;
  isDefeated: boolean;
  defeatedTime?: number;
  updatedAt: number;
  lastAttackerNickname?: string;
  totalDamageDealt?: number;
}
