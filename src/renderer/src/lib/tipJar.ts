// The tip jar: the author's Ko-fi page. Links open in the user's browser (src/main/windows.ts), so the app holds no
// payment code or keys, and nothing in it is locked behind a tip. Settings → Tip jar always has it, and every run that
// ends with everything published asks for it (RunPanel), until "Don't ask again" turns `askForTips` off.
export const TIP_JAR = 'https://ko-fi.com/kareemayman'
