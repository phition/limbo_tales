import { get, type DataSnapshot, type Query } from 'firebase/database';

/**
 * 연결이 끊긴 상태의 get()은 응답도 오류도 없이 계속 대기하므로 시간 제한을 둔다.
 * 제한을 넘기면 예외가 발생하고, 호출부의 기존 오류 처리(로컬 대체 데이터)로 이어진다.
 */
export function getWithTimeout(target: Query, ms = 6000): Promise<DataSnapshot> {
  return new Promise<DataSnapshot>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('서버 응답 시간이 초과되었습니다.')), ms);
    get(target).then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
