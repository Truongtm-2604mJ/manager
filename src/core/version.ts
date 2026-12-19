export const APP_VERSION = '2.0';

export function versionLabel(build?: string): string {
  return 'v' + APP_VERSION + '.' + (build || import.meta.env.VITE_BUILD || 'dev');
}
