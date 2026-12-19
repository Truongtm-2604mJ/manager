import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8');
const gradle = read('android/app/build.gradle');
const variables = read('android/variables.gradle');
const cfg = read('capacitor.config.ts');

test('applicationId là com.truongtm.manager', () => {
  expect(gradle).toMatch(/applicationId\s+"com\.truongtm\.manager"/);
});

test('NFR-UPD-01 versionCode lấy từ BUILD_NUMBER, không cố định', () => {
  expect(gradle).toMatch(/versionCode\s+.*BUILD_NUMBER/);
  expect(gradle).not.toMatch(/versionCode\s+\d+\s*$/m);
});

test('versionName có dạng 2.0.<BUILD_NUMBER>', () => {
  expect(gradle).toMatch(/versionName\s+(?:=\s*)?"2\.0\."\s*\+/);
});

test('NFR-SEC-03 ký bằng biến môi trường, không có mật khẩu trong file', () => {
  expect(gradle).toMatch(/System\.getenv\(["']KEYSTORE_PASS["']\)/);
  expect(gradle).toMatch(/System\.getenv\(["']KEYSTORE_FILE["']\)/);
  expect(gradle).toMatch(/keyAlias\s+["']manager["']/);
  expect(gradle).not.toMatch(/storePassword\s+["'][^"']+["']/);
  expect(gradle).not.toMatch(/keyPassword\s+["'][^"']+["']/);
});

test('capacitor.config có appId, appName, webDir', () => {
  expect(cfg).toMatch(/appId:\s*'com\.truongtm\.manager'/);
  expect(cfg).toMatch(/appName:\s*'Manager'/);
  expect(cfg).toMatch(/webDir:\s*'dist'/);
});

test('NFR-PRT-01 minSdkVersion ≤ 26 (Android 8.0)', () => {
  const m = variables.match(/minSdkVersion\s*=\s*(\d+)/);
  expect(m).not.toBeNull();
  expect(Number(m![1])).toBeLessThanOrEqual(26);
});

// `versionCode (x).toInteger()` bị Groovy hiểu là `versionCode(x).toInteger()` → "Value is null" khi dựng.
test('versionCode gán bằng "=" để Groovy không gọi toInteger() trên kết quả rỗng', () => {
  expect(gradle).toMatch(/versionCode = \(System\.getenv\("BUILD_NUMBER"\) \?: "1"\)\.toInteger\(\)/);
  expect(gradle).not.toMatch(/versionCode\s*\(/);
});
