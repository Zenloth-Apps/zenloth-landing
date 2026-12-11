export const mobileStoreAvailability = {
  ios: process.env.EXPO_PUBLIC_APP_STORE_AVAILABLE === 'true',
  android: process.env.EXPO_PUBLIC_GOOGLE_PLAY_AVAILABLE === 'true',
};

// Fixed destinations only: never forward the visitor's URL or query to a store.
export function renderStoreBadges(language, available = mobileStoreAvailability) {
  const es = language === 'es';
  const badges = [];
  if (available.ios) badges.push(`<a class="store-badge" href="https://apps.apple.com/app/id6820830796"><img src="/src/stores/app-store-${es ? 'es' : 'en'}.svg" alt="${es ? 'Descargar en App Store' : 'Download on the App Store'}" width="144" height="48" loading="lazy" decoding="async"></a>`);
  if (available.android) badges.push(`<a class="store-badge store-badge--google" href="https://play.google.com/store/apps/details?id=com.zenloth.app"><img src="/src/stores/google-play-${es ? 'es' : 'en'}.png" alt="${es ? 'Disponible en Google Play' : 'Get it on Google Play'}" width="186" height="72" loading="lazy" decoding="async"></a>`);
  return badges.join('');
}
