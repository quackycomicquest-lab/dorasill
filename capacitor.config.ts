import type { CapacitorConfig } from '@capacitor/cli'

/** iOS 版（App Store）の設定。作り方は docs/release.md の「iOS」 */
const config: CapacitorConfig = {
  // App Store での識別名。一度提出すると変えられない
  appId: 'com.plotduck.dorasill',
  appName: 'DORASILL',
  webDir: 'dist-ios',
  // 余白は CSS の safe-area で取っているので、iOS には足させない
  ios: { contentInset: 'never', backgroundColor: '#f5f6f3' },
}

export default config
