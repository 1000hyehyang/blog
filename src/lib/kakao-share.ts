declare global {
  interface Window {
    Kakao?: {
      isInitialized(): boolean;
      init(key: string): void;
      Share: { sendScrap(options: { requestUrl: string }): void };
    };
  }
}

export const kakaoScript = {
  src: "https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js",
  integrity:
    "sha384-v6JKY3z4FUkWq21oZDHZe74YvuPk/WUrVLrDHTBojHXClOSa3iXy7sCXPY1jkFbj",
  crossOrigin: "anonymous",
} as const;

export function tryShareKakao(url: string, key: string) {
  const kakao = window.Kakao;
  if (!kakao) return false;

  try {
    if (!kakao.isInitialized()) kakao.init(key);
    kakao.Share.sendScrap({ requestUrl: url });
    return true;
  } catch {
    return false;
  }
}
