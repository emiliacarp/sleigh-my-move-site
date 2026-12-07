// config.js — the name and the addresses, in one place. The site address is decided (sleigh.skillecta.com); the app links
// are the live store pages. If the address changes, also change index.html's canonical/og tags and site/CNAME.
export const CONFIG = {
  name: 'Sleigh My Move',
  siteUrl: 'sleigh.skillecta.com',             // shown on the end card ("Steal it back →") and in the watermark
  canonicalUrl: 'https://sleigh.skillecta.com/',  // served at the root of this subdomain (index.html canonical + og:url say the same)
  appName: 'Steal My Move',
  appUrl: 'https://apps.apple.com/app/id6842124602',   // Steal My Move: TV Dance Party on the App Store ($0.99)
  playUrl: 'https://play.google.com/store/apps/details?id=com.skillecta.copycatparty',   // the same game on Google Play
  appUrlShort: 'App Store + Google Play: Steal My Move',
  watermark: 'SLEIGH MY MOVE',
  fillers: ['Gary', 'Brenda', 'Kevin'],          // extras who dance when fewer than four friends were added
  font: '"SF Pro Rounded", ui-rounded, "Arial Rounded MT Bold", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
};
