/**
 * どの形で動いているか。
 *
 * 同じコードから、ブラウザで開く Web 版と、App Store に出す iOS 版（Capacitor で包んだもの）を作る。
 * `vite build --mode ios` のときだけ true になる。ビルドのときに決まるので、使わない側のコードは出力に残らない。
 */
export const IS_IOS_APP = import.meta.env.MODE === 'ios'
