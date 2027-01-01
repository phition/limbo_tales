export interface PatchNoteBullet {
  title?: string;
  desc: string;
}

export interface PatchNoteCategory {
  icon: string;
  title: string;
  color: string;
  bullets: PatchNoteBullet[];
}

export interface PatchNoteRelease {
  version: string;
  title: string;
  badge: string;
  isLatest?: boolean;
  categories: PatchNoteCategory[];
}

export const PATCH_NOTES_DATA: Record<'ko' | 'en' | 'ja', PatchNoteRelease[]> = {
  ko: [
    {
      version: 'v1.1.7',
      title: 'V.1.1.7 정식 업데이트 패치노트',
      badge: 'v1.1.7',
      isLatest: true,
      categories: [
        {
          icon: '🗼',
          title: '전술 타워 연구 강화 · 계통 마스터리(Lv.10/Lv.15) & 교차 시너지 4종',
          color: '#ffd54f',
          bullets: [
            {
              title: '전술 타워 9종 연구 효과 10%~30% 상향',
              desc: '공격·방어·보조 계통의 각 단계별 연구 수치를 10%~30% 상향 조정해 영지 방어전 및 타워 육성 체감을 크게 높였습니다.'
            },
            {
              title: '계통별 Lv.10 / Lv.15 마스터리 6종 & 교차 연구 시너지 4종 도입',
              desc: '공격(3턴 2연타·DoT 방깎/피증), 방어(비상 프로토콜·포탑 보호막), 보조(피버 재밍·5R 광역 MP 소실 및 쿨타임 지연) 마스터리와 열충격·면역 붕괴·에테르 역류·방주 삼위일체 시너지를 전투 및 연구실 UI에 반영했습니다.'
            }
          ]
        },
        {
          icon: '⚙️',
          title: '능동형 포탑 작전모드 커스터마이징 & 48전술 8대 타입 실전 차별화',
          color: '#80deea',
          bullets: [
            {
              title: '좌/우측 포탑 작전모드 6종 설정 & AI 행동 분기',
              desc: '방어 거점 설정에서 좌측 포탑(집중 포격·감속 역장·균형) 및 우측 포탑(보호막 수복·성역 치유·요새 수호) 모드를 자유롭게 지정하고 실전 포탑 AI와 12종 봇 아키타입에 연동했습니다.'
            },
            {
              title: '48종 공성·수성 전술(8대 tacticalType) 고유 전투 메커니즘 적용',
              desc: '돌파·포격·EMP·폭딜·유지·성벽 수리·포탑 부스트·가시 반격 등 8가지 전술 타입별로 방어 관통, 연쇄 포격, 쿨타임 지연, 가속 버스트, 정화/회복, 가시 반사 효과가 차별 발동합니다.'
            }
          ]
        },
        {
          icon: '🛡️',
          title: '성벽 코어 모듈 5종 커스터마이징 & 정찰 위상 스캔',
          color: '#69f0ae',
          bullets: [
            {
              title: '1슬롯 성벽 코어 모듈 5종 Lv.1~Lv.3 제작·강화·무료 교체',
              desc: '가시 반사·에테르 과충전·위상 은폐·나노 수복 매트릭스·과부하 노바 모듈을 제작하고 강화해 성벽에 장착할 수 있습니다.'
            },
            {
              title: '위상 은폐막 정찰 위장 & 5,000G 위상 스캔 해제',
              desc: '위상 은폐막이 장착된 적 영지는 정찰 창에서 수치가 위장 표시되며, 5,000G 위상 스캔으로 세부 구성을 즉시 해독할 수 있습니다.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.6',
      title: 'V.1.1.6 정식 업데이트 패치노트',
      badge: 'v1.1.6',
      categories: [
        {
          icon: '📋',
          title: '미등장 시설 최초 진입 참모(일레인) 조언 시스템 도입',
          color: '#ffd54f',
          bullets: [
            {
              title: '13종 성채 & 차원 시설 최초 방문 맞춤형 브리핑',
              desc: '초반 튜토리얼 이후, 아직 안내받지 않았던 시설(성화·병기창·병참고·병동·연금 공방·블랙 마켓·성채 묘지·백과 도감·영혼의 제단·차원 게이트·아레나·네메시스·영지 침공)에 처음 진입할 때 수석 오퍼레이터 일레인이 핵심 기능과 운용 전술을 안내합니다.'
            },
            {
              title: '로컬·클라우드 연동 1회 표시 보장 & 한·영·일 다국어 지원',
              desc: '각 시설의 조언 확인 여부는 세이브 데이터에 영구 기록되어 재방문 시 방해하지 않으며, 3개 국어 번역이 완벽 적용되었습니다.'
            }
          ]
        },
        {
          icon: '⚔️',
          title: '3차 전직 초월 궁극기 & 스킬 연계 정밀 고도화',
          color: '#80deea',
          bullets: [
            {
              title: '빅뱅 크로노스 & 차원참 스킬 태그·콤보·VFX 개선',
              desc: '크로노 아콘의 [빅뱅 크로노스] 마법 태그 및 시공 폭발 연출 매핑과 쿨다운 단축 패시브 계승을 보완하고, 보이드 스트라이더의 [차원참] 환영 참격 연출 및 [공허 섬광보] 회피 버프를 정밀 동기화했습니다.'
            },
            {
              title: '발할라 워로드 & 오메가 데드아이 고유 버프 반영',
              desc: '[불멸의 진격] 시전자 손실 체력 비례 공격력 추가 폭증 및 [영점 사격 은신] 치명 공격력 증폭 효과를 완벽히 연동했습니다.'
            }
          ]
        },
        {
          icon: '🛡️',
          title: '던전 전투 중 백그라운드 전환 4중 상태 보존 강화',
          color: '#69f0ae',
          bullets: [
            {
              title: '백그라운드 진입 즉시 전투 스냅샷 강제 동기화 & 안전 철수',
              desc: '전투 도중 앱이 백그라운드로 밀릴 때 실시간 전투 상태를 즉시 영구 저장하며, 10분 초과 장기 이탈 시에도 전리품을 보존한 채 성채로 안전 철수하도록 보호망을 구축했습니다.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.5',
      title: 'V.1.1.5 정식 업데이트 패치노트',
      badge: 'v1.1.5',
      categories: [
        {
          icon: '🖥️',
          title: '구글 플레이 on PC(Google on PC) 와이드 환경 최적화',
          color: '#80deea',
          bullets: [
            {
              title: 'PC 환경 감지 & 가로 모드 및 창 크기 자유 조절 지원',
              desc: '구글 플레이 게임즈 on PC(HPE) 가상화 환경 및 대형 화면을 실시간 감지하여, 기존의 세로 고정 제약을 해제하고 가로 모드 및 자유로운 윈도우 창 크기 조절을 완벽 지원합니다.'
            },
            {
              title: '1280px 표준 가로 폭 반응형 레이아웃 도입',
              desc: 'PC 대형 모니터 및 윈도우 창에서 가로 1280px를 표준 레이아웃으로 적용하고, 해상도에 따라 1024px부터 1440px(QHD/4K)까지 지능적으로 적응하여 와이드 화면에서도 쾌적한 시야와 조작감을 제공합니다.'
            },
            {
              title: '모바일 세로 풀스크린 무결성 보장',
              desc: '일반 모바일 스마트폰에서는 기존과 동일하게 100% 꽉 찬 세로 화면으로 구동되어 플랫폼별 최적의 경험을 보장합니다.'
            }
          ]
        },
        {
          icon: '⚔️',
          title: '차원 영지 침공전 & 네메시스 레이드 전투 고도화',
          color: '#ffd54f',
          bullets: [
            {
              title: '영지 침공 상대 방어 부대 영웅 포트레이트 시각화',
              desc: '영지 침공전의 상대 수비 부대 미리보기에서 마물 이모지 대신 영웅의 고유 일러스트 포트레이트가 표시되도록 시각 인터페이스를 개선했습니다.'
            },
            {
              title: '성벽 배치 유닛 턴 수복 & 힐 피버 배지 획득',
              desc: '성벽에 배치된 유닛이 자신의 턴에 공격력의 25%만큼 성벽 내구도를 수복하며, 해당 행위가 치유(Heal)로 판정되어 피버 배지를 획득하도록 프로세스를 강화했습니다.'
            },
            {
              title: '네메시스 월드 보스 상태이상 저항력 & 피버 밸런스 조정',
              desc: '네메시스 월드 보스의 상태이상 저항력을 90%로 고정하고 지속 피해(DoT) 틱을 10%로 제한하였으며, 피버 발동 시 오퍼레이터의 궁극기 효과가 온전히 적용되도록 전투 엔진을 최적화했습니다.'
            }
          ]
        },
        {
          icon: '⚖️',
          title: '영지 경제 확장 & 시스템 안정성 강화',
          color: '#69f0ae',
          bullets: [
            {
              title: '기본 골드 보유량 30만G 및 [상업 네트워크] 50만G 확장',
              desc: '방주 기본 골드 최대 적재량을 300,000G로 상향하고, 황혼의 암시장 Lv.5 달성 시 상업 네트워크 인프라 시너지 효과를 통해 최대 500,000G까지 대폭 확장됩니다.'
            },
            {
              title: '전리품 선별 모달 간소화 (정리 완료 통합)',
              desc: '배낭 공간 확보 모달에서 기능이 중복되던 [남은 전리품 모두 포기] 버튼을 정리하고, [정리 완료] 버튼으로 일원화하여 조작 편의성을 높였습니다.'
            },
            {
              title: '마도서 드랍 런타임 참조 오류 수정',
              desc: '마물 토벌 보상 정산 시 대표 비기 마도서 아이템 생성 과정에서 발생하던 참조 오류(finalPower)를 수정하여 원정 안정성을 확보했습니다.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.4',
      title: 'V.1.1.4 정식 업데이트 패치노트',
      badge: 'v1.1.4',
      isLatest: false,
      categories: [
        {
          icon: '🏰',
          title: '방주 성채 & 영지 인터페이스 시각 혁신',
          color: '#80deea',
          bullets: [
            {
              title: '방주 성채 중앙 광장 배경 & 글래스모피즘 UI 도입',
              desc: '방주 성채 진입 허브에 고품격 다크 판타지 고딕 지하 광장 배경 일러스트를 전면 적용하고, 시설 진입 카드의 투명도를 미려하게 조정하여 웅장한 대성당과 열차, 군중의 배경이 은은하게 투과되는 프리미엄 글래스모피즘 인터페이스를 구축했습니다.'
            },
            {
              title: '미해금 시설 접근 제어 & 직관적 잠금 비주얼',
              desc: '아직 건설 또는 해금되지 않은 영지 시설에 자물쇠 아이콘 및 딤(Dim) 반투명 처리, 해금 안내 툴팁을 적용하여 불필요한 터치 오작동을 방지하고 명확한 개발 목표를 제시합니다.'
            },
            {
              title: '반응형 하단 내비게이션 타이포그래피',
              desc: '모바일 및 좁은 화면 폭 환경에서 영지 하단 3대 내비게이션 버튼의 폰트 크기가 화면 비율에 맞춰 자연스럽게 축소되며, 극소형 화면에서는 부가 설명 텍스트를 자동으로 숨겨 텍스트가 버튼 밖으로 벗어나거나 겹치는 현상을 원천 차단했습니다.'
            }
          ]
        },
        {
          icon: '⚔️',
          title: '차원 전장 & 편성 인터페이스 정밀화',
          color: '#ffd54f',
          bullets: [
            {
              title: '차원 게이트 허브 & 영지 침공전 4인 정예 편성 일원화',
              desc: '차원 게이트 허브의 편성 현황과 영지 침공전 수비대 편성 슬롯에서 실제 배치된 4인의 정예 용병이 오차 없이 정확하게 표시되도록 일원화했습니다.'
            },
            {
              title: '리더 / 오퍼레이터 전용 금빛 프레임 & 아우라 연출',
              desc: '차원 게이트 허브 및 영지 수비대 편성에서 원정대를 이끄는 리더(오퍼레이터) 슬롯에 화려하고 품격 있는 금빛 프레임(Gold Frame)과 은은한 황금빛 아우라를 부여하여 지휘관 식별성을 극대화했습니다.'
            }
          ]
        },
        {
          icon: '🎬',
          title: '뷰포트 시네마틱 & 편의성 시스템 최적화',
          color: '#ff7043',
          bullets: [
            {
              title: '성화 점화 10초 고화질 시네마틱 루프 & 무봉제 크로스오버',
              desc: '방주 영지 성화 점화 시 재생되는 뷰포트 영상을 10초 분량의 웅장한 신규 시네마틱으로 업그레이드하고, 2.4초 듀얼 플레이어 무봉제 크로스페이드(Seamless Crossfade) 편집점을 최적화하여 영구적이고 매끄러운 다크 판타지 분위기를 선사합니다.'
            },
            {
              title: '오프라인 방치 보상 팝업 최소 조건(1시간) 설정',
              desc: '짧은 재접속 시에도 수시로 노출되던 방치 정산 모달을 1시간(60분) 이상 미접속 시에만 등장하도록 최적화하여 불필요한 UI 팝업 피로도를 제거하고 쾌적한 플레이 동선을 확보했습니다.'
            }
          ]
        },
        {
          icon: '✨',
          title: '전 장비 공용 에픽 특수 접미사 인챈트',
          color: '#69f0ae',
          bullets: [
            {
              title: '전 장비 공용 에픽 등급 특수 접미사 인챈트 6종 도입',
              desc: '[흡혈](피해의 10% 흡혈), [집중](마나 소모 10% 감소), [관통](방어력 추가 관통 20%), [저항](상태이상 저항 +10%), [재생](매 턴 최대 체력 5% 회복), [무자비](치명타 확률 +10%) 특수 접미사 체계를 도입했습니다.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.3',
      title: 'V.1.1.3 정식 업데이트 패치노트',
      badge: 'v1.1.3',
      categories: [
        {
          icon: '🍖',
          title: '보급품 체계 개편 & 던전 보급 드랍 도입',
          color: '#ffd54f',
          bullets: [
            {
              title: "영지 자원 '식량'과 채비 보급품 '던전 식량' 완전 분리",
              desc: '탐험 중 획득하는 영지 식량 자원(resource, 최대 스택 30)과 채비실/야영 전용 보급품(supply, 최대 스택 3)을 분리하여, 던전 귀환 시 획득한 식량 자원이 방주 창고로 안전하게 영구 귀속됩니다.'
            },
            {
              title: '심연 내 비상 식량 드랍',
              desc: '마물 토벌 및 보물 상자/고대 석관 탐색 시 일정 확률로 긴급 야영에 쓰일 [던전 식량]을 노획할 수 있습니다.'
            },
            {
              title: '6층 이상 특수 보급 [던전 도시락] 드랍 해금',
              desc: '심연 6계층 이상 구역에서 마물 및 상자 개방 시 상위 보급품 [던전 도시락]이 드랍됩니다. (야영 시 HP/MP 45% 회복 및 마물 기습 위험 50% 억제, 보스 처치 시 100% 확정 지급)'
            }
          ]
        },
        {
          icon: '🏰',
          title: '영지 침공전(Invasion) 엔진 & 밸런스 정밀화',
          color: '#ff7043',
          bullets: [
            {
              title: 'PvE 던전 공식 일원화 & 10층 DR(K=500) 적용',
              desc: '비정상적인 전타 크리티컬 현상을 수정하고 정밀 치명타 확률·회피율 및 심연 10층 기준 피해 감소율(DR)을 적용하여 긴장감 있는 수성 전투로 완성했습니다.'
            },
            {
              title: '전투 배속 전환 지원 (1x / 1.5x / 2x)',
              desc: '영지 침공전 진행 속도를 1배속, 1.5배속, 2배속으로 자유롭게 스위칭할 수 있습니다.'
            },
            {
              title: '침공전 전용 실시간 반응형 VFX',
              desc: '아군 방어 진형과 적 침공군의 실제 위치를 추적하여 타격 이펙트가 정밀하게 투사됩니다.'
            }
          ]
        },
        {
          icon: '✨',
          title: '반응형 전투 연출 & 사운드 최적화',
          color: '#80deea',
          bullets: [
            {
              title: '화면 크기별 최적 비율 레이아웃',
              desc: '큰 화면 및 태블릿 환경에서 던전 탐험 및 네메시스(Nemesis) 토벌 시 상단 일러스트와 전투 로그의 비율을 최적화하고, 하단 패널 여백과 반응형 높이를 조절했습니다.'
            },
            {
              title: '전투 VFX 타겟 DOM 자동 추적',
              desc: '마물 슬롯 및 아군 위치를 DOM 실좌표 기반으로 추적하여 어떤 해상도에서도 스킬 이펙트가 정확한 위치에 적중합니다.'
            },
            {
              title: '차원 아레나 SFX 및 BGM 사운드 강화',
              desc: '아레나 및 주요 전투 모드에서 사운드 효과음과 배경음악의 밸런스를 개선하여 타격감을 강화했습니다.'
            }
          ]
        },
        {
          icon: '⚙️',
          title: '마스터 데이터 스튜디오 클라우드 배포 강화',
          color: '#69f0ae',
          bullets: [
            {
              title: '차원 칙령(Arena Edict) 실시간 배포',
              desc: '데이터 스튜디오에서 편집한 아레나 칙령의 저장 및 Firebase 클라우드 실시간 배포가 원활하게 동기화되도록 수정했습니다.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.2',
      title: 'V.1.1.2 업데이트 내역',
      badge: 'v1.1.2',
      categories: [
        {
          icon: '🧭',
          title: '탐험 & 이벤트 시스템 대폭 개편',
          color: '#ffd54f',
          bullets: [
            {
              title: "층별 고유 이벤트 '가속' 실제 전투 연동",
              desc: '9층 도플갱어(프리즘 방직사 일러스트 및 플레이어 원정대 복제본 결투), 6층 참회실 흡혈 귀족, 8층 고문실 간수 등 7종의 가속 선택지가 실제 전투로 연결되며, 승리 시 확정 보상을 획득합니다.'
            },
            {
              title: '비상 탈출(닻 부재) 추격전 메커니즘',
              desc: '균열의 닻 없이 시도하는 비상 탈출 실패 시 마물 추격대와의 사투가 벌어지며, 승리 또는 도주 성공 시 성채로 안전하게 귀환합니다.'
            },
            {
              title: '이전 지휘관 조우 이벤트 (PvP / 교류)',
              desc: '최근 1시간 내 던전을 방문한 타 지휘관의 잔영과 조우하여 정보 교류(행운 가호) 또는 기습 습격(경험치 2배 비동기 PvP 대결)을 펼칠 수 있습니다.'
            }
          ]
        },
        {
          icon: '⚔️',
          title: '전투 메커니즘 & 밸런스 정밀 조정',
          color: '#ff7043',
          bullets: [
            {
              title: '치명타 피해 계산식 개편',
              desc: '행운(Luck) 스탯의 치명타 피해 배율 보정을 제외하여 행운은 발생 확률과 회피에 집중되고, 피해 배율은 고유 장비 및 스킬에 온전히 비례하도록 조정되었습니다.'
            },
            {
              title: '적 차징(집중 공격) 스마트 알고리즘',
              desc: '마물이 3마리 이상 생존해 있을 때만 차징을 시도하며, 차징 공격 발동 시 100% 확정 치명타로 적중합니다.'
            }
          ]
        },
        {
          icon: '🏆',
          title: '차원 아레나 & 멀티플레이 기능 강화',
          color: '#80deea',
          bullets: [
            {
              title: '7단계 등급별 랭크 아이콘 & 에셋 스튜디오 연동',
              desc: '브론즈부터 그랜드마스터까지 7단계 고유 아이콘이 실시간 반영되며, 커스텀 에셋 스튜디오에서 자유롭게 커스텀할 수 있습니다.'
            },
            {
              title: "데이터 스튜디오 '차원 칙령' 실시간 배포",
              desc: '차원 칙령 규칙이 Firebase 클라우드를 통해 웹과 모바일에 즉시 동기화됩니다.'
            },
            {
              title: '명예 암시장 투사 무구 도감 등록',
              desc: '암시장 결투 장비 시리즈를 심연의 백과 컬렉션에 세트로 등록할 수 있습니다.'
            }
          ]
        },
        {
          icon: '✨',
          title: 'UI / UX 테마 & 시스템 안정화',
          color: '#69f0ae',
          bullets: [
            {
              title: '다크 판타지 골드 & 차콜 테마 리뉴얼',
              desc: '고채도 청록 톤을 배제하고 깊이 있는 저채도 골드와 차콜 블랙 테마로 전면 개편되었습니다.'
            },
            {
              title: '차원 메세지 티커 [D.M] 간소화 표기',
              desc: '영지 하단 내비게이션 상단 티커 뱃지를 모든 언어에서 컴팩트하게 [D.M]으로 통일했습니다.'
            },
            {
              title: '의무실 영웅 초상화 렌더링',
              desc: '입원실 침상 및 모달에 이모지 대신 영웅의 실제 포트레이트가 표시됩니다.'
            },
            {
              title: '다국어 및 레이아웃 안정화',
              desc: '런타임 캐시 참조 에러 해결, 텍스트 자동 축소/줄바꿈으로 UI 깨짐 현상을 완벽 방지했습니다.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.0.1',
      title: 'V.1.0.1 업데이트 내역',
      badge: 'v1.0.1',
      categories: [
        {
          icon: '⚔️',
          title: '차원 아레나 (Dimensional Arena) 룰 및 결투 메커니즘 정밀 개편',
          color: '#ffd54f',
          bullets: [
            {
              title: '3v3+1 차원 결투단 정규화',
              desc: '선발 3인(전열·중열·후열)과 전술 오퍼레이터 리더 1인 체제로 정식 개편되어, 리더의 상시 [영령의 가호] 및 피버 초월 궁극기 투사가 결투의 핵심 승부처가 됩니다.'
            },
            {
              title: '홀덤 블러핑 시스템 (2인 공개 + 1인 히든 실루엣)',
              desc: '상대의 3번 슬롯 히든 영웅과 노림수 족보를 예측하고 카운터 덱을 맞추는 고도의 심리전이 도입되었습니다.'
            },
            {
              title: '주간 차원율 가위바위보 상성 순환 (돌파 > 변칙 > 수호 > 돌파)',
              desc: '주간 차원율 상성 우위 시 +1단계 판정 계급 보너스를 획득하며, 5종 배지 [스트레이트] 조커는 상성을 초월해 절대 승리합니다.'
            },
            {
              title: '노페어 배지 가중치 총점제 & 피버 3선승 압승 룰',
              desc: '전술 파동 격돌 시 8대 배지 개별 가중치 총점으로 승패를 가르며, 피버 쇼다운 3승 선착 시 상대 잔여 체력과 무관하게 즉시 압승합니다.'
            }
          ]
        },
        {
          icon: '👾',
          title: '시공의 침식자 네메시스 & 차원 영지 침공전 수정 및 밸런스 고도화',
          color: '#ff416c',
          bullets: [
            {
              title: '네메시스 3부위 독립 타겟팅 공략',
              desc: '총 1,250만 HP 월드 보스의 3개 부위(머리, 몸통, 꼬리) 고유 패턴 및 절멸기 저지 시스템이 정밀 동기화되었습니다.'
            },
            {
              title: '6시간 주기 요격 목표치 & 수요일 자정(00:00) 정기 완전 초기화',
              desc: '6시간당 1/24 요격 컷을 통한 영지 자원 약탈 방어선 및 주간 정기 초기화 사이클이 백과사전과 인게임에 완벽히 정립되었습니다.'
            },
            {
              title: '차원 영지 침공전 7라운드 거점 공방전',
              desc: '성벽과 좌/우 방어 포탑, 4대 핵심 자원 최대 30% 약탈 & 8시간 보호막 메커니즘이 확립되었습니다.'
            }
          ]
        },
        {
          icon: '🌐',
          title: '방주 백과사전 전면 검증 & 다국어(EN/JA) 번역 품질 개선',
          color: '#80deea',
          bullets: [
            {
              title: '실제 게임 데이터와 100% 동기화',
              desc: '심연 생체 정제소 건설 비용, 전열 피격 가중치 및 스킬 보호막 진형 보너스, 무기 6종 고유 특성, 몬스터 구조체 팩션 등이 실제 구현에 맞게 수정되었습니다.'
            },
            {
              title: '다국어 번역 전수 보강',
              desc: '백과사전 공략, 무기 특성, 3v3+1 아레나 룰, 12대 피버 족보, 네메시스 레이드 등 핵심 전문 용어가 영어와 일본어로 정교하게 번역되었습니다.'
            }
          ]
        },
        {
          icon: '✨',
          title: '편의성(UX) & 시인성 혁신 업데이트',
          color: '#69f0ae',
          bullets: [
            {
              title: '원정대 편성 [스마트 일괄 장착]',
              desc: '각 클래스별 역할 핵심 스탯에 가중치를 두고 보유한 미장착 최상급 무구·방어구·장신구를 한 번의 탭으로 자동 장착하는 기능이 도입되었습니다.'
            },
            {
              title: '직관적인 거점 알림 뱃지 시스템',
              desc: '의뢰소 보상 수량 레드 뱃지, 병영 전직 가능 골드 뱃지, 미정화 저주 장비 수량 레드 뱃지가 실시간 연동됩니다.'
            }
          ]
        }
      ]
    },
    {
      version: 'v0.9.9-rc10',
      title: 'V.0.9.9-rc10 업데이트 내역',
      badge: 'v0.9.9-rc10',
      categories: [
        {
          icon: '⚔️',
          title: '차원 아레나 (Dimensional Arena) 전면 개편 & 정규 시즌 고도화',
          color: '#c8aa6e',
          bullets: [
            {
              title: '실시간 SPD 턴 큐 & 피버콜 족보 대결',
              desc: '행동 속도 기반 자동 연계 전투 및 모멘텀 배지 5개 선제 완성 시 발동하는 12대 전술 족보 상성 배틀이 펼쳐집니다.'
            },
            {
              title: "사경(Death's Door) 3턴 유예 & 서포터 전술 원호",
              desc: '치명상을 입은 영웅은 3턴간 사경 유예 상태에 머물며 아군 힐러의 구원이나 서포터(40% 확률)의 원호 치유로 전선 복귀가 가능합니다.'
            },
            {
              title: '명예 암시장 & 투사의 인장 교환',
              desc: '승리 및 연승 보너스로 획득한 투사의 인장을 통해 최고 등급 무구 보급함과 특화 장비로 교환할 수 있습니다.'
            }
          ]
        },
        {
          icon: '👾',
          title: '주간 월드 레이드 『차원 네메시스』 전면 개편',
          color: '#ff416c',
          bullets: [
            {
              title: '3개 독립 부위 공략 & 30,000 차징 브레이크',
              desc: '머리·몸통·꼬리의 고유 패턴에 맞서 절멸기 차징 시 요구치를 신속히 집중 타격해 파쇄하면 1턴간 그로기 상태로 무력화할 수 있습니다.'
            },
            {
              title: '용병 고유 스킬셋 & 궁극기 커맨드 패널',
              desc: 'PVE 탐험에서 육성한 영웅들의 고유 스킬과 화려한 VFX, 상태이상 연계 콤보 폭발을 네메시스 전장에서도 그대로 전술 지휘할 수 있습니다.'
            }
          ]
        },
        {
          icon: '🌌',
          title: '심연 11층 무간도(Avici) 레벨 스케일링 전면 개편',
          color: '#b388ff',
          bullets: [
            {
              desc: '최심층 무간도 던전의 난이도 곡선이 개선되어 11층 시작 몬스터가 Lv.50부터 시작하며, 최심부 최종 진 보스가 Lv.600까지 매끄럽게 레벨 스케일링되도록 밸런스를 조정했습니다.'
            }
          ]
        }
      ]
    }
  ],
  en: [
    {
      version: 'v1.1.7',
      title: 'V.1.1.7 Official Update Patch Notes',
      badge: 'v1.1.7',
      isLatest: true,
      categories: [
        {
          icon: '🗼',
          title: 'Tactical Tower Buffs, Branch Masteries (Lv.10/Lv.15) & 4 Cross Synergies',
          color: '#ffd54f',
          bullets: [
            {
              title: '10%–30% Scaling Buffs Across All 9 Tactical Tower Tech Nodes',
              desc: 'Boosted per-level effects across Attack, Defense, and Utility tower branches by 10% to 30% for stronger fortress scaling.'
            },
            {
              title: '6 Branch Masteries & 4 Cross-Tech Synergies Integrated Into Combat',
              desc: 'Added Lv.10/Lv.15 masteries (3-turn double volley, DoT DEF shred/amp, emergency protocol, synced turret shields, fever jamming, R5 AoE MP drain & CD delay) plus Thermal Shock, Immune Collapse, Ether Reflux, and Ark Trinity synergies.'
            }
          ]
        },
        {
          icon: '⚙️',
          title: 'Active Turret Operation Modes & 48 Tactics (8 Types) Differentiation',
          color: '#80deea',
          bullets: [
            {
              title: 'Configurable Left/Right Turret Modes (6 Presets)',
              desc: 'Customize Left Turret (Focus Bombard, Slow Field, Balanced) and Right Turret (Barrier Regen, Sanctuary Heal, Fortress Guard) in Defense Settings, fully wired into turret combat AI and 12 bot archetypes.'
            },
            {
              title: 'Distinct Combat Effects for All 8 Tactical Types Across 48 Tactics',
              desc: 'Differentiated breach, bombard, EMP, burst, sustain, barrier_repair, turret_boost, and counter tactics in both player siege fever and enemy defense fever.'
            }
          ]
        },
        {
          icon: '🛡️',
          title: 'Barrier Core Module Customization (5 Modules) & Phase Scan',
          color: '#69f0ae',
          bullets: [
            {
              title: 'Craft, Upgrade (Lv.1–Lv.3) & Free-Swap 5 Barrier Core Modules',
              desc: 'Added Thorn Reflect (with -10% DEF tradeoff), Aether Overcharge, Phase Cloak, Nano Matrix, and Overload Nova modules to the Barrier slot.'
            },
            {
              title: 'Scout Masking & 5,000G Phase Scan Countermeasure',
              desc: 'Targets equipped with Phase Cloak mask fortress details as Lv.? / ??? in Scouting until revealed via a 5,000G Phase Scan.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.6',
      title: 'V.1.1.6 Official Update Patch Notes',
      badge: 'v1.1.6',
      categories: [
        {
          icon: '📋',
          title: 'First-Visit Facility Advisor Briefings (Chief Operator Elaine)',
          color: '#ffd54f',
          bullets: [
            {
              title: 'Tailored Tactical Briefings Across 13 Citadel & Dimensional Facilities',
              desc: 'After completing the onboarding tutorial, entering unvisited facilities (Bonfire, Armory, Central Logistics, Ward, Alchemy Workshop, Black Market, Cemetery, Codex, Sanctuary, Anchor Gate, Arena, Nemesis, and Territory Invasion) for the first time triggers Chief Operator Elaine\'s tactical briefing.'
            },
            {
              title: 'Cloud-Synced One-Time Tracking & Full KO/EN/JA Localization',
              desc: 'Viewed briefings are saved across local and cloud progress so they never repeat intrusively, with complete multilingual support.'
            }
          ]
        },
        {
          icon: '⚔️',
          title: 'Tier 3 Transcendence Ultimates & Skill Combo Refinements',
          color: '#80deea',
          bullets: [
            {
              title: 'Big Bang Chronos & Void Slash Tag, Combo & VFX Upgrades',
              desc: 'Enhanced Chrono Archon\'s [Big Bang Chronos] magic tag, arcane nova VFX, and cooldown reduction passive inheritance, alongside Void Strider\'s [Void Slash] phantom slash VFX and [Void Phantom Flicker] evasion buff.'
            },
            {
              title: 'Valhalla Warlord & Omega Deadeye Signature Buffs',
              desc: 'Synchronized [Immortal Vanguard] missing-HP bonus ATK scaling and [Zeroing Stealth] bonus critical ATK amplification.'
            }
          ]
        },
        {
          icon: '🛡️',
          title: '4-Layer Battle State Persistence & Safe Background Recovery',
          color: '#69f0ae',
          bullets: [
            {
              title: 'Instant Background Snapshot Sync & Safe Emergency Retreat',
              desc: 'Immediately saves live combat snapshots upon app backgrounding and replaces harsh 10-minute background wipeouts with safe loot-preserving citadel retreats.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.5',
      title: 'V.1.1.5 Official Update Patch Notes',
      badge: 'v1.1.5',
      categories: [
        {
          icon: '🖥️',
          title: 'Google Play on PC Widescreen & 1280px Responsive Layout',
          color: '#80deea',
          bullets: [
            {
              title: 'PC Environment Detection & Landscape Window Resizing',
              desc: 'Added runtime detection for Google Play Games on PC (HPE), unlocking portrait-only restrictions and enabling landscape mode with full window resizing support.'
            },
            {
              title: '1280px Standard Responsive Layout',
              desc: 'Established a 1280px standard layout for PC windows and desktop monitors, intelligently scaling from 1024px to 1440px on QHD/4K displays for a premium widescreen experience.'
            },
            {
              title: 'Mobile Portrait Integrity',
              desc: 'Maintains the native 100% full-screen vertical layout on mobile devices without any compromises.'
            }
          ]
        },
        {
          icon: '⚔️',
          title: 'Dimensional Invasion & Nemesis Raid Enhancements',
          color: '#ffd54f',
          bullets: [
            {
              title: 'Invasion Defender Hero Portraits',
              desc: 'Enhanced the invasion defense squad preview to display unique hero portraits instead of monster emojis.'
            },
            {
              title: 'Rampart Unit Repair & Heal Fever Badge',
              desc: 'Units stationed on the ramparts now repair the wall by 25% of their ATK on their turn, qualifying as a heal to generate Fever Badges.'
            },
            {
              title: 'Nemesis Resistance & Fever Ultimate Tuning',
              desc: 'Fixed Nemesis status resistance to 90%, capped dot tick damage to 10%, and tuned Fever ultimate mechanics to deliver full operator potency without unexpected extra scaling.'
            }
          ]
        },
        {
          icon: '⚖️',
          title: 'Territory Economy & Stability Improvements',
          color: '#69f0ae',
          bullets: [
            {
              title: 'Gold Capacity Expansion (300k Base / 500k Synergy)',
              desc: 'Increased base gold capacity to 300,000G, expanding up to 500,000G with the Twilight Black Market Lv.5 Commercial Network synergy.'
            },
            {
              title: 'Streamlined Loot Selection Modal',
              desc: 'Consolidated redundant abandon actions into the complete button for cleaner and faster bag space clearing.'
            },
            {
              title: 'Skill Book Drop Exception Fix',
              desc: 'Fixed a runtime reference error (finalPower) during monster signature grimoire drops.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.4',
      title: 'V.1.1.4 Official Update Patch Notes',
      badge: 'v1.1.4',
      isLatest: false,
      categories: [
        {
          icon: '🏰',
          title: 'Territory & Citadel Visual Interface Overhaul',
          color: '#80deea',
          bullets: [
            {
              title: 'Ark Citadel Central Plaza Background & Glassmorphism UI',
              desc: 'Introduced a high-fidelity dark fantasy gothic underground plaza illustration to the Ark Citadel entrance hub, paired with polished card transparency for a sophisticated glassmorphism interface revealing majestic cathedrals, trains, and lively crowds.'
            },
            {
              title: 'Locked Facility Visual & Access Control',
              desc: 'Applied padlock icons, dim overlays, and requirement tooltips to unbuilt or locked facilities, preventing accidental misclicks and providing clear infrastructure progression goals.'
            },
            {
              title: 'Responsive Territory Navigation Typography',
              desc: 'Implemented responsive font scaling on the 3 primary bottom territory navigation buttons; secondary descriptions automatically hide on compact mobile viewports to prevent text overflow or overlap.'
            }
          ]
        },
        {
          icon: '⚔️',
          title: 'Dimensional Battlefield & Squad Interface',
          color: '#ffd54f',
          bullets: [
            {
              title: 'Standardized 4-Hero Elite Squad Displays',
              desc: 'Unified squad rendering across the Dimensional Gate Hub and Invasion Garrison to accurately reflect the 4 deployed elite mercenaries without discrepancies.'
            },
            {
              title: 'Gold Leader Frame & Golden Aura Visuals',
              desc: 'Adorned the squad Leader (Operator) slot with a luxurious gilded frame and golden radiance across Gate Hub and Invasion rosters, dramatically enhancing commander identification.'
            }
          ]
        },
        {
          icon: '🎬',
          title: 'Viewport Cinematic & QoL Optimization',
          color: '#ff7043',
          bullets: [
            {
              title: '10s Bonfire Viewport Loop & Seamless Crossover',
              desc: 'Upgraded the Ark Citadel bonfire viewport to an awe-inspiring 10-second high-definition cinematic with an optimized 2.4-second dual-player crossfade crossover, delivering an uninterrupted dark fantasy ambiance.'
            },
            {
              title: '30-Minute Minimum Offline Settlement Trigger',
              desc: 'Optimized offline reward settlements to trigger accurately after at least 30 minutes of absence, eliminating popup fatigue upon frequent reconnections while ensuring accurate time accounting.'
            }
          ]
        },
        {
          icon: '✨',
          title: 'Universal Epic Suffix Enchants',
          color: '#69f0ae',
          bullets: [
            {
              title: '6 Universal Epic Suffix Enchants',
              desc: 'Introduced 6 universal epic suffix enchants for all gear: [Vampirism] (10% Lifesteal), [Focus] (-10% MP Cost), [Piercing] (+20% Armor Pierce), [Resistance] (+10% Status Resist), [Regeneration] (Heal 5% Max HP/turn), and [Merciless] (+10% Crit Chance).'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.3',
      title: 'V.1.1.3 Official Update Patch Notes',
      badge: 'v1.1.3',
      categories: [
        {
          icon: '🍖',
          title: 'Provisions Overhaul & Dungeon Supply Drops',
          color: '#ffd54f',
          bullets: [
            {
              title: "Complete Separation of Citadel 'Food' & Expedition 'Dungeon Food'",
              desc: "Citadel food resources (inventory cap 30) obtained during exploration and camping-only supplies (supply cap 3) are now fully separated. Food resources earned upon dungeon return permanently store into citadel warehouses safely."
            },
            {
              title: 'Emergency Food Drops in the Abyss',
              desc: 'Defeating monsters and searching treasure chests/ancient sarcophagi now have a chance to yield emergency [Dungeon Food] for camping.'
            },
            {
              title: 'Special Supply [Dungeon Lunchbox] Drops on Floor 6+',
              desc: 'In Abyss Floor 6 and above, opening chests or defeating monsters drops high-grade [Dungeon Lunchbox] (recovers 45% HP/MP at camp and reduces monster ambush risk by 50%; guaranteed 100% drop on boss kill).'
            }
          ]
        },
        {
          icon: '🏰',
          title: 'Territory Invasion Engine & Balance Refinement',
          color: '#ff7043',
          bullets: [
            {
              title: 'Unified PvE Formulas & 10F Damage Reduction (K=500)',
              desc: 'Fixed unintended all-critical strike anomalies. Applied precise critical hit/evasion formulas and Abyss 10F standard Damage Reduction (DR) for thrilling defense battles.'
            },
            {
              title: 'Battle Speed Switching (1x / 1.5x / 2x)',
              desc: 'Toggle Territory Invasion battle speed dynamically between 1x, 1.5x, and 2x speeds.'
            },
            {
              title: 'Real-Time Responsive Invasion VFX',
              desc: 'Skill attack effects now dynamically project onto exact coordinates of ally defensive ranks and enemy invaders.'
            }
          ]
        },
        {
          icon: '✨',
          title: 'Responsive Battle Presentation & Sound Polish',
          color: '#80deea',
          bullets: [
            {
              title: 'Optimal Ratio Layout across Screen Sizes',
              desc: 'Optimized illustration-to-log ratios and expedition panel buffer headroom on larger screens and tablets for dungeon exploration and Nemesis raids.'
            },
            {
              title: 'Target DOM Auto-Tracking for Combat VFX',
              desc: 'Tracks enemy slots and ally coordinates directly from DOM bounding rectangles, ensuring pinpoint skill effect accuracy on any resolution.'
            },
            {
              title: 'Dimensional Arena SFX & BGM Balance',
              desc: 'Tuned sound effects and background music levels in Arena and high-intensity battle modes for punchy combat feel.'
            }
          ]
        },
        {
          icon: '⚙️',
          title: 'Master Data Studio Cloud Distribution',
          color: '#69f0ae',
          bullets: [
            {
              title: 'Real-Time Arena Edict Synchronization',
              desc: 'Arena Edicts configured in Data Studio now save and deploy in real time across web and mobile platforms via Firebase Cloud.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.2',
      title: 'V.1.1.2 Update History',
      badge: 'v1.1.2',
      categories: [
        {
          icon: '🧭',
          title: 'Exploration & Encounter Event Overhaul',
          color: '#ffd54f',
          bullets: [
            {
              title: "Floor Unique 'Accelerate' Event Linked to Combat",
              desc: 'Accelerated event choices such as 9F Doppelganger duel, 6F Confessional Vampire Noble, and 8F Torture Chamber Jailer now trigger real battles with guaranteed victory rewards.'
            },
            {
              title: 'Emergency Escape (No Rift Anchor) Pursuit Mechanic',
              desc: 'Failing an emergency escape without a Rift Anchor initiates a desperate ambush battle against monster pursuers; survive or flee to safely return.'
            },
            {
              title: 'Previous Commander Encounter (PvP / Exchange)',
              desc: 'Encounter echoes of other commanders who ventured into the abyss recently to exchange intelligence (Fortune Blessing) or ambush them (2x EXP asynchronous PvP).'
            }
          ]
        },
        {
          icon: '⚔️',
          title: 'Combat Mechanics & Balance Tuning',
          color: '#ff7043',
          bullets: [
            {
              title: 'Critical Damage Formula Overhaul',
              desc: 'Removed Luck modifier from critical damage multiplier so Luck focuses purely on Crit Rate and Evasion, letting damage scale directly with gear and skills.'
            },
            {
              title: 'Smart Enemy Charging Algorithm',
              desc: 'Monsters only initiate charging attacks when 3 or more monsters are alive, and unleashing a charge attack guarantees a 100% Critical Hit.'
            }
          ]
        },
        {
          icon: '🏆',
          title: 'Dimensional Arena & Multiplayer Enhancements',
          color: '#80deea',
          bullets: [
            {
              title: '7-Tier Rank Icons & Asset Studio Integration',
              desc: 'Distinct icons from Bronze to Grandmaster reflect in real-time and can be fully customized in Custom Asset Studio.'
            },
            {
              title: "Real-Time Arena Edict Cloud Deployment",
              desc: 'Arena Edicts deploy instantly across web and mobile via Firebase Realtime Database.'
            },
            {
              title: 'Honor Black Market Gladiator Gear Codex Registration',
              desc: 'Gladiator series equipment can now be registered as complete sets in the Abyssal Codex.'
            }
          ]
        },
        {
          icon: '✨',
          title: 'UI / UX Theme & System Stability',
          color: '#69f0ae',
          bullets: [
            {
              title: 'Dark Fantasy Gold & Charcoal Theme Renewal',
              desc: 'Replaced high-saturation cyan accents with a sophisticated dark gold and charcoal aesthetic.'
            },
            {
              title: 'Compact Dimension Message Ticker [D.M]',
              desc: 'Unified the citadel navigation ticker badge cleanly to [D.M] across all supported languages.'
            },
            {
              title: 'Infirmary Hero Portrait Rendering',
              desc: 'Displays actual hero portraits on infirmary beds and modal cards instead of placeholders.'
            },
            {
              title: 'Multilingual & Layout Stabilization',
              desc: 'Fixed runtime cache references and added auto-wrapping/shrinking to prevent UI clipping in English and Japanese.'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.0.1',
      title: 'V.1.0.1 Update History',
      badge: 'v1.0.1',
      categories: [
        {
          icon: '⚔️',
          title: 'Dimensional Arena Rules & Duel Overhaul',
          color: '#ffd54f',
          bullets: [
            {
              title: '3v3+1 Dimensional Battle Squad Standard',
              desc: 'Revamped into 3 starting frontline/midline/backline heroes plus 1 Tactical Operator Leader whose Ancestral Blessing and Fever Transcendence Ultimates turn the tide.'
            },
            {
              title: 'Holdem Bluffing (2 Revealed + 1 Hidden Silhouette)',
              desc: 'Introduced deep mind games by concealing the 3rd slot hero and tactic intentions to counter opponent lineups.'
            },
            {
              title: 'Weekly Dimensional Law Rock-Paper-Scissors Affinity',
              desc: 'Breakthrough > Anomaly > Guardian > Breakthrough cycle grants +1 tier advantage, while 5-badge Straight Jokers win regardless of affinity.'
            },
            {
              title: 'No-Pair Badge Weight Scoring & Fever 3-Win Overwhelm',
              desc: 'Tactic clashes resolve via weighted badge scores (Assist 35, Counter 30, Crit 25, Break 20), and taking 3 Fever Showdown wins claims immediate victory.'
            }
          ]
        },
        {
          icon: '👾',
          title: 'Nemesis Raid & Territory Invasion Balance',
          color: '#ff416c',
          bullets: [
            {
              title: '3-Part Independent Target Strategy for Nemesis',
              desc: 'Synchronized unique attack patterns and wipe-skill interrupts across Head (4M), Body (5M), and Tail (3.5M) of the 12.5M HP world boss.'
            },
            {
              title: '6-Hour Target Intercepts & Wednesday Reset (00:00)',
              desc: 'Established 6-hour 1/24 intercept thresholds to prevent territory pillaging, fully reset every Wednesday.'
            },
            {
              title: 'Territory Invasion 7-Round Fortress Battle',
              desc: 'Established defensive walls, defense turrets, 30% resource plunder, 8-hour shields, and hero affinity siege tactics.'
            }
          ]
        },
        {
          icon: '🌐',
          title: 'Encyclopedia Verification & Multilingual (EN/JA) Polish',
          color: '#80deea',
          bullets: [
            {
              title: '100% Synchronization with Live Data',
              desc: 'Accurately updated refinery costs, frontline targeting weights, weapon traits, monster construct factions, and job promotions.'
            },
            {
              title: 'Comprehensive Translation Coverage',
              desc: 'Accurately translated 175+ core terms across encyclopedia lore, weapon traits, 3v3+1 rules, and 12 Fever synergies into English and Japanese.'
            }
          ]
        }
      ]
    },
    {
      version: 'v0.9.9-rc10',
      title: 'V.0.9.9-rc10 Update History',
      badge: 'v0.9.9-rc10',
      categories: [
        {
          icon: '⚔️',
          title: 'Dimensional Arena Revamp & Regular Season',
          color: '#c8aa6e',
          bullets: [
            {
              title: 'Real-Time Turn Queue & Fever Call Clashes',
              desc: 'Automated chain battles governed by action speed and 12 tactical Fever synergies unlocked by collecting 5 momentum badges.'
            },
            {
              title: "Death's Door 3-Turn Grace & Supporter Assist",
              desc: "Mortally wounded heroes enter a 3-turn Death's Door grace period with chances for clutch healer or supporter rescues."
            },
            {
              title: "Gladiator's Token & Honor Black Market",
              desc: 'Exchange victory tokens earned in ranked arena for top-tier supply boxes and specialized gear.'
            }
          ]
        },
        {
          icon: '👾',
          title: 'Weekly World Raid: Dimensional Nemesis',
          color: '#ff416c',
          bullets: [
            {
              title: '3 Independent Parts & 30,000 Charge Break',
              desc: 'Concentrate burst attacks on charging parts to stagger the boss into a 1-turn groggy state.'
            },
            {
              title: 'Hero Skills & Ultimate Command Panel',
              desc: 'Command trained hero skills, VFX, and status effect combos directly in Nemesis raids.'
            }
          ]
        },
        {
          icon: '🌌',
          title: 'Abyss 11F Avici Level Scaling Overhaul',
          color: '#b388ff',
          bullets: [
            {
              desc: 'Smoothed infinite scaling difficulty from Lv.50 starting monsters up to Lv.600 deep abyss bosses.'
            }
          ]
        }
      ]
    }
  ],
  ja: [
    {
      version: 'v1.1.7',
      title: 'V.1.1.7 正式アップデート パッチノート',
      badge: 'v1.1.7',
      isLatest: true,
      categories: [
        {
          icon: '🗼',
          title: '戦術タワー研究強化・系統マスタリー(Lv.10/Lv.15)＆交差シナジー4種導入',
          color: '#ffd54f',
          bullets: [
            {
              title: '戦術タワー9種の研究効果を10%〜30%上方修正',
              desc: '攻撃・防御・補助系統における各研究段階の効果を10%〜30%引き上げ、防衛拠点の育成体感を強化しました。'
            },
            {
              title: '系統別Lv.10/Lv.15マスタリー6種＆交差シナジー4種を実装',
              desc: '攻撃(3T毎2連撃・DoT防御減少/被ダメ増加)、防御(緊急プロトコル・砲塔シールド)、補助(フィーバージャミング・5R全体MP減少＆CT延長)および熱衝撃・免疫崩壊・エーテル逆流・方舟三位一体を実装しました。'
            }
          ]
        },
        {
          icon: '⚙️',
          title: '能動型砲塔作戦モード＆48戦術(8タイプ)の実戦差別化',
          color: '#80deea',
          bullets: [
            {
              title: '左右砲塔の作戦モード6種カスタマイズ＆AI行動分岐',
              desc: '防衛設定で左砲塔(集中砲撃・減速力場・均衡運用)と右砲塔(障壁修復・聖域治癒・要塞守護)を選択でき、戦闘AIと12種ボット構成へ反映しました。'
            },
            {
              title: '48種の攻城・守城戦術(8大tacticalType)固有メカニズム反映',
              desc: '突破・砲撃・EMP・爆裂・維持・障壁修復・砲塔ブースト・棘反撃の各系統ごとに専用戦闘効果が発動するよう差別化しました。'
            }
          ]
        },
        {
          icon: '🛡️',
          title: '障壁コアモジュール5種カスタマイズ＆偵察位相スキャン',
          color: '#69f0ae',
          bullets: [
            {
              title: '1スロット障壁コアモジュール5種(Lv.1〜Lv.3)製作・強化・無料換装',
              desc: '棘反射・エーテル過充電・位相隠蔽・ナノ修復マトリックス・過負荷ノヴァを製作・強化して防壁スロットに装着できます。'
            },
            {
              title: '位相隠蔽膜の偵察偽装＆5,000G位相スキャン解除',
              desc: '位相隠蔽膜を装着した領地は偵察画面でLv.?/???と表示され、5,000Gの位相スキャンで詳細を解読できます。'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.6',
      title: 'V.1.1.6 正式アップデート パッチノート',
      badge: 'v1.1.6',
      categories: [
        {
          icon: '📋',
          title: '未訪問施設への初回進入時・参謀(エレイン)助言システム導入',
          color: '#ffd54f',
          bullets: [
            {
              title: '全13種の城塞＆次元施設における初回カスタムブリーフィング',
              desc: '序盤チュートリアル完了後、未案内の各施設(聖火・兵器廠・兵站庫・病棟・錬金工房・ブラックマーケット・墓地・百科図鑑・魂の祭壇・次元ゲート・アリーナ・ネメシス・領地侵攻)へ初めて入った際、首席オペレーターのエレインが機能と運用戦術を案内します。'
            },
            {
              title: 'クラウド連動の1回表示保証＆日・韓・英3言語完全対応',
              desc: '確認済みの施設助言はローカルおよびクラウドセーブに記録され重複表示されず、3言語ローカライズに完全対応しました。'
            }
          ]
        },
        {
          icon: '⚔️',
          title: '3次転職・超越究極技＆スキル連携の精密高度化',
          color: '#80deea',
          bullets: [
            {
              title: 'ビッグバン・クロノス＆次元斬のタグ・コンボ・VFX改善',
              desc: 'クロノアーコンの【ビッグバン・クロノス】魔法タグ・秘術爆発演出とCT短縮パッシブ継承を補完し、ヴォイドストライダーの【次元斬】幻影斬撃演出および【虚空閃光歩】回避バフを同期しました。'
            },
            {
              title: 'ヴァルハラ・ウォーロード＆オメガ・デッドアイ固有バフ反映',
              desc: '【不滅の進撃】損失HP比例の追加攻撃力増幅および【零点射撃隠密】致命攻撃力増幅効果を完全連動しました。'
            }
          ]
        },
        {
          icon: '🛡️',
          title: 'ダンジョン戦闘中のバックグラウンド4重状態保存強化',
          color: '#69f0ae',
          bullets: [
            {
              title: 'バックグラウンド移行時の即時戦闘保存＆緊急安全撤退',
              desc: '戦闘中にアプリがバックグラウンドへ移行した瞬間に戦闘状態を即時保存し、10分超過離脱時も全滅ではなく戦利品を保持して城塞へ安全撤退するよう改善しました。'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.5',
      title: 'V.1.1.5 正式アップデート パッチノート',
      badge: 'v1.1.5',
      categories: [
        {
          icon: '🖥️',
          title: 'Google Play on PC ワイド画面 & 1280px レスポンシブ最適化',
          color: '#80deea',
          bullets: [
            {
              title: 'PC環境検知 & 横画面・自由リサイズ対応',
              desc: 'Google Play Games on PC (HPE) 環境を自動検知し、縦固定制限を解除して横画面モードおよび自由なウィンドウリサイズに完全対応しました。'
            },
            {
              title: '1280px 基準レスポンシブレイアウト導入',
              desc: 'PCの大画面向けに横幅1280pxを標準レイアウトとし、解像度に合わせて1024pxから1440px（QHD/4K）まで自然に適応するワイドインターフェースを導入しました。'
            },
            {
              title: 'モバイル縦画面の完全性維持',
              desc: 'スマートフォンのモバイル環境では従来通り100%全画面の縦レイアウトを維持します。'
            }
          ]
        },
        {
          icon: '⚔️',
          title: '次元領地侵攻戦 & ネメシスレイド戦闘高度化',
          color: '#ffd54f',
          bullets: [
            {
              title: '侵攻戦守備部隊の英雄ポートレート表示',
              desc: '領地侵攻戦の相手防衛部隊プレビューにてモンスター絵文字の代わりに英雄ポートレートを表示するよう改善しました。'
            },
            {
              title: '城壁配置ユニットのターン修復 & 回復フィーバーバッジ',
              desc: '城壁に配置されたユニットがターン進行時に攻撃力の25%分城壁を修復し、回復アクションとしてフィーバーバッジを獲得するよう実装しました。'
            },
            {
              title: 'ネメシスの状態異常耐性 & フィーバー究極技調整',
              desc: 'ネメシスの状態異常耐性を90%固定、DoTダメージを10%制限とし、フィーバー発動時にオペレーターの究極技効果が十全に発揮されるよう最適化しました。'
            }
          ]
        },
        {
          icon: '⚖️',
          title: '領地経済拡張 & システム安定化',
          color: '#69f0ae',
          bullets: [
            {
              title: 'ゴールド保有上限拡張 (基本30万G / 商業ネットワーク50万G)',
              desc: '基本ゴールド積載量を300,000Gに上方修正し、トワイライト・ブラックマーケットLv.5達成で最大500,000Gまで拡張可能になりました。'
            },
            {
              title: '戦利品選別モーダルの簡素化 (整理完了に統合)',
              desc: 'バッグ整理モーダルで重複していた「残りの戦利品をすべて破棄」ボタンを「整理完了」に一本化しました。'
            },
            {
              title: '魔導書ドロップ時の参照エラー修正',
              desc: '戦闘精算時の代表魔導書ドロップ処理における参照エラー(finalPower)を修正し、遠征の安定性を向上させました。'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.4',
      title: 'V.1.1.4 正式アップデート パッチノート',
      badge: 'v1.1.4',
      isLatest: false,
      categories: [
        {
          icon: '🏰',
          title: '方舟城塞 & 領地インターフェース視覚革新',
          color: '#80deea',
          bullets: [
            {
              title: '方舟城塞中央広場背景 & グラスモフィズムUI導入',
              desc: '方舟城塞の進入ハブに高品位なダークファンタジー・ゴシック地下広場のイラストを全面適用し、各施設カードの透明度を洗練されたグラスモフィズムUIに調整して、雄大な大聖堂と列車、群衆の背景が美しく透けて見える演出を構築しました。'
            },
            {
              title: '未開放施設アクセス制御 & 直感的な施錠ビジュアル',
              desc: '未建設・未開放の領地施設に南京錠アイコン、半透明ディム効果、開放条件ガイドツールチップを適用し、誤操作を防止するとともに明確なインフラ開発目標を提示します。'
            },
            {
              title: 'レスポンシブ領地下部ナビゲーションタイポグラフィ',
              desc: 'モバイル端末や狭小画面に合わせて領地下部3大ナビゲーションボタンのフォントサイズを動的に縮小し、超小型ビューポートでは付加説明テキストを自動で非表示にしてテキストの枠外はみ出しや重なりを根本から防止しました。'
            }
          ]
        },
        {
          icon: '⚔️',
          title: '次元戦場 & 編成インターフェース精密化',
          color: '#ffd54f',
          bullets: [
            {
              title: '次元ゲートハブ & 領地侵攻戦 4名精鋭編成一元化',
              desc: '次元ゲートハブの編成現況および領地侵攻戦の守備隊スロットにおいて、実際に配置された4名の精鋭傭兵が狂いなく正確に表示されるよう一元化しました。'
            },
            {
              title: 'リーダー / オペレーター専用 黄金フレーム & オーラ演出',
              desc: '次元ゲートハブおよび領地守備隊編成において、遠征隊を率いるリーダー（オペレーター）スロットに華麗な黄金フレームと金色のオーラエフェクトを適用し、指揮官の識別性を大幅に向上させました。'
            }
          ]
        },
        {
          icon: '🎬',
          title: 'ビューポートシネマティック & 利便性システム最適化',
          color: '#ff7043',
          bullets: [
            {
              title: '聖火点火 10秒高画質シネマティックループ & シームレスクロスオーバー',
              desc: '方舟領地の聖火点火時に再生されるビューポート映像を10秒尺の壮大な新規シネマティックへ刷新し、2.4秒デュアルプレイヤー・シームレスクロスフェードの編集点を最適化して、途切れのないダークファンタジーの臨場感を提供します。'
            },
            {
              title: '放置清算モーダル最小条件（1時間）設定',
              desc: '短時間の再接続時に頻繁に表示されていた放置清算モーダルを、1時間（60分）以上の未接続時のみ出現するよう最適化し、不要なUIポップアップ疲労を解消しました。'
            }
          ]
        },
        {
          icon: '✨',
          title: '全装備共通エピック接尾辞エンチャント',
          color: '#69f0ae',
          bullets: [
            {
              title: '全装備共通エピック等級特殊接尾辞エンチャント6種導入',
              desc: '【吸血】（与ダメの10%HP吸収）、【集中】（マナ消費10%減少）、【貫通】（防御力追加貫通20%）、【抵抗】（状態異常耐性+10%）、【再生】（毎ターン最大HP5%回復）、【無慈悲】（クリティカル率+10%）の特殊接尾辞体系を導入しました。'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.3',
      title: 'V.1.1.3 正式アップデート パッチノート',
      badge: 'v1.1.3',
      categories: [
        {
          icon: '🍖',
          title: '補給品体系の再編 & ダンジョン補給ドロップ導入',
          color: '#ffd54f',
          bullets: [
            {
              title: "領地資源「食糧」と準備補給品「ダンジョン食糧」の完全分離",
              desc: '探索中に獲得する領地食糧資源（resource、最大スタック30）と野営専用補給品（supply、最大スタック3）を分離し、ダンジョン帰還時に獲得した食糧が方舟倉庫へ安全に永久帰属されます。'
            },
            {
              title: '深淵内の緊急食糧ドロップ',
              desc: '魔物討伐や宝箱・古代石棺の探索時に一定確率で緊急野営用「ダンジョン食糧」を鹵獲できます。'
            },
            {
              title: '6層以上の特殊補給「ダンジョン弁当」ドロップ解禁',
              desc: '深淵6層以上の区画で上位補給品「ダンジョン弁当」がドロップします（野営時HP/MP 45%回復＆奇襲リスク50%抑制、ボス撃破時は100%確定支給）。'
            }
          ]
        },
        {
          icon: '🏰',
          title: '領地侵攻戦(Invasion)エンジン & バランス精密化',
          color: '#ff7043',
          bullets: [
            {
              title: 'PvEダンジョン公式の一元化 & 10層DR(K=500)適用',
              desc: '不自然な全段クリティカル現象を修正し、精密な会心率・回避率および深淵10層基準の被ダメージ軽減率(DR)を適用して緊張感ある防衛戦に仕上げました。'
            },
            {
              title: '戦闘倍速切り替え対応 (1x / 1.5x / 2x)',
              desc: '領地侵攻戦の進行速度を1倍速、1.5倍速、2倍速へ自由にスイッチできます。'
            },
            {
              title: '侵攻戦専用リアルタイム反応型VFX',
              desc: '味方防衛陣形と敵侵攻軍の実座標を追跡し、打撃エフェクトが精密に投射されます。'
            }
          ]
        },
        {
          icon: '✨',
          title: 'レスポンシブ戦闘演出 & サウンド最適化',
          color: '#80deea',
          bullets: [
            {
              title: '画面サイズ別最適比率レイアウト',
              desc: '大画面およびタブレット環境でダンジョン探索やネメシス討伐時の上部イラストと戦闘ログの比率を最適化し、下部パネルの余白と高さを調整しました。'
            },
            {
              title: '戦闘VFXターゲットDOM自動追跡',
              desc: '魔物スロットと味方位置をDOM実座標ベースで追跡し、あらゆる解像度で正確な位置にスキルエフェクトが命中します。'
            },
            {
              title: '次元アリーナSFX & BGMサウンド強化',
              desc: 'アリーナおよび主要戦闘モードの打撃効果音とBGMバランスを改善しました。'
            }
          ]
        },
        {
          icon: '⚙️',
          title: 'マスターデータスタジオ クラウド配信強化',
          color: '#69f0ae',
          bullets: [
            {
              title: '次元勅令(Arena Edict)のリアルタイム配信',
              desc: 'データスタジオで編集したアリーナ勅令の保存およびFirebaseクラウドリアルタイム配信が円滑に同期されるよう修正しました。'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.1.2',
      title: 'V.1.1.2 アップデート履歴',
      badge: 'v1.1.2',
      categories: [
        {
          icon: '🧭',
          title: '探索 & イベントシステムの大幅刷新',
          color: '#ffd54f',
          bullets: [
            {
              title: "階層固有イベント「加速」の実戦闘連動",
              desc: '9層ドッペルゲンガー、6層懺悔室の吸血貴族、8層拷問室の看守など7種の加速選択肢が実際の戦闘へ繋がり、勝利時に確定報酬を獲得します。'
            },
            {
              title: '緊急脱出（錨なし）追撃戦メカニズム',
              desc: '裂け目の錨なしで試みる緊急脱出に失敗した場合、魔物追撃隊との死闘が発生し、勝利または逃走成功で城塞へ安全に帰還します。'
            },
            {
              title: '先代指揮官との遭遇イベント (PvP / 交流)',
              desc: '直近1時間以内にダンジョンを訪れた他指揮官の残影と遭遇し、情報交流（幸運の加護）または奇襲（経験値2倍非同期PvP）を選択できます。'
            }
          ]
        },
        {
          icon: '⚔️',
          title: '戦闘メカニズム & バランス精密調整',
          color: '#ff7043',
          bullets: [
            {
              title: '会心ダメージ計算式の改定',
              desc: '幸運(Luck)ステータスによる会心倍率補正を除外し、幸運は発生率と回避に特化させ、会心倍率は装備やスキルに直接比例するよう調整しました。'
            },
            {
              title: '敵チャージ（集中攻撃）スマートAI',
              desc: '魔物が3体以上生存している時のみチャージを試み、チャージ攻撃発動時は100%確定会心の一撃となります。'
            }
          ]
        },
        {
          icon: '🏆',
          title: '次元アリーナ & マルチプレイ機能強化',
          color: '#80deea',
          bullets: [
            {
              title: '7段階ランク別アイコン & アセットスタジオ連動',
              desc: 'ブロンズからグランドマスターまでの固有アイコンがリアルタイムに反映され、カスタムアセットスタジオでカスタマイズ可能です。'
            },
            {
              title: "データスタジオ「次元勅令」リアルタイム配信",
              desc: '次元勅令ルールがFirebaseクラウドを通じてウェブおよびモバイルに即座に同期されます。'
            },
            {
              title: '名誉闇市 闘士武具の図鑑登録',
              desc: '闇市決闘装備シリーズを深淵の図鑑コレクションにセットとして登録できます。'
            }
          ]
        },
        {
          icon: '✨',
          title: 'UI / UXテーマ & システム安定化',
          color: '#69f0ae',
          bullets: [
            {
              title: 'ダークファンタジー ゴールド＆チャコール テーマ刷新',
              desc: '高彩度シアンを排し、深みのある低彩度ゴールドとチャコールブラックテーマへ全面改修しました。'
            },
            {
              title: '次元メッセージティッカー [D.M] 簡素表記',
              desc: '領地下部ナビ上部のティッカーバッジを全言語でコンパクトに [D.M] に統一しました。'
            },
            {
              title: '医務室の英雄肖像画レンダリング',
              desc: '入院室ベッドおよびモーダルに絵文字の代わりに実際の英雄ポートレートが表示されます。'
            },
            {
              title: '多言語およびレイアウト安定化',
              desc: '実行時キャッシュ参照エラーの解消、テキスト自動縮小・改行処理によりUI崩れを防止しました。'
            }
          ]
        }
      ]
    },
    {
      version: 'v1.0.1',
      title: 'V.1.0.1 アップデート履歴',
      badge: 'v1.0.1',
      categories: [
        {
          icon: '⚔️',
          title: '次元アリーナ ルール & 決闘メカニズム精密改定',
          color: '#ffd54f',
          bullets: [
            {
              title: '3v3+1 次元決闘団の正規化',
              desc: '先発3名（前列・中列・後列）と戦術オペレーターリーダー1名体制に改編され、リーダーの常時加護とフィーバー超越究極技が決闘の勝敗を握ります。'
            },
            {
              title: 'テキサスホールデム風ブラフシステム (2名公開 + 1名隠匿)',
              desc: '相手の3番スロットの隠匿英雄と狙い目を予測してカウンターデッキを組む高度な心理戦が導入されました。'
            },
            {
              title: '週間次元率じゃんけん相性循環 (突破 > 変則 > 守護 > 突破)',
              desc: '相性優位時に判定ランク+1ボーナスを獲得し、5種バッジ［ストレート］ジョーカーは相性を超越して完全勝利します。'
            },
            {
              title: 'ノーペア個別重み付け総点制 & フィーバー3先勝ルール',
              desc: '戦術波動衝突時に8大バッジの重み付け総点で勝敗を決め、フィーバーショーダウンで3勝先取した側が即座に完全勝利します。'
            }
          ]
        },
        {
          icon: '👾',
          title: '時空の侵食者ネメシス & 領地侵攻戦バランス高度化',
          color: '#ff416c',
          bullets: [
            {
              title: 'ネメシス3部位独立ターゲット攻略',
              desc: '総HP1,250万のワールドボスの3部位（頭・胴・尾）固有パターンおよび絶滅技阻止システムが精密同期されました。'
            },
            {
              title: '6時間周期迎撃目標値 & 水曜深夜(00:00)定期完全初期化',
              desc: '6時間ごとの迎撃ラインによる領地資源略奪防衛線および週間リセットサイクルが確立されました。'
            },
            {
              title: '次元領地侵攻戦 7ラウンド拠点攻防戦',
              desc: '城壁と防衛砲塔、4大主要資源の最大30%略奪＆8時間シールドメカニズムが導入されました。'
            }
          ]
        },
        {
          icon: '🌐',
          title: '方舟図鑑全面検証 & 多言語(EN/JA)翻訳品質改善',
          color: '#80deea',
          bullets: [
            {
              title: '実ゲームデータと100%同期',
              desc: '深淵生体精製所の建設コスト、前列被弾重み、武器6種固有特性、魔物構造体ファクションなどが実機に合わせて修正されました。'
            },
            {
              title: '多言語翻訳の全面補強',
              desc: '図鑑攻略、武器特性、3v3+1アリーナルール、12大フィーバー役など175件以上の専門用語が英語・日本語へ高精度に翻訳されました。'
            }
          ]
        }
      ]
    },
    {
      version: 'v0.9.9-rc10',
      title: 'V.0.9.9-rc10 アップデート履歴',
      badge: 'v0.9.9-rc10',
      categories: [
        {
          icon: '⚔️',
          title: '次元アリーナ全面刷新 & レギュラーシーズン高度化',
          color: '#c8aa6e',
          bullets: [
            {
              title: 'リアルタイムSPDターンキュー & フィーバー役バトル',
              desc: '行動速度に合わせた自動連係戦闘と、モメンタムバッジ5個先取で発動する12大戦術役バトルが繰り広げられます。'
            },
            {
              title: '死線(Death\'s Door) 3ターン猶予 & サポーター戦術援護',
              desc: '致命傷を負った英雄は3ターンの死線猶予状態に留まり、味方ヒーラーの救護やサポーターの救援で劇的な戦線復帰が可能です。'
            },
            {
              title: '名誉闇市 & 闘士の印章交換',
              desc: '勝利・連勝ボーナスで獲得した闘士の印章で最高級武具補給箱や特化装備と交換できます。'
            }
          ]
        },
        {
          icon: '👾',
          title: '週間ワールドレイド『次元ネメシス』全面改修',
          color: '#ff416c',
          bullets: [
            {
              title: '3部位独立攻略 & 30,000チャージブレイク',
              desc: '絶滅技チャージ時に要求数値を集中攻撃して粉砕すると、1ターン間グロッキー状態に追い込めます。'
            },
            {
              title: '英雄固有スキルセット & 究極技コマンドパネル',
              desc: 'PVE探索で育成した英雄たちの固有スキルや状態異常コンボ爆発をネメシス戦場でも直接指揮できます。'
            }
          ]
        },
        {
          icon: '🌌',
          title: '深淵11層無間道(Avici)レベルスケーリング全面改修',
          color: '#b388ff',
          bullets: [
            {
              desc: '最深層ダンジョンの難易度曲線が改善され、11層開始モンスターLv.50から最深部最終真ボスLv.600まで滑らかにスケーリングされます。'
            }
          ]
        }
      ]
    }
  ]
};
